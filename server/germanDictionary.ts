import dict from 'dictionary-de';
import nspell from 'nspell';

export interface DictionaryAnalysis {
  isValidWord: boolean;
  normalizedWord: string;
  exactMatch: boolean;
  isCompound: boolean;
  compoundParts?: string[];
  isCustomWord: boolean;
  caseMismatchOnly: boolean;
  correctedCaseForm?: string;
  eszettHint?: string;
  suggestions: string[];
  estimatedBaseRarity: number; // 10 (common) to 98 (very rare)
  explanation: string;
}

// Curated German proper nouns, geographical names, rare fauna/flora, loanwords, and Krillion favorites
// that Hunspell base dictionaries sometimes omit or treat as non-standard.
const SUPPLEMENTAL_GERMAN_WORDS: string[] = [
  // Deutsche & DACH-Städte (-burg, -berg, -stadt, -furt, etc.)
  'Hamburg', 'Berlin', 'München', 'Köln', 'Frankfurt', 'Stuttgart', 'Düsseldorf', 'Leipzig',
  'Dortmund', 'Essen', 'Bremen', 'Dresden', 'Hannover', 'Nürnberg', 'Duisburg', 'Bochum',
  'Wuppertal', 'Bielefeld', 'Bonn', 'Münster', 'Karlsruhe', 'Mannheim', 'Augsburg', 'Wiesbaden',
  'Gelsenkirchen', 'Mönchengladbach', 'Braunschweig', 'Chemnitz', 'Kiel', 'Aachen', 'Halle',
  'Magdeburg', 'Freiburg', 'Krefeld', 'Lübeck', 'Oberhausen', 'Erfurt', 'Mainz', 'Rostock',
  'Kassel', 'Hagen', 'Saarbrücken', 'Hamm', 'Potsdam', 'Ludwigshafen', 'Oldenburg', 'Leverkusen',
  'Osnabrück', 'Solingen', 'Heidelberg', 'Herne', 'Neuss', 'Darmstadt', 'Paderborn', 'Regensburg',
  'Ingolstadt', 'Würzburg', 'Fürth', 'Wolfsburg', 'Offenbach', 'Ulm', 'Heilbronn', 'Pforzheim',
  'Göttingen', 'Bottrop', 'Trier', 'Recklinghausen', 'Reutlingen', 'Bremerhaven', 'Koblenz',
  'Erlangen', 'Jena', 'Remscheid', 'Salzgitter', 'Siegen', 'Hildesheim', 'Cottbus', 'Gera',
  'Flensburg', 'Lüneburg', 'Brandenburg', 'Aschaffenburg', 'Quedlinburg', 'Naumburg', 'Coburg',
  'Marburg', 'Offenburg', 'Rothenburg', 'Wittenberg', 'Bamberg', 'Passau', 'Weimar', 'Schwerin',
  'Konstanz', 'Tübingen', 'Bayreuth', 'Landshut', 'Zwickau', 'Plauen', 'Greifswald', 'Stralsund',
  'Wismar', 'Worms', 'Speyer', 'Fulda', 'Gießen', 'Baden-Baden', 'Garmisch', 'Norderney',
  'Wien', 'Graz', 'Linz', 'Salzburg', 'Innsbruck', 'Klagenfurt', 'Bregenz', 'Villach', 'Wels',
  'Zürich', 'Genf', 'Basel', 'Lausanne', 'Bern', 'Winterthur', 'Luzern', 'St. Gallen', 'Lugano',
  'Vaduz', 'Luxemburg', 'Bozen', 'Meran',
  // Internationale Städte
  'Tokio', 'Kyoto', 'Osaka', 'Sapporo', 'Oslo', 'Kairo', 'Porto', 'Quito', 'Bilbao', 'Palermo',
  'Toronto', 'Chicago', 'San Francisco', 'Mexiko-Stadt', 'Montevideo', 'Santiago', 'Valparaíso',
  'Timbuktu', 'Marrakesch', 'Reykjavík', 'Reykjavik', 'Helsinki', 'Tallinn', 'Riga', 'Vilnius',
  'Prag', 'Warschau', 'Budapest', 'Bukarest', 'Sofia', 'Athen', 'Rom', 'Mailand', 'Venedig',
  'Neapel', 'Florenz', 'Turin', 'Madrid', 'Barcelona', 'Sevilla', 'Valencia', 'Lissabon',
  'Paris', 'Lyon', 'Marseille', 'Nizza', 'Bordeaux', 'Brüssel', 'Antwerpen', 'Brügge',
  'Amsterdam', 'Rotterdam', 'Utrecht', 'London', 'Edinburgh', 'Dublin', 'Kopenhagen', 'Stockholm',
  'Göteborg', 'Malmö', 'Bergen', 'Tromsø', 'Monaco', 'Nairobi', 'Kapstadt', 'Sydney', 'Melbourne',
  // Länder & Regionen
  'Deutschland', 'Österreich', 'Schweiz', 'Liechtenstein', 'Luxemburg', 'Frankreich', 'Italien',
  'Spanien', 'Portugal', 'Belgien', 'Niederlande', 'Dänemark', 'Norwegen', 'Schweden', 'Finnland',
  'Island', 'Irland', 'Polen', 'Tschechien', 'Slowakei', 'Ungarn', 'Rumänien', 'Bulgarien',
  'Griechenland', 'Kroatien', 'Slowenien', 'Serbien', 'Bosnien', 'Montenegro', 'Albanien',
  'Estland', 'Lettland', 'Litauen', 'Ukraine', 'Moldau', 'Malta', 'Zypern', 'Andorra', 'San Marino',
  'Japan', 'China', 'Indien', 'Brasilien', 'Argentinien', 'Chile', 'Peru', 'Kolumbien', 'Ecuador',
  'Bolivien', 'Uruguay', 'Paraguay', 'Mexiko', 'Kanada', 'Australien', 'Neuseeland', 'Ägypten',
  'Marokko', 'Tunesien', 'Kenia', 'Tansania', 'Namibia', 'Südafrika', 'Madagaskar', 'Bhutan',
  'Nepal', 'Mongolei', 'Vietnam', 'Thailand', 'Indonesien', 'Malaysia', 'Singapur', 'Südkorea',
  // Meeres- und seltene Tiere
  'Blobfisch', 'Quastenflosser', 'Nautilus', 'Axolotl', 'Schnabeltier', 'Bärtierchen', 'Tardigrade',
  'Vampirtintenfisch', 'Riemenfisch', 'Tiefseeangler', 'Riesenkalamar', 'Mantarochen', 'Hammerhai',
  'Walhai', 'Blauwal', 'Pottwal', 'Buckelwal', 'Beluga', 'Narwal', 'Dugong', 'Seekuh',
  'Seegurke', 'Seeanemone', 'Seepferdchen', 'Seeigel', 'Seestern', 'Seelöwe', 'Seehund',
  'Krake', 'Oktopus', 'Kalmar', 'Sepia', 'Qualle', 'Leuchtqualle', 'Feuerqualle', 'Krill',
  'Garnele', 'Hummer', 'Languste', 'Einsiedlerkrebs', 'Pfeilschwanzkrebs', 'Schwertfisch',
  'Kugelfisch', 'Feuerfisch', 'Clownfisch', 'Muräne', 'Barrakuda', 'Thunfisch', 'Lachs', 'Forelle',
  'Aal', 'Zitteraal', 'Rochen', 'Stachelrochen', 'Delfin', 'Orca', 'Schwertwal', 'Tümmler',
  'Okapi', 'Tapir', 'Gürteltier', 'Faultier', 'Ameisenbär', 'Koboldmaki', 'Schuppentier',
  'Nasenbär', 'Waschbär', 'Erdmännchen', 'Känguru', 'Koala', 'Wombat', 'Tasmanischer Teufel',
  'Kiwi', 'Kakadu', 'Kolibri', 'Albatros', 'Pinguin', 'Flamingo', 'Pelikan', 'Tukan', 'Eisvogel',
  'Chamäleon', 'Leguan', 'Gecko', 'Komodowaran', 'Krokodil', 'Alligator', 'Schildkröte',
  'Gottesanbeterin', 'Hirschkäfer', 'Libelle', 'Glühwürmchen', 'Schmetterling', 'Monarchfalter',
  // Fahrzeuge & Technik
  'U-Boot', 'Segelboot', 'Ruderboot', 'Kajak', 'Kanu', 'Gondel', 'Luftkissenboot', 'Katamaran',
  'Tretboot', 'Schlauchboot', 'Floß', 'Fähre', 'Eisbrecher', 'Kreuzfahrtschiff', 'U-Bahn',
  'Straßenbahn', 'S-Bahn', 'Seilbahn', 'Zahnradbahn', 'Schwebebahn', 'Magnetschwebebahn',
  'Hochgeschwindigkeitszug', 'Lokomotive', 'Dampflok', 'Güterzug', 'Heißluftballon', 'Zeppelin',
  'Luftschiff', 'Segelflugzeug', 'Hubschrauber', 'Raumschiff', 'Raumfähre', 'Rakete',
  'Einrad', 'Hochrad', 'Skateboard', 'Longboard', 'Inlineskates', 'Schlitten', 'Bob', 'Rodel',
  'Dreirad', 'Tretroller', 'E-Scooter', 'Rikscha', 'Pferdekutsche', 'Bollerwagen', 'Schubkarre',
  // Instrumente, Essen, Alltag, Wissenschaft
  'Xylofon', 'Xylophon', 'Marimba', 'Vibraphon', 'Cembalo', 'Akkordeon', 'Bandoneon', 'Dudelsack',
  'Alphorn', 'Theremin', 'Didgeridoo', 'Balalaika', 'Sitar', 'Ukulele', 'Mandoline', 'Banjo',
  'Kontrabass', 'Violoncello', 'Cello', 'Bratsche', 'Violine', 'Geige', 'Harfe', 'Pauke',
  'Triangel', 'Glockenspiel', 'Oboe', 'Fagott', 'Klarinette', 'Saxofon', 'Saxophon', 'Querflöte',
  'Blockflöte', 'Panflöte', 'Okarina', 'Posaune', 'Tuba', 'Trompete', 'Waldhorn', 'Klavier',
  'Flügel', 'Orgel', 'Kirchenorgel', 'Schlagzeug', 'Cajon', 'Tamburin', 'Maultrommel',
  'Quiche', 'Croissant', 'Gnocchi', 'Tiramisu', 'Bruschetta', 'Paella', 'Couscous', 'Falafel',
  'Hummus', 'Kimchi', 'Sushi', 'Ramen', 'Matcha', 'Avocado', 'Artischocke', 'Aubergine',
  'Zucchini', 'Kohlrabi', 'Pastinake', 'Schwarzwurzel', 'Topinambur', 'Physalis', 'Kumquat',
  'Granatapfel', 'Sternfrucht', 'Drachenfrucht', 'Litschi', 'Maracuja', 'Passionsfrucht',
  'Kardamom', 'Kurkuma', 'Safran', 'Muskatnuss', 'Wacholder', 'Koriander', 'Estragon',
  'Röntgen', 'Photon', 'Neutron', 'Proton', 'Elektron', 'Quark', 'Exoplanet', 'Supernova',
  'Pulsar', 'Quasar', 'Nebel', 'Komet', 'Asteroid', 'Meteorit', 'Teleskop', 'Mikroskop',
  'Oszilloskop', 'Barometer', 'Hygrometer', 'Thermometer', 'Seismograf', 'Kompass', 'Sextant',
  // Besondere & zusammengesetzte Wörter
  'Schifffahrt', 'Sauerstoffflasche', 'Balletttänzer', 'Kaffeeernte', 'Seeelefant', 'Teeei',
  'Fussball', 'Schneeengel', 'Brennnessel', 'Stoffetzen', 'Pappplakat', 'Flussschifffahrt',
  'Donaudampfschiff', 'Kühlschrank', 'Staubsauger', 'Geschirrspüler', 'Waschmaschine',
  'Kaffeemaschine', 'Wasserkocher', 'Mikrowelle', 'Toaster', 'Föhn', 'Bügeleisen',
  'Schraubendreher', 'Schraubenzieher', 'Rohrzange', 'Wasserwaage', 'Zollstock', 'Maßband',
  'Bohrmaschine', 'Stichsäge', 'Kreissäge', 'Schleifpapier', 'Seitenschneider', 'Kombizange',
  'Inbusschlüssel', 'Drehmomentschlüssel', 'Lötkolben', 'Multimeter', 'Hobel', 'Meißel',
];

