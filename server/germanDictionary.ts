import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
import nspell from 'nspell';

function loadDictionaryDeSync(): { aff: Buffer; dic: Buffer } {
  const candidates: string[] = [
    path.resolve(process.cwd(), 'node_modules', 'dictionary-de'),
  ];
  try {
    const resolved = (import.meta as { resolve?: (id: string) => string }).resolve?.('dictionary-de');
    if (resolved) candidates.unshift(path.dirname(fileURLToPath(resolved)));
  } catch {}
  try {
    const req = createRequire(import.meta.url);
    candidates.push(path.dirname(req.resolve('dictionary-de')));
  } catch {}

  for (const dir of candidates) {
    const affPath = path.join(dir, 'index.aff');
    const dicPath = path.join(dir, 'index.dic');
    if (fs.existsSync(affPath) && fs.existsSync(dicPath)) {
      return {
        aff: fs.readFileSync(affPath),
        dic: fs.readFileSync(dicPath),
      };
    }
  }
  throw new Error('Deutsches Wörterbuch (dictionary-de) wurde nicht gefunden.');
}

export interface DictionaryAnalysis {
  isValidWord: boolean;
  normalizedWord: string;
  autoCorrectedFrom?: string;
  exactMatch: boolean;
  isCompound: boolean;
  compoundParts?: string[];
  isCustomWord: boolean;
  caseMismatchOnly: boolean;
  correctedCaseForm?: string;
  eszettHint?: string;
  suggestions: string[];
  estimatedBaseRarity: number;
  explanation: string;
}

