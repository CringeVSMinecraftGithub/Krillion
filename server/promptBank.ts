import { GoogleGenAI } from '@google/genai';
import {
  CATEGORY_LABELS,
  type CategoryId,
  type Difficulty,
  type RarityTier,
  type RoomSettings,
  type WordValidationResult,
} from '../src/shared/types.ts';
import {
  formatDisplayPhrase,
  generateMorphVariants,
  germanDict,
  looseMatchKey,
  normalizeWhitespace,
  stripLeadingArticle,
  type DictionaryAnalysis,
} from './germanDictionary.ts';
import { PROMPTS_CULTURE_SPORT } from './promptsCultureSport.ts';
import { PROMPTS_EXPANDED_A } from './promptsExpandedA.ts';
import { PROMPTS_EXPANDED_B } from './promptsExpandedB.ts';
import { PROMPTS_EXPANDED_C } from './promptsExpandedC.ts';
import { PROMPTS_FOOD_HOME } from './promptsFoodHome.ts';
import { PROMPTS_INTERACTIVE_A } from './promptsInteractiveA.ts';
import { PROMPTS_INTERACTIVE_B } from './promptsInteractiveB.ts';
import { PROMPTS_LIFE_FUN_A } from './promptsLifeFunA.ts';
import { PROMPTS_LIFE_FUN_B } from './promptsLifeFunB.ts';
import { PROMPTS_NATURE_GEO, SHARED_WORD_POOLS } from './promptsNatureGeo.ts';
import { PROMPTS_WORK_WORD } from './promptsWorkWord.ts';
import type { PromptDefinition } from './promptTypes.ts';
import { getSemanticCacheAsync, kvHGetAll, setSemanticCacheAsync } from './storage.ts';

export type { PromptDefinition } from './promptTypes.ts';

export const BLOCKED_WORDS_HASH_KEY = 'kt:blocked_words';
const BLOCKED_WORDS_CACHE_TTL_MS = 15_000;
let blockedWordsCache: { keys: Set<string>; loadedAt: number } | null = null;

export function invalidateBlockedWordsCache(): void {
  blockedWordsCache = null;
}

export function normalizeBlockedWordKey(raw: string): string {
  return looseMatchKey(normalizeWhitespace(raw));
}

async function getBlockedWordKeys(): Promise<Set<string>> {
  const now = Date.now();
  if (blockedWordsCache && now - blockedWordsCache.loadedAt < BLOCKED_WORDS_CACHE_TTL_MS) {
    return blockedWordsCache.keys;
  }
  try {
    const raw = await kvHGetAll(BLOCKED_WORDS_HASH_KEY);
    const keys = new Set<string>(Object.keys(raw));
    blockedWordsCache = { keys, loadedAt: now };
    return keys;
  } catch {
    return blockedWordsCache?.keys ?? new Set<string>();
  }
}

const PROMPTS: PromptDefinition[] = [
  ...PROMPTS_NATURE_GEO,
  ...PROMPTS_FOOD_HOME,
  ...PROMPTS_WORK_WORD,
  ...PROMPTS_CULTURE_SPORT,
  ...PROMPTS_LIFE_FUN_A,
  ...PROMPTS_LIFE_FUN_B,
  ...PROMPTS_INTERACTIVE_A,
  ...PROMPTS_INTERACTIVE_B,
  ...PROMPTS_EXPANDED_A,
  ...PROMPTS_EXPANDED_B,
  ...PROMPTS_EXPANDED_C,
];

const PROMPTS_BY_ID = new Map<string, PromptDefinition>();
for (const prompt of PROMPTS) {
  PROMPTS_BY_ID.set(prompt.id, prompt);
}

let globalVocabRegistered = false;

function ensureGlobalVocabRegistered(): void {
  if (globalVocabRegistered) return;
  globalVocabRegistered = true;
  const words: string[] = [];
  for (const p of PROMPTS) {
    const lists = [
      p.commonWords,
      p.mediumWords,
      p.rareWords,
      p.krillionWords,
      p.commonExamples,
      p.rareExamples,
    ];
    for (const list of lists) {
      if (!list) continue;
      for (const w of list) words.push(w);
    }
  }
  for (const pool of Object.values(SHARED_WORD_POOLS)) {
    for (const w of pool.words) words.push(w);
  }
  germanDict.registerKnownWords(words);
}

export function warmupPromptVocabulary(): void {
  ensureGlobalVocabRegistered();
}

type WordTier = 'common' | 'medium' | 'rare' | 'krillion';

interface TierMatch {
  tier: WordTier;
  list: string[];
  canonical: string;
  index: number;
}

interface ResolvedPromptIndex {
  preferWords: string[];
  tierByLoose: Map<string, TierMatch>;
}

const promptIndexCache = new Map<string, ResolvedPromptIndex>();

