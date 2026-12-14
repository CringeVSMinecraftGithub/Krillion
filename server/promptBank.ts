import { GoogleGenAI, Type } from '@google/genai';
import type {
  CategoryId,
  Difficulty,
  RarityTier,
  RoomSettings,
  WordValidationResult,
} from '../src/shared/types.ts';
import { CATEGORY_LABELS } from '../src/shared/types.ts';
import { germanDict, type DictionaryAnalysis } from './germanDictionary.ts';

export interface PromptDefinition {
  id: string;
  category: CategoryId;
  difficulty: Difficulty;
  promptText: string;
  constraintHint: string;
  mode: 'semantic' | 'structural';
  commonExamples: string[];
  rareExamples: string[];
  // Lowercase words mapped to tier scores
  commonWords?: string[];
  mediumWords?: string[];
  rareWords?: string[];
  krillionWords?: string[];
  // Compound suffixes (e.g., 'fisch', 'hai') that automatically validate compounds
  compoundHeads?: string[];
  // Must be capitalized German noun?
  requireNoun?: boolean;
  // Deterministic structural validation
  structuralCheck?: (
    word: string,
    analysis: DictionaryAnalysis
  ) => { ok: boolean; reason?: string; rarityOverride?: number };
}

const PROMPTS: PromptDefinition[] = [
  // ======================== TIERE & MEERESWELT ========================
  {
    id: 'tiere-meer',
    category: 'tiere',
    difficulty: 'leicht',
    promptText: 'Nenne ein Tier, das im Meer lebt',
    constraintHint: 'Substantiv (z. B. Meeressäuger, Fisch, Weichtier)',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Fisch', 'Hai', 'Wal', 'Delfin'],
    rareExamples: ['Quastenflosser', 'Vampirtintenfisch', 'Dugong'],
    commonWords: ['fisch', 'hai', 'wal', 'delfin', 'delphin', 'krabbe', 'krebs', 'qualle', 'oktopus', 'krake', 'seestern', 'seehund', 'robbe'],
    mediumWords: ['rochen', 'thunfisch', 'lachs', 'schwertfisch', 'kugelfisch', 'seepferdchen', 'hummer', 'languste', 'garnele', 'muräne', 'seelöwe', 'orca', 'schwertwal', 'blauwal', 'pottwal', 'buckelwal', 'seeigel', 'muschel', 'austern', 'auster', 'sepia', 'kalmar', 'aal', 'zitteraal', 'hammerhai', 'walhai', 'clownfisch', 'feuerfisch', 'barrakuda', 'seekuh', 'krill'],
    rareWords: ['mantarochen', 'narwal', 'beluga', 'tümmler', 'seegurke', 'seeanemone', 'einsiedlerkrebs', 'nautilus', 'riesenkalamar', 'leuchtqualle', 'feuerqualle', 'stachelrochen', 'koralle', 'schwamm', 'meeresschildkröte', 'langusten', 'makrele', 'hering', 'kabeljau', 'dorsch', 'scholle', 'flunder', 'stör', 'marlin'],
    krillionWords: ['quastenflosser', 'vampirtintenfisch', 'dugong', 'blobfisch', 'riemenfisch', 'tiefseeangler', 'pfeilschwanzkrebs', 'bärtierchen', 'seefeder', 'glasfisch', 'fangzahnfisch', 'pelikanaal', 'mondfisch'],
    compoundHeads: ['fisch', 'hai', 'wal', 'rochen', 'krabbe', 'krebs', 'qualle', 'muschel', 'robbe', 'delfin', 'delphin', 'kalmar', 'kalamar', 'oktopus', 'aal', 'stern', 'garnele', 'schnecke', 'schildkröte'],
  },
  {
    id: 'tiere-doppelbuchstabe',
    category: 'tiere',
    difficulty: 'mittel',
    promptText: 'Nenne ein Tier mit einem Doppelbuchstaben im Namen',
    constraintHint: 'Substantiv mit zwei gleichen Buchstaben direkt hintereinander (z. B. ‚Affe‘)',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Affe', 'Katze', 'Giraffe', 'Schiff'],
    rareExamples: ['Gürteltier', 'Büffel', 'Rüsselkäfer'],
    structuralCheck: (word) => {
      if (!/(.)\1/i.test(word)) {
        return { ok: false, reason: 'Das Wort enthält keinen Doppelbuchstaben.' };
      }
      // Verify it's actually an animal
      const lower = word.toLowerCase();
      const animals = new Set([
        'affe', 'giraffe', 'dackel', 'pudel', 'mops', 'otter', 'fischotter', 'biber', 'büffel',
        'nilpferd', 'flusspferd', 'schaf', 'lamm', 'widder', 'ziege', 'bock', 'kuh', 'bulle',
        'stier', 'schwein', 'wildschwein', 'kaninchen', 'rammler', 'haselmaus', 'ratte', 'wanderratte',
        'hamster', 'meerschweinchen', 'frettchen', 'wiesel', 'marder', 'dachshund', 'wolf', 'fuchs',
        'waschbär', 'nasenbär', 'gürteltier', 'faultier', 'schuppentier', 'ameisenbär', 'känguru',
        'wallaby', 'wombat', 'koala', 'schnabeltier', 'ameise', 'biene', 'hummel', 'wespe', 'hornisse',
        'fliege', 'mücke', 'stechimme', 'libelle', 'grille', 'heuschrecke', 'schabe', 'käfer',
        'hirschkäfer', 'marienkäfer', 'maikäfer', 'mistkäfer', 'raupe', 'schmetterling', 'motte',
        'spinne', 'vogelspinne', 'tarantel', 'skorpion', 'zecke', 'assel', 'kellerassel', 'regenwurm',
        'schnecke', 'weinbergschnecke', 'nacktschnecke', 'qualle', 'feuersalamander', 'kröte',
        'erdkröte', 'frosch', 'laubfrosch', 'wasserfrosch', 'schlange', 'klapperschlange', 'ringelnatter',
        'kreuzotter', 'python', 'anaconda', 'anakonda', 'krokodil', 'alligator', 'schildkröte',
        'chamäleon', 'gecko', 'leguan', 'eidechse', 'spatz', 'sperling', 'amsel', 'drossel',
        'fink', 'rotkehlchen', 'nachtigal', 'nachtigall', 'schwalbe', 'taube', 'turteltaube', 'möwe',
        'kormoran', 'pelikan', 'flamingo', 'storch', 'reiher', 'kranich', 'schwan', 'ente', 'stockente',
        'gans', 'graugans', 'huhn', 'henne', 'hahn', 'truthahn', 'pfau', 'fasan', 'wachtel', 'rebhuhn',
        'adler', 'seeadler', 'steinadler', 'falke', 'wanderfalke', 'habicht', 'bussard', 'mäusebussard',
        'geier', 'eule', 'schleiereule', 'uhu', 'kauz', 'specht', 'buntspecht', 'kuckuck', 'elster',
        'krähe', 'rabe', 'dohle', 'papagei', 'wellensittich', 'kakadu', 'ara', 'kolibri', 'pinguin',
        'kaiserpinguin', 'strauß', 'emu', 'kasuar', 'kiwi', 'albatros', 'tukan', 'pelikan', 'qualle',
        'krill', 'hummer', 'garnele', 'aal', 'zitteraal', 'forelle', 'regenbogenforelle', 'scholle',
        'barrakuda', 'kugelfisch', 'schwertfisch', 'hammerhai', 'mantarochen', 'tümmler', 'seepferdchen',
        'seehund', 'seelöwe', 'walross', 'seestern', 'quastenflosser', 'axolotl', 'okapi', 'tapir',
        'llama', 'lama', 'alpaka', 'kamel', 'dromedar', 'antilope', 'gazelle', 'gnu', 'zebra',
        'nashorn', 'elefant', 'mammut', 'leopard', 'gepard', 'jaguar', 'puma', 'panther', 'luchs',
        'hyäne', 'schakal', 'murmeltier', 'erdmännchen', 'chinchilla', 'lemur', 'orang-utan', 'gorilla',
        'schimpanse', 'pavian', 'mandrill', 'makak', 'koboldmaki', 'ren', 'rentier', 'elch', 'hirsch',
        'damhirsch', 'reh', 'gämse', 'steinbock', 'mufflon', 'igel', 'maulwurf', 'spitzmaus', 'fledermaus',
        'flughund', 'rüsselkäfer', 'seidenraupe', 'gottesanbeterin', 'zitterrochen', 'riesenkalamar',
      ]);
      const heads = ['tier', 'vogel', 'fisch', 'käfer', 'schlange', 'frosch', 'kröte', 'eule', 'ente', 'gans', 'maus', 'ratte', 'spinne', 'katze', 'hund', 'bär', 'affe', 'qualle', 'krabbe', 'schnecke', 'forelle', 'sittich', 'mücke', 'fliege', 'biene', 'wespe', 'hummel', 'schwalbe', 'drossel', 'taube', 'möwe', 'falke', 'adler', 'schwein', 'pferd', 'schaf', 'ziege'];
      const matchesAnimal = animals.has(lower) || heads.some((h) => lower.endsWith(h));
      if (!matchesAnimal) {
        return { ok: false, reason: `„${word}“ hat zwar einen Doppelbuchstaben, wird aber nicht eindeutig als Tier erkannt.` };
      }
      return { ok: true };
    },
  },
  {
    id: 'tiere-nachtaktiv',
    category: 'tiere',
    difficulty: 'mittel',
    promptText: 'Nenne ein nachtaktives Tier',
    constraintHint: 'Ein Tier, das vor allem nachts aktiv ist',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Eule', 'Fledermaus', 'Igel', 'Fuchs'],
    rareExamples: ['Koboldmaki', 'Kiwi', 'Aardvark'],
    commonWords: ['eule', 'fledermaus', 'igel', 'fuchs', 'katze', 'maus', 'ratte', 'marder', 'dachs', 'uhu'],
    mediumWords: ['waschbär', 'schleiereule', 'waldkauz', 'steinkauz', 'flughund', 'glühwürmchen', 'motte', 'nachtfalter', 'hamster', 'siebenschläfer', 'haselmaus', 'wildschwein', 'wolf', 'luchs', 'kröte', 'feuersalamander', 'skorpion', 'hyäne', 'leopard', 'gecko'],
    rareWords: ['nachtigal', 'nachtigall', 'ziegenmelker', 'schabrackenschakal', 'erdferkel', 'gürteltier', 'stachelschwein', 'opossum', 'chinchilla', 'spitzmaus', 'riesenflughund', 'tarsius'],
    krillionWords: ['koboldmaki', 'kiwi', 'plumplori', 'galago', 'fingertier', 'aye-aye', 'kapuzineräffchen', 'beutelteufel', 'kakapo', 'nachtreiher', 'rohrsänger'],
    compoundHeads: ['eule', 'kauz', 'fledermaus', 'falter', 'motte', 'maus', 'gecko', 'flughund'],
  },
  {
    id: 'tiere-australien',
    category: 'tiere',
    difficulty: 'schwer',
    promptText: 'Nenne ein Tier, das natürlich in Australien vorkommt',
    constraintHint: 'Beuteltier, Vogel, Reptil oder Meerestier aus Australien',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Känguru', 'Koala', 'Krokodil'],
    rareExamples: ['Schnabeltier', 'Kasuar', 'Numbat'],
    commonWords: ['känguru', 'koala', 'dingo', 'krokodil', 'emu'],
    mediumWords: ['wombat', 'schnabeltier', 'kakadu', 'wellensittich', 'wallaby', 'pelikan', 'pinguin', 'zwergpinguin', 'leierschwanz', 'kragenechse', 'salzwasserkrokodil', 'leistenschwanz', 'taipan', 'schwarze witwe', 'rotbauch-schwarzotter', 'weißer hai', 'dugong'],
    rareWords: ['ameisenigel', 'beutelteufel', 'tasmanischer teufel', 'kookaburra', 'jägerliest', 'kasuar', 'beutelmarder', 'bilby', 'quokka', 'kurzschnabeligel', 'dornenteufel', 'blauer ringelkrake', 'seewespe', 'waran'],
    krillionWords: ['numbat', 'beutelmulle', 'kurzkopfgleitbeutler', 'schmalfußbeutelmaus', 'riesengleitbeutler', 'nasenbeutler', 'buschhuhn', 'schwarzer schwan', 'fregattvogel', 'fetzenfisch'],
    compoundHeads: ['känguru', 'wallaby', 'beutler', 'kakadu', 'wombat', 'schnabeltier'],
  },

  // ======================== GEOGRAFIE ========================
  {
    id: 'geo-stadt-burg',
    category: 'geografie',
    difficulty: 'leicht',
    promptText: 'Nenne eine Stadt oder Gemeinde, die auf „-burg“ endet',
    constraintHint: 'Deutscher/europäischer Ortsname mit Endung -burg',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Hamburg', 'Augsburg', 'Salzburg'],
    rareExamples: ['Quedlinburg', 'Aschaffenburg', 'Lauenburg'],
    commonWords: ['hamburg', 'augsburg', 'salzburg', 'duisburg', 'freiburg', 'würzburg', 'magdeburg', 'regensburg', 'wolfsburg', 'luxemburg'],
    mediumWords: ['oldenburg', 'lüneburg', 'flensburg', 'brandenburg', 'marburg', 'coburg', 'offenburg', 'rothenburg', 'naumburg', 'aschaffenburg', 'quedlinburg', 'straßburg', 'petersburg', 'st. petersburg', 'edinburgh', 'johannesburg', 'göteborg'],
    rareWords: ['neubrandenburg', 'siegburg', 'homburg', 'limburg', 'arolsburg', 'westerburg', 'wasserburg', 'launburg', 'lauenburg', 'klagenfurt', 'bad homburg', 'friedrichsburg', 'mindenburg', 'harburg', 'bitburg', 'nienburg', 'dillenburg', 'merseburg', 'eisenhüttenstadt', 'weissenburg', 'weißenburg', 'landsberg', 'burg', 'rottweil', 'schleswig', 'rastatt'],
    krillionWords: ['eckernförde', 'dannenberg', 'waldburg', 'cronenberg', 'meersburg', 'oraniënburg', 'oranienburg', 'blankenburg', 'klosterneuburg', 'korneuburg', 'wartburg', 'marienburg', 'schwarzburg', 'torgau', 'wolfenbüttel', 'hechingen', 'sondershausen'],
    structuralCheck: (word) => {
      if (!word.toLowerCase().endsWith('burg')) {
        return { ok: false, reason: `„${word}“ endet nicht auf „-burg“.` };
      }
      if (word.length < 6) {
        return { ok: false, reason: 'Bitte nenne einen vollständigen Ortsnamen (mindestens 6 Buchstaben).' };
      }
      return { ok: true };
    },
  },
  {
    id: 'geo-stadt-ende-o',
    category: 'geografie',
    difficulty: 'mittel',
    promptText: 'Nenne eine Stadt auf der Welt, die auf „-o“ endet',
    constraintHint: 'Ein realer Stadtname mit dem letzten Buchstaben O',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Tokio', 'Oslo', 'Kairo'],
    rareExamples: ['Quito', 'Bilbao', 'Sapporo'],
    commonWords: ['tokio', 'oslo', 'kairo', 'chicago', 'toronto', 'porto', 'san francisco', 'monaco', 'mexiko-stadt'],
    mediumWords: ['kyoto', 'osaka', 'sapporo', 'palermo', 'bilbao', 'quito', 'santiago', 'montevideo', 'sacramento', 'orlando', 'toledo', 'oviedo', 'como', 'trento', 'arezzo', 'rimini', 'taranto'],
    rareWords: ['aleppo', 'bamako', 'maputo', 'timbuktu', 'lusaka', 'windhuk', 'valparaíso', 'rosario', 'salerno', 'livorno', 'pesaro', 'treviso', 'grosseto', 'brindisi', 'vigo', 'lugo', 'murcia', 'burgos', 'faro', 'funchal', 'hiroshima', 'nagano', 'fukuoka', 'kobe'],
    krillionWords: ['belo horizonte', 'porto alegre', 'paramaribo', 'ouagadougou', 'antananarivo', 'brazzaville', 'sao paulo', 'são paulo', 'chihuahua', 'acapulco', 'cuzco', 'cusco', 'puno', 'trujillo', 'asunción', 'manizales', 'taranto', 'gorontalo', 'manado', 'malmö', 'tromsø', 'baku', 'kagoshima', 'matsumoto', 'tottori', 'kanazawa'],
    structuralCheck: (word) => {
      if (!word.toLowerCase().endsWith('o')) {
        return { ok: false, reason: `„${word}“ endet nicht auf „o“.` };
      }
      return { ok: true };
    },
  },
  {
    id: 'geo-inselstaat',
    category: 'geografie',
    difficulty: 'mittel',
    promptText: 'Nenne einen Inselstaat',
    constraintHint: 'Ein souveräner Staat, der vollständig auf Inseln liegt',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Japan', 'Island', 'Irland', 'Kuba'],
    rareExamples: ['Komoren', 'Palau', 'Nauru'],
    commonWords: ['japan', 'island', 'irland', 'kuba', 'großbritannien', 'australien', 'neuseeland', 'zypern', 'malta'],
    mediumWords: ['indonesien', 'philippinen', 'madagaskar', 'sri lanka', 'jamaika', 'bahamas', 'barbados', 'malediven', 'seychellen', 'mauritius', 'fidschi', 'samoa', 'singapur', 'taiwan', 'haiti', 'dominikanische republik', 'kap verde'],
    rareWords: ['bahrain', 'brunei', 'osttimor', 'timor-leste', 'tonga', 'vanuatu', 'mikronesien', 'grenada', 'st. lucia', 'dominica', 'antigua', 'trinidad', 'st. vincent', 'são tomé', 'papua-neuguinea'],
    krillionWords: ['nauru', 'tuvalu', 'palau', 'kiribati', 'marshallinseln', 'salomonen', 'komoren', 'st. kitts', 'niue', 'cookinseln'],
  },
  {
    id: 'geo-fluss-europa',
    category: 'geografie',
    difficulty: 'leicht',
    promptText: 'Nenne einen Fluss in Europa',
    constraintHint: 'Name eines europäischen Flusses oder Stroms',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Rhein', 'Elbe', 'Donau', 'Main'],
    rareExamples: ['Weichsel', 'Ebro', 'Glomma'],
    commonWords: ['rhein', 'elbe', 'donau', 'main', 'weser', 'oder', 'neckar', 'mosel', 'isar', 'inn', 'seine', 'themse', 'po', 'tiber'],
    mediumWords: ['loire', 'rhone', 'rhône', 'garonne', 'ebro', 'tajo', 'duero', 'douro', 'maas', 'schelde', 'ems', 'spree', 'havel', 'saale', 'fulda', 'werra', 'ruhr', 'lippe', 'lech', 'enz', 'regen', 'weichsel', 'wolga', 'dnepr', 'dnjepr', 'moldau'],
    rareWords: ['save', 'drau', 'mur', 'theiß', 'pruth', 'dnister', 'memel', 'düna', 'newa', 'torne', 'glomma', 'klarälven', 'shannon', 'severn', 'trent', 'arno', 'adige', 'etsch', 'guadalquivir', 'guadiana', 'minho', 'saône', 'marne', 'oise', 'somme'],
    krillionWords: ['peene', 'warnow', 'trave', 'eider', 'aller', 'leine', 'unstrut', 'mulde', 'zschopau', 'bode', 'nahe', 'lahn', 'sieg', 'wupper', 'ill', 'aare', 'reuss', 'limmat', 'ticino', 'piave', 'tagliamento', 'vardar', 'struma', 'mariza', 'daugava', 'kura'],
  },

  // ======================== ESSEN & TRINKEN ========================
  {
    id: 'essen-schaelen',
    category: 'essen',
    difficulty: 'leicht',
    promptText: 'Nenne ein Lebensmittel, das man vor dem Essen schält',
    constraintHint: 'Obst, Gemüse, Nuss oder Ähnliches mit Schale',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Banane', 'Orange', 'Kartoffel', 'Apfel'],
    rareExamples: ['Topinambur', 'Schwarzwurzel', 'Litschi'],
    commonWords: ['banane', 'orange', 'apfelsine', 'mandarine', 'kartoffel', 'zwiebel', 'knoblauch', 'kiwi', 'apfel', 'birne', 'karotte', 'möhre', 'gurke', 'ei', 'nuss', 'walnuss', 'erdnuss'],
    mediumWords: ['mango', 'ananas', 'avocado', 'granatapfel', 'grapefruit', 'pomelo', 'pampelmuse', 'litschi', 'papaya', 'melone', 'honigmelone', 'wassermelone', 'spargel', 'kohlrabi', 'sellerie', 'knollensellerie', 'rote bete', 'rübe', 'steckrübe', 'kürbis', 'butternut', 'ingwer', 'rettich', 'haselnuss', 'pistazie', 'kastanie', 'marone', 'kokosnuss', 'clementine', 'satsuma'],
    rareWords: ['pastinake', 'petersilienwurzel', 'schwarzwurzel', 'topinambur', 'artischocke', 'kaktusfeige', 'drachenfrucht', 'pitahaya', 'rambutan', 'mangostane', 'jackfrucht', 'durian', 'maniok', 'yamswurzel', 'süßkartoffel', 'batate', 'taro', 'meerrettich', 'wasabi', 'macadamia', 'paranuss', 'pekannuss', 'mandel', 'garnele'],
    krillionWords: ['cherimoya', 'tamarillo', 'longan', 'salak', 'schlangenfrucht', 'sapote', 'guave', 'feijoa', 'yacon', 'arracacha', 'ulluco', 'haferwurzel', 'zuckerwurzel', 'lotuswurzel', 'wassertrüffel', 'jicama', 'chayote'],
    compoundHeads: ['kartoffel', 'rübe', 'wurzel', 'frucht', 'nuss', 'melone', 'apfel', 'birne', 'zwiebel', 'orange'],
  },
  {
    id: 'essen-gewuerz',
    category: 'essen',
    difficulty: 'mittel',
    promptText: 'Nenne ein Gewürz oder Küchenkraut',
    constraintHint: 'Getrocknetes Gewürz, Samen oder frisches Kraut',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Pfeffer', 'Salz', 'Paprika', 'Zimt'],
    rareExamples: ['Asant', 'Bockshornklee', 'Sumach'],
    commonWords: ['pfeffer', 'salz', 'zimt', 'paprika', 'curry', 'oregano', 'basilikum', 'petersilie', 'schnittlauch', 'knoblauch', 'vanille', 'muskat', 'nelke', 'kümmel'],
    mediumWords: ['kurkuma', 'kardamom', 'koriander', 'kreuzkümmel', 'cumin', 'ingwer', 'safran', 'rosmarin', 'thymian', 'salbei', 'majoran', 'dill', 'estragon', 'lorbeer', 'lorbeerblatt', 'chili', 'cayennepfeffer', 'piment', 'anis', 'sternanis', 'fenchel', 'senfkorn', 'wacholder', 'liebstöckel', 'kerbel', 'borretsch', 'minze', 'pfefferminze', 'zitral', 'zitronengras'],
    rareWords: ['bockshornklee', 'sumach', 'galgant', 'tonkabohne', 'macis', 'muskatblüte', 'schwarzkümmel', 'szechuanpfeffer', 'langer pfeffer', 'kubebenpfeffer', 'paradieskorn', 'lavendel', 'ysop', 'bohnenkraut', 'waldmeister', 'kapern', 'saflor', 'annatto', 'achiote', 'ras el hanout', 'garam masala', 'berbere'],
    krillionWords: ['asant', 'teufelsdreck', 'mahlab', 'ajowan', 'königskümmel', 'sansho', 'shiso', 'epazote', 'kaffernlimettenblatt', 'pandan', 'tamarinde', 'mangopulver', 'amchoor', 'kalonji', 'nigella', 'zitronenverbene'],
    compoundHeads: ['pfeffer', 'salz', 'kraut', 'kümmel', 'minze', 'samen', 'pulver'],
  },
  {
    id: 'essen-kaese',
    category: 'essen',
    difficulty: 'mittel',
    promptText: 'Nenne eine Käsesorte',
    constraintHint: 'Bekannte oder regionale Käsesorte',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Gouda', 'Emmentaler', 'Mozzarella', 'Cheddar'],
    rareExamples: ['Appenzeller', 'Manchego', 'Mimolette'],
    commonWords: ['gouda', 'emmentaler', 'mozzarella', 'cheddar', 'parmesan', 'feta', 'camembert', 'brie', 'edamer', 'frischkäse', 'quark'],
    mediumWords: ['gorgonzola', 'roquefort', 'ricotta', 'mascarpone', 'bergkäse', 'allgäuer bergkäse', 'tilsiter', 'butterkäse', 'limburger', 'romadur', 'handkäse', 'harzer', 'ziegenkäse', 'schafskäse', 'pecorino', 'provolone', 'gruyère', 'greyerzer', 'raclette', 'appenzeller', 'manchego', 'halloumi', 'burrata', 'paneer'],
    rareWords: ['comté', 'morbier', 'munster', 'münsterkäse', 'reblochon', 'beaufort', 'roquefort', 'stilton', 'wendsleydale', 'wensleydale', 'mimolette', 'caciocavallo', 'scamorza', 'taleggio', 'fontina', 'asiago', 'grano padano', 'grana padano', 'tête de moine', 'sbrinz', 'vacherin', 'jarlsberg', 'havarti', 'danablu', 'cabrales'],
    krillionWords: ['casu marzu', 'époisses', 'maroilles', 'ossau-iraty', 'valençay', 'chaource', 'langres', 'saint-nectaire', 'tomme de savoie', 'salers', 'cantal', 'fourme d’ambert', 'castelmagno', 'puzzone', 'mahón', 'idiazábal', 'roncal', 'torta del casar', 'serra da estrela', 'kashkaval', 'graviera', 'kasseri', 'brunost', 'geitost', 'västerbotten'],
    compoundHeads: ['käse', 'taler', 'zarella'],
  },

  // ======================== ALLTAG & HAUSHALT ========================
  {
    id: 'alltag-ohne-lenkrad',
    category: 'alltag',
    difficulty: 'mittel',
    promptText: 'Nenne ein Fahrzeug oder Fortbewegungsmittel ohne Lenkrad',
    constraintHint: 'Alles, womit man fährt/fliegt/gleitet – aber ohne klassisches rundes Lenkrad',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Fahrrad', 'Zug', 'Boot', 'Motorrad'],
    rareExamples: ['Rikscha', 'Magnetschwebebahn', 'Sänfte'],
    commonWords: ['fahrrad', 'rad', 'motorrad', 'roller', 'tretroller', 'scooter', 'e-scooter', 'zug', 'bahn', 'straßenbahn', 'u-bahn', 's-bahn', 'boot', 'ruderboot', 'kanu', 'kajak', 'schlitten', 'skateboard', 'flugzeug'],
    mediumWords: ['einrad', 'dreirad', 'hochrad', 'tandem', 'longboard', 'inlineskates', 'rollschuhe', 'schlittschuhe', 'ski', 'snowboard', 'bob', 'rodel', 'schubkarre', 'bollerwagen', 'seilbahn', 'gondel', 'schwebebahn', 'zahnradbahn', 'lokomotive', 'dampflok', 'segelboot', 'katamaran', 'floß', 'tretboot', 'hubschrauber', 'helikopter', 'heißluftballon', 'segelflugzeug', 'gleitschirm', 'rakete'],
    rareWords: ['rikscha', 'pferdekutsche', 'kutsche', 'sulky', 'draisine', 'handhebeldraisine', 'segway', 'hoverboard', 'monowheel', 'paddleboard', 'stehpaddelbrett', 'surfbrett', 'windsurfbrett', 'kitesurfbrett', 'luftkissenboot', 'u-boot', 'zeppelin', 'luftschiff', 'raumschiff', 'raumfähre', 'schiffsschaukel'],
    krillionWords: ['magnetschwebebahn', 'transrapid', 'sänfte', 'tragestuhl', 'schneeschuh', 'hundeschlitten', 'rennrodel', 'skeleton', 'bobsleigh', 'strandsegler', 'eissegler', 'kettcar', 'pedalo', 'gyrocopter', 'tragschrauber', 'badewanne'],
    compoundHeads: ['boot', 'bahn', 'zug', 'rad', 'schiff', 'schlitten', 'roller', 'brett', 'board', 'flugzeug', 'balloon', 'ballon', 'karre', 'kutsche'],
  },
  {
    id: 'alltag-glas',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Nenne einen Gegenstand, der typischerweise aus Glas besteht',
    constraintHint: 'Haushaltsgegenstand, Bauteil oder Instrument aus Glas',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Fenster', 'Flasche', 'Spiegel', 'Trinkglas'],
    rareExamples: ['Sanduhr', 'Reagenzglas', 'Katzenauge'],
    commonWords: ['fenster', 'flasche', 'glas', 'trinkglas', 'weinglas', 'bierglas', 'spiegel', 'brille', 'glühbirne', 'vase', 'aquarium', 'lupe', 'bildschirm'],
    mediumWords: ['fensterscheibe', 'windschutzscheibe', 'autoscheibe', 'karaffe', 'dekanter', 'marmeladenglas', 'einmachglas', 'schraubglas', 'reagenzglas', 'erlenmeyerkolben', 'petrischale', 'sanduhr', 'prisma', 'linse', 'brillenglas', 'kameraobjektiv', 'fernglas', 'teleskop', 'mikroskop', 'terrarium', 'christbaumkugel', 'kronleuchter', 'schirm', 'vitrine', 'tischplatte'],
    rareWords: ['katzenauge', 'murmel', 'glasmurmel', 'glaspipette', 'pipette', 'bürette', 'destillierkolben', 'exzenter', 'fieberthermometer', 'thermometer', 'barometer', 'schneekugel', 'briefbeschwerer', 'monokel', 'okular', 'sandstrahlglas', 'bleiglas', 'milchglas', 'kirchenfenster', 'gewächshaus', 'ampulle', 'phiole'],
    krillionWords: ['glasfaserkabel', 'lichtwellenleiter', 'dichroit', 'stundenglas', 'klangschale', 'glasharmonika', 'klepsydra', 'brennglas', 'kondensor', 'kühlrohr', 'retorte', 'petri-schale', 'uhrglas', 'deckglas', 'objektträger', 'lavalampe', 'crookes-radiometer', 'lichtsmühle'],
    compoundHeads: ['glas', 'flasche', 'spiegel', 'scheibe', 'linse', 'kugel', 'vase', 'uhr', 'rohr'],
  },
  {
    id: 'alltag-tasche',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Nenne etwas, das man oft in einer Jacken- oder Hosentasche trägt',
    constraintHint: 'Kleiner Alltagsgegenstand für unterwegs',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Handy', 'Schlüssel', 'Geldbeutel', 'Taschentuch'],
    rareExamples: ['Labello', 'Zahnstocher', 'Einkaufschip'],
    commonWords: ['handy', 'smartphone', 'schlüssel', 'portemonnaie', 'geldbeutel', 'geldbörse', 'taschentuch', 'kugelschreiber', 'feuerzeug', 'münze', 'geld'],
    mediumWords: ['schlüsselbund', 'kopfhörer', 'ohrhörer', 'lippenbalsam', 'lippenstift', 'kaugummi', 'bonbon', 'pfefferminz', 'ausweis', 'personalausweis', 'führerschein', 'kreditkarte', 'ec-karte', 'fahrkarte', 'ticket', 'quittung', 'kassenbon', 'notizzettel', 'bleistift', 'taschenmesser', 'uhr', 'taschenuhr', 'brille', 'sonnenbrille', 'powerbank'],
    rareWords: ['einkaufschip', 'einkaufswagenchip', 'zahnstocher', 'nagelknipser', 'pinzette', 'desinfektionsgel', 'handcreme', 'streichhölzer', 'kompass', 'flaschenöffner', 'usb-stick', 'speicherkarte', 'plektrum', 'würfel', 'glücksbringer', 'murmel', 'haargummi', 'haarklammer', 'sicherheitsnadel'],
    krillionWords: ['dietrich', 'taschenlampe', 'stirnlampe', 'lupe', 'fadenzähler', 'schrittzähler', 'hörgerät', 'inhalator', 'astmaspray', 'asthmaspray', 'schlüsselanhänger', 'karabinerhaken', 'maulschlüssel', 'visitenkarte', 'stempelkarte', 'briefmarke'],
    compoundHeads: ['schlüssel', 'karte', 'tuch', 'messer', 'stift', 'zettel', 'lampe', 'chip', 'hörer', 'stick'],
  },

  // ======================== BERUFE, WERKZEUG & TECHNIK ========================
  {
    id: 'berufe-werkzeug',
    category: 'berufe',
    difficulty: 'leicht',
    promptText: 'Nenne ein Handwerkszeug oder Werkzeug',
    constraintHint: 'Werkzeug aus Werkstatt, Baustelle oder Haushalt',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Hammer', 'Zange', 'Säge', 'Schraubendreher'],
    rareExamples: ['Stechbeitel', 'Ratsche', 'Fuchsschwanz'],
    commonWords: ['hammer', 'zange', 'säge', 'schraubendreher', 'schraubenzieher', 'bohrer', 'bohrmaschine', 'schere', 'axt', 'beil', 'schaufel', 'spaten', 'pinsel'],
    mediumWords: ['schraubenschlüssel', 'maulschlüssel', 'ringschlüssel', 'inbusschlüssel', 'rohrzange', 'wasserpumpenzange', 'kombizange', 'seitenschneider', 'kneifzange', 'wasserwaage', 'zollstock', 'gliedermaßstab', 'maßband', 'hobel', 'meißel', 'feile', 'raspel', 'schleifpapier', 'stichsäge', 'kreissäge', 'kettensäge', 'akkuschrauber', 'winkelschleifer', 'flex', 'lötkolben', 'spachtel', 'kelle', 'maurerkelle', 'schraubstock', 'schraubzwinge'],
    rareWords: ['stechbeitel', 'stemmeisen', 'fuchsschwanz', 'laubsäge', 'bügelsäge', 'gehrungssäge', 'ratsche', 'knarre', 'drehmomentschlüssel', 'engländer', 'rollgabelschlüssel', 'abbruchhammer', 'bohrhammer', 'schwingschleifer', 'exzenterschleifer', 'oberfräse', 'tacker', 'nietenzange', 'crimpzange', 'abisolierzange', 'senklot', 'richtscheit', 'reißnadel', 'körner', 'durchschlag', 'nusskasten', 'brecheisen', 'kuhfuß'],
    krillionWords: ['schmiege', 'streichmaß', 'gehrungslade', 'ziehklinge', 'schweifsäge', 'kluppe', 'gewindeschneider', 'fliesenlegerkelle', 'falzbein', 'ahle', 'schusterahle', 'stichel', 'drechselmesser', 'hohlbeitel', 'spanner', 'zirkel', 'tasterzirkel', 'schieblehre', 'messschieber', 'mikrometerschraube', 'dengleisen', 'dengelhammer'],
    compoundHeads: ['hammer', 'zange', 'säge', 'schlüssel', 'schrauber', 'schneider', 'hobel', 'feile', 'bohrer', 'maschine', 'schleifer', 'meißel', 'beitel', 'messer'],
  },
  {
    id: 'berufe-uniform',
    category: 'berufe',
    difficulty: 'leicht',
    promptText: 'Nenne einen Beruf, bei dem man typischerweise eine Uniform oder Dienstkleidung trägt',
    constraintHint: 'Berufsbezeichnung (männlich, weiblich oder neutral)',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Polizist', 'Feuerwehrmann', 'Arzt', 'Pilot'],
    rareExamples: ['Schaffner', 'Lotse', 'Kapitän'],
    commonWords: ['polizist', 'polizistin', 'feuerwehrmann', 'feuerwehrfrau', 'arzt', 'ärztin', 'krankenschwester', 'krankenpfleger', 'pilot', 'pilotin', 'soldat', 'soldatin', 'koch', 'köchin', 'briefträger', 'postbote'],
    mediumWords: ['sanitäter', 'notarzt', 'notärztin', 'flugbegleiter', 'flugbegleiterin', 'stewardess', 'schaffner', 'zugbegleiter', 'lokführer', 'busfahrer', 'kapitän', 'matrose', 'seemann', 'zollbeamter', 'zöllner', 'richter', 'richterin', 'staatsanwalt', 'pfarrer', 'priester', 'nonne', 'mönch', 'schornsteinfeger', 'bäcker', 'metzger', 'fleischer', 'kellner', 'kellnerin', 'türsteher', 'sicherheitsdienst', 'wachmann'],
    rareWords: ['lotse', 'seelotse', 'hafenlotse', 'bergretter', 'bergwacht', 'wasserwacht', 'rettungsschwimmer', 'bademeister', 'chirurg', 'chirurgin', 'apotheker', 'labortechniker', 'fluglotse', 'parkranger', 'förster', 'jäger', 'hausmeister', 'pförtner', 'concierge', 'page', 'kardinal', 'bischof', 'schiedsrichter'],
    krillionWords: ['feuerwerker', 'kampfmittelräumer', 'taucher', 'berufstaucher', 'grubenwehr', 'deichgraf', 'nachtwächter', 'herold', 'schweizergardist', 'leibwächter', 'personenschützer', 'kommissar', 'kriminalkommissar', 'justizvollzugsbeamter', 'schleusenwärter', 'brückenwärter'],
    compoundHeads: ['polizist', 'arzt', 'ärztin', 'pfleger', 'pflegerin', 'pilot', 'soldat', 'mann', 'frau', 'fahrer', 'führer', 'meister', 'beamter', 'wächter', 'retter'],
  },
  {
    id: 'berufe-tastatur',
    category: 'berufe',
    difficulty: 'mittel',
    promptText: 'Nenne eine Taste auf einer deutschen Computertastatur',
    constraintHint: 'Tastenbezeichnung oder Sonderzeichen-Taste',
    mode: 'semantic',
    commonExamples: ['Leertaste', 'Enter', 'Shift', 'Escape'],
    rareExamples: ['Rollen', 'Druck', 'AltGr', 'Einfügen'],
    commonWords: ['leertaste', 'enter', 'eingabetaste', 'shift', 'umschalttaste', 'strg', 'steuerung', 'alt', 'escape', 'esc', 'tab', 'tabulator', 'löschtaste', 'backspace', 'entf', 'entfernen'],
    mediumWords: ['feststelltaste', 'capslock', 'altgr', 'windows-taste', 'windowstaste', 'pfeiltaste', 'pfeiltasten', 'rückschritttaste', 'pos1', 'ende', 'einfügen', 'einfg', 'bild-auf', 'bild-ab', 'numlock', 'num-taste', 'funktionstaste', 'f1', 'f2', 'f5', 'f12'],
    rareWords: ['druck', 'drucken', 'rollen', 'pause', 'untbr', 'unterbrechen', 'kontextmenü', 'menütaste', 'raute', 'rautetaste', 'sternchen', 'plus-taste', 'minus-taste', 'zirkumflex', 'akzenttaste'],
    krillionWords: ['s-abf', 'sysrq', 'scroll-lock', 'num-sperre', 'gravis', 'akut', 'tilde', 'tothalbtaste', 'tottaste', 'kompositionstaste', 'super-taste', 'meta-taste', 'hyper-taste', 'backslash'],
  },

  // ======================== KULTUR, MUSIK & KUNST ========================
  {
    id: 'kultur-instrument-ohne-tasten',
    category: 'kultur',
    difficulty: 'leicht',
    promptText: 'Nenne ein Musikinstrument ohne Tasten',
    constraintHint: 'Saiten-, Blas-, Zupf-, Streich- oder Schlaginstrument',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Gitarre', 'Geige', 'Trommel', 'Flöte'],
    rareExamples: ['Theremin', 'Didgeridoo', 'Bandoneon'],
    commonWords: ['gitarre', 'geige', 'violine', 'flöte', 'blockflöte', 'trommel', 'schlagzeug', 'trompete', 'saxofon', 'saxophon', 'harfe', 'bass', 'ukulele'],
    mediumWords: ['cello', 'violoncello', 'kontrabass', 'bratsche', 'viola', 'e-gitarre', 'banjo', 'mandoline', 'laute', 'zither', 'querflöte', 'panflöte', 'klarinette', 'oboe', 'fagott', 'posaune', 'tuba', 'waldhorn', 'horn', 'pauke', 'xylofon', 'xylophon', 'triangel', 'tamburin', 'bongos', 'kongas', 'cajon', 'mundharmonika', 'dudelsack', 'alphorn'],
    rareWords: ['balalaika', 'sitar', 'marimba', 'vibraphon', 'glockenspiel', 'okarina', 'piccoloflöte', 'kontrafagott', 'baritonsaxophon', 'cornett', 'kornett', 'flügelhorn', 'sousaphon', 'kesselpauke', 'maracas', 'kastagnetten', 'gong', 'tam-tam', 'klangschale', 'didgeridoo', 'maultrommel', 'hackbrett'],
    krillionWords: ['theremin', 'nyckelharpa', 'drehleier', 'erhu', 'koto', 'shamisen', 'oud', 'bouzouki', 'charango', 'berimbau', 'kalimba', 'mbira', 'hang', 'handpan', 'vuvuzela', 'serpent', 'krummhorn', 'schalmei', 'zink', 'glas-harmonika', 'singende säge', 'regenmacher'],
    compoundHeads: ['gitarre', 'flöte', 'trommel', 'horn', 'geige', 'bass', 'harfe', 'pauke', 'phon', 'fon', 'pfeife', 'glocke'],
  },
  {
    id: 'kultur-tanz',
    category: 'kultur',
    difficulty: 'mittel',
    promptText: 'Nenne einen Tanz oder Tanzstil',
    constraintHint: 'Gesellschaftstanz, Volkstanz oder moderner Tanz',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Walzer', 'Tango', 'Salsa', 'Ballett'],
    rareExamples: ['Tarantella', 'Mazurka', 'Krump'],
    commonWords: ['walzer', 'tango', 'salsa', 'ballett', 'hip-hop', 'breakdance', 'rocknroll', 'disco', 'fox', 'foxtrott', 'polka'],
    mediumWords: ['wiener walzer', 'langsamer walzer', 'cha-cha-cha', 'rumba', 'samba', 'jive', 'paso doble', 'quickstep', 'discofox', 'swing', 'lindy hop', 'charleston', 'twist', 'mambo', 'merengue', 'bachata', 'flamenco', 'stepptanz', 'bauchtanz', 'line dance', 'volkstanz', 'schuhplattler'],
    rareWords: ['menuett', 'gavotte', 'polonaise', 'mazurka', 'quadrille', 'csárdás', 'tschardschas', 'tarantella', 'sirtaki', 'bolero', 'fandango', 'hula', 'capoeira', 'voguing', 'waacking', 'popping', 'locking', 'krumping', 'contemporary', 'ausdruckstanz'],
    krillionWords: ['courante', 'sarabande', 'allemande', 'gigue', 'passacaglia', 'chaconne', 'pavane', 'galliarde', 'bourrée', 'farandole', 'rigodon', 'forró', 'kizomba', 'zouk', 'ländler', 'zwiefacher', 'boarischer', 'kolo', 'hora', 'hopak', 'kasatschok'],
    compoundHeads: ['walzer', 'tanz', 'fox', 'tango'],
  },
  {
    id: 'kultur-farbe-speziell',
    category: 'kultur',
    difficulty: 'mittel',
    promptText: 'Nenne eine Farbe, die NICHT zu den Grundfarben Rot, Blau, Gelb oder Grün zählt',
    constraintHint: 'Farbbezeichnung, Nuance oder Pigment (Adjektiv oder Substantiv)',
    mode: 'semantic',
    commonExamples: ['Orange', 'Lila', 'Violett', 'Braun', 'Schwarz', 'Weiß'],
    rareExamples: ['Ocker', 'Magenta', 'Coelinblau', 'Zinnober'],
    commonWords: ['orange', 'lila', 'violett', 'braun', 'schwarz', 'weiß', 'grau', 'rosa', 'pink', 'beige', 'gold', 'silber', 'türkis'],
    mediumWords: ['purpur', 'magenta', 'cyan', 'indigo', 'bordeaux', 'weinrot', 'karmin', 'karminrot', 'scharlach', 'ocker', 'terrakotta', 'oliv', 'khaki', 'petrol', 'mint', 'lavendel', 'flieder', 'aubergine', 'koralle', 'lachs', 'apricot', 'creme', 'elfenbein', 'anthrazit', 'silbergrau', 'bronze', 'kupfer', 'marineblau', 'himmelblau'],
    rareWords: ['zinnober', 'kobalt', 'ultramarin', 'preußischblau', 'vermilion', 'sepia', 'umbra', 'siena', 'maigrün', 'smaragd', 'jade', 'aquamarin', 'bernstein', 'safran', 'senfgelb', 'mahagoni', 'kastanie', 'taupe', 'ecru', 'champagner', 'perlmutt', 'malve', 'fuchsia', 'amaranth'],
    krillionWords: ['coelinblau', 'lapislazuli', 'karthamin', 'tyrischer purpur', 'krapplack', 'caput mortuum', 'paynesgrau', 'vandyckbraun', 'neapelgelb', 'kadmium', 'chromoxid', 'viridian', 'chartreuse', 'celadon', 'seladon', 'alabaster', 'obsidian', 'verdigris', 'grünspan', 'karmesin'],
    compoundHeads: ['rot', 'blau', 'grün', 'gelb', 'braun', 'grau', 'weiß', 'violett', 'orange'],
  },

  // ======================== SPORT & FREIZEIT ========================
  {
    id: 'sport-ohne-ball',
    category: 'sport',
    difficulty: 'leicht',
    promptText: 'Nenne eine olympische Sportart, die ohne Ball gespielt wird',
    constraintHint: 'Disziplin ohne Ball (Leichtathletik, Kampfsport, Wassersport etc.)',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Schwimmen', 'Laufen', 'Turnen', 'Boxen'],
    rareExamples: ['Biathlon', 'Moderner Fünfkampf', 'Dressurreiten'],
    commonWords: ['schwimmen', 'laufen', 'sprint', 'marathon', 'turnen', 'boxen', 'judo', 'fechten', 'rudern', 'radfahren', 'reiten', 'ski', 'skispringen', 'eiskunstlauf', 'leichtathletik'],
    mediumWords: ['hochsprung', 'weitsprung', 'stabhochsprung', 'dreisprung', 'speerwurf', 'diskuswurf', 'hammerwurf', 'kugelstoßen', 'hürdenlauf', 'zehnkampf', 'siebenkampf', 'ringen', 'taekwondo', 'karate', 'gewichtheben', 'bogenschießen', 'schießen', 'kanu', 'kajak', 'segeln', 'surfen', 'klettern', 'skateboarding', 'biathlon', 'langlauf', 'abfahrt', 'slalom', 'rodeln', 'bob'],
    rareWords: ['synchronschwimmen', 'turmspringen', 'kunstspringen', 'trampolinturnen', 'rhythmische sportgymnastik', 'dressurreiten', 'vielseitigkeit', 'springreiten', 'eisschnelllauf', 'shorttrack', 'curling', 'skeleton', 'nordische kombination', 'freestyle', 'bmx', 'bahnradfahren', 'triathlon', 'freiwasserschwimmen'],
    krillionWords: ['moderner fünfkampf', 'gehens', 'gehen', 'straßengehen', 'hindernislauf', 'wildwasserkanu', 'kanuslalom', 'skeet', 'trap', 'luftpistole', 'degenfechten', 'florettfechten', 'säbelfechten', 'griechisch-römisch', 'breakdance', 'bouldern'],
    compoundHeads: ['lauf', 'sprung', 'wurf', 'stoßen', 'schwimmen', 'reiten', 'turnen', 'fechten', 'fahren', 'schießen', 'kampf', 'klettern'],
  },
  {
    id: 'sport-brettspiel',
    category: 'sport',
    difficulty: 'leicht',
    promptText: 'Nenne ein bekanntes Brett-, Karten- oder Gesellschaftsspiel',
    constraintHint: 'Klassiker oder modernes Brett-/Kartenspiel',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Schach', 'Mensch ärgere dich nicht', 'Monopoly', 'Uno'],
    rareExamples: ['Carcassonne', 'Go', 'Backgammon', 'Codenames'],
    commonWords: ['schach', 'dame', 'mühle', 'monopoly', 'uno', 'skat', 'mau-mau', 'poker', 'kniffel', 'yahtzee', 'memory', 'domino', 'mikado', 'halma', 'risiko'],
    mediumWords: ['catan', 'siedler von catan', 'carcassonne', 'scrabble', 'tabu', 'activity', 'cluedo', 'scotland yard', 'backgammon', 'knack', 'rommé', 'canasta', 'doppelkopf', 'schafkopf', 'tarock', 'bridge', 'blackjack', 'bingo', 'jenga', 'vier gewinnt', 'schiffe versenken', 'twister', 'labyrinth'],
    rareWords: ['go', 'shogi', 'mahjong', 'mahjongg', 'mancala', 'kalaha', 'azul', 'flügelschlag', 'wingspan', 'zug um zug', 'pandemie', 'pandemic', 'codenames', 'dixit', 'splendor', 'dominion', '7 wonders', 'agricola', 'terraforming mars', 'arche nova', 'sagaland', 'malefiz', 'tricky', 'wizard', 'ligretto', 'phase 10'],
    krillionWords: ['pachisi', 'senet', 'hnefatafl', 'reversi', 'othello', 'quarto', 'quoridor', 'hive', 'patchwork', 'scoville', 'brass', 'root', 'spirit island', 'gloomhaven', 'concordia', 'tzolk’in', 'puerto rico', 'tigris und euphrat', 'hanabi', 'love letter', 'skull king', 'werwölfe'],
  },

  // ======================== WISSENSCHAFT & WELTRAUM ========================
  {
    id: 'wissen-element',
    category: 'wissenschaft',
    difficulty: 'mittel',
    promptText: 'Nenne ein chemisches Element aus dem Periodensystem',
    constraintHint: 'Deutscher Name eines chemischen Elements',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Sauerstoff', 'Wasserstoff', 'Gold', 'Eisen'],
    rareExamples: ['Molybdän', 'Yttrium', 'Gadolinium'],
    commonWords: ['wasserstoff', 'sauerstoff', 'stickstoff', 'kohlenstoff', 'helium', 'gold', 'silber', 'eisen', 'kupfer', 'aluminium', 'blei', 'quecksilber', 'zink', 'zinn', 'platin', 'uran', 'chlor', 'natrium', 'kalium', 'kalzium', 'calcium', 'magnesium'],
    mediumWords: ['lithium', 'neon', 'argon', 'fluor', 'schwefel', 'phosphor', 'silizium', 'silicium', 'bor', 'titan', 'chrom', 'nickel', 'kobalt', 'cobalt', 'mangan', 'wolfram', 'jod', 'iod', 'brom', 'barium', 'radium', 'plutonium', 'radon', 'krypton', 'xenon', 'lithium', 'beryllium', 'arsen', 'selen', 'cadmium', 'kadmium', 'wismut', 'bismut'],
    rareWords: ['gallium', 'germanium', 'rubidium', 'strontium', 'yttrium', 'zirkonium', 'niob', 'molybdän', 'rhodium', 'palladium', 'indium', 'antimon', 'tellur', 'cäsium', 'caesium', 'lanthan', 'cer', 'neodym', 'tantal', 'iridium', 'osmium', 'thallium', 'thorium', 'polonium', 'astat', 'francium'],
    krillionWords: ['scandium', 'vanadium', 'technetium', 'ruthenium', 'praseodym', 'promethium', 'samarium', 'europium', 'gadolinium', 'terbium', 'dysprosium', 'holmium', 'erbium', 'thulium', 'ytterbium', 'lutetium', 'hafnium', 'rhenium', 'actinium', 'protactinium', 'neptunium', 'americium', 'curium', 'berkelium', 'californium', 'einsteinium', 'fermium', 'oganesson', 'tenness', 'nihonium', 'flerovium', 'livermorium'],
  },
  {
    id: 'wissen-weltraum',
    category: 'wissenschaft',
    difficulty: 'mittel',
    promptText: 'Nenne einen Begriff aus der Astronomie oder Raumfahrt',
    constraintHint: 'Himmelskörper, Phänomen oder Raumfahrtbegriff',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Stern', 'Planet', 'Mond', 'Sonne', 'Rakete'],
    rareExamples: ['Pulsar', 'Quasar', 'Perihel', 'Lagrange-Punkt'],
    commonWords: ['stern', 'planet', 'mond', 'sonne', 'erde', 'mars', 'jupiter', 'saturn', 'venus', 'merkur', 'uranus', 'neptun', 'pluto', 'galaxie', 'milchstraße', 'komet', 'asteroid', 'meteor', 'rakete', 'satellit', 'astronaut', 'raumschiff', 'schwarzes loch'],
    mediumWords: ['meteoroide', 'meteorit', 'sternbild', 'nebel', 'supernova', 'roter riese', 'weißer zwerg', 'neutronenstern', 'exoplanet', 'orbit', 'umlaufbahn', 'sonnenfinsternis', 'mondfinsternis', 'polarlicht', 'teleskop', 'raumstation', 'mondlandung', 'lichtjahr', 'gravitation', 'schwerkraft', 'urknall', 'kosmos', 'universum', 'kuipergürtel', 'oortsche wolke', 'andromeda'],
    rareWords: ['pulsar', 'quasar', 'magnetar', 'brauner zwerg', 'doppelstern', 'gravitationswelle', 'ereignishorizont', 'singularität', 'parsec', 'astronome', 'kosmologie', 'rotverschiebung', 'sonnenwind', 'korona', 'protuberanz', 'perihel', 'aphel', 'ekliptik', 'zenit', 'nadir', 'azimut', 'kapsel', 'hitzechild', 'hitzeschild'],
    krillionWords: ['lagrange-punkt', 'schwarzschildradius', 'roche-grenze', 'chandrasekhar-grenze', 'hubble-konstante', 'kilonova', 'blazar', 'hyperriese', 'wolf-rayet-stern', 'cepheid', 'syzygie', 'nutation', 'präzession', 'albedo', 'helioseismologie', 'dyson-sphäre', 'exoplanetenforschung', 'schwingby', 'swing-by'],
    compoundHeads: ['stern', 'planet', 'mond', 'galaxie', 'nebel', 'loch', 'schiff', 'station', 'komet', 'bahn', 'finsternis'],
  },

  // ======================== WORTRÄTSEL & BUCHSTABEN ========================
  {
    id: 'buchstaben-doppel-doppel',
    category: 'buchstaben',
    difficulty: 'schwer',
    promptText: 'Nenne ein deutsches Wort mit zwei verschiedenen Doppelbuchstaben (z. B. ‚Schifffahrt‘ oder ‚Balletttänzer‘)',
    constraintHint: 'Mindestens zwei Paare gleicher benachbarter Buchstaben (auch dreifache zählen!)',
    mode: 'structural',
    commonExamples: ['Schifffahrt', 'Hoffnung', 'Klassenzimmer'],
    rareExamples: ['Sauerstoffflasche', 'Kaffeeernte', 'Brennnessel'],
    structuralCheck: (word) => {
      const matches = word.toLowerCase().match(/([a-zäöüß])\1/g);
      if (!matches || matches.length < 2) {
        return { ok: false, reason: `„${word}“ braucht mindestens zwei Doppelbuchstaben-Paare.` };
      }
      const uniquePairs = new Set(matches);
      if (uniquePairs.size < 2 && matches.length < 2) {
        return { ok: false, reason: 'Es werden zwei verschiedene Doppelbuchstaben-Stellen benötigt.' };
      }
      const rarity = word.length >= 13 ? 92 : word.length >= 10 ? 75 : 50;
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-qxy',
    category: 'buchstaben',
    difficulty: 'mittel',
    promptText: 'Nenne ein deutsches Wort, das ein „Q“, „X“ oder „Y“ enthält',
    constraintHint: 'Beliebiges korrekt geschriebenes deutsches Wort mit Q, X oder Y',
    mode: 'structural',
    commonExamples: ['Qualle', 'Taxi', 'Boxen', 'Yoga'],
    rareExamples: ['Quastenflosser', 'Xylophon', 'Zylinderkopf'],
    structuralCheck: (word) => {
      if (!/[qxy]/i.test(word)) {
        return { ok: false, reason: `„${word}“ enthält weder Q, X noch Y.` };
      }
      const countRare = (word.match(/[qxy]/gi) ?? []).length;
      const rarity = Math.min(98, 35 + countRare * 18 + Math.max(0, word.length - 6) * 4);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-eszett',
    category: 'buchstaben',
    difficulty: 'mittel',
    promptText: 'Nenne ein deutsches Wort mit „ß“, das KEIN Substantiv ist (z. B. Verb oder Adjektiv)',
    constraintHint: 'Kleingeschriebenes Wort mit echtem „ß“ (nach langer Aussprache/Diphthong)',
    mode: 'structural',
    commonExamples: ['groß', 'weiß', 'heiß', 'essen? nein -> beißen'],
    rareExamples: ['außerordentlich', 'verdrießlich', 'müßig'],
    structuralCheck: (word) => {
      if (!word.includes('ß')) {
        return { ok: false, reason: `„${word}“ enthält kein „ß“.` };
      }
      if (/^[A-ZÄÖÜ]/.test(word)) {
        return { ok: false, reason: 'Substantive (großgeschrieben) sind hier nicht erlaubt – nenne ein kleingeschriebenes Verb, Adjektiv oder Adverb!' };
      }
      const rarity = word.length >= 10 ? 85 : word.length >= 7 ? 60 : 25;
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-ohne-e',
    category: 'buchstaben',
    difficulty: 'schwer',
    promptText: 'Nenne ein deutsches Substantiv mit mindestens 7 Buchstaben, das KEIN „E“ enthält',
    constraintHint: 'Großgeschriebenes Nomen, Länge >= 7, ohne den Buchstaben e/E',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Ausflug', 'Bahnhof', 'Flughafen? nein -> Krokodil'],
    rareExamples: ['Donauschifffahrt? nein -> Rundfunk', 'Wachstum', 'Rhythmus'],
    structuralCheck: (word) => {
      if (word.toLowerCase().includes('e')) {
        return { ok: false, reason: `„${word}“ enthält den Buchstaben „E“.` };
      }
      if (word.length < 7) {
        return { ok: false, reason: `„${word}“ hat nur ${word.length} Buchstaben (mindestens 7 nötig).` };
      }
      const rarity = Math.min(98, 45 + (word.length - 7) * 9);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-drei-vokale-in-folge',
    category: 'buchstaben',
    difficulty: 'schwer',
    promptText: 'Nenne ein deutsches Wort mit drei Vokalen direkt hintereinander (z. B. ‚Abenteuer‘, ‚Feuer‘, ‚Bauer‘)',
    constraintHint: '3 Vokale (a, e, i, o, u, ä, ö, ü) direkt nebeneinander',
    mode: 'structural',
    commonExamples: ['Feuer', 'Bauer', 'Abenteuer', 'Mauer'],
    rareExamples: ['Schauspieler', 'Vertrauen', 'Seeelefant', 'Tauwetter? nein -> Treue'],
    structuralCheck: (word) => {
      if (!/[aeiouäöü]{3}/i.test(word)) {
        return { ok: false, reason: `„${word}“ hat keine drei Vokale direkt hintereinander.` };
      }
      const rarity = word.length >= 10 ? 84 : word.length >= 7 ? 56 : 25;
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-palindrom-oder-anfang-ende',
    category: 'buchstaben',
    difficulty: 'mittel',
    promptText: 'Nenne ein deutsches Wort, das mit demselben Buchstaben beginnt und endet (mind. 6 Buchstaben)',
    constraintHint: 'Erster und letzter Buchstabe müssen identisch sein',
    mode: 'structural',
    commonExamples: ['Ananas', 'Reiter', 'Norden', 'Sonne? nein -> Tannenbaum? nein'],
    rareExamples: ['Reliefpfeiler', 'Eidechse', 'Osterhase? nein -> Schornsteinfegers? nein'],
    structuralCheck: (word) => {
      if (word.length < 6) {
        return { ok: false, reason: `„${word}“ muss mindestens 6 Buchstaben lang sein.` };
      }
      const lower = word.toLowerCase();
      if (lower[0] !== lower[lower.length - 1]) {
        return { ok: false, reason: `„${word}“ beginnt mit „${lower[0]}“ und endet auf „${lower[lower.length - 1]}“.` };
      }
      const isPal = lower === lower.split('').reverse().join('');
      const rarity = isPal ? 98 : Math.min(90, 35 + (word.length - 6) * 7);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-umlaut-pflicht',
    category: 'buchstaben',
    difficulty: 'leicht',
    promptText: 'Nenne ein deutsches Wort mit mindestens zwei Umlauten (ä, ö, ü)',
    constraintHint: 'Mindestens zwei Umlaut-Zeichen im selben Wort (z. B. ‚Frühlingsblüte‘)',
    mode: 'structural',
    commonExamples: ['Bücherwürmer', 'Glückspilz? nein -> Rücksicht? nein'],
    rareExamples: ['Frühlingsgefühle', 'Überschüssig', 'Käsebällchen'],
    structuralCheck: (word) => {
      const umlauts = word.toLowerCase().match(/[äöü]/g);
      if (!umlauts || umlauts.length < 2) {
        return { ok: false, reason: `„${word}“ braucht mindestens zwei Umlaute (ä, ö oder ü).` };
      }
      const rarity = Math.min(97, 42 + umlauts.length * 16 + Math.max(0, word.length - 8) * 3);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-endung-heit-keit',
    category: 'buchstaben',
    difficulty: 'leicht',
    promptText: 'Nenne ein deutsches Substantiv, das auf „-heit“ oder „-keit“ endet',
    constraintHint: 'Abstraktes Substantiv (z. B. ‚Freiheit‘, ‚Gelassenheit‘)',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Freiheit', 'Gesundheit', 'Wahrheit', 'Schönheit'],
    rareExamples: ['Geistesgegenwärtigkeit', 'Zögerlichkeit', 'Unverfrorenheit'],
    structuralCheck: (word) => {
      const lower = word.toLowerCase();
      if (!lower.endsWith('heit') && !lower.endsWith('keit')) {
        return { ok: false, reason: `„${word}“ endet nicht auf „-heit“ oder „-keit“.` };
      }
      if (word.length < 7) {
        return { ok: false, reason: 'Bitte nenne ein vollständiges Substantiv.' };
      }
      const rarity = Math.min(96, 20 + Math.max(0, word.length - 8) * 6);
      return { ok: true, rarityOverride: rarity };
    },
  },

  // ======================== ZUSAMMENGESETZTE WÖRTER (KOMPOSITA) ========================
  {
    id: 'komposita-wasser',
    category: 'komposita',
    difficulty: 'leicht',
    promptText: 'Nenne ein zusammengesetztes Wort, das mit „Wasser-“ beginnt',
    constraintHint: 'Kompositum mit „Wasser“ als Bestimmungswort (mind. 9 Buchstaben)',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Wasserfall', 'Wasserflasche', 'Wassermelone'],
    rareExamples: ['Wasserstoffperoxid', 'Wasserverdrängung', 'Wasserwaage'],
    structuralCheck: (word, analysis) => {
      const lower = word.toLowerCase();
      if (!lower.startsWith('wasser') || word.length < 9) {
        return { ok: false, reason: 'Das Wort muss mit „Wasser“ beginnen und mindestens 9 Buchstaben haben.' };
      }
      const rarity = analysis.isCompound ? Math.min(95, 38 + word.length * 2.2) : Math.min(85, 25 + word.length * 2);
      return { ok: true, rarityOverride: Math.round(rarity) };
    },
  },
  {
    id: 'komposita-tief-hoch',
    category: 'komposita',
    difficulty: 'mittel',
    promptText: 'Nenne ein zusammengesetztes Wort mit „Tief-“ oder „Hoch-“ am Anfang',
    constraintHint: 'Zusammengesetztes Nomen oder Adjektiv (z. B. ‚Tiefsee‘, ‚Hochhaus‘)',
    mode: 'structural',
    commonExamples: ['Hochhaus', 'Tiefsee', 'Hochzeit', 'Tiefgarage'],
    rareExamples: ['Tiefseeforschung', 'Hochleistungsrechner', 'Tiefkühlkost'],
    structuralCheck: (word) => {
      const lower = word.toLowerCase();
      if ((!lower.startsWith('tief') && !lower.startsWith('hoch')) || word.length < 7) {
        return { ok: false, reason: 'Das Wort muss mit „Tief“ oder „Hoch“ beginnen und zusammengesetzt sein.' };
      }
      const rarity = Math.min(96, 28 + Math.max(0, word.length - 7) * 5);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'komposita-sonne-mond',
    category: 'komposita',
    difficulty: 'leicht',
    promptText: 'Nenne ein zusammengesetztes Wort mit „Sonnen-“ oder „Mond-“ am Anfang',
    constraintHint: 'Deutsches Kompositum (z. B. ‚Sonnenblume‘, ‚Mondfinsternis‘)',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Sonnenschein', 'Sonnenbrille', 'Mondschein', 'Sonnenblume'],
    rareExamples: ['Sonnenwendfeier', 'Mondgestein', 'Sonneneruption'],
    structuralCheck: (word) => {
      const lower = word.toLowerCase();
      if ((!lower.startsWith('sonnen') && !lower.startsWith('mond')) || word.length < 8) {
        return { ok: false, reason: 'Das Wort muss mit „Sonnen“ oder „Mond“ beginnen (mind. 8 Buchstaben).' };
      }
      const rarity = Math.min(96, 26 + Math.max(0, word.length - 8) * 5);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'komposita-lange-woerter',
    category: 'komposita',
    difficulty: 'schwer',
    promptText: 'Nenne ein gültiges zusammengesetztes deutsches Substantiv mit mindestens 15 Buchstaben',
    constraintHint: 'Reales, korrekt geschriebenes deutsches Kompositum (Länge >= 15)',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Geschirrspülmaschine', 'Sehenswürdigkeit', 'Freundschaftsspiel'],
    rareExamples: ['Rindfleischetikettierung', 'Bundesverfassungsgericht', 'Schifffahrtsgesellschaft'],
    structuralCheck: (word, analysis) => {
      if (word.length < 15) {
        return { ok: false, reason: `„${word}“ hat nur ${word.length} Buchstaben (mindestens 15 nötig).` };
      }
      const partsBoost = analysis.compoundParts ? analysis.compoundParts.length * 10 : 12;
      const rarity = Math.min(99, 45 + (word.length - 15) * 3 + partsBoost);
      return { ok: true, rarityOverride: Math.round(rarity) };
    },
  },
];

// Optional Gemini AI semantic evaluator for open-ended semantic prompts
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey });
  }
  return geminiClient;
}

async function evaluateSemanticWithGemini(
  promptText: string,
  word: string,
  difficulty: Difficulty
): Promise<{ fits: boolean; rarity: number; reason: string } | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1800);

    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Du bist der strenge Schiedsrichter im deutschen Wortspiel „KrillTiefe“ (nach dem Vorbild von Krillion.io).
Aufgabe: "${promptText}"
Eingereichtes deutsches Wort: "${word}"
Schwierigkeitsgrad: ${difficulty}

Prüfe sachlich und präzise:
1. Passt dieses Wort eindeutig und korrekt zur gestellten Aufgabe? (Keine Fantasiewörter, keine vagen Ausreden.)
2. Wie selten/kreativ ist diese Antwort im Vergleich zum Durchschnitt? (10 = sehr offensichtlich/häufig, 40 = mittel, 75 = selten/klug, 95 = extrem selten/genial).
Antworte ausschließlich als JSON.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fits: { type: Type.BOOLEAN },
              rarity: { type: Type.INTEGER },
              reason: { type: Type.STRING },
            },
            required: ['fits', 'rarity', 'reason'],
          },
        },
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
    ]);

    clearTimeout(timeoutId);
    if (!response || !response.text) return null;

    const parsed = JSON.parse(response.text) as {
      fits: boolean;
      rarity: number;
      reason: string;
    };
    return {
      fits: Boolean(parsed.fits),
      rarity: Math.min(98, Math.max(10, Number(parsed.rarity) || 50)),
      reason: parsed.reason || '',
    };
  } catch {
    return null;
  }
}