const SUPPLEMENTAL_GERMAN_WORDS: string[] = [
  // Städte & Länder
  'Hamburg', 'Berlin', 'München', 'Köln', 'Frankfurt', 'Stuttgart', 'Düsseldorf', 'Leipzig',
  'Dortmund', 'Essen', 'Bremen', 'Dresden', 'Hannover', 'Nürnberg', 'Duisburg', 'Bochum',
  'Wuppertal', 'Bielefeld', 'Bonn', 'Münster', 'Karlsruhe', 'Mannheim', 'Augsburg', 'Wiesbaden',
  'Gelsenkirchen', 'Mönchengladbach', 'Braunschweig', 'Chemnitz', 'Kiel', 'Aachen', 'Halle',
  'Magdeburg', 'Freiburg', 'Krefeld', 'Lübeck', 'Oberhausen', 'Erfurt', 'Mainz', 'Rostock',
  'Kassel', 'Hagen', 'Saarbrücken', 'Hamm', 'Potsdam', 'Ludwigshafen', 'Oldenburg', 'Leverkusen',
  'Osnabrück', 'Solingen', 'Heidelberg', 'Herne', 'Neuss', 'Darmstadt', 'Paderborn', 'Regensburg',
  'Ingolstadt', 'Würzburg', 'Fürth', 'Wolfsburg', 'Offenbach', 'Ulm', 'Heilbronn', 'Pforzheim',
  'Göttingen', 'Trier', 'Koblenz', 'Erlangen', 'Jena', 'Flensburg', 'Lüneburg', 'Brandenburg',
  'Aschaffenburg', 'Quedlinburg', 'Naumburg', 'Coburg', 'Marburg', 'Offenburg', 'Rothenburg',
  'Wittenberg', 'Bamberg', 'Passau', 'Weimar', 'Schwerin', 'Konstanz', 'Tübingen', 'Bayreuth',
  'Wien', 'Graz', 'Linz', 'Salzburg', 'Innsbruck', 'Klagenfurt', 'Bregenz', 'Zürich', 'Genf',
  'Basel', 'Lausanne', 'Bern', 'Luzern', 'Vaduz', 'Luxemburg', 'Tokio', 'Kyoto', 'Osaka',
  'Sapporo', 'Oslo', 'Kairo', 'Porto', 'Quito', 'Bilbao', 'Palermo', 'Toronto', 'Chicago',
  'Monaco', 'Taranto', 'Aleppo', 'Maputo', 'Montevideo', 'Santiago', 'Sacramento', 'Orlando', 'Toledo', 'Neubrandenburg',
  'Marrakesch', 'Reykjavik', 'Helsinki', 'Prag', 'Warschau', 'Budapest',
  'Athen', 'Rom', 'Mailand', 'Venedig', 'Madrid', 'Barcelona', 'Lissabon', 'Paris', 'Brüssel',
  'Amsterdam', 'London', 'Dublin', 'Kopenhagen', 'Stockholm', 'Sydney', 'Melbourne',
  'Deutschland', 'Österreich', 'Schweiz', 'Frankreich', 'Italien', 'Spanien', 'Portugal',
  'Belgien', 'Niederlande', 'Dänemark', 'Norwegen', 'Schweden', 'Finnland', 'Island', 'Irland',
  'Polen', 'Tschechien', 'Ungarn', 'Griechenland', 'Kroatien', 'Japan', 'China', 'Indien',
  'Brasilien', 'Argentinien', 'Chile', 'Peru', 'Mexiko', 'Kanada', 'Australien', 'Neuseeland',
  'Ägypten', 'Marokko', 'Kenia', 'Südafrika', 'Thailand', 'Vietnam', 'Indonesien',
  // Tiere
  'Blobfisch', 'Quastenflosser', 'Nautilus', 'Axolotl', 'Schnabeltier', 'Bärtierchen',
  'Vampirtintenfisch', 'Riemenfisch', 'Tiefseeangler', 'Riesenkalamar', 'Mantarochen', 'Hammerhai',
  'Walhai', 'Blauwal', 'Pottwal', 'Buckelwal', 'Beluga', 'Narwal', 'Dugong', 'Seekuh',
  'Seegurke', 'Seeanemone', 'Seepferdchen', 'Seeigel', 'Seestern', 'Seelöwe', 'Seehund',
  'Krake', 'Oktopus', 'Kalmar', 'Sepia', 'Qualle', 'Leuchtqualle', 'Krill', 'Garnele', 'Hummer',
  'Languste', 'Einsiedlerkrebs', 'Pfeilschwanzkrebs', 'Schwertfisch', 'Kugelfisch', 'Feuerfisch',
  'Clownfisch', 'Muräne', 'Barrakuda', 'Thunfisch', 'Lachs', 'Forelle', 'Zitteraal', 'Rochen',
  'Delfin', 'Orca', 'Schwertwal', 'Tümmler', 'Okapi', 'Tapir', 'Gürteltier', 'Faultier',
  'Ameisenbär', 'Koboldmaki', 'Schuppentier', 'Nasenbär', 'Waschbär', 'Erdmännchen', 'Känguru',
  'Koala', 'Wombat', 'Kiwi', 'Kakadu', 'Kolibri', 'Albatros', 'Pinguin', 'Flamingo', 'Pelikan',
  'Tukan', 'Eisvogel', 'Chamäleon', 'Leguan', 'Gecko', 'Komodowaran', 'Krokodil', 'Schildkröte',
  // Alltag, Essen, Technik, Instrumente
  'U-Boot', 'Segelboot', 'Ruderboot', 'Kajak', 'Kanu', 'Gondel', 'Katamaran', 'Tretboot',
  'Schlauchboot', 'Floß', 'Fähre', 'Eisbrecher', 'U-Bahn', 'Straßenbahn', 'S-Bahn', 'Seilbahn',
  'Schwebebahn', 'Magnetschwebebahn', 'Heißluftballon', 'Zeppelin', 'Segelflugzeug', 'Hubschrauber',
  'Raumschiff', 'Rakete', 'Einrad', 'Skateboard', 'Longboard', 'Inlineskates', 'Schlitten',
  'Tretroller', 'E-Scooter', 'Rikscha', 'Schubkarre', 'Bollerwagen',
  'Xylofon', 'Xylophon', 'Marimba', 'Vibraphon', 'Cembalo', 'Akkordeon', 'Dudelsack', 'Alphorn',
  'Theremin', 'Didgeridoo', 'Balalaika', 'Sitar', 'Ukulele', 'Mandoline', 'Banjo', 'Kontrabass',
  'Cello', 'Bratsche', 'Violine', 'Geige', 'Harfe', 'Pauke', 'Triangel', 'Glockenspiel',
  'Oboe', 'Fagott', 'Klarinette', 'Saxofon', 'Saxophon', 'Querflöte', 'Blockflöte', 'Panflöte',
  'Posaune', 'Tuba', 'Trompete', 'Klavier', 'Flügel', 'Orgel', 'Schlagzeug', 'Cajon', 'Tamburin',
  'Quiche', 'Croissant', 'Gnocchi', 'Tiramisu', 'Paella', 'Couscous', 'Falafel', 'Hummus',
  'Kimchi', 'Sushi', 'Ramen', 'Matcha', 'Avocado', 'Artischocke', 'Aubergine', 'Zucchini',
  'Kohlrabi', 'Pastinake', 'Schwarzwurzel', 'Topinambur', 'Physalis', 'Kumquat', 'Granatapfel',
  'Sternfrucht', 'Drachenfrucht', 'Litschi', 'Maracuja', 'Kurkuma', 'Safran', 'Koriander',
  'Kühlschrank', 'Gefrierfach', 'Butterbrot', 'Marmelade', 'Frischkäse', 'Joghurt', 'Müsli',
  'Cornflakes', 'Haferflocken', 'Spiegelei', 'Rührei', 'Pfannkuchen', 'Brötchen', 'Brezel',
  'Schraubendreher', 'Bohrmaschine', 'Wasserwaage', 'Zollstock', 'Staubsauger', 'Kaffeemaschine',
  'Spülmaschine', 'Waschmaschine', 'Toaster', 'Mikrowelle', 'Zahnbürste', 'Zahnpasta',
  'Shampoo', 'Duschgel', 'Handtuch', 'Föhn', 'Rasierer', 'Klobürste', 'Toilettenpapier',
  'Schifffahrt', 'Sauerstoffflasche', 'Balletttänzer', 'Brennnessel', 'Süßigkeit', 'Gummibärchen',
  'Schokolade', 'Chips', 'Popcorn', 'Lakritz', 'Kaugummi', 'Bonbon', 'Lutscher', 'Eiscreme',
];

