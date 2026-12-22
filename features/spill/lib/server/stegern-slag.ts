// The kinds of thing 6/7-Stegern has a reserve of names for: which prompts ask for one, how its names are shortened, and
// when a name is well known. The names are in data/stegern-reserve/<data>.json (scripts/stegern-reserve-hent.mjs) and
// reach the server through the key shards (stegern-reserve-bygg.ts).
//
// To add one: its source in the script, an entry last in SLAG, and its file in stegern-reserve-bygg.ts. A narrow prompt
// ("Nevn en elv i Amerika") is an entry of its own that shares the file and takes only the rows with its tag (`krav`).

export type Slag = {
  id: string
  /** The file its names are in, when not named after `id`. */
  data?: string
  /** Only the rows with one of these tags: what a narrow prompt asks for. */
  krav?: string[]
  /** The prompts that ask for exactly this. A narrower one ("Nevn en flyplass i Norge") needs an entry of its own. */
  passer: RegExp
  /** Short forms of a name ("Bodø lufthavn" → "Bodø"), for the reserve and the prompt's own list. */
  kort?: (navn: string) => string[]
  /** Short forms only for the reserve, and only where the bank has nothing else by the name: "Brann" is a club, not Brann stadion. */
  kortBareReserve?: true
  /** Short forms that count although the bank has them for something else: "Hermetikkmuseet" is also a sight in Stavanger. */
  trygg?: RegExp
  /** One-word other names count too although the bank has them for something else ("Whitney"), but no everyday words. */
  kallenavn?: true
  /**
   * The short form is a last name: only of the name shown (Trine Hattestad is not "Solberg"), and where the bank has
   * something else by it ("Bergen"), only of someone well known.
   */
  etternavn?: true
  /** Whether there are names in data/stegern-reserve/. Without them only short forms of the list's own names count. */
  reserve: boolean
  /**
   * From how many Wikipedias a thing is tier 3 and tier 4: about what the hand-written answers of those tiers have. The
   * rest is Unikum, but only where the bank mentions it nowhere else (see `nivaaFor`). `null` where Wikipedia says little
   * about how known a name is in Norway: then nothing is rarer than tier 4.
   */
  nivaa: { snedig: number; sjelden: number | null }
  /** From how many Wikipedias a thing is also known by an everyday word ("Golf", but no stadium called "tribune"). */
  hverdagsord: number
  /** The fewest letters or digits of a name (3 when left out). */
  minst?: number
  /** Names that never name one of these ("Volvo" is a make, not a model). */
  ikkeNavn?: RegExp
  /** Words for the kind itself and its parts, which are no answer and no typo of one ("tribune" is not Faxetribunen). */
  aldri?: RegExp
  /** A country's name is no answer unless a list has it: the Jordan is a river, but nobody means the Usa. */
  ikkeLand?: true
  /** Only Norwegian names count, for prompts about how a word is written ("et dyr som begynner på S"). */
  bareNorsk?: true
  /** Rows in the data that are no answer here, by the name shown. */
  ikke?: string[]
}

/** `navn` without what `re` matches, when that leaves something else. */
function uten(navn: string, re: RegExp) {
  const k = navn.replace(re, " ").replace(/\s+/g, " ").replace(/^[\s,–/-]+|[\s,–/-]+$/g, "")
  return k && k !== navn ? [k] : []
}

const FLYPLASS = /(?<![\p{L}])(?:internasjonale?|international|regionale?|lufthavnen|lufthavn|flyplassen|flyplass|flygplats|airport|aerodrome|airfield|air base)(?![\p{L}])/giu
const flyplass = (navn: string) => uten(navn, FLYPLASS)

