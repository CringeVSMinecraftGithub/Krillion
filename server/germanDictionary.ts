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
  isMultiWord?: boolean;
  plausiblePhrase?: boolean;
  compoundParts?: string[];
  isCustomWord: boolean;
  caseMismatchOnly: boolean;
  correctedCaseForm?: string;
  eszettHint?: string;
  suggestions: string[];
  estimatedBaseRarity: number;
  explanation: string;
}

export interface AnalyzeWordOptions {
  allowMultiWord?: boolean;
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
  'Monaco', 'Taranto', 'Aleppo', 'Maputo', 'Montevideo', 'Santiago', 'Sacramento', 'Orlando',
  'Toledo', 'Neubrandenburg', 'Acapulco', 'Reno', 'Marrakesch', 'Reykjavik', 'Helsinki', 'Prag',
  'Warschau', 'Budapest', 'Athen', 'Rom', 'Mailand', 'Venedig', 'Madrid', 'Barcelona', 'Lissabon',
  'Paris', 'Brüssel', 'Amsterdam', 'London', 'Dublin', 'Kopenhagen', 'Stockholm', 'Sydney',
  'Melbourne', 'Bangkok', 'Singapur', 'Seoul', 'Peking', 'Shanghai', 'Dubai', 'Istanbul',
  'Moskau', 'Kiew', 'Bukarest', 'Sofia', 'Belgrad', 'Zagreb', 'Ljubljana', 'Bratislava',
  'Tallinn', 'Riga', 'Vilnius', 'Nairobi', 'Kapstadt', 'Lima', 'Bogotá', 'Caracas', 'Havanna',
  'Ottawa', 'Canberra', 'Wellington', 'Rabat', 'Tunis', 'Algier', 'Dakar', 'Accra', 'Manila',
  'Jakarta', 'Hanoi', 'Riad', 'Doha', 'Teheran', 'Bagdad', 'Jerusalem', 'Beirut', 'Amman',
  'Deutschland', 'Österreich', 'Schweiz', 'Frankreich', 'Italien', 'Spanien', 'Portugal',
  'Belgien', 'Niederlande', 'Dänemark', 'Norwegen', 'Schweden', 'Finnland', 'Island', 'Irland',
  'Polen', 'Tschechien', 'Ungarn', 'Griechenland', 'Kroatien', 'Japan', 'China', 'Indien',
  'Brasilien', 'Argentinien', 'Chile', 'Peru', 'Mexiko', 'Kanada', 'Australien', 'Neuseeland',
  'Ägypten', 'Marokko', 'Kenia', 'Südafrika', 'Thailand', 'Vietnam', 'Indonesien', 'Südkorea',
  'Mallorca', 'Ibiza', 'Teneriffa', 'Kreta', 'Rhodos', 'Sylt', 'Rügen', 'Usedom', 'Fehmarn',
  'Norderney', 'Borkum', 'Sizilien', 'Sardinien', 'Korsika', 'Zypern', 'Malta', 'Madeira',
  'Lanzarote', 'Fuerteventura', 'Bali', 'Hawaii', 'Kuba', 'Jamaika', 'Madagaskar', 'Grönland',
  'Malediven', 'Seychellen', 'Santorini', 'Mykonos', 'Korfu',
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
  'Capybara', 'Quokka', 'Alpaka', 'Lama', 'Piranha', 'Anaconda', 'Kobra', 'Vogelspinne',
  'Tarantel', 'Skorpion', 'Gottesanbeterin', 'Labrador', 'Dackel', 'Pudel', 'Beagle', 'Mops',
  'Husky', 'Chihuahua', 'Boxer', 'Rottweiler', 'Dobermann', 'Dalmatiner', 'Bulldogge', 'Collie',
  'Corgi', 'Shiba', 'Pomeranian', 'Spitz', 'Terrier', 'Malteser', 'Schäferhund',
  // Alltag, Essen, Technik, Instrumente, Spiele
  'U-Boot', 'Segelboot', 'Ruderboot', 'Kajak', 'Kanu', 'Gondel', 'Katamaran', 'Tretboot',
  'Schlauchboot', 'Floß', 'Fähre', 'Eisbrecher', 'U-Bahn', 'Straßenbahn', 'S-Bahn', 'Seilbahn',
  'Schwebebahn', 'Magnetschwebebahn', 'Heißluftballon', 'Zeppelin', 'Segelflugzeug', 'Hubschrauber',
  'Raumschiff', 'Rakete', 'Einrad', 'Skateboard', 'Longboard', 'Inlineskates', 'Schlitten',
  'Tretroller', 'E-Scooter', 'Rikscha', 'Schubkarre', 'Bollerwagen', 'T-Shirt', 'Flip-Flops',
  'E-Bike', 'E-Reader', 'USB-Stick', 'WLan', 'WLAN', 'Powerbank', 'Ladekabel', 'Smartwatch',
  'AirPods', 'Headset', 'Gamepad', 'Controller', 'Joystick', 'Touchscreen', 'Bluetooth',
  'Xylofon', 'Xylophon', 'Marimba', 'Vibraphon', 'Cembalo', 'Akkordeon', 'Dudelsack', 'Alphorn',
  'Theremin', 'Didgeridoo', 'Balalaika', 'Sitar', 'Ukulele', 'Mandoline', 'Banjo', 'Kontrabass',
  'Cello', 'Bratsche', 'Violine', 'Geige', 'Harfe', 'Pauke', 'Triangel', 'Glockenspiel',
  'Oboe', 'Fagott', 'Klarinette', 'Saxofon', 'Saxophon', 'Querflöte', 'Blockflöte', 'Panflöte',
  'Posaune', 'Tuba', 'Trompete', 'Klavier', 'Flügel', 'Orgel', 'Schlagzeug', 'Cajon', 'Tamburin',
  'Quiche', 'Croissant', 'Gnocchi', 'Tiramisu', 'Paella', 'Couscous', 'Falafel', 'Hummus',
  'Kimchi', 'Sushi', 'Ramen', 'Matcha', 'Avocado', 'Artischocke', 'Aubergine', 'Zucchini',
  'Kohlrabi', 'Pastinake', 'Schwarzwurzel', 'Topinambur', 'Physalis', 'Kumquat', 'Granatapfel',
  'Sternfrucht', 'Drachenfrucht', 'Litschi', 'Maracuja', 'Kurkuma', 'Safran', 'Koriander',
  'Burrito', 'Taco', 'Nachos', 'Lasagne', 'Carbonara', 'Bolognese', 'Risotto', 'Kebab', 'Döner',
  'Lahmacun', 'Gyros', 'Currywurst', 'Bratwurst', 'Schnitzel', 'Gulasch', 'Roulade', 'Spätzle',
  'Maultaschen', 'Schupfnudeln', 'Kaiserschmarrn', 'Stracciatella', 'Pistazie', 'Tiramisu',
  'Kühlschrank', 'Gefrierfach', 'Butterbrot', 'Marmelade', 'Frischkäse', 'Joghurt', 'Müsli',
  'Cornflakes', 'Haferflocken', 'Spiegelei', 'Rührei', 'Pfannkuchen', 'Brötchen', 'Brezel',
  'Schraubendreher', 'Bohrmaschine', 'Wasserwaage', 'Zollstock', 'Staubsauger', 'Kaffeemaschine',
  'Spülmaschine', 'Waschmaschine', 'Toaster', 'Mikrowelle', 'Zahnbürste', 'Zahnpasta',
  'Shampoo', 'Duschgel', 'Handtuch', 'Föhn', 'Rasierer', 'Klobürste', 'Toilettenpapier',
  'Deo', 'Deodorant', 'Parfüm', 'Labello', 'Sonnencreme', 'Aftersun', 'Badeschlappen',
  'Badelatschen', 'Kulturbeutel', 'Reisepass', 'Impfpass', 'Nackenkissen', 'Ohropax',
  'Hoodie', 'Sneaker', 'Leggings', 'Cardigan', 'Sweatshirt', 'Poloshirt', 'Jogginghose',
  'Schifffahrt', 'Sauerstoffflasche', 'Balletttänzer', 'Brennnessel', 'Süßigkeit', 'Gummibärchen',
  'Schokolade', 'Chips', 'Popcorn', 'Lakritz', 'Kaugummi', 'Bonbon', 'Lutscher', 'Eiscreme',
  'Monopoly', 'Scrabble', 'Rummikub', 'Carcassonne', 'Catan', 'Cluedo', 'Codenames', 'Kniffel',
  'Yahtzee', 'Backgammon', 'Rommé', 'Canasta', 'Doppelkopf', 'Schafkopf', 'Blackjack', 'Pokern',
  'Uno', 'Skat', 'Mikado', 'Halma', 'Jenga', 'Twister', 'Bingo', 'Domino', 'Memory', 'Skyjo',
  'Ligretto', 'Dobble', 'Wizard', 'Bohnanza', 'Skip-Bo', 'Mau-Mau', 'Qwixx', 'Ubongo', 'Azul',
  'Hitster', 'Dixit', 'Munchkin', 'Pandemie', 'Risiko', 'Tabu', 'Activity', 'Labyrinth',
  'Minecraft', 'Fortnite', 'Roblox', 'Tetris', 'Pokémon', 'Nintendo', 'PlayStation', 'Xbox',
  'WhatsApp', 'Instagram', 'TikTok', 'YouTube', 'Spotify', 'Netflix', 'Discord', 'Snapchat',
  'Google', 'Amazon', 'Wikipedia', 'PayPal', 'Telegram', 'Reddit', 'Twitch', 'Pinterest',
  'Mercedes-Benz', 'Volkswagen', 'Porsche', 'Ferrari', 'Lamborghini', 'Toyota', 'Hyundai',
  'Edeka', 'Rewe', 'Aldi', 'Lidl', 'Kaufland', 'Netto', 'Rossmann', 'IKEA', 'MediaMarkt',
  // Häufige Alltagskomposita (die dictionary-de über COMPOUNDRULE-Flags abbildet)
  'Hochhaus', 'Wohnhaus', 'Gasthaus', 'Parkhaus', 'Schulhaus', 'Bauernhaus', 'Reihenhaus',
  'Stadthaus', 'Landhaus', 'Ferienhaus', 'Gartenhaus', 'Treppenhaus', 'Krankenhaus', 'Baumhaus',
  'Kaufhaus', 'Vogelhaus', 'Autohaus', 'Rathaus', 'Gewächshaus', 'Hundehütte', 'Hausarzt',
  'Hauswand', 'Hausdach', 'Hausnummer', 'Hausarbeit', 'Hausmeister', 'Haustür', 'Haustier',
  'Hausaufgabe', 'Hausaufgaben', 'Hausschuh', 'Hausschuhe', 'Hausboot', 'Hausapotheke', 'Hausflur',
  'Wasserhahn', 'Wasserglas', 'Wasserkraft', 'Wasserbett', 'Wasserfall', 'Wasserflasche',
  'Trinkwasser', 'Regenwasser', 'Wasserstoff', 'Mundwasser', 'Mineralwasser', 'Leitungswasser',
  'Meerwasser', 'Salzwasser', 'Süßwasser', 'Abwasser', 'Hochwasser', 'Grundwasser', 'Sprudelwasser',
  'Sonnenschein', 'Sonnenuntergang', 'Sonnenaufgang', 'Sonnenblume', 'Sonnenbrand', 'Sonnenhut',
  'Sonnenstrahl', 'Sonnenbrille', 'Sonnenschirm', 'Sonnenfinsternis', 'Mondschein', 'Mondlandung',
  'Mondlicht', 'Mondsichel', 'Vollmond', 'Halbmond', 'Neumond',
  'Handbremse', 'Handgepäck', 'Handfläche', 'Handzeichen', 'Handbuch', 'Handarbeit', 'Handschuh',
  'Handschuhe', 'Handtasche', 'Handball', 'Handgelenk', 'Handynummer', 'Handyladekabel',
  'Flughafen', 'Kindergarten', 'Autobahn', 'Bahnhof', 'Hauptbahnhof', 'Bushaltestelle', 'Flugticket',
  'Krankenwagen', 'Feuerwehrauto', 'Polizeiauto', 'Rettungswagen', 'Rettungsdienst', 'Notaufnahme',
  'Supermarkt', 'Wochenmarkt', 'Flohmarkt', 'Baumarkt', 'Drogeriemarkt', 'Regenjacke', 'Badehose',
  'Wanderschuhe', 'Schlüsselbund', 'Krankenschwester', 'Freundschaftsband', 'Zahnarztstuhl',
  'Frühlingsblüte', 'Geburtstagskuchen', 'Weihnachtsbaum', 'Geschwindigkeitsbegrenzung',
  'Wurstbrot', 'Käsebrot', 'Schinkenbrot', 'Salamibrot', 'Honigbrot', 'Marmeladenbrot', 'Nutellabrot',
  'Brotbelag', 'Brotaufstrich', 'Kaffeetasse', 'Teetasse', 'Saftglas', 'Trinkglas', 'Marmeladenglas',
  'Honigglas', 'Frühstückstisch', 'Frühstücksbrettchen', 'Eierbecher', 'Butterdose', 'Zuckerdose',
  'Brotkorb', 'Kaffeekanne', 'Teekanne', 'Müslischale', 'Fleischwurst', 'Jagdwurst', 'Bierschinken',
  'Kochschinken', 'Rohschinken', 'Lachsschinken', 'Geflügelwurst', 'Streichwurst', 'Kalbsleberwurst',
  'Zwiebelmett', 'Graubrot', 'Bauernbrot', 'Roggenbrot', 'Mehrkornbrot', 'Körnerbrötchen',
  'Sesambrötchen', 'Mohnbrötchen', 'Laugenbrötchen', 'Käsestange', 'Erdbeermarmelade',
  'Himbeermarmelade', 'Aprikosenmarmelade', 'Kirschmarmelade', 'Orangenmarmelade', 'Pflaumenmus',
  'Blütenhonig', 'Waldhonig', 'Hafermilch', 'Sojamilch', 'Mandelmilch', 'Kaffeesahne', 'Kondensmilch',
  'Knackwurst', 'Hackwurst', 'Mettwurst', 'Blutwurst', 'Leberwurst', 'Teewurst', 'Weißwurst',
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
  'koffer', 'rucksack', 'tasche', 't-shirt', 'pullover', 'schuhe', 'socken', 'handtuch', 'seife',
  'schach', 'monopoly', 'uno', 'poker', 'spiel', 'film', 'musik', 'sport', 'sommer', 'winter',
]);