export function selectPromptsForMatch(settings: RoomSettings): PromptDefinition[] {
  const excluded = new Set(settings.excludedCategories);
  const enabled = new Set(
    settings.enabledCategories.filter((c) => !excluded.has(c))
  );

  // Build custom prompt definitions if host entered custom prompts
  const customDefs: PromptDefinition[] = (settings.customPrompts || [])
    .map((text) => text.trim())
    .filter((text) => text.length >= 4)
    .map((text, idx) => ({
      id: `custom-${idx + 1}`,
      category: 'eigene' as CategoryId,
      difficulty: settings.difficulty,
      promptText: text,
      constraintHint: 'Benutzerdefinierte Aufgabe des Gastgebers',
      mode: 'semantic' as const,
      commonExamples: [],
      rareExamples: [],
    }));

  let pool = PROMPTS.filter((p) => enabled.has(p.category));

  // Filter by difficulty preference without starving the pool
  if (settings.difficulty === 'leicht') {
    const easyFirst = pool.filter((p) => p.difficulty === 'leicht' || p.difficulty === 'mittel');
    if (easyFirst.length >= settings.totalRounds) pool = easyFirst;
  } else if (settings.difficulty === 'schwer') {
    const hardFirst = pool.filter((p) => p.difficulty === 'mittel' || p.difficulty === 'schwer');
    if (hardFirst.length >= settings.totalRounds) pool = hardFirst;
  }

  if (pool.length === 0) {
    pool = [...PROMPTS];
  }

  // Sort or shuffle
  if (settings.promptOrder === 'thematisch') {
    pool = [...pool].sort((a, b) => a.category.localeCompare(b.category));
  } else {
    pool = [...pool].sort(() => Math.random() - 0.5);
  }

  // Mix in custom prompts first so hosts actually see their custom tasks!
  const combined = [...customDefs, ...pool];
  const selected: PromptDefinition[] = [];
  for (let i = 0; i < settings.totalRounds; i++) {
    selected.push(combined[i % combined.length]);
  }
  return selected;
}