function addWordToIndex(
  raw: string,
  tier: WordTier,
  list: string[],
  idxInList: number,
  preferWords: string[],
  seenPrefer: Set<string>,
  tierByLoose: Map<string, TierMatch>
): void {
  const cleaned = normalizeWhitespace(raw);
  if (!cleaned) return;
  const loose = looseMatchKey(cleaned);
  if (!loose) return;

  if (!seenPrefer.has(loose)) {
    seenPrefer.add(loose);
    preferWords.push(cleaned);
  }

  const entry: TierMatch = { tier, list, canonical: cleaned, index: idxInList };
  if (!tierByLoose.has(loose)) {
    tierByLoose.set(loose, entry);
  }

  // Also index without leading German/English article for multi-word titles
  if (cleaned.includes(' ')) {
    const stripped = stripLeadingArticle(cleaned);
    if (stripped && stripped !== cleaned) {
      const strippedLoose = looseMatchKey(stripped);
      if (strippedLoose && !tierByLoose.has(strippedLoose)) {
        tierByLoose.set(strippedLoose, entry);
      }
    }
  }
}

function getPromptIndex(prompt: PromptDefinition): ResolvedPromptIndex {
  const cached = promptIndexCache.get(prompt.id);
  if (cached) return cached;

  const preferWords: string[] = [];
  const seenPrefer = new Set<string>();
  const tierByLoose = new Map<string, TierMatch>();
  const visited = new Set<string>();

  const ingestPrompt = (p: PromptDefinition, depth: number): void => {
    if (visited.has(p.id) || depth > 3) return;
    visited.add(p.id);

    const tiers: Array<[WordTier, string[] | undefined]> = [
      ['common', p.commonWords],
      ['medium', p.mediumWords],
      ['rare', p.rareWords],
      ['krillion', p.krillionWords],
    ];
    for (const [tier, list] of tiers) {
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        addWordToIndex(list[i], tier, list, i, preferWords, seenPrefer, tierByLoose);
      }
    }

    if (p.includePools) {
      for (const poolId of p.includePools) {
        const shared = SHARED_WORD_POOLS[poolId];
        if (shared) {
          for (let i = 0; i < shared.words.length; i++) {
            addWordToIndex(shared.words[i], 'medium', shared.words, i, preferWords, seenPrefer, tierByLoose);
          }
          continue;
        }
        const refPrompt = PROMPTS_BY_ID.get(poolId);
        if (refPrompt) {
          ingestPrompt(refPrompt, depth + 1);
        }
      }
    }
  };

  ingestPrompt(prompt, 0);

  const resolved: ResolvedPromptIndex = { preferWords, tierByLoose };
  promptIndexCache.set(prompt.id, resolved);
  return resolved;
}

function matchPromptIndex(input: string, index: ResolvedPromptIndex): TierMatch | undefined {
  const cleaned = normalizeWhitespace(input);
  if (!cleaned) return undefined;

  const directLoose = looseMatchKey(cleaned);
  if (directLoose) {
    const hit = index.tierByLoose.get(directLoose);
    if (hit) return hit;
  }

  const stripped = stripLeadingArticle(cleaned);
  if (stripped && stripped !== cleaned) {
    const strippedLoose = looseMatchKey(stripped);
    if (strippedLoose) {
      const hit = index.tierByLoose.get(strippedLoose);
      if (hit) return hit;
    }
  }

  const lower = cleaned.toLowerCase();
  for (const variant of generateMorphVariants(lower)) {
    const vLoose = looseMatchKey(variant);
    if (vLoose) {
      const hit = index.tierByLoose.get(vLoose);
      if (hit) return hit;
    }
  }

  // For multi-word phrases, also try morphological variants of the final token (e.g. "kurze Hosen" -> "kurze Hose")
  if (lower.includes(' ')) {
    const parts = lower.split(' ');
    const last = parts[parts.length - 1];
    const prefix = parts.slice(0, -1).join(' ');
    for (const variant of generateMorphVariants(last)) {
      if (variant === last) continue;
      const vLoose = looseMatchKey(`${prefix} ${variant}`);
      if (vLoose) {
        const hit = index.tierByLoose.get(vLoose);
        if (hit) return hit;
      }
    }
  }

  return undefined;
}

// ======================== GEMINI SEMANTIC VALIDATOR ========================

type GeminiCheckMode = 'semantic' | 'word_exists';

interface SemanticDecision {
  fits: boolean;
  rarity: number;
  corrected?: string;
  reason: string;
}

const GEMINI_TIMEOUT_MS = 2600;
const PERSISTENT_CACHE_READ_TIMEOUT_MS = 350;
const PERSISTENT_CACHE_WRITE_TIMEOUT_MS = 180;
const PERSISTENT_CACHE_TTL_SEC = 60 * 60 * 24 * 30;
const SEMANTIC_CACHE_VERSION = 'v2';
const SEMANTIC_CACHE_MAX = 4000;
const semanticCache = new Map<string, SemanticDecision>();
const inFlightGemini = new Map<string, Promise<SemanticDecision | null>>();