const TITLE_GLUE_WORDS = new Set<string>([
  'der', 'die', 'das', 'des', 'dem', 'den',
  'ein', 'eine', 'einer', 'eines', 'einem', 'einen',
  'und', 'oder', 'von', 'vom', 'zu', 'zum', 'zur',
  'am', 'im', 'in', 'an', 'auf', 'aus', 'bei', 'für', 'mit', 'nach',
  'über', 'unter', 'vor', 'hinter', 'ohne', 'um', 'gegen', 'durch', 'als', 'bis', 'wie',
  'dich', 'sich', 'mich', 'uns', 'euch', 'nicht', 'kein', 'keine', 'ist', 'sind', 'war', 'hat', 'hab', 'noch', 'nie', 'mal',
  'so', 'zu', 'es', 'er', 'sie', 'wir', 'ihr', 'ich', 'du', 'man', 'da', 'ins', 'ans', 'aufs', 'beim',
  'the', 'of', 'and', 'on', 'at', 'to', 'for', 'a', 'with', 'or', 'vs', 'by', 'from', 'as', 'is', 'my', 'your', 'in',
  'de', 'du', 'la', 'le', 'les', 'del', 'el', 'los', 'las', 'san', 'santa', 'sankt', 'st', 'st.', 'bad', 'neu', 'alt',
  'van', 'di', 'con', 'y', 'et', 'e', 'o', 'al', 'n', "'n'",
]);