// Car makes. With a model name after them they can be left out; alone they are no model.
const MERKER =
  "Abarth|AC|Acura|Alfa Romeo|Alpine|Aston Martin|Audi|Austin-Healey|Austin|Bentley|BMW|Bugatti|Buick|BYD|Cadillac|Chery|Chevrolet|Chrysler|Citroën|Citroen|Cupra|Dacia|Daewoo|Daihatsu|Daimler|Datsun|DeSoto|Dodge|DS|Eagle|Ferrari|Fiat|Fisker|Ford|Geely|Genesis|GMC|Hillman|Holden|Honda|Hongqi|Hummer|Hyundai|Infiniti|Isuzu|Jaguar|Jeep|Kia|Koenigsegg|Lada|Lamborghini|Lancia|Land Rover|Lexus|Lincoln|Lotus|Lucid|Lynk & Co|Maserati|Maybach|Mazda|McLaren|Mercedes-AMG|Mercedes-Benz|Mercedes|Mercury|MG|MINI|Mini|Mitsubishi|Morgan|Morris|NIO|Nissan|Oldsmobile|Opel|Packard|Pagani|Peugeot|Plymouth|Polestar|Pontiac|Porsche|Ram|Renault|Rivian|Rolls-Royce|Rover|Saab|Saturn|Scion|Seat|SEAT|Škoda|Skoda|Smart|SsangYong|Studebaker|Subaru|Suzuki|Talbot|Tata|Tesla|Think|Toyota|Triumph|Vauxhall|Volkswagen|Volvo|VW|Xiaomi|XPeng|Xpeng|Zeekr"
const MERKE = new RegExp(`^(?:${MERKER})(?=[\\s-])`, "u")

/** A last name on its own (four letters or more), and with what belongs to it ("van der Poel"). Michiko av Japan has none. */
const etternavn = (navn: string) =>
  /\s/.test(navn) && !/ (?:av|of) /.test(navn) ? [navn.split(/\s+/).pop()!, ...(navn.match(/(?<=\s)(?:van|von|de|del|della|di|da|dos|du|la|le|el|al|ter|ten|af|mac|st\.?)\s.+$/iu) ?? [])].filter((x) => x.length >= 4) : []

// "flyplass" is not Kjeller flyplass.
const BARE_FLYPLASS = /^(?:flyplass|flyplassen|lufthavn|lufthavnen|airport|terminal|terminalen)$/

/** "Heimdal" and "Heimdalen" are both said of a valley. */
const dal = (navn: string) => (/dal$/.test(navn) ? [`${navn}en`] : /dalen$/.test(navn) ? [navn.slice(0, -2)] : [])

const STADION = /(?<![\p{L}])(?:stadion|stadium|stadio|estadio|estádio|stade|arena)(?![\p{L}])/giu

const utenThe = (n: string) => uten(n, /^the /i)

// Clubs by their town or nickname alone ("St. Pauli", "Nürnberg"): without FC, 1., 04 and the like.
const KLUBB =
  /(?<![\p{L}\d])(?:1\.|\d{2,4}|e\.? ?V\.?|[AFSBKCRUVD]{1,3}C|C[ADFP]|[RUS]D|[ASUBFKRV][SKVC]|RCDE?|S\.?[SPV]\.?|SpVgg|SSV|TSV|TSG|VfB|VfL|VfR|FSV|MSV|SSC|SSD|KAA|KRC|RSCA?|KVC?|ASD|UE|Calcio|FCO?|Football Club|Fußballclub)(?![\p{L}\d])/gu
// "Ayr" is Ayr United, "Murcia" Real Murcia.
const KLUBBNAVN = /(?<![\p{L}\d])(?:United|City|Athletic|Rovers|Real|Racing Club de|Racing|Sporting|Recreativo de|Recreativo|Deportivo|Virtus|Hellas|Rot-Weiss|Rot-Weiß|Oud-Heverlee|OH)(?![\p{L}\d])/gu
const klubb = (n: string) => {
  const korte = uten(n, KLUBB)
  return [...korte, ...[n, ...korte].flatMap((x) => uten(x, KLUBBNAVN)).flatMap((x) => [x, ...uten(x, KLUBB)])]
}