function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let handle: ReturnType<typeof setTimeout> | undefined;
  const timer = new Promise<T>((resolve) => {
    handle = setTimeout(() => resolve(fallback), timeoutMs);
  });
  return Promise.race([promise.catch(() => fallback), timer]).finally(() => {
    if (handle !== undefined) clearTimeout(handle);
  });
}

function parseStoredSemanticDecision(raw: string): SemanticDecision | null {
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (typeof obj.fits !== 'boolean') return null;
    const rarityNum = Number(obj.rarity);
    if (!Number.isFinite(rarityNum)) return null;
    return {
      fits: obj.fits,
      rarity: Math.min(98, Math.max(8, Math.round(rarityNum))),
      corrected:
        typeof obj.corrected === 'string' && obj.corrected.trim()
          ? normalizeWhitespace(obj.corrected)
          : undefined,
      reason: typeof obj.reason === 'string' ? obj.reason.trim() : '',
    };
  } catch {
    return null;
  }
}

const SEMANTIC_SYSTEM_INSTRUCTION =
  'Du bist ein strenger, fairer Schiedsrichter für ein deutsches Wortspiel (wie Stadt-Land-Fluss). ' +
  'Antworte NUR mit einem kompakten JSON-Objekt: {"f":boolean,"r":number,"c":string,"m":string}. ' +
  'f=true NUR wenn: (1) das GESAMTE Wort bzw. der gesamte Begriff tatsächlich im Deutschen existiert (echtes Wörterbuchwort, etabliertes Kompositum, echter Eigenname, echte Stadt, echte Marke oder echter Titel), UND (2) es in seiner tatsächlichen Gesamtbedeutung KONKRET zur Frage passt. ' +
  'Lehne IMMER ab (f=false): erfundene/zusammengesetzte Fantasiewörter (z. B. Autowurst, Tischbrot, Hundekäse, Steinwurst, Hausauto, Wasserwurst, Autotischhundkatze), vulgäre/Fäkal-/Troll-Wörter (z. B. Kackwurst), Wörter die nur einen passenden Wortteil enthalten aber etwas anderes bedeuten (z. B. Hanswurst, Extrawurst, Kaffeesatz, Pferdeapfel, Augapfel, Kabelsalat, Drahtesel), falsche Kategorien (z. B. Auto oder Büro für eine Stadt), willkürliche Wortlisten (z. B. Hund Auto Tisch) und billige generische Füll-Adjektive (z. B. großer Hund, altes Auto). ' +
  'Akzeptiere echte, etablierte Begriffe (auch Mehrwort-Titel/Namen/Gerichte wie „Spiel des Lebens“, „Star Wars“, „kurze Hose“, „Kalbsleberwurst“, „Wurstbrot“, Plural/Feminin und echte 1-2-Zeichen-Tippfehler). ' +
  'r=Seltenheit 10 (sehr häufig) bis 98 (sehr selten). c=korrekte Schreibweise (oder ""). m=sehr kurzes deutsches Feedback (max. 7 Wörter).';

const WORD_EXISTS_SYSTEM_INSTRUCTION =
  'Du bist ein strenger deutscher Wörterbuch-Prüfer. ' +
  'Antworte NUR mit einem kompakten JSON-Objekt: {"f":boolean,"r":number,"c":string,"m":string}. ' +
  'f=true NUR wenn die Eingabe als GESAMTES Wort tatsächlich ein echtes, etabliertes deutsches Wort, gebräuchliches Kompositum, anerkannter Eigenname oder reguläre gebeugte Form (Plural/Verb/Adjektiv) ist (Duden-Niveau). ' +
  'Lehne IMMER ab (f=false): frei erfundene/unsinnige Zusammensetzungen (z. B. Hausauto, Autowurst, Tischbrot, Wasserwurst, Autotischhundkatze, Wurstburg), Fantasiewörter, Buchstabensalat und vulgäre/Fäkal-Troll-Wörter (z. B. Kackwurst). ' +
  'Akzeptiere echte etablierte Komposita (z. B. Sommernachtstraum, Kalbsleberwurst, Geschwindigkeitsbegrenzung, Wurstbrot). ' +
  'r=Seltenheit 10 (sehr häufig) bis 98 (sehr selten). c=korrekte Schreibweise (oder ""). m=sehr kurzes deutsches Feedback (max. 6 Wörter).';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!apiKey) return null;
  if (cachedClient && cachedApiKey === apiKey) return cachedClient;
  cachedApiKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return cachedClient;
}

function setCachedDecision(key: string, value: SemanticDecision): void {
  if (semanticCache.size >= SEMANTIC_CACHE_MAX) {
    const oldest = semanticCache.keys().next().value;
    if (oldest !== undefined) semanticCache.delete(oldest);
  }
  semanticCache.set(key, value);
}

function parseCompactJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    const obj = JSON.parse(cleaned);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      return obj as Record<string, unknown>;
    }
  } catch {}
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first !== -1 && last > first) {
    try {
      const obj = JSON.parse(cleaned.slice(first, last + 1));
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        return obj as Record<string, unknown>;
      }
    } catch {}
  }
  return null;
}

async function evaluateSemanticWithGemini(
  prompt: PromptDefinition,
  word: string,
  difficulty: Difficulty,
  checkMode: GeminiCheckMode = 'semantic'
): Promise<SemanticDecision | null> {
  const client = getGeminiClient();
  if (!client) return null;

  const normKey = looseMatchKey(word) || word.toLowerCase();
  const cacheKey =
    checkMode === 'word_exists'
      ? `${SEMANTIC_CACHE_VERSION}::word_exists::${normKey}`
      : `${SEMANTIC_CACHE_VERSION}::${prompt.id}::${difficulty === 'schwer' ? 'S' : 'N'}::${normKey}`;

  const cached = semanticCache.get(cacheKey);
  if (cached) {
    semanticCache.delete(cacheKey);
    semanticCache.set(cacheKey, cached);
    return cached;
  }

  let workPromise = inFlightGemini.get(cacheKey);
  if (!workPromise) {
    const systemInstruction =
      checkMode === 'word_exists' ? WORD_EXISTS_SYSTEM_INSTRUCTION : SEMANTIC_SYSTEM_INSTRUCTION;

    const input =
      checkMode === 'word_exists'
        ? `Wort: „${word}“`
        : [
            `Frage: „${prompt.promptText}“`,
            prompt.constraintHint ? `Hinweis: ${prompt.constraintHint}` : '',
            difficulty === 'schwer' ? 'Modus: streng (nur klare, eindeutige Treffer).' : '',
            `Eingabe: „${word}“`,
          ]
            .filter(Boolean)
            .join('\n');

    workPromise = (async (): Promise<SemanticDecision | null> => {
      try {
        const persistedRaw = await raceWithTimeout(
          getSemanticCacheAsync(cacheKey),
          PERSISTENT_CACHE_READ_TIMEOUT_MS,
          null
        );
        if (persistedRaw) {
          const persisted = parseStoredSemanticDecision(persistedRaw);
          if (persisted) {
            setCachedDecision(cacheKey, persisted);
            return persisted;
          }
        }

        const interaction = await client.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction: systemInstruction,
          input,
          store: false,
          generation_config: {
            thinking_level: 'minimal',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
          },
        } as Parameters<typeof client.interactions.create>[0]);

        const rawText =
          (interaction as { output_text?: string }).output_text ??
          ((interaction as { outputs?: Array<{ text?: string }> }).outputs?.find(
            (o) => typeof o.text === 'string'
          )?.text ??
            '');
        if (!rawText) return null;

        const parsed = parseCompactJson(rawText);
        if (!parsed) return null;

        const fitsRaw = parsed.f ?? parsed.fits;
        const fits = fitsRaw === true || fitsRaw === 'true';

        let rarity = Number(parsed.r ?? parsed.rarity);
        if (!Number.isFinite(rarity)) rarity = 50;
        if (rarity >= 1 && rarity <= 9) rarity = Math.round(rarity * 10);
        rarity = Math.min(98, Math.max(8, Math.round(rarity)));

        const corrRaw = parsed.c ?? parsed.corrected;
        const reasonRaw = parsed.m ?? parsed.reason;

        const decision: SemanticDecision = {
          fits,
          rarity,
          corrected: typeof corrRaw === 'string' ? normalizeWhitespace(corrRaw) : undefined,
          reason: typeof reasonRaw === 'string' ? reasonRaw.trim() : '',
        };

        setCachedDecision(cacheKey, decision);
        const persistWrite = setSemanticCacheAsync(
          cacheKey,
          JSON.stringify(decision),
          PERSISTENT_CACHE_TTL_SEC
        );
        if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
          await raceWithTimeout(persistWrite, PERSISTENT_CACHE_WRITE_TIMEOUT_MS, undefined);
        } else {
          void persistWrite;
        }
        return decision;
      } catch {
        return null;
      } finally {
        if (inFlightGemini.get(cacheKey) === workPromise) {
          inFlightGemini.delete(cacheKey);
        }
      }
    })();

    inFlightGemini.set(cacheKey, workPromise);
  }

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<null>((resolve) => {
      timeoutHandle = setTimeout(() => resolve(null), GEMINI_TIMEOUT_MS);
    });
    return await Promise.race([workPromise, timeoutPromise]);
  } finally {
    if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
  }
}

// ======================== PROMPT SELECTION & SCORING ========================