const COMMON_WORDS_SET = new Set<string>([
  'hund', 'katze', 'maus', 'fisch', 'vogel', 'pferd', 'kuh', 'schwein', 'tier', 'löwe', 'tiger',
  'bär', 'wolf', 'fuchs', 'hase', 'ente', 'huhn', 'schaf', 'ziege', 'affe', 'elefant', 'giraffe',
  'haus', 'tür', 'tisch', 'stuhl', 'bett', 'schrank', 'lampe', 'sofa', 'fenster', 'glas', 'tasse',
  'teller', 'gabel', 'messer', 'löffel', 'topf', 'pfanne', 'auto', 'bus', 'zug', 'fahrrad',
  'flugzeug', 'schiff', 'boot', 'bahn', 'motorrad', 'roller', 'berlin', 'münchen', 'hamburg',
  'köln', 'frankfurt', 'stuttgart', 'deutschland', 'frankreich', 'italien', 'spanien', 'europa',
  'apfel', 'banane', 'birne', 'orange', 'brot', 'käse', 'wurst', 'milch', 'wasser', 'kaffee',
  'tee', 'saft', 'bier', 'wein', 'pizza', 'pasta', 'suppe', 'salat', 'kuchen', 'ei', 'butter',
  'zucker', 'salz', 'kartoffel', 'tomate', 'gurke', 'zwiebel', 'möhre', 'karotte', 'erdbeere',
  'klavier', 'gitarre', 'flöte', 'geige', 'trommel', 'trompete', 'fußball', 'tennis', 'schwimmen',
  'laufen', 'lesen', 'schreiben', 'schlafen', 'essen', 'trinken', 'gehen', 'sehen', 'machen',
  'rot', 'blau', 'grün', 'gelb', 'schwarz', 'weiß', 'groß', 'klein', 'gut', 'schlecht', 'neu',
  'alt', 'schön', 'baum', 'blume', 'wald', 'berg', 'fluss', 'meer', 'see', 'sonne', 'mond',
  'stern', 'regen', 'schnee', 'wind', 'wolke', 'hammer', 'zange', 'säge', 'bohrer', 'schere',
  'stift', 'buch', 'heft', 'papier', 'handy', 'computer', 'fernseher', 'uhr', 'brille', 'schuh',
  'hose', 'hemd', 'jacke', 'kleid', 'mütze', 'socke', 'arzt', 'lehrer', 'koch', 'bäcker', 'maler',
]);