/** "Drammenselva", "Drammenselven" and "Drammenselv" are one river. */
const elv = (n: string) => [...uten(n, /(?<![\p{L}])(?:river|elven|elva|río|rio|rivière)(?![\p{L}])/giu), ...(/.elv(?:a|en)?$/.test(n) ? ["elv", "elva", "elven"].map((x) => n.replace(/elv(?:a|en)?$/, x)).filter((x) => x !== n) : [])]

const FLYPRODUSENT =
  "Aérospatiale|Aero|Aermacchi|Airbus Helicopters|Airbus|Antonov|ATR|Avro|BAC|BAE Systems|BAE|Beechcraft|Bell|Beriev|Blohm & Voss|Boeing|Bombardier|Breguet|Bristol|British Aerospace|CASA|Canadair|Cessna|Cirrus|Comac|Consolidated|Convair|Curtiss|Dassault|De Havilland Canada|De Havilland|de Havilland Canada|de Havilland|Diamond|Dornier|Douglas|Embraer|English Electric|Eurocopter|Eurofighter|Fairchild|Fairey|Fiat|Fieseler|Focke-Wulf|Fokker|General Dynamics|Gloster|Grumman|Gulfstream|Handley Page|Hawker Siddeley|Hawker|Heinkel|Hughes|Iljusjin|Ilyushin|Junkers|Kamov|Kaman|Lavotsjkin|Learjet|Lockheed Martin|Lockheed|Martin|McDonnell Douglas|McDonnell|Messerschmitt|Mikojan-Gurevitsj|Mikoyan|Mil|Kawasaki|Mitsubishi|Nakajima|Noorduyn|NH Industries|North American|Northrop Grumman|Northrop|Panavia|Pilatus|Piper|Republic|Robinson|Rockwell|Saab|SAAB|Savoia-Marchetti|Short|Sikorsky|Sud Aviation|Suhkoj|Sukhoj|Sukhoi|Supermarine|Tupolev|Vickers|Vought|Westland|Yakovlev|Jakovlev"
const PRODUSENT = new RegExp(`^(?:${FLYPRODUSENT})(?=[\\s-])`, "u")

/** "787 Dreamliner", "787" and "Dreamliner" for Boeing 787 Dreamliner. */
function flynavn(n: string) {
  const [navn] = uten(n, PRODUSENT)
  const [, kode, resten] = (navn ?? n).match(/^((?:[A-Z]{1,3}[-/ ]?)*\d+[A-Z]*)\s+(\p{Lu}\p{L}{3,}.*)$/u) ?? []
  return [navn, kode, resten].filter((x) => x)
}

/** "Titanic" for RMS «Titanic». */
const skip = (n: string) => uten(n, /^(?:[MSDRT]\/?[STKFVY]|M\/[SFTY]|MV|MF|HMS|HMCS|HMAS|HNLMS|HNoMS|KNM|USS|USCGC|RMS|RRS|RV|SMS|S\/Y|M\/Y|D\/S|INS|ORP|TCG|KRI|ARA|HDMS|HSwMS|ARM|USNS|LNG|MSC(?= ))\s+/u)

/** The place names of a district (Kartverket). How well known is their importance, 1 to 13: a village is 8 or more, a farm 5 or 7. */
const sted = (id: string, passer: RegExp): Slag => ({ id: `sted-${id}`, data: "norsk-sted", krav: [id], passer, reserve: true, nivaa: { snedig: 9, sjelden: null }, hverdagsord: 8 })

/** People: found by their last name too. */
const person = (id: string, passer: RegExp, snedig: number, sjelden: number): Slag => ({ id, passer, kort: etternavn, etternavn: true, reserve: true, nivaa: { snedig, sjelden }, hverdagsord: snedig })