function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function selectPromptsForMatch(settings: RoomSettings): PromptDefinition[] {
  const excluded = new Set(settings.excludedCategories);
  const enabled = new Set(settings.enabledCategories.filter((c) => !excluded.has(c)));

  const customDefs: PromptDefinition[] = (settings.customPrompts || [])
    .map((text) => text.trim())
    .filter((text) => text.length >= 4)
    .map((text, idx) => ({
      id: `custom-${idx + 1}`,
      category: 'eigene' as CategoryId,
      difficulty: settings.difficulty,
      promptText: text,
      constraintHint: 'Eigene Aufgabe',
      mode: 'semantic' as const,
      commonExamples: [],
      rareExamples: [],
    }));

  const targetCount = Math.max(1, settings.totalRounds - customDefs.length);
  const allMatching = PROMPTS.filter((p) => enabled.has(p.category));
  const basePool = allMatching.length > 0 ? allMatching : [...PROMPTS];
  const easyOnly = basePool.filter((p) => p.difficulty === 'leicht');
  const midOnly = basePool.filter((p) => p.difficulty === 'mittel');
  const hardOnly = basePool.filter((p) => p.difficulty === 'schwer');

  const arrange = (items: PromptDefinition[]): PromptDefinition[] => {
    if (settings.promptOrder === 'thematisch') {
      return [...items].sort((a, b) => a.category.localeCompare(b.category));
    }
    const shuffled = fisherYatesShuffle(items);
    for (let i = 1; i < shuffled.length; i++) {
      if (shuffled[i].category === shuffled[i - 1].category) {
        const swapIdx = shuffled.findIndex((p, idx) => idx > i && p.category !== shuffled[i - 1].category);
        if (swapIdx !== -1) {
          [shuffled[i], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[i]];
        }
      }
    }
    return shuffled;
  };

  let pool: PromptDefinition[];
  if (settings.difficulty === 'leicht') {
    if (easyOnly.length >= Math.min(10, targetCount)) {
      const primary = arrange(easyOnly);
      if (primary.length < targetCount) {
        const pad = arrange(midOnly.length > 0 ? midOnly : hardOnly);
        pool = [...primary, ...pad];
      } else {
        pool = primary;
      }
    } else {
      const easyMid = [...easyOnly, ...midOnly];
      pool = arrange(easyMid.length >= 6 ? easyMid : basePool);
    }
  } else if (settings.difficulty === 'schwer') {
    if (hardOnly.length >= Math.min(10, targetCount)) {
      const primary = arrange(hardOnly);
      if (primary.length < targetCount) {
        const pad = arrange(midOnly.length > 0 ? midOnly : easyOnly);
        pool = [...primary, ...pad];
      } else {
        pool = primary;
      }
    } else {
      const midHard = [...midOnly, ...hardOnly];
      pool = arrange(midHard.length >= 6 ? midHard : basePool);
    }
  } else if (midOnly.length >= 6) {
    const shuffledEasy = fisherYatesShuffle(easyOnly);
    const shuffledHard = fisherYatesShuffle(hardOnly);
    const easyQuota = Math.ceil(midOnly.length * 0.55);
    const hardQuota = Math.ceil(midOnly.length * 0.25);
    const curated = [
      ...midOnly,
      ...shuffledEasy.slice(0, easyQuota),
      ...shuffledHard.slice(0, hardQuota),
    ];
    const primary = arrange(curated);
    if (primary.length < targetCount) {
      const chosenIds = new Set(primary.map((p) => p.id));
      const remainder = arrange(basePool.filter((p) => !chosenIds.has(p.id)));
      pool = [...primary, ...remainder];
    } else {
      pool = primary;
    }
  } else {
    pool = arrange(basePool);
  }

  const combined = [...customDefs, ...pool];
  const selected: PromptDefinition[] = [];
  for (let i = 0; i < settings.totalRounds; i++) {
    selected.push(combined[i % combined.length]);
  }
  return selected;
}

export function getTierFromPoints(points: number): RarityTier {
  if (points >= 90) return 'krillion';
  if (points >= 56) return 'tiefsee';
  if (points >= 25) return 'schwarm';
  return 'plankton';
}

function computeTierWordPoints(
  word: string,
  list: string[],
  minPts: number,
  maxPts: number,
  analysis: DictionaryAnalysis,
  knownIndex?: number
): number {
  const idx = knownIndex !== undefined ? Math.max(0, knownIndex) : Math.max(0, list.indexOf(word.toLowerCase()));
  const listRatio = list.length > 1 ? idx / (list.length - 1) : 0.5;
  const rareChars = (word.toLowerCase().match(/[qxy]/g) ?? []).length;
  const specialChars = (word.toLowerCase().match(/[vjßäöü]/g) ?? []).length;
  const lengthRatio = Math.min(1, Math.max(0, (word.length - 3) / 14));
  const baseRatio = Math.min(1, Math.max(0, analysis.estimatedBaseRarity / 90));
  const compoundBoost = analysis.isCompound ? 0.14 : 0;
  const charBoost = Math.min(0.25, rareChars * 0.1 + specialChars * 0.04);

  const combined = Math.min(
    1,
    Math.max(0, listRatio * 0.35 + lengthRatio * 0.32 + baseRatio * 0.25 + compoundBoost + charBoost)
  );
  return Math.round(minPts + combined * (maxPts - minPts));
}