export function getTierFromPoints(points: number): RarityTier {
  if (points >= 90) return 'krillion';
  if (points >= 55) return 'tiefsee';
  if (points >= 22) return 'schwarm';
  return 'plankton';
}

export async function validateWordForPrompt(
  rawWord: string,
  prompt: PromptDefinition,
  settings: RoomSettings
): Promise<WordValidationResult> {
  const trimmed = rawWord.trim();

  // 1. Basic length check
  if (trimmed.length < settings.minWordLength) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: trimmed,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: `Zu kurz: Das Wort muss mindestens ${settings.minWordLength} Zeichen lang sein.`,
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
      reason: `Zu lang: Maximal ${settings.maxWordLength} Zeichen sind erlaubt.`,
    };
  }

  // 2. Umlaut & ß rule check
  const hasUmlautOrEszett = /[äöüßÄÖÜ]/.test(trimmed);
  if (settings.umlautPolicy === 'verboten' && hasUmlautOrEszett) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: trimmed,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: 'In dieser Runde sind keine Umlaute (ä, ö, ü) oder „ß“ erlaubt.',
    };
  }
  if (settings.umlautPolicy === 'erforderlich' && !hasUmlautOrEszett) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: trimmed,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: 'In dieser Runde muss das Wort mindestens einen Umlaut (ä, ö, ü) oder ein „ß“ enthalten.',
    };
  }

  // 3. Full German Linguistic & Spellcheck Validation
  const analysis = germanDict.analyzeWord(trimmed, settings.customWords);

  if (!analysis.isValidWord) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: trimmed,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: analysis.explanation,
      suggestion: analysis.suggestions[0],
      uncertainNotice: analysis.caseMismatchOnly
        ? 'Hinweis zur Groß-/Kleinschreibung – versuche es erneut!'
        : undefined,
    };
  }

  const normalized = analysis.normalizedWord;
  const lower = normalized.toLowerCase();

  // Check if noun capitalization is required by the prompt (e.g. animal/city/tool)
  if (prompt.requireNoun && !analysis.isCustomWord && !/^[A-ZÄÖÜ]/.test(normalized)) {
    return {
      accepted: false,
      word: trimmed,
      normalizedWord: normalized,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: 'Für diese Aufgabe wird ein großgeschriebenes Substantiv erwartet.',
    };
  }

  // 4. Custom word added by the host is always accepted once it passes room rules
  if (analysis.isCustomWord) {
    const pts = adjustPointsForComplexity(75, settings);
    return {
      accepted: true,
      word: trimmed,
      normalizedWord: normalized,
      rarityTier: getTierFromPoints(pts),
      points: pts,
      depthMeters: pts * 10,
      reason: 'Eigenes Wort aus der Raum-Wortliste anerkannt!',
      isCustomWord: true,
    };
  }

  // 5. Structural prompt check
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
        reason: check.reason ?? 'Das Wort erfüllt die Regel dieser Runde nicht.',
      };
    }

    const basePts = check.rarityOverride ?? analysis.estimatedBaseRarity;
    const pts = adjustPointsForComplexity(basePts, settings);
    return {
      accepted: true,
      word: trimmed,
      normalizedWord: normalized,
      rarityTier: getTierFromPoints(pts),
      points: pts,
      depthMeters: pts * 10,
      reason: analysis.isCompound
        ? `Akzeptiert (${analysis.compoundParts?.join(' + ')})`
        : 'Regel & deutsche Rechtschreibung bestätigt!',
      isCompound: analysis.isCompound,
      compoundParts: analysis.compoundParts,
    };
  }

  // 6. Semantic prompt matching (tiered lexicon -> compound head -> Gemini AI -> cautious ruling)
  if (prompt.commonWords?.includes(lower)) {
    const pts = adjustPointsForComplexity(12, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Bekannter Klassiker – sicherer Einstieg!');
  }
  if (prompt.mediumWords?.includes(lower)) {
    const pts = adjustPointsForComplexity(34, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Solide Wahl – gute Tauchtiefe!');
  }
  if (prompt.rareWords?.includes(lower)) {
    const pts = adjustPointsForComplexity(72, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Seltener Tiefsee-Treffer!');
  }
  if (prompt.krillionWords?.includes(lower)) {
    const pts = adjustPointsForComplexity(98, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Einer von einer Krillion – außergewöhnlich selten!');
  }

  // Check compound heads (e.g., "Hammerhai" / "Riesenschwertfisch" / "Kräutermischsalz")
  if (prompt.compoundHeads && prompt.compoundHeads.some((h) => lower.endsWith(h) && lower.length > h.length)) {
    const basePts = Math.min(92, Math.max(48, analysis.estimatedBaseRarity + 12));
    const pts = adjustPointsForComplexity(basePts, settings);
    return buildAccepted(
      trimmed,
      normalized,
      pts,
      analysis,
      analysis.isCompound
        ? `Kompositum passend zur Kategorie (${analysis.compoundParts?.join(' + ')})`
        : 'Passendes zusammengesetztes Wort erkannt!'
    );
  }

  // Custom prompt from host (no predefined lexicon):
  // Use Gemini if available, otherwise accept any valid German dictionary word with calibrated rarity!
  if (prompt.category === 'eigene') {
    const aiResult = await evaluateSemanticWithGemini(
      prompt.promptText,
      normalized,
      settings.difficulty
    );
    if (aiResult) {
      if (!aiResult.fits) {
        return {
          accepted: false,
          word: trimmed,
          normalizedWord: normalized,
          rarityTier: 'ungueltig',
          points: 0,
          depthMeters: 0,
          reason: aiResult.reason || `„${normalized}“ passt nicht zur eigenen Aufgabe.`,
        };
      }
      const pts = adjustPointsForComplexity(aiResult.rarity, settings);
      return buildAccepted(trimmed, normalized, pts, analysis, aiResult.reason || 'Zur eigenen Aufgabe anerkannt!');
    }
    const pts = adjustPointsForComplexity(analysis.estimatedBaseRarity, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Gültiges deutsches Wort zur eigenen Aufgabe.');
  }

  // For standard prompts when word is valid German but not in our curated list:
  // Try fast Gemini semantic validation first if configured
  const aiResult = await evaluateSemanticWithGemini(
    prompt.promptText,
    normalized,
    settings.difficulty
  );
  if (aiResult) {
    if (!aiResult.fits) {
      return {
        accepted: false,
        word: trimmed,
        normalizedWord: normalized,
        rarityTier: 'ungueltig',
        points: 0,
        depthMeters: 0,
        reason: aiResult.reason || `„${normalized}“ passt thematisch nicht zu dieser Aufgabe.`,
      };
    }
    const pts = adjustPointsForComplexity(aiResult.rarity, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, aiResult.reason || 'Thematisch & sprachlich bestätigt!');
  }

  // Local deterministic fallback when word is valid German, NOT in prompt's lexicon or compound heads:
  // Reject clearly unrelated words instead of letting players spam "Tisch" for "Meerestier",
  // and give an informative explanation!
  return {
    accepted: false,
    word: trimmed,
    normalizedWord: normalized,
    rarityTier: 'ungueltig',
    points: 0,
    depthMeters: 0,
    reason: `„${normalized}“ ist zwar korrektes Deutsch, konnte dieser Kategorie aber nicht eindeutig zugeordnet werden.`,
    uncertainNotice: 'Tipp: Nutze ein eindeutigeres Wort oder ein zusammengesetztes Wort der Kategorie.',
  };
}

function adjustPointsForComplexity(basePoints: number, settings: RoomSettings): number {
  let pts = basePoints;
  if (settings.wordComplexity === 'einfach') {
    // Reward simple valid words a bit more
    pts = Math.min(100, Math.round(pts * 1.1 + 5));
  } else if (settings.wordComplexity === 'anspruchsvoll') {
    // Common words yield less, rare compounds yield up to 100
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
    rarityTier: getTierFromPoints(points),
    points,
    depthMeters: points * 10,
    reason,
    isCompound: analysis.isCompound,
    compoundParts: analysis.compoundParts,
    isCustomWord: analysis.isCustomWord,
  };
}

export function getCategoryLabel(category: CategoryId): string {
  return CATEGORY_LABELS[category] ?? category;
}

export const ALL_PROMPTS_COUNT = PROMPTS.length;
