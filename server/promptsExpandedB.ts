import type { PromptDefinition } from './promptTypes.ts';

const w = (s: string): string[] =>
  s
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean);

export const PROMPTS_EXPANDED_B: PromptDefinition[] = [
  // === AUTOS & MOBILITÄT (3) ===
  {
    id: 'autos-marken',
    category: 'autos',
    difficulty: 'leicht',
    promptText: 'Bekannte Automarken',
    constraintHint: 'Einzelne Automarke aus aller Welt',
    mode: 'semantic',
    requireNoun: false,
    allowMultiWord: true,
    commonExamples: ['VW', 'BMW', 'Mercedes', 'Audi'],
    rareExamples: ['Koenigsegg', 'Pagani', 'Lancia', 'Saab'],
    commonWords: w(
      'VW|Volkswagen|BMW|Mercedes|Mercedes-Benz|Audi|Opel|Ford|Toyota|Porsche|Fiat|Renault|Peugeot|Skoda|Seat|Hyundai|Kia|Nissan|Honda|Mazda|Volvo|Tesla|Ferrari|Lamborghini'
    ),
    mediumWords: w(
      'Citroen|Citroën|Suzuki|Mitsubishi|Subaru|Jeep|Mini|Smart|Dacia|Cupra|Alfa Romeo|Maserati|Jaguar|Land Rover|Bentley|Rolls-Royce|Aston Martin|Bugatti|McLaren|Lexus|Chevrolet|Dodge|Cadillac|Chrysler'
    ),
    rareWords: w(
      'Saab|Lancia|Lada|Trabant|Wartburg|Maybach|Polestar|BYD|MG|Nio|Rivian|Lucid|Genesis|Infiniti|Acura|Buick|GMC|Pontiac|Hummer|Lotus|Alpine|Abarth|Isuzu|Daihatsu|SsangYong|KGM'
    ),
    krillionWords: w(
      'Koenigsegg|Pagani|Rimac|Morgan|Caterham|Donkervoort|Wiesmann|Gumpert|Spyker|DeLorean|Studebaker|Borgward|Horch|DKW|NSU|Tatra|Fisker|VinFast|Pininfarina|De Tomaso|Noble|TVR'
    ),
  },
  {
    id: 'autos-bauteile',
    category: 'autos',
    difficulty: 'mittel',
    promptText: 'Teile eines Autos',
    constraintHint: 'Bauteil innen oder außen am Fahrzeug',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Lenkrad', 'Reifen', 'Motor', 'Auspuff'],
    rareExamples: ['Turbolader', 'Zylinderkopf', 'Katalysator', 'Nockenwelle'],
    commonWords: w(
      'Lenkrad|Reifen|Rad|Motor|Auspuff|Sitz|Tür|Kofferraum|Motorhaube|Dach|Fenster|Scheibe|Spiegel|Blinker|Licht|Scheinwerfer|Bremse|Gaspedal|Kupplung|Hupe|Gurt|Tacho|Dach'
    ),
    mediumWords: w(
      'Stoßstange|Felge|Windschutzscheibe|Scheibenwischer|Rückspiegel|Seitenspiegel|Handbremse|Schaltknauf|Armaturenbrett|Handschuhfach|Tank|Tankdeckel|Batterie|Kühler|Getriebe|Kühlergrill|Kotflügel|Dachreling|Airbag|Kopfstütze|Mittelkonsole|Pedal|Nummernschild|Kennzeichen|Rücklicht|Bremslicht|Nebelscheinwerfer|Antenne|Fußmatte|Sonnenblende'
    ),
    rareWords: w(
      'Katalysator|Stoßdämpfer|Federung|Zündkerze|Lichtmaschine|Anlasser|Keilriemen|Zahnriemen|Ölfilter|Luftfilter|Bremsscheibe|Bremsbelag|Bremssattel|Achse|Antriebswelle|Differential|Radlager|Spurstange|Querlenker|Auspufftopf|Schalldämpfer|Einspritzdüse|Kraftstoffpumpe|Ölwanne|Ventil|Kolben|Kurbelwelle|Schwungrad|Heckklappe|Schiebedach|Panoramadach|Spoiler|Diffusor'
    ),
    krillionWords: w(
      'Turbolader|Kompressor|Zylinderkopf|Nockenwelle|Lambdasonde|Ladeluftkühler|Kardanwelle|Domstrebe|Partikelfilter|Drosselklappe|Luftmassenmesser|Steuergerät|Zylinderkopfdichtung|Radaufhängung|Stabilisator|Traggelenk|Kühlmittelpumpe|Wasserpumpe|Wärmetauscher|Spannrolle|Hardyscheibe|Lenkgetriebe|Servopumpe|Bremskraftverstärker|Rückschlagventil'
    ),
  },
  {
    id: 'autos-verkehr',
    category: 'autos',
    difficulty: 'schwer',
    promptText: 'Dinge rund um Verkehr & Fahrschule',
    constraintHint: 'Schilder, Regeln, Manöver oder Begriffe aus dem Straßenverkehr',
    mode: 'semantic',
    requireNoun: true,
    allowMultiWord: true,
    commonExamples: ['Ampel', 'Kreisverkehr', 'Zebrastreifen', 'Stau'],
    rareExamples: ['Reißverschlussverfahren', 'Rettungsgasse', 'Aquaplaning', 'Totwinkel'],
    commonWords: w(
      'Ampel|Kreisverkehr|Zebrastreifen|Stau|Autobahn|Landstraße|Einbahnstraße|Kreuzung|Parkplatz|Parkhaus|Vorfahrt|Stoppschild|Tempolimit|Blitzer|Bußgeld|Führerschein|Tanken|Tankstelle|Unfall|Umleitung|Baustelle|Brücke|Tunnel|Bürgersteig|Gehweg|Radweg'
    ),
    mediumWords: w(
      'Rettungsgasse|Überholverbot|Halteverbot|Parkverbot|Spielstraße|Fußgängerzone|Seitenstreifen|Standstreifen|Überholen|Einparken|Rückwärtsfahren|Schulterblick|Blinken|Sicherheitsabstand|Bremsweg|Reaktionsweg|Anhalteweg|Promillegrenze|Probezeit|Fahrprüfung|Theorieprüfung|Fahrlehrer|Fahrschule|Warnweste|Warndreieck|Verbandskasten|Abschleppwagen|Panne|Maut|Vignette|Raststätte'
    ),
    rareWords: w(
      'Reißverschlussverfahren|Rechtsfahrgebot|Rechts vor Links|Grünpfeil|Abknickende Vorfahrt|Busspur|Beschleunigungsstreifen|Verzögerungsstreifen|Einfädelungsstreifen|Ausfahrt|Auffahrt|Autobahnkreuz|Autobahndreieck|Aquaplaning|Glatteis|Schleudern|Notbremsung|Vollbremsung|Gefahrenbremsung|Toter Winkel|Totwinkel|Lichthupe|Richtgeschwindigkeit|Schrittgeschwindigkeit|Umweltzone|Feinstaubplakette|Hauptuntersuchung|TÜV|Parkscheibe|Parkuhr|Bewohnerparkausweis'
    ),
    krillionWords: w(
      'Verkehrsberuhigter Bereich|Begegnungsverkehr|Sichtfahrgebot|Vertrauensgrundsatz|Differenzgeschwindigkeit|Reißverschluss|Anliegerverkehr|Blockabfertigung|Wechselverkehrszeichen|Verkehrsinsel|Mittelstreifen|Leitplanke|Leitpfosten|Barkensystem|Induktionsschleife|Schleppkurve|Wendehammer|Sackgasse|Kriechspur|Notrufsäule|Pannenhilfe|Wildwechsel|Steinschlag|Flensburg|Punktesystem|Idiotentest|MPU'
    ),
  },

  // === MUSIK & BANDS (3) ===
  {
    id: 'musik-instrumente',
    category: 'musik',
    difficulty: 'leicht',
    promptText: 'Musikinstrumente',
    constraintHint: 'Einzelnes Instrument aus Orchester, Band oder aller Welt',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Gitarre', 'Klavier', 'Schlagzeug', 'Geige'],
    rareExamples: ['Theremin', 'Didgeridoo', 'Sitar', 'Cembalo'],
    commonWords: w(
      'Gitarre|Klavier|Piano|Schlagzeug|Geige|Violine|Flöte|Blockflöte|Trompete|Saxophon|Saxofon|Bass|E-Gitarre|E-Bass|Keyboard|Harfe|Cello|Trommel|Akkordeon|Mundharmonika|Ukulele|Triangel|Xylophon|Orgel'
    ),
    mediumWords: w(
      'Klarinette|Querflöte|Posaune|Tuba|Horn|Waldhorn|Oboe|Fagott|Bratsche|Viola|Kontrabass|Flügel|Synthesizer|Banjo|Mandoline|Rassel|Tamburin|Bongo|Conga|Djembe|Cajon|Pauke|Becken|Gong|Kastagnetten|Dudelsack|Panflöte|Zither|Akustikgitarre|Konzertgitarre'
    ),
    rareWords: w(
      'Cembalo|Sitar|Didgeridoo|Kalimba|Marimba|Vibraphon|Glockenspiel|Celesta|Piccolo|Piccoloflöte|Englischhorn|Kornett|Flügelhorn|Euphonium|Sousaphon|Laute|Balalaika|Bouzouki|Oud|Hackbrett|Drehleier|Alphorn|Okarina|Maultrommel|Steeldrum|Handpan|Hang|Kirchenorgel|Hammondorgel|Melodika|Harmonium'
    ),
    krillionWords: w(
      'Theremin|Koto|Shamisen|Erhu|Guzheng|Tabla|Bandoneon|Konzertina|Theorbe|Gambe|Viola da Gamba|Vuvuzela|Schalmei|Krummhorn|Zink|Serpent|Ophikleide|Bassetthorn|Kontrafagott|Tubular Bells|Röhrenglocken|Glasharmonika|Ondes Martenot|Säge|Singende Säge|Regenmacher|Klangschale|Saz|Baglama|Charango|Cuatro|Berimbau|Kora|Mbira'
    ),
  },
  {
    id: 'musik-genres',
    category: 'musik',
    difficulty: 'mittel',
    promptText: 'Musikrichtungen & Genres',
    constraintHint: 'Musikstil oder Subgenre',
    mode: 'semantic',
    requireNoun: false,
    allowMultiWord: true,
    commonExamples: ['Pop', 'Rock', 'Hip-Hop', 'Techno'],
    rareExamples: ['Shoegaze', 'Bossa Nova', 'Krautrock', 'Ska'],
    commonWords: w(
      'Pop|Rock|Hip-Hop|HipHop|Rap|Techno|House|Jazz|Klassik|Schlager|Metal|Punk|Reggae|Soul|Funk|Blues|Country|RnB|R&B|Electro|EDM|Indie|Disco|Volksmusik|Oper'
    ),
    mediumWords: w(
      'Hardrock|Heavy Metal|Death Metal|Black Metal|Alternative|Grunge|Britpop|Deutschrap|Deutschpop|Trap|Drill|Trance|Dubstep|Drum and Bass|DnB|Ambient|Lo-Fi|LoFi|K-Pop|J-Pop|Latin|Salsa|Reggaeton|Gospel|Swing|Folk|Chanson|Musical|Soundtrack|Filmmusik|Emo|Goth|Gothic|New Wave|Synthpop|Deep House|Tech House|Hardstyle|Psytrance|Goa'
    ),
    rareWords: w(
      'Ska|Bossa Nova|Flamenco|Tango|Fado|Calypso|Soca|Afrobeat|Afrobeats|Amapiano|Dancehall|Dub|Grime|Garage|Breakbeat|IDM|Downtempo|Chillout|Trip-Hop|Vaporwave|Synthwave|Retrowave|Cyberpunk|Glam Rock|Prog Rock|Progressive Rock|Post-Rock|Post-Punk|Stoner Rock|Doom Metal|Power Metal|Thrash Metal|Metalcore|Nu Metal|Symfonie|Bluegrass|Americana|Zydeco|Cajun|Klezmer|Polka|Walzer|Ballade|A Cappella'
    ),
    krillionWords: w(
      'Shoegaze|Krautrock|Math Rock|Noise Rock|Dream Pop|Hyperpop|Darkwave|Coldwave|EBM|Industrial|Gabber|Hardcore|Speedcore|Breakcore|Footwork|Juke|Jungle|Acid Jazz|Nu Jazz|Bebop|Hard Bop|Free Jazz|Fusion|Modal Jazz|Dixieland|Ragtime|Doo-Wop|Motown|Northern Soul|Neo-Soul|New Jack Swing|G-Funk|Boom Bap|Cloud Rap|Phonk|Chiptune|8-Bit|Balkan Beat|Rembetiko|Rai|Highlife|Mbalax|Gamelan|Cumbia|Bachata|Merengue|Mariachi'
    ),
  },
  {
    id: 'musik-theorie',
    category: 'musik',
    difficulty: 'schwer',
    promptText: 'Begriffe aus Musiktheorie & Produktion',
    constraintHint: 'Noten, Spielweisen, Tempo oder Studio-Begriffe',
    mode: 'semantic',
    requireNoun: false,
    allowMultiWord: true,
    commonExamples: ['Takt', 'Melodie', 'Akkord', 'Refrain'],
    rareExamples: ['Synkope', 'Arpeggio', 'Fermate', 'Glissando'],
    commonWords: w(
      'Takt|Melodie|Rhythmus|Akkord|Note|Refrain|Chorus|Strophe|Solo|Beat|Tempo|Ton|Tonleiter|Dur|Moll|Bassline|Stimme|Chor|Oktave|Pause|Lautstärke|Klang|Lied|Song|Intro|Outro|Bridge'
    ),
    mediumWords: w(
      'Harmonie|Tonart|Halbton|Ganzton|Dreiklang|Intervall|Notenschlüssel|Violinschlüssel|Bassschlüssel|Metronom|BPM|Dynamik|Forte|Piano|Crescendo|Decrescendo|Diminuendo|Staccato|Legato|Vibrato|Echo|Hall|Reverb|Delay|Mikrofon|Mischpult|Verstärker|Equalizer|EQ|Autotune|Sample|Loop|Remix|Mastering|Mixing|Kompressor|Partitur|Dirigent|Orchester|Duett|Trio|Quartett|Quintett'
    ),
    rareWords: w(
      'Synkope|Arpeggio|Triole|Fermate|Glissando|Pizzicato|Tremolo|Triller|Auftakt|Taktart|Walzertakt|Vorzeichen|Kreuz|Auflösungszeichen|Transponieren|Modulation|Kadenz|Dissonanz|Konsonanz|Kontrapunkt|Polyphonie|Monophonie|Kanon|Fuge|Sonate|Sinfonie|Symphonie|Ouvertüre|Konzert|Etüde|Nocturne|Präludium|Terz|Quarte|Quinte|Sexte|Septime|Sekunde|Prime|Tritonus|Pentatonik|Chromatik|Hook|Drop|Breakdown|Fade-Out'
    ),
    krillionWords: w(
      'Rubato|Sforzando|Pianissimo|Fortissimo|Mezzoforte|Mezzopiano|Allegro|Andante|Adagio|Largo|Presto|Vivace|Moderato|Ritardando|Accelerando|Atonalität|Zwölftonmusik|Dodekaphonie|Leitmotiv|Ostinato|Bordun|Orgelpunkt|Generalbass|Umkehrung|Septakkord|Nonenakkord|Tonika|Dominante|Subdominante|Parallele|Leitton|Enharmonik|Obertöne|Obertonreihe|Frequenz|Sidechain|Overdrive|Distortion|Phaser|Flanger|Vocoder|MIDI|DAW|Stem|Quantisierung'
    ),
  },

  // === PFLANZEN & GARTEN (3) ===
  {
    id: 'pflanzen-blumen',
    category: 'pflanzen',
    difficulty: 'leicht',
    promptText: 'Blumen & Zierpflanzen',
    constraintHint: 'Bekannte Blume für Garten, Wiese oder Vase',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Rose', 'Tulpe', 'Sonnenblume', 'Gänseblümchen'],
    rareExamples: ['Edelweiß', 'Freesie', 'Kornblume', 'Ranunkel'],
    commonWords: w(
      'Rose|Tulpe|Sonnenblume|Gänseblümchen|Löwenzahn|Orchidee|Lilie|Narzisse|Osterglocke|Nelke|Veilchen|Margerite|Mohn|Mohnblume|Lavendel|Krokus|Schneeglöckchen|Hyazinthe|Geranie|Kaktus|Bambus|Farn|Efeu|Palme'
    ),
    mediumWords: w(
      'Hortensie|Pfingstrose|Dahlie|Chrysantheme|Aster|Iris|Schwertlilie|Flieder|Jasmin|Magnolie|Hibiskus|Oleander|Petunie|Begonie|Primel|Stiefmütterchen|Vergissmeinnicht|Kornblume|Butterblume|Maiglöckchen|Klatschmohn|Ringelblume|Kamille|Distel|Klee|Glücksklee|Rhododendron|Azalee|Kamelie|Aloe Vera|Monstera|Ficus|Gummibaum|Drachenbaum|Bogenhanf|Yucca|Weihnachtsstern|Amaryllis'
    ),
    rareWords: w(
      'Edelweiß|Freesie|Ranunkel|Anemone|Gladiole|Narzisse|Lupine|Rittersporn|Stockrose|Malve|Fingerhut|Akelei|Cosmea|Zinnie|Tagetes|Studentenblume|Löwenmäulchen|Edelwicke|Wicke|Kapuzinerkresse|Clematis|Waldrebe|Blauregen|Glyzinie|Forsythie|Ginster|Heidekraut|Erika|Enzian|Alpenveilchen|Christrose|Nieswurz|Lotos|Lotusblume|Seerose|Teichrose|Calla|Strelitzie|Paradiesvogelblume|Protea|Schleierkraut|Eukalyptus|Mistel|Pampasgras'
    ),
    krillionWords: w(
      'Passionsblume|Bougainvillea|Frangipani|Plumeria|Gardenie|Mimose|Engelstrompete|Brugmansia|Eisenhut|Tollkirsche|Herbstzeitlose|Buschwindröschen|Leberblümchen|Küchenschelle|Schlüsselblume|Himmelschlüssel|Frauenmantel|Schafgarbe|Johanniskraut|Baldrian|Beinwell|Borretsch|Nachtkerze|Wunderblume|Königskerze|Goldrute|Sonnenhut|Echinacea|Fetthenne|Hauswurz|Sukkulent|Echeveria|Calathea|Philodendron|Pilea|Einblatt|Grünlilie|Usambaraveilchen|Tillandsie|Venusfliegenfalle|Kannenpflanze|Sonnentau|Kaiserkronen|Kaiserkrone'
    ),
  },
  {
    id: 'pflanzen-baeume',
    category: 'pflanzen',
    difficulty: 'mittel',
    promptText: 'Bäume & Sträucher',
    constraintHint: 'Laubbaum, Nadelbaum, Obstbaum oder Strauch',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Eiche', 'Buche', 'Tanne', 'Birke'],
    rareExamples: ['Mammutbaum', 'Ginkgo', 'Weißdorn', 'Sanddorn'],
    commonWords: w(
      'Eiche|Buche|Tanne|Fichte|Kiefer|Birke|Ahorn|Linde|Kastanie|Weide|Pappel|Palme|Apfelbaum|Birnbaum|Kirschbaum|Pflaumenbaum|Walnussbaum|Olivenbaum|Zitronenbaum|Orangenbaum|Haselnuss|Buchsbaum|Hecke|Brombeere|Himbeere'
    ),
    mediumWords: w(
      'Esche|Erle|Ulme|Lärche|Zeder|Zypresse|Eibe|Wacholder|Thuja|Lebensbaum|Platane|Robinie|Akazie|Eberesche|Vogelbeere|Holunder|Schlehe|Weißdorn|Sanddorn|Hagebutte|Wilde Rose|Johannisbeere|Stachelbeere|Heidelbeere|Blaubeere|Flieder|Magnolie|Hasel|Haselnussstrauch|Trauerweide|Rosskastanie|Esskastanie|Marone|Bananenbaum|Feigenbaum|Mandelbaum|Pfirsichbaum|Aprikosenbaum|Quitte|Quittenbaum|Kokospalme|Dattelpalme'
    ),
    rareWords: w(
      'Ginkgo|Mammutbaum|Sequoia|Douglasie|Föhre|Latsche|Latschenkiefer|Zirbe|Zirbelkiefer|Weymouthskiefer|Hainbuche|Rotbuche|Blutbuche|Stieleiche|Traubeneiche|Korkeiche|Steineiche|Silberweide|Salweide|Kopfweide|Zitterpappel|Espe|Speierling|Elsbeere|Mehlbeere|Feldahorn|Bergahorn|Spitzahorn|Zuckerahorn|Kornelkirsche|Liguster|Stechpalme|Ilex|Berberitze|Felsenbirne|Kirschlorbeer|Hartriegel|Schneeball|Pfaffenhütchen|Ginster|Wacholder|Eukalyptus|Mangrove|Baobab|Affenbrotbaum'
    ),
    krillionWords: w(
      'Araukarie|Schmucktanne|Urweltmammutbaum|Sumpfzypresse|Hemlocktanne|Pinie|Schirmkiefer|Atlaszeder|Libanonzeder|Tulpenbaum|Trompetenbaum|Catalpa|Blauglockenbaum|Paulownia|Amberbaum|Judasbaum|Gleditschie|Schnurbaum|Götterbaum|Essigbaum|Perückenstrauch|Zierquitte|Mispel|Aronia|Goji|Maulbeerbaum|Johannisbrotbaum|Granatapfelbaum|Kaki|Avocadobaum|Mangobaum|Kakaobaum|Kaffeestrauch|Kautschukbaum|Teakbaum|Mahagoni|Ebenholz|Balsabaum|Sandholz|Sandelholz|Zimtbaum|Lorbeerbaum|Myrte|Drachenblutbaum|Banyan'
    ),
  },
  {
    id: 'pflanzen-garten',
    category: 'pflanzen',
    difficulty: 'schwer',
    promptText: 'Werkzeuge & Dinge für die Gartenarbeit',
    constraintHint: 'Gerät, Zubehör oder Material zum Gärtnern',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Schaufel', 'Gießkanne', 'Rasenmäher', 'Harke'],
    rareExamples: ['Vertikutierer', 'Pikierstab', 'Mulch', 'Komposter'],
    commonWords: w(
      'Schaufel|Spaten|Gießkanne|Rasenmäher|Harke|Rechen|Gartenschlauch|Schlauch|Blumentopf|Topf|Blumenerde|Erde|Samen|Saatgut|Schubkarre|Gartenschere|Schere|Handschuhe|Gartenhandschuhe|Eimer|Besen|Axt|Säge|Heckenschere|Gewächshaus|Beet|Hochbeet'
    ),
    mediumWords: w(
      'Dünger|Kompost|Komposter|Rasensprenger|Sprinkler|Regentonne|Blumenkasten|Pflanzkasten|Kelle|Pflanzkelle|Grubbe|Grubber|Hacke|Unkrautstecher|Fugenkratzer|Astschere|Rosenschere|Kettensäge|Laubbläser|Laubsauger|Laubbesen|Häcksler|Rasentrimmer|Trimmer|Motorsense|Sense|Sichel|Pflanzenstab|Rankhilfe|Rankgitter|Zaun|Gartenzaun|Pflanzschild|Etikett|Vlies|Unkrautvlies|Gartenstuhl|Kniekissen|Zerstäuber|Sprühflasche|Pumpe|Gartenpumpe'
    ),
    rareWords: w(
      'Vertikutierer|Mulch|Rindenmulch|Torf|Hornspäne|Blaukorn|Brennnesseljauche|Kalk|Rasenkalk|Sand|Kies|Blähton|Perlit|Drainage|Anzuchterde|Anzuchtschale|Saatband|Steckling|Blumenzwiebel|Zwiebelpflanzer|Grabegabel|Mistgabel|Forke|Pendelhacke|Jätehand|Wiedehopfhacke|Baumsäge|Bügelsäge|Veredelungsmesser|Okuliermesser|Gartenmesser|Gartenkralle|Erdbohrer|Pfahlramme|Rasenwalze|Streuwagen|Gartenspritze|Drucksprüher|Mähroboter|Frühbeet|Folientunnel|Tomatenhaus|Spalier|Draht|Bindedraht|Bast'
    ),
    krillionWords: w(
      'Pikierstab|Pikierholz|Pflanzholz|Sauzahn|Kultivator|Sternfräse|Handfräse|Bodenhacke|Motorhacke|Bodenfräse|Streusalz|Rasenkante|Mähkante|Beetumrandung|Wühlmausgitter|Schneckenzaun|Schneckenkragen|Schneckenkorn|Insektenhotel|Nützlingshotel|Gelbtafel|Leimring|Wundverschluss|Baumwachs|Wurzelvlies|Kokosfaser|Kokoserde|Substrat|Mykorrhiza|Pflanzenkohle|Terra Preta|Urgesteinsmehl|Pflanzenstärkungsmittel|Tropfbewässerung|Perlschlauch|Sickerleitung|Olla|Bewässerungskugel|Tensiometer|Bodenanalyse|pH-Tester|Erdsieb|Durchwurfsieb|Laubfangnetz|Schattiernetz|Jutesack'
    ),
  },

  // === HOBBYS & HANDWERK (3) ===
  {
    id: 'hobbies-freizeit',
    category: 'hobbies',
    difficulty: 'leicht',
    promptText: 'Beliebte Hobbys & Freizeitbeschäftigungen',
    constraintHint: 'Tätigkeit, die man in der Freizeit macht',
    mode: 'semantic',
    requireNoun: false,
    allowMultiWord: true,
    commonExamples: ['Lesen', 'Zeichnen', 'Kochen', 'Zocken'],
    rareExamples: ['Origami', 'Geocaching', 'Töpfern', 'Imkern'],
    commonWords: w(
      'Lesen|Malen|Zeichnen|Kochen|Backen|Zocken|Gaming|Fotografieren|Singen|Tanzen|Schwimmen|Joggen|Laufen|Radfahren|Wandern|Reisen|Basteln|Gärtnern|Angeln|Reiten|Stricken|Häkeln|Nähen|Schreiben|Puzzeln|Schach|Musik machen|Skaten|Surfen|Klettern|Yoga|Fitness|Sport|Shoppen|Camping|Zelten|Chillen|Serien schauen|Filme schauen'
    ),
    mediumWords: w(
      'Töpfern|Sticken|Weben|Schnitzen|Heimwerken|Schrauben|Programmieren|Coden|Modelbau|Modellbau|Lego|Sammeln|Briefmarken sammeln|Münzen sammeln|Brettspiele|Kartenspiele|Billard|Darts|Bowling|Kegeln|Minigolf|Golf|Tennis|Tischtennis|Badminton|Fußball|Basketball|Volleyball|Bogenschießen|Tauchen|Schnorcheln|Segeln|Kajak|Kanu|Stand-Up-Paddling|Skifahren|Snowboarden|Schlittschuhlaufen|Meditation|Meditieren|Schauspielern|Theater|Zaubern|Jonglieren|DJing|Beatboxing|Bier brauen|Vogelbeobachtung|Astronomie'
    ),
    rareWords: w(
      'Origami|Geocaching|Kalligrafie|Handlettering|Scrapbooking|Journaling|Bullet Journal|Aquarell|Ölmalerei|Acrylmalerei|Graffiti|Cosplay|LARP|Pen and Paper|Dungeons and Dragons|Tabletop|Escape Room|Airsoft|Paintball|Parkour|Bouldern|Slackline|Slacklining|Longboard|Einrad|Rhönrad|Drohnen fliegen|Imkern|Pilze sammeln|Bonsai|Aquaristik|Terraristik|Hundesport|Agility|Sondeln|Schatzsuche|Ahnenforschung|Genealogie|Kreuzworträtsel|Sudoku|Speedcubing|Zauberwürfel|Podcasten|Bloggen|Videoeditieren|Schmieden|Goldschmieden'
    ),
    krillionWords: w(
      'Makramee|Filzen|Nassfilzen|Nadelfilzen|Tufting|Quilten|Patchwork|Klöppeln|Spinnen|Färben|Batik|Siebdruck|Linoldruck|Radierung|Buchbinden|Brandmalerei|Pyrografie|Holzdrechseln|Drechseln|Restaurieren|Upcycling|Epoxidharz|Resin|Glasblasen|Tiffany|Mosaik|Perlenweben|Kerzen ziehen|Seife sieden|Fermentieren|Kombucha|Räuchern|Kaffee rösten|Sauerteig|Mykologie|Entomologie|Amateurfunk|Fossilien suchen|Mineralogie|Urban Exploring|Urbex|Plane Spotting|Trainspotting|Sternengucken|Astrophotografie|Astrofotografie|Bonsaizucht|Lockpicking'
    ),
  },
  {
    id: 'hobbies-werkzeug',
    category: 'hobbies',
    difficulty: 'mittel',
    promptText: 'Werkzeuge in der Werkstatt',
    constraintHint: 'Handwerkzeug oder Elektrowerkzeug',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Hammer', 'Schraubenzieher', 'Bohrmaschine', 'Zange'],
    rareExamples: ['Stichsäge', 'Schraubzwinge', 'Inbusschlüssel', 'Hobel'],
    commonWords: w(
      'Hammer|Schraubenzieher|Schraubendreher|Bohrmaschine|Akkuschrauber|Zange|Säge|Meterstab|Zollstock|Maßband|Wasserwaage|Schere|Messer|Axt|Beil|Schraubenschlüssel|Feile|Schleifpapier|Pinsel|Farbrolle|Klebeband|Heißklebepistole|Leiter'
    ),
    mediumWords: w(
      'Stichsäge|Kreissäge|Handsäge|Fuchsschwanz|Bügelsäge|Metallsäge|Kettensäge|Winkelschleifer|Flex|Schwingschleifer|Exzenterschleifer|Bandschleifer|Schleifmaschine|Schlagbohrmaschine|Bohrhammer|Kombizange|Kneifzange|Seitenschneider|Spitzzange|Wasserpumpenzange|Rohrzange|Rohrschneider|Inbusschlüssel|Maulschlüssel|Ringschlüssel|Ratsche|Knarre|Engländer|Nuss|Steckschlüssel|Schraubzwinge|Schraubstock|Amboss|Meißel|Stemmeisen|Hobel|Raspel|Cutter|Cuttermesser|Teppichmesser|Spachtel|Kelle|Lötkolben|Tacker|Tackern|Multimeter|Prüfer|Phasenprüfer'
    ),
    rareWords: w(
      'Oberfräse|Tischkreissäge|Kappsäge|Gehrungssäge|Dekupiersäge|Bandsäge|Säbelsäge|Japansäge|Laubsäge|Schwingsäge|Multitool|Oszillierer|Dremel|Elektrohobel|Dickenhobel|Abrichte|Schlagschrauber|Trockenbauschrauber|Heißluftpistole|Schweißgerät|Schweißbrenner|Bunsenbrenner|Lötstation|Abisolierzange|Crimpzange|Gripzange|Lochzange|Nietenzange|Popnietenzange|Seegerringzange|Drehmomentschlüssel|Torx|Bolzenschneider|Blechschere|Glasschneider|Fliesenschneider|Kartuschenpresse|Silikonpistole|Körner|Durchschlag|Splintentreiber|Senker|Stufenbohrer|Forstnerbohrer|Lochsäge|Gummihammer|Schonhammer|Vorschlaghammer|Latthammer|Schlosserhammer|Fäustel'
    ),
    krillionWords: w(
      'Schieblehre|Messschieber|Mikrometer|Bügelmessschraube|Winkelmesser|Schmiege|Anschlagwinkel|Streicher|Streichmaß|Schlagschnur|Lot|Senklot|Kreuzlinienlaser|Laserentfernungsmesser|Leitungssucher|Ortungsgerät|Nusskasten|Gewindeschneider|Gewindebohrer|Schneideisen|Reibahle|Ziehklinge|Schweifhobel|Simshobel|Nuthobel|Putzhobel|Raubank|Stechbeitel|Hohlbeitel|Lochbeitel|Beitel|Klopfholz|Klöpfel|Schreinerklüpfel|Gehrungslade|Flachdübelfräse|Lamellofräse|Drehbank|Drechselbank|Ständerbohrmaschine|Säulenbohrmaschine|Kompressor|Druckluftpistole|Nagelpistole|Druckluftnagler|Farbsprühsystem|Poliermaschine|Rührwerk|Mörtelrührer|Abzieher|Montiereisen|Brecheisen|Kuhfuß|Nageleisen'
    ),
  },
  {
    id: 'hobbies-handarbeit',
    category: 'hobbies',
    difficulty: 'schwer',
    promptText: 'Dinge zum Nähen, Stricken & Basteln',
    constraintHint: 'Material, Werkzeug oder Begriff aus Handarbeit & DIY',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Nadel', 'Faden', 'Wolle', 'Stoff'],
    rareExamples: ['Nadelkissen', 'Nahttrenner', 'Vlieseline', 'Overlock'],
    commonWords: w(
      'Nadel|Nähnadel|Faden|Garn|Wolle|Stoff|Schere|Knopf|Reißverschluss|Kleber|Klebstoff|Papier|Pappe|Karton|Stift|Filzstift|Buntstift|Farbe|Pinsel|Glitzer|Perle|Perlen|Band|Schnur|Nähmaschine|Stricknadel|Häkelnadel|Filz|Watte|Gummi'
    ),
    mediumWords: w(
      'Stecknadel|Sicherheitsnadel|Stopfnadel|Fingerhut|Nadelkissen|Maßband|Schneiderkreide|Stoffschere|Zackenschere|Nahttrenner|Nähgarn|Stickgarn|Wollknäuel|Knäuel|Spule|Unterfaden|Oberfaden|Schnittmuster|Saum|Naht|Stich|Masche|Flicken|Patch|Druckknopf|Klettverschluss|Gummiband|Spitze|Tüll|Satin|Seide|Baumwolle|Leinen|Jersey|Fleece|Leder|Kunstleder|Kordel|Schleife|Geschenkband|Kreppband|Washi Tape|Tonpapier|Krepppapier|Transparentpapier|Moosgummi|Pfeifenreiniger|Wackelaugen|Heißkleber|Bastelkleber|Knete|Fimo|Ton|Holzleim|Lack|Acrylfarbe|Wasserfarbe|Stempel|Stempelkissen|Locher'
    ),
    rareWords: w(
      'Overlock|Vlieseline|Bügelvlies|Einlage|Schrägband|Paspel|Borte|Rüsche|Öse|Niete|Haken|Karabiner|D-Ring|Gurtband|Kordelstopper|Stoffklammern|Wonderclips|Rollschneider|Schneidematte|Patchworklineal|Kopierpapier|Schneiderpuppe|Bügeleisen|Stickrahmen|Stramin|Aida|Rundstricknadel|Nadelspiel|Maschenmarkierer|Reihenzähler|Zopfnadel|Wollwickler|Haspel|Webrahmen|Webstuhl|Schiffchen|Filznadel|Füllwatte|Märchenwolle|Mohair|Kaschmir|Merino|Alpaka|Viskose|Polyester|Tweed|Cord|Samt|Chiffon|Organza|Canvas|Musselin|Denim|Jeansstoff|Popeline|Frottee|Bündchen|Bündchenstoff'
    ),
    krillionWords: w(
      'Coverlock|Zwillingsnadel|Jerseynadel|Ledernadel|Einfädler|Ahle|Prickelnadel|Kopierstift|Kopierrädchen|Schneiderwinkel|Kurvenlineal|Kantenformer|Wendehilfe|Wendestab|Knopflochfuß|Reißverschlussfuß|Nahtzugabe|Fadenlauf|Stoffbruch|Webkante|Abnäher|Beleg|Kellerfalte|Quetschfalte|Heftstich|Steppstich|Zickzackstich|Blindstich|Kettstich|Kreuzstich|Plattstich|Knopflochstich|Überwendlichstich|Matratzenstich|Schlingstich|Luftmasche|Kettmasche|Feste Masche|Stäbchen|Umschlag|Anschlag|Abketten|Bündchenmuster|Rippenmuster|Perlmuster|Zopfmuster|Jacquard|Intarsie|Brioche|Patentmuster|Serviettentechnik|Decoupage|Embossing|Plotter|Transferfolie|Flexfolie|Flockfolie|Linolplatte|Hohleisen|Gipsbinde|Pappmaché|Kaltporzellan|Gießharz'
    ),
  },

  // === GEFÜHLE & CHARAKTER (3) ===
  {
    id: 'psychologie-gefuehle',
    category: 'psychologie',
    difficulty: 'leicht',
    promptText: 'Gefühle & Emotionen',
    constraintHint: 'Was ein Mensch fühlen oder empfinden kann',
    mode: 'semantic',
    requireNoun: true,
    commonExamples: ['Freude', 'Angst', 'Wut', 'Liebe'],
    rareExamples: ['Nostalgie', 'Euphorie', 'Melancholie', 'Schadenfreude'],
    commonWords: w(
      'Freude|Angst|Wut|Liebe|Trauer|Traurigkeit|Glück|Hass|Ärger|Neid|Eifersucht|Stolz|Scham|Schuld|Ekel|Hoffnung|Überraschung|Langeweile|Einsamkeit|Stress|Ruhe|Zufriedenheit|Vertrauen|Sorge|Panik|Enttäuschung|Sehnsucht|Dankbarkeit|Mitleid|Hunger|Müdigkeit|Nervosität'
    ),
    mediumWords: w(
      'Begeisterung|Faszination|Neugier|Erleichterung|Zorn|Empörung|Frust|Frustration|Verzweiflung|Kummer|Heimweh|Fernweh|Nostalgie|Euphorie|Melancholie|Schadenfreude|Bewunderung|Ehrfurcht|Respekt|Zuneigung|Geborgenheit|Wärme|Verliebtheit|Leidenschaft|Mitgefühl|Empathie|Sympathie|Antipathie|Misstrauen|Zweifel|Unsicherheit|Skepsis|Verwirrung|Ungeduld|Unruhe|Anspannung|Gelassenheit|Gleichgültigkeit|Furcht|Schrecken|Entsetzen|Grusel|Reue|Verlegenheit|Peinlichkeit|Demut|Gier|Hohn|Spott|Verachtung|Ohnmacht|Hilflosigkeit|Zuversicht|Optimismus'
    ),
    rareWords: w(
      'Ekstase|Seligkeit|Glückseligkeit|Wonne|Heiterkeit|Ausgelassenheit|Übermut|Tatendrang|Eifer|Ehrgeiz|Erwartung|Vorfreude|Rührung|Ergriffenheit|Wehmut|Schwermut|Trübsal|Beklemmung|Bangigkeit|Lampenfieber|Resignation|Apathie|Lethargie|Erschöpfung|Überforderung|Abneigung|Widerwille|Abscheu|Groll|Rache|Rachsucht|Missgunst|Bitterkeit|Verbitterung|Grimm|Raserei|Tobsucht|Unglaube|Befremden|Fremdscham|Selbstmitleid|Schamgefühl|Genugtuung|Triumph|Hochmut|Überlegenheit|Minderwertigkeit|Schüchternheit|Scheu|Zärtlichkeit|Hingabe|Eintracht|Harmonie|Trost|Gleichmut|Seelenfrieden'
    ),
    krillionWords: w(
      'Ambivalenz|Weltschmerz|Sonder|Anhedonie|Dysphorie|Katharsis|Serenität|Ataraxie|Equanimität|Inbrunst|Verzückung|Taumel|Fassungslosigkeit|Bestürzung|Betroffenheit|Consternation|Reverenz|Pietät|Argwohn|Verdrossenheit|Missmut|Unmut|Larmoyanz|Gram|Leid|Pein|Qual|Härm|Verzagtheit|Kleinmut|Zaghaftigkeit|Mutlosigkeit|Entfremdung|Dissoziation|Kälte|Herzenswärme|Rührungstränen|Altruismus|Gönnen|Lust|Wollust|Begehren|Brünstigkeit|Entrückung|Andacht|Schauer|Schauder|Grauen|Grausen|Entzücken|Jubel|Frohsinn|Missbehagen|Unbehagen|Behagen|Behaglichkeit|Wohlgefühl|Dissonanz'
    ),
  },
  {
    id: 'psychologie-charakter',
    category: 'psychologie',
    difficulty: 'mittel',
    promptText: 'Charaktereigenschaften',
    constraintHint: 'Adjektiv oder Nomen für die Persönlichkeit',
    mode: 'semantic',
    requireNoun: false,
    commonExamples: ['ehrlich', 'lustig', 'mutig', 'geduldig'],
    rareExamples: ['empathisch', 'pragmatisch', 'stoisch', 'impulsiv'],
    commonWords: w(
      'ehrlich|nett|freundlich|lustig|humorvoll|mutig|frech|faul|fleißig|schlau|klug|dumm|intelligent|kreativ|lieb|böse|gemein|streng|ruhig|laut|schüchtern|offen|treu|loyal|hilfsbereit|geduldig|ungeduldig|pünktlich|ordentlich|chaotisch|neugierig|stolz|arrogant|eingebildet|egoistisch|geizig|großzügig|stark|schwach|sensibel|empfindlich|höflich|unhöflich|respektvoll|zuverlässig|spontan|vorsichtig|ängstlich|optimistisch|pessimistisch|ehrlichkeit|mut|geduld|treue'
    ),
    mediumWords: w(
      'empathisch|einfühlsam|mitfühlend|sympathisch|charismatisch|charmant|zielstrebig|ehrgeizig|diszipliniert|verantwortungsbewusst|selbstbewusst|selbstsicher|unsicher|bescheiden|demütig|aufrichtig|vertrauenswürdig|tolerant|weltoffen|vorurteilsfrei|fair|gerecht|ungerecht|dankbar|undankbar|aufmerksam|achtsam|rücksichtsvoll|rücksichtslos|eifersüchtig|neidisch|nachtragend|stur|dickköpfig|eigensinnig|flexibel|anpassungsfähig|kompromissbereit|konsequent|entschlossen|unentschlossen|organisiert|strukturiert|perfektionistisch|pedantisch|sorgfältig|schlampig|verpeilt|vergesslich|zerstreut|tollpatschig|naiv|gutgläubig|misstrauisch|skeptisch|kritisch|analytisch|logisch|vernünftig|albern|verspielt|ernst|seriös|gelassen|entspannt|gestresst|nervös|hektisch|aggressiv|jähzornig|impulsiv|emotional|kühl|sachlich|direkt|schüchternheit|extrovertiert|introvertiert|gesellig|zurückhaltend|diplomatisch|schlagfertig|witzig|ironisch|sarkastisch|zynisch|romantisch|leidenschaftlich|abenteuerlustig'
    ),
    rareWords: w(
      'pragmatisch|idealistisch|realistisch|authentisch|integre|integer|standhaft|belastbar|resilient|ausdauernd|beharrlich|hartnäckig|unerbittlich|gnadenlos|barmherzig|großherzig|warmherzig|kaltherzig|engherzig|kleinlich|pingelig|akribisch|gewissenhaft|pflichtbewusst|akurat|akkurat|methodisch|systematisch|reflektiert|selbstkritisch|weise|besonnen|bedacht|umsichtig|vorausschauend|weitsichtig|kurzsichtig|leichtsinnig|waghalsig|tollkühn|feige|zaghaft|zögerlich|temperamentvoll|aufbrausend|cholerisch|melancholisch|sanguinisch|phlegmatisch|stoisch|beherrscht|kontrolliert|diszipliniert|überheblich|hochnäsig|snobistisch|eitel|narzisstisch|manipulativ|berechnend|hinterhältig|scheinheilig|verlogen|unaufrichtig|heuchlerisch|streitsüchtig|rechthaberisch|dominant|herrisch|autoritär|nachgiebig|unterwürfig|harmoniesüchtig|konfliktscheu|exzentrisch|eigenwillig|skurril|unkonventionell|rebellisch|eigennützig|selbstlos|altruistisch|aufopfernd|verschwiegen|diskret|geschwätzig|redselig|neidlos|wankelmütig|sprunghaft|launisch|grüblerisch|tiefgründig|oberflächlich|nüchtern|strebsam|geschäftstüchtig|erfinderisch|einfallsreich|fantasievoll|bodenständig|gesittet|tugendhaft|wahrheitsliebend'
    ),
    krillionWords: w(
      'ambivalent|machiavellistisch|misanthropisch|philanthropisch|megalomanisch|hypochondrisch|kompulsiv|obsessiv|nonchalant|eloquent|renitent|renitenz|obstinat|querulant|dogmatisch|fanatisch|indifferent|apathisch|indolent|lethargisch|larmoyant|devot|servil|submissiv|prätentiös|affektiert|blasiert|kapriziös|kokett|galant|kavalierhaft|gönnerhaft|herablassend|infantil|pueril|senil|brüsk|schroff|unwirsch|grantig|griesgrämig|mürrisch|verbiestert|verbissen|verkniffen|bieder|spießig|kleinbürgerlich|bigott|prüde|frivol|sittenlos|dekadent|hedonistisch|asketisch|frugal|spartanisch|magnanim|generös|knauserig|filzig|raffgierig|habsüchtig|unbestechlich|untadelig|makellos|tadelnswert|loyalität|souverän|autark|subversiv|iconoklastisch|visionär|charisma|scharfsinnig|spitzfindig|verschmitzt|schelmisch|arglos|bieder|treudoof|unbedarft|unbeirrbar|unerschütterlich|wagemutig|verwegen'
    ),
  },
  {
    id: 'psychologie-phaenomene',
    category: 'psychologie',
    difficulty: 'schwer',
    promptText: 'Psychologische Effekte, Begriffe & Phänomene',
    constraintHint: 'Fachbegriff aus Psychologie, Gehirn oder Verhalten',
    mode: 'semantic',
    requireNoun: false,
    allowMultiWord: true,
    commonExamples: ['Trauma', 'Stress', 'Burnout', 'Placebo'],
    rareExamples: ['Gaslighting', 'Déjà-vu', 'Dunning-Kruger', 'Kognitive Dissonanz'],
    commonWords: w(
      'Trauma|Stress|Burnout|Depression|Phobie|Placebo|Hypnose|Traum|Albtraum|Alptraum|Gedächtnis|Erinnerung|Bewusstsein|Unterbewusstsein|Instinkt|Reflex|Sucht|Angststörung|Panikattacke|Therapie|Psychotherapie|Intelligenz|IQ|Persönlichkeit|Motivation|Gewohnheit|Vorurteil|Klischee|Manipulation|Mobbing|Ego|Narzissmus'
    ),
    mediumWords: w(
      'Placebo-Effekt|Placeboeffekt|Nocebo|Déjà-vu|Dejavu|Gaslighting|Stockholm-Syndrom|Impostor-Syndrom|Hochstapler-Syndrom|Halo-Effekt|Dunning-Kruger|Dunning-Kruger-Effekt|Bystander-Effekt|Zuschauereffekt|Gruppenzwang|Konformität|Konditionierung|Belohnung|Dopamin|Adrenalin|Serotonin|Cortisol|Oxytocin|Endorphin|Verdrängung|Projektion|Trotz|Trotzphase|Empathie|Resilienz|Achtsamkeit|Flow|ADHS|Autismus|Schizophrenie|Zwangsstörung|Schlafparalyse|Klartraum|Luzides Träumen|Amnesie|Blackout|Demenz|Psychose|Neurose|Komplex|Minderwertigkeitskomplex|Ödipuskomplex|Self-Fulfilling Prophecy|Selbsterfüllende Prophezeiung|Lampenfieber|Perfektionismus|Prokrastination|Aufschieberitis|Midlife-Crisis|Psychopathie|Soziopathie|Bindung|Urvertrauen|Wahrnehmung|Täuschung|Optische Täuschung|Fata Morgana'
    ),
    rareWords: w(
      'Kognitive Dissonanz|Bestätigungsfehler|Confirmation Bias|Ankereffekt|Anchoring|Framing|Framing-Effekt|Priming|Barnum-Effekt|Forer-Effekt|Pygmalion-Effekt|Rosenthal-Effekt|Hawthorne-Effekt|Zeigarnik-Effekt|Spotlight-Effekt|Ikea-Effekt|Verlustaversion|Loss Aversion|Sunk Cost Fallacy|Survivorship Bias|Rückschaufehler|Hindsight Bias|Attributionsfehler|Fundamentaler Attributionsfehler|Reaktanz|Psychologische Reaktanz|Erlernte Hilflosigkeit|Pavlover Hund|Pawlowscher Hund|Klassische Konditionierung|Operante Konditionierung|Modelllernen|Spiegelneuronen|Neuroplastizität|Kognition|Metakognition|Intuition|Heuristik|Verfügbarkeitsheuristik|Archetyp|Über-Ich|Libido|Katharsis|Sublimierung|Rationalisierung|Dissoziation|Depersonalisation|Derealisation|Flashback|Trigger|PTBS|Borderline|Bipolare Störung|Manie|Hypomanie|Hypochondrie|Agoraphobie|Klaustrophobie|Arachnophobie|Trypophobie|Synästhesie|Prosopagnosie|Pareidolie|Streisand-Effekt|Werther-Effekt|Mandela-Effekt|Uncanny Valley'
    ),
    krillionWords: w(
      'Jamais-vu|Presque-vu|Tetrachromasie|Aphantasie|Hyperphantasie|Anhedonie|Alexithymie|Anosognosie|Capgras-Syndrom|Cotard-Syndrom|Fregoli-Syndrom|Münchhausen-Syndrom|Ganser-Syndrom|Korsakow-Syndrom|Savant-Syndrom|Tourette-Syndrom|Asperger|Misophonie|Somnambulismus|Narkolepsie|Insomnie|Parasomnie|REM-Schlaf|Zirkadianer Rhythmus|Homeostase|Homöostase|Allostase|Amygdala|Hippocampus|Präfrontaler Kortex|Limbisches System|Aphasie|Broca-Aphasie|Wernicke-Aphasie|Neglect|Blindsicht|Phantomglied|Phantomschmerz|Gummihand-Illusion|Stroop-Effekt|Stroop-Test|McGurk-Effekt|Cocktailparty-Effekt|Inattentional Blindness|Change Blindness|Kulechow-Effekt|Mere-Exposure-Effekt|Pratfall-Effekt|Ben-Franklin-Effekt|Door-in-the-Face|Foot-in-the-Door|Milgram-Experiment|Stanford-Prison-Experiment|Marshmallow-Test|Asch-Experiment|Harlow-Experiment|Bobo-Doll|Doppelbindung|Double Bind|Transaktionsanalyse|Gestaltpsychologie|Behaviorismus|Psychoanalyse|Tiefenpsychologie|Triebtheorie|Bedürfnispyramide|Maslow|Big Five|Ozean-Modell|Rorschach|Rorschachtest|Psychosomatik|Somatisierung|Konversionsstörung|Konfabulation|Kryptomnesie|False Memory'
    ),
  },
];