function checkUmlautPolicy(
  raw: string,
  normalized: string,
  settings: RoomSettings
): WordValidationResult | null {
  const hasUmlautOrEszett = /[äöüßÄÖÜ]/.test(normalized);
  if (settings.umlautPolicy === 'verboten' && hasUmlautOrEszett) {
    return {
      accepted: false,
      word: raw,
      normalizedWord: normalized,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: 'Keine Umlaute (ä, ö, ü) oder „ß“ erlaubt.',
    };
  }
  if (settings.umlautPolicy === 'erforderlich' && !hasUmlautOrEszett) {
    return {
      accepted: false,
      word: raw,
      normalizedWord: normalized,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: 'Ein Umlaut (ä, ö, ü) oder „ß“ ist Pflicht.',
    };
  }
  return null;
}

function scoreTierMatch(
  match: TierMatch,
  normalized: string,
  analysis: DictionaryAnalysis,
  settings: RoomSettings
): { points: number; label: string } {
  const ranges: Record<WordTier, [number, number, string]> = {
    common: [7, 23, 'Klassiker!'],
    medium: [26, 54, 'Starke Antwort!'],
    rare: [58, 86, 'Seltener Fund!'],
    krillion: [90, 100, 'Einer von einer Krillion!'],
  };
  const [minPts, maxPts, label] = ranges[match.tier];
  const basePts = computeTierWordPoints(normalized, match.list, minPts, maxPts, analysis, match.index);
  return { points: adjustPointsForComplexity(basePts, settings), label };
}

function adoptAiCorrection(
  trimmed: string,
  current: string,
  corrected: string | undefined,
  maxWordLength: number
): { normalized: string; autoCorrectedFrom?: string } {
  if (!corrected || corrected.length > maxWordLength + 4 || corrected.length < 2) {
    return { normalized: current };
  }
  // Ignore bizarre multi-sentence replies from AI
  if (corrected.split(' ').length > 8) return { normalized: current };
  const changed = looseMatchKey(corrected) !== looseMatchKey(trimmed);
  return {
    normalized: corrected,
    autoCorrectedFrom: changed ? trimmed : undefined,
  };
}

