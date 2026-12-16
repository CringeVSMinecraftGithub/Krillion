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
  commonWords?: string[];
  mediumWords?: string[];
  rareWords?: string[];
  krillionWords?: string[];
  compoundHeads?: string[];
  requireNoun?: boolean;
  structuralCheck?: (
    word: string,
    analysis: DictionaryAnalysis
  ) => { ok: boolean; reason?: string; rarityOverride?: number };
}

const PROMPTS: PromptDefinition[] = [
  // ======================== TIERE & NATUR ========================
  {
    id: 'tiere-meer',
    category: 'tiere',
    difficulty: 'leicht',
    promptText: 'Ein Tier im Meer',
    constraintHint: 'Meerestier oder Fisch',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Fisch', 'Hai', 'Wal', 'Delfin'],
    rareExamples: ['Quastenflosser', 'Dugong', 'Nautilus'],
    commonWords: ['fisch', 'hai', 'wal', 'delfin', 'delphin', 'krabbe', 'krebs', 'qualle', 'oktopus', 'krake', 'seestern', 'seehund', 'robbe'],
    mediumWords: ['rochen', 'thunfisch', 'lachs', 'schwertfisch', 'kugelfisch', 'seepferdchen', 'hummer', 'languste', 'garnele', 'muräne', 'seelöwe', 'orca', 'schwertwal', 'blauwal', 'pottwal', 'buckelwal', 'seeigel', 'muschel', 'auster', 'sepia', 'kalmar', 'aal', 'zitteraal', 'hammerhai', 'walhai', 'clownfisch', 'feuerfisch', 'barrakuda', 'seekuh', 'krill'],
    rareWords: ['mantarochen', 'narwal', 'beluga', 'tümmler', 'seegurke', 'seeanemone', 'einsiedlerkrebs', 'nautilus', 'riesenkalamar', 'leuchtqualle', 'feuerqualle', 'stachelrochen', 'koralle', 'schwamm', 'meeresschildkröte', 'makrele', 'hering', 'kabeljau', 'dorsch', 'scholle', 'flunder', 'stör', 'marlin'],
    krillionWords: ['quastenflosser', 'vampirtintenfisch', 'dugong', 'blobfisch', 'riemenfisch', 'tiefseeangler', 'pfeilschwanzkrebs', 'bärtierchen', 'seefeder', 'glasfisch', 'mondfisch'],
    compoundHeads: ['fisch', 'hai', 'wal', 'rochen', 'krabbe', 'krebs', 'qualle', 'muschel', 'robbe', 'delfin', 'delphin', 'kalmar', 'oktopus', 'aal', 'garnele', 'schnecke', 'schildkröte'],
  },
  {
    id: 'tiere-vierbeiner',
    category: 'tiere',
    difficulty: 'leicht',
    promptText: 'Ein Tier mit 4 Beinen',
    constraintHint: 'Säugetier oder Reptil auf vier Beinen',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Hund', 'Katze', 'Pferd', 'Kuh'],
    rareExamples: ['Okapi', 'Gürteltier', 'Schnabeltier'],
    commonWords: ['hund', 'katze', 'pferd', 'kuh', 'schwein', 'schaf', 'ziege', 'löwe', 'tiger', 'bär', 'wolf', 'fuchs', 'hase', 'kaninchen', 'maus', 'ratte', 'elefant', 'giraffe', 'zebra', 'hirsch', 'reh', 'esel'],
    mediumWords: ['leopard', 'gepard', 'jaguar', 'puma', 'panther', 'luchs', 'hyäne', 'kamel', 'dromedar', 'lama', 'alpaka', 'nilpferd', 'flusspferd', 'nashorn', 'krokodil', 'alligator', 'schildkröte', 'eidechse', 'chamäleon', 'leguan', 'gecko', 'igel', 'dachs', 'marder', 'otter', 'biber', 'waschbär', 'hamster', 'meerschweinchen', 'frettchen', 'eichhörnchen', 'koala', 'wombat', 'wildschwein'],
    rareWords: ['okapi', 'tapir', 'gürteltier', 'faultier', 'ameisenbär', 'schuppentier', 'nasenbär', 'erdmännchen', 'murmeltier', 'chinchilla', 'koboldmaki', 'schnabeltier', 'antilope', 'gazelle', 'gnu', 'büffel', 'elch', 'rentier', 'steinbock', 'gämse', 'komodowaran', 'axolotl', 'feuersalamander'],
    krillionWords: ['numbat', 'quokka', 'bilby', 'erdferkel', 'beutelteufel', 'babirusa', 'kapibara', 'capybara', 'saiga', 'kudu', 'oryx', 'karakal', 'serval', 'ozelot', 'fennek', 'vielfraß', 'hermelin'],
    compoundHeads: ['hund', 'katze', 'pferd', 'schwein', 'bär', 'maus', 'ratte', 'hirsch', 'fuchs', 'wolf', 'ziege', 'schaf', 'krokodil', 'echse', 'tier'],
  },
  {
    id: 'tiere-fliegen',
    category: 'tiere',
    difficulty: 'leicht',
    promptText: 'Etwas, das fliegen kann',
    constraintHint: 'Tier, Flugzeug oder Gegenstand in der Luft',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Vogel', 'Flugzeug', 'Biene', 'Adler'],
    rareExamples: ['Albatros', 'Kolibri', 'Zeppelin'],
    commonWords: ['vogel', 'adler', 'taube', 'ente', 'eule', 'spatz', 'möwe', 'schwan', 'papagei', 'fledermaus', 'biene', 'wespe', 'fliege', 'mücke', 'schmetterling', 'flugzeug', 'hubschrauber', 'helikopter', 'rakete', 'ballon', 'drachen'],
    mediumWords: ['falke', 'habicht', 'bussard', 'geier', 'rabe', 'krähe', 'elster', 'amsel', 'drossel', 'schwalbe', 'storch', 'reiher', 'kranich', 'flamingo', 'pelikan', 'hummel', 'hornisse', 'libelle', 'motte', 'maikäfer', 'marienkäfer', 'glühwürmchen', 'heißluftballon', 'zeppelin', 'drohne', 'segelflugzeug', 'gleitschirm', 'fallschirm', 'frisbee', 'bumerang'],
    rareWords: ['kolibri', 'albatros', 'tukan', 'kakadu', 'eisvogel', 'specht', 'kuckuck', 'nachtigall', 'rotkehlchen', 'flughund', 'gleithörnchen', 'fliegender fisch', 'luftschiff', 'raumschiff', 'raumfähre', 'papierflieger', 'pfeil'],
    krillionWords: ['wanderalbatros', 'mauersegler', 'turmfalke', 'schneeeule', 'pelikan', 'fregattvogel', 'kondor', 'marabu', 'ibis', 'trappe', 'gyrocopter', 'tragschrauber'],
    compoundHeads: ['vogel', 'adler', 'falke', 'eule', 'ente', 'gans', 'taube', 'möwe', 'falter', 'fliege', 'mücke', 'biene', 'wespe', 'flugzeug', 'ballon', 'schiff', 'flieger', 'drachen'],
  },

  // ======================== ORTE & LÄNDER ========================
  {
    id: 'geo-stadt-de',
    category: 'geografie',
    difficulty: 'leicht',
    promptText: 'Eine Stadt in Deutschland',
    constraintHint: 'Deutscher Stadtname',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Berlin', 'Hamburg', 'München', 'Köln'],
    rareExamples: ['Quedlinburg', 'Aschaffenburg', 'Passau'],
    commonWords: ['berlin', 'hamburg', 'münchen', 'köln', 'frankfurt', 'stuttgart', 'düsseldorf', 'leipzig', 'dortmund', 'essen', 'bremen', 'dresden', 'hannover', 'nürnberg', 'bonn'],
    mediumWords: ['duisburg', 'bochum', 'wuppertal', 'bielefeld', 'münster', 'karlsruhe', 'mannheim', 'augsburg', 'wiesbaden', 'braunschweig', 'chemnitz', 'kiel', 'aachen', 'halle', 'magdeburg', 'freiburg', 'lübeck', 'erfurt', 'mainz', 'rostock', 'kassel', 'potsdam', 'oldenburg', 'osnabrück', 'heidelberg', 'regensburg', 'würzburg', 'wolfsburg', 'ulm', 'trier', 'jena', 'flensburg', 'konstanz'],
    rareWords: ['gelsenkirchen', 'mönchengladbach', 'krefeld', 'oberhausen', 'hagen', 'saarbrücken', 'hamm', 'ludwigshafen', 'leverkusen', 'solingen', 'herne', 'neuss', 'darmstadt', 'paderborn', 'ingolstadt', 'fürth', 'offenbach', 'heilbronn', 'pforzheim', 'göttingen', 'koblenz', 'erlangen', 'lüneburg', 'brandenburg', 'aschaffenburg', 'quedlinburg', 'bamberg', 'passau', 'weimar', 'schwerin', 'tübingen', 'bayreuth'],
    krillionWords: ['naumburg', 'coburg', 'marburg', 'offenburg', 'rothenburg', 'wittenberg', 'greifswald', 'stralsund', 'wismar', 'worms', 'speyer', 'fulda', 'gießen', 'norderney', 'eckernförde', 'meersburg', 'landshut', 'zwickau', 'plauen'],
    compoundHeads: ['burg', 'berg', 'stadt', 'furt', 'hausen', 'heim', 'dorf'],
  },
  {
    id: 'geo-land-europa',
    category: 'geografie',
    difficulty: 'leicht',
    promptText: 'Ein Land in Europa',
    constraintHint: 'Europäischer Staat',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Deutschland', 'Frankreich', 'Italien', 'Spanien'],
    rareExamples: ['Slowenien', 'Estland', 'Andorra'],
    commonWords: ['deutschland', 'österreich', 'schweiz', 'frankreich', 'italien', 'spanien', 'portugal', 'niederlande', 'belgien', 'dänemark', 'norwegen', 'schweden', 'finnland', 'polen', 'griechenland', 'irland', 'großbritannien', 'england'],
    mediumWords: ['tschechien', 'ungarn', 'kroatien', 'island', 'luxemburg', 'rumänien', 'bulgarien', 'slowakei', 'slowenien', 'serbien', 'ukraine', 'schottland', 'wales', 'malta', 'zypern'],
    rareWords: ['estland', 'lettland', 'litauen', 'albanien', 'bosnien', 'montenegro', 'nordmazedonien', 'moldau', 'liechtenstein', 'monaco', 'andorra', 'san marino', 'vatikanstadt', 'belarus', 'weißrussland', 'kosovo'],
    krillionWords: ['färöer', 'gibraltar', 'jersey', 'guernsey', 'isle of man'],
  },
  {
    id: 'geo-stadt-burg',
    category: 'geografie',
    difficulty: 'mittel',
    promptText: 'Eine Stadt, die auf „-burg“ endet',
    constraintHint: 'Ortsname mit Endung -burg',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Hamburg', 'Augsburg', 'Salzburg'],
    rareExamples: ['Quedlinburg', 'Aschaffenburg', 'Lüneburg'],
    commonWords: ['hamburg', 'augsburg', 'salzburg', 'duisburg', 'freiburg', 'würzburg', 'magdeburg', 'regensburg', 'wolfsburg', 'luxemburg'],
    mediumWords: ['oldenburg', 'lüneburg', 'flensburg', 'brandenburg', 'marburg', 'coburg', 'offenburg', 'rothenburg', 'naumburg', 'aschaffenburg', 'quedlinburg', 'straßburg', 'petersburg', 'johannesburg'],
    rareWords: ['neubrandenburg', 'siegburg', 'homburg', 'limburg', 'wasserburg', 'lauenburg', 'bitburg', 'nienburg', 'dillenburg', 'merseburg', 'weißenburg', 'oranienburg', 'blankenburg', 'klosterneuburg', 'wartburg', 'marienburg'],
    structuralCheck: (word, analysis) => {
      if (!word.toLowerCase().endsWith('burg') || word.length < 6) {
        return { ok: false, reason: `„${word}“ endet nicht auf „-burg“.` };
      }
      return { ok: true, rarityOverride: analysis.estimatedBaseRarity };
    },
  },
  {
    id: 'geo-stadt-o',
    category: 'geografie',
    difficulty: 'mittel',
    promptText: 'Eine Stadt, die auf „-o“ endet',
    constraintHint: 'Stadtname mit Endbuchstabe O',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Tokio', 'Oslo', 'Kairo'],
    rareExamples: ['Quito', 'Bilbao', 'Sapporo'],
    commonWords: ['tokio', 'oslo', 'kairo', 'chicago', 'toronto', 'porto', 'monaco'],
    mediumWords: ['kyoto', 'osaka', 'sapporo', 'palermo', 'bilbao', 'quito', 'santiago', 'montevideo', 'sacramento', 'orlando', 'toledo', 'oviedo', 'como', 'trento', 'taranto'],
    rareWords: ['aleppo', 'bamako', 'maputo', 'rosario', 'salerno', 'livorno', 'pesaro', 'treviso', 'grosseto', 'vigo', 'lugo', 'faro', 'nagano', 'matsumoto', 'reno', 'acapulco'],
    structuralCheck: (word, analysis) => {
      if (!word.toLowerCase().endsWith('o') || word.length < 3) {
        return { ok: false, reason: `„${word}“ endet nicht auf „o“.` };
      }
      return { ok: true, rarityOverride: analysis.estimatedBaseRarity };
    },
  },

  // ======================== ESSEN & TRINKEN ========================
  {
    id: 'essen-kuehlschrank',
    category: 'essen',
    difficulty: 'leicht',
    promptText: 'Etwas im Kühlschrank',
    constraintHint: 'Lebensmittel oder Getränk aus dem Kühlschrank',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Milch', 'Käse', 'Butter', 'Wurst', 'Eier'],
    rareExamples: ['Artischocke', 'Kimchi', 'Pastinake'],
    commonWords: ['milch', 'käse', 'butter', 'wurst', 'schinken', 'salami', 'ei', 'eier', 'joghurt', 'quark', 'sahne', 'frischkäse', 'marmelade', 'ketchup', 'senf', 'mayonnaise', 'saft', 'orangensaft', 'apfelsaft', 'wasser', 'bier', 'wein', 'cola', 'limo', 'tomate', 'gurke', 'salat', 'karotte', 'möhre', 'paprika', 'apfel'],
    mediumWords: ['mozzarella', 'gouda', 'feta', 'parmesan', 'hefe', 'pesto', 'hummus', 'tofu', 'sojamilch', 'hafermilch', 'mandelmilch', 'eistee', 'sekt', 'prosecco', 'fleisch', 'hähnchen', 'lachs', 'speck', 'bacon', 'zitrone', 'limette', 'erdbeere', 'traube', 'weintraube', 'brokkoli', 'blumenkohl', 'zucchini', 'spinat', 'pilz', 'champignon', 'lauch', 'frühlingszwiebel', 'radieschen', 'oliven', 'gurkenglas', 'pudding', 'milchreis'],
    rareWords: ['kimchi', 'kefir', 'buttermilch', 'schmand', 'crème fraîche', 'mascarpone', 'ricotta', 'burrata', 'halloumi', 'tempeh', 'miso', 'wasabi', 'kapern', 'sardellen', 'artischocke', 'spargel', 'kohlrabi', 'sellerie', 'aubergine', 'fenchel', 'pastinake', 'chicorée', 'rucola', 'feldsalat', 'kresse', 'ingwer'],
    krillionWords: ['kombucha', 'sauermilch', 'labneh', 'tzatziki', 'aioli', 'harissa', 'tamarinde', 'topinambur', 'schwarzwurzel', 'mangold', 'pak choi', 'edamame', 'seitan'],
    compoundHeads: ['milch', 'käse', 'wurst', 'saft', 'salat', 'soße', 'sauce', 'joghurt', 'butter', 'fleisch', 'fisch', 'beere', 'kohl', 'brot', 'aufstrich', 'creme'],
  },
  {
    id: 'essen-fruehstueck',
    category: 'essen',
    difficulty: 'leicht',
    promptText: 'Etwas auf dem Frühstückstisch',
    constraintHint: 'Essen, Aufstrich, Getränk oder Geschirr beim Frühstück',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Brötchen', 'Brot', 'Kaffee', 'Käse', 'Marmelade'],
    rareExamples: ['Croissant', 'Porridge', 'Grapefruit'],
    commonWords: ['brot', 'brötchen', 'toast', 'butter', 'marmelade', 'honig', 'nutella', 'käse', 'wurst', 'schinken', 'ei', 'spiegelei', 'rührei', 'kaffee', 'tee', 'milch', 'kakao', 'orangensaft', 'saft', 'wasser', 'müsli', 'cornflakes', 'joghurt', 'tasse', 'teller', 'messer', 'löffel', 'serviette'],
    mediumWords: ['croissant', 'laugenbrötchen', 'brezel', 'vollkornbrot', 'knäckebrot', 'pfannkuchen', 'waffel', 'haferflocken', 'porridge', 'frischkäse', 'quark', 'lachs', 'avocado', 'tomate', 'gurke', 'apfel', 'banane', 'erdbeere', 'blaubeere', 'himbeere', 'zucker', 'salz', 'pfeffer', 'espresso', 'cappuccino', 'latte', 'eierbecher', 'kaffeekanne', 'toaster', 'zuckerdose'],
    rareWords: ['brioche', 'bagel', 'baguette', 'ciabatta', 'pancake', 'omelett', 'pochierte eier', 'schakschuka', 'birchermüsli', 'granola', 'chiasamen', 'leinsamen', 'ahornsirup', 'erdnussbutter', 'mandelmus', 'konfitüre', 'gelee', 'grapefruit', 'feige', 'kiwi', 'matcha'],
    krillionWords: ['eggs benedict', 'franzbrötchen', 'stuten', 'hefezopf', 'schokocroissant', 'sanddornmarmelade', 'quittengelee', 'blutorangensaft', 'butterdose', 'teekanne', 'milchkanne'],
    compoundHeads: ['brot', 'brötchen', 'kaffee', 'tee', 'saft', 'ei', 'müsli', 'marmelade', 'käse', 'wurst', 'tasse', 'kanne', 'löffel', 'messer'],
  },
  {
    id: 'essen-getraenk',
    category: 'essen',
    difficulty: 'leicht',
    promptText: 'Ein Getränk',
    constraintHint: 'Kalt- oder Heißgetränk (alkoholfrei oder alkoholisch)',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Wasser', 'Kaffee', 'Cola', 'Saft', 'Bier'],
    rareExamples: ['Kombucha', 'Matcha', 'Ayran'],
    commonWords: ['wasser', 'mineralwasser', 'kaffee', 'tee', 'milch', 'kakao', 'saft', 'apfelsaft', 'orangensaft', 'cola', 'fanta', 'sprite', 'limonade', 'limo', 'bier', 'wein', 'rotwein', 'weißwein', 'sekt', 'schorle', 'apfelschorle'],
    mediumWords: ['espresso', 'cappuccino', 'latte', 'eiskaffee', 'eistee', 'grüntee', 'schwarztee', 'kamillentee', 'pfefferminztee', 'smoothie', 'milkshake', 'milchshake', 'energydrink', 'sprudel', 'tonic', 'cocktail', 'prosecco', 'champagner', 'whisky', 'wodka', 'gin', 'rum', 'likör', 'glühwein', 'punsch', 'weizenbier', 'pils', 'radler'],
    rareWords: ['matcha', 'kombucha', 'ayran', 'kefir', 'lassi', 'chai', 'mate', 'buttermilch', 'holunderschorle', 'rhabarberschorle', 'traubensaft', 'kirschsaft', 'multivitaminsaft', 'ginger ale', 'bitter lemon', 'spezi', 'malzbier', 'federweißer', 'cidre', 'cider', 'mojito', 'caipirinha', 'aperol'],
    krillionWords: ['kava', 'horchata', 'tamarindensaft', 'sanddornsaft', 'birkensaft', 'kvass', 'kwas', 'sake', 'mead', 'met', 'absinth', 'grappa', 'ouzo', 'mezcal', 'cold brew', 'flat white'],
    compoundHeads: ['wasser', 'saft', 'tee', 'kaffee', 'milch', 'bier', 'wein', 'schorle', 'drink', 'shake', 'likör', 'punsch'],
  },
  {
    id: 'essen-suessigkeit',
    category: 'essen',
    difficulty: 'leicht',
    promptText: 'Eine Süßigkeit oder ein Snack',
    constraintHint: 'Nascherei, Gebäck oder Knabbersnack',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Schokolade', 'Gummibärchen', 'Chips', 'Keks'],
    rareExamples: ['Macaron', 'Baklava', 'Nougat'],
    commonWords: ['schokolade', 'gummibärchen', 'chips', 'keks', 'kekse', 'bonbon', 'lutscher', 'kaugummi', 'eis', 'eiscreme', 'kuchen', 'torte', 'muffin', 'donut', 'popcorn', 'lakritz', 'nüsse', 'erdnüsse', 'salzstangen'],
    mediumWords: ['praline', 'marzipan', 'nougat', 'karamell', 'toffee', 'trüffel', 'brownie', 'waffel', 'crêpe', 'pfannkuchen', 'berliner', 'krapfen', 'streuselkuchen', 'käsekuchen', 'apfelstrudel', 'tiramisu', 'pudding', 'schokoriegel', 'fruchtgummi', 'marshmallows', 'flips', 'nachos', 'crackers', 'brezel', 'pistazien', 'cashews', 'studentenfutter'],
    rareWords: ['macaron', 'baklava', 'halva', 'turrón', 'cannoli', 'churros', 'profiterole', 'éclair', 'panna cotta', 'crème brûlée', 'mousse', 'baiser', 'schaumkuss', 'lebkuchen', 'spekulatius', 'dominostein', 'zimtschnecke', 'schokokuss', 'weingummi', 'zuckerwatte', 'gebrannte mandeln'],
    krillionWords: ['baumkuchen', 'sachertorte', 'schwarzwälder kirschtorte', 'mozartkugel', 'florentiner', 'makrone', 'kokosmakrone', 'dampfnudel', 'kaiserschmarrn', 'germknödel', 'mochi', 'dorayaki'],
    compoundHeads: ['schokolade', 'kuchen', 'torte', 'keks', 'bonbon', 'eis', 'riegel', 'chips', 'nuss', 'nüsse', 'gummi', 'creme', 'bärchen'],
  },
  {
    id: 'essen-schaelen',
    category: 'essen',
    difficulty: 'leicht',
    promptText: 'Etwas, das man vor dem Essen schält',
    constraintHint: 'Obst, Gemüse oder Nuss mit Schale',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Banane', 'Orange', 'Kartoffel', 'Apfel'],
    rareExamples: ['Topinambur', 'Schwarzwurzel', 'Litschi'],
    commonWords: ['banane', 'orange', 'apfelsine', 'mandarine', 'kartoffel', 'zwiebel', 'knoblauch', 'kiwi', 'apfel', 'birne', 'karotte', 'möhre', 'gurke', 'ei', 'nuss', 'walnuss', 'erdnuss'],
    mediumWords: ['mango', 'ananas', 'avocado', 'granatapfel', 'grapefruit', 'pomelo', 'pampelmuse', 'litschi', 'papaya', 'melone', 'honigmelone', 'wassermelone', 'spargel', 'kohlrabi', 'sellerie', 'rübe', 'steckrübe', 'kürbis', 'ingwer', 'rettich', 'haselnuss', 'pistazie', 'kastanie', 'marone', 'kokosnuss', 'clementine'],
    rareWords: ['pastinake', 'petersilienwurzel', 'schwarzwurzel', 'topinambur', 'artischocke', 'kaktusfeige', 'drachenfrucht', 'rambutan', 'jackfrucht', 'durian', 'maniok', 'yamswurzel', 'süßkartoffel', 'taro', 'meerrettich', 'wasabi', 'macadamia', 'paranuss', 'pekannuss', 'garnele'],
    compoundHeads: ['kartoffel', 'rübe', 'wurzel', 'frucht', 'nuss', 'melone', 'apfel', 'birne', 'zwiebel', 'orange'],
  },

  // ======================== ALLTAG & ZUHAUSE ========================
  {
    id: 'alltag-bad',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Etwas im Badezimmer',
    constraintHint: 'Gegenstand, Möbel oder Pflegeprodukt im Bad',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Zahnbürste', 'Handtuch', 'Seife', 'Spiegel'],
    rareExamples: ['Bimsstein', 'Zahnseide', 'Badematte'],
    commonWords: ['zahnbürste', 'zahnpasta', 'seife', 'shampoo', 'duschgel', 'handtuch', 'badetuch', 'spiegel', 'waschbecken', 'dusche', 'badewanne', 'toilette', 'klo', 'klopapier', 'toilettenpapier', 'klobürste', 'föhn', 'haartrockner', 'kamm', 'bürste', 'rasierer', 'creme', 'deo', 'parfüm', 'waage'],
    mediumWords: ['waschlappen', 'bademantel', 'badematte', 'duschvorhang', 'duschkopf', 'wasserhahn', 'abfluss', 'stöpsel', 'zahnseide', 'mundspülung', 'elektrische zahnbürste', 'nagelschere', 'nagelfeile', 'pinzette', 'wattestäbchen', 'wattepad', 'rasierschaum', 'aftershave', 'bodylotion', 'gesichtscreme', 'lippenbalsam', 'haarspray', 'haargel', 'lockenstab', 'glätteisen', 'wäschekorb', 'mülleimer'],
    rareWords: ['bimsstein', 'luffaschwamm', 'badeschwamm', 'badesalz', 'badebombe', 'schaumbad', 'peeling', 'toner', 'serum', 'sonnencreme', 'augenbrauenstift', 'wimperntusche', 'nagellack', 'nagellackentferner', 'nagelknipser', 'bidet', 'handtuchhalter', 'seifenspender', 'zahnputzbecher', 'personenwaage'],
    krillionWords: ['nasendusche', 'munddusche', 'epilierer', 'rasierpinsel', 'rasierhobel', 'alaunstein', 'fußfeile', 'hornhauthobel', 'wärmflasche', 'duschhocker'],
    compoundHeads: ['bürste', 'tuch', 'seife', 'gel', 'creme', 'spiegel', 'wanne', 'dusche', 'papier', 'schaum', 'spray', 'schere', 'matte', 'becher'],
  },
  {
    id: 'alltag-kueche',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Etwas in der Küche',
    constraintHint: 'Gerät, Geschirr, Besteck oder Möbel in der Küche',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Messer', 'Gabel', 'Topf', 'Pfanne', 'Herd'],
    rareExamples: ['Nudelholz', 'Knoblauchpresse', 'Pürierstab'],
    commonWords: ['messer', 'gabel', 'löffel', 'teller', 'tasse', 'glas', 'topf', 'pfanne', 'herd', 'ofen', 'backofen', 'kühlschrank', 'spüle', 'spülmaschine', 'mikrowelle', 'toaster', 'wasserkocher', 'kaffeemaschine', 'schneidebrett', 'schüssel', 'sieb', 'tisch', 'stuhl'],
    mediumWords: ['kochtopf', 'bratpfanne', 'wok', 'auflaufform', 'backblech', 'backpapier', 'alufolie', 'frischhaltefolie', 'küchenrolle', 'geschirrtuch', 'spülschwamm', 'spülmittel', 'korkenzieher', 'flaschenöffner', 'dosenöffner', 'schäler', 'sparschäler', 'reibe', 'käsereibe', 'schneebesen', 'kochlöffel', 'pfannenwender', 'schöpfkelle', 'suppenkelle', 'nudelholz', 'teigrolle', 'messbecher', 'küchenwaage', 'mixer', 'pürierstab', 'handrührgerät', 'dunstabzugshaube', 'gefrierschrank'],
    rareWords: ['knoblauchpresse', 'zitronenpresse', 'salatschleuder', 'teigschaber', 'fleischklopfer', 'kartoffelstampfer', 'eierschneider', 'pizzaroller', 'pizzaschneider', 'espressokocher', 'siebträger', 'milchaufschäumer', 'reiskocher', 'heißluftfritteuse', 'kontaktgrill', 'waffeleisen', 'sandwichmaker', 'mörser', 'stößel', 'thermometer'],
    krillionWords: ['spätzlepresse', 'passiermühle', 'flotte lotte', 'kugelausstecher', 'tortenheber', 'gebäckzange', 'tranchiermesser', 'brotkasten', 'gewürzregal', 'untersetzer'],
    compoundHeads: ['messer', 'löffel', 'gabel', 'topf', 'pfanne', 'maschine', 'kocher', 'brett', 'schüssel', 'tuch', 'waage', 'presse', 'schneider', 'reibe', 'sieb', 'becher'],
  },
  {
    id: 'alltag-strom',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Etwas, das Strom oder einen Akku braucht',
    constraintHint: 'Elektrisches Gerät im Alltag',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Handy', 'Fernseher', 'Laptop', 'Lampe'],
    rareExamples: ['Beamer', 'Saugroboter', 'Drohne'],
    commonWords: ['handy', 'smartphone', 'laptop', 'computer', 'pc', 'fernseher', 'tv', 'tablet', 'lampe', 'kühlschrank', 'waschmaschine', 'spülmaschine', 'staubsauger', 'toaster', 'kaffeemaschine', 'mikrowelle', 'föhn', 'konsole', 'playstation', 'xbox', 'radio', 'wecker', 'uhr'],
    mediumWords: ['monitor', 'bildschirm', 'drucker', 'scanner', 'router', 'wlan-router', 'tastatur', 'maus', 'kopfhörer', 'lautsprecher', 'box', 'soundbar', 'beamer', 'kamera', 'ladegerät', 'powerbank', 'smartwatch', 'e-bike', 'e-scooter', 'bohrmaschine', 'akkuschrauber', 'bügeleisen', 'ventilator', 'klimaanlage', 'heizung', 'trockner', 'wäschetrockner', 'wasserkocher', 'mixer', 'pürierstab', 'herd', 'backofen'],
    rareWords: ['saugroboter', 'mähroboter', 'drohne', 'vr-brille', 'e-reader', 'kindle', 'rasierer', 'epilierer', 'zahnbürste', 'luftbefeuchter', 'luftreiniger', 'heißluftfritteuse', 'reiskocher', 'waffeleisen', 'nähmaschine', 'lötkolben', 'taschenlampe', 'stirnlampe', 'dashcam', 'navigationsgerät', 'türglocke', 'klingel'],
    krillionWords: ['grafikkarte', 'server', 'nas', 'oszilloskop', 'multimeter', '3d-drucker', 'induktionskochfeld', 'durchlauferhitzer', 'wärmepumpe', 'wallbox', 'defibrillator'],
    compoundHeads: ['maschine', 'gerät', 'sauger', 'kocher', 'lampe', 'uhr', 'telefon', 'handy', 'roboter', 'drucker', 'schrauber', 'hörer', 'spieler'],
  },
  {
    id: 'alltag-kleidung',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Ein Kleidungsstück',
    constraintHint: 'Was man am Körper trägt (inkl. Schuhe/Accessoires)',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Hose', 'T-Shirt', 'Pullover', 'Jacke', 'Schuh'],
    rareExamples: ['Anorak', 'Korsett', 'Latzhose'],
    commonWords: ['hose', 'jeans', 't-shirt', 'shirt', 'hemd', 'bluse', 'pullover', 'pulli', 'hoodie', 'jacke', 'mantel', 'kleid', 'rock', 'socke', 'socken', 'strumpf', 'schuh', 'schuhe', 'sneaker', 'stiefel', 'mütze', 'hut', 'kappe', 'schal', 'handschuh', 'unterhose', 'unterhemd', 'schlafanzug', 'pyjama'],
    mediumWords: ['strickjacke', 'cardigan', 'weste', 'sakko', 'anzug', 'blazer', 'kostüm', 'badehose', 'badeanzug', 'bikini', 'regenjacke', 'winterjacke', 'daunenjacke', 'trenchcoat', 'parka', 'jogginghose', 'leggings', 'shorts', 'kurze hose', 'sweatshirt', 'poloshirt', 'rollkragenpullover', 'strumpfhose', 'sandalen', 'flip-flops', 'hausschuhe', 'wanderschuhe', 'krawatte', 'fliege', 'gürtel', 'cap', 'basecap', 'stirnband'],
    rareWords: ['anorak', 'blouson', 'overall', 'jumpsuit', 'latzhose', 'lederhose', 'dirndl', 'kimono', 'poncho', 'cape', 'bolero', 'tunika', 'korsett', 'mieder', 'smoking', 'frack', 'bademantel', 'nachthemd', 'stulpen', 'gamaschen', 'mokassins', 'espadrilles', 'clog', 'clogs', 'ballettröckchen'],
    krillionWords: ['knickerbocker', 'bundfaltenhose', 'schlaghose', 'lodenmantel', 'dufflecoat', 'stola', 'schärpe', 'manschettenknopf', 'hosenträger', 'schlafmütze', 'baskenmütze'],
    compoundHeads: ['hose', 'jacke', 'mantel', 'hemd', 'shirt', 'pullover', 'kleid', 'rock', 'schuh', 'schuhe', 'stiefel', 'mütze', 'socken', 'anzug'],
  },
  {
    id: 'alltag-urlaub',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Etwas, das man in den Urlaub einpackt',
    constraintHint: 'Reisegepäck, Kleidung oder Dokument',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Badehose', 'Sonnencreme', 'Sonnenbrille', 'Handtuch'],
    rareExamples: ['Reisepass', 'Nackenkissen', 'Mückenspray'],
    commonWords: ['koffer', 'rucksack', 'tasche', 'badehose', 'badeanzug', 'bikini', 'handtuch', 'strandtuch', 'sonnenbrille', 'sonnencreme', 'zahnbürste', 'zahnpasta', 'shampoo', 'kleidung', 'hose', 't-shirt', 'schuhe', 'flip-flops', 'sandalen', 'handy', 'ladekabel', 'ladegerät', 'reisepass', 'ausweis', 'geld', 'kreditkarte', 'kamera', 'buch'],
    mediumWords: ['powerbank', 'adapter', 'reiseadapter', 'kopfhörer', 'nackenkissen', 'schlafmaske', 'ohropax', 'ohrstöpsel', 'mückenspray', 'insektenspray', 'pflaster', 'reiseapotheke', 'sonnenhut', 'kappe', 'cap', 'taucherbrille', 'schnorchel', 'schwimmflossen', 'luftmatratze', 'strandmatte', 'schirm', 'regenschirm', 'regenjacke', 'wanderschuhe', 'trinkflasche', 'reiseführer', 'kartenspiel', 'uno'],
    rareWords: ['kulturbeutel', 'waschtasche', 'brustbeutel', 'bauchtasche', 'impfpass', 'führerschein', 'flugticket', 'bordkarte', 'kofferwaage', 'kofferschloss', 'schlafsack', 'isomatte', 'taschenmesser', 'taschenlampe', 'stirnlampe', 'fernglas', 'reisebügeleisen', 'trockentuch'],
    compoundHeads: ['pass', 'karte', 'brille', 'creme', 'tuch', 'tasche', 'koffer', 'kabel', 'spray', 'schuhe', 'jacke', 'hut', 'buch'],
  },
  {
    id: 'alltag-rot',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Etwas, das typischerweise rot ist',
    constraintHint: 'Frucht, Gegenstand, Tier oder Symbol in Rot',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Erdbeere', 'Tomate', 'Feuerwehr', 'Herz', 'Rose'],
    rareExamples: ['Rubin', 'Marienkäfer', 'Paprika'],
    commonWords: ['erdbeere', 'tomate', 'kirsche', 'himbeere', 'apfel', 'paprika', 'chili', 'rose', 'mohn', 'blut', 'herz', 'feuerwehr', 'feuerwehrauto', 'ampel', 'stoppschild', 'marienkäfer', 'weihnachtsmann', 'lippenstift', 'rotwein', 'ketchup'],
    mediumWords: ['granatapfel', 'wassermelone', 'johannisbeere', 'preiselbeere', 'cranberry', 'radieschen', 'rote bete', 'tulpe', 'nelke', 'klatschmohn', 'fuchs', 'rotkehlchen', 'lachs', 'hummer', 'krebs', 'ziegelstein', 'backstein', 'telefonzelle', 'briefkasten', 'feuerlöscher', 'alarmknopf', 'notausgang', 'rubin', 'lava', 'glut', 'rote karte'],
    rareWords: ['fliegenpilz', 'kardinal', 'scharlach', 'zinnober', 'koralle', 'kermes', 'papayafrucht', 'hagebutte', 'sanddorn', 'blutorange', 'hibiskus', 'amaryllis', 'roter riese', 'mars', 'garnet', 'granat', 'karneol'],
    compoundHeads: ['beere', 'apfel', 'wein', 'pilz', 'schild', 'auto', 'karte', 'rose', 'stein'],
  },
  {
    id: 'alltag-heiss',
    category: 'alltag',
    difficulty: 'mittel',
    promptText: 'Etwas, das sehr heiß ist',
    constraintHint: 'Naturphänomen, Gerät, Getränk oder Essen',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Feuer', 'Sonne', 'Lava', 'Ofen', 'Tee'],
    rareExamples: ['Geysir', 'Schweißbrenner', 'Magma'],
    commonWords: ['feuer', 'flamme', 'sonne', 'lava', 'magma', 'vulkan', 'ofen', 'backofen', 'herd', 'herdplatte', 'bügeleisen', 'toaster', 'heizung', 'kamin', 'lagerfeuer', 'kerze', 'kaffee', 'tee', 'suppe', 'glut', 'dampf', 'sauna'],
    mediumWords: ['blitz', 'sternschnuppe', 'stern', 'geysir', 'heiße quelle', 'schmiede', 'hochofen', 'bunsenbrenner', 'lötkolben', 'schweißbrenner', 'glätteisen', 'lockenstab', 'auspuff', 'motor', 'grill', 'holzkohle', 'fritteuse', 'bratpfanne', 'wasserkocher', 'kochtopf', 'chili', 'peperoni', 'pfeffer', 'wüste', 'sahara'],
    rareWords: ['plasma', 'kernfusion', 'supernova', 'schmelztiegel', 'brennofen', 'krematorium', 'thermometer', 'fumarole', 'solarkocher', 'heißluftballon', 'glühbirne', 'glühdraht', 'halogenlampe', 'reaktor', 'katalysator'],
    compoundHeads: ['feuer', 'ofen', 'brenner', 'platte', 'quelle', 'lampe', 'glut', 'flamme', 'eisen'],
  },

  // ======================== SCHULE, BERUFE, KULTUR, SPORT ========================
  {
    id: 'alltag-schulfach',
    category: 'wissenschaft',
    difficulty: 'leicht',
    promptText: 'Ein Schulfach',
    constraintHint: 'Unterrichtsfach aus der Schule',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Mathe', 'Deutsch', 'Englisch', 'Sport', 'Musik'],
    rareExamples: ['Astronomie', 'Pädagogik', 'Altgriechisch'],
    commonWords: ['mathe', 'mathematik', 'deutsch', 'englisch', 'französisch', 'spanisch', 'latein', 'sport', 'musik', 'kunst', 'biologie', 'bio', 'physik', 'chemie', 'geschichte', 'erdkunde', 'geografie', 'geographie', 'religion', 'ethik', 'informatik', 'politik'],
    mediumWords: ['sozialkunde', 'gemeinschaftskunde', 'wirtschaft', 'recht', 'philosophie', 'psychologie', 'pädagogik', 'technik', 'werken', 'textiles werken', 'hauswirtschaft', 'ernährungslehre', 'italienisch', 'russisch', 'altgriechisch', 'darstellendes spiel', 'theater', 'astronomie', 'sachkunde', 'sachunterricht', 'heimatkunde'],
    rareWords: ['ökologie', 'archäologie', 'rhetorik', 'medienkunde', 'jazz', 'chor', 'orchester', 'stenografie', 'maschinenschreiben', 'kochen', 'schwimmen', 'lebenskunde', 'werte und normen', 'naturwissenschaften'],
  },
  {
    id: 'berufe-allgemein',
    category: 'berufe',
    difficulty: 'leicht',
    promptText: 'Ein Beruf',
    constraintHint: 'Berufsbezeichnung (m/w/d)',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Arzt', 'Lehrer', 'Koch', 'Polizist', 'Bäcker'],
    rareExamples: ['Steinmetz', 'Goldschmied', 'Sommelier'],
    commonWords: ['arzt', 'ärztin', 'lehrer', 'lehrerin', 'koch', 'köchin', 'polizist', 'polizistin', 'feuerwehrmann', 'bäcker', 'metzger', 'fleischer', 'maler', 'tischler', 'schreiner', 'elektriker', 'mechaniker', 'friseur', 'friseurin', 'pilot', 'soldat', 'krankenpfleger', 'krankenschwester', 'anwalt', 'richter', 'programmierer', 'entwickler', 'architekt', 'bauarbeiter', 'verkäufer'],
    mediumWords: ['zahnarzt', 'tierarzt', 'chirurg', 'apotheker', 'ingenieur', 'designer', 'grafiker', 'fotograf', 'journalist', 'autor', 'schriftsteller', 'musiker', 'schauspieler', 'regisseur', 'sänger', 'tänzer', 'gärtner', 'florist', 'landwirt', 'bauer', 'förster', 'jäger', 'fischer', 'kapitän', 'matrose', 'schaffner', 'lokführer', 'busfahrer', 'taxifahrer', 'postbote', 'briefträger', 'klempner', 'dachdecker', 'maurer', 'schlosser', 'schweißer', 'zimmermann', 'steuerberater', 'buchhalter', 'bankkaufmann', 'makler', 'erzieher', 'erzieherin'],
    rareWords: ['steinmetz', 'goldschmied', 'uhrmacher', 'optiker', 'hörakustiker', 'orthopäde', 'physiotherapeut', 'ergotherapeut', 'logopäde', 'psychologe', 'therapeut', 'notar', 'gerichtsvollzieher', 'zöllner', 'lotse', 'fluglotse', 'dolmetscher', 'übersetzer', 'bibliothekar', 'archivar', 'kurator', 'restaurator', 'buchbinder', 'glasbläser', 'töpfer', 'schmied', 'kürschner', 'schneider', 'modedesigner', 'sommelier', 'barista', 'konditor', 'chocolatier'],
    krillionWords: ['geigenbauer', 'orgelbauer', 'schornsteinfeger', 'brunnenbauer', 'gerüstbauer', 'glaser', 'stuckateur', 'kältetechniker', 'mechatroniker', 'biochemiker', 'astrophysiker', 'kriminologe', 'paläontologe', 'kartograf'],
    compoundHeads: ['arzt', 'ärztin', 'lehrer', 'lehrerin', 'bauer', 'macher', 'meister', 'techniker', 'pfleger', 'fahrer', 'berater', 'manager', 'designer', 'ingenieur', 'arbeiter', 'kaufmann', 'frau', 'mann'],
  },
  {
    id: 'berufe-werkzeug',
    category: 'berufe',
    difficulty: 'leicht',
    promptText: 'Ein Werkzeug',
    constraintHint: 'Handwerkszeug oder Elektrowerkzeug',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Hammer', 'Zange', 'Säge', 'Bohrer'],
    rareExamples: ['Stechbeitel', 'Ratsche', 'Fuchsschwanz'],
    commonWords: ['hammer', 'zange', 'säge', 'schraubendreher', 'schraubenzieher', 'bohrer', 'bohrmaschine', 'schere', 'axt', 'beil', 'schaufel', 'spaten', 'pinsel'],
    mediumWords: ['schraubenschlüssel', 'maulschlüssel', 'ringschlüssel', 'inbusschlüssel', 'rohrzange', 'kombizange', 'seitenschneider', 'kneifzange', 'wasserwaage', 'zollstock', 'maßband', 'hobel', 'meißel', 'feile', 'raspel', 'schleifpapier', 'stichsäge', 'kreissäge', 'kettensäge', 'akkuschrauber', 'flex', 'lötkolben', 'spachtel', 'kelle', 'schraubstock', 'schraubzwinge'],
    rareWords: ['stechbeitel', 'stemmeisen', 'fuchsschwanz', 'laubsäge', 'bügelsäge', 'ratsche', 'knarre', 'drehmomentschlüssel', 'bohrhammer', 'exzenterschleifer', 'oberfräse', 'tacker', 'nietenzange', 'abisolierzange', 'brecheisen', 'kuhfuß'],
    compoundHeads: ['hammer', 'zange', 'säge', 'schlüssel', 'schrauber', 'schneider', 'hobel', 'feile', 'bohrer', 'maschine', 'schleifer', 'meißel'],
  },
  {
    id: 'kultur-instrument',
    category: 'kultur',
    difficulty: 'leicht',
    promptText: 'Ein Musikinstrument',
    constraintHint: 'Beliebiges Instrument (Tasten, Saiten, Bläser, Schlagwerk)',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Gitarre', 'Klavier', 'Geige', 'Schlagzeug'],
    rareExamples: ['Theremin', 'Didgeridoo', 'Bandoneon'],
    commonWords: ['klavier', 'piano', 'flügel', 'keyboard', 'orgel', 'gitarre', 'e-gitarre', 'bass', 'geige', 'violine', 'flöte', 'blockflöte', 'trommel', 'schlagzeug', 'trompete', 'saxofon', 'saxophon', 'harfe', 'ukulele', 'akkordeon'],
    mediumWords: ['cello', 'violoncello', 'kontrabass', 'bratsche', 'banjo', 'mandoline', 'laute', 'zither', 'querflöte', 'panflöte', 'klarinette', 'oboe', 'fagott', 'posaune', 'tuba', 'waldhorn', 'horn', 'pauke', 'xylofon', 'xylophon', 'triangel', 'tamburin', 'bongos', 'kongas', 'cajon', 'mundharmonika', 'dudelsack', 'alphorn', 'cembalo'],
    rareWords: ['balalaika', 'sitar', 'marimba', 'vibraphon', 'glockenspiel', 'okarina', 'piccoloflöte', 'kontrafagott', 'flügelhorn', 'kastagnetten', 'gong', 'klangschale', 'didgeridoo', 'maultrommel', 'hackbrett', 'bandoneon'],
    krillionWords: ['theremin', 'nyckelharpa', 'drehleier', 'erhu', 'koto', 'shamisen', 'oud', 'bouzouki', 'charango', 'berimbau', 'kalimba', 'handpan', 'vuvuzela', 'krummhorn', 'schalmei'],
    compoundHeads: ['gitarre', 'flöte', 'trommel', 'horn', 'geige', 'bass', 'harfe', 'pauke', 'phon', 'fon', 'klavier', 'orgel'],
  },
  {
    id: 'kultur-farbe',
    category: 'kultur',
    difficulty: 'leicht',
    promptText: 'Eine Farbe',
    constraintHint: 'Farbbezeichnung oder Farbton',
    mode: 'semantic',
    commonExamples: ['Rot', 'Blau', 'Grün', 'Gelb', 'Lila'],
    rareExamples: ['Ocker', 'Zinnober', 'Coelinblau'],
    commonWords: ['rot', 'blau', 'grün', 'gelb', 'schwarz', 'weiß', 'grau', 'braun', 'orange', 'lila', 'violett', 'rosa', 'pink', 'beige', 'gold', 'silber', 'türkis'],
    mediumWords: ['purpur', 'magenta', 'cyan', 'indigo', 'bordeaux', 'weinrot', 'karmin', 'ocker', 'terrakotta', 'oliv', 'khaki', 'petrol', 'mint', 'lavendel', 'flieder', 'aubergine', 'koralle', 'lachs', 'apricot', 'creme', 'elfenbein', 'anthrazit', 'bronze', 'kupfer', 'marineblau', 'himmelblau', 'dunkelblau', 'hellblau', 'dunkelgrün', 'hellgrün'],
    rareWords: ['zinnober', 'kobalt', 'ultramarin', 'sepia', 'umbra', 'siena', 'smaragd', 'jade', 'aquamarin', 'bernstein', 'safran', 'mahagoni', 'taupe', 'champagner', 'malve', 'fuchsia', 'amaranth', 'karmesin'],
    compoundHeads: ['rot', 'blau', 'grün', 'gelb', 'braun', 'grau', 'weiß', 'violett', 'orange'],
  },
  {
    id: 'kultur-filmgenre',
    category: 'kultur',
    difficulty: 'mittel',
    promptText: 'Ein Film- oder Seriengenre',
    constraintHint: 'Genre wie Komödie, Thriller, Horror etc.',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Komödie', 'Action', 'Horror', 'Thriller', 'Drama'],
    rareExamples: ['Film noir', 'Mockumentary', 'Dystopie'],
    commonWords: ['komödie', 'action', 'actionfilm', 'horror', 'horrorfilm', 'thriller', 'drama', 'krimi', 'kriminalfilm', 'liebesfilm', 'romanze', 'fantasy', 'science-fiction', 'sci-fi', 'abenteuer', 'abenteuerfilm', 'western', 'animation', 'animationsfilm', 'zeichentrick', 'dokumentation', 'doku', 'dokumentarfilm', 'musical', 'anime'],
    mediumWords: ['psychothriller', 'tragikomödie', 'romcom', 'liebeskomödie', 'historienfilm', 'kriegsfilm', 'katastrophenfilm', 'superheldenfilm', 'mystery', 'grusel', 'slasher', 'splatter', 'gangsterfilm', 'mafiafilm', 'agentenfilm', 'spionagefilm', 'familienfilm', 'kinderfilm', 'sportfilm', 'biopic', 'biografie', 'sitcom', 'soap', 'telenovela'],
    rareWords: ['film noir', 'neo-noir', 'mockumentary', 'dystopie', 'utopie', 'cyberpunk', 'steampunk', 'satire', 'parodie', 'groteske', 'melodram', 'arthouse', 'independent', 'roadmovie', 'heimatfilm', 'kostümfilm', 'mantel-und-degen', 'found footage', 'martial-arts', 'stop-motion'],
    compoundHeads: ['film', 'komödie', 'thriller', 'drama', 'doku'],
  },
  {
    id: 'sport-art',
    category: 'sport',
    difficulty: 'leicht',
    promptText: 'Eine Sportart',
    constraintHint: 'Jede bekannte Sportart',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Fußball', 'Tennis', 'Schwimmen', 'Basketball'],
    rareExamples: ['Curling', 'Biathlon', 'Squash'],
    commonWords: ['fußball', 'tennis', 'basketball', 'handball', 'volleyball', 'schwimmen', 'laufen', 'joggen', 'leichtathletik', 'turnen', 'boxen', 'judo', 'karate', 'radfahren', 'reiten', 'ski', 'skifahren', 'snowboard', 'eishockey', 'golf', 'tischtennis', 'badminton', 'tanzen', 'klettern'],
    mediumWords: ['baseball', 'football', 'rugby', 'cricket', 'hockey', 'wasserball', 'beachvolleyball', 'fechten', 'ringen', 'taekwondo', 'kickboxen', 'mma', 'rudern', 'kanu', 'kajak', 'segeln', 'surfen', 'windsurfen', 'kitesurfen', 'tauchen', 'skaten', 'skateboarding', 'biathlon', 'langlauf', 'skispringen', 'eiskunstlauf', 'eisschnelllauf', 'rodeln', 'bob', 'bouldern', 'triathlon', 'marathon', 'bogenschießen', 'schießen', 'gewichtheben', 'darts', 'billard', 'snooker', 'bowling', 'kegeln', 'schach'],
    rareWords: ['squash', 'padel', 'curling', 'lacrosse', 'polo', 'wasserpolo', 'synchronschwimmen', 'turmspringen', 'trampolin', 'dressurreiten', 'springreiten', 'speerwurf', 'diskuswurf', 'hammerwurf', 'kugelstoßen', 'hochsprung', 'weitsprung', 'stabhochsprung', 'zehnkampf', 'siebenkampf', 'skeleton', 'parkour', 'crossfit', 'calisthenics'],
    compoundHeads: ['ball', 'sport', 'laufen', 'lauf', 'sprung', 'wurf', 'schwimmen', 'reiten', 'fahren', 'boxen', 'hockey', 'ski', 'turnen'],
  },
  {
    id: 'sport-brettspiel',
    category: 'sport',
    difficulty: 'leicht',
    promptText: 'Ein Brett- oder Kartenspiel',
    constraintHint: 'Klassiker oder Gesellschaftsspiel',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Schach', 'Monopoly', 'Uno', 'Poker'],
    rareExamples: ['Carcassonne', 'Codenames', 'Backgammon'],
    commonWords: ['schach', 'dame', 'mühle', 'monopoly', 'uno', 'skat', 'mau-mau', 'poker', 'kniffel', 'yahtzee', 'memory', 'domino', 'mikado', 'halma', 'risiko', 'mensch ärgere dich nicht'],
    mediumWords: ['catan', 'carcassonne', 'scrabble', 'tabu', 'activity', 'cluedo', 'scotland yard', 'backgammon', 'knack', 'rommé', 'canasta', 'doppelkopf', 'schafkopf', 'bridge', 'blackjack', 'bingo', 'jenga', 'vier gewinnt', 'schiffe versenken', 'twister', 'labyrinth'],
    rareWords: ['go', 'shogi', 'mahjong', 'azul', 'flügelschlag', 'zug um zug', 'pandemie', 'codenames', 'dixit', 'splendor', 'dominion', 'agricola', 'malefiz', 'wizard', 'ligretto', 'phase 10', 'werwölfe'],
  },

  // ======================== KÖRPER, NATUR, BUCHSTABEN ========================
  {
    id: 'wissen-koerperteil',
    category: 'wissenschaft',
    difficulty: 'leicht',
    promptText: 'Ein Körperteil oder Organ',
    constraintHint: 'Menschliches Körperteil oder Organ',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Kopf', 'Hand', 'Fuß', 'Herz', 'Auge'],
    rareExamples: ['Schlüsselbein', 'Milz', 'Trommelfell'],
    commonWords: ['kopf', 'arm', 'bein', 'hand', 'fuß', 'finger', 'zeh', 'zehe', 'auge', 'ohr', 'nase', 'mund', 'zahn', 'zähne', 'zunge', 'hals', 'nacken', 'schulter', 'rücken', 'brust', 'bauch', 'knie', 'ellbogen', 'ellenbogen', 'herz', 'lunge', 'magen', 'leber', 'niere', 'gehirn', 'hirn', 'haut', 'haar', 'knochen'],
    mediumWords: ['stirn', 'wange', 'kinn', 'lippe', 'augenbraue', 'wimper', 'daumen', 'zeigefinger', 'mittelfinger', 'ringfinger', 'kleiner finger', 'handgelenk', 'fußgelenk', 'knöchel', 'ferse', 'wade', 'schienbein', 'oberschenkel', 'hüfte', 'becken', 'rippe', 'wirbelsäule', 'schädel', 'kiefer', 'kehlkopf', 'speiseröhre', 'luftröhre', 'darm', 'dünndarm', 'dickdarm', 'blinddarm', 'blase', 'milz', 'gallenblase', 'muskel', 'sehne'],
    rareWords: ['schlüsselbein', 'schulterblatt', 'brustbein', 'kniescheibe', 'achillessehne', 'trommelfell', 'netzhaut', 'hornhaut', 'iris', 'pupille', 'zwerchfell', 'bauchspeicheldrüse', 'schilddrüse', 'mandeln', 'lymphknoten', 'steißbein', 'jochbein', 'ohrloch', 'ohrläppchen', 'nasenbein', 'rachen', 'gaumen', 'zäpfchen'],
    compoundHeads: ['finger', 'bein', 'arm', 'knochen', 'gelenk', 'haut', 'zahn', 'muskel', 'drüse', 'darm', 'röhre', 'fell', 'blatt'],
  },
  {
    id: 'alltag-natur',
    category: 'tiere',
    difficulty: 'leicht',
    promptText: 'Etwas in der Natur oder im Wald',
    constraintHint: 'Pflanze, Baum, Landschaft oder Naturteil',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Baum', 'Blume', 'Pilz', 'Moos', 'Stein'],
    rareExamples: ['Farn', 'Lichtung', 'Brennnessel'],
    commonWords: ['baum', 'wald', 'strauch', 'busch', 'blume', 'gras', 'wiese', 'blatt', 'blätter', 'ast', 'zweig', 'stamm', 'wurzel', 'rinde', 'moos', 'pilz', 'stein', 'fels', 'felsen', 'berg', 'hügel', 'tal', 'fluss', 'bach', 'see', 'teich', 'wasserfall', 'erde', 'sand'],
    mediumWords: ['eiche', 'buche', 'birke', 'tanne', 'fichte', 'kiefer', 'ahorn', 'linde', 'weide', 'kastanie', 'palme', 'farn', 'efeu', 'brennnessel', 'löwenzahn', 'gänseblümchen', 'klee', 'distel', 'schilf', 'brombeere', 'himbeere', 'heidelbeere', 'waldbeere', 'tannenzapfen', 'eichel', 'lichtung', 'pfad', 'wanderweg', 'quelle', 'höhle', 'schlucht', 'moor', 'sumpf'],
    rareWords: ['flechte', 'harz', 'bernstein', 'buchenwald', 'mischwald', 'nadelwald', 'laubbaum', 'nadelbaum', 'unterholz', 'dickicht', 'wurzelwerk', 'schachtelhalm', 'bambus', 'steppe', 'tundra', 'gletscher', 'moräne', 'kies', 'granit', 'basalt'],
    compoundHeads: ['baum', 'wald', 'blume', 'pilz', 'blatt', 'stein', 'beere', 'gras', 'moos', 'bach', 'fluss', 'berg', 'weg'],
  },
  {
    id: 'alltag-tasche',
    category: 'alltag',
    difficulty: 'leicht',
    promptText: 'Etwas, das man in der Tasche hat',
    constraintHint: 'Kleiner Gegenstand für unterwegs',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Handy', 'Schlüssel', 'Geldbeutel', 'Taschentuch'],
    rareExamples: ['Einkaufschip', 'Labello', 'Zahnstocher'],
    commonWords: ['handy', 'smartphone', 'schlüssel', 'portemonnaie', 'geldbeutel', 'geldbörse', 'taschentuch', 'kugelschreiber', 'feuerzeug', 'münze', 'geld'],
    mediumWords: ['schlüsselbund', 'kopfhörer', 'ohrhörer', 'lippenbalsam', 'lippenstift', 'kaugummi', 'bonbon', 'ausweis', 'personalausweis', 'führerschein', 'kreditkarte', 'ec-karte', 'fahrkarte', 'ticket', 'quittung', 'kassenbon', 'notizzettel', 'bleistift', 'taschenmesser', 'taschenuhr', 'brille', 'sonnenbrille', 'powerbank'],
    rareWords: ['einkaufschip', 'zahnstocher', 'nagelknipser', 'pinzette', 'desinfektionsgel', 'handcreme', 'streichhölzer', 'kompass', 'flaschenöffner', 'usb-stick', 'speicherkarte', 'plektrum', 'würfel', 'glücksbringer', 'murmel', 'haargummi', 'haarklammer', 'sicherheitsnadel'],
    compoundHeads: ['schlüssel', 'karte', 'tuch', 'messer', 'stift', 'zettel', 'lampe', 'chip', 'hörer', 'stick'],
  },

  // ======================== BUCHSTABEN & WORT-KOMBIS ========================
  {
    id: 'buchstaben-doppel',
    category: 'buchstaben',
    difficulty: 'leicht',
    promptText: 'Ein Wort mit Doppelbuchstaben (z. B. Affe, Kaffee)',
    constraintHint: 'Zwei gleiche Buchstaben direkt nebeneinander',
    mode: 'structural',
    commonExamples: ['Affe', 'Kaffee', 'Tasse', 'Sommer'],
    rareExamples: ['Schifffahrt', 'Brennnessel', 'Sauerstoffflasche'],
    structuralCheck: (word) => {
      if (!/(.)\1/i.test(word)) {
        return { ok: false, reason: `„${word}“ hat keinen Doppelbuchstaben.` };
      }
      const pairs = word.toLowerCase().match(/([a-zäöüß])\1/g) ?? [];
      const rarity = pairs.length >= 2 ? 78 : Math.min(85, 22 + Math.max(0, word.length - 5) * 6);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-qxy',
    category: 'buchstaben',
    difficulty: 'mittel',
    promptText: 'Ein Wort mit Q, X oder Y',
    constraintHint: 'Deutsches Wort mit mindestens einem Q, X oder Y',
    mode: 'structural',
    commonExamples: ['Qualle', 'Taxi', 'Boxen', 'Yoga'],
    rareExamples: ['Quastenflosser', 'Xylophon', 'Zylinder'],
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
    promptText: 'Ein Wort mit „ß“',
    constraintHint: 'Gültiges Wort mit echtem ß (z. B. Straße, groß, Fußball)',
    mode: 'structural',
    commonExamples: ['Straße', 'groß', 'Fußball', 'weiß'],
    rareExamples: ['außerordentlich', 'verdrießlich', 'Süßigkeit'],
    structuralCheck: (word) => {
      if (!word.includes('ß')) {
        return { ok: false, reason: `„${word}“ hat kein „ß“.` };
      }
      const rarity = word.length >= 10 ? 84 : word.length >= 7 ? 56 : 24;
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-ohne-e',
    category: 'buchstaben',
    difficulty: 'schwer',
    promptText: 'Ein Wort mit mind. 6 Buchstaben OHNE „E“',
    constraintHint: 'Kein einziger Buchstabe E erlaubt, mind. 6 Zeichen',
    mode: 'structural',
    commonExamples: ['Krokodil', 'Bahnhof', 'Ausflug'],
    rareExamples: ['Rhythmus', 'Wachstum', 'Rundfunk'],
    structuralCheck: (word) => {
      if (word.toLowerCase().includes('e')) {
        return { ok: false, reason: `„${word}“ enthält ein „E“.` };
      }
      if (word.length < 6) {
        return { ok: false, reason: `Mindestens 6 Buchstaben nötig (${word.length}).` };
      }
      const rarity = Math.min(98, 42 + (word.length - 6) * 8);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-anfang-ende',
    category: 'buchstaben',
    difficulty: 'mittel',
    promptText: 'Ein Wort, das gleich anfängt und endet (mind. 5 Buchstaben)',
    constraintHint: 'Erster und letzter Buchstabe identisch',
    mode: 'structural',
    commonExamples: ['Ananas', 'Reiter', 'Norden'],
    rareExamples: ['Eidechse', 'Reliefpfeiler', 'Radar'],
    structuralCheck: (word) => {
      if (word.length < 5) {
        return { ok: false, reason: 'Mindestens 5 Buchstaben nötig.' };
      }
      const lower = word.toLowerCase();
      if (lower[0] !== lower[lower.length - 1]) {
        return { ok: false, reason: `Start „${lower[0]}“ passt nicht zu Ende „${lower[lower.length - 1]}“.` };
      }
      const isPal = lower === lower.split('').reverse().join('');
      const rarity = isPal ? 96 : Math.min(90, 32 + (word.length - 5) * 7);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'buchstaben-umlaut',
    category: 'buchstaben',
    difficulty: 'leicht',
    promptText: 'Ein Wort mit ä, ö oder ü',
    constraintHint: 'Mindestens ein Umlaut im Wort',
    mode: 'structural',
    commonExamples: ['Käse', 'Bär', 'Löwe', 'Bücher'],
    rareExamples: ['Frühlingsgefühle', 'Bücherwürmer', 'Überschüssig'],
    structuralCheck: (word) => {
      const umlauts = word.toLowerCase().match(/[äöü]/g);
      if (!umlauts || umlauts.length === 0) {
        return { ok: false, reason: `„${word}“ hat keinen Umlaut (ä, ö, ü).` };
      }
      const rarity = Math.min(96, 22 + umlauts.length * 16 + Math.max(0, word.length - 6) * 4);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'komposita-wasser',
    category: 'komposita',
    difficulty: 'leicht',
    promptText: 'Ein Wort, das mit „Wasser-“ beginnt',
    constraintHint: 'Zusammengesetztes Wort mit Wasser am Anfang',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Wasserfall', 'Wasserflasche', 'Wassermelone'],
    rareExamples: ['Wasserstoffperoxid', 'Wasserwaage'],
    structuralCheck: (word, analysis) => {
      const lower = word.toLowerCase();
      if (!lower.startsWith('wasser') || word.length < 8) {
        return { ok: false, reason: 'Muss mit „Wasser“ beginnen (mind. 8 Buchstaben).' };
      }
      const rarity = analysis.isCompound ? Math.min(95, 36 + word.length * 2.2) : Math.min(85, 25 + word.length * 2);
      return { ok: true, rarityOverride: Math.round(rarity) };
    },
  },
  {
    id: 'komposita-sonne-mond',
    category: 'komposita',
    difficulty: 'leicht',
    promptText: 'Ein Wort mit „Sonnen-“ oder „Mond-“ am Anfang',
    constraintHint: 'Zusammengesetztes Wort (z. B. Sonnenblume, Mondschein)',
    mode: 'structural',
    requireNoun: true,
    commonExamples: ['Sonnenschein', 'Sonnenbrille', 'Mondschein'],
    rareExamples: ['Sonneneruption', 'Mondgestein'],
    structuralCheck: (word) => {
      const lower = word.toLowerCase();
      if ((!lower.startsWith('sonnen') && !lower.startsWith('mond')) || word.length < 8) {
        return { ok: false, reason: 'Muss mit „Sonnen“ oder „Mond“ beginnen (mind. 8 Buchstaben).' };
      }
      const rarity = Math.min(95, 26 + Math.max(0, word.length - 8) * 5);
      return { ok: true, rarityOverride: rarity };
    },
  },
  {
    id: 'komposita-lang',
    category: 'komposita',
    difficulty: 'schwer',
    promptText: 'Ein langes Wort ab 12 Buchstaben',
    constraintHint: 'Korrekt geschriebenes deutsches Wort (Länge >= 12)',
    mode: 'structural',
    commonExamples: ['Kühlschranktür', 'Geburtstagskuchen', 'Schraubendreher'],
    rareExamples: ['Bundesverfassungsgericht', 'Schifffahrtsgesellschaft'],
    structuralCheck: (word, analysis) => {
      if (word.length < 12) {
        return { ok: false, reason: `Nur ${word.length} Buchstaben (mind. 12 nötig).` };
      }
      const partsBoost = analysis.compoundParts ? analysis.compoundParts.length * 8 : 8;
      const rarity = Math.min(99, 40 + (word.length - 12) * 3 + partsBoost);
      return { ok: true, rarityOverride: Math.round(rarity) };
    },
  },
];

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
    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Du bist Schiedsrichter im deutschen Partyspiel „KrillTiefe“.
Aufgabe: "${promptText}"
Wort: "${word}"
Schwierigkeit: ${difficulty}
Prüfe kurz und alltagsnah: Passt dieses deutsche Wort zur Aufgabe? Bewerte die Seltenheit (10 = sehr häufig, 45 = mittel, 75 = selten, 95 = extrem originell). Antworte als JSON.`,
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
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1600)),
    ]);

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
    // True random Fisher-Yates shuffle + anti-same-category-streak pass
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
  analysis: DictionaryAnalysis
): number {
  const idx = Math.max(0, list.indexOf(word.toLowerCase()));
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

export async function validateWordForPrompt(
  rawWord: string,
  prompt: PromptDefinition,
  settings: RoomSettings
): Promise<WordValidationResult> {
  const trimmed = rawWord.trim();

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

  const preferWords = [
    ...(prompt.commonWords ?? []),
    ...(prompt.mediumWords ?? []),
    ...(prompt.rareWords ?? []),
    ...(prompt.krillionWords ?? []),
  ];

  // Analyze word with obvious-typo auto-correction!
  const analysis = germanDict.analyzeWord(trimmed, settings.customWords, preferWords);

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
    };
  }

  let normalized = analysis.normalizedWord;
  const lower = normalized.toLowerCase();

  // Check Umlaut & ß rule AFTER obvious correction (so e.g. Strasse -> Straße is checked accurately)
  const hasUmlautOrEszett = /[äöüßÄÖÜ]/.test(normalized);
  if (settings.umlautPolicy === 'verboten' && hasUmlautOrEszett) {
    return {
      accepted: false,
      word: trimmed,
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
      word: trimmed,
      normalizedWord: normalized,
      rarityTier: 'ungueltig',
      points: 0,
      depthMeters: 0,
      reason: 'Ein Umlaut (ä, ö, ü) oder „ß“ ist Pflicht.',
    };
  }

  if (prompt.requireNoun && !analysis.isCustomWord && !/^[A-ZÄÖÜ]/.test(normalized)) {
    const capitalized = normalized.charAt(0).toUpperCase() + normalized.slice(1);
    const inPrefer = preferWords.some((pw) => pw.toLowerCase() === lower);
    if (inPrefer || germanDict.isExactWord(capitalized)) {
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

    let basePts = check.rarityOverride ?? analysis.estimatedBaseRarity;
    if (prompt.krillionWords?.includes(lower)) {
      basePts = computeTierWordPoints(normalized, prompt.krillionWords, 90, 100, analysis);
    } else if (prompt.rareWords?.includes(lower)) {
      basePts = computeTierWordPoints(normalized, prompt.rareWords, 58, 86, analysis);
    } else if (prompt.mediumWords?.includes(lower)) {
      basePts = computeTierWordPoints(normalized, prompt.mediumWords, 26, 54, analysis);
    } else if (prompt.commonWords?.includes(lower)) {
      basePts = computeTierWordPoints(normalized, prompt.commonWords, 8, 23, analysis);
    } else if (check.rarityOverride !== undefined) {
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

  if (prompt.commonWords?.includes(lower)) {
    const basePts = computeTierWordPoints(normalized, prompt.commonWords, 7, 23, analysis);
    const pts = adjustPointsForComplexity(basePts, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Klassiker!');
  }
  if (prompt.mediumWords?.includes(lower)) {
    const basePts = computeTierWordPoints(normalized, prompt.mediumWords, 26, 54, analysis);
    const pts = adjustPointsForComplexity(basePts, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Starke Antwort!');
  }
  if (prompt.rareWords?.includes(lower)) {
    const basePts = computeTierWordPoints(normalized, prompt.rareWords, 58, 86, analysis);
    const pts = adjustPointsForComplexity(basePts, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Seltener Fund!');
  }
  if (prompt.krillionWords?.includes(lower)) {
    const basePts = computeTierWordPoints(normalized, prompt.krillionWords, 90, 100, analysis);
    const pts = adjustPointsForComplexity(basePts, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Einer von einer Krillion!');
  }

  if (prompt.compoundHeads && prompt.compoundHeads.some((h) => lower.endsWith(h) && lower.length > h.length)) {
    const basePts = Math.min(92, Math.max(44, analysis.estimatedBaseRarity + 10));
    const pts = adjustPointsForComplexity(basePts, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Starkes Kompositum!');
  }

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
          reason: aiResult.reason || `„${normalized}“ passt nicht zur Aufgabe.`,
        };
      }
      const pts = adjustPointsForComplexity(aiResult.rarity, settings);
      return buildAccepted(trimmed, normalized, pts, analysis, aiResult.reason || 'Passt!');
    }
    const pts = adjustPointsForComplexity(analysis.estimatedBaseRarity, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, 'Gültiges Wort!');
  }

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
        reason: aiResult.reason || `„${normalized}“ passt nicht zur Aufgabe.`,
      };
    }
    const pts = adjustPointsForComplexity(aiResult.rarity, settings);
    return buildAccepted(trimmed, normalized, pts, analysis, aiResult.reason || 'Bestätigt!');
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
  return PROMPTS.find((p) => p.id === id);
}

export const ALL_PROMPTS_COUNT = PROMPTS.length;
