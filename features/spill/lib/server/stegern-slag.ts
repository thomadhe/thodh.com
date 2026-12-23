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
  /** Norwegian place names: "Oldervika" is the list's Oldervik, and "Nakkholmen" its Nakholmen (see `stedsform`). */
  stedsnavn?: true
}

/**
 * A place name's key without what its spellings differ in: definite or not ("Oldervik", "Oldervika"), double letters
 * ("Nakholmen", "Nakkholmen"), "øi" for "øy", and the vowel before the last part ("Kverneland", "Kvernaland").
 */
export const stedsform = (k: string) =>
  k
    .replace(/aa/g, "a")
    .replace(/w/g, "v")
    .replace(/oi/g, "oy")
    .replace(/th/g, "t")
    .replace(/vig(?=en|a|$)/, "vik")
    .replace(/([a-z])\1/g, "$1")
    .replace(/(?<=.{2})(vik|oy|bygd|vatn|fjord|dal|myr|strand|bukt|sund|eid|holm|lid?)(?:a|en|et|i)?$/, "$1")
    .replace(/(?<=.{3})lid$/, "li")
    .replace(/(?<=.{3})[aeiu](?=(?:land|vatn|fjord|dal|stad|bygd|vik|stranda?)$)/, "e")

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
const sted = (id: string, passer: RegExp): Slag => ({ id: `sted-${id}`, data: "norsk-sted", krav: [id], passer, stedsnavn: true, reserve: true, nivaa: { snedig: 9, sjelden: null }, hverdagsord: 8 })

// "svømmer" is not Summer McIntosh.
const YRKE = /^(?:fysiker|fysikk|kjemiker|kjemi|matematiker|matematikk|biolog|biologi|naturforsker|forsker|polfarer|tegneserie|tegneserieskaper|tegner|svommer|svomming|basketball|basketballspiller|ishockey|ishockeyspiller|hockey|spiller|trener|fotballtrener)$/
/** People: found by their last name too. */
const person = (id: string, passer: RegExp, snedig: number, sjelden: number): Slag => ({ id, passer, kort: etternavn, etternavn: true, aldri: YRKE, reserve: true, nivaa: { snedig, sjelden }, hverdagsord: snedig })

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
const slottsnavn = (n: string) => uten(n, ord("slott|slottet|castle|palace|palass|palasset|palassene|château de|château|chateau|schloss|burg|palazzo|palais|palácio|palacio|castello|castillo|borg|festning"))
/** "Lake Victoria" is said as "Victoria", "Loch Ness" as "Ness". */
const innsjo = (n: string) => uten(n, ord("lake|lago di|lago de|lago|lac de|lac du|lac|loch|lough|laguna|see|the"))
const elveslag = (id: string, krav: string, passer: RegExp): Omit<Slag, "nivaa"> => ({ id, data: "elv", krav: [krav], passer, kort: elv, aldri: /^(?:elv|elva|elven|bekk|river)$/, ikkeLand: true, reserve: true, hverdagsord: 25 })
const fotballklubb = (id: string, krav: string[], passer: RegExp): Slag => ({ id: `klubb-${id}`, data: "fotballklubb", krav, passer, kort: klubb, aldri: /^(?:klubb|klubben|fotballklubb|fotball|hamburger|munchen|munich)$/, reserve: true, nivaa: { snedig: 45, sjelden: 22 }, hverdagsord: 200 })
const severdighet = (by: string, passer: RegExp, snedig: number, sjelden: number | null): Slag => ({ id: `severdighet-${by}`, data: "severdighet", krav: [by], passer, kort: utenThe, kallenavn: true, aldri: /^(?:museum|kirke|park|slott|bygning|statue|bro|torg)$/, reserve: true, nivaa: { snedig, sjelden }, hverdagsord: 25 })

/** An island in a country or a sea: "Arran" for Isle of Arran. */
const oy = (id: string, passer: RegExp): Slag => ({
  id: `oy-${id}`,
  data: "oy",
  krav: [id],
  passer,
  kort: (n) => [...uten(n, ord("isle of|island of|island|isla de|isla|isola di|isola del|isola|ilha de|ilha|île de|île d'|otok|øy|øya|ön|the")), ...uten(n, / (?:i|in) .+$/u)],
  kallenavn: true,
  aldri: /^(?:øy|øya|øyer|holme|skjær|main|hoved)$/,
  reserve: true,
  nivaa: { snedig: 45, sjelden: 20 },
  hverdagsord: 25,
})
/** A town in a country or region, by what the lists' own answers of each tier are known by there. */
const by = (id: string, passer: RegExp, snedig = 70, sjelden = 40): Slag => ({ id: `by-${id}`, data: "by", krav: [id], passer, aldri: /^(?:by|byen|bygd|tettsted|hovedstad)$/, reserve: true, nivaa: { snedig, sjelden }, hverdagsord: 40 })
/** A place in the world of one kind ("en kjent plass"), without the word for the kind. */
const verdenssted = (id: string, passer: RegExp, artsord: string, aldri: RegExp, snedig = 25, sjelden: number | null = 12): Slag => ({ id, passer, kort: (n) => uten(n, ord(artsord)), kortBareReserve: true, kallenavn: true, aldri, reserve: true, nivaa: { snedig, sjelden }, hverdagsord: 25 })

const GROTTE = "grott(?:en|a|e|ene|or|orna|an)|gr[øo]tta|hul(?:en|a|e|ene)|hol(?:a|e|en|ene)?|caves?|caverns?|grotto(?:es)?|höhle"
/** "Batuhulene", "Batu-grottene" and "Batu" for Batu Caves: Norwegian puts the word for the kind last, in many forms. */
const grottenavn = (n: string) => {
  const rot = n
    .replace(new RegExp(`(?<![\\p{L}])(?:${GROTTE}|grott[ae] d(?:i|el|ella|es|e)|grottes? d(?:e|es|u)|cuevas? de(?: las| los| la|l)?|gruta d[aeo]s?|the|national park|nasjonalpark)(?![\\p{L}])`, "giu"), " ")
    .replace(new RegExp(`(?<=\\p{L}{3})-?(?:${GROTTE})$`, "iu"), "")
    .replace(/\s+/g, " ")
    .trim()
  // "Blue" alone is not the Blue Grotto.
  if (rot.length < 4 || /^(?:den |det |de )?(?:blue?|blå|white|black|crystal|wind|deer|great|stor|store|sea|ice|is|marble|paradise|painted|jewel|horse|cross)$/i.test(rot)) return []
  return [...(rot === n ? [] : [rot]), ...["grotten", "grottene", "grotta", "hulen", "hulene", "hula", "hola"].map((x) => `${rot} ${x}`)]
}