/** One of these words on its own, for `uten`. */
const ord = (o: string) => new RegExp(`(?<![\\p{L}])(?:${o})(?![\\p{L}])`, "giu")
/** "Stedelijk" for Stedelijk Museum Amsterdam, "Hermetikkmuseet" for Norsk hermetikkmuseum. */
function museum(n: string) {
  const [egen] = n.match(/^(?:Norsk|Norges|Det norske|Statens|Nasjonalt)\s(.+)$/i)?.slice(1) ?? []
  return [
    ...uten(n, ord("museum|museet|museene|museer|musée|museo|museu|gallery|galleri|galleriet|galleria|national museum of|museum of|the")),
    ...(n.match(/^(.{3,}?)\smuseum\b/i)?.slice(1) ?? []),
    ...[n, egen].filter((x) => x && /muse(?:um|et)$/.test(x)).map((x) => x!.replace(/muse(?:um|et)$/, (m) => (m === "museum" ? "museet" : "museum"))),
    ...(egen ? [egen] : []),
  ]
}
/** "Lake Victoria" is said as "Victoria", "Loch Ness" as "Ness". */
const innsjo = (n: string) => uten(n, ord("lake|lago di|lago de|lago|lac de|lac du|lac|loch|lough|laguna|see|the"))
const elveslag = (id: string, krav: string, passer: RegExp): Omit<Slag, "nivaa"> => ({ id, data: "elv", krav: [krav], passer, kort: elv, aldri: /^(?:elv|elva|elven|bekk|river)$/, ikkeLand: true, reserve: true, hverdagsord: 25 })
const fotballklubb = (id: string, krav: string[], passer: RegExp): Slag => ({ id: `klubb-${id}`, data: "fotballklubb", krav, passer, kort: klubb, aldri: /^(?:klubb|klubben|fotballklubb|fotball|hamburger|munchen|munich)$/, reserve: true, nivaa: { snedig: 45, sjelden: 22 }, hverdagsord: 200 })
const severdighet = (by: string, passer: RegExp, snedig: number, sjelden: number | null): Slag => ({ id: `severdighet-${by}`, data: "severdighet", krav: [by], passer, kort: utenThe, kallenavn: true, aldri: /^(?:museum|kirke|park|slott|bygning|statue|bro|torg)$/, reserve: true, nivaa: { snedig, sjelden }, hverdagsord: 25 })

/** Animals of a group, and those that begin with a letter. */
const dyr = (bokstav: string, gruppe: string, passer: RegExp): Slag => ({
  id: bokstav ? `${gruppe}-${bokstav}` : gruppe,
  data: "dyr",
  krav: [gruppe],
  passer,
  // The articles on families and genera: "Spover" for a spove, "Stinkdyrfamilien".
  kort: (n) => [...(/familien$/i.test(n) ? [n.replace(/familien$/i, "")] : []), ...(/er$/.test(n) ? [n.slice(0, -1)] : [])],
  // Genera named after places.
  ikke: ["Srilanka", "Suzuka"],
  ...(bokstav && { ikkeNavn: new RegExp(`^(?!${bokstav})`, "iu"), bareNorsk: true as const }),
  reserve: true,
  nivaa: { snedig: 60, sjelden: 25 },
  hverdagsord: 0,
})

