// Builds open-data enrichments for 6/7-stegern from:
//   1. UiB Bokmålsordboka & Nynorskordboka (ord.uib.no, CC-BY 4.0) — official inflections,
//      spelling variants, and definition-verified Norwegian nouns.
//   2. Wikidata SPARQL (query.wikidata.org, CC0) — multilingual (nb/nn/en) labels and
//      notable extra answers (added at tier 5) across daily and duel prompts.
//
// Outputs (server-only, version-controlled):
//   - features/spill/data/stegern/ekstra-svar.json
//   - features/spill/data/stegern/ordbank-boying.json
//
// Run: npx tsx scripts/spill/berik-stegern.mjs
// Add --refresh-wikidata to ignore cached Wikidata responses in os.tmpdir().

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { gunzipSync } from "node:zlib"
import { stegernDager } from "../../features/spill/data/stegern"
import { stegernDuellBank } from "../../features/spill/data/stegern-duell"
import { byggOppgave, finnAlternativ, normaliser } from "../../features/spill/lib/server/stegern-logikk"

const UA = "thodh-stegern-berik/1.0 (https://thodh.com)"
const CACHE_DIR = path.join(tmpdir(), "stegern-kilder")
const WD_CACHE_FILE = path.join(CACHE_DIR, "wikidata-cache-v2.json")
const OUT_EKSTRA = path.resolve("features/spill/data/stegern/ekstra-svar.json")
const OUT_BOYING = path.resolve("features/spill/data/stegern/ordbank-boying.json")
const REFRESH_WD = process.argv.includes("--refresh-wikidata")

mkdirSync(CACHE_DIR, { recursive: true })

const sov = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function lastNed(url: string, filnavn: string) {
  const dest = path.join(CACHE_DIR, filnavn)
  if (existsSync(dest)) return dest
  console.log(`Laster ned ${filnavn} ...`)
  const res = await fetch(url, { headers: { "User-Agent": UA } })
  if (!res.ok) throw new Error(`Kunne ikke laste ned ${url}: ${res.status}`)
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
  return dest
}

type WdItem = { nb?: string; nn?: string; en?: string; alts: string[]; sl: number }
type WdCache = Record<string, WdItem[]>

let wdCache: WdCache = {}
if (!REFRESH_WD && existsSync(WD_CACHE_FILE)) {
  try {
    wdCache = JSON.parse(readFileSync(WD_CACHE_FILE, "utf8"))
  } catch {
    wdCache = {}
  }
}

function lagreWdCache() {
  writeFileSync(WD_CACHE_FILE, JSON.stringify(wdCache))
}