const HELGEN = /^(?:sankta?|saint|sainte|st\.?|san|santa|santo|sant|são|sint|szent|sveti|sveta|hl\.) /i
/**
 * A church by its place or saint, as said in Norwegian: "Vituskatedralen" for St. Vitus-katedralen and "domkirken i Lincoln"
 * for Lincoln Cathedral. A town alone is its cathedral (the lists have "Köln"), never one of its parish churches.
 */
const kirkenavn = (n: string) => {
  const dom = /katedral|domkir|cathedral|cattedrale|catedral|cathédrale|\bdom\b|domen\b|duomo|\bminster|münster|dómkirk|tuomiokirkko/iu
  const rot = n
    .replace(/(?<![\p{L}])(?:(?:katedralen|domkirken|kirken|basilikaen|klosteret) i|(?:cathedral|church|basilica|abbey|duomo|cattedrale|catedral|cathédrale|basilique|église|iglesia|chiesa|dom) (?:of|di|de|du|des|del|della|zu|van)(?: the| la| los| las)?|katedralen?|domkirken?|domkirke|kirken?|kirke|cathedral|church|basilica|basilikaen|basilika|abbey|minster|münster|duomo|dom|domen|the)(?![\p{L}])/giu, " ")
    .replace(/(?<=\p{L}{3})-?(?:katedralen?|domkirken?|domen|kirken?|kirche|basilikaen?|kyrkan?)$/iu, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s-]+|[\s,-]+$/g, "")
  if (rot === n || rot.length < 3) return []
  const uten = rot.replace(HELGEN, "")
  const roter = [...new Set([rot, uten])]
  if (dom.test(n)) return [rot, ...roter.flatMap((x) => ["katedralen", "katedral", "domkirke", "domkirken", "domen", "dom", "cathedral"].map((e) => `${x} ${e}`)), ...["katedralen i", "domkirken i", "cathedral of"].map((e) => `${e} ${rot}`)]
  return [...(HELGEN.test(rot) || /\s/.test(rot) ? [rot] : []), ...roter.flatMap((x) => [`${x}kirken`, `${x} kirke`, ...(/basili/i.test(n) ? [`${x} basilika`, `${x} basilikaen`] : [])])]
}
/** "Bastilleplassen" for Place de la Bastille, "Sukkertorget" for Sukkertorvet. */
const plassnavn = (n: string) => {
  const rot = [n, ...uten(n, ord("plassen|plass|torget|torg|square|place des|place de la|place de|place du|place d'|place|piazza di|piazza del|piazza della|piazza dei|piazza|plaza de la|plaza de|plaza del|plaza|plaça de|plaça|platz|praça do|praça da|praça de|praça|tér|the"))]
    .flatMap((x) => [x, x.replace(/(?<=\p{L}{3})(?:platz|plassen|torget|torvet|plein|tér)$/iu, "")])
    .filter((x) => x !== n && x.length > 2)
  return [...new Set(rot)].flatMap((x) => [x, `${x} plassen`, `${x} plass`, `${x} torget`])
}
/** A university by its town, as people say it ("Leeds", "Universitetet i Leeds"). */
const universitetsnavn = (n: string) =>
  uten(n, ord("universitetet i|universitetet|universitet|university of|university|universität|université de|université|universidad de|universidad|universidade de|università di|università degli studi di|universiteit|college|the")).flatMap((x) => [x, `universitetet i ${x}`, `${x} universitet`, `${x} universitetet`, `university of ${x}`, `${x} university`])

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

/** People of one group in a file with several (`data`), by the tag it has there. */
const av = (data: string, krav: string, passer: RegExp, snedig: number, sjelden: number | null, mer: Partial<Slag> = {}): Slag => ({ ...person(`${data}-${krav}`, passer, snedig, sjelden ?? 0), data, krav: [krav], nivaa: { snedig, sjelden }, ...mer })
/** Artists and bands: by the whole name, "The" or not. */
const artist = (krav: string, passer: RegExp, snedig: number, sjelden: number | null): Slag => ({ id: `artist-${krav}`, data: "artist", krav: [krav], passer, kort: utenThe, aldri: /^(?:band|bandet|artist|sanger|musiker|rocken?|metal|disco)$/, reserve: true, nivaa: { snedig, sjelden }, hverdagsord: 15 })
/** A place, a building or a thing of one kind in a file with several, without the word for the kind (`artsord`). */
const slikt = (data: string, krav: string, passer: RegExp, artsord: string, aldri: string, snedig: number, sjelden: number | null, mer: Partial<Slag> = {}): Slag => ({
  id: `${data}-${krav}`,
  data,
  krav: [krav],
  passer,
  ...(artsord && { kort: (n: string) => uten(n, ord(artsord)), kortBareReserve: true as const }),
  aldri: new RegExp(`^(?:${aldri})$`),
  reserve: true,
  nivaa: { snedig, sjelden },
  hverdagsord: 25,
  ...mer,
})
const FIRMAORD = "as|a/s|asa|ab|oy|oyj|plc|ltd\\.?|limited|inc\\.?|corporation|corp\\.?|co\\.?|company|group|gruppen|holding|holdings|gmbh|ag|s\\.?a\\.?|s\\.?p\\.?a\\.?|k\\.?k\\.?|kabushiki gaisha|the"
/** A make or a firm: "Sony" for Sony Group Corporation. */
const merke = (krav: string, passer: RegExp, snedig: number, sjelden: number | null, artsord = "", mer: Partial<Slag> = {}): Slag =>
  slikt("selskap", krav, passer, FIRMAORD + (artsord && `|${artsord}`), "merke|firma|selskap|butikk|bank|brand|fabrikk", snedig, sjelden, { kort: (n) => uten(n, ord(FIRMAORD + (artsord && `|${artsord}`))).flatMap((x) => [x, ...uten(x, ord(FIRMAORD))]), hverdagsord: 12, ...mer })
