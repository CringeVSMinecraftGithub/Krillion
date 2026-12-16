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
import { PROMPTS_FOOD_HOME } from './promptsFoodHome.ts';
import { PROMPTS_LIFE_FUN_A } from './promptsLifeFunA.ts';
import { PROMPTS_LIFE_FUN_B } from './promptsLifeFunB.ts';
import { PROMPTS_NATURE_GEO, SHARED_WORD_POOLS } from './promptsNatureGeo.ts';
import { PROMPTS_WORK_WORD } from './promptsWorkWord.ts';
import type { PromptDefinition } from './promptTypes.ts';

export type { PromptDefinition } from './promptTypes.ts';

const PROMPTS: PromptDefinition[] = [
  ...PROMPTS_NATURE_GEO,
  ...PROMPTS_FOOD_HOME,
  ...PROMPTS_WORK_WORD,
  ...PROMPTS_CULTURE_SPORT,
  ...PROMPTS_LIFE_FUN_A,
  ...PROMPTS_LIFE_FUN_B,
];

const PROMPTS_BY_ID = new Map<string, PromptDefinition>();
for (const prompt of PROMPTS) {
  PROMPTS_BY_ID.set(prompt.id, prompt);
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
  compoundHeads: Set<string>;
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
  const compoundHeads = new Set<string>();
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
    if (p.compoundHeads) {
      for (const h of p.compoundHeads) {
        const hl = h.trim().toLowerCase();
        if (hl) compoundHeads.add(hl);
      }
    }

    if (p.includePools) {
      for (const poolId of p.includePools) {
        const shared = SHARED_WORD_POOLS[poolId];
        if (shared) {
          for (let i = 0; i < shared.words.length; i++) {
            addWordToIndex(shared.words[i], 'medium', shared.words, i, preferWords, seenPrefer, tierByLoose);
          }
          if (shared.compoundHeads) {
            for (const h of shared.compoundHeads) {
              const hl = h.trim().toLowerCase();
              if (hl) compoundHeads.add(hl);
            }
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

  const resolved: ResolvedPromptIndex = { preferWords, tierByLoose, compoundHeads };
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

function matchCompoundHead(lower: string, index: ResolvedPromptIndex): boolean {
  if (index.compoundHeads.size === 0 || lower.includes(' ')) return false;
  const variants = new Set<string>([lower, ...generateMorphVariants(lower)]);
  for (const candidate of variants) {
    for (const head of index.compoundHeads) {
      if (candidate.length > head.length && candidate.endsWith(head)) {
        return true;
      }
    }
  }
  return false;
}

// ======================== GEMINI SEMANTIC VALIDATOR ========================

interface SemanticDecision {
  fits: boolean;
  rarity: number;
  corrected?: string;
  reason: string;
}

const GEMINI_TIMEOUT_MS = 5000;
const SEMANTIC_CACHE_MAX = 4000;
const semanticCache = new Map<string, SemanticDecision>();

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

async function evaluateSemanticWithGemini(
  prompt: PromptDefinition,
  word: string,
  difficulty: Difficulty
): Promise<SemanticDecision | null> {
  const client = getGeminiClient();
  if (!client) return null;

  const cacheKey = `${prompt.id}::${looseMatchKey(word) || word.toLowerCase()}`;
  const cached = semanticCache.get(cacheKey);
  if (cached) {
    // Refresh LRU order
    semanticCache.delete(cacheKey);
    semanticCache.set(cacheKey, cached);
    return cached;
  }

  const strictnessNote =
    difficulty === 'schwer'
      ? 'Strenge Bewertung: klare, treffende Antworten verlangen, keine extrem weit hergeholten Bezüge.'
      : 'Faire, alltagsnahe Partyspiel-Bewertung: wenn normale Freunde am Tisch „ja, das zählt!“ sagen würden, akzeptiere es.';

  const input = [
    'Du bist ein fairer, schneller Schiedsrichter für ein deutsches Wort-Partyspiel (wie Krillion.io / Stadt-Land-Fluss).',
    `Frage: „${prompt.promptText}“`,
    prompt.constraintHint ? `Hinweis: ${prompt.constraintHint}` : '',
    `Eingabe des Spielers: „${word}“`,
    strictnessNote,
    'Regeln:',
    '- Akzeptiere sowohl einzelne Wörter als auch reale Mehrwort-Begriffe, Namen, Titel, Marken, Gerichte und Spiele (z. B. „Spiel des Lebens“, „Star Wars“, „kurze Hose“, „Hose“, „Hemd“).',
    '- Akzeptiere Pluralformen, feminine Formen, gebräuchliche Synonyme, gängige Abkürzungen und offensichtliche kleine Tippfehler (1–2 Zeichen) — schreibe bei Tippfehlern oder Kleinschreibung die korrekte Schreibweise in "corrected".',
    '- Lehne Fantasiewörter, Buchstabensalat, nicht existierende Titel, thematisch unpassende Begriffe und billige generische Füll-Adjektive (z. B. „großer Hund“, „altes Auto“, „roter Ball“) ab.',
    '- Gib "rarity" als Ganzzahl von 10 (sehr häufig / offensichtlich) bis 98 (sehr selten / kreativ) an.',
    '- Gib "reason" als sehr kurzes, freundliches deutsches Feedback (max. 7 Wörter).',
  ]
    .filter(Boolean)
    .join('\n');

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    const requestPromise = client.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input,
      store: false,
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            fits: {
              type: 'boolean',
              description: 'Ob die Eingabe als gültige Antwort zur Frage zählt.',
            },
            rarity: {
              type: 'integer',
              description: 'Ganzzahl von 10 (sehr häufig) bis 98 (sehr selten).',
            },
            corrected: {
              type: 'string',
              description: 'Korrekte deutsche/offizielle Schreibweise des Begriffs oder leerer String.',
            },
            reason: {
              type: 'string',
              description: 'Sehr kurzes deutsches Feedback (max. 7 Wörter).',
            },
          },
          required: ['fits', 'rarity', 'reason'],
        },
      },
    } as Parameters<typeof client.interactions.create>[0]);

    const timeoutPromise = new Promise<null>((resolve) => {
      timeoutHandle = setTimeout(() => resolve(null), GEMINI_TIMEOUT_MS);
    });

    const interaction = await Promise.race([requestPromise, timeoutPromise]);
    if (!interaction) return null;

    const rawText =
      (interaction as { output_text?: string }).output_text ??
      ((interaction as { outputs?: Array<{ text?: string }> }).outputs?.find((o) => typeof o.text === 'string')
        ?.text ??
        '');
    if (!rawText) return null;

    const parsed = JSON.parse(rawText) as {
      fits?: boolean;
      rarity?: number;
      corrected?: string;
      reason?: string;
    };

    let rarity = Number(parsed.rarity);
    if (!Number.isFinite(rarity)) rarity = 50;
    if (rarity >= 1 && rarity <= 9) rarity = Math.round(rarity * 10);
    rarity = Math.min(98, Math.max(8, Math.round(rarity)));

    const decision: SemanticDecision = {
      fits: Boolean(parsed.fits),
      rarity,
      corrected: typeof parsed.corrected === 'string' ? normalizeWhitespace(parsed.corrected) : undefined,
      reason: typeof parsed.reason === 'string' ? parsed.reason.trim() : '',
    };

    setCachedDecision(cacheKey, decision);
    return decision;
  } catch {
    return null;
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

  let pool = PROMPTS.filter((p) => enabled.has(p.category));
  if (settings.difficulty === 'leicht') {
    const easyFirst = pool.filter((p) => p.difficulty === 'leicht' || p.difficulty === 'mittel');
    if (easyFirst.length >= 8) pool = easyFirst;
  } else if (settings.difficulty === 'schwer') {
    const hardFirst = pool.filter((p) => p.difficulty === 'mittel' || p.difficulty === 'schwer');
    if (hardFirst.length >= 8) pool = hardFirst;
  }

  if (pool.length === 0) pool = [...PROMPTS];

  if (settings.promptOrder === 'thematisch') {
    pool = [...pool].sort((a, b) => a.category.localeCompare(b.category));
  } else {
    pool = fisherYatesShuffle(pool);
    for (let i = 1; i < pool.length; i++) {
      if (pool[i].category === pool[i - 1].category) {
        const swapIdx = pool.findIndex((p, idx) => idx > i && p.category !== pool[i - 1].category);
        if (swapIdx !== -1) {
          [pool[i], pool[swapIdx]] = [pool[swapIdx], pool[i]];
        }
      }
    }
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

  const index = getPromptIndex(prompt);
  const allowMultiWord = prompt.mode === 'semantic' || prompt.allowMultiWord === true;

  // Analyze word/phrase with multi-word & obvious-typo auto-correction
  const analysis = germanDict.analyzeWord(trimmed, settings.customWords, index.preferWords, {
    allowMultiWord,
  });

  if (!analysis.isValidWord) {
    // Allow Gemini to judge plausible unlisted foreign/proper-noun titles (e.g. "Talisman: Die magische Suche")
    if (prompt.mode === 'semantic' && analysis.plausiblePhrase && isGeminiConfigured()) {
      const aiResult = await evaluateSemanticWithGemini(prompt, trimmed, settings.difficulty);
      if (aiResult) {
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
        const defaultDisplay = formatDisplayPhrase(trimmed);
        const adopted = adoptAiCorrection(trimmed, defaultDisplay, aiResult.corrected, settings.maxWordLength);
        const umlautErr = checkUmlautPolicy(trimmed, adopted.normalized, settings);
        if (umlautErr) return umlautErr;
        const pts = adjustPointsForComplexity(aiResult.rarity, settings);
        return buildAccepted(
          trimmed,
          adopted.normalized,
          pts,
          { ...analysis, autoCorrectedFrom: adopted.autoCorrectedFrom },
          aiResult.reason || 'Bestätigt!'
        );
      }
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
  const lower = normalized.toLowerCase();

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

  if (prompt.mode === 'structural' && prompt.structuralCheck) {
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

    const tierHit = matchPromptIndex(normalized, index);
    let basePts = check.rarityOverride ?? analysis.estimatedBaseRarity;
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
    if (check.rarityOverride !== undefined) {
      basePts = Math.round(check.rarityOverride * 0.6 + analysis.estimatedBaseRarity * 0.4);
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

  // 2. Fast offline compound-head match (including plural/umlaut variants, e.g. Wanderschuhe, Leinenhemden)
  if (matchCompoundHead(lower, index)) {
    const basePts = Math.min(92, Math.max(44, analysis.estimatedBaseRarity + 10));
    const pts = adjustPointsForComplexity(basePts, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Starkes Kompositum!');
  }

  // 3. Semantic AI check for valid words/phrases not yet in curated offline lists
  const aiResult = await evaluateSemanticWithGemini(prompt, normalized, settings.difficulty);
  if (aiResult) {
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

  if (prompt.category === 'eigene') {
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

export const ALL_PROMPTS_COUNT = PROMPTS.length;