// Very common everyday words that receive lower "Plankton" rarity points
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

class GermanDictionaryEngine {
  private spell: ReturnType<typeof nspell>;
  private supplementalSet: Set<string>;
  private supplementalLowerMap: Map<string, string>;
  private compoundCache: Map<string, string[] | null>;

  constructor() {
    this.spell = nspell(dict);
    this.supplementalSet = new Set();
    this.supplementalLowerMap = new Map();
    this.compoundCache = new Map();

    for (const w of SUPPLEMENTAL_GERMAN_WORDS) {
      this.spell.add(w);
      this.supplementalSet.add(w);
      this.supplementalLowerMap.set(w.toLowerCase(), w);
    }
  }

  private isSingleTokenValid(token: string): boolean {
    if (this.supplementalSet.has(token)) return true;
    return this.spell.correct(token);
  }

  private capitalizeFirst(s: string): string {
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private isValidGermanChars(word: string): boolean {
    // Allow German letters, optional single hyphen inside compound (e.g. U-Boot, E-Gitarre), no leading/trailing hyphen
    return /^[A-Za-zÄÖÜäöüß]+(?:-[A-Za-zÄÖÜäöüß]+)*$/.test(word);
  }

  /**
   * Recursive German compound word decomposition (Komposita-Zerlegung).
   * Supports noun+noun, adj+noun, verb-stem+noun, and Fugenlaute (-s-, -es-, -n-, -en-, -e-, -er-, -ens-).
   */
  public decomposeCompound(word: string, depth = 0): string[] | null {
    if (depth > 3) return null;
    if (word.length < 6) return null;

    const cacheKey = `${depth}:${word}`;
    if (this.compoundCache.has(cacheKey)) {
      return this.compoundCache.get(cacheKey) ?? null;
    }

    const isStartsUpper = /^[A-ZÄÖÜ]/.test(word);

    // Try splitting at every position where both sides are at least 3 chars
    for (let i = 3; i <= word.length - 3; i++) {
      const leftRaw = word.slice(0, i);
      const rightRaw = word.slice(i);

      // Right part as German noun (if whole word is capitalized) or lowercase/as-is
      const rightCandidate = isStartsUpper ? this.capitalizeFirst(rightRaw) : rightRaw.toLowerCase();
      if (!this.isSingleTokenValid(rightCandidate)) {
        // Also allow right part to itself be a compound if length >= 6 and depth <= 1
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

      // 1. Direct noun or adjective/adverb stem
      if (this.isSingleTokenValid(stemCap)) return [stemCap];
      if (this.isSingleTokenValid(stemLow)) return [stemLow];

      // 2. Verb stem + -en / -n (e.g. Bohr + maschine -> bohren, Schreib + tisch -> schreiben)
      if (!fuge) {
        if (this.isSingleTokenValid(stemLow + 'en')) return [stemLow + 'en'];
        if (this.isSingleTokenValid(stemLow + 'n')) return [stemLow + 'n'];
        if (stemLow.endsWith('e') && this.isSingleTokenValid(stemLow + 'n')) return [stemLow + 'n'];
      }

      // 3. Recursive compound on left side (e.g. Hochgeschwindigkeit + s + zug)
      if (depth <= 1 && stem.length >= 6) {
        const leftSub = this.decomposeCompound(stemCap, depth + 1);
        if (leftSub) return leftSub;
      }
    }

    return null;
  }

  public analyzeWord(rawInput: string, customWords: string[] = []): DictionaryAnalysis {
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

    // Check custom words added by host first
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
        explanation: 'Eigenes Wort aus der Raum-Wortliste akzeptiert.',
      };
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
        explanation: 'Ungültige Zeichen: Bitte verwende nur deutsche Buchstaben.',
      };
    }