/** The place in this list is the kind's number in the shards. */
export const SLAG: readonly Slag[] = [
  { id: "flyplass", passer: /^Nevn en (?:kjent )?flyplass$/, kort: flyplass, aldri: BARE_FLYPLASS, reserve: true, nivaa: { snedig: 54, sjelden: 22 }, hverdagsord: 25 },
  { id: "norsk-flyplass", passer: /^Nevn en (?:norsk flyplass|flyplass i Norge)$/, kort: flyplass, aldri: BARE_FLYPLASS, reserve: false, nivaa: { snedig: 54, sjelden: 22 }, hverdagsord: 25 },
  {
    id: "stadion",
    passer: /^Nevn (?:et kjent stadion|en kjent idrettsarena eller stadion)$/,
    kort: (n) => uten(n, STADION),
    kortBareReserve: true,
    aldri: /^(?:tribunen?|stadion|stadionet|stadium|motor|bane|banen)$/,
    reserve: true,
    nivaa: { snedig: 38, sjelden: 20 },
    hverdagsord: 25,
  },
  {
    id: "bilmodell",
    passer: /^Nevn en (?:kjent )?bilmodell$/,
    kort: (n) => uten(n, MERKE),
    reserve: true,
    nivaa: { snedig: 20, sjelden: 6 },
    hverdagsord: 25,
    minst: 2,
    ikkeNavn: new RegExp(`^(?:${MERKER}|KTM|MAZ|Itala|OSCA|AM General|.*\\b(?:motor|motors|corporation|company|automobiles?|cars|vehicles|auto|groupe|works|Personvagnar))$`, "iu"),
  },
  {
    id: "norsk-fotballspiller",
    passer: /^Nevn en (?:kjent )?norsk fotballspiller(?:, nå eller før)?$/,
    kort: etternavn,
    reserve: true,
    nivaa: { snedig: 25, sjelden: 11 },
    hverdagsord: 25,
  },
  {
    id: "svensk-artist",
    passer: /^Nevn en svensk artist eller et svensk band$/,
    kort: (n) => uten(n, /^the /i),
    reserve: true,
    nivaa: { snedig: 30, sjelden: 11 },
    hverdagsord: 5,
  },
  {
    id: "norsk-selskap",
    passer: /^Nevn et (?:kjent )?norsk selskap(?: eller firma)?$/,
    kort: (n) => uten(n, /\s+(?:ASA|AS|A\/S|SA|SE|ANS|DA|Group|Gruppen|Holding|Norge|[Bb]ryggeri|Shipping|Seafood|Offshore|Verft|& Co\.?)$/),
    reserve: true,
    nivaa: { snedig: 6, sjelden: null },
    hverdagsord: 2,
    // Foreign firms (Wikidata has their Norwegian branch), and newspapers named after the place.
    ikke: [
      "Toyota Motor Corporation", "Reuters", "DHL", "Euronext", "Heidelberg Materials", "Best Western Hotels & Resorts", "Esso", "Fairphone",
      "Nielsen Media Research AS", "Idemitsu", "Viasat", "Clas Ohlson", "Odeon Cinemas", "Monster", "Moxy", "Disney XD", "Zoosk", "Adlibris",
      "Synsam", "Bukowskis", "Kjell & Co", "Nasdaq Commodities", "Democratic Voice of Burma", "Coca-Cola Norge", "Coca-Cola Enterprises Norge",
      "Hordaland", "Nordhordland", "Sunnhordland", "Sør-Trøndelag", "Tysnes", "Lindesnes",
    ],
  },
  { id: "norsk-dal", passer: /^Nevn en norsk dal$/, kort: dal, aldri: /^vandal$/, reserve: true, nivaa: { snedig: 2, sjelden: null }, hverdagsord: 25 },
  sted("finnmark", /^Nevn et sted i Finnmark$/),
  sted("lofoten", /^Nevn et sted i Lofoten$/),
  sted("osterdalen", /^Nevn et sted i Østerdalen$/),
  sted("hardanger", /^Nevn et sted i Hardanger$/),
  sted("grenland", /^Nevn et sted i Grenland$/),
  sted("namdalen", /^Nevn et sted i Namdalen$/),
  sted("haugalandet", /^Nevn et sted på Haugalandet$/),
  sted("lista", /^Nevn et sted på Lista eller i Lindesnes$/),
  sted("stavanger", /^Nevn et sted, en bydel eller et strøk i Stavanger$/),
  sted("gudbrandsdalen", /^Nevn et sted i Gudbrandsdalen$/),
  sted("fosen", /^Nevn et sted på Fosen$/),
  sted("solor", /^Nevn et sted i Solør eller Odalen$/),
  sted("by-trondelag", /^Nevn en by i Trøndelag$/),
  sted("by-vestlandet", /^Nevn en by på Vestlandet$/),
  // How many people in Norway have the name.
  { id: "etternavn", passer: /^Nevn et vanlig norsk etternavn$/, reserve: true, nivaa: { snedig: 5000, sjelden: null }, hverdagsord: 0, minst: 2 },
  person("norsk-handballspiller", /^Nevn en norsk håndballspiller, nå eller før$/, 12, 5),
  person("tennisspiller", /^Nevn en kjent tennisspiller$/, 45, 25),
  person("syklist", /^Nevn en syklist$/, 35, 20),
  person("golfspiller", /^Nevn en golfspiller$/, 25, 14),
  person("bokser", /^Nevn en kjent bokser$/, 40, 22),
  person("friidrettsutover", /^Nevn en kjent friidrettsutøver$/, 45, 25),
  person("utenlandsk-fotballspiller", /^Nevn en kjent fotballspiller som ikke er norsk$/, 70, 45),
  { id: "rapper", passer: /^Nevn en rapper eller hiphop-artist$/, kort: utenThe, reserve: true, nivaa: { snedig: 40, sjelden: 20 }, hverdagsord: 25 },
  person("filmkomponist", /^Nevn en kjent filmkomponist$/, 40, 22),
  person("jazzmusiker", /^Nevn en kjent jazzmusiker$/, 45, 25),
  { id: "countryartist", passer: /^Nevn en countryartist$/, kort: utenThe, aldri: /^(?:band|bandet|country|artist)$/, reserve: true, nivaa: { snedig: 35, sjelden: 18 }, hverdagsord: 25 },
  { id: "elektronisk-artist", passer: /^Nevn en DJ eller elektronisk artist$/, kort: (n) => uten(n, /^(?:the|dj) /i), reserve: true, nivaa: { snedig: 35, sjelden: 18 }, hverdagsord: 25 },
  person("barnebokforfatter", /^Nevn en barnebokforfatter$/, 40, 20),
  person("fantasy-forfatter", /^Nevn en fantasy- eller science fiction-forfatter$/, 40, 20),
  {
    id: "museum",
    passer: /^Nevn et kjent museum$/,
    kort: museum,
    kortBareReserve: true,
    trygg: /muse(?:um|et)$/,
    kallenavn: true,
    aldri: /^(?:museum|museet|galleri|galleriet|utstilling)$/,
    reserve: true,
    nivaa: { snedig: 40, sjelden: 20 },
    hverdagsord: 25,
  },
  {
    id: "slott",
    passer: /^Nevn et kjent slott eller palass$/,
    kort: (n) => uten(n, ord("slott|slottet|castle|palace|palass|palasset|palassene|château de|château|chateau|schloss|burg|palazzo|palais|palácio|palacio|castello|castillo|borg|festning")),
    kortBareReserve: true,
    kallenavn: true,
    aldri: /^(?:slott|slottet|palass|palasset|borg|borgen|festning)$/,
    reserve: true,
    nivaa: { snedig: 40, sjelden: 20 },
    hverdagsord: 25,
  },
  {
    id: "musikkfestival",
    passer: /^Nevn en musikkfestival$/,
    kort: (n) => uten(n, ord("festival|festivalen|musikkfestival|musikkfestivalen|music festival|festspillene|open air|the")),
    kortBareReserve: true,
    aldri: /^(?:musikk)?festival(?:en)?$/,
    reserve: true,
    nivaa: { snedig: 18, sjelden: null },
    hverdagsord: 6,
  },
  { id: "fornoyelsespark", passer: /^Nevn en fornøyelsespark eller et tivoli$/, kort: utenThe, aldri: /^(?:fornøyelsespark|familiepark|park|parken)$/, reserve: true, nivaa: { snedig: 20, sjelden: null }, hverdagsord: 10 },
  {
    id: "kanal",
    passer: /^Nevn en kjent kanal \(en gravd vannvei\)$/,
    // "Trollhätte kanal" is also Trollhättekanalen.
    kort: (n) => uten(n, ord("canal de|canal du|canal|kanal|kanalen|waterway|the")).flatMap((x) => (/\s/.test(x) ? [x] : [x, `${x}kanalen`])),
    kortBareReserve: true,
    aldri: /^(?:kanal|kanalen|sluse|elv)$/,
    reserve: true,
    nivaa: { snedig: 25, sjelden: 11 },
    hverdagsord: 25,
  },
  {
    id: "foss",
    passer: /^Nevn en kjent foss$/,
    kort: (n) => uten(n, ord("falls|fall|waterfall|fossen|fossene|foss|cataratas|cascata|cascade|salto|the")),
    kortBareReserve: true,
    aldri: /^(?:foss|fossen|fosser|stryk)$/,
    reserve: true,
    nivaa: { snedig: 20, sjelden: null },
    hverdagsord: 10,
  },
  {
    id: "fjellkjede",
    passer: /^Nevn en fjellkjede$/,
    kort: (n) => uten(n, ord("mountains|mountain range|range|fjellene|fjellkjeden|sierra|serra|the")),
    kortBareReserve: true,
    aldri: /^(?:fjell|fjellet|fjellene|fjellkjede|fjellkjeden)$/,
    reserve: true,
    nivaa: { snedig: 45, sjelden: 25 },
    hverdagsord: 25,
  },
  {
    id: "oygruppe",
    passer: /^Nevn en øygruppe$/,
    kort: (n) => uten(n, ord("islands|islas|îles|ilhas|archipelago|archipel|øyene|øyane|skjærgård|the")),
    kortBareReserve: true,
    aldri: /^(?:øy|øya|øyer|øygruppe|skjærgård)$/,
    // One main island, or a country on one.
    ikke: ["Jamaica", "Taiwan", "Sri Lanka", "Madagaskar", "Kypros", "Barbados"],
    reserve: true,
    nivaa: { snedig: 45, sjelden: 22 },
    hverdagsord: 25,
  },
  { id: "innsjo", passer: /^Nevn en innsjø utenfor Norge$/, kort: innsjo, ikkeLand: true, aldri: /^(?:innsjø|innsjøen|vann|vannet|sjø|sjøen|tjern)$/, reserve: true, nivaa: { snedig: 45, sjelden: 22 }, hverdagsord: 25 },
  { ...elveslag("elv-utenfor-europa", "utenfor-europa", /^Nevn en elv utenfor Europa$/), nivaa: { snedig: 45, sjelden: 25 } },
  { ...elveslag("elv-amerika", "amerika", /^Nevn en elv i Amerika$/), nivaa: { snedig: 40, sjelden: 22 } },
  { ...elveslag("elv-norge", "norge", /^Nevn en norsk elv$/), nivaa: { snedig: 14, sjelden: null } },
  fotballklubb("spania", ["spania"], /^Nevn en spansk fotballklubb$/),
  fotballklubb("italia", ["italia"], /^Nevn en italiensk fotballklubb$/),
  fotballklubb("tyskland", ["tyskland"], /^Nevn en tysk fotballklubb$/),
  fotballklubb("alpene", ["belgia", "sveits", "osterrike"], /^Nevn en klubb i Belgia, Sveits eller Østerrike$/),
  fotballklubb("skottland", ["skottland"], /^Nevn en fotballklubb i Skottland$/),
  {
    id: "flytype",
    passer: /^Nevn en flytype eller flymodell$/,
    kort: flynavn,
    ikkeNavn: new RegExp(`^(?:${FLYPRODUSENT})$`, "iu"),
    aldri: /^(?:fly|flyet|flytype|jet|propell)$/,
    reserve: true,
    nivaa: { snedig: 45, sjelden: 28 },
    hverdagsord: 25,
  },
  { id: "romfartoy", passer: /^Nevn et romfartøy, en romstasjon eller et romteleskop$/, kort: (n) => [...utenThe(n), ...uten(n, / (?:\d+|[IVX]+)$/u)], aldri: /^(?:usa|romfartøy|romskip|romstasjon|romteleskop|rakett|satellitt)$/, reserve: true, nivaa: { snedig: 40, sjelden: 20 }, hverdagsord: 25 },
  {
    id: "filmselskap",
    ikke: ["CNN", "BBC", "HBO", "MTV"],
    passer: /^Nevn et filmselskap eller filmstudio$/,
    kort: (n) => uten(n, ord("pictures|studios|studio|entertainment|films|film|productions|animation|company|group|corporation|the|as|inc\\.?|ltd\\.?|ab")),
    kortBareReserve: true,
    aldri: /^(?:film|filmstudio|filmselskap|studio|kino)$/,
    reserve: true,
    nivaa: { snedig: 20, sjelden: 9 },
    hverdagsord: 10,
  },
  { id: "motorsykkelmerke", passer: /^Nevn et motorsykkelmerke$/, kort: (n) => uten(n, ord("motorcycles?|motorcycle company|motors?|motorrad|company|moto|ag|gmbh|corporation|co\\.")), kortBareReserve: true, aldri: /^(?:motorsykkel|motor|moped|scooter)$/, reserve: true, nivaa: { snedig: 25, sjelden: 9 }, hverdagsord: 10 },
  { id: "magasin", passer: /^Nevn et ukeblad eller magasin$/, kort: (n) => uten(n, ord("magazine|magasin|magasinet|bladet|the")), kortBareReserve: true, aldri: /^(?:blad|bladet|magasin|magasinet|ukeblad|avis)$/, reserve: true, nivaa: { snedig: 30, sjelden: 14 }, hverdagsord: 4 },
  { id: "sykkelritt", passer: /^Nevn et sykkelritt$/, kort: utenThe, aldri: /^(?:sykkelritt|ritt|rittet|sykling)$/, reserve: true, nivaa: { snedig: 20, sjelden: 11 }, hverdagsord: 10 },
  { id: "eplesort", passer: /^Nevn en eplesort$/, kort: (n) => uten(n, ord("eple|eplet|apple|äpple|æble")), aldri: /^(?:eple|eplet|epler|frukt)$/, reserve: true, nivaa: { snedig: 10, sjelden: null }, hverdagsord: 3 },
  severdighet("new-york", /^Nevn en severdighet i New York$/, 40, 20),
  severdighet("paris", /^Nevn en severdighet i Paris$/, 40, 20),
  severdighet("barcelona", /^Nevn noe man kan se i Barcelona$/, 25, 12),
  severdighet("bergen", /^Nevn noe man kan se i Bergen$/, 8, null),
  { id: "skip", passer: /^Nevn et kjent skip$/, kort: skip, aldri: /^(?:skip|skipet|båt|båten)$/, reserve: true, nivaa: { snedig: 25, sjelden: 14 }, hverdagsord: 25 },
  dyr("s", "dyr", /^Nevn et dyr som begynner på S$/),
  dyr("b", "dyr", /^Nevn et dyr som begynner på B$/),
  dyr("", "rovdyr", /^Nevn et rovdyr$/),
  dyr("", "drovtygger", /^Nevn en drøvtygger$/),
  dyr("", "andefugl", /^Nevn en and eller gås$/),
  { id: "flyselskap", passer: /^Nevn et flyselskap$/, kort: (n) => uten(n, ord("airlines|airline|airways|air lines|aviation|the")), kortBareReserve: true, aldri: /^(?:fly|flyselskap|airline|airlines)$/, reserve: true, nivaa: { snedig: 25, sjelden: 10 }, hverdagsord: 10 },
]

/** The number of the kind a prompt asks for, or -1. */
export const slagFor = (tekst: string) => SLAG.findIndex((s) => s.passer.test(tekst))
