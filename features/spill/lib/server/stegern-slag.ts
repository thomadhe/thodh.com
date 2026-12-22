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

/** A last name on its own (four letters or more), and with what belongs to it ("van der Poel"). */
const etternavn = (navn: string) =>
  /\s/.test(navn) ? [navn.split(/\s+/).pop()!, ...(navn.match(/(?<=\s)(?:van|von|de|del|della|di|da|dos|du|la|le|el|al|ter|ten|af|av|mac|st\.?)\s.+$/iu) ?? [])].filter((x) => x.length >= 4) : []

// "flyplass" is not Kjeller flyplass.
const BARE_FLYPLASS = /^(?:flyplass|flyplassen|lufthavn|lufthavnen|airport|terminal|terminalen)$/

/** "Heimdal" and "Heimdalen" are both said of a valley. */
const dal = (navn: string) => (/dal$/.test(navn) ? [`${navn}en`] : /dalen$/.test(navn) ? [navn.slice(0, -2)] : [])

const STADION = /(?<![\p{L}])(?:stadion|stadium|stadio|estadio|estádio|stade|arena)(?![\p{L}])/giu

/** The place names of a district (Kartverket). How well known is their importance, 1 to 13: a village is 8 or more, a farm 5 or 7. */
const sted = (id: string, passer: RegExp): Slag => ({ id: `sted-${id}`, data: "norsk-sted", krav: [id], passer, reserve: true, nivaa: { snedig: 9, sjelden: null }, hverdagsord: 8 })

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
]

/** The number of the kind a prompt asks for, or -1. */
export const slagFor = (tekst: string) => SLAG.findIndex((s) => s.passer.test(tekst))