    // Handle hyphenated words like U-Boot, E-Gitarre, Baden-Baden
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
          explanation: 'Gültiges zusammengesetztes Wort mit Bindestrich.',
        };
      }
      const parts = trimmed.split('-');
      const allPartsValid = parts.every(
        (p) => p.length >= 1 && (p.length === 1 ? /^[A-ZÄÖÜ]$/.test(p) : this.isSingleTokenValid(p) || this.isSingleTokenValid(this.capitalizeFirst(p)))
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

    // 1. Direct exact Hunspell / Supplemental dictionary match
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

    // 2. Compound decomposition (Komposita-Zerlegung)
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
        explanation: `Gültiges deutsches Kompositum (${compoundParts.join(' + ')}).`,
      };
    }

    // 3. Check if ONLY capitalization is wrong (e.g. "haus" instead of "Haus", or "tiefseefisch" instead of "Tiefseefisch")
    const capForm = this.capitalizeFirst(trimmed.toLowerCase());
    if (trimmed !== capForm) {
      const capSupplemental = this.supplementalLowerMap.get(trimmed.toLowerCase());
      if (capSupplemental || this.isSingleTokenValid(capForm) || this.decomposeCompound(capForm)) {
        const rightCasing = capSupplemental ?? capForm;
        return {
          isValidWord: false,
          normalizedWord: trimmed,
          exactMatch: false,
          isCompound: false,
          isCustomWord: false,
          caseMismatchOnly: true,
          correctedCaseForm: rightCasing,
          suggestions: [rightCasing],
          estimatedBaseRarity: 0,
          explanation: `Achte auf die deutsche Großschreibung: „${rightCasing}“ wird großgeschrieben.`,
        };
      }
    }

    // Check if lowercase form is valid when user capitalized a verb/adjective unnecessarily (e.g. "Gehen" vs "gehen")
    const lowerForm = trimmed.toLowerCase();
    if (trimmed !== lowerForm && this.isSingleTokenValid(lowerForm)) {
      return {
        isValidWord: false,
        normalizedWord: trimmed,
        exactMatch: false,
        isCompound: false,
        isCustomWord: false,
        caseMismatchOnly: true,
        correctedCaseForm: lowerForm,
        suggestions: [lowerForm],
        estimatedBaseRarity: 0,
        explanation: `Achte auf Kleinschreibung: „${lowerForm}“ wird im Deutschen kleingeschrieben.`,
      };
    }

    // 4. Check ß / ss orthography mistakes (e.g. "Strasse" -> "Straße", "Fluss" vs "Fluß")
    if (trimmed.includes('ss') || trimmed.includes('ß')) {
      const swappedVariants: string[] = [];
      if (trimmed.includes('ss')) swappedVariants.push(trimmed.replace(/ss/g, 'ß'));
      if (trimmed.includes('ß')) swappedVariants.push(trimmed.replace(/ß/g, 'ss'));
      for (const variant of swappedVariants) {
        if (this.isSingleTokenValid(variant) || this.decomposeCompound(variant)) {
          return {
            isValidWord: false,
            normalizedWord: trimmed,
            exactMatch: false,
            isCompound: false,
            isCustomWord: false,
            caseMismatchOnly: false,
            eszettHint: variant,
            suggestions: [variant],
            estimatedBaseRarity: 0,
            explanation: `Rechtschreibhinweis (ß/ss): Nach aktueller deutscher Rechtschreibung schreibt man „${variant}“.`,
          };
        }
      }
    }

    // 5. Not valid -> collect helpful Hunspell spelling suggestions
    const rawSuggestions = this.spell.suggest(trimmed).slice(0, 3);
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
          ? `„${trimmed}“ wurde nicht im deutschen Wörterbuch gefunden. Meintest du ${rawSuggestions.map((s) => `„${s}“`).join(' oder ')}?`
          : `„${trimmed}“ ist kein anerkanntes deutsches Wort.`,
    };
  }

  private estimateBaseRarity(word: string, isCompound: boolean, partsCount: number): number {
    const lower = word.toLowerCase();
    if (COMMON_WORDS_SET.has(lower)) {
      return 12; // Plankton
    }
    let score = 32; // Base Schwarmfisch
    if (word.length >= 8) score += 10;
    if (word.length >= 12) score += 12;
    if (word.length >= 16) score += 10;
    if (isCompound) score += 14 + Math.min(partsCount - 2, 2) * 8;
    if (/[qxyäöüß]/i.test(word)) score += 6;
    if (this.supplementalSet.has(word)) score += 12;
    return Math.min(96, Math.max(15, score));
  }
}

export const germanDict = new GermanDictionaryEngine();