/** "Berlinalen", "Filmfestivalen i Berlin" and "Berlin" for the film festival there. */
const festivalnavn = (n: string) =>
  uten(n, ord("den|internasjonale?|international|film festival|filmfestivalen i|filmfestivalen|filmfestival|festival de|festival|festivalen|film|fest|of|the|i")).flatMap((x) => (x.length > 2 ? [x, `${x} filmfestival`, `${x} filmfestivalen`, `filmfestivalen i ${x}`, `${x} film festival`] : []))
/** "Goncourt" and "Goncourtprisen" for Prix Goncourt. */
const prisnavn = (n: string) =>
  [n, ...uten(n, ord("prix|premio|prize|award|awards|literary|literature|for literature|medal|preis|pris|priset|prisen|litteraturpris|litteraturprisen|the|de|du"))].flatMap((x) => [x, x.replace(/(?<=\p{L}{3})-?(?:prisen|priset|pris|preis|medaljen)$/iu, "")]).filter((x) => x.length > 2).flatMap((x) => [...(x === n ? [] : [x]), `${x}prisen`, `${x}-prisen`, `${x} prisen`])
/** "Mersey-derbyet", "Merseyderbyet" and "derbyet i Mersey" for Mersey derby. */
const derbynavn = (n: string) => {
  const [rot] = uten(n, /(?<![\p{L}])(?:derby|derbyet|derbi|derbisi|rivalry|the|football|local|city)(?![\p{L}])|(?<=\p{L}{3})-?derby(?:et)?$/giu)
  return rot && rot.length > 3 ? [`${rot} derby`, `${rot}-derbyet`, `${rot}derbyet`, `${rot}sderbyet`, `derbyet i ${rot}`] : []
}
const STORMORD = "hurricane|orkanen|orkan|typhoon|tyfonen|tyfon|super typhoon|supertyfonen|cyclone|syklonen|syklon|tropical storm|storm|stormen|cyclonic storm|severe|very|extremely|super|winter storm|ekstremværet|the"
const KOMETORD = "kometen|komet|comet"
const OPORD = "operation|operasjon|unternehmen|opération|operación|the"