const FUGENLAUTE = ['', 's', 'es', 'n', 'en', 'e', 'er', 'ens'];

/**
 * Computes Damerau-Levenshtein distance (includes adjacent character transpositions as distance 1)
 */
function damerauLevenshtein(a: string, b: string): number {
  const alen = a.length;
  const blen = b.length;
  if (Math.abs(alen - blen) > 2) return 99;
  const dp: number[][] = Array.from({ length: alen + 1 }, () => Array(blen + 1).fill(0));
  for (let i = 0; i <= alen; i++) dp[i][0] = i;
  for (let j = 0; j <= blen; j++) dp[0][j] = j;

  for (let i = 1; i <= alen; i++) {
    for (let j = 1; j <= blen; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[alen][blen];
}

class GermanDictionaryEngine {
  private spell: ReturnType<typeof nspell> | null = null;
  private initialized = false;
  private supplementalSet: Set<string>;
  private supplementalLowerMap: Map<string, string>;
  private compoundCache: Map<string, string[] | null>;

  constructor() {
    this.supplementalSet = new Set();
    this.supplementalLowerMap = new Map();
    this.compoundCache = new Map();
  }

  private ensureInitialized(): ReturnType<typeof nspell> {
    if (!this.initialized || !this.spell) {
      const dict = loadDictionaryDeSync();
      this.spell = nspell(dict);
      for (const w of SUPPLEMENTAL_GERMAN_WORDS) {
        this.spell.add(w);
        this.supplementalSet.add(w);
        this.supplementalLowerMap.set(w.toLowerCase(), w);
      }
      this.initialized = true;
    }
    return this.spell;
  }

  public warmup(): void {
    this.ensureInitialized();
  }

  public isExactWord(token: string): boolean {
    return this.isSingleTokenValid(token);
  }

  private isSingleTokenValid(token: string): boolean {
    const spell = this.ensureInitialized();
    if (this.supplementalSet.has(token)) return true;
    return spell.correct(token);
  }

  private capitalizeFirst(s: string): string {
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private isValidGermanChars(word: string): boolean {
    return /^[A-Za-zÄÖÜäöüßéèêàâôûíóúÉÈÊÀÂÔÛÍÓÚ]+(?:-[A-Za-zÄÖÜäöüßéèêàâôûíóúÉÈÊÀÂÔÛÍÓÚ]+)*$/.test(
      word
    );
  }

  public decomposeCompound(word: string, depth = 0): string[] | null {
    this.ensureInitialized();
    if (depth > 3 || word.length < 6) return null;
    const cacheKey = `${depth}:${word}`;
    if (this.compoundCache.has(cacheKey)) {
      return this.compoundCache.get(cacheKey) ?? null;
    }

    const isStartsUpper = /^[A-ZÄÖÜ]/.test(word);

    for (let i = 3; i <= word.length - 3; i++) {
      const leftRaw = word.slice(0, i);
      const rightRaw = word.slice(i);
      const rightCandidate = isStartsUpper ? this.capitalizeFirst(rightRaw) : rightRaw.toLowerCase();

      if (!this.isSingleTokenValid(rightCandidate)) {
        let rightParts: string[] | null = null;
        if (depth <= 1 && rightRaw.length >= 6) {
          rightParts = this.decomposeCompound(rightCandidate, depth + 1);
        }
        if (!rightParts) continue;

        const leftMatched = this.matchLeftPart(leftRaw, depth);
        if (leftMatched) {
          const result = [...leftMatched, ...rightParts];
          this.compoundCache.set(cacheKey, result);
          return result;
        }
        continue;
      }

      const leftMatched = this.matchLeftPart(leftRaw, depth);
      if (leftMatched) {
        const result = [...leftMatched, rightCandidate];
        this.compoundCache.set(cacheKey, result);
        return result;
      }
    }

    this.compoundCache.set(cacheKey, null);
    return null;
  }

  private matchLeftPart(leftRaw: string, depth: number): string[] | null {
    const leftLower = leftRaw.toLowerCase();
    for (const fuge of FUGENLAUTE) {
      if (fuge && !leftLower.endsWith(fuge)) continue;
      const stem = fuge ? leftRaw.slice(0, leftRaw.length - fuge.length) : leftRaw;
      if (stem.length < 3) continue;

      const stemCap = this.capitalizeFirst(stem);
      const stemLow = stem.toLowerCase();

      if (this.isSingleTokenValid(stemCap)) return [stemCap];
      if (this.isSingleTokenValid(stemLow)) return [stemLow];

      if (!fuge) {
        if (this.isSingleTokenValid(stemLow + 'en')) return [stemLow + 'en'];
        if (this.isSingleTokenValid(stemLow + 'n')) return [stemLow + 'n'];
        if (stemLow.endsWith('e') && this.isSingleTokenValid(stemLow + 'n')) return [stemLow + 'n'];
      }

      if (depth <= 1 && stem.length >= 6) {
        const leftSub = this.decomposeCompound(stemCap, depth + 1);
        if (leftSub) return leftSub;
      }
    }
    return null;
  }

  /**
   * Checks if an input word is an *obvious* typo of a real German word.
   * Only returns a match when unambiguous (casing, ß/ss, ae/oe/ue umlaut expansion, or unique distance-1 typo on >= 5-char words).
   */
  private findObviousCorrection(
    trimmed: string,
    preferWords?: string[]
  ): { corrected: string; isCompound: boolean; compoundParts?: string[]; reason: string } | null {
    // A) Capitalization-only difference (e.g. "qualle" -> "Qualle", "tiefseefisch" -> "Tiefseefisch")
    const capForm = this.capitalizeFirst(trimmed.toLowerCase());
    if (trimmed !== capForm) {
      const supp = this.supplementalLowerMap.get(trimmed.toLowerCase());
      if (supp) {
        return { corrected: supp, isCompound: false, reason: 'Großschreibung korrigiert' };
      }
      if (this.isSingleTokenValid(capForm)) {
        return { corrected: capForm, isCompound: false, reason: 'Großschreibung korrigiert' };
      }
      const comp = this.decomposeCompound(capForm);
      if (comp) {
        return { corrected: capForm, isCompound: true, compoundParts: comp, reason: 'Großschreibung korrigiert' };
      }
    }

    const lowerForm = trimmed.toLowerCase();
    if (trimmed !== lowerForm && this.isSingleTokenValid(lowerForm)) {
      return { corrected: lowerForm, isCompound: false, reason: 'Kleinschreibung korrigiert' };
    }

    // B) ß / ss swap
    const eszettCandidates = [
      trimmed.replace(/ss/g, 'ß'),
      trimmed.replace(/ß/g, 'ss'),
      capForm.replace(/ss/g, 'ß'),
      capForm.replace(/ß/g, 'ss'),
    ];
    for (const v of eszettCandidates) {
      if (v === trimmed) continue;
      if (this.isSingleTokenValid(v)) {
        return { corrected: v, isCompound: false, reason: 'ß/ss-Schreibung korrigiert' };
      }
    }

    // C) Umlaut digraphs (ae -> ä, oe -> ö, ue -> ü)
    if (/(ae|oe|ue)/i.test(trimmed)) {
      const umlauted = trimmed
        .replace(/Ae/g, 'Ä')
        .replace(/Oe/g, 'Ö')
        .replace(/Ue/g, 'Ü')
        .replace(/ae/g, 'ä')
        .replace(/oe/g, 'ö')
        .replace(/ue/g, 'ü');
      const umlautCap = this.capitalizeFirst(umlauted);
      for (const cand of [umlauted, umlautCap]) {
        if (cand !== trimmed) {
          if (this.isSingleTokenValid(cand)) {
            return { corrected: cand, isCompound: false, reason: 'Umlaut korrigiert' };
          }
          const comp = this.decomposeCompound(cand);
          if (comp) {
            return { corrected: cand, isCompound: true, compoundParts: comp, reason: 'Umlaut korrigiert' };
          }
        }
      }
    }

    // D) Obvious single-character typo (Damerau-Levenshtein === 1) for words >= 5 letters
    if (trimmed.length >= 5) {
      // First check if there is an exact distance-1 match in prompt-preferred words
      if (preferWords && preferWords.length > 0) {
        const prefMatches = new Set<string>();
        for (const pw of preferWords) {
          if (damerauLevenshtein(lowerForm, pw.toLowerCase()) === 1) {
            prefMatches.add(this.supplementalLowerMap.get(pw.toLowerCase()) ?? this.capitalizeFirst(pw));
          }
        }
        if (prefMatches.size === 1) {
          const only = Array.from(prefMatches)[0];
          return { corrected: only, isCompound: false, reason: 'Tippfehler automatisch korrigiert' };
        }
      }

      // Check Hunspell suggestions at Damerau-Levenshtein distance === 1
      const spell = this.ensureInitialized();
      const rawSuggestions = spell.suggest(capForm).concat(spell.suggest(lowerForm));
      const dist1Candidates = new Set<string>();
      for (const s of rawSuggestions) {
        if (s.includes(' ') || s.includes('-')) continue;
        const d = damerauLevenshtein(lowerForm, s.toLowerCase());
        if (d === 1 && this.isSingleTokenValid(s)) {
          dist1Candidates.add(s);
        }
      }

      // Also check supplemental dictionary for distance-1 matches (e.g. "Qustenfosser" -> "Quastenflosser")
      for (const sw of this.supplementalSet) {
        if (damerauLevenshtein(lowerForm, sw.toLowerCase()) === 1) {
          dist1Candidates.add(sw);
        }
      }

      // Only auto-correct if there is a SINGLE unambiguous match!
      if (dist1Candidates.size === 1) {
        const only = Array.from(dist1Candidates)[0];
        return { corrected: only, isCompound: false, reason: 'Tippfehler automatisch korrigiert' };
      }
    }

    return null;
  }

  public analyzeWord(
    rawInput: string,
    customWords: string[] = [],
    preferWords?: string[]
  ): DictionaryAnalysis {
    const spell = this.ensureInitialized();
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return {
        isValidWord: false,
        normalizedWord: '',
        exactMatch: false,
        isCompound: false,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: 0,
        explanation: 'Bitte gib ein Wort ein.',
      };
    }

    const customMatch = customWords.find(
      (cw) => cw.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (customMatch) {
      return {
        isValidWord: true,
        normalizedWord: customMatch.trim(),
        exactMatch: true,
        isCompound: false,
        isCustomWord: true,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: 75,
        explanation: 'Eigenes Wort akzeptiert.',
      };
    }

    // Exact curated prompt-list match (supports multi-word, accented & alphanumeric entries like "San Marino", "Crème fraîche", "3D-Drucker")
    if (preferWords && preferWords.length > 0) {
      const collapsedLower = trimmed.replace(/\s+/g, ' ').toLowerCase();
      const prefExact = preferWords.find((pw) => pw.trim().toLowerCase() === collapsedLower);
      if (prefExact) {
        const display =
          this.supplementalLowerMap.get(collapsedLower) ??
          prefExact
            .trim()
            .split(' ')
            .map((part, idx) => (idx === 0 ? this.capitalizeFirst(part) : part))
            .join(' ');
        return {
          isValidWord: true,
          normalizedWord: display,
          exactMatch: true,
          isCompound: display.includes('-') || display.includes(' '),
          isCustomWord: false,
          caseMismatchOnly: false,
          suggestions: [],
          estimatedBaseRarity: this.estimateBaseRarity(display, false, 1),
          explanation: 'Gültiger Begriff bestätigt.',
        };
      }
    }

    if (!this.isValidGermanChars(trimmed)) {
      return {
        isValidWord: false,
        normalizedWord: trimmed,
        exactMatch: false,
        isCompound: false,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: 0,
        explanation: 'Nur deutsche Buchstaben erlaubt.',
      };
    }

    // Hyphenated words
    if (trimmed.includes('-')) {
      if (this.isSingleTokenValid(trimmed)) {
        return {
          isValidWord: true,
          normalizedWord: trimmed,
          exactMatch: true,
          isCompound: true,
          compoundParts: trimmed.split('-'),
          isCustomWord: false,
          caseMismatchOnly: false,
          suggestions: [],
          estimatedBaseRarity: this.estimateBaseRarity(trimmed, true, 2),
          explanation: 'Gültig.',
        };
      }
      const parts = trimmed.split('-');
      const allPartsValid = parts.every(
        (p) =>
          p.length >= 1 &&
          (p.length === 1
            ? /^[A-ZÄÖÜ]$/.test(p)
            : this.isSingleTokenValid(p) || this.isSingleTokenValid(this.capitalizeFirst(p)))
      );
      if (allPartsValid && parts.length <= 3) {
        return {
          isValidWord: true,
          normalizedWord: trimmed,
          exactMatch: false,
          isCompound: true,
          compoundParts: parts,
          isCustomWord: false,
          caseMismatchOnly: false,
          suggestions: [],
          estimatedBaseRarity: this.estimateBaseRarity(trimmed, true, parts.length),
          explanation: `Gültige Wortverbindung (${parts.join(' + ')}).`,
        };
      }
    }

    // 1. Exact dictionary match
    if (this.isSingleTokenValid(trimmed)) {
      return {
        isValidWord: true,
        normalizedWord: trimmed,
        exactMatch: true,
        isCompound: false,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: this.estimateBaseRarity(trimmed, false, 1),
        explanation: 'Im deutschen Wörterbuch bestätigt.',
      };
    }

    // 2. Compound decomposition
    const compoundParts = this.decomposeCompound(trimmed);
    if (compoundParts && compoundParts.length >= 2) {
      return {
        isValidWord: true,
        normalizedWord: trimmed,
        exactMatch: false,
        isCompound: true,
        compoundParts,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: this.estimateBaseRarity(trimmed, true, compoundParts.length),
        explanation: `Kompositum (${compoundParts.join(' + ')}).`,
      };
    }

    // 3. Obvious typo auto-correction (ONLY when unambiguously clear!)
    const obvious = this.findObviousCorrection(trimmed, preferWords);
    if (obvious) {
      return {
        isValidWord: true,
        normalizedWord: obvious.corrected,
        autoCorrectedFrom: trimmed,
        exactMatch: false,
        isCompound: obvious.isCompound,
        compoundParts: obvious.compoundParts,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: this.estimateBaseRarity(
          obvious.corrected,
          obvious.isCompound,
          obvious.compoundParts?.length ?? 1
        ),
        explanation: `${obvious.reason}: „${trimmed}“ → „${obvious.corrected}“.`,
      };
    }

    // 4. Ambiguous or invalid word -> reject with suggestion if available
    const rawSuggestions = spell.suggest(trimmed).slice(0, 3);
    return {
      isValidWord: false,
      normalizedWord: trimmed,
      exactMatch: false,
      isCompound: false,
      isCustomWord: false,
      caseMismatchOnly: false,
      suggestions: rawSuggestions,
      estimatedBaseRarity: 0,
      explanation:
        rawSuggestions.length > 0
          ? `„${trimmed}“ nicht eindeutig erkannt. Meintest du ${rawSuggestions.map((s) => `„${s}“`).join(' oder ')}?`
          : `„${trimmed}“ ist kein anerkanntes deutsches Wort.`,
    };
  }

  private estimateBaseRarity(word: string, isCompound: boolean, partsCount: number): number {
    const lower = word.toLowerCase();
    const len = word.length;
    const rareChars = (lower.match(/[qxy]/g) ?? []).length;
    const specialChars = (lower.match(/[vjßäöü]/g) ?? []).length;
    const clusters = (lower.match(/(sch|chs|tz|ck|pf|ph|th|rh|qu)/g) ?? []).length;
    const doubleLetters = (lower.match(/([a-zäöüß])\1/g) ?? []).length;

    if (COMMON_WORDS_SET.has(lower)) {
      const commonScore =
        7 +
        Math.min(7, Math.max(0, len - 3)) +
        rareChars * 3 +
        specialChars +
        (isCompound ? 3 : 0);
      return Math.min(23, Math.max(7, commonScore));
    }

    let score = 20;
    score += Math.min(26, Math.round(Math.max(0, len - 4) * 2.3));
    score += rareChars * 8;
    score += specialChars * 3;
    score += clusters * 3;
    score += doubleLetters * 2;
    if (isCompound) {
      score += 12 + Math.min(Math.max(0, partsCount - 2), 3) * 8;
    }
    if (this.supplementalSet.has(word)) {
      score += 10;
    }

    return Math.min(96, Math.max(16, score));
  }
}

export const germanDict = new GermanDictionaryEngine();