const LEADING_ARTICLES_RE = /^(der|die|das|ein|eine|the|a|an)\s+/i;

const FUGENLAUTE = ['', 's', 'es', 'n', 'en', 'e', 'er', 'ens'];
const DE_ALPHA = 'abcdefghijklmnopqrstuvwxyzäöüß';
const BLOCKED_TROLL_PREFIXES = [
  'kack', 'scheiß', 'scheiss', 'arsch', 'fick', 'kotz', 'piss', 'fotz', 'furz',
  'popel', 'huren', 'wichs', 'pipi', 'pups', 'dreck', 'rotz', 'schiss',
];

export function normalizeWhitespace(s: string): string {
  return s.trim().replace(/\s+/g, ' ');
}

export function foldDiacritics(s: string): string {
  return s
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function looseMatchKey(s: string): string {
  return foldDiacritics(s.toLowerCase())
    .replace(/[-_–—/]+/g, ' ')
    .replace(/['’`´.,!?:"„“()]/g, '')
    .replace(/\s*&\s*/g, ' & ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripLeadingArticle(s: string): string {
  const stripped = s.replace(LEADING_ARTICLES_RE, '').trim();
  return stripped.length >= 2 && stripped !== s ? stripped : s;
}

function unfoldGermanUmlauts(s: string): string {
  return s
    .replace(/äu/g, 'au')
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u');
}

/**
 * Generates plausible German singular/base morphological variants for a lowercase term.
 * Works on both single words and the final noun of a multi-word phrase.
 */
export function generateMorphVariants(rawLower: string): string[] {
  const lower = normalizeWhitespace(rawLower.toLowerCase());
  const out = new Set<string>();
  if (!lower || lower.length < 3) return [];

  const addSingle = (w: string) => {
    if (w.length >= 2 && w !== lower) out.add(w);
    const uf = unfoldGermanUmlauts(w);
    if (uf.length >= 2 && uf !== lower && uf !== w) out.add(uf);
    if (w.includes('ß')) {
      const ss = w.replace(/ß/g, 'ss');
      if (ss !== lower) out.add(ss);
    }
    if (w.includes('ss')) {
      const sz = w.replace(/ss/g, 'ß');
      if (sz !== lower) out.add(sz);
    }
  };

  const parts = lower.split(' ');
  const prefix = parts.length > 1 ? parts.slice(0, -1).join(' ') + ' ' : '';
  const tail = parts[parts.length - 1];
  const push = (stem: string) => addSingle(prefix + stem);

  // Feminine profession/person suffixes
  if (tail.endsWith('innen') && tail.length >= 7) {
    push(tail.slice(0, -5));
    push(tail.slice(0, -5) + 'e');
  }
  if (tail.endsWith('in') && tail.length >= 5) {
    push(tail.slice(0, -2));
    push(tail.slice(0, -2) + 'e');
  }
  // Common plural endings
  if (tail.endsWith('nen') && tail.length >= 6) {
    push(tail.slice(0, -3));
  }
  if (tail.endsWith('en') && tail.length >= 4) {
    push(tail.slice(0, -2));
    push(tail.slice(0, -1)); // Hosen -> Hose
  }
  if (tail.endsWith('er') && tail.length >= 4) {
    push(tail.slice(0, -2)); // Bücher -> Buch, Kleider -> Kleid, Eier -> Ei
  }
  if (tail.endsWith('ern') && tail.length >= 5) {
    push(tail.slice(0, -3));
    push(tail.slice(0, -1));
  }
  if (tail.endsWith('n') && tail.length >= 4) {
    push(tail.slice(0, -1)); // Socken -> Socke, Kartoffeln -> Kartoffel
  }
  if (tail.endsWith('e') && tail.length >= 4) {
    push(tail.slice(0, -1)); // Schuhe -> Schuh, Füße -> Fuß, Bäume -> Baum
  }
  if (tail.endsWith('es') && tail.length >= 5) {
    push(tail.slice(0, -2));
  }
  if (tail.endsWith('s') && tail.length >= 3) {
    push(tail.slice(0, -1)); // Autos -> Auto, T-Shirts -> T-Shirt
    if (tail.endsWith('ies') && tail.length >= 5) {
      push(tail.slice(0, -3) + 'y');
    }
  }
  // Reverse: singular -> plural (e.g. player types "Socke" when list only has "socken")
  if (tail.length >= 3) {
    push(tail + 'n');
    push(tail + 'en');
    push(tail + 'e');
    push(tail + 's');
    push(tail + 'er');
  }
  // Umlaut-only plurals (Äpfel -> Apfel, Mäntel -> Mantel, Vögel -> Vogel)
  const unfolded = unfoldGermanUmlauts(tail);
  if (unfolded !== tail) {
    push(unfolded);
  }
  // ß <-> ss
  if (tail.includes('ß')) push(tail.replace(/ß/g, 'ss'));
  if (tail.includes('ss')) push(tail.replace(/ss/g, 'ß'));

  return Array.from(out);
}

/**
 * Formats a German phrase or title cleanly for display while respecting
 * glue words, hyphens, and intentional mixed casing (e.g. iPhone, 3D-Drucker).
 */
export function formatDisplayPhrase(phrase: string): string {
  const clean = normalizeWhitespace(phrase);
  if (!clean) return clean;
  const words = clean.split(' ');
  return words
    .map((word, idx) => {
      if (!word || word === '&') return word;
      const lower = word.toLowerCase();
      if (idx > 0 && TITLE_GLUE_WORDS.has(lower)) return lower;
      // Preserve intentional internal capitals (iPhone, eBay, McDonald's, YouTube, PlayStation, FC)
      if (/[A-ZÄÖÜ]/.test(word.slice(1))) return word;
      // Preserve hyphenated compounds cleanly
      if (word.includes('-')) {
        return word
          .split('-')
          .map((seg, sIdx) => {
            if (!seg) return seg;
            if (/[A-ZÄÖÜ]/.test(seg.slice(1))) return seg;
            if (sIdx > 0 && TITLE_GLUE_WORDS.has(seg.toLowerCase())) return seg.toLowerCase();
            return seg.charAt(0).toUpperCase() + seg.slice(1);
          })
          .join('-');
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

/**
 * Computes Damerau-Levenshtein distance (adjacent transpositions count as 1).
 */
export function damerauLevenshtein(a: string, b: string): number {
  const alen = a.length;
  const blen = b.length;
  if (a === b) return 0;
  if (Math.abs(alen - blen) > 2) return 99;
  const dp: number[][] = Array.from({ length: alen + 1 }, () => Array(blen + 1).fill(0));
  for (let i = 0; i <= alen; i++) dp[i][0] = i;
  for (let j = 0; j <= blen; j++) dp[0][j] = j;

  for (let i = 1; i <= alen; i++) {
    let rowMin = 99;
    for (let j = 1; j <= blen; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
      if (dp[i][j] < rowMin) rowMin = dp[i][j];
    }
    if (rowMin > 2) return 99;
  }
  return dp[alen][blen];
}

const KEYBOARD_SMASH_RE = /(qwert|wertz|asdfg|sdfgh|dfghj|yxcvb|zxcvb|xcvbn|qaywsx|wsxedc|blubquatsch)/i;

/**
 * Checks whether an input that isn't in the German dictionary still looks like a
 * plausible proper noun, brand, foreign title, or multi-word game/movie name
 * (so semantic AI validation can judge it accurately instead of rejecting it outright).
 */
export function looksLikePlausiblePhrase(raw: string): boolean {
  const s = normalizeWhitespace(raw);
  if (s.length < 2 || s.length > 60) return false;
  const tokens = s.split(' ');
  if (tokens.length > 6) return false;
  // Must have at least 2 letters/digits total
  const alnum = s.replace(/[^A-Za-z0-9ÄÖÜäöüßéèêàâôûíóúçñšžãõÉÈÊÀÂÔÛÍÓÚ]/g, '');
  if (alnum.length < 2) return false;
  // Reject 4+ identical characters in a row
  if (/(.)\1{3,}/i.test(s)) return false;
  // Reject obvious keyboard mash
  if (KEYBOARD_SMASH_RE.test(s)) return false;
  // Reject long single gibberish token with 6+ straight consonants (excluding sch/tsch/chs)
  for (const tok of tokens) {
    const letters = foldDiacritics(tok.toLowerCase()).replace(/[^a-z]/g, '');
    if (letters.length >= 6) {
      const simplified = letters.replace(/tsch|sch|chs|chr|str|spr|pfl|ck|ch|ph|th|tz|ng|nk/g, 'k');
      if (/[bcdfghjklmnpqrstvwxz]{6,}/.test(simplified)) return false;
    }
    // Single 5+ letter token with zero vowels (including y)
    if (letters.length >= 5 && !/[aeiouy]/.test(letters)) return false;
  }
  return true;
}

class GermanDictionaryEngine {
  private spell: ReturnType<typeof nspell> | null = null;
  private initialized = false;
  private supplementalSet: Set<string>;
  private supplementalLowerMap: Map<string, string>;
  private knownExactSet: Set<string>;
  private knownLowerMap: Map<string, string>;
  private compoundCache: Map<string, string[] | null>;

  constructor() {
    this.supplementalSet = new Set();
    this.supplementalLowerMap = new Map();
    this.knownExactSet = new Set();
    this.knownLowerMap = new Map();
    this.compoundCache = new Map();
    for (const w of SUPPLEMENTAL_GERMAN_WORDS) {
      this.supplementalSet.add(w);
      const low = w.toLowerCase();
      if (!this.supplementalLowerMap.has(low)) {
        this.supplementalLowerMap.set(low, w);
      }
    }
  }

  public registerKnownWords(words: Iterable<string>): void {
    for (const raw of words) {
      const cleaned = normalizeWhitespace(raw);
      if (cleaned.length < 2 || cleaned.includes(' ')) continue;
      if (!this.isValidSingleChars(cleaned)) continue;
      const lower = cleaned.toLowerCase();
      if (this.supplementalLowerMap.has(lower)) continue;
      const canonical = /[A-ZÄÖÜ]/.test(cleaned) ? cleaned : formatDisplayPhrase(cleaned);
      if (!this.knownLowerMap.has(lower)) {
        this.knownLowerMap.set(lower, canonical);
        this.knownExactSet.add(canonical);
      } else if (/[A-ZÄÖÜ]/.test(cleaned)) {
        this.knownExactSet.add(cleaned);
      }
    }
  }

  private hasTrollPrefix(lower: string): boolean {
    if (lower.length < 5) return false;
    return BLOCKED_TROLL_PREFIXES.some((prefix) => lower.startsWith(prefix));
  }

  private ensureInitialized(): ReturnType<typeof nspell> {
    if (!this.initialized || !this.spell) {
      const dict = loadDictionaryDeSync();
      this.spell = nspell(dict);
      for (const w of SUPPLEMENTAL_GERMAN_WORDS) {
        this.spell.add(w);
      }
      this.initialized = true;
    }
    return this.spell;
  }

  public warmup(): void {
    this.ensureInitialized();
  }

  public isExactWord(token: string): boolean {
    if (this.supplementalSet.has(token) || this.knownExactSet.has(token)) return true;
    const low = token.toLowerCase();
    if (this.supplementalLowerMap.has(low) || this.knownLowerMap.has(low)) return true;
    return this.isSingleTokenValid(token);
  }

  private isSingleTokenValid(token: string): boolean {
    if (this.supplementalSet.has(token)) return true;
    if (this.knownExactSet.has(token)) return true;
    const spell = this.ensureInitialized();
    return spell.correct(token);
  }

  private isFastKnownToken(token: string): string | undefined {
    const low = token.toLowerCase();
    return this.supplementalLowerMap.get(low) ?? this.knownLowerMap.get(low);
  }

  private findFastDictEdit1(word: string, maxResults: number): string[] {
    const lower = word.toLowerCase();
    if (lower.length < 3 || lower.length > 24 || maxResults <= 0) return [];
    const spell = this.ensureInitialized();
    const found = new Map<string, string>();

    const check = (cand: string): boolean => {
      if (cand.length < 2 || cand === lower || found.has(cand)) return false;
      const supp = this.supplementalLowerMap.get(cand);
      if (supp) {
        found.set(cand, supp);
        return found.size >= maxResults;
      }
      const known = this.knownLowerMap.get(cand);
      if (known) {
        found.set(cand, known);
        return found.size >= maxResults;
      }
      const cap = this.capitalizeFirst(cand);
      if (spell.correct(cap)) {
        found.set(cand, cap);
        return found.size >= maxResults;
      }
      if (spell.correct(cand)) {
        found.set(cand, cand);
        return found.size >= maxResults;
      }
      return false;
    };

    const len = lower.length;
    // 1. Deletes
    for (let i = 0; i < len; i++) {
      if (check(lower.slice(0, i) + lower.slice(i + 1))) return Array.from(found.values());
    }
    // 2. Adjacent transposes
    for (let i = 0; i < len - 1; i++) {
      if (lower[i] === lower[i + 1]) continue;
      if (check(lower.slice(0, i) + lower[i + 1] + lower[i] + lower.slice(i + 2))) {
        return Array.from(found.values());
      }
    }
    // 3. Replaces
    for (let i = 0; i < len; i++) {
      const left = lower.slice(0, i);
      const right = lower.slice(i + 1);
      const orig = lower[i];
      for (let c = 0; c < DE_ALPHA.length; c++) {
        const ch = DE_ALPHA[c];
        if (ch === orig) continue;
        if (check(left + ch + right)) return Array.from(found.values());
      }
    }
    // 4. Inserts
    for (let i = 0; i <= len; i++) {
      const left = lower.slice(0, i);
      const right = lower.slice(i);
      for (let c = 0; c < DE_ALPHA.length; c++) {
        if (check(left + DE_ALPHA[c] + right)) return Array.from(found.values());
      }
    }

    return Array.from(found.values());
  }

  private capitalizeFirst(s: string): string {
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private isValidSingleChars(word: string): boolean {
    return /^[A-Za-zÄÖÜäöüßéèêàâôûíóúçñšžãõÉÈÊÀÂÔÛÍÓÚ]+(?:-[A-Za-zÄÖÜäöüßéèêàâôûíóúçñšžãõÉÈÊÀÂÔÛÍÓÚ]+)*$/.test(
      word
    );
  }

  private isValidPhraseChars(input: string): boolean {
    return /^[A-Za-z0-9ÄÖÜäöüßéèêàâôûíóúçñšžãõÉÈÊÀÂÔÛÍÓÚ&'’`´.,!?:+/–\- ]+$/.test(input);
  }

  public decomposeCompound(word: string, depth = 0): string[] | null {
    this.ensureInitialized();
    if (depth > 3 || word.length < 6 || word.length > 32) return null;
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

  private formatPreferredDisplay(pw: string): string {
    const trimmed = normalizeWhitespace(pw);
    const supp = this.supplementalLowerMap.get(trimmed.toLowerCase());
    if (supp) return supp;
    // Preserve intentional mixed casing if present in preferWords
    if (/[A-ZÄÖÜ]/.test(trimmed)) return trimmed;
    return formatDisplayPhrase(trimmed);
  }

  /**
   * Matches input against curated preferWords (exact, diacritic-folded, loose hyphen/space,
   * leading article stripped, or unambiguous typo distance 1/2).
   */
  private matchPreferWords(
    trimmed: string,
    preferWords?: string[]
  ): { display: string; exact: boolean; reason: string } | null {
    if (!preferWords || preferWords.length === 0) return null;

    const lower = trimmed.toLowerCase();
    const loose = looseMatchKey(trimmed);
    const strippedLoose = looseMatchKey(stripLeadingArticle(trimmed));

    // 1. Exact lowercase match
    for (const pw of preferWords) {
      if (pw.trim().toLowerCase() === lower) {
        return {
          display: this.formatPreferredDisplay(pw),
          exact: true,
          reason: 'Gültiger Begriff bestätigt.',
        };
      }
    }

    // 2. Diacritic / hyphen / space / apostrophe / article-folded match
    for (const pw of preferWords) {
      const pwLoose = looseMatchKey(pw);
      if (pwLoose === loose || (strippedLoose !== loose && pwLoose === strippedLoose)) {
        return {
          display: this.formatPreferredDisplay(pw),
          exact: true,
          reason: 'Gültiger Begriff bestätigt.',
        };
      }
      const pwStripped = looseMatchKey(stripLeadingArticle(pw));
      if (pwStripped === loose && loose.length >= 4) {
        return {
          display: this.formatPreferredDisplay(pw),
          exact: true,
          reason: 'Gültiger Begriff bestätigt.',
        };
      }
    }

    // 3. Singular/plural variant exact match on loose key
    const variants = generateMorphVariants(lower).map((v) => looseMatchKey(v));
    if (variants.length > 0) {
      const variantSet = new Set(variants);
      for (const pw of preferWords) {
        if (variantSet.has(looseMatchKey(pw))) {
          // Keep user's natural plural/feminine form if already known or dictionary is warm
          const cap = formatDisplayPhrase(trimmed);
          const singleOk =
            !trimmed.includes(' ') &&
            (Boolean(this.isFastKnownToken(cap)) || (this.initialized && this.isSingleTokenValid(cap)));
          return {
            display: singleOk ? cap : this.formatPreferredDisplay(pw),
            exact: true,
            reason: 'Gültiger Begriff bestätigt.',
          };
        }
      }
    }

    return null;
  }

  private findPreferTypoMatch(
    trimmed: string,
    preferWords?: string[]
  ): { corrected: string; reason: string } | null {
    if (!preferWords || preferWords.length === 0) return null;
    const loose = looseMatchKey(trimmed);
    if (loose.length < 5) return null;

    const allowDist2 = loose.length >= 10;
    const dist1 = new Map<string, string>();
    const dist2 = new Map<string, string>();

    for (const pw of preferWords) {
      const pwLoose = looseMatchKey(pw);
      if (!pwLoose || Math.abs(pwLoose.length - loose.length) > (allowDist2 ? 2 : 1)) continue;
      const d = damerauLevenshtein(loose, pwLoose);
      if (d === 1) {
        dist1.set(pwLoose, this.formatPreferredDisplay(pw));
      } else if (allowDist2 && d === 2 && dist1.size === 0) {
        dist2.set(pwLoose, this.formatPreferredDisplay(pw));
      }
    }

    if (dist1.size === 1) {
      const only = Array.from(dist1.values())[0];
      return { corrected: only, reason: 'Tippfehler automatisch korrigiert' };
    }
    if (dist1.size === 0 && dist2.size === 1) {
      const only = Array.from(dist2.values())[0];
      return { corrected: only, reason: 'Tippfehler automatisch korrigiert' };
    }
    return null;
  }

  /**
   * Checks if a single input word is an *obvious* typo of a real German word.
   */
  private findObviousCorrection(
    trimmed: string,
    preferWords?: string[],
    skipTypoRewrite = false
  ): { corrected: string; isCompound: boolean; compoundParts?: string[]; reason: string } | null {
    const lowerForm = trimmed.toLowerCase();
    // A) Capitalization-only difference
    const capForm = this.capitalizeFirst(lowerForm);
    const fastKnown = this.isFastKnownToken(lowerForm);
    if (fastKnown && fastKnown !== trimmed) {
      return { corrected: fastKnown, isCompound: false, reason: 'Großschreibung korrigiert' };
    }
    if (trimmed !== capForm && this.isSingleTokenValid(capForm)) {
      return { corrected: capForm, isCompound: false, reason: 'Großschreibung korrigiert' };
    }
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
      const vKnown = this.isFastKnownToken(v);
      if (vKnown) {
        return { corrected: vKnown, isCompound: false, reason: 'ß/ss-Schreibung korrigiert' };
      }
      if (this.isSingleTokenValid(v)) {
        return { corrected: v, isCompound: false, reason: 'ß/ss-Schreibung korrigiert' };
      }
    }

    // C) Umlaut digraphs (ae -> ä, oe -> ö, ue -> ü)
    let umlauted: string | null = null;
    if (/(ae|oe|ue)/i.test(trimmed)) {
      umlauted = trimmed
        .replace(/Ae/g, 'Ä')
        .replace(/Oe/g, 'Ö')
        .replace(/Ue/g, 'Ü')
        .replace(/ae/g, 'ä')
        .replace(/oe/g, 'ö')
        .replace(/ue/g, 'ü');
      const umlautKnown = this.isFastKnownToken(umlauted);
      if (umlautKnown && umlautKnown !== trimmed) {
        return { corrected: umlautKnown, isCompound: false, reason: 'Umlaut korrigiert' };
      }
      const umlautCap = this.capitalizeFirst(umlauted);
      for (const cand of [umlauted, umlautCap]) {
        if (cand !== trimmed && this.isSingleTokenValid(cand)) {
          return { corrected: cand, isCompound: false, reason: 'Umlaut korrigiert' };
        }
      }
    }

    // Never silently rewrite decomposable synthetic compounds (e.g. Tischbrot -> Mischbrot)
    // or vulgar/troll-prefixed inputs (e.g. Kackwurst -> Knackwurst) into unrelated words!
    if (skipTypoRewrite || this.hasTrollPrefix(lowerForm)) {
      return null;
    }

    // D) Obvious typo in prompt-preferred words (distance 1, or 2 for >= 10 chars)
    const prefTypo = this.findPreferTypoMatch(trimmed, preferWords);
    if (prefTypo) {
      return { corrected: prefTypo.corrected, isCompound: false, reason: prefTypo.reason };
    }
    if (umlauted && umlauted !== trimmed) {
      const umlautPrefTypo = this.findPreferTypoMatch(umlauted, preferWords);
      if (umlautPrefTypo) {
        return { corrected: umlautPrefTypo.corrected, isCompound: false, reason: 'Umlaut & Tippfehler korrigiert' };
      }
    }

    // E) Obvious single-character typo (Norvig edit-1) for words >= 5 letters
    if (trimmed.length >= 5) {
      const hits = this.findFastDictEdit1(lowerForm, 2);
      if (hits.length === 1) {
        return { corrected: hits[0], isCompound: false, reason: 'Tippfehler automatisch korrigiert' };
      }
    }

    // F) Umlaut digraph + single-character typo (e.g. Fruestueck -> Frühstück)
    if (umlauted && umlauted !== trimmed && umlauted.length >= 5) {
      const umlautHits = this.findFastDictEdit1(umlauted.toLowerCase(), 2);
      if (umlautHits.length === 1) {
        return { corrected: umlautHits[0], isCompound: false, reason: 'Umlaut & Tippfehler korrigiert' };
      }
    }

    return null;
  }

  public analyzeWord(
    rawInput: string,
    customWords: string[] = [],
    preferWords?: string[],
    options?: AnalyzeWordOptions
  ): DictionaryAnalysis {
    const allowMultiWord = options?.allowMultiWord !== false;
    const trimmed = normalizeWhitespace(rawInput);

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
      (cw) => normalizeWhitespace(cw).toLowerCase() === trimmed.toLowerCase()
    );
    if (customMatch) {
      return {
        isValidWord: true,
        normalizedWord: normalizeWhitespace(customMatch),
        exactMatch: true,
        isCompound: false,
        isMultiWord: customMatch.includes(' '),
        isCustomWord: true,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: 75,
        explanation: 'Eigenes Wort akzeptiert.',
      };
    }

    const hasSpace = trimmed.includes(' ');
    if (hasSpace && !allowMultiWord) {
      return {
        isValidWord: false,
        normalizedWord: trimmed,
        exactMatch: false,
        isCompound: false,
        isMultiWord: true,
        plausiblePhrase: false,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: 0,
        explanation: 'Hier wird ein einzelnes Wort ohne Leerzeichen gesucht.',
      };
    }

    // Exact / diacritic / hyphen / article / plural match against curated prompt list
    const prefMatch = this.matchPreferWords(trimmed, preferWords);
    if (prefMatch) {
      return {
        isValidWord: true,
        normalizedWord: prefMatch.display,
        exactMatch: prefMatch.exact,
        isCompound: prefMatch.display.includes('-') || prefMatch.display.includes(' '),
        isMultiWord: prefMatch.display.includes(' '),
        plausiblePhrase: true,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: this.estimateBaseRarity(prefMatch.display, false, 1),
        explanation: prefMatch.reason,
      };
    }

    // Character validation
    const charsOk = allowMultiWord
      ? this.isValidPhraseChars(trimmed)
      : this.isValidSingleChars(trimmed);

    if (!charsOk) {
      return {
        isValidWord: false,
        normalizedWord: trimmed,
        exactMatch: false,
        isCompound: false,
        isMultiWord: hasSpace,
        plausiblePhrase: false,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: 0,
        explanation: allowMultiWord
          ? 'Bitte nur normale Buchstaben, Zahlen und Leerzeichen nutzen.'
          : 'Nur deutsche Buchstaben erlaubt.',
      };
    }

    // Multi-word phrase handling (e.g. "Spiel des Lebens", "Die Siedler von Catan", "San Francisco")
    if (hasSpace) {
      const tokens = trimmed.split(' ');
      if (tokens.length > 6) {
        return {
          isValidWord: false,
          normalizedWord: trimmed,
          exactMatch: false,
          isCompound: false,
          isMultiWord: true,
          plausiblePhrase: false,
          isCustomWord: false,
          caseMismatchOnly: false,
          suggestions: [],
          estimatedBaseRarity: 0,
          explanation: 'Maximal 6 Wörter erlaubt.',
        };
      }

      // Try joining with hyphen if 2 words (e.g. "t shirt" -> "T-Shirt", "mau mau" -> "Mau-Mau")
      if (tokens.length === 2) {
        const hyphenRaw = `${tokens[0]}-${tokens[1]}`;
        const fastHyph = this.isFastKnownToken(hyphenRaw);
        if (fastHyph) {
          return {
            isValidWord: true,
            normalizedWord: fastHyph,
            exactMatch: true,
            isCompound: true,
            isMultiWord: false,
            plausiblePhrase: true,
            compoundParts: tokens,
            isCustomWord: false,
            caseMismatchOnly: false,
            suggestions: [],
            estimatedBaseRarity: this.estimateBaseRarity(fastHyph, true, 2),
            explanation: 'Gültig.',
          };
        }
      }

      // Check typo against multi-word preferWords (e.g. "spiel des lebns" -> "Spiel des Lebens")
      const prefTypo = this.findPreferTypoMatch(trimmed, preferWords);
      if (prefTypo) {
        return {
          isValidWord: true,
          normalizedWord: prefTypo.corrected,
          autoCorrectedFrom: trimmed,
          exactMatch: false,
          isCompound: true,
          isMultiWord: prefTypo.corrected.includes(' '),
          plausiblePhrase: true,
          isCustomWord: false,
          caseMismatchOnly: false,
          suggestions: [],
          estimatedBaseRarity: this.estimateBaseRarity(prefTypo.corrected, true, tokens.length),
          explanation: `${prefTypo.reason}: „${trimmed}“ → „${prefTypo.corrected}“.`,
        };
      }

      // Check dictionary only for 2-word hyphenated compound if not in fast tables
      if (tokens.length === 2 && this.initialized) {
        const hyphenated = `${this.capitalizeFirst(tokens[0])}-${this.capitalizeFirst(tokens[1])}`;
        if (this.isSingleTokenValid(hyphenated)) {
          return {
            isValidWord: true,
            normalizedWord: hyphenated,
            exactMatch: true,
            isCompound: true,
            isMultiWord: false,
            plausiblePhrase: true,
            compoundParts: tokens,
            isCustomWord: false,
            caseMismatchOnly: false,
            suggestions: [],
            estimatedBaseRarity: this.estimateBaseRarity(hyphenated, true, 2),
            explanation: 'Gültig.',
          };
        }
      }

      // Uncurated multi-word phrase (e.g. "Die Siedler von Catan" vs "Hund Auto Tisch"):
      // never blindly trust individual tokens; let semantic verification judge the whole phrase!
      return {
        isValidWord: false,
        normalizedWord: formatDisplayPhrase(trimmed),
        exactMatch: false,
        isCompound: false,
        isMultiWord: true,
        plausiblePhrase: looksLikePlausiblePhrase(trimmed),
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: this.estimateBaseRarity(trimmed, true, tokens.length),
        explanation: `„${trimmed}“ nicht eindeutig erkannt.`,
      };
    }

    // Fast path against supplemental & registered curated vocabulary (0ms, no nspell load)
    const fastKnown = this.isFastKnownToken(trimmed);
    if (fastKnown) {
      const isHyph = fastKnown.includes('-');
      return {
        isValidWord: true,
        normalizedWord: fastKnown,
        exactMatch: true,
        isCompound: isHyph,
        compoundParts: isHyph ? fastKnown.split('-') : undefined,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: this.estimateBaseRarity(fastKnown, isHyph, isHyph ? 2 : 1),
        explanation: 'Im deutschen Wörterbuch bestätigt.',
      };
    }

    // Reject obvious vulgar/troll-prefixed synthetic words immediately without nspell or AI
    const trimmedLower = trimmed.toLowerCase();
    if (this.hasTrollPrefix(trimmedLower)) {
      return {
        isValidWord: false,
        normalizedWord: trimmed,
        exactMatch: false,
        isCompound: false,
        plausiblePhrase: false,
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: 0,
        explanation: `„${trimmed}“ ist kein anerkanntes gültiges Wort.`,
      };
    }

    // From here on, we need the full Hunspell dictionary
    this.ensureInitialized();

    // Hyphenated single token (e.g. "T-Shirt", "U-Boot", "Auto-Wurst")
    if (trimmed.includes('-')) {
      const capHyph = formatDisplayPhrase(trimmed);
      if (this.isSingleTokenValid(trimmed) || this.isSingleTokenValid(capHyph)) {
        const display = this.isSingleTokenValid(trimmed) ? trimmed : capHyph;
        return {
          isValidWord: true,
          normalizedWord: display,
          exactMatch: true,
          isCompound: true,
          compoundParts: display.split('-'),
          isCustomWord: false,
          caseMismatchOnly: false,
          suggestions: [],
          estimatedBaseRarity: this.estimateBaseRarity(display, true, 2),
          explanation: 'Gültig.',
        };
      }
      const parts = trimmed.split('-').filter(Boolean);
      return {
        isValidWord: false,
        normalizedWord: capHyph,
        exactMatch: false,
        isCompound: true,
        compoundParts: parts.length >= 2 ? parts : undefined,
        plausiblePhrase: looksLikePlausiblePhrase(trimmed),
        isCustomWord: false,
        caseMismatchOnly: false,
        suggestions: [],
        estimatedBaseRarity: this.estimateBaseRarity(capHyph, true, Math.max(2, parts.length)),
        explanation: `„${trimmed}“ ist keine bestätigte Wortverbindung.`,
      };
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

    // 2. Check whether input splits into real sub-words (metadata only — NEVER auto-accepted!)
    const capForm = this.capitalizeFirst(trimmedLower);
    const compoundParts = this.decomposeCompound(trimmed) ?? (capForm !== trimmed ? this.decomposeCompound(capForm) : null);
    const isDecomposable = Boolean(compoundParts && compoundParts.length >= 2);

    // 3. Obvious correction (case/ß/umlaut always; typo rewrite skipped for decomposable compounds & troll prefixes)
    const obvious = this.findObviousCorrection(trimmed, preferWords, isDecomposable);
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

    // 4. Not confirmed as a whole word -> pass to semantic/existence check if plausible
    const rawSuggestions = isDecomposable ? [] : this.findFastDictEdit1(trimmedLower, 3);
    return {
      isValidWord: false,
      normalizedWord: isDecomposable ? capForm : trimmed,
      exactMatch: false,
      isCompound: isDecomposable,
      compoundParts: isDecomposable ? (compoundParts ?? undefined) : undefined,
      plausiblePhrase: looksLikePlausiblePhrase(trimmed),
      isCustomWord: false,
      caseMismatchOnly: false,
      suggestions: rawSuggestions,
      estimatedBaseRarity: this.estimateBaseRarity(trimmed, isDecomposable, compoundParts?.length ?? 1),
      explanation:
        rawSuggestions.length > 0
          ? `„${trimmed}“ nicht eindeutig erkannt. Meintest du ${rawSuggestions.map((s) => `„${s}“`).join(' oder ')}?`
          : `„${trimmed}“ ist kein anerkanntes deutsches Wort.`,
    };
  }

  private estimateBaseRarity(word: string, isCompound: boolean, partsCount: number): number {
    const lower = word.toLowerCase();
    const len = word.replace(/\s+/g, '').length;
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
    score += Math.min(26, Math.round(Math.max(0, len - 4) * 2.1));
    score += rareChars * 8;
    score += specialChars * 3;
    score += clusters * 3;
    score += doubleLetters * 2;
    if (isCompound) {
      score += 10 + Math.min(Math.max(0, partsCount - 2), 3) * 7;
    }
    if (this.supplementalSet.has(word)) {
      score += 8;
    }

    return Math.min(96, Math.max(16, score));
  }
}

export const germanDict = new GermanDictionaryEngine();