/** The place in this list is the kind's number in the shards. */
export const SLAG: readonly Slag[] = [
  { id: "flyplass", passer: /^Nevn en (?:kjent )?flyplass$/, kort: flyplass, aldri: BARE_FLYPLASS, reserve: true, nivaa: { snedig: 54, sjelden: 22 }, hverdagsord: 25 },
  { id: "norsk-flyplass", passer: /^Nevn en (?:norsk flyplass|flyplass i Norge)$/, kort: flyplass, aldri: BARE_FLYPLASS, reserve: false, nivaa: { snedig: 54, sjelden: 22 }, hverdagsord: 25 },
  {
    id: "stadion",
    krav: ["alle"],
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
    kort: slottsnavn,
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
  { id: "innsjo", krav: ["utland"], passer: /^Nevn en innsjø utenfor Norge$/, kort: innsjo, ikkeLand: true, aldri: /^(?:innsjø|innsjøen|vann|vannet|sjø|sjøen|tjern)$/, reserve: true, nivaa: { snedig: 45, sjelden: 22 }, hverdagsord: 25 },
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
  severdighet("new-york", /^Nevn (?:en severdighet|noe man kan se) i New York$/, 40, 20),
  severdighet("paris", /^Nevn (?:en severdighet|noe man kan se) i Paris$/, 40, 20),
  severdighet("barcelona", /^Nevn noe man kan se i Barcelona$/, 25, 12),
  severdighet("bergen", /^Nevn noe man kan se i Bergen$/, 8, null),
  { id: "skip", passer: /^Nevn et kjent skip$/, kort: skip, aldri: /^(?:skip|skipet|båt|båten)$/, reserve: true, nivaa: { snedig: 25, sjelden: 14 }, hverdagsord: 25 },
  dyr("s", "dyr", /^Nevn et dyr som begynner på S$/),
  dyr("b", "dyr", /^Nevn et dyr som begynner på B$/),
  dyr("", "rovdyr", /^Nevn et rovdyr$/),
  dyr("", "drovtygger", /^Nevn en drøvtygger$/),
  dyr("", "andefugl", /^Nevn en and eller gås$/),
  { id: "flyselskap", passer: /^Nevn et flyselskap$/, kort: (n) => uten(n, ord("airlines|airline|airways|air lines|aviation|the")), kortBareReserve: true, aldri: /^(?:fly|flyselskap|airline|airlines)$/, reserve: true, nivaa: { snedig: 25, sjelden: 10 }, hverdagsord: 10 },
  // April to June 2027.
  sted("nordmore", /^Nevn et sted på Nordmøre$/),
  sted("e6", /^Nevn et sted langs E6$/),
  sted("e39-e18", /^Nevn et sted langs E39 eller E18$/),
  sted("sunnfjord", /^Nevn et sted i Sunnfjord$/),
  sted("by-sorlandet", /^Nevn en by på Sørlandet$/),
  sted("by-ostlandet", /^Nevn en by på Østlandet$/),
  sted("hedmarken", /^Nevn et sted på Hedmarken$/),
  sted("kristiansand", /^Nevn et sted, en bydel eller et strøk i Kristiansand$/),
  sted("tromso", /^Nevn et sted, en bydel eller et strøk i Tromsø$/),
  sted("vest-telemark", /^Nevn et sted i Vest-Telemark$/),
  sted("jaren", /^Nevn et sted på Jæren$/),
  sted("gate-oslo", /^Nevn en gate i Oslo$/),
  sted("oslomarka", /^Nevn et sted i Nordmarka eller Oslomarka$/),
  sted("valdres", /^Nevn et sted i Valdres$/),
  sted("gauldal-orkdal", /^Nevn et sted i Gauldal eller Orkdal$/),
  sted("oy-oslofjorden", /^Nevn en øy i Oslofjorden$/),
  sted("follo-indre-ostfold", /^Nevn et sted i Indre Østfold eller Follo$/),
  sted("oygruppe", /^Nevn en norsk øygruppe eller skjærgård$/),
  sted("sogn", /^Nevn et sted i Sogn$/),
  sted("hadeland-toten", /^Nevn et sted på Hadeland eller Toten$/),
  sted("hallingdal", /^Nevn et sted i Hallingdal$/),
  sted("numedal", /^Nevn et sted i Numedal$/),
  sted("innherred", /^Nevn et sted i Innherred$/),
  sted("ryfylke", /^Nevn et sted i Ryfylke$/),
  sted("romerike", /^Nevn et sted på Romerike$/),
  oy("storbritannia", /^Nevn en øy i Skottland eller Storbritannia$/),
  oy("ostersjoen", /^Nevn en øy i Østersjøen$/),
  oy("sverige", /^Nevn en øy i Sverige$/),
  oy("kroatia", /^Nevn en øy i Kroatia$/),
  oy("atlanterhavet", /^Nevn en øy i Atlanterhavet$/),
  oy("makaronesia", /^Nevn en øy i Kanariøyene, Azorene eller Madeira$/),
  oy("italia", /^Nevn en øy i Italia$/),
  verdenssted("sund", /^Nevn et sund eller et stred$/, "stredet|strædet|strait|strait of|sundet|sund|channel|passage|the", /^(?:sund|sundet|stred|stredet|kanal|kanalen|hav|havet)$/, 45, 22),
  verdenssted("bukt", /^Nevn en bukt eller en golf$/, "bukt|bukta|bukten|bay|bay of|gulf|gulf of|golfen|golfo de|golfo di|golfe de|baie de|bahía de|baía de|the", /^(?:bukt|bukta|bukten|golf|golfen|vik|vika|viken|fjord|hav)$/, 45, 25),
  { ...elveslag("elv-asia", "asia", /^Nevn en elv i Asia$/), nivaa: { snedig: 45, sjelden: 25 } },
  { ...elveslag("elv-afrika", "afrika", /^Nevn en elv i Afrika$/), nivaa: { snedig: 45, sjelden: 25 } },
  { id: "innsjo-europa", data: "innsjo", krav: ["europa"], passer: /^Nevn et kjent vann eller en innsjø i Europa$/, kort: innsjo, ikkeLand: true, aldri: /^(?:innsjø|innsjøen|vann|vannet|sjø|sjøen|tjern)$/, reserve: true, nivaa: { snedig: 35, sjelden: 18 }, hverdagsord: 25 },
  verdenssted("fjell", /^Nevn et kjent fjell i Alpene$/, "mont|monte|mount|piz|pizzo|punta|cima|aiguille|aiguille de|aiguille du|pic|dent|le|la|les|the", /^(?:fjell|fjellet|topp|toppen|alpene|tind)$/, 30, 14),
  { ...verdenssted("plass", /^Nevn en kjent plass eller et torg i verden$/, "", /^(?:plass|plassen|torg|torget|square|marked)$/), kort: plassnavn },
  verdenssted("gate", /^Nevn en kjent gate i verden$/, "gate|gata|gaten|street|avenue|road|boulevard|rue de|rue|via|straße|strasse|the", /^(?:gate|gata|gaten|vei|veien|street|avenue|boulevard)$/),
  verdenssted("skyskraper", /^Nevn en skyskraper$/, "tower|towers|tårn|building|center|centre|the|tårnet", /^(?:skyskraper|bygning|tårn|tårnet|hotell|høyhus|blokk)$/),
  { ...verdenssted("kirke", /^Nevn en katedral eller en kjent kirke i verden$/, "", /^(?:kirke|kirken|kirka|katedral|katedralen|domkirke|domkirken|kapell|basilika|london|newyork|new york|superb)$/, 40, 20), kort: kirkenavn, kortBareReserve: undefined },
  verdenssted("park", /^Nevn en kjent park i verden$/, "nasjonalparken|nasjonalpark|national park|parken|park|gardens|garden|hagen|parque|parc|jardin des|jardin du|the", /^(?:park|parken|hage|hagen|nasjonalpark|nasjonalparken|garden|lekeplass)$/, 40, 20),
  { ...verdenssted("universitet", /^Nevn et universitet i verden$/, "", /^(?:universitet|universitetet|høyskole|høgskole|skole|college|university|new|royal|nacional)$/, 45, 25), kort: universitetsnavn, kortBareReserve: undefined, ikkeLand: true },
  { ...verdenssted("grotte", /^Nevn en kjent grotte eller hule$/, "", /^(?:grotte|grotten|grotta|hule|hula|hulen|gruve|grop|tunnel)$/, 25, 10), kort: grottenavn, kortBareReserve: undefined },
  fotballklubb("tyrkia-hellas-russland", ["tyrkia", "hellas", "russland"], /^Nevn en klubb i Tyrkia, Hellas eller Russland$/),
  fotballklubb("nederland", ["nederland"], /^Nevn en fotballklubb i Nederland$/),
  fotballklubb("england", ["england"], /^Nevn en klubb i Championship eller lavere i England$/),
  fotballklubb("frankrike", ["frankrike"], /^Nevn en fotballklubb i Frankrike$/),
  fotballklubb("portugal", ["portugal"], /^Nevn en fotballklubb i Portugal$/),
  fotballklubb("brasil-argentina", ["brasil", "argentina"], /^Nevn en klubb i Brasil eller Argentina$/),
  {
    id: "slott-europa",
    data: "slott",
    krav: ["europa"],
    passer: /^Nevn et slott eller en borg i Europa$/,
    kort: slottsnavn,
    kortBareReserve: true,
    kallenavn: true,
    aldri: /^(?:slott|slottet|palass|palasset|borg|borgen|festning)$/,
    reserve: true,
    nivaa: { snedig: 40, sjelden: 20 },
    hverdagsord: 25,
  },
  // What Wikidata calls someone too, but nobody else does.
  { ...person("fysiker", /^Nevn en fysiker$/, 80, 45), ikke: ["Johann Wolfgang von Goethe", "Ole Worm", "Anton van Leeuwenhoek"] },
  { ...person("kjemiker", /^Nevn en kjemiker$/, 70, 40), ikke: ["Barbara McClintock"] },
  person("matematiker", /^Nevn en matematiker$/, 80, 45),
  { ...person("biolog", /^Nevn en biolog eller naturforsker$/, 70, 35), ikke: ["Carl Størmer"] },
  person("polfarer", /^Nevn en polfarer$/, 30, 10),
  person("tegneserieskaper", /^Nevn en tegneserieskaper$/, 35, 18),
  person("svommer", /^Nevn en kjent svømmer$/, 35, 20),
  person("basketballspiller", /^Nevn en kjent basketballspiller$/, 45, 25),
  person("ishockeyspiller", /^Nevn en kjent ishockeyspiller$/, 30, 16),
  person("fotballtrener", /^Nevn en kjent fotballtrener$/, 60, 35),
  { id: "vokalgruppe", passer: /^Nevn et kjent boyband eller girlband$/, kort: utenThe, aldri: /^(?:band|bandet|boyband|girlband|gruppe)$/, reserve: true, nivaa: { snedig: 30, sjelden: 14 }, hverdagsord: 25 },
  verdenssted("sted-island", /^Nevn et sted på Island$/, "nasjonalpark|island", /^(?:island|by|geysir i|varm kilde)$/, 40, null),
  severdighet("berlin", /^Nevn noe man kan se i Berlin$/, 40, 20),
  severdighet("london", /^Nevn noe man kan se i London$/, 40, 20),
  severdighet("stockholm", /^Nevn noe man kan se i Stockholm$/, 25, 12),
  severdighet("roma", /^Nevn noe man kan se i Roma$/, 40, 20),
  severdighet("kobenhavn", /^Nevn noe man kan se i København$/, 20, 10),
  severdighet("oslo", /^Nevn noe man kan se i Oslo$/, 8, null),
  by("andalucia", /^Nevn en by i Andalucía$/),
  by("ungarn-tsjekkia", /^Nevn en by i Ungarn eller Tsjekkia$/, 90, 45),
  by("bayern", /^Nevn en by i Bayern$/, 60, 38),
  by("california", /^Nevn en by i California$/, 85, 55),
  by("sor-afrika", /^Nevn en by i Sør-Afrika$/, 75, 45),
  by("ukraina", /^Nevn en by i Ukraina$/, 95, 60),
  by("indonesia-filippinene", /^Nevn en by i Indonesia eller Filippinene$/, 85, 45),
  by("midtosten", /^Nevn en by i Midtøsten$/, 130, 80),
  by("provence", /^Nevn en by i Provence eller på Rivieraen$/, 75, 45),
  by("thailand-vietnam", /^Nevn en by i Thailand eller Vietnam$/, 75, 40),
  by("russland", /^Nevn en by i Russland$/, 125, 90),
  by("balkan", /^Nevn en by på Balkan$/, 100, 50),
  by("england", /^Nevn en by i England$/, 100, 60),
  by("irland", /^Nevn en by i Irland$/, 60, 30),
  by("nord-afrika", /^Nevn en by i Egypt eller Nord-Afrika$/, 85, 45),
  by("skottland", /^Nevn en by i Skottland$/, 58, 28),
  by("toscana", /^Nevn en by i Toscana$/),
  by("island-faeroyene", /^Nevn en by i Island eller på Færøyene$/),
  by("florida", /^Nevn en by i Florida$/, 75, 45),
  // No streets, parks or lakes.
  { ...severdighet("oslo", /^Nevn en kjent bygning i Oslo$/, 8, null), id: "bygning-oslo", krav: ["bygning-oslo"] },
  // July to September 2027.
  sted("setesdal", /^Nevn et sted i Setesdal$/),
  sted("romsdal", /^Nevn et sted i Romsdal$/),
  sted("nordfjord", /^Nevn et sted i Nordfjord$/),
  sted("sunnmore", /^Nevn et sted på Sunnmøre$/),
  sted("gate-bergen", /^Nevn en gate eller allmenning i Bergen$/),
  by("sor-korea", /^Nevn en by i Sør-Korea$/, 60, 40),
  by("new-zealand", /^Nevn en by i New Zealand$/, 45, 20),
  by("belgia", /^Nevn en by i Belgia$/, 60, 40),
  by("sentral-asia", /^Nevn en by i Sentral-Asia /, 60, 35),
  by("norrland", /^Nevn en by eller et tettsted i Norrland i Sverige$/, 30, 12),
  by("catalonia-valencia", /^Nevn en by eller et sted i Catalonia eller Valencia-regionen$/, 60, 40),
  by("ostersjoen", /^Nevn en by som ligger ved Østersjøen$/, 60, 35),
  oy("japan", /^Nevn en øy i Japan$/),
  oy("frankrike", /^Nevn en øy som tilhører Frankrike$/),
  oy("usa", /^Nevn en øy som tilhører USA$/),
  oy("canada", /^Nevn en øy i Canada$/),
  oy("thailand", /^Nevn en øy i Thailand$/),
  { ...elveslag("elv-sverige", "sverige", /^Nevn en elv i Sverige$/), nivaa: { snedig: 20, sjelden: 9 } },
  { id: "stadion-norge", data: "stadion", krav: ["norge"], passer: /^Nevn et norsk fotballstadion$/, kort: (n) => uten(n, STADION), kortBareReserve: true, aldri: /^(?:tribunen?|stadion|stadionet|stadium|bane|banen|gress|kunstgress)$/, reserve: true, nivaa: { snedig: 12, sjelden: null }, hverdagsord: 10 },
  { id: "musikkfestival-norge", data: "musikkfestival", krav: ["norge"], passer: /^Nevn en norsk musikkfestival$/, kort: (n) => uten(n, ord("festival|festivalen|musikkfestival|musikkfestivalen|music festival|festspillene|jazzfestival|jazzfestivalen|bluesfestival|visefestival|open air|the")), kortBareReserve: true, aldri: /^(?:musikk|jazz|rocke?|vise|blues)?festival(?:en)?$/, reserve: true, nivaa: { snedig: 8, sjelden: null }, hverdagsord: 6 },
  artist("norsk", /^Nevn en norsk artist eller sanger$/, 25, 5),
  artist("kanadisk", /^Nevn en kanadisk artist eller et kanadisk band$/, 40, 18),
  artist("italiensk", /^Nevn en italiensk artist eller et italiensk band$/, 35, 16),
  artist("britisk", /^Nevn en britisk soloartist$/, 45, 25),
  artist("disko", /^Nevn en discoartist eller en discogruppe$/, 35, 15),
  artist("metal", /^Nevn et hardrock- eller heavy metal-band$/, 40, 20),
  artist("norsk-metal", /^Nevn et norsk metalband$/, 20, 6),
  artist("hit60", /^Nevn en artist eller et band som hadde en stor hit på 1960-tallet$/, 40, 18),
  { ...artist("vokalist", /^Nevn en kjent vokalist i et band$/, 60, 30), kort: etternavn, etternavn: true },
  { ...artist("bandmedlem", /^Nevn et medlem av et norsk band$/, 15, 3), kort: etternavn, etternavn: true },
  av("musiker", "trommeslager", /^Nevn en kjent trommeslager$/, 35, 15),
  av("musiker", "pianist", /^Nevn en kjent pianist$/, 50, 25),
  av("musiker", "cellist", /^Nevn en kjent cellist$/, 25, 10),
  av("musiker", "produsent", /^Nevn en kjent musikkprodusent$/, 45, 22),
  av("musiker", "norsk-komponist", /^Nevn en norsk komponist$/, 20, 5),
  av("musiker", "norsk-klassisk", /^Nevn en norsk klassisk musiker, dirigent eller operasanger$/, 12, 3),
  av("musiker", "visesanger", /^Nevn en norsk visesanger eller trubadur$/, 6, null),
  av("kunstner", "maler", /^Nevn en kjent maler eller kunstner$/, 80, 45),
  av("kunstner", "norsk", /^Nevn en norsk kunstner eller maler$/, 20, 4),
  av("kunstner", "spansk", /^Nevn en spansk maler$/, 40, 20),
  av("kunstner", "britisk", /^Nevn en britisk kunstner eller maler$/, 40, 20),
  av("kunstner", "skulptor", /^Nevn en skulptør$/, 50, 25),
  av("kunstner", "arkitekt", /^Nevn en kjent arkitekt$/, 45, 25),
  av("kunstner", "mote", /^Nevn en motedesigner eller et motehus$/, 30, 14, { kort: (n) => [...etternavn(n), ...uten(n, ord("house of|maison"))] }),
  av("kunstner", "illustrator", /^Nevn en illustratør av barnebøker eller eventyr$/, 30, 12),
  av("forfatter", "russisk", /^Nevn en russisk forfatter$/, 70, 35),
  av("forfatter", "amerikansk", /^Nevn en amerikansk forfatter$/, 70, 40),
  av("forfatter", "italiensk", /^Nevn en italiensk forfatter$/, 60, 30),
  av("forfatter", "fransk", /^Nevn en fransk forfatter$/, 70, 40),
  av("idrettsutover", "brasil", /^Nevn en brasiliansk fotballspiller, nå eller før$/, 55, 35),
  av("idrettsutover", "arsenal", /^Nevn en fotballspiller som har spilt for Arsenal$/, 45, 22),
  av("idrettsutover", "barcelona", /^Nevn en fotballspiller som har spilt for Barcelona$/, 50, 25),
  av("idrettsutover", "rosenborg", /^Nevn en fotballspiller som har spilt for Rosenborg, nå eller før$/, 15, 5),
  av("idrettsutover", "dansk", /^Nevn en kjent dansk idrettsutøver, nå eller før$/, 40, 18),
  av("idrettsutover", "vinter", /^Nevn en kjent utenlandsk skiløper, skiskytter eller skøyteløper$/, 32, 18),
  av("idrettsutover", "baseball", /^Nevn en kjent baseballspiller, nå eller før$/, 25, 12),
  av("idrettsutover", "sjakk", /^Nevn en kjent sjakkspiller, nå eller før$/, 40, 20),
  av("idrettsutover", "loper", /^Nevn en kjent løper fra Kenya eller Etiopia$/, 25, 10),
  av("idrettsutover", "skihopper", /^Nevn en norsk skihopper, nå eller før$/, 15, 6),
  av("idrettsutover", "handball", /^Nevn en kjent håndballspiller som ikke er norsk$/, 18, 10),
  av("idrettsutover", "klatrer", /^Nevn en kjent fjellklatrer, nå eller før$/, 25, 10),
  av("idrettsutover", "rally", /^Nevn en rally- eller rallycrossfører$/, 18, 6),
  av("idrettsutover", "wwe", /^Nevn en proffbryter fra WWE eller WWF$/, 30, 14),
  av("idrettsutover", "brett", /^Nevn en kjent skater, snowboarder, surfer eller frikjører$/, 15, 6),
  av("person", "spion", /^Nevn en kjent spion fra virkeligheten$/, 25, 10),
  av("person", "psykolog", /^Nevn en kjent psykolog eller psykiater$/, 40, 18),
  av("person", "opplysning", /^Nevn en kjent person fra opplysningstiden$/, 100, 60),
  av("person", "middelalder", /^Nevn en kjent person fra middelalderen$/, 80, 45),
  av("person", "kina", /^Nevn en kjent person fra Kinas historie \(før 1950\)$/, 60, 25),
  av("person", "keiser", /^Nevn en kinesisk eller japansk keiser eller keiserinne$/, 50, 30),
  av("person", "prins", /^Nevn en prins eller prinsesse fra et kongehus eller fyrstehus utenfor Norge og Storbritannia, nå eller før$/, 45, 20),
  av("person", "astronom", /^Nevn en kjent astronom eller astrofysiker$/, 70, 35),
  av("person", "data", /^Nevn en datapionér eller en kjent person fra IT-bransjen$/, 35, 15),
  av("person", "kvinneforsker", /^Nevn en kvinnelig forsker eller vitenskapskvinne fra virkeligheten$/, 40, 18),
  av("person", "feminist", /^Nevn en kjent kvinnesakskvinne eller feminist$/, 35, 15),
  av("person", "rettigheter", /^Nevn en kjent forkjemper for borgerrettigheter eller menneskerettigheter$/, 40, 18),
  av("person", "general", /^Nevn en kjent general, admiral eller hærfører fra historien$/, 60, 35),
  av("person", "oldtidskvinne", /^Nevn en kjent kvinne fra oldtiden$/, 35, 15),
  av("person", "kokk", /^Nevn en kjent kokk eller TV-kokk$/, 18, 6),
  av("person", "talkshow", /^Nevn en kjent talkshowvert$/, 32, 12),
  slikt("verdenssted", "tarn", /^Nevn et kjent tårn$/, "tower|tårnet|tårn|torre|turm|the", "tårn|tårnet|tower|kirketårn|klokketårn|slott|kirke", 30, 12),
  slikt("verdenssted", "regjering", /^Nevn en kjent regjeringsbygning, parlamentsbygning eller bolig for en president eller statsminister$/, "palace|palass|palasset|palais|palazzo|palácio|palacio|building|bygningen|bygning|house|the", "palass|slott|parlament|parlamentet|hus|bygning|regjering|storting", 25, 9),
  slikt("verdenssted", "demning", /^Nevn en kjent demning$/, "dam|demningen|demning|dammen|barrage|hydroelectric|power station|the", "demning|demningen|dam|dammen|vannkraft|kraftverk", 20, 9),
  slikt("verdenssted", "strand", /^Nevn en kjent strand i utlandet$/, "beach|stranden|stranda|strand|playa de|playa|praia de|praia da|praia do|praia|plage de|plage|spiaggia|the", "strand|stranda|stranden|beach|sand", 18, 6),
  slikt("verdenssted", "dal", /^Nevn en kjent dal, canyon eller kløft utenfor Norge$/, "valley|canyon|gorge|gorges|dalen|dal|val|valle|vall|vallée de|kløften|kløfta|national park|nasjonalpark|of|de|the", "dal|dalen|daler|kløft|canyon|juv|gjel|ravine", 25, 10),
  slikt("verdenssted", "park-afrika", /^Nevn en nasjonalpark eller et viltreservat i Afrika$/, "national park|nasjonalpark|national reserve|game reserve|nature reserve|wildlife reserve|wildlife sanctuary|viltreservat|naturreservat|reserve|conservation area|the", "park|nasjonalpark|reservat|safari|savanne", 25, 9),
  slikt("verdenssted", "fjell-afrika", /^Nevn et fjell i Afrika$/, "mount|mountain|mountains|mt\\.?|jebel|djebel|adrar|ras|the", "fjell|fjellet|vulkan|topp|berg", 28, 10, { ikkeLand: true }),
  slikt("verdenssted", "skog", /^Nevn en kjent skog eller et kjent skogområde$/, "forest|forests|skogen|skog|regnskogen|regnskog|rainforest|wald|bosque|forêt de|forêt|woods|wood|woodland|national forest|nasjonalpark|national park|the", "skog|skogen|skoger|regnskog|jungel|tre|trær|furuskog|granskog|barskog", 22, 8),
  slikt("verdenssted", "skisted", /^Nevn et skisted i Alpene$/, "ski resort|skisted|skigebiet|les|le|la", "skisted|alpene|ski|slalåm|bakke", 30, 12),
  slikt("verdenssted", "golfbane", /^Nevn en kjent golfbane$/, "golf club|golf course|golf links|golf & country club|golf and country club|country club|golf resort|golf|links|the", "golf|golfbane|bane|klubb|golfklubb", 9, 4),
  slikt("verdenssted", "hoppbakke", /^Nevn en hoppbakke eller skiarena$/, "hoppbakke|hoppbakken|ski jump|schanze|skisprungschanze|hill|the", "hoppbakke|bakke|bakken|skiarena|hopp|arena|stadion", 14, 6, { hverdagsord: 15 }),
  slikt("verdenssted", "planetsted", /^Nevn et kjent sted på en annen planet eller måne$/, "mons|montes|vallis|valles|mare|crater|krateret|krater|planitia|patera|terra|regio|chasma|the", "krater|krateret|fjell|vulkan|månen|mars|planet|måne|hav", 30, 18),
  slikt("verdenssted", "severdighet-japan", /^Nevn en severdighet i Japan$/, "", "tempel|slott|museum|park|fjell|by|statue", 30, 15, { kallenavn: true, kort: utenThe }),
  slikt("verdenssted", "severdighet-hellas", /^Nevn en severdighet i Hellas$/, "", "tempel|slott|museum|park|øy|by|ruin|ruiner|strand|statue", 30, 15, { kallenavn: true, kort: utenThe }),
  slikt("verdenssted", "severdighet-india", /^Nevn en severdighet i India$/, "", "tempel|slott|museum|park|by|statue|palass", 30, 15, { kallenavn: true, kort: utenThe }),
  slikt("verdenssted", "severdighet-kina", /^Nevn en severdighet i Kina$/, "", "tempel|slott|museum|park|by|statue|mur|muren", 35, 18, { kallenavn: true, kort: utenThe }),
  { ...slikt("verdenssted", "severdighet-tyrkia", /^Nevn en severdighet eller et sted i Tyrkia utenom Istanbul$/, "", "tempel|slott|museum|park|by|statue|strand|moské|tyrkia|tyrkisk", 60, 30, { kallenavn: true, kort: utenThe }), krav: ["severdighet-tyrkia", "sted-tyrkia"] },
  slikt("verdenssted", "severdighet-amsterdam", /^Nevn en severdighet i Amsterdam$/, "", "kanal|kanaler|museum|kirke|park|bro|hus|statue|torg", 20, 9, { kallenavn: true, kort: utenThe }),
  merke("dansk", /^Nevn et dansk selskap eller merke$/, 15, 5),
  merke("finsk", /^Nevn et finsk selskap eller merke$/, 15, 6),
  merke("britisk", /^Nevn et britisk selskap eller merke$/, 30, 12),
  merke("japansk", /^Nevn et japansk selskap eller merke$/, 30, 14),
  merke("sport", /^Nevn et sportsmerke$/, 20, 8, "sport|sports|sportswear"),
  merke("luksus", /^Nevn et luksusmerke$/, 25, 10),
  merke("sminke", /^Nevn et sminkemerke$/, 15, 6, "cosmetics|beauty|kosmetikk|makeup"),
  merke("sko", /^Nevn et skomerke$/, 18, 6, "shoes|footwear|sko"),
  merke("leketoy", /^Nevn et leketøysmerke$/, 18, 6, "toys|toy|leker|leketøy|games"),
  merke("hvitevare", /^Nevn et merke for hvitevarer eller kjøkkenapparater$/, 18, 7, "appliances|home appliances|hausgeräte"),
  merke("dekk", /^Nevn et merke for bildekk$/, 15, 6, "tyres|tires|tyre|tire|rubber|reifen|dekk"),
  merke("drivstoff", /^Nevn en bensinstasjonkjede eller et drivstoffselskap$/, 28, 10, "oil|petroleum|energy|energi|olje|gas"),
  merke("vann", /^Nevn et merke for flaskevann eller mineralvann$/, 8, 3, "water|mineral water|vann|mineralvann|kildevann"),
  merke("vin", /^Nevn et champagnehus eller et kjent vinmerke$/, 8, 3, "château|chateau|champagne|wines|winery|vineyards|domaine|bodegas|estate|cellars"),
  merke("mat", /^Nevn et utenlandsk merke for mat eller drikke$/, 25, 12, "foods|food|brewery|bryggeri|beverages"),
  merke("spill", /^Nevn et selskap som lager eller gir ut videospill$/, 25, 10, "games|studios|studio|interactive|entertainment|software|game studios"),
  merke("plate", /^Nevn et plateselskap$/, 18, 6, "records|recordings|music|record label|plateselskap|entertainment|music group"),
  merke("tvkanal", /^Nevn en TV-kanal som ikke er norsk$/, 25, 12, "tv|channel|television|kanalen|network", { minst: 2 }),
  slikt("begivenhet", "storm", /^Nevn en kjent storm, orkan eller tyfon$/, STORMORD, "storm|orkan|tyfon|syklon|vind|uvær|ekstremvær|tornado|snøstorm", 14, 6, { hverdagsord: 5, kortBareReserve: undefined }),
  slikt("begivenhet", "operasjon", /^Nevn kodenavnet på en kjent militær operasjon$/, OPORD, "operasjon|operasjonen|krig|angrep|invasjon|operation", 22, 8, { hverdagsord: 0, kortBareReserve: undefined }),
  slikt("begivenhet", "litteraturpris", /^Nevn en litteraturpris$/, "", "pris|prisen|litteraturpris|bokpris|litteraturprisen", 22, 8, { kort: prisnavn, hverdagsord: 8 }),
  slikt("begivenhet", "filmfestival", /^Nevn en filmfestival$/, "", "film|filmfestival|festival|festivalen|kino", 20, 7, { kort: festivalnavn, kortBareReserve: undefined }),
  slikt("begivenhet", "komet", /^Nevn en komet$/, KOMETORD, "komet|kometen|comet|asteroide|meteor|stjerneskudd", 30, 15),
  slikt("begivenhet", "hest", /^Nevn en kjent veddeløpshest eller travhest$/, "", "hest|hesten|travhest|galopp|trav", 8, null),
  slikt("begivenhet", "golf", /^Nevn en golfturnering$/, "golf|championship|tournament|the", "golf|golfturnering|turnering|open|cup|mesterskap", 12, 5),
  slikt("begivenhet", "sjakkturnering", /^Nevn en sjakkturnering eller et sjakkmesterskap$/, "chess tournament|chess championship|chess|tournament|championship|sjakkturnering|the", "sjakk|turnering|sjakkturnering|mesterskap|vm|nm|em", 12, 5),
  slikt("begivenhet", "cup", /^Nevn en cupturnering i fotball for klubblag$/, "the", "cup|cupen|turnering|fotball|pokal", 35, 18),
  slikt("navn", "klubb", /^Nevn et kallenavn på en fotballklubb$/, "the|die|der|los|las|les|le|il|i|gli|de|os|as|o", "klubb|laget|gutta|gutter|vi|supporter|fotball", 90, 55, { hverdagsord: 0, minst: 4 }),
  slikt("navn", "idrett", /^Nevn et kallenavn på en kjent idrettsutøver eller trener$/, "the", "messi|ronaldo|pele|hulk|superman|goat|sjef|trener|kaptein", 90, 60, { hverdagsord: 45, minst: 4 }),
  slikt("navn", "derby", /^Nevn et kjent fotballderby eller lokaloppgjør$/, "", "derby|derbyet|lokalderby|lokaloppgjør|kamp|oppgjør", 25, 10, { kort: derbynavn }),
  slikt("navn", "bynavn", /^Nevn et tidligere navn på en by som finnes i dag$/, "", "by|byen|gamlebyen", 50, null, { hverdagsord: 50 }),
  slikt("begivenhet", "miljo", /^Nevn en natur-, miljø- eller friluftsorganisasjon$/, "norsk|norges|the|foreningen|forening|foundation|society", "forening|organisasjon|natur|miljø|friluftsliv|klubb|speider", 15, 4),
]

/** The number of the kind a prompt asks for, or -1. */
export const slagFor = (tekst: string) => SLAG.findIndex((s) => s.passer.test(tekst))