export async function validateWordForPrompt(
  rawWord: string,
  prompt: PromptDefinition,
  settings: RoomSettings
): Promise<WordValidationResult> {
  const trimmed = normalizeWhitespace(rawWord);

  if (trimmed.length < settings.minWordLength) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: trimmed,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: `Zu kurz (mind. ${settings.minWordLength} Zeichen).`,
    };
  }
  if (trimmed.length > settings.maxWordLength) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: trimmed,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: `Zu lang (max. ${settings.maxWordLength} Zeichen).`,
    };
  }

  const blockedKeys = await getBlockedWordKeys();
  const rawBlockedKey = normalizeBlockedWordKey(trimmed);
  if (rawBlockedKey && blockedKeys.has(rawBlockedKey)) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: trimmed,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: 'Dieses Wort wurde vom Admin gesperrt.',
    };
  }

  ensureGlobalVocabRegistered();
  const index = getPromptIndex(prompt);
  const allowMultiWord = prompt.mode === 'semantic' || prompt.allowMultiWord === true;

  // Analyze word/phrase with multi-word & obvious-typo auto-correction
  const analysis = germanDict.analyzeWord(trimmed, settings.customWords, index.preferWords, {
    allowMultiWord,
  });

  if (!analysis.isValidWord) {
    // Reject obvious structural mismatches immediately (0ms, no Gemini call)
    if (prompt.structuralCheck) {
      const preCheck = prompt.structuralCheck(analysis.normalizedWord || trimmed, analysis);
      if (!preCheck.ok) {
        return {
          accepted: false,
          word: trimmed,
          normalizedWord: trimmed,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: preCheck.reason ?? 'Passt nicht zur Regel.',
          suggestion: analysis.suggestions[0],
        };
      }
    }

    // Verify plausible unlisted words/compounds/phrases as a WHOLE via Gemini
    if (analysis.plausiblePhrase && isGeminiConfigured()) {
      const checkMode: GeminiCheckMode = prompt.mode === 'semantic' ? 'semantic' : 'word_exists';
      const aiResult = await evaluateSemanticWithGemini(prompt, trimmed, settings.difficulty, checkMode);
      if (!aiResult) {
        return {
          accepted: false,
          word: trimmed,
          normalizedWord: trimmed,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: 'Prüfung dauerte zu lange – probier ein anderes Wort!',
          suggestion: analysis.suggestions[0],
        };
      }
      if (!aiResult.fits) {
        return {
          accepted: false,
          word: trimmed,
          normalizedWord: trimmed,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: aiResult.reason || analysis.explanation,
          suggestion: analysis.suggestions[0],
        };
      }
      const defaultDisplay = analysis.normalizedWord || formatDisplayPhrase(trimmed);
      const adopted = adoptAiCorrection(trimmed, defaultDisplay, aiResult.corrected, settings.maxWordLength);
      const umlautErr = checkUmlautPolicy(trimmed, adopted.normalized, settings);
      if (umlautErr) return umlautErr;
      if (prompt.structuralCheck) {
        const postCheck = prompt.structuralCheck(adopted.normalized, analysis);
        if (!postCheck.ok) {
          return {
            accepted: false,
            word: trimmed,
            normalizedWord: adopted.normalized,
            rarityTier: 'ungueltig',
            points: 0,
            depthMeters: 0,
            reason: postCheck.reason ?? 'Passt nicht zur Regel.',
          };
        }
      }
      const pts = adjustPointsForComplexity(aiResult.rarity, settings);
      return buildAccepted(
        trimmed,
        adopted.normalized,
        pts,
        { ...analysis, autoCorrectedFrom: adopted.autoCorrectedFrom },
        aiResult.reason || 'Bestätigt!'
      );
    }

    return {
      accepted: false,
      word: trimmed,
      normalizedWord: trimmed,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: analysis.explanation,
      suggestion: analysis.suggestions[0],
    };
  }

  let normalized = normalizeWhitespace(analysis.normalizedWord);
  const normBlockedKey = normalizeBlockedWordKey(normalized);
  if (normBlockedKey && blockedKeys.has(normBlockedKey)) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: normalized,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: 'Dieses Wort wurde vom Admin gesperrt.',
    };
  }

  // Check Umlaut & ß rule AFTER obvious correction
  const umlautErr = checkUmlautPolicy(trimmed, normalized, settings);
  if (umlautErr) return umlautErr;

  // Only enforce noun capitalization for single non-numeric words when required
  if (
    prompt.requireNoun &&
    !analysis.isCustomWord &&
    !analysis.isMultiWord &&
    !normalized.includes(' ') &&
    !/^\d/.test(normalized) &&
    !/^[A-ZÄÖÜ]/.test(normalized)
  ) {
    const capitalized = normalized.charAt(0).toUpperCase() + normalized.slice(1);
    const inIndex = Boolean(matchPromptIndex(normalized, index));
    if (inIndex || germanDict.isExactWord(capitalized)) {
      normalized = capitalized;
    } else {
      return {
        accepted: false,
        word: trimmed,
        normalizedWord: normalized,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: 'Hier wird ein großgeschriebenes Substantiv gesucht.',
      };
    }
  }

  if (analysis.isCustomWord) {
    const customPts = Math.min(92, Math.max(62, 62 + normalized.length * 2));
    const pts = adjustPointsForComplexity(customPts, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Eigenes Wort akzeptiert!');
  }

  // Run structuralCheck whenever defined (covers both structural prompts and constrained semantic prompts like geo-stadt-o)
  let structuralOverride: number | undefined;
  if (prompt.structuralCheck) {
    const check = prompt.structuralCheck(normalized, analysis);
    if (!check.ok) {
      return {
        accepted: false,
        word: trimmed,
        normalizedWord: normalized,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: check.reason ?? 'Passt nicht zur Regel.',
      };
    }
    structuralOverride = check.rarityOverride;
  }

  if (prompt.mode === 'structural') {
    const tierHit = matchPromptIndex(normalized, index);
    if (tierHit) {
      const scored = scoreTierMatch(tierHit, normalized, analysis, settings);
      return buildAccepted(
        trimmed,
        normalized,
        scored.points,
        analysis,
        analysis.autoCorrectedFrom
          ? `Korrigiert: ${analysis.autoCorrectedFrom} → ${normalized}`
          : 'Treffer!'
      );
    }
    let basePts = structuralOverride ?? analysis.estimatedBaseRarity;
    if (structuralOverride !== undefined) {
      basePts = Math.round(structuralOverride * 0.6 + analysis.estimatedBaseRarity * 0.4);
    }
    const pts = adjustPointsForComplexity(basePts, settings);
    return buildAccepted(
      trimmed,
      normalized,
      pts,
      analysis,
      analysis.autoCorrectedFrom
        ? `Korrigiert: ${analysis.autoCorrectedFrom} → ${normalized}`
        : 'Treffer!'
    );
  }

  // 1. Fast offline match against prompt lists & inherited pools (with diacritic, article & morphology folding)
  const tierHit =
    matchPromptIndex(normalized, index) ??
    (analysis.autoCorrectedFrom ? matchPromptIndex(trimmed, index) : undefined);
  if (tierHit) {
    const scored = scoreTierMatch(tierHit, normalized, analysis, settings);
    return buildAccepted(trimmed, normalized, scored.points, analysis, scored.label);
  }

  // 2. Semantic AI check for real words not yet in curated offline lists (no blind compound-head suffix accept!)
  if (isGeminiConfigured()) {
    const aiResult = await evaluateSemanticWithGemini(prompt, normalized, settings.difficulty, 'semantic');
    if (!aiResult) {
      return {
        accepted: false,
        word: trimmed,
        normalizedWord: normalized,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: 'Prüfung dauerte zu lange – probier ein anderes Wort!',
      };
    }
    if (!aiResult.fits) {
      return {
        accepted: false,
        word: trimmed,
        normalizedWord: normalized,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: aiResult.reason || `„${normalized}“ passt nicht zur Aufgabe.`,
      };
    }
    const adopted = adoptAiCorrection(trimmed, normalized, aiResult.corrected, settings.maxWordLength);
    const umlautAiErr = checkUmlautPolicy(trimmed, adopted.normalized, settings);
    if (umlautAiErr) return umlautAiErr;
    if (prompt.structuralCheck) {
      const postCheck = prompt.structuralCheck(adopted.normalized, analysis);
      if (!postCheck.ok) {
        return {
          accepted: false,
          word: trimmed,
          normalizedWord: adopted.normalized,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: postCheck.reason ?? 'Passt nicht zur Regel.',
        };
      }
    }
    const pts = adjustPointsForComplexity(aiResult.rarity, settings);
    return buildAccepted(
      trimmed,
      adopted.normalized,
      pts,
      {
        ...analysis,
        autoCorrectedFrom: analysis.autoCorrectedFrom ?? adopted.autoCorrectedFrom,
      },
      aiResult.reason || 'Bestätigt!'
    );
  }

  if (prompt.category === 'eigene' && analysis.exactMatch) {
    const pts = adjustPointsForComplexity(analysis.estimatedBaseRarity, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Gültiges Wort!');
  }

  return {
    accepted: false,
    word: trimmed,
    normalizedWord: normalized,
    rarityTier: 'ungueltig',
    points: 0,
    depthMeters: 0,
    reason: `„${normalized}“ passt nicht eindeutig zu dieser Frage.`,
  };
}

function adjustPointsForComplexity(basePoints: number, settings: RoomSettings): number {
  let pts = basePoints;
  if (settings.wordComplexity === 'einfach') {
    pts = Math.min(100, Math.round(pts * 1.1 + 5));
  } else if (settings.wordComplexity === 'anspruchsvoll') {
    if (pts < 30) pts = Math.max(8, Math.round(pts * 0.75));
    else pts = Math.min(100, Math.round(pts * 1.12));
  }
  return Math.max(5, Math.min(100, pts));
}

function buildAccepted(
  raw: string,
  normalized: string,
  points: number,
  analysis: DictionaryAnalysis,
  reason: string
): WordValidationResult {
  return {
    accepted: true,
    word: raw,
    normalizedWord: normalized,
    autoCorrectedFrom: analysis.autoCorrectedFrom,
    rarityTier: getTierFromPoints(points),
    points,
    depthMeters: points * 10,
    reason: analysis.autoCorrectedFrom
      ? `Korrigiert: ${analysis.autoCorrectedFrom} → ${normalized}`
      : reason,
    isCompound: analysis.isCompound,
    compoundParts: analysis.compoundParts,
    isCustomWord: analysis.isCustomWord,
  };
}

export function getCategoryLabel(category: CategoryId): string {
  return CATEGORY_LABELS[category] ?? category;
}

export function getPromptById(id: string): PromptDefinition | undefined {
  return PROMPTS_BY_ID.get(id);
}

export function getCategoryPromptCounts(): Partial<Record<CategoryId, number>> {
  const counts: Partial<Record<CategoryId, number>> = {};
  for (const p of PROMPTS) {
    counts[p.category] = (counts[p.category] ?? 0) + 1;
  }
  return counts;
}

export function getPracticePrompt(options?: {
  category?: CategoryId | 'alle';
  difficulty?: Difficulty | 'alle';
  excludeId?: string;
}): PromptDefinition {
  const cat = options?.category && options.category !== 'alle' ? options.category : null;
  const diff = options?.difficulty && options.difficulty !== 'alle' ? options.difficulty : null;
  const excludeId = options?.excludeId?.trim() || '';

  let pool = PROMPTS.filter((p) => {
    if (cat && p.category !== cat) return false;
    if (diff && p.difficulty !== diff) return false;
    return true;
  });
  if (pool.length === 0 && cat) {
    pool = PROMPTS.filter((p) => p.category === cat);
  }
  if (pool.length === 0 && diff) {
    pool = PROMPTS.filter((p) => p.difficulty === diff);
  }
  if (pool.length === 0) {
    pool = PROMPTS;
  }
  const filtered = excludeId && pool.length > 1 ? pool.filter((p) => p.id !== excludeId) : pool;
  const chosen = filtered[Math.floor(Math.random() * filtered.length)] ?? PROMPTS[0];
  return chosen;
}

export const ALL_PROMPTS_COUNT = PROMPTS.length;