async function sparql(id: string, body: string, limit = 300, minSl = 3): Promise<WdItem[]> {
  if (wdCache[id]) return wdCache[id]
  const query = `
SELECT DISTINCT ?item ?nb ?nn ?en ?sl WHERE {
  ${body}
  ?item wikibase:sitelinks ?sl .
  FILTER(?sl >= ${minSl})
  OPTIONAL { ?item rdfs:label ?nb FILTER(LANG(?nb) = "nb") }
  OPTIONAL { ?item rdfs:label ?nn FILTER(LANG(?nn) = "nn") }
  OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en) = "en") }
  FILTER(BOUND(?nb) || BOUND(?nn) || BOUND(?en))
}
ORDER BY DESC(?sl)
LIMIT ${limit}`

  for (let forsok = 0; forsok < 3; forsok++) {
    await sov(forsok === 0 ? 350 : 2000 * forsok)
    try {
      const res = await fetch("https://query.wikidata.org/sparql", {
        method: "POST",
        headers: {
          "User-Agent": UA,
          Accept: "application/sparql-results+json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(22_000),
      })
      if (res.status === 429 || res.status >= 500) {
        console.warn(`  [WD ${id}] HTTP ${res.status}, prøver igjen (${forsok + 1}/3)...`)
        continue
      }
      if (!res.ok) {
        console.warn(`  [WD ${id}] Feil HTTP ${res.status}`)
        return []
      }
      const data = (await res.json()) as { results: { bindings: Record<string, { value: string }>[] } }
      const sett = new Set<string>()
      const items: WdItem[] = []
      for (const b of data.results.bindings) {
        const uri = b.item?.value
        if (!uri || sett.has(uri)) continue
        sett.add(uri)
        items.push({
          nb: b.nb?.value,
          nn: b.nn?.value,
          en: b.en?.value,
          alts: [],
          sl: Number(b.sl?.value ?? 0),
        })
      }
      wdCache[id] = items
      lagreWdCache()
      console.log(`  [WD ${id}] ${items.length} treff`)
      return items
    } catch (e) {
      console.warn(`  [WD ${id}] Feil (${forsok + 1}/3):`, (e as Error).message)
    }
  }
  return []
}

// ---------------------------------------------------------------------------
// 1. Bokmålsordboka & Nynorskordboka helpers
// ---------------------------------------------------------------------------

type Artikkel = {
  lemmas?: { lemma: string; final_lexeme?: string; paradigm_info?: { tags?: string[] }[] }[]
  body?: { definitions?: unknown[] }
}

function lesDefinisjon(a: Artikkel): string {
  const ut: string[] = []
  const gaa = (els: unknown) => {
    if (!Array.isArray(els)) return
    for (const el of els as Record<string, unknown>[]) {
      if (el.type_ === "explanation" && typeof el.content === "string") {
        let s = el.content
        const items = Array.isArray(el.items) ? (el.items as Record<string, unknown>[]) : []
        for (const it of items) {
          const lems = Array.isArray(it.lemmas) ? (it.lemmas as { lemma?: string }[]) : []
          const rep = (typeof it.word_form === "string" && it.word_form) || lems[0]?.lemma || (typeof it.text === "string" ? it.text : "")
          s = s.replace("$", rep)
        }
        ut.push(s)
      }
      if (el.elements) gaa(el.elements)
    }
  }
  gaa(a.body?.definitions)
  return ut.join(" | ")
}

type BmOppforing = {
  lemma: string
  varianter: string[]
  finalLexeme: string
  def: string
}

function lastBmArtikler(fil: string): BmOppforing[] {
  const ra = JSON.parse(gunzipSync(readFileSync(fil)).toString("utf8")) as Record<string, Artikkel>
  const ut: BmOppforing[] = []
  for (const a of Object.values(ra)) {
    const subst = (a.lemmas ?? []).filter((l) => l.paradigm_info?.some((p) => p.tags?.[0] === "NOUN"))
    if (!subst.length) continue
    const def = lesDefinisjon(a)
    if (!def) continue
    const unike = [...new Set(subst.map((l) => l.lemma))]
    const fl = subst[0].final_lexeme ?? subst[0].lemma
    ut.push({ lemma: unike[0], varianter: unike, finalLexeme: fl, def })
  }
  return ut
}

// ---------------------------------------------------------------------------
// 2. Clean candidate filtering
// ---------------------------------------------------------------------------

const UGYLDIG_TITTEL = /^(liste over|list of|kategori:|category:|mal:|template:|wikipedia:|portal:|q\d+$|index of|outline of|history of|types of|chronology of|encyclopedia )/i
const PARENTES_DISAMBIG = /\s*\((?:film|saus|ost|kake|suppe|salat|elv|fjell|øy|by|kommune|band|artist|sang|låt|bok|spill|katt|hund|fugl|fisk|sopp|plante|dyr|rom|figur|rett|drikk|øl|vin|te|tre|blomst|bær|frukt|dans|sport|idrett|skip|båt|bro|bru|foss|innsjø|fjord|vulkan|halvøy|måne|stjerne|gud|gudinne|keiser|farao|konge|dronning|maler|komponist|forfatter|skuespiller|matrett|bakverk|krydder|mytologi|tegneserie|tv-serie|roman|opera|ballett|musikal|farge|klesplagg|verktøy|møbel|instrument|fottøy|hodeplagg|mat|drikke|geografi|botanikk|zoologi|anatomi|musikk|sjakk|kortspill|brettspill|videospill|dataspill|kampsport|fotballklubb|flyselskap|bilmerke|programmeringsspråk|valuta|religion|språk|sykdom|mineral|edelstein|bergart|kroppsdel|organ|muskel|knokkel|yrke|tittel|\d{4}(?:\s+film)?)\)\s*$/i
const MAT_MERKE_SUFF = /\s+(?:PDO|PGI|PAT|IGP|DOP|AOC|TSG|BOB|BGB)$/

function rensEtikett(s: string | undefined): string | null {
  if (!s) return null
  let t = s.trim().replace(/\s+/g, " ")
  if (UGYLDIG_TITTEL.test(t)) return null
  if (PARENTES_DISAMBIG.test(t)) t = t.replace(PARENTES_DISAMBIG, "").trim()
  if (MAT_MERKE_SUFF.test(t)) t = t.replace(MAT_MERKE_SUFF, "").trim()
  if (/[()[\]{}:;"«»/\\<>?*_]/.test(t)) return null
  if (t.length < 3 || t.length > 42) return null
  if (/^\d+$/.test(t)) return null
  if (t.startsWith("-") || t.endsWith("-")) return null
  // Reject non-Latin script strings (e.g. Arabic/Cyrillic/CJK fallback labels)
  if (/[^\p{Script=Latin}\p{Nd}\s'.&,-]/u.test(t)) return null
  return t
}

// Generic category words that should never be added as answers to their own category
const GENERISKE = new Set([
  "saus", "sauce", "dressing", "ost", "cheese", "kake", "cake", "suppe", "soup", "salat", "salad",
  "brød", "bakst", "pasta", "pizza", "grøt", "pai", "terte", "dessert", "matrett", "rett", "mat",
  "drikke", "drikk", "cocktail", "drink", "øl", "vin", "te", "kaffe", "brus", "sjokolade", "godteri",
  "krydder", "krydderurt", "urt", "frukt", "grønnsak", "rotgrønnsak", "bær", "nøtt", "frø", "sopp",
  "dyr", "pattedyr", "fugl", "fisk", "insekt", "slange", "krypdyr", "amfibium", "dinosaur", "katt",
  "hund", "hest", "hai", "sel", "ugle", "papegøye", "antilope", "pungdyr", "bjørn", "gnager", "ape",
  "primat", "hval", "delfin", "blomst", "plante", "tre", "stueplante", "rom", "hus", "møbel",
  "verktøy", "klesplagg", "plagg", "sko", "fottøy", "hodeplagg", "hatt", "lue", "instrument",
  "musikkinstrument", "dans", "farge", "båt", "skip", "fartøy", "spill", "kortspill", "brettspill",
  "videospill", "dataspill", "film", "sang", "låt", "bok", "roman", "skuespill", "eventyr", "opera",
  "ballett", "musikal", "by", "land", "fjell", "fjord", "elv", "innsjø", "øy", "foss", "bro", "bru",
  "vulkan", "ørken", "halvøy", "isbre", "stavkirke", "fotballklubb", "klubb", "yrke", "sykdom",
  "språk", "valuta", "religion", "edelstein", "mineral", "bergart", "grunnstoff", "måne", "stjerne",
  "planet", "stjernebilde", "organ", "muskel", "knokkel", "kroppsdel", "gud", "gudinne", "keiser",
  "farao", "konge", "dronning", "president", "statsminister", "forfatter", "komponist", "maler",
  "filosof", "skuespiller", "artist", "band", "figur", "karakter", "person", "selskap", "firma",
])

// ---------------------------------------------------------------------------
// 3. Bokmålsordboka category rules (strict definition + final_lexeme filters)
// ---------------------------------------------------------------------------

type BmRegel = {
  prompts: string[]
  match: (e: BmOppforing) => boolean
  ekskluder?: RegExp
  maks?: number
}

const IKKE_OVERFORT = /\b(overført|foreldet|eldre forhold|skjellsord|nedsettende|slang|folkelig|humoristisk)\b/i

const BM_REGLER: BmRegel[] = [
  {
    prompts: ["Nevn en saus"],
    match: (e) =>
      e.finalLexeme === "saus" &&
      e.lemma !== "saus" &&
      /\bsaus\b/i.test(e.def) &&
      !IKKE_OVERFORT.test(e.def) &&
      !/^(saus|kraft|sky)/i.test(e.lemma),
  },
  {
    prompts: ["Nevn et rom i et hus"],
    match: (e) => {
      const fl = e.finalLexeme
      if (!["rom", "kott", "stue", "bod", "kjeller", "loft", "værelse", "kammer"].includes(fl)) return false
      if (e.lemma === fl) return false
      if (IKKE_OVERFORT.test(e.def)) return false
      if (/\b(skip|båt|bil|fly|tog|bevegelsesfrihet|utfolde|handel|torg|toll|pølse|avis|billett|skole|sykehus|kirke|teater|fabrikk|kontorbygning|fengsel|hotell|restaurant|kafé|butikk|handelshus|militær|kasern|vakt|operasjon|skifte|båre|lik|likhus|rettssal|ting|storting|parlament|klasserom|kloster|slakter|bakeri|fjøs|stall|låve|naust|brygge|kai|havn|fjell|turist|seter|hytte|grav|krypt|bombe)\b/i.test(e.def + " " + e.lemma))
        return false
      return /\b(rom i (et |en )?(hus|bolig|leilighet|bygning|husvære)|kott (til|der|for)|oppholdsrom|stue (i|til|for)|kjeller (til|for|under)|loft (til|over|i)|bod (til|for))\b/i.test(
        e.def,
      )
    },
  },
  {
    prompts: ["Nevn en ost"],
    match: (e) =>
      e.finalLexeme === "ost" &&
      e.lemma !== "ost" &&
      /\b(ost|yst|melk|myse)\b/i.test(e.def) &&
      !/\b(plante|blomst|sopp|fugl|fisk|insekt)\b/i.test(e.def) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en kake"],
    match: (e) =>
      e.finalLexeme === "kake" &&
      e.lemma !== "kake" &&
      /\b(kake|bakverk|deig|krem|marengs|mandler|søt|bake)\b/i.test(e.def) &&
      !/\b(fiskefarse|kjøttfarse|kjøttdeig|fisk|kjøtt|potet|blod|voks|olje|fôr|ku|hest|hund|bæsj|møkk|iskake|søle|leire|snø|bivoks)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en suppe"],
    match: (e) =>
      e.finalLexeme === "suppe" &&
      e.lemma !== "suppe" &&
      /\bsuppe\b/i.test(e.def) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en salat"],
    match: (e) =>
      e.finalLexeme === "salat" &&
      e.lemma !== "salat" &&
      /\b(salat|matrett|grønnsak)\b/i.test(e.def) &&
      !/\b(plante|urt i)\b/i.test(e.def) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en type brød eller bakst"],
    match: (e) =>
      ["brød", "bolle", "kringle", "lefse", "lompe", "rundstykke", "knekkebrød", "kake", "stomp"].includes(e.finalLexeme) &&
      e.lemma !== e.finalLexeme &&
      /\b(brød|bakverk|deig|bolle|lefse|kringle)\b/i.test(e.def) &&
      !/\b(fisk|kjøtt|alter|nattverd|voks|olje|bæsj|møkk|kniv|fjøl|skive|kurv|pose|boks|maskin|form|ovn|skalk|smule)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en type grøt"],
    match: (e) =>
      e.finalLexeme === "grøt" &&
      e.lemma !== "grøt" &&
      /\bgrøt\b/i.test(e.def) &&
      !/\b(barsel|søle|snø|is|papir|tre)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en type sko"],
    match: (e) =>
      ["sko", "støvel", "sandal", "tøffel", "støvlett"].includes(e.finalLexeme) &&
      e.lemma !== e.finalLexeme &&
      /\b(sko|fottøy|støvel|sandal|tøffel)\b/i.test(e.def) &&
      !/\b(hest|hov|brems|kabel|stolpe|ski|stang|krykke|båt|skip)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en type hodeplagg"],
    match: (e) =>
      (["hatt", "lue", "kyse", "hjelm", "skaut", "hette", "kalott", "turban", "beret"].includes(e.finalLexeme) ||
        /\bhodeplagg\b/i.test(e.def)) &&
      /\b(hodeplagg|hatt|lue|hjelm|skaut|kyse)\b/i.test(e.def) &&
      !/\b(sopp|blomst|plante|fugl|fisk|pipe|skorstein|lampe|skrue|spiker|ventil|båt)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn et klesplagg"],
    match: (e) =>
      /(?:^|\|\s*)(?:(?:et|en|ei|lett|tungt|varmt|sidt|kort|langt|løst|trangt|ermeløst|strikket|vevd|fôret|vanntett)\s+){0,2}(?:klesplagg|ytterplagg|underplagg|overplagg|plagg (?:til|som|for))\b/i.test(
        e.def,
      ) &&
      !IKKE_OVERFORT.test(e.def) &&
      e.lemma.length <= 22,
  },
  {
    prompts: ["Nevn et møbel"],
    match: (e) =>
      /(?:^|\|\s*)(?:(?:et|en|ei|lite|stort|lavt|høyt|polstret)\s+){0,2}(?:møbel|sittemøbel|liggemøbel|oppbevaringsmøbel)\b/i.test(e.def) &&
      !IKKE_OVERFORT.test(e.def) &&
      !/møbel$/i.test(e.lemma),
  },
  {
    prompts: ["Nevn et musikkinstrument"],
    match: (e) =>
      /(?:^|\|\s*)(?:(?:et|en|ei|gammelt|lite|stort|elektrisk|akustisk|klassisk|tradisjonelt|folkelig)\s+){0,2}(?:musikkinstrument|blåseinstrument|strengeinstrument|strykeinstrument|slaginstrument|tangentinstrument|treblåseinstrument|messingblåseinstrument|klimpreinstrument)\b/i.test(
        e.def,
      ) &&
      !/instrument$/i.test(e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn et kjøkkenredskap"],
    match: (e) =>
      /(?:^|\|\s*)(?:(?:et|en|ei|lite|stort)\s+){0,2}(?:kjøkkenredskap|redskap til (?:å |matlaging|baking|steking|koking|skjære|vispe|rive|skrelle|øse|røre))\b/i.test(e.def) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn et verktøy"],
    match: (e) =>
      (/(?:^|\|\s*)(?:(?:et|en|ei|lite|stort)\s+){0,2}(?:verktøy (?:til|for|som)|håndverktøy|snekkerverktøy|smedverktøy)\b/i.test(e.def) ||
        (["hammer", "sag", "tang", "høvel", "meisel", "fil", "skiftenøkkel", "skrutrekker", "øks", "bor"].includes(e.finalLexeme) &&
          /(?:^|\|\s*)(?:verktøy|redskap|hammer|sag|tang|høvel|meisel|fil|øks|bor)\b/i.test(e.def))) &&
      !/verktøy$/i.test(e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en type båt eller skip"],
    match: (e) =>
      ["båt", "skip", "skute", "ferje", "ferge", "skøyte", "jolle", "snekke", "fregatt", "kutter"].includes(e.finalLexeme) &&
      e.lemma !== e.finalLexeme &&
      /(?:^|\|\s*)(?:(?:et|en|ei|lite|stort|mindre|større|åpen|dekket|rask)\s+){0,2}(?:fartøy|båt|skip|skute|ferje|ferge|krigsskip|handelsskip|fiskefartøy|seilbåt|motorbåt|robåt)\b/i.test(
        e.def,
      ) &&
      !/\b(appelsin|saus|flaske|modell|leke|papir|bark|grav|kirke|katedral|romskip|luftskip|ørken)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en dans"],
    match: (e) =>
      (e.finalLexeme === "dans" || /(?:^|\|\s*)(?:(?:en|ei|gammel|livlig|rask|rolig)\s+)?(?:folkedans|selskapsdans|runddans|bygdedans|pardans|linjedans|ringdans)\b/i.test(e.def)) &&
      e.lemma !== "dans" &&
      /(?:^|\|\s*)(?:(?:en|ei|gammel|livlig|rask|rolig|norsk|svensk|irsk|skotsk|spansk|fransk|polsk|amerikansk|latinamerikansk)\s+){0,2}(?:dans|folkedans|selskapsdans|runddans|bygdedans|pardans|ringdans)\b/i.test(
        e.def,
      ) &&
      !/\b(død|heks|alve|krig|regn|paring|bie|mygg|våpen|sverd|skole|sal|gulv|sko|musikk|trinn)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en sopp"],
    match: (e) =>
      (e.finalLexeme === "sopp" || /(?:^|\|\s*)(?:matsopp|giftsopp|hattsopp|skivesopp|rørsopp|poresopp|piggsopp)\b/i.test(e.def)) &&
      /(?:^|\|\s*)(?:(?:en|ei|spiselig|giftig|stor|liten|gul|rød|brun|hvit|svart)\s+){0,2}(?:sopp|matsopp|giftsopp|hattsopp|skivesopp|rørsopp|poresopp|piggsopp)\b/i.test(e.def) &&
      !/\b(fot|hud|negle|infeksjon|sykdom|hus|råte|gjær|mugg|alge|parasitt|sopp-?plukking)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn et bær"],
    match: (e) =>
      e.finalLexeme === "bær" &&
      e.lemma !== "bær" &&
      /\b(bær|frukt|busk|plante)\b/i.test(e.def) &&
      !/\b(sykdom|utslett|sår|gall|giftig)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en edelstein eller et smykkestein"],
    match: (e) =>
      /(?:^|\|\s*)(?:(?:en|ei|kostbar|sjelden|grønn|rød|blå|gul|hvit|svart|klar|gjennomsiktig|fargeløs)\s+){0,2}(?:edelstein|edelsten|smykkestein|smykkesten|halvedelstein)\b/i.test(
        e.def,
      ) && !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn et krydder (ikke en krydderurt)"],
    match: (e) =>
      /(?:^|\|\s*)(?:(?:et|sterkt|aromatisk|søtt|skarpt)\s+){0,2}krydder\b/i.test(e.def) &&
      !/\b(krydderurt|urt|blad|plante med aromatiske blad|hylle|glass|boks|kvern|blanding|kake|sild|ost|vin|øl|snaps)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en krydderurt"],
    match: (e) => /(?:^|\|\s*)(?:(?:en|ei|aromatisk|flerårig|ettårig)\s+){0,2}(?:krydderurt|krydderplante)\b/i.test(e.def) && !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en sykdom"],
    match: (e) =>
      /(?:^|\|\s*)(?:(?:en|ei|akutt|kronisk|alvorlig|smittsom|arvelig|sjelden|farlig|ondartet|godartet)\s+){0,2}(?:infeksjonssykdom|virussykdom|bakteriesykdom|barnesykdom|hudsykdom|lungesykdom|hjertesykdom|nervesykdom|kjønnssykdom|mangelsykdom|stoffskiftesykdom|sykdom (?:som|i|med|på|forårsaket))\b/i.test(
        e.def,
      ) &&
      !/sykdom$/i.test(e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn et værfenomen"],
    match: (e) =>
      /\b(nedbør|uvær|vindstyrke|storm|vind som|tåke|frost|rim|hagl|sludd|regn|snøfall|lyn|torden|skyform|virvelvind)\b/i.test(e.def) &&
      !/\b(jakke|frakk|kåpe|støvel|hatt|dress|varsel|melding|kart|stasjon|skade|forsikring)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en pølsetype"],
    match: (e) =>
      e.finalLexeme === "pølse" &&
      e.lemma !== "pølse" &&
      /\bpølse\b/i.test(e.def) &&
      !/\b(bu|bod|kiosk|brød|lompe|gryte|klype|skinn|snabb|vev)\b/i.test(e.def + " " + e.lemma) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en type bolig"],
    match: (e) =>
      /\b(bolig|bolighus|våningshus|leilighet|husvære|enebolig|rekkehus|tomannsbolig)\b/i.test(e.def) &&
      ["hus", "bolig", "hytte", "leilighet", "gård", "villa", "stue", "koie", "gamme", "telt", "båthus"].includes(e.finalLexeme) &&
      !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en adelstittel eller kongelig tittel"],
    match: (e) => /\b(adelstittel|fyrstetittel|kongetittel|kongelig tittel)\b/i.test(e.def) && !IKKE_OVERFORT.test(e.def),
  },
  {
    prompts: ["Nevn en militær grad"],
    match: (e) => /\b(offisersgrad|militær grad|befalsgrad|grad i (hæren|sjøforsvaret|luftforsvaret|forsvaret|marinen))\b/i.test(e.def) && !IKKE_OVERFORT.test(e.def),
  },
]

// ---------------------------------------------------------------------------
// 4. Wikidata SPARQL queries mapped to 6/7-stegern prompts (daily + duel)
//    Uses direct P31 / P279 patterns (fast, no slow P279* on huge classes).
// ---------------------------------------------------------------------------

type WdRegel = {
  id: string
  prompts: string[]
  where: string
  limit?: number
  minSl?: number
  tillatEn?: boolean
  minSlEn?: number
}

const p31or279 = (qid: string) => `{ ?item wdt:P31 wd:${qid} } UNION { ?item wdt:P279 wd:${qid} } .`

const WD_REGLER: WdRegel[] = [
  // --- Mat & drikke ---
  { id: "sauser", prompts: ["Nevn en saus"], where: p31or279("Q178359"), limit: 350, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "oster", prompts: ["Nevn en ost"], where: p31or279("Q10943"), limit: 350, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "supper", prompts: ["Nevn en suppe"], where: p31or279("Q41415"), limit: 250, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "salater", prompts: ["Nevn en salat"], where: p31or279("Q9266"), limit: 200, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "kaker", prompts: ["Nevn en kake"], where: p31or279("Q13276"), limit: 250, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "smakaker", prompts: ["Nevn en småkake eller kjeks"], where: "{ ?item wdt:P279 wd:Q13266 } UNION { ?item wdt:P31 wd:Q13266 } UNION { ?item wdt:P279 wd:Q12200 } .", limit: 250, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "pasta", prompts: ["Nevn en type pasta"], where: "{ ?item wdt:P279 wd:Q178 } UNION { ?item wdt:P31 wd:Q178 } UNION { ?item wdt:P31 wd:Q3195467 } .", limit: 250, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "pizza", prompts: ["Nevn en pizza"], where: p31or279("Q177"), limit: 150, minSl: 3, tillatEn: true, minSlEn: 6 },
  { id: "cocktails", prompts: ["Nevn en cocktail eller drink"], where: p31or279("Q134768"), limit: 300, minSl: 4, tillatEn: true, minSlEn: 7 },
  { id: "olstiler", prompts: ["Nevn en ølstil eller øltype"], where: "{ ?item wdt:P31 wd:Q1306398 } UNION { ?item wdt:P279 wd:Q44 } .", limit: 200, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "druer", prompts: ["Nevn en druesort som brukes til vin"], where: "{ ?item wdt:P31 wd:Q10978 } UNION { ?item wdt:P31 wd:Q30046 } .", limit: 250, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "te", prompts: ["Nevn en tesort eller urtete"], where: "{ ?item wdt:P279 wd:Q6097 } UNION { ?item wdt:P31 wd:Q6097 } UNION { ?item wdt:P279 wd:Q379932 } .", limit: 200, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "polser", prompts: ["Nevn en pølsetype"], where: p31or279("Q131419"), limit: 200, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "desserter", prompts: ["Nevn en dessert"], where: p31or279("Q182940"), limit: 300, minSl: 6, tillatEn: true, minSlEn: 12 },
  { id: "brod", prompts: ["Nevn en type brød eller bakst"], where: p31or279("Q7802"), limit: 250, minSl: 6, tillatEn: true, minSlEn: 12 },
  { id: "kaffedrikk", prompts: ["Nevn en kaffedrikk"], where: p31or279("Q15063611"), limit: 150, minSl: 4, tillatEn: true, minSlEn: 7 },
  { id: "brennevin", prompts: ["Nevn et brennevin", "Nevn et brennevin eller en likør"], where: "{ ?item wdt:P279 wd:Q56139 } UNION { ?item wdt:P31 wd:Q56139 } UNION { ?item wdt:P279 wd:Q178780 } UNION { ?item wdt:P31 wd:Q178780 } .", limit: 250, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "krydder", prompts: ["Nevn et krydder (ikke en krydderurt)"], where: p31or279("Q42527"), limit: 200, minSl: 5, tillatEn: false },
  { id: "italiensk", prompts: ["Nevn en italiensk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q38 .", limit: 250, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "fransk", prompts: ["Nevn en fransk rett eller et fransk bakverk"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q142 .", limit: 250, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "kinesisk", prompts: ["Nevn en kinesisk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q148 .", limit: 200, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "japansk", prompts: ["Nevn en japansk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q17 .", limit: 250, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "indisk", prompts: ["Nevn en indisk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q668 .", limit: 200, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "meksikansk", prompts: ["Nevn en meksikansk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q96 .", limit: 200, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "thailandsk", prompts: ["Nevn en thailandsk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q869 .", limit: 150, minSl: 3, tillatEn: true, minSlEn: 7 },
  { id: "gresk_rett", prompts: ["Nevn en gresk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q41 .", limit: 150, minSl: 3, tillatEn: true, minSlEn: 7 },
  { id: "spansk_rett", prompts: ["Nevn en spansk tapasrett eller spansk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q29 .", limit: 200, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "tysk_rett", prompts: ["Nevn en tysk rett", "Nevn en tysk eller østerriksk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q183 .", limit: 200, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "koreansk_rett", prompts: ["Nevn en koreansk rett", "Nevn en koreansk eller vietnamesisk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q884 .", limit: 150, minSl: 3, tillatEn: true, minSlEn: 7 },
  { id: "vietnamesisk_rett", prompts: ["Nevn en vietnamesisk rett", "Nevn en koreansk eller vietnamesisk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q881 .", limit: 120, minSl: 3, tillatEn: true, minSlEn: 7 },
  { id: "tyrkisk_rett", prompts: ["Nevn en tyrkisk rett", "Nevn en rett fra Midtøsten eller Tyrkia"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q43 .", limit: 180, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "svensk_rett", prompts: ["Nevn en svensk rett", "Nevn en svensk, dansk eller finsk rett eller bakst"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q34 .", limit: 150, minSl: 2, tillatEn: true, minSlEn: 7 },
  { id: "dansk_rett", prompts: ["Nevn en dansk rett", "Nevn en svensk, dansk eller finsk rett eller bakst"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q35 .", limit: 150, minSl: 2, tillatEn: true, minSlEn: 7 },
  { id: "amerikansk_rett", prompts: ["Nevn en amerikansk rett"], where: "?item wdt:P31 wd:Q746549 . ?item wdt:P495 wd:Q30 .", limit: 200, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "eplesort", prompts: ["Nevn en eplesort"], where: "?item wdt:P31 wd:Q158438 .", limit: 200, minSl: 3, tillatEn: true, minSlEn: 7 },
  { id: "nudelrett", prompts: ["Nevn en nudelrett eller type nudler"], where: "{ ?item wdt:P279 wd:Q192874 } UNION { ?item wdt:P31 wd:Q192874 } UNION { ?item wdt:P31 wd:Q7049675 } .", limit: 180, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "vinregion", prompts: ["Nevn en vinregion eller et vindistrikt"], where: "?item wdt:P31 wd:Q2140699 .", limit: 250, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "olmerke", prompts: ["Nevn et ølmerke eller et bryggeri"], where: "{ ?item wdt:P31 wd:Q131734 } UNION { ?item wdt:P31 wd:Q15075508 } .", limit: 250, minSl: 8, tillatEn: true, minSlEn: 14 },

  // --- Dyr & natur ---
  { id: "katteraser", prompts: ["Nevn en kattrase"], where: "?item wdt:P31 wd:Q43577 .", limit: 180, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "hunderaser", prompts: ["Nevn en hunderase"], where: "?item wdt:P31 wd:Q39367 .", limit: 400, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "hesteraser", prompts: ["Nevn en hesterase"], where: "?item wdt:P31 wd:Q1160573 .", limit: 250, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "dinosaurer", prompts: ["Nevn en dinosaur"], where: "?item wdt:P105 wd:Q34740 . ?item wdt:P171+ wd:Q430 .", limit: 300, minSl: 10, tillatEn: true, minSlEn: 16 },
  { id: "stjernebilder", prompts: ["Nevn et stjernebilde"], where: "?item wdt:P31 wd:Q8928 .", limit: 120, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "maner", prompts: ["Nevn en måne i solsystemet"], where: "?item wdt:P397 ?p . ?p wdt:P31 wd:Q634 . ?item wdt:P31 wd:Q2537 .", limit: 200, minSl: 6, tillatEn: true, minSlEn: 10 },
  { id: "grunnstoff", prompts: ["Nevn et grunnstoff"], where: "?item wdt:P31 wd:Q11344 .", limit: 130, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "edelstein", prompts: ["Nevn en edelstein eller et smykkestein"], where: p31or279("Q83437"), limit: 180, minSl: 5, tillatEn: false },
  { id: "mineraler", prompts: ["Nevn en bergart eller et mineral"], where: "{ ?item wdt:P31 wd:Q7946 } UNION { ?item wdt:P31 wd:Q8063 } .", limit: 300, minSl: 12, tillatEn: false },
  { id: "skytyper", prompts: ["Nevn en skytype"], where: p31or279("Q8074"), limit: 100, minSl: 5, tillatEn: true, minSlEn: 12 },

  // --- Historie, mytologi, personer ---
  { id: "romerske_keisere", prompts: ["Nevn en romersk keiser"], where: "?item wdt:P39 wd:Q842606 .", limit: 180, minSl: 3, tillatEn: true, minSlEn: 8 },
  { id: "faraoer", prompts: ["Nevn en egyptisk farao"], where: "?item wdt:P39 wd:Q37110 .", limit: 220, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "greske_guder", prompts: ["Nevn en gresk gud eller gudinne"], where: "{ ?item wdt:P31 wd:Q22989102 } UNION { ?item wdt:P31 wd:Q101600 } .", limit: 200, minSl: 8, tillatEn: true, minSlEn: 15 },
  { id: "norrone_guder", prompts: ["Nevn en norrøn gud, gudinne eller et vesen fra norrøn mytologi"], where: "{ ?item wdt:P31 wd:Q16513881 } UNION { ?item wdt:P31 wd:Q2724400 } .", limit: 200, minSl: 5, tillatEn: false },
  { id: "egyptiske_guder", prompts: ["Nevn en egyptisk gud eller gudinne"], where: "?item wdt:P31 wd:Q146083 .", limit: 180, minSl: 6, tillatEn: true, minSlEn: 12 },
  { id: "romerske_guder", prompts: ["Nevn en romersk gud eller gudinne"], where: "?item wdt:P31 wd:Q11688446 .", limit: 180, minSl: 6, tillatEn: true, minSlEn: 12 },
  { id: "norske_konger", prompts: ["Nevn en norsk konge"], where: "?item wdt:P39 wd:Q1294765 .", limit: 100, minSl: 3, tillatEn: false },
  { id: "norske_statsministre", prompts: ["Nevn en norsk statsminister"], where: "?item wdt:P39 wd:Q1055794 .", limit: 80, minSl: 3, tillatEn: false },
  { id: "us_presidenter", prompts: ["Nevn en amerikansk president"], where: "?item wdt:P39 wd:Q11696 .", limit: 60, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "uk_statsministre", prompts: ["Nevn en britisk statsminister"], where: "?item wdt:P39 wd:Q14211 .", limit: 80, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "uk_monarker", prompts: ["Nevn en engelsk eller britisk konge eller dronning"], where: "{ ?item wdt:P39 wd:Q18810062 } UNION { ?item wdt:P39 wd:Q9134365 } UNION { ?item wdt:P39 wd:Q110324075 } .", limit: 100, minSl: 8, tillatEn: true, minSlEn: 10 },
  { id: "norske_forfattere", prompts: ["Nevn en norsk forfatter"], where: "?item wdt:P27 wd:Q20 . ?item wdt:P106 wd:Q36180 .", limit: 350, minSl: 4, tillatEn: false },
  { id: "klassisk_komponist", prompts: ["Nevn en klassisk komponist"], where: "?item wdt:P106 wd:Q36834 . ?item wdt:P136 wd:Q9730 .", limit: 300, minSl: 15, tillatEn: true, minSlEn: 20 },
  { id: "filmkomponist", prompts: ["Nevn en kjent filmkomponist"], where: "?item wdt:P106 wd:Q1415090 .", limit: 250, minSl: 12, tillatEn: true, minSlEn: 18 },
  { id: "malere", prompts: ["Nevn en maler eller billedkunstner"], where: "?item wdt:P106 wd:Q1028181 .", limit: 300, minSl: 30, tillatEn: true, minSlEn: 35 },
  { id: "filosofer", prompts: ["Nevn en filosof"], where: "?item wdt:P106 wd:Q4964182 .", limit: 300, minSl: 28, tillatEn: true, minSlEn: 32 },
  { id: "astronauter", prompts: ["Nevn en astronaut eller kosmonaut"], where: "?item wdt:P106 wd:Q11631 .", limit: 250, minSl: 15, tillatEn: true, minSlEn: 20 },
  { id: "oppdagere", prompts: ["Nevn en kjent oppdagelsesreisende"], where: "?item wdt:P106 wd:Q11900058 .", limit: 250, minSl: 18, tillatEn: true, minSlEn: 25 },
  { id: "jazzmusikere", prompts: ["Nevn en kjent jazzmusiker"], where: "?item wdt:P106 wd:Q15981151 .", limit: 250, minSl: 12, tillatEn: true, minSlEn: 18 },
  { id: "tennisspillere", prompts: ["Nevn en kjent tennisspiller", "Nevn en tennisspiller"], where: "?item wdt:P106 wd:Q10833314 .", limit: 300, minSl: 22, tillatEn: true, minSlEn: 28 },
  { id: "boksere", prompts: ["Nevn en kjent bokser"], where: "?item wdt:P106 wd:Q11338576 .", limit: 250, minSl: 20, tillatEn: true, minSlEn: 25 },
  { id: "filmregissorer", prompts: ["Nevn en filmregissør"], where: "?item wdt:P106 wd:Q2526255 .", limit: 300, minSl: 40, tillatEn: true, minSlEn: 45 },
  { id: "sjakk_vm", prompts: ["Nevn en verdensmester i sjakk"], where: "?item wdt:P166 wd:Q190042 .", limit: 60, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "f1_vm", prompts: ["Nevn en verdensmester i Formel 1"], where: "?item wdt:P166 wd:Q63791215 .", limit: 60, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "norske_nobel", prompts: ["Nevn en norsk nobelprisvinner"], where: "?item wdt:P27 wd:Q20 . ?item wdt:P166 ?aw . ?aw wdt:P279* wd:Q7191 .", limit: 40, minSl: 3, tillatEn: false },

  // --- Film, TV, musikk, bøker, spill ---
  { id: "hp_figurer_v2", prompts: ["Nevn en person i Harry Potter-bøkene"], where: "?item wdt:P1080 wd:Q5410773 . { ?item wdt:P31 wd:Q15632617 } UNION { ?item wdt:P31 wd:Q95074 } .", limit: 250, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "starwars_figurer_v2", prompts: ["Nevn en Star Wars-figur"], where: "?item wdt:P1080 wd:Q19786052 . { ?item wdt:P31 wd:Q15632617 } UNION { ?item wdt:P31 wd:Q95074 } UNION { ?item wdt:P31 wd:Q15773347 } .", limit: 250, minSl: 6, tillatEn: true, minSlEn: 10 },
  { id: "lotr_figurer_v2", prompts: ["Nevn en figur fra Ringenes herre"], where: "?item wdt:P1080 wd:Q81738 . { ?item wdt:P31 wd:Q15632617 } UNION { ?item wdt:P31 wd:Q95074 } UNION { ?item wdt:P31 wd:Q3658341 } .", limit: 250, minSl: 6, tillatEn: true, minSlEn: 10 },
  { id: "simpsons_figurer_v2", prompts: ["Nevn en figur i The Simpsons"], where: "?item wdt:P1441 wd:Q886 . { ?item wdt:P31 wd:Q15632617 } UNION { ?item wdt:P31 wd:Q15773317 } UNION { ?item wdt:P31 wd:Q95074 } .", limit: 200, minSl: 3, tillatEn: true, minSlEn: 6 },
  { id: "got_figurer_v2", prompts: ["Nevn en person i Game of Thrones"], where: "?item wdt:P1080 wd:Q18647334 . { ?item wdt:P31 wd:Q15632617 } UNION { ?item wdt:P31 wd:Q15773317 } UNION { ?item wdt:P31 wd:Q3658341 } .", limit: 200, minSl: 5, tillatEn: true, minSlEn: 8 },
  { id: "marvel_helter", prompts: ["Nevn en Marvel-superhelt"], where: "?item wdt:P1080 wd:Q931597 . ?item wdt:P31 wd:Q1114461 .", limit: 300, minSl: 8, tillatEn: true, minSlEn: 14 },
  { id: "dc_helter", prompts: ["Nevn en superhelt fra DC"], where: "?item wdt:P1080 wd:Q1155484 . ?item wdt:P31 wd:Q1114461 .", limit: 250, minSl: 8, tillatEn: true, minSlEn: 14 },
  { id: "mario_figurer_v2", prompts: ["Nevn en figur fra Super Mario-spillene"], where: "?item wdt:P1080 wd:Q16772508 . { ?item wdt:P31 wd:Q1569167 } UNION { ?item wdt:P31 wd:Q95074 } .", limit: 150, minSl: 4, tillatEn: true, minSlEn: 8 },
  { id: "pixar_filmer", prompts: ["Nevn en Pixar-film"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P272 wd:Q127552 .", limit: 80, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "ghibli_filmer", prompts: ["Nevn en film fra Studio Ghibli"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P272 wd:Q182950 .", limit: 60, minSl: 8, tillatEn: true, minSlEn: 10 },
  { id: "dreamworks_filmer", prompts: ["Nevn en animasjonsfilm fra DreamWorks"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P272 wd:Q500088 .", limit: 80, minSl: 8, tillatEn: true, minSlEn: 10 },
  { id: "spielberg_filmer", prompts: ["Nevn en film av Steven Spielberg"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P57 wd:Q8877 .", limit: 80, minSl: 8, tillatEn: true, minSlEn: 10 },
  { id: "nolan_tarantino", prompts: ["Nevn en film av Christopher Nolan eller Quentin Tarantino"], where: "?item wdt:P31 wd:Q11424 . { ?item wdt:P57 wd:Q25191 } UNION { ?item wdt:P57 wd:Q3772 } .", limit: 60, minSl: 8, tillatEn: true, minSlEn: 10 },
  { id: "tom_hanks_filmer", prompts: ["Nevn en film med Tom Hanks"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P161 wd:Q2263 .", limit: 120, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "dicaprio_filmer", prompts: ["Nevn en film med Leonardo DiCaprio"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P161 wd:Q38111 .", limit: 80, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "jim_carrey_filmer", prompts: ["Nevn en film med Jim Carrey"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P161 wd:Q40504 .", limit: 80, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "bond_filmer", prompts: ["Nevn en James Bond-film"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P179 wd:Q2484680 .", limit: 50, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "oscar_beste_film", prompts: ["Nevn en film som har vunnet Oscar for beste film (til og med 2025)"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P166 wd:Q102427 .", limit: 120, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "norske_filmer", prompts: ["Nevn en norsk film"], where: "?item wdt:P31 wd:Q11424 . ?item wdt:P495 wd:Q20 .", limit: 350, minSl: 3, tillatEn: false },
  { id: "norske_tv_serier", prompts: ["Nevn en norsk TV-serie", "Nevn en norsk TV-serie eller et norsk TV-program"], where: "?item wdt:P31 wd:Q5398426 . ?item wdt:P495 wd:Q20 .", limit: 300, minSl: 2, tillatEn: false },
  { id: "shakespeare", prompts: ["Nevn et skuespill av Shakespeare"], where: "?item wdt:P31 wd:Q25379 . ?item wdt:P50 wd:Q692 .", limit: 60, minSl: 10, tillatEn: true, minSlEn: 10 },
  { id: "ibsen", prompts: ["Nevn et skuespill av Henrik Ibsen"], where: "?item wdt:P31 wd:Q25379 . ?item wdt:P50 wd:Q36661 .", limit: 50, minSl: 5, tillatEn: true, minSlEn: 10 },
  { id: "stephen_king", prompts: ["Nevn en bok av Stephen King"], where: "?item wdt:P50 wd:Q39829 . ?item wdt:P31 wd:Q7725634 .", limit: 120, minSl: 6, tillatEn: true, minSlEn: 10 },
  { id: "roald_dahl", prompts: ["Nevn en bok av Roald Dahl"], where: "?item wdt:P50 wd:Q25161 . ?item wdt:P31 wd:Q7725634 .", limit: 80, minSl: 5, tillatEn: true, minSlEn: 8 },
  { id: "operaer", prompts: ["Nevn en opera"], where: "?item wdt:P31 wd:Q1344 .", limit: 250, minSl: 12, tillatEn: true, minSlEn: 18 },
  { id: "musikaler", prompts: ["Nevn en musikal"], where: "?item wdt:P31 wd:Q2743 .", limit: 250, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "balletter", prompts: ["Nevn en ballett"], where: "?item wdt:P31 wd:Q15079786 .", limit: 150, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "brettspill", prompts: ["Nevn et brettspill"], where: "?item wdt:P31 wd:Q131436 .", limit: 250, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "kortspill", prompts: ["Nevn et kortspill"], where: p31or279("Q142714"), limit: 200, minSl: 6, tillatEn: true, minSlEn: 12 },
  { id: "sjakkapninger", prompts: ["Nevn en sjakkåpning"], where: "?item wdt:P31 wd:Q103632 .", limit: 200, minSl: 6, tillatEn: true, minSlEn: 10 },
  { id: "videospill", prompts: ["Nevn et dataspill eller videospill", "Nevn et videospill"], where: "?item wdt:P31 wd:Q7889 .", limit: 350, minSl: 25, tillatEn: true, minSlEn: 28 },
  { id: "konsoller", prompts: ["Nevn en videospillkonsoll"], where: "?item wdt:P31 wd:Q8076 .", limit: 150, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "musikksjanger", prompts: ["Nevn en musikksjanger"], where: "?item wdt:P31 wd:Q188451 .", limit: 300, minSl: 12, tillatEn: true, minSlEn: 18 },
  { id: "instrumenter", prompts: ["Nevn et musikkinstrument"], where: "{ ?item wdt:P31 wd:Q110295396 } UNION { ?item wdt:P279 wd:Q34379 } .", limit: 300, minSl: 10, tillatEn: false },
  { id: "danser", prompts: ["Nevn en dans"], where: "{ ?item wdt:P31 wd:Q107357104 } UNION { ?item wdt:P279 wd:Q11639 } .", limit: 200, minSl: 8, tillatEn: true, minSlEn: 14 },
  { id: "malerier", prompts: ["Nevn et kjent maleri"], where: "?item wdt:P31 wd:Q3305213 .", limit: 200, minSl: 22, tillatEn: true, minSlEn: 28 },
  { id: "norske_band", prompts: ["Nevn en norsk artist eller et norsk band"], where: "{ ?item wdt:P31 wd:Q215380 . ?item wdt:P495 wd:Q20 } UNION { ?item wdt:P27 wd:Q20 . ?item wdt:P106 wd:Q177220 } .", limit: 350, minSl: 5, tillatEn: false },
  { id: "svenske_band", prompts: ["Nevn en svensk artist eller et svensk band"], where: "{ ?item wdt:P31 wd:Q215380 . ?item wdt:P495 wd:Q34 } UNION { ?item wdt:P27 wd:Q34 . ?item wdt:P106 wd:Q177220 } .", limit: 300, minSl: 10, tillatEn: true, minSlEn: 15 },
  { id: "rockeband", prompts: ["Nevn et rockeband"], where: "?item wdt:P31 wd:Q5741069 .", limit: 300, minSl: 22, tillatEn: true, minSlEn: 26 },
  { id: "rappere", prompts: ["Nevn en rapper eller hiphop-artist", "Nevn en rapper eller en rapgruppe"], where: "?item wdt:P106 wd:Q2252262 .", limit: 300, minSl: 22, tillatEn: true, minSlEn: 26 },
  { id: "abba_later_v2", prompts: ["Nevn en ABBA-låt"], where: "?item wdt:P175 wd:Q18233 . { ?item wdt:P31 wd:Q7366 } UNION { ?item wdt:P31 wd:Q134556 } .", limit: 150, minSl: 4, tillatEn: true, minSlEn: 6 },
  { id: "beatles_later_v2", prompts: ["Nevn en Beatles-låt"], where: "?item wdt:P175 wd:Q1299 . { ?item wdt:P31 wd:Q7366 } UNION { ?item wdt:P31 wd:Q134556 } .", limit: 250, minSl: 6, tillatEn: true, minSlEn: 8 },
  { id: "queen_later_v2", prompts: ["Nevn en Queen-låt"], where: "?item wdt:P175 wd:Q15862 . { ?item wdt:P31 wd:Q7366 } UNION { ?item wdt:P31 wd:Q134556 } .", limit: 180, minSl: 5, tillatEn: true, minSlEn: 7 },
  { id: "mj_later_v2", prompts: ["Nevn en Michael Jackson-låt"], where: "?item wdt:P175 wd:Q2831 . { ?item wdt:P31 wd:Q7366 } UNION { ?item wdt:P31 wd:Q134556 } .", limit: 150, minSl: 6, tillatEn: true, minSlEn: 8 },
  { id: "aha_later_v2", prompts: ["Nevn en a-ha-låt"], where: "?item wdt:P175 wd:Q44892 . { ?item wdt:P31 wd:Q7366 } UNION { ?item wdt:P31 wd:Q134556 } .", limit: 100, minSl: 2, tillatEn: true, minSlEn: 4 },
  { id: "elvis_later_v2", prompts: ["Nevn en Elvis-låt", "Nevn en låt av Elvis Presley"], where: "?item wdt:P175 wd:Q303 . { ?item wdt:P31 wd:Q7366 } UNION { ?item wdt:P31 wd:Q134556 } .", limit: 200, minSl: 5, tillatEn: true, minSlEn: 7 },
  { id: "taylor_later_v2", prompts: ["Nevn en Taylor Swift-låt", "Nevn en låt av Taylor Swift"], where: "?item wdt:P175 wd:Q26876 . { ?item wdt:P31 wd:Q7366 } UNION { ?item wdt:P31 wd:Q134556 } .", limit: 250, minSl: 5, tillatEn: true, minSlEn: 7 },
  { id: "elton_later_v2", prompts: ["Nevn en Elton John-låt"], where: "?item wdt:P175 wd:Q2808 . { ?item wdt:P31 wd:Q7366 } UNION { ?item wdt:P31 wd:Q134556 } .", limit: 180, minSl: 5, tillatEn: true, minSlEn: 7 },

  // --- Geografi, steder, klubber, merker, teknologi ---
  { id: "norske_fjorder", prompts: ["Nevn en norsk fjord"], where: "?item wdt:P31 wd:Q45776 . ?item wdt:P17 wd:Q20 .", limit: 350, minSl: 2, tillatEn: false },
  { id: "norske_innsjoer", prompts: ["Nevn en norsk innsjø"], where: "?item wdt:P31 wd:Q23397 . ?item wdt:P17 wd:Q20 .", limit: 300, minSl: 3, tillatEn: false },
  { id: "norske_elver", prompts: ["Nevn en norsk elv"], where: "?item wdt:P31 wd:Q4022 . ?item wdt:P17 wd:Q20 .", limit: 300, minSl: 3, tillatEn: false },
  { id: "norske_oyer", prompts: ["Nevn en norsk øy"], where: "?item wdt:P31 wd:Q23442 . ?item wdt:P17 wd:Q20 .", limit: 350, minSl: 3, tillatEn: false },
  { id: "norske_fjell", prompts: ["Nevn et norsk fjell eller en fjelltopp"], where: "?item wdt:P31 wd:Q8502 . ?item wdt:P17 wd:Q20 .", limit: 350, minSl: 3, tillatEn: false },
  { id: "norske_stavkirker", prompts: ["Nevn en norsk stavkirke"], where: "?item wdt:P31 wd:Q746310 . ?item wdt:P17 wd:Q20 .", limit: 80, minSl: 2, tillatEn: false },
  { id: "norske_nasjonalparker", prompts: ["Nevn en norsk nasjonalpark"], where: "?item wdt:P31 wd:Q46169 . ?item wdt:P17 wd:Q20 .", limit: 80, minSl: 2, tillatEn: false },
  { id: "norske_isbreer", prompts: ["Nevn en isbre", "Nevn en isbre i Norge eller på Svalbard"], where: "?item wdt:P31 wd:Q35666 . ?item wdt:P17 wd:Q20 .", limit: 150, minSl: 2, tillatEn: false },
  { id: "norske_flyplasser", prompts: ["Nevn en flyplass i Norge"], where: "?item wdt:P31 wd:Q1248784 . ?item wdt:P17 wd:Q20 .", limit: 120, minSl: 2, tillatEn: false },
  { id: "norske_aviser", prompts: ["Nevn en norsk avis"], where: "?item wdt:P31 wd:Q11032 . ?item wdt:P17 wd:Q20 .", limit: 250, minSl: 2, tillatEn: false },
  { id: "norske_fotballklubber", prompts: ["Nevn en norsk fotballklubb"], where: "?item wdt:P31 wd:Q476028 . ?item wdt:P17 wd:Q20 .", limit: 250, minSl: 2, tillatEn: false },
  { id: "spanske_klubber", prompts: ["Nevn en spansk fotballklubb", "Nevn en fotballklubb i Spania"], where: "?item wdt:P31 wd:Q476028 . ?item wdt:P17 wd:Q29 .", limit: 150, minSl: 10, tillatEn: true, minSlEn: 14 },
  { id: "italienske_klubber", prompts: ["Nevn en italiensk fotballklubb", "Nevn en fotballklubb i Italia"], where: "?item wdt:P31 wd:Q476028 . ?item wdt:P17 wd:Q38 .", limit: 150, minSl: 10, tillatEn: true, minSlEn: 14 },
  { id: "tyske_klubber", prompts: ["Nevn en tysk fotballklubb", "Nevn en fotballklubb i Tyskland"], where: "?item wdt:P31 wd:Q476028 . ?item wdt:P17 wd:Q183 .", limit: 150, minSl: 10, tillatEn: true, minSlEn: 14 },
  { id: "greske_oyer", prompts: ["Nevn en gresk øy"], where: "?item wdt:P31 wd:Q23442 . ?item wdt:P17 wd:Q41 .", limit: 200, minSl: 6, tillatEn: true, minSlEn: 12 },
  { id: "vulkaner", prompts: ["Nevn en vulkan"], where: "?item wdt:P31 wd:Q8072 .", limit: 300, minSl: 12, tillatEn: true, minSlEn: 18 },
  { id: "fjell_verden", prompts: ["Nevn et fjell i verden"], where: "?item wdt:P31 wd:Q8502 .", limit: 350, minSl: 22, tillatEn: true, minSlEn: 28 },
  { id: "fjellkjeder", prompts: ["Nevn en fjellkjede"], where: "?item wdt:P31 wd:Q46831 .", limit: 250, minSl: 15, tillatEn: true, minSlEn: 20 },
  { id: "orkener", prompts: ["Nevn en ørken"], where: "?item wdt:P31 wd:Q8514 .", limit: 180, minSl: 10, tillatEn: true, minSlEn: 15 },
  { id: "fosser", prompts: ["Nevn en kjent foss", "Nevn en foss, i Norge eller i verden"], where: "?item wdt:P31 wd:Q34038 .", limit: 250, minSl: 8, tillatEn: false },
  { id: "broer", prompts: ["Nevn en kjent bro"], where: "?item wdt:P31 wd:Q12280 .", limit: 250, minSl: 15, tillatEn: true, minSlEn: 22 },
  { id: "bilmerker", prompts: ["Nevn et bilmerke"], where: "?item wdt:P31 wd:Q11703410 .", limit: 250, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "mc_merker", prompts: ["Nevn et motorsykkelmerke"], where: "?item wdt:P31 wd:Q1952979 .", limit: 150, minSl: 6, tillatEn: true, minSlEn: 10 },
  { id: "flyselskap", prompts: ["Nevn et flyselskap"], where: "?item wdt:P31 wd:Q46970 .", limit: 300, minSl: 15, tillatEn: true, minSlEn: 20 },
  { id: "prog_sprak", prompts: ["Nevn et programmeringsspråk"], where: "?item wdt:P31 wd:Q9143 .", limit: 250, minSl: 10, tillatEn: true, minSlEn: 12 },
  { id: "valuta", prompts: ["Nevn en valuta"], where: "?item wdt:P31 wd:Q8142 .", limit: 250, minSl: 12, tillatEn: false },
  { id: "kampsport", prompts: ["Nevn en kampsport"], where: "?item wdt:P31 wd:Q11417 .", limit: 180, minSl: 8, tillatEn: true, minSlEn: 14 },
  { id: "museer", prompts: ["Nevn et kjent museum"], where: "?item wdt:P31 wd:Q33506 .", limit: 250, minSl: 28, tillatEn: true, minSlEn: 32 },
  { id: "stadioner", prompts: ["Nevn en kjent idrettsarena eller stadion"], where: "?item wdt:P31 wd:Q483110 .", limit: 250, minSl: 24, tillatEn: true, minSlEn: 30 },
  { id: "flyplasser_verden", prompts: ["Nevn en kjent flyplass"], where: "?item wdt:P31 wd:Q644371 .", limit: 250, minSl: 24, tillatEn: true, minSlEn: 30 },
  { id: "by_italia", prompts: ["Nevn en by i Italia"], where: "?item wdt:P31 wd:Q747074 . ?item wdt:P1082 ?pop . FILTER(?pop > 50000)", limit: 200, minSl: 20, tillatEn: true, minSlEn: 25 },
  { id: "by_usa", prompts: ["Nevn en by i USA"], where: "?item wdt:P31 wd:Q1093829 . ?item wdt:P1082 ?pop . FILTER(?pop > 150000)", limit: 250, minSl: 20, tillatEn: true, minSlEn: 25 },
  { id: "by_spania", prompts: ["Nevn en by i Spania"], where: "?item wdt:P31 wd:Q2074737 . ?item wdt:P1082 ?pop . FILTER(?pop > 50000)", limit: 200, minSl: 20, tillatEn: true, minSlEn: 25 },
  { id: "by_tyskland", prompts: ["Nevn en by i Tyskland"], where: "?item wdt:P31 wd:Q1549591 . ?item wdt:P17 wd:Q183 .", limit: 200, minSl: 20, tillatEn: true, minSlEn: 25 },
  { id: "by_frankrike", prompts: ["Nevn en by i Frankrike"], where: "?item wdt:P31 wd:Q484170 . ?item wdt:P1082 ?pop . FILTER(?pop > 40000)", limit: 200, minSl: 20, tillatEn: true, minSlEn: 25 },
  { id: "by_uk", prompts: ["Nevn en by i Storbritannia"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q145 .", limit: 200, minSl: 20, tillatEn: true, minSlEn: 25 },
  { id: "by_sverige", prompts: ["Nevn en by i Sverige"], where: "?item wdt:P31 wd:Q12813115 . ?item wdt:P1082 ?pop . FILTER(?pop > 10000)", limit: 200, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "by_danmark", prompts: ["Nevn en by i Danmark"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q35 .", limit: 150, minSl: 6, tillatEn: true, minSlEn: 10 },
  { id: "by_finland", prompts: ["Nevn en by i Finland"], where: "?item wdt:P31 wd:Q856076 .", limit: 150, minSl: 8, tillatEn: true, minSlEn: 12 },
  { id: "by_nederland", prompts: ["Nevn en by i Nederland"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q55 .", limit: 150, minSl: 15, tillatEn: true, minSlEn: 20 },
  { id: "by_india", prompts: ["Nevn en by i India"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q668 . ?item wdt:P1082 ?pop . FILTER(?pop > 300000)", limit: 200, minSl: 15, tillatEn: true, minSlEn: 20 },
  { id: "by_brasil", prompts: ["Nevn en by i Brasil"], where: "?item wdt:P31 wd:Q3184121 . ?item wdt:P1082 ?pop . FILTER(?pop > 250000)", limit: 180, minSl: 15, tillatEn: true, minSlEn: 20 },
  { id: "by_canada", prompts: ["Nevn en by i Canada"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q16 .", limit: 180, minSl: 12, tillatEn: true, minSlEn: 18 },
  { id: "by_osterrike", prompts: ["Nevn en by i Østerrike"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q40 .", limit: 150, minSl: 10, tillatEn: true, minSlEn: 15 },
  { id: "by_mexico", prompts: ["Nevn en by i Mexico"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q96 . ?item wdt:P1082 ?pop . FILTER(?pop > 150000)", limit: 180, minSl: 12, tillatEn: true, minSlEn: 18 },
  { id: "by_australia", prompts: ["Nevn en by i Australia"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q408 .", limit: 150, minSl: 10, tillatEn: true, minSlEn: 15 },
  { id: "by_polen", prompts: ["Nevn en by i Polen"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q36 . ?item wdt:P1082 ?pop . FILTER(?pop > 40000)", limit: 150, minSl: 15, tillatEn: true, minSlEn: 20 },
  { id: "by_portugal", prompts: ["Nevn en by i Portugal"], where: "?item wdt:P31 wd:Q15183315 .", limit: 150, minSl: 10, tillatEn: true, minSlEn: 15 },
  { id: "by_hellas", prompts: ["Nevn en by i Hellas"], where: "?item wdt:P31 wd:Q515 . ?item wdt:P17 wd:Q41 .", limit: 150, minSl: 10, tillatEn: true, minSlEn: 15 },
]

// ---------------------------------------------------------------------------
// 5. Main pipeline
// ---------------------------------------------------------------------------

type EkstraOppforing = {
  alias?: Record<string, string[]>
  ekstra?: string[]
}

async function main() {
  const bmArtFil = await lastNed("https://ord.uib.no/bm/fil/article.json.gz", "bm_article.json.gz")
  const bmLemFil = await lastNed("https://ord.uib.no/bm/fil/lemma_expanded.json", "bm_lemma_expanded.json")
  const nnLemFil = await lastNed("https://ord.uib.no/nn/fil/lemma_expanded.json", "nn_lemma_expanded.json")

  console.log("Leser Bokmålsordboka-artikler ...")
  const bmArtikler = lastBmArtikler(bmArtFil)
  console.log(`  ${bmArtikler.length} substantiv-artikler lastet`)

  // Index all existing prompts and their curated keys
  const alleSporsmal = [
    ...stegernDager.flatMap((d) => [...d.sporsmal, d.finale]),
    ...stegernDuellBank,
  ]
  const sporsmalKart = new Map<
    string,
    {
      tekst: string
      svar: string
      nei: Set<string>
      forbokstav: string | null
      eksisterende: Map<string, string>
      oppgave: ReturnType<typeof byggOppgave>
    }
  >()

  for (const s of alleSporsmal) {
    const nei = new Set((s.nei ?? "").split(",").map(normaliser).filter(Boolean))
    const mStart = /begynner på ([A-ZÆØÅ])/i.exec(s.tekst)
    const forbokstav = mStart ? normaliser(mStart[1]) : null
    const eksisterende = new Map<string, string>() // normKey -> canonical first display key
    for (const del of s.svar.split("|")) {
      for (const ra of del.split(",").map((x) => x.trim()).filter(Boolean)) {
        if (ra.startsWith("@") || ra.startsWith("#")) continue
        const syn = ra.split("/").map((x) => x.trim()).filter(Boolean)
        const forste = normaliser(syn[0])
        for (const n of syn) {
          const k = normaliser(n)
          if (k) eksisterende.set(k, forste)
        }
      }
    }
    const oppgave = byggOppgave(s, { utenEkstra: true })
    sporsmalKart.set(s.tekst, { tekst: s.tekst, svar: s.svar, nei, forbokstav, eksisterende, oppgave })
  }

  // Collector per prompt
  const resultat = new Map<string, { alias: Map<string, Set<string>>; ekstra: Map<string, Set<string>> }>()
  const hentRes = (tekst: string) => {
    let r = resultat.get(tekst)
    if (!r) resultat.set(tekst, (r = { alias: new Map(), ekstra: new Map() }))
    return r
  }

  const leggTilKandidat = (tekst: string, vis: string, synonymer: string[]) => {
    const meta = sporsmalKart.get(tekst)
    if (!meta) return
    const rensede = [vis, ...synonymer].map(rensEtikett).filter((x): x is string => Boolean(x))
    if (!rensede.length) return
    const res = hentRes(tekst)

    // Check if any label already matches a curated answer (directly OR via finnAlternativ) -> attach others as aliases!
    let treffEksisterende: string | null = null
    for (const r of rensede) {
      const k = normaliser(r)
      const eks = meta.eksisterende.get(k)
      if (eks) {
        treffEksisterende = eks
        break
      }
      const idx = finnAlternativ(meta.oppgave, r)
      if (idx !== null) {
        treffEksisterende = normaliser(meta.oppgave.alternativer[idx].vis)
        break
      }
    }
    if (treffEksisterende) {
      for (const r of rensede) {
        const k = normaliser(r)
        if (!k || meta.eksisterende.has(k) || meta.nei.has(k) || GENERISKE.has(k)) continue
        if (meta.forbokstav && !k.startsWith(meta.forbokstav)) continue
        if (finnAlternativ(meta.oppgave, r) !== null) continue
        if (!res.alias.has(treffEksisterende)) res.alias.set(treffEksisterende, new Set())
        res.alias.get(treffEksisterende)!.add(r)
        meta.eksisterende.set(k, treffEksisterende)
      }
      return
    }

    // New answer at tier 5
    const hovedVis = rensede[0]
    const hovedK = normaliser(hovedVis)
    if (!hovedK || GENERISKE.has(hovedK) || meta.nei.has(hovedK) || meta.eksisterende.has(hovedK)) return
    if (meta.forbokstav && !hovedK.startsWith(meta.forbokstav)) return

    // Also skip if already added as an extra under another display key
    if (res.ekstra.has(hovedK)) return

    const gruppe = new Set<string>([hovedVis])
    for (const r of rensede.slice(1)) {
      const k = normaliser(r)
      if (!k || k === hovedK || GENERISKE.has(k) || meta.nei.has(k) || meta.eksisterende.has(k)) continue
      if (meta.forbokstav && !k.startsWith(meta.forbokstav)) continue
      gruppe.add(r)
    }
    res.ekstra.set(hovedK, gruppe)
    for (const r of gruppe) meta.eksisterende.set(normaliser(r), hovedK)
  }

  // --- Run Bokmålsordboka extractors ---
  console.log("Kjører Bokmålsordboka-berikelse ...")
  let bmTreff = 0
  for (const regel of BM_REGLER) {
    const matchede = bmArtikler.filter(regel.match)
    for (const p of regel.prompts) {
      if (!sporsmalKart.has(p)) {
        console.warn(`  [BM] Fant ikke spørsmål: ${p}`)
        continue
      }
      for (const m of matchede) {
        leggTilKandidat(p, m.lemma, m.varianter.slice(1))
        bmTreff++
      }
    }
  }
  console.log(`  Bokmålsordboka ferdig (${bmTreff} kandidatvurderinger)`)

  // --- Run Wikidata SPARQL queries (3 polite concurrent workers) ---
  console.log(`Kjører ${WD_REGLER.length} Wikidata-spørringer (cachet i ${WD_CACHE_FILE}) ...`)
  const aktiveRegler = WD_REGLER.filter((regel) => {
    const ok = regel.prompts.some((p) => sporsmalKart.has(p))
    if (!ok) console.warn(`  [WD ${regel.id}] Ingen matchende spørsmål i banken`)
    return ok
  })
  const wdResultater = new Map<string, WdItem[]>()
  let neste = 0
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (neste < aktiveRegler.length) {
        const regel = aktiveRegler[neste++]
        const items = await sparql(regel.id, regel.where, regel.limit ?? 250, regel.minSl ?? 4)
        wdResultater.set(regel.id, items)
      }
    }),
  )
  for (const regel of aktiveRegler) {
    const gyldigePrompts = regel.prompts.filter((p) => sporsmalKart.has(p))
    const items = wdResultater.get(regel.id) ?? []
    for (const it of items) {
      const harNorsk = Boolean(it.nb || it.nn)
      if (!harNorsk && (!regel.tillatEn || it.sl < (regel.minSlEn ?? 12))) continue
      const hoved = it.nb ?? it.nn ?? it.en
      if (!hoved) continue
      const syn = [it.nn, it.en, ...it.alts.slice(0, 3)].filter((x): x is string => Boolean(x && x !== hoved))
      for (const p of gyldigePrompts) {
        leggTilKandidat(p, hoved, syn)
      }
    }
  }

  // Serialize ekstra-svar.json deterministically
  const ekstraUt: Record<string, EkstraOppforing> = {}
  let totAlias = 0
  let totEkstra = 0
  for (const tekst of [...resultat.keys()].sort((a, b) => a.localeCompare(b, "nb"))) {
    const r = resultat.get(tekst)!
    const entry: EkstraOppforing = {}
    if (r.alias.size > 0) {
      const aObj: Record<string, string[]> = {}
      for (const k of [...r.alias.keys()].sort()) {
        const arr = [...r.alias.get(k)!].sort((a, b) => a.localeCompare(b, "nb"))
        if (arr.length) {
          aObj[k] = arr
          totAlias += arr.length
        }
      }
      if (Object.keys(aObj).length) entry.alias = aObj
    }
    if (r.ekstra.size > 0) {
      const arr = [...r.ekstra.values()]
        .map((set) => [...set].join("/"))
        .sort((a, b) => a.localeCompare(b, "nb"))
      if (arr.length) {
        entry.ekstra = arr
        totEkstra += arr.length
      }
    }
    if (entry.alias || entry.ekstra) ekstraUt[tekst] = entry
  }

  writeFileSync(OUT_EKSTRA, JSON.stringify(ekstraUt, null, 2) + "\n")
  console.log(`Skrev ${OUT_EKSTRA}: ${Object.keys(ekstraUt).length} spørsmål, ${totEkstra} nye nivå-5-svar, ${totAlias} nye aliaser`)

  // -------------------------------------------------------------------------
  // 6. Build ordbank-boying.json (official BM + NN inflections & spelling variants)
  // -------------------------------------------------------------------------
  console.log("Bygger offisiell Bokmål + Nynorsk bøynings- og rettskrivningstabell ...")

  // Collect every lowercase common-noun key across all daily + duel + ekstra-svar answers
  const substantivNokler = new Set<string>()
  const leggTilSubst = (tekst: string) => {
    if (!/^[a-zæøå]/.test(tekst)) return
    const k = normaliser(tekst)
    if (k.length >= 2) substantivNokler.add(k)
  }
  for (const s of alleSporsmal) {
    for (const del of s.svar.split("|")) {
      for (const ra of del.split(",").map((x) => x.trim()).filter(Boolean)) {
        if (ra.startsWith("@") || ra.startsWith("#")) continue
        for (const syn of ra.split("/").map((x) => x.trim()).filter(Boolean)) leggTilSubst(syn)
      }
    }
  }
  for (const e of Object.values(ekstraUt)) {
    for (const arr of Object.values(e.alias ?? {})) for (const x of arr) leggTilSubst(x)
    for (const ra of e.ekstra ?? []) for (const x of ra.split("/")) leggTilSubst(x)
  }
  console.log(`  ${substantivNokler.size} unike småbokstav-substantiv i 6/7-stegern-banken`)

  const boyingKart = new Map<string, Set<string>>() // normForm -> Set<normLemma>
  const leggTilBoying = (form: string, lemma: string) => {
    const f = normaliser(form)
    const l = normaliser(lemma)
    if (!f || !l || f === l || f.length < 3 || l.length < 2) return
    if (!substantivNokler.has(l)) return
    if (!boyingKart.has(f)) boyingKart.set(f, new Set())
    boyingKart.get(f)!.add(l)
  }

  // 6a. Official Bokmål spelling variants from multi-lemma articles (e.g. ferge <-> ferje, hånd <-> hand)
  for (const a of bmArtikler) {
    if (a.varianter.length < 2) continue
    const normVar = a.varianter.map(normaliser)
    const treff = normVar.filter((v) => substantivNokler.has(v))
    if (!treff.length) continue
    for (const l of treff) {
      for (const v of a.varianter) leggTilBoying(v, l)
    }
  }

  // 6b. Official Bokmål & Nynorsk inflections from lemma_expanded.json
  type LemRow = [string, number, string, string, string[], string[][]]
  for (const [kode, fil] of [
    ["BM", bmLemFil],
    ["NN", nnLemFil],
  ] as const) {
    const rows = JSON.parse(readFileSync(fil, "utf8")) as LemRow[]
    let antall = 0
    for (const [lemma, , wc, , , paradigmer] of rows) {
      if (wc !== "NOUN" && wc !== "ADJ") continue
      const normLem = normaliser(lemma)
      if (!substantivNokler.has(normLem)) continue
      antall++
      for (const p of paradigmer) {
        for (const form of p) {
          if (!form || form.startsWith("-") || form.includes(" ")) continue
          leggTilBoying(form, normLem)
        }
      }
    }
    console.log(`  [${kode}] matchet ${antall} oppslagsord`)
  }

  // Compact serialization: form -> string (if 1 lemma) or string[] (if >1)
  const boyingUt: Record<string, string | string[]> = {}
  for (const f of [...boyingKart.keys()].sort()) {
    const lems = [...boyingKart.get(f)!].sort()
    boyingUt[f] = lems.length === 1 ? lems[0] : lems
  }

  writeFileSync(OUT_BOYING, JSON.stringify(boyingUt) + "\n")
  console.log(`Skrev ${OUT_BOYING}: ${Object.keys(boyingUt).length} offisielle bøynings-/rettskrivningsformer (${Math.round(readFileSync(OUT_BOYING).length / 1024)} KB)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
