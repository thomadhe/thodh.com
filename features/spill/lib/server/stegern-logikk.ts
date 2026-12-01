// 6/7-stegern on the server: the day's prompts, answer matching and the question 6 check.
// Kept free of "server-only" so the tests can import it; only server code (./stegern.ts) uses it.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { stegernDager, stegernDagerFiler } from "../../data/stegern"
import ekstraSvarData from "../../data/stegern/ekstra-svar.json"
import { enStegernDagerFiler } from "../../data/stegern/en"
import type { EnSp } from "../../data/stegern/en-typer"
import ordbankBoyingData from "../../data/stegern/ordbank-boying.json"
import { stegernDuellBank, stegernDuellFiler } from "../../data/stegern-duell"
import { enStegernDuellFiler } from "../../data/stegern-duell/en"
import type { StegernDag, StegernSporsmal } from "../../data/stegern/typer"
import { dagNummer, erGyldigDato, iDagOslo, iRotasjon, leggTilDager, tilfeldig } from "../dag"
import { land, omrader, type Kontinent } from "../geografi"
import { NORMALE, STEGERN_START, type Nivaa, type Vurdering } from "../stegern"
import { signer as signerDom } from "./duell-signatur"

type EkstraSvar = Record<string, { alias?: Record<string, string[]>; ekstra?: string[] }>
const EKSTRA_SVAR = ekstraSvarData as EkstraSvar
const ORDBANK_BOYING = ordbankBoyingData as Record<string, string | string[]>

/** The words of a text in lowercase letters and digits, with the leading article dropped ("en banan" → ["banan"]). */
function ord(s: string) {
  const t = s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/ß/g, "ss")
    // Keep "C#" and "C++" apart from "C".
    .replace(/#/g, " sharp")
    .replace(/\+/g, " pluss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(?:en|ei|et) (?=\S)/, "")
  return t ? t.split(" ") : []
}

/** Like `normaliser`, but æ, ø and å are kept, so "løver" and the song "Lover" stay apart. */
export function raaNokkel(s: string) {
  return s
    .toLowerCase()
    .replace(/å/g, "\u0001")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0001/g, "å")
    .replace(/[^a-z0-9æøå]+/g, " ")
    .trim()
    .replace(/^(?:en|ei|et) (?=\S)/, "")
    .replace(/ /g, "")
}

/**
 * Lowercase letters and digits only: "Côte d'Ivoire" → "cotedivoire", "Østerrike" → "osterrike",
 * "Ålesund" = "Aalesund" → "alesund". A leading "en", "ei" or "et" is dropped ("en banan" → "banan").
 */
export function normaliser(s: string) {
  return ord(s).join("").replace(/aa/g, "a")
}

const ROMERSK = /^x{0,3}(?:ix|iv|v?i{0,3})$/
const ROMERTALL: Record<string, number> = { i: 1, v: 5, x: 10 }
function romersk(t: string) {
  let n = 0
  for (let i = 0; i < t.length; i++) {
    const v = ROMERTALL[t[i]]
    n += i + 1 < t.length && v < ROMERTALL[t[i + 1]] ? -v : v
  }
  return n
}

// Norwegian ordinals mapped to their Arabic digits so "Olav den fjerde", "Olav IV" and "Olav 4." all unify.
// "åttende" is marked before accent stripping so it stays distinct from "attende" (18).
const ORDENSTALL: Record<string, string> = {
  forste: "1",
  andre: "2",
  annen: "2",
  tredje: "3",
  fjerde: "4",
  femte: "5",
  sjette: "6",
  sjuende: "7",
  syvende: "7",
  aattende: "8",
  niende: "9",
  tiende: "10",
  ellevte: "11",
  tolvte: "12",
  trettende: "13",
  fjortende: "14",
  femtende: "15",
  sekstende: "16",
  syttende: "17",
  attende: "18",
  nittende: "19",
  tjuende: "20",
  tyvende: "20",
}

const ARTIKLER = new Set(["the", "den", "det", "de", "a", "an"])
const TITLER = new Set([
  "kong",
  "dronning",
  "kronprins",
  "kronprinsesse",
  "prins",
  "prinsesse",
  "keiser",
  "keiserinne",
  "tsar",
  "tsarina",
  "farao",
  "sir",
  "lord",
  "lady",
  "dr",
  "doktor",
  "prof",
  "professor",
  "kaptein",
  "captain",
  "sankt",
  "st",
  "pave",
  "president",
  "general",
  "admiral",
  "oberst",
  "mr",
  "mrs",
  "ms",
  "miss",
  "herr",
  "fru",
  "frk",
  "onkel",
  "tante",
  "grev",
  "greve",
  "baron",
  "hertug",
  "master",
  "mester",
  "rektor",
  "klovn",
  "klovnen",
  "bestefar",
  "bestemor",
  "pastor",
  "reverend",
  "politimester",
  "konstabel",
  "agent",
])
// Generation markers dropped from people's names ("Bush jr." → "Bush").
const GENERASJON = new Set(["jr", "sr", "junior", "senior", "jun", "sen"])
const VITAMIN = /^(?:[acdek]|b\d{0,2})$/

/**
 * Words with Roman numerals, Arabic digits, Norwegian ordinals, "&"/"og"/"and" conjunctions, syv/sju, tyve/tjue
 * and "vitamin X"/"X-vitamin" order unified ("Olav den fjerde" → ["olav", "4"], "gin & tonic" = "gin og tonic").
 */
function ordKanon(s: string) {
  const pre = s
    .toLowerCase()
    .replace(/åttende/g, "aattende")
    .replace(/\s*&\s*/g, " og ")
  const ra = ord(pre).flatMap((w) => {
    const m = /^([a-z]{2,})(\d+)$/.exec(w)
    return m ? [m[1], m[2]] : [w]
  })
  const ut: string[] = []
  for (let i = 0; i < ra.length; i++) {
    const w = ra[i]
    if (w === "and" && i > 0 && i + 1 < ra.length) {
      ut.push("og")
      continue
    }
    if (w === "syv") {
      ut.push("sju")
      continue
    }
    if (w === "tyve") {
      ut.push("tjue")
      continue
    }
    if (w === "den" && i > 0 && i + 1 < ra.length) {
      const neste = ra[i + 1]
      if (ORDENSTALL[neste]) {
        ut.push(ORDENSTALL[neste])
        i++
        continue
      }
      if (/^\d+$/.test(neste)) {
        ut.push(neste)
        i++
        continue
      }
    }
    if (i === 0 && ra.length > 1 && ORDENSTALL[w]) {
      ut.push(ORDENSTALL[w])
    } else if (/^\d+$/.test(w)) {
      ut.push(w)
    } else if (i > 0 && w !== "i" && ROMERSK.test(w)) {
      ut.push(String(romersk(w)))
    } else {
      ut.push(w)
    }
  }
  if (ut.length === 2 && ut[0] === "vitamin" && VITAMIN.test(ut[1])) return [ut[1], "vitamin"]
  return ut
}

/** Phonetic key unifying common Norwegian/English spelling variants (sch/sh/sj, th/t, c/k/ch/ck, ph/f, oe/ø, ae/ä, w/v, z/s). */
function fonetisk(s: string) {
  return s
    .replace(/sch/g, "sj")
    .replace(/sh/g, "sj")
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/ch/g, "k")
    .replace(/ck/g, "k")
    .replace(/c/g, "k")
    .replace(/oe/g, "o")
    .replace(/ae/g, "a")
    .replace(/w/g, "v")
    .replace(/z/g, "s")
}

/** Canonical key unifying Roman numerals, Arabic digits, Norwegian ordinals and &/og/and. */
export function kanoniser(s: string) {
  return ordKanon(s).join("").replace(/aa/g, "a")
}

/**
 * The numbers in a text, Roman numerals and Norwegian ordinals included: "Rocky II" and "Rocky 2" → "2",
 * "Henrik VIII" and "Henrik den åttende" → "8". A lone "i" is the preposition, not 1. Numbers are never typos of each other.
 */
export function tallIOrd(s: string) {
  return ordKanon(s)
    .filter((w) => /^\d+$/.test(w))
    .map((w) => String(Number(w)))
    .join(" ")
}

/** Damerau-Levenshtein distance (optimal string alignment), giving up once it exceeds `maks`. */
export function avstand(a: string, b: string, maks = Infinity) {
  if (Math.abs(a.length - b.length) > maks) return maks + 1
  let forrige2: number[] = []
  let forrige = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const rad = [i]
    let minst = i
    for (let j = 1; j <= b.length; j++) {
      const kost = a[i - 1] === b[j - 1] ? 0 : 1
      let d = Math.min(forrige[j] + 1, rad[j - 1] + 1, forrige[j - 1] + kost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, forrige2[j - 2] + 1)
      rad.push(d)
      minst = Math.min(minst, d)
    }
    if (minst > maks) return maks + 1
    forrige2 = forrige
    forrige = rad
  }
  return forrige[b.length]
}

/** Typos allowed for an answer of this length: none up to 3 letters, 1 up to 8, 2 up to 15, then 3. */
export function toleranse(lengde: number) {
  return lengde <= 3 ? 0 : lengde <= 8 ? 1 : lengde <= 15 ? 2 : 3
}

// Plural and definite endings tried when the bare stem is a common noun in the list ("katter" → "katt",
// "eplet" → "eple"). A single letter only comes off a stem of five letters or more.
const ENDELSER = ["ene", "ane", "er", "ar", "en", "et", "r", "s", "e"]
const FLERTALL_ENDELSER = ["ene", "ane", "er", "ar", "r"]

// Subject-anchored category nouns players naturally append/prepend (or swap) in Norwegian compounds:
// e.g. "marinara saus" ↔ "marinara", "bearnaisesaus" ↔ "bearnaise", "teriyaki" ↔ "teriyakisaus",
// "vaniljeis" ↔ "vanilje", "brieost" ↔ "brie", "pizza margherita" ↔ "margherita", "ragdollkatt" ↔ "ragdoll".
type KatRegel = { re: RegExp; suff: string[]; pref?: string[]; fuge?: boolean; kort?: boolean; generisk?: boolean }
const KATEGORI_REGLER: KatRegel[] = [
  { re: /^Nevn en (?:type |kjent )?saus\b/i, suff: ["saus", "sauce", "dressing"], pref: ["sauce"], fuge: true, kort: true },
  { re: /^Nevn en (?:type |kjent )?ost\b/i, suff: ["ost", "cheese"], fuge: true, kort: true },
  { re: /^Nevn en (?:type )?pizza\b/i, suff: ["pizza"], pref: ["pizza"], kort: true },
  { re: /^Nevn en issmak\b/i, suff: ["iskrem", "sorbet", "is"] },
  { re: /^Nevn en (?:type )?suppe\b/i, suff: ["suppe", "soup"], fuge: true },
  { re: /^Nevn en (?:type )?salat\b/i, suff: ["salat", "salad"], fuge: true },
  { re: /^Nevn en (?:type )?kake\b/i, suff: ["kake", "cake"], fuge: true },
  { re: /^Nevn en småkake eller kjeks\b/i, suff: ["smakake", "cookies", "biscuit", "cookie", "kjeks"], kort: true },
  { re: /^Nevn en (?:type )?(?:te|tesort)\b/i, suff: ["tea", "te"], kort: true },
  { re: /^Nevn en (?:ølstil|type øl)\b/i, suff: ["beer", "ol"], kort: true },
  { re: /^Nevn et ølmerke\b/i, suff: ["bryggeriet", "bryggeri", "brygghus", "brewery", "brewing", "beer", "ol"], kort: true },
  { re: /^Nevn en sykdom\b/i, suff: ["sykdommen", "sykdom", "syndrom", "disease"], fuge: true },
  { re: /^Nevn en (?:type )?vin\b/i, suff: ["wine", "vin"], kort: true },
  { re: /^Nevn en druesort\b/i, suff: ["druer", "drue"], kort: true },
  { re: /^Nevn en kattrase\b/i, suff: ["katt"] },
  { re: /^Nevn en hunderase\b/i, suff: ["hund"] },
  { re: /^Nevn en hesterase\b/i, suff: ["hest"], fuge: true },
  { re: /^Nevn en haiart\b/i, suff: ["hai"] },
  { re: /^Nevn en selart\b/i, suff: ["sel"] },
  { re: /^Nevn en (?:rov|kråke)?fugl\b/i, suff: ["fugl"] },
  { re: /^Nevn en fisk\b/i, suff: ["fisk"] },
  { re: /^Nevn en sopp\b/i, suff: ["sopp"] },
  { re: /^Nevn en (?:blomst|stueplante)\b/i, suff: ["blomst", "plante"] },
  { re: /^Nevn et (?:type )?tre\b/i, suff: ["tre"], fuge: true },
  { re: /^Nevn en nøtt\b/i, suff: ["notter", "nott"] },
  { re: /^Nevn en (?:sitrus)?frukt\b/i, suff: ["frukt"] },
  { re: /^Nevn et bær\b/i, suff: ["baer", "bar"] },
  { re: /^Nevn en type brød\b|^Nevn et brød\b/i, suff: ["brod"] },
  { re: /^Nevn en (?:type )?pasta/i, suff: ["pasta"] },
  { re: /^Nevn en nudelrett\b/i, suff: ["noodles", "nudler", "nudel"] },
  { re: /^Nevn en type grøt\b/i, suff: ["grot"], fuge: true },
  { re: /^Nevn en pai eller terte\b/i, suff: ["terte", "pai"] },
  { re: /^Nevn en type pannekake\b/i, suff: ["pannekaker", "pannekake"] },
  { re: /^Nevn en (?:type )?brus\b/i, suff: ["soda", "brus"] },
  { re: /^Nevn en (?:type )?sjokolade\b/i, suff: ["sjokolade"] },
  { re: /^Nevn en (?:type )?kaffe/i, suff: ["coffee", "kaffe"] },
  { re: /^Nevn et (?:type )?krydder\b/i, suff: ["krydder", "pulver"] },
  { re: /^Nevn en (?:type )?dans\b/i, suff: ["dance", "dans"], fuge: true },
  { re: /^Nevn en (?:type )?farge\b/i, suff: ["farge"] },
  { re: /^Nevn et rom\b/i, suff: ["vaerelse", "varelse", "rom"], fuge: true },
  { re: /^Nevn en musikksjanger\b/i, suff: ["musikk", "music"] },
  { re: /^Nevn et språk\b/i, suff: ["sprak"] },
  {
    re: /^Nevn en (?:kjent )?(?:norsk |spansk |tysk |engelsk |italiensk |fransk )?fotballklubb\b/i,
    suff: ["fotballklubb", "afc", "fc", "fk", "bk", "sk", "if", "il", "ik", "ac", "sc", "cf"],
    pref: ["afc", "fc", "fk", "bk", "sk", "if", "il", "ik", "ac", "sc", "cf"],
    kort: true,
  },
  { re: /^Nevn en stavkirke\b/i, suff: ["stavkirke", "kirke"], kort: true },
  { re: /^Nevn et (?:norsk |kjent )?fjell\b|^Nevn en norsk fjelltopp\b/i, suff: ["fjellet", "fjell"], pref: ["mount", "mt"] },
  { re: /^Nevn en vulkan\b/i, suff: ["vulkanen", "vulkan"], pref: ["mount", "mt"] },
  { re: /^Nevn en (?:norsk |kjent )?fjord\b/i, suff: ["fjorden", "fjord"] },
  { re: /^Nevn en (?:kjent )?(?:norsk )?foss\b/i, suff: ["fallene", "fossen", "falls", "foss"], kort: true },
  { re: /^Nevn en (?:kjent )?(?:norsk )?(?:bro|bru)\b/i, suff: ["bridge", "broen", "brua", "bro", "bru"] },
  { re: /^Nevn en (?:norsk |kjent )?elv\b/i, suff: ["elven", "elva", "elv"], pref: ["river"] },
  { re: /^Nevn en (?:norsk |kjent )?innsjø\b/i, suff: ["innsjoen", "innsjo", "sjoen", "sjo"], pref: ["lake"] },
  { re: /^Nevn en (?:norsk |gresk |kjent )?øy\b/i, suff: ["island", "oyen", "oya", "oy"] },
  { re: /^Nevn et norsk skisted\b/i, suff: ["alpinsenter", "skianlegg", "skisenter"], kort: true },
]

// Words after "Nevn en/et" that describe rather than name the category ("Nevn en kjent norsk ...").
const BESKRIVENDE =
  /^(?:kjent|kjente|type|vanlig|vanlige|typisk|stor|liten|gammel|ny|annen|god|norsk|svensk|dansk|engelsk|amerikansk|britisk|fransk|tysk|italiensk|spansk|gresk|japansk|kinesisk|indisk|historisk|klassisk|berømt|populær)$/
// Category nouns a compound category ends in ("brettspill" → "spill"), tried as a second suffix.
const KATEGORI_HALER = ["spill", "slange", "sopp", "fisk", "fugl", "drikk", "rett", "helt", "prinsesse", "skurk", "instrument", "form", "parti", "sjokolade", "kake", "bær", "frukt", "plante", "blomst"]
// Category nouns too general to strip ("Finland" is no "fin" + land).
const IKKE_GENERISK = new Set(["land", "by", "ord", "sted", "noe", "ting", "person", "navn", "bokstav", "tall", "dyr", "film", "serie", "bok", "sang", "lat"])

/**
 * When no hand-written rule fits, the prompt's own category noun may end a compound: "maisslange" on
 * "Nevn en slange", "sjakkspill" on "Nevn et brettspill".
 */
function generiskKatRegel(tekst: string): KatRegel | null {
  const m = /^Nevn (?:en|et|ei) (.+)$/i.exec(tekst)
  if (!m) return null
  const ordene = m[1].toLowerCase().split(/\s+/)
  let i = 0
  while (i < ordene.length - 1 && BESKRIVENDE.test(ordene[i])) i++
  const k = normaliser(ordene[i].replace(/[«»"(),.]/g, "").split("-").pop() ?? "")
  if (k.length < 3 || IKKE_GENERISK.has(k)) return null
  const suff = [k]
  for (const h of KATEGORI_HALER) {
    const hk = normaliser(h)
    if (k.endsWith(hk) && k !== hk) suff.push(hk)
  }
  return { re: /$^/, suff, generisk: true }
}

type Alternativ = {
  vis: string
  nokler: string[]
  nivaa: Exclude<Nivaa, 0>
  geo: boolean
  ekstra?: boolean
  /** The first alias exactly as written in `svar`, which the English twin's `alias` is keyed by. */
  kilde?: string
  /** The name shown to English players, when it differs from `vis`. */
  en?: string
  /** English names (aliases from the twin, or the names of an English-only answer), matched apart from `nokler`. */
  enNavn?: string[]
  /** Only on the English twin's own list (word play), so the Norwegian reveal never shows it. */
  kunEn?: boolean
}
export type Oppgave = {
  tekst: string
  alternativer: Alternativ[]
  indeks: Map<string, number>
  /** Canonical keys (unified Roman/Arabic/ordinal numbers, &/og/and, vitamin order). */
  kanonIndeks: Map<string, number>
  /** Title-stripped keys for people/character prompts ("Sir Isaac Newton" → "isaacnewton"), checked before kjente(). */
  tittelIndeks: Map<string, number>
  /** Article-stripped keys ("The Dark Knight" → "darkknight"), checked only when input is not in kjente(). */
  loyseIndeks: Map<string, number>
  /** Unique surnames (>= 5 chars) on people/character prompts, checked only when input is not in kjente(). */
  etternavnIndeks: Map<string, number>
  /** Keys that keep æ, ø and å ("løver" stays apart from "Lover"), see `raaNokkel`. */
  raaNokler: Set<string>
  /** The same for names and places, see `egennavn`. */
  raaEgennavn: Set<string>
  /** Last names (>= 4 chars) of people's multi-word answers with the initial of each first name. */
  personNavn: Map<string, { i: number; f: string }[]>
  /** Distinctive last words (>= 5 chars) of multi-word answers, used for live "Mente du …?" suggestions. */
  sisteOrd: { ord: string; i: number }[]
  /** Phonetic keys (`${fonetisk(key)}|${tall}`), checked only when input is not in kjente(). */
  fonetiskIndeks: Map<string, number>
  /** Optional category noun rule for suffix/prefix stripping & swapping ("bearnaisesaus" ↔ "bearnaise"). */
  katRegel: KatRegel | null
  /** Stems of stored answers after stripping the prompt's category noun ("teriyakisaus" → "teriyaki"). */
  katStammer: Map<string, number>
  /** Keys of lowercase common nouns, the only answers that are inflected. */
  boyelige: Map<string, number>
  /** Singular stems of stored plural common nouns ("sokker" → "sokk", "bønner" → "bønne"). */
  boyeligeStammer: Map<string, number>
  /** The numbers in each key (see `tallIOrd`). */
  tall: Map<string, string>
  kanonTall: Map<string, string>
  /** Whether the prompt is about people/characters/royalty, so a leading title ("Kong ", "Sir ", "Kaptein ") is optional. */
  harTittel: boolean
  /** Whether the prompt restricts answers to a specific starting letter. */
  forbokstav: boolean
  streng: boolean
  nei: Set<string>
  /** English names by normalised key. Kept apart from the Norwegian indexes, so Norwegian matching is unchanged. */
  enIndeks: Map<string, number>
  /** English names with numbers unified and a leading "the"/"a"/"an" dropped. */
  enKanon: Map<string, number>
  enTall: Map<string, string>
  /** Whether the English twin has its own answer list (word play), which the English reveal then shows. */
  harEnSvar: boolean
  /** Whether that English list restricts answers to a starting letter. */
  enForbokstav: boolean
}

const kontinenter = new Set<string>(["Europa", "Asia", "Afrika", "Nord-Amerika", "Sør-Amerika", "Oseania"])
const landEtterId = new Map(omrader.map((o) => [o.id, o]))

// Common misspellings that are real words elsewhere in the bank, so the typo rule would not catch them.
const EKSTRA_LANDNAVN: Record<string, string[]> = { LI: ["Lichtenstein"] }

function landNavn(id: string) {
  const o = landEtterId.get(id)
  if (!o) throw new Error(`Ukjent land: ${id}`)
  return { vis: o.navn, en: o.en, navn: [o.navn, o.en, ...o.svar, ...(EKSTRA_LANDNAVN[id] ?? [])] }
}

function hovedstadNavn(id: string) {
  const o = landEtterId.get(id)
  if (!o?.hovedstad) throw new Error(`Ukjent hovedstad: ${id}`)
  return { vis: o.hovedstad, en: o.hovedstadEn, navn: [o.hovedstad, o.hovedstadEn, ...o.hovedstadSvar] }
}

const oppgaveCache = new WeakMap<StegernSporsmal, Oppgave>()

/**
 * Expands a prompt's answer string into answers with tiers and a lookup from normalised text. `en` gives the
 * English twin (en-typer.ts); by default it is looked up in the bank, and null leaves English out.
 */
export function byggOppgave(s: StegernSporsmal, valg?: { utenEkstra?: boolean; en?: EnSp | null }): Oppgave {
  const medCache = !valg?.utenEkstra && valg?.en === undefined
  if (medCache) {
    const hurtig = oppgaveCache.get(s)
    if (hurtig) return hurtig
  }
  const grupper = s.svar.split("|")
  if (grupper.length !== 5) throw new Error(`Fem nivåer trengs: ${s.tekst}`)
  const alternativer: Alternativ[] = []
  const brukteLand = new Set<string>()
  const brukteHovedsteder = new Set<string>()
  const utfyll: [string, Alternativ["nivaa"]][] = []
  let forbokstav: string | null = null

  grupper.forEach((gruppe, g) => {
    const nivaa = (g + 1) as Alternativ["nivaa"]
    for (const token of gruppe.split(",").map((t) => t.trim()).filter(Boolean)) {
      if (token.startsWith("@")) {
        utfyll.push([token, nivaa])
        if (token.startsWith("@start:")) forbokstav = normaliser(token.slice(7))
        continue
      }
      const [forste, ...ekstra] = token.split("/").map((t) => t.trim())
      if (/^#[A-Z]{2}$/.test(forste)) {
        const id = forste.slice(1)
        const l = landNavn(id)
        brukteLand.add(id)
        alternativer.push({ vis: l.vis, nokler: [...l.navn, ...ekstra], nivaa, geo: true, en: l.en })
      } else if (/^\$[A-Z]{2}$/.test(forste)) {
        const id = forste.slice(1)
        const h = hovedstadNavn(id)
        brukteHovedsteder.add(id)
        alternativer.push({ vis: h.vis, nokler: [...h.navn, ...ekstra], nivaa, geo: true, en: h.en })
      } else {
        alternativer.push({ vis: forste, nokler: [forste, ...ekstra], nivaa, geo: false, kilde: forste })
      }
    }
  })

  for (const [token, nivaa] of utfyll) {
    const [type, verdi] = token.slice(1).split(":")
    if (type === "naboer") {
      const o = landEtterId.get(verdi)
      if (!o) throw new Error(`Ukjent land: ${verdi}`)
      for (const id of o.naboer) {
        if (brukteLand.has(id) || !landEtterId.get(id)?.suveren) continue
        brukteLand.add(id)
        const l = landNavn(id)
        alternativer.push({ vis: l.vis, nokler: l.navn, nivaa, geo: true, en: l.en })
      }
    } else if (type === "kontinent" || type === "hovedstad") {
      if (!kontinenter.has(verdi)) throw new Error(`Ukjent kontinent: ${verdi}`)
      for (const l of land) {
        if (l.kontinent !== (verdi as Kontinent)) continue
        if (type === "kontinent" && !brukteLand.has(l.id)) {
          brukteLand.add(l.id)
          alternativer.push({ vis: l.navn, nokler: landNavn(l.id).navn, nivaa, geo: true, en: l.en })
        } else if (type === "hovedstad" && !brukteHovedsteder.has(l.id)) {
          brukteHovedsteder.add(l.id)
          const h = hovedstadNavn(l.id)
          alternativer.push({ vis: h.vis, nokler: h.navn, nivaa, geo: true, en: h.en })
        }
      }
    } else if (type === "start") {
      const b = normaliser(verdi)
      for (const l of land) {
        if (brukteLand.has(l.id) || !normaliser(l.navn).startsWith(b)) continue
        brukteLand.add(l.id)
        alternativer.push({ vis: l.navn, nokler: landNavn(l.id).navn, nivaa, geo: true, en: l.en })
      }
    } else {
      throw new Error(`Ukjent utfylling: ${token}`)
    }
  }

  // Merge open-data enrichments from Bokmålsordboka & Wikidata (aliases on existing tiers + extra answers at tier 5).
  const ekstra = valg?.utenEkstra ? undefined : EKSTRA_SVAR[s.tekst]
  if (ekstra?.alias) {
    for (const a of alternativer) {
      const k = normaliser(a.vis)
      const syn = ekstra.alias[k]
      if (syn?.length) a.nokler = [...a.nokler, ...syn]
    }
  }
  if (ekstra?.ekstra) {
    for (const ra of ekstra.ekstra) {
      const navn = ra.split("/").map((n) => n.trim()).filter(Boolean)
      if (navn.length) alternativer.push({ vis: navn[0], nokler: navn, nivaa: 5, geo: false, ekstra: true })
    }
  }

  const indeks = new Map<string, number>()
  const kanonIndeks = new Map<string, number>()
  const tittelIndeks = new Map<string, number>()
  const loyseIndeks = new Map<string, number>()
  const etternavnTreff = new Map<string, number>()
  const personNavn = new Map<string, { i: number; f: string }[]>()
  const sisteOrd: { ord: string; i: number }[] = []
  const settSiste = new Set<string>()
  const fonetiskIndeks = new Map<string, number>()
  const katStammer = new Map<string, number>()
  const boyelige = new Map<string, number>()
  const boyeligeStammer = new Map<string, number>()
  const tall = new Map<string, string>()
  const kanonTall = new Map<string, string>()
  const raaNokler = new Set<string>()
  const raaEgennavn = new Set<string>()
  const streng = s.streng ?? false
  const nei = new Set((s.nei ?? "").split(",").map(normaliser).filter(Boolean))
  const harTittel =
    /\b(konge|dronning|kongefamilien|keiser|farao|person|figur|nordmann|skurk|helt|pirat|president|statsminister|vitenskapsperson|forfatter|komponist|skuespiller|artist|utøver|spiller|oppdagelsesreisende|nobelprisvinner|viking|bibelen|apostel|gud|gudinne|heks|trollmann|robot|bjørn|hund|katt)\b/i.test(
      s.tekst,
    ) ||
    // Compounds such as "fotballspiller", "idrettsutøver", "filmregissør" and "popartist" are about people too.
    /[\p{L}-](?:spiller|utøver|regissør|forfatter|sanger|rapper|artist|komiker|minister|prinsesse|helt|skurk|figur)\b/iu.test(s.tekst)
  const katRegel = streng ? null : (KATEGORI_REGLER.find((r) => r.re.test(s.tekst)) ?? generiskKatRegel(s.tekst))

  const leggTilKanon = (kk: string, tVal: string, i: number) => {
    if (!kk || (forbokstav && !kk.startsWith(forbokstav)) || nei.has(kk) || kanonIndeks.has(kk)) return
    kanonIndeks.set(kk, i)
    kanonTall.set(kk, tVal)
  }

  const leggTilTittel = (tk: string, i: number) => {
    if (!tk || tk.length < 5 || (forbokstav && !tk.startsWith(forbokstav)) || nei.has(tk) || tittelIndeks.has(tk)) return
    tittelIndeks.set(tk, i)
  }

  const leggTilLoyse = (lk: string, i: number) => {
    if (!lk || lk.length < 4 || (forbokstav && !lk.startsWith(forbokstav)) || nei.has(lk) || loyseIndeks.has(lk)) return
    loyseIndeks.set(lk, i)
  }

  const leggTilFonetisk = (kk: string, tVal: string, i: number) => {
    if (!kk || kk.length < 5 || forbokstav) return
    const fk = `${fonetisk(kk)}|${tVal}`
    if (!fonetiskIndeks.has(fk)) fonetiskIndeks.set(fk, i)
  }

  const leggTilKatStamme = (k: string, i: number) => {
    if (!katRegel) return
    for (const w of katRegel.suff) {
      if (k.endsWith(w) && k.length - w.length >= 4) {
        const st = k.slice(0, -w.length)
        if (!nei.has(st) && !katStammer.has(st)) katStammer.set(st, i)
        if (katRegel.fuge && (st.endsWith("s") || st.endsWith("e")) && st.length >= 5) {
          const st2 = st.slice(0, -1)
          if (!nei.has(st2) && !katStammer.has(st2)) katStammer.set(st2, i)
        }
      }
    }
    if (!forbokstav && katRegel.pref) {
      for (const w of katRegel.pref) {
        if (k.startsWith(w) && k.length - w.length >= 4) {
          const st = k.slice(w.length)
          if (!nei.has(st) && !katStammer.has(st)) katStammer.set(st, i)
        }
      }
    }
  }

  alternativer.forEach((a, i) => {
    if (forbokstav && !normaliser(a.vis).startsWith(forbokstav)) a.vis = a.nokler.find((n) => normaliser(n).startsWith(forbokstav!)) ?? a.vis
    const nokler: string[] = []
    let nokkelNr = 0
    for (const n of a.nokler) {
      const k = normaliser(n)
      if (!k || (forbokstav && !k.startsWith(forbokstav)) || nokler.includes(k)) continue
      nokler.push(k)
      raaNokler.add(raaNokkel(n))
      if (a.geo || !/^[a-zæøå]/.test(n)) raaEgennavn.add(raaNokkel(n))
      nokkelNr++
      // The first answer to claim a text keeps it ("Kongo" stays with whichever Congo came first).
      if (!indeks.has(k)) {
        indeks.set(k, i)
        tall.set(k, tallIOrd(n))
        leggTilKatStamme(k, i)
        if (!a.geo && /^[a-zæøå]/.test(n)) {
          boyelige.set(k, i)
          for (const e of FLERTALL_ENDELSER) {
            if (!k.endsWith(e) || k.length - e.length < (e.length === 1 ? 5 : 4)) continue
            const stamme = k.slice(0, -e.length)
            if (!boyeligeStammer.has(stamme)) boyeligeStammer.set(stamme, i)
            if (e === "er" && stamme.length >= 4 && !stamme.endsWith("e") && !boyeligeStammer.has(stamme + "e")) {
              boyeligeStammer.set(stamme + "e", i)
            }
          }
        }
      }
      if (!streng) {
        const w = ordKanon(n)
        const tVal = w
          .filter((x) => /^\d+$/.test(x))
          .map((x) => String(Number(x)))
          .join(" ")
        const kk = w.join("").replace(/aa/g, "a")
        leggTilKanon(kk, tVal, i)
        leggTilFonetisk(kk, tVal, i)
        if (!forbokstav && w.length > 1) {
          if (ARTIKLER.has(w[0])) {
            const uten = w.slice(1).join("").replace(/aa/g, "a")
            leggTilLoyse(uten, i)
          }
          if (harTittel && TITLER.has(w[0])) {
            const uten = w.slice(1).join("").replace(/aa/g, "a")
            if (w.length >= 3) leggTilTittel(uten, i)
            else if (uten.length >= 5) leggTilLoyse(uten, i)
          }
          // Track distinctive last words (surnames / trailing words >= 5 chars) for curated keys.
          if (nokkelNr <= 4) {
            const sist = w[w.length - 1].replace(/aa/g, "a")
            if (sist.length >= 5 && !/^\d+$/.test(sist) && !ARTIKLER.has(sist) && !TITLER.has(sist) && !nei.has(sist)) {
              const par = `${sist}|${i}`
              if (!settSiste.has(par)) {
                settSiste.add(par)
                sisteOrd.push({ ord: sist, i })
              }
              if (harTittel) {
                const forrige = etternavnTreff.get(sist)
                if (forrige === undefined) etternavnTreff.set(sist, i)
                else if (forrige !== i) etternavnTreff.set(sist, -1)
              }
            }
          }
          // First initial and last name of people's names, so "Leo Messi" finds "Lionel Messi" (but "Hillary
          // Clinton" never finds "Bill Clinton").
          if (harTittel) {
            const navn = w.filter((x) => !TITLER.has(x) && !ARTIKLER.has(x) && !GENERASJON.has(x))
            const sist = navn.length >= 2 ? navn[navn.length - 1].replace(/aa/g, "a") : ""
            if (sist.length >= 4 && !/^\d+$/.test(sist) && !nei.has(sist)) {
              const liste = personNavn.get(sist) ?? []
              const f = navn[0][0]
              if (!liste.some((x) => x.i === i && x.f === f)) liste.push({ i, f })
              personNavn.set(sist, liste)
            }
          }
        }
      }
    }
    a.nokler = nokler
  })
  const engelsk = leggTilEngelsk(alternativer, valg?.en === undefined ? engelskFor(s) : (valg.en ?? undefined), streng)
  // English look-alikes are rejected too, but only after the Norwegian indexes are built, so those stay as they were.
  engelsk.nei.forEach((k) => nei.add(k))
  const etternavnIndeks = new Map<string, number>()
  for (const [k, i] of etternavnTreff) {
    if (i >= 0 && !indeks.has(k) && !kanonIndeks.has(k)) etternavnIndeks.set(k, i)
  }
  const oppgave: Oppgave = {
    tekst: s.tekst,
    alternativer,
    indeks,
    kanonIndeks,
    tittelIndeks,
    loyseIndeks,
    etternavnIndeks,
    personNavn,
    raaNokler,
    raaEgennavn,
    sisteOrd,
    fonetiskIndeks,
    katRegel,
    katStammer,
    boyelige,
    boyeligeStammer,
    tall,
    kanonTall,
    harTittel,
    forbokstav: Boolean(forbokstav),
    streng,
    nei,
    enIndeks: engelsk.indeks,
    enKanon: engelsk.kanon,
    enTall: engelsk.tall,
    harEnSvar: engelsk.harSvar,
    enForbokstav: engelsk.forbokstav,
  }
  if (medCache) oppgaveCache.set(s, oppgave)
  return oppgave
}

let engelskKart: WeakMap<StegernSporsmal, EnSp> | null = null

/** The English twin of a prompt in the bank, lined up file by file and by position (en/index.ts). */
export function engelskFor(s: StegernSporsmal): EnSp | undefined {
  if (!engelskKart) {
    const kart = new WeakMap<StegernSporsmal, EnSp>()
    stegernDagerFiler.forEach((fil, f) =>
      fil.forEach((d, i) => {
        const e = enStegernDagerFiler[f]?.[i]
        if (!e) return
        d.sporsmal.forEach((q, j) => {
          if (e.sporsmal?.[j]) kart.set(q, e.sporsmal[j])
        })
        if (e.finale) kart.set(d.finale, e.finale)
      }),
    )
    stegernDuellFiler.forEach((fil, f) =>
      fil.forEach((q, i) => {
        const e = enStegernDuellFiler[f]?.[i]
        if (e) kart.set(q, e)
      }),
    )
    engelskKart = kart
  }
  return engelskKart.get(s)
}

/** The key an English name is also found by: numbers unified and a leading "the", "a" or "an" dropped. */
function engelskKanon(n: string) {
  const w = ordKanon(n)
  return (w.length > 1 && ARTIKLER.has(w[0]) ? w.slice(1) : w).join("").replace(/aa/g, "a")
}

/**
 * Adds the English twin to a prompt's answers: its aliases join the Norwegian answer they are keyed by (same tier),
 * and its own list (word play) adds English-only answers after the Norwegian ones. Returns the English indexes.
 */
function leggTilEngelsk(alternativer: Alternativ[], en: EnSp | undefined, streng: boolean) {
  const indeks = new Map<string, number>()
  const kanon = new Map<string, number>()
  const tall = new Map<string, string>()
  const nei = new Set((en?.nei ?? "").split(",").map(normaliser).filter(Boolean))
  if (!en) return { indeks, kanon, tall, nei, harSvar: false, forbokstav: false }

  for (const [kilde, navn] of Object.entries(en.alias ?? {})) {
    const a = alternativer.find((x) => !x.geo && !x.ekstra && x.kilde === kilde)
    const liste = navn.split("/").map((t) => t.trim()).filter(Boolean)
    if (!a || !liste.length) continue
    a.en = liste[0]
    a.enNavn = [...(a.enNavn ?? []), ...liste]
  }

  // The English list, parsed like `svar`; country tokens take the English names ("@start:S" goes by "Spain").
  let forbokstav: string | null = null
  const grupper = en.svar?.split("|") ?? []
  if (grupper.length && grupper.length !== 5) throw new Error(`Fem nivåer trengs (engelsk): ${en.tekst}`)
  const brukteLand = new Set<string>()
  const brukteHovedsteder = new Set<string>()
  const somLand = (id: string, nivaa: Alternativ["nivaa"], ekstra: string[] = []): Alternativ => {
    brukteLand.add(id)
    const l = landNavn(id)
    return { vis: l.vis, nokler: [], nivaa, geo: true, en: l.en, enNavn: [...l.navn, ...ekstra], kunEn: true }
  }
  const somHovedstad = (id: string, nivaa: Alternativ["nivaa"], ekstra: string[] = []): Alternativ => {
    brukteHovedsteder.add(id)
    const h = hovedstadNavn(id)
    return { vis: h.vis, nokler: [], nivaa, geo: true, en: h.en, enNavn: [...h.navn, ...ekstra], kunEn: true }
  }
  grupper.forEach((gruppe, g) => {
    const nivaa = (g + 1) as Alternativ["nivaa"]
    for (const token of gruppe.split(",").map((t) => t.trim()).filter(Boolean)) {
      const [forste, ...ekstra] = token.split("/").map((t) => t.trim())
      if (token.startsWith("@")) {
        const [type, verdi] = token.slice(1).split(":")
        if (type === "start") {
          const b = normaliser(verdi)
          forbokstav = b
          for (const l of land) if (!brukteLand.has(l.id) && normaliser(l.en).startsWith(b)) alternativer.push(somLand(l.id, nivaa))
        } else if (type === "naboer") {
          const o = landEtterId.get(verdi)
          if (!o) throw new Error(`Ukjent land: ${verdi}`)
          for (const id of o.naboer) if (!brukteLand.has(id) && landEtterId.get(id)?.suveren) alternativer.push(somLand(id, nivaa))
        } else if (type === "kontinent" || type === "hovedstad") {
          if (!kontinenter.has(verdi)) throw new Error(`Ukjent kontinent: ${verdi}`)
          for (const l of land) {
            if (l.kontinent !== (verdi as Kontinent)) continue
            if (type === "kontinent" && !brukteLand.has(l.id)) alternativer.push(somLand(l.id, nivaa))
            else if (type === "hovedstad" && !brukteHovedsteder.has(l.id)) alternativer.push(somHovedstad(l.id, nivaa))
          }
        } else throw new Error(`Ukjent utfylling (engelsk): ${token}`)
      } else if (/^#[A-Z]{2}$/.test(forste)) {
        alternativer.push(somLand(forste.slice(1), nivaa, ekstra))
      } else if (/^\$[A-Z]{2}$/.test(forste)) {
        alternativer.push(somHovedstad(forste.slice(1), nivaa, ekstra))
      } else {
        alternativer.push({ vis: forste, nokler: [], nivaa, geo: false, en: forste, enNavn: [forste, ...ekstra], kunEn: true })
      }
    }
  })
  const start: string | null = forbokstav
  // On a starting-letter list, a country is shown by a name with that letter.
  if (start) {
    for (const a of alternativer) {
      if (a.kunEn && a.en && !normaliser(a.en).startsWith(start)) a.en = a.enNavn?.find((n) => normaliser(n).startsWith(start)) ?? a.en
    }
  }

  alternativer.forEach((a, i) => {
    for (const n of a.enNavn ?? []) {
      const k = normaliser(n)
      if (!k || nei.has(k) || (a.kunEn && start && !k.startsWith(start))) continue
      if (!indeks.has(k)) {
        indeks.set(k, i)
        tall.set(k, tallIOrd(n))
      }
      if (!streng) {
        const kk = engelskKanon(n)
        if (kk && !kanon.has(kk) && !nei.has(kk)) kanon.set(kk, i)
      }
    }
  })
  return { indeks, kanon, tall, nei, harSvar: grupper.length > 0, forbokstav: start !== null }
}

/** Hand-written texts claimed by two different answers in one prompt, which would make matching ambiguous. */
export function konflikter(s: StegernSporsmal) {
  const o = byggOppgave(s)
  const sett = new Map<string, number>()
  const ut: string[] = []
  o.alternativer.forEach((a, i) => {
    for (const k of a.nokler) {
      const j = sett.get(k)
      if (j !== undefined && j !== i && !(a.geo && o.alternativer[j].geo)) ut.push(k)
      else sett.set(k, i)
    }
  })
  return ut
}

const bygde = new Map<StegernSporsmal, Oppgave>()
function oppgave(s: StegernSporsmal) {
  let o = bygde.get(s)
  if (!o) bygde.set(s, (o = byggOppgave(s)))
  return o
}

let kjenteOrd: Set<string> | null = null
let egennavnOrd: Set<string> | null = null
let raaKjenteOrd: Set<string> | null = null
let raaEgennavnOrd: Set<string> | null = null
type AliasNavn = { alias: { nokler: string[]; vanlig: boolean }[]; egen: string[][] }
let aliasOrd: Map<string, AliasNavn> | null = null
const allePrompter = () => [...stegernDager.flatMap((d) => [...d.sporsmal, d.finale]), ...stegernDuellBank]

/** Every answer in the bank (daily days and duels) plus every country and capital: a real word is never read as a typo of another. */
function kjente() {
  if (kjenteOrd) return kjenteOrd
  const ord = new Set<string>()
  const egen = new Set<string>()
  const raa = new Set<string>()
  const raaEgen = new Set<string>()
  for (const s of allePrompter()) {
    const o = oppgave(s)
    o.raaNokler.forEach((k) => raa.add(k))
    o.raaEgennavn.forEach((k) => raaEgen.add(k))
    o.indeks.forEach((_, k) => {
      ord.add(k)
      if (!o.boyelige.has(k)) egen.add(k)
    })
    o.nei.forEach((k) => ord.add(k))
  }
  for (const o of omrader) {
    for (const n of [o.navn, o.en, ...o.svar, o.hovedstad, o.hovedstadEn, ...o.hovedstadSvar]) {
      if (!n) continue
      ord.add(normaliser(n))
      egen.add(normaliser(n))
      raa.add(raaNokkel(n))
      raaEgen.add(raaNokkel(n))
    }
  }
  egennavnOrd = egen
  raaKjenteOrd = raa
  raaEgennavnOrd = raaEgen
  return (kjenteOrd = ord)
}

let kjenteEngelskeOrd: Set<string> | null = null

/** Every English name in the twins (and their look-alikes), so an English word is never read as a Norwegian typo. */
function kjenteEngelske() {
  if (kjenteEngelskeOrd) return kjenteEngelskeOrd
  const ord = new Set<string>()
  for (const s of allePrompter()) {
    const o = oppgave(s)
    o.enIndeks.forEach((_, k) => ord.add(k))
  }
  for (const s of allePrompter()) for (const k of (engelskFor(s)?.nei ?? "").split(",").map(normaliser)) if (k) ord.add(k)
  return (kjenteEngelskeOrd = ord)
}

/** The answer a text finds by this prompt's English names (see finnEngelsk), for tests and reviews. */
export function finnViaEngelsk(o: Oppgave, tekst: string): number | undefined {
  return finnEngelsk(o, tekst, normaliser(tekst))
}

/** English plural and singular forms to try: "apples" for apple, "cherry" for cherries, "knives" for knife. */
function engelskeFormer(k: string) {
  if (k.length < 3 || /\d$/.test(k)) return []
  const ut = [k + "s", k + "es"]
  if (k.endsWith("y")) ut.push(k.slice(0, -1) + "ies")
  if (k.endsWith("ies") && k.length > 4) ut.push(k.slice(0, -3) + "y")
  if (k.endsWith("ves") && k.length > 4) ut.push(k.slice(0, -3) + "f", k.slice(0, -3) + "fe")
  if (k.endsWith("es") && k.length > 4) ut.push(k.slice(0, -2))
  if (k.endsWith("s") && !k.endsWith("ss") && k.length > 3) ut.push(k.slice(0, -1))
  return ut
}

/**
 * An answer by one of its English names: exact, then with numbers unified or a leading "the" dropped, then as an
 * English plural or singular. Typos in English names are left to the end of `finnAlternativ`.
 */
function finnEngelsk(o: Oppgave, tekst: string, t: string): number | undefined {
  if (!o.enIndeks.size) return undefined
  const eksakt = o.enIndeks.get(t)
  if (eksakt !== undefined || o.streng) return eksakt
  const kk = engelskKanon(tekst)
  if (kk.length < 3 || o.nei.has(kk)) return undefined
  const kanon = o.enKanon.get(kk) ?? o.enIndeks.get(kk)
  if (kanon !== undefined) return kanon
  for (const v of engelskeFormer(kk)) {
    const i = o.nei.has(v) ? undefined : (o.enIndeks.get(v) ?? o.enKanon.get(v))
    if (i !== undefined) return i
  }
  return undefined
}

/**
 * Whether a text is a real word from the bank. A text with æ, ø or å only counts when the bank has it with the
 * same letters: "løver" is not the song "Lover", though both are "lover" once normalised.
 */
function erKjent(tekst: string, t: string) {
  if (!kjente().has(t)) return false
  return !/[æøå]/i.test(tekst) || raaKjenteOrd!.has(raaNokkel(tekst))
}

/** Names, places and other capitalised answers in the bank, never read as an inflected common noun ("Sveits" is not "sveit"). */
function egennavn() {
  if (!egennavnOrd) kjente()
  return egennavnOrd!
}

/**
 * Every curated answer in the bank by each of its names: `alias` holds answers the name is another name of,
 * `egen` answers that show the name as their own.
 */
function aliaser() {
  if (aliasOrd) return aliasOrd
  const kart = new Map<string, AliasNavn>()
  const hent = (k: string) => {
    let x = kart.get(k)
    if (!x) kart.set(k, (x = { alias: [], egen: [] }))
    return x
  }
  for (const s of allePrompter()) {
    const o = oppgave(s)
    for (const a of o.alternativer) {
      if (a.ekstra) continue
      const vanlig = o.boyelige.has(a.nokler[0])
      a.nokler.forEach((k, j) => (j === 0 ? hent(k).egen.push(a.nokler) : hent(k).alias.push({ nokler: a.nokler, vanlig })))
    }
  }
  return (aliasOrd = kart)
}

/**
 * This prompt's answer for a name the bank knows as another name of the same thing: "mayo" (majones on the
 * burger prompt) counts for the sauce majones, "Cyprus" for the island Kypros. Both answers must name each
 * other ("Washington D.C." is not George Washington), a name some answer shows as its own must mean the same
 * there ("tomat" is a vegetable, not tomatsaus), and the numbers must agree ("Haakon VII" is not the chocolate).
 */
export function finnViaAlias(o: Oppgave, t: string, tVal = ""): number | undefined {
  if (o.streng || t.length < 3) return undefined
  const navn = aliaser().get(t)
  if (!navn) return undefined
  for (const { nokler, vanlig } of navn.alias) {
    const vis = nokler[0]
    if (o.nei.has(vis)) continue
    const i = o.indeks.get(vis)
    const egenVis = i === undefined ? "" : o.alternativer[i].nokler[0]
    if (i === undefined || !nokler.includes(egenVis) || navn.egen.some((e) => !e.includes(egenVis))) continue
    // A common noun and a name that share a spelling are different things ("far" is no "Pappa al pomodoro").
    if (vanlig !== o.boyelige.has(egenVis)) continue
    // Two answers that only share one name are often different things with the same name: the club Bodø/Glimt
    // and the town Bodø, a spirit (ånd) and a duck (and). The same thing shares at least two of its names.
    // A person's surname is the exception: "Dostojevskij" elsewhere is still Fjodor Dostojevskij here.
    const etternavn = o.harTittel && t.length >= 5 && egenVis.length > t.length && egenVis.endsWith(t)
    if (!etternavn && o.alternativer[i].nokler.filter((k) => nokler.includes(k)).length < 2) continue
    if ((o.tall.get(egenVis) ?? "") === tVal) return i
  }
  return undefined
}

let lemmaer: Set<string> | null = null
/** Headwords in the Ordbøkene inflection table: "morter" and "fisker" are words of their own, not plurals of mort and fisk. */
function erLemma(t: string) {
  if (!lemmaer) lemmaer = new Set(Object.values(ORDBANK_BOYING).flat())
  return lemmaer.has(t)
}

/**
 * A word the bank already knows only counts as an inflected common noun when Ordbøkene lists it as a form of
 * that noun and it is no headword of its own: "mandariner" is mandarin, but "Sveits" is no sveit, "morter" no mort.
 */
export function finnBoydKjent(o: Oppgave, tekst: string, t: string): number | undefined {
  const navn = /[æøå]/i.test(tekst) ? raaEgennavnOrd!.has(raaNokkel(tekst)) : egennavn().has(t)
  if (navn || erLemma(t)) return undefined
  const fra = ORDBANK_BOYING[t]
  for (const g of fra === undefined ? [] : typeof fra === "string" ? [fra] : fra) {
    const i = o.boyelige.get(g)
    if (i !== undefined) return i
  }
  return undefined
}

/**
 * A common noun in the list inflected by Norwegian rules: plural and definite endings ("katter", "eplet",
 * "duene", "løken"), doubled consonants ("soverommet"), the "-a" definite ("stua") and the official
 * Bokmål/Nynorsk forms from Ordbøkene ("gjess" → "gås").
 */
function finnBoyd(o: Oppgave, t: string): number | undefined {
  for (const e of ENDELSER) {
    // One letter only comes off a stem of five letters or more, "-er"/"-ar" off four ("maler" is no mål),
    // and "-en", "-et", "-ene" and "-ane" off three ("løken").
    if (!t.endsWith(e) || t.length - e.length < (e.length === 1 ? 5 : e === "er" || e === "ar" ? 4 : 3)) continue
    const st = t.slice(0, -e.length)
    const i = o.boyelige.get(st)
    if (i !== undefined) return i
    // Doubled-consonant definite/plural stems ("soverommet" → "soverom", "kammen" → "kam").
    if (e.length >= 2 && st.length >= 4 && st[st.length - 1] === st[st.length - 2] && /[bdfgklmnpt]$/.test(st)) {
      const i2 = o.boyelige.get(st.slice(0, -1))
      if (i2 !== undefined) return i2
    }
  }
  // Short words ending in "-e" take "-r", "-n" and "-ne" ("duer", "bien", "måkene").
  for (const e of ["ne", "r", "n"]) {
    if (!t.endsWith(e)) continue
    const st = t.slice(0, -e.length)
    if (st.length >= 3 && st.endsWith("e")) {
      const i = o.boyelige.get(st)
      if (i !== undefined) return i
    }
  }
  // Feminine/neuter "-a" definite ending ("stua" → "stue", "hytta" → "hytte", "boka" → "bok").
  if (t.endsWith("a") && t.length >= 4) {
    const st = t.slice(0, -1)
    const i = o.boyelige.get(st) ?? o.boyelige.get(st + "e")
    if (i !== undefined) return i
  }
  // Official Bokmål & Nynorsk inflections and spelling variants from UiB Ordbøkene
  // ("gjess" → "gås", "bøker" → "bok", "tenner" → "tann", "trær" → "tre", "sausane" → "saus", "ferje" → "ferge").
  const fraOrdbank = ORDBANK_BOYING[t]
  if (fraOrdbank) {
    for (const g of typeof fraOrdbank === "string" ? [fraOrdbank] : fraOrdbank) {
      const i = o.boyelige.get(g)
      if (i !== undefined) return i
    }
  }
  return o.boyeligeStammer.get(t)
}

/**
 * A Norwegian compound ending in a common noun from the list is a kind of it ("brannmaur" is a maur,
 * "dataingeniør" an ingeniør, "akustisk gitar" a gitar). The noun needs four letters or more and the first
 * part three or more; the longest such noun wins, and an inflected one counts too ("brannmaurene").
 */
function finnSammensatt(o: Oppgave, t: string, tVal: string): number | undefined {
  for (let j = 3; j <= t.length - 4; j++) {
    const hode = t.slice(j)
    // "banan eple" is a list of two answers, not a kind of eple.
    if (o.nei.has(hode) || o.indeks.has(t.slice(0, j))) continue
    // Two of the prompt's answers typed together ("banan eple") are a list, not a compound.
    const fot = t.slice(0, j)
    if (o.indeks.has(fot) || o.kanonIndeks.has(fot) || ((fot.endsWith("s") || fot.endsWith("e")) && o.indeks.has(fot.slice(0, -1)))) continue
    const i = o.boyelige.get(hode) ?? (hode.length >= 6 ? finnBoyd(o, hode) : undefined)
    if (i !== undefined && (o.tall.get(o.alternativer[i].nokler[0]) ?? "") === tVal) return i
  }
  return undefined
}

/** Match an input that appends/prepends the prompt's category word ("bearnaisesaus" → "bearnaise", "pizza margherita" → "margherita"). */
function finnKatTreff(o: Oppgave, sok: string, tVal: string, medFuzzy: boolean): number | undefined {
  const regel = o.katRegel
  if (!regel) return undefined
  const sokStamme = (st: string): number | undefined => {
    if (o.nei.has(st)) return undefined
    const eksakt = o.indeks.get(st) ?? o.kanonIndeks.get(st) ?? o.katStammer.get(st)
    if (eksakt !== undefined) return eksakt
    if (!medFuzzy || st.length < 4) return undefined
    if (st.length >= 5) {
      const fon = o.fonetiskIndeks.get(`${fonetisk(st)}|${tVal}`)
      if (fon !== undefined) return fon
    }
    let best: number | undefined
    let bestD = Infinity
    for (const [k, i] of o.indeks) {
      if (k[0] !== st[0] || o.tall.get(k) !== tVal) continue
      const tol = Math.min(1, toleranse(k.length))
      if (tol === 0) continue
      const d = avstand(st, k, tol)
      if (d <= tol && (d < bestD || (d === bestD && best !== undefined && o.alternativer[i].nivaa < o.alternativer[best].nivaa))) {
        best = i
        bestD = d
      }
    }
    return best
  }
  for (const w of regel.suff) {
    if (sok.endsWith(w) && sok.length - w.length >= 3) {
      const st = sok.slice(0, -w.length)
      const treff = sokStamme(st)
      if (treff !== undefined) return treff
      if (regel.fuge && (st.endsWith("s") || st.endsWith("e")) && st.length >= 4) {
        const treff2 = sokStamme(st.slice(0, -1))
        if (treff2 !== undefined) return treff2
      }
    }
  }
  if (!o.forbokstav && regel.pref) {
    for (const w of regel.pref) {
      if (sok.startsWith(w) && sok.length - w.length >= 3) {
        const treff = sokStamme(sok.slice(w.length))
        if (treff !== undefined) return treff
      }
    }
  }
  return undefined
}

/**
 * Index of the answer a text matches, or null. Exact first, then canonical number/ordinal/conjunction/title/article
 * and category-noun compound forms, then loose article, phonetic spelling, inflected common nouns and small typos.
 * A real word from elsewhere in the bank ("Irak" when only Iran fits) is never loosely matched, inflected or read as a typo.
 */
export function finnAlternativ(o: Oppgave, tekst: string): number | null {
  const t = normaliser(tekst)
  if (!t) return null
  const direkte = o.indeks.get(t)
  if (direkte !== undefined) return direkte
  // The twin's own list (word play with an English premise) goes before the Norwegian look-alikes: "hamburger" is
  // wrong as a German word in Norwegian, but right as one in English.
  const egen = o.enIndeks.get(t)
  if (egen !== undefined && o.alternativer[egen].kunEn) return egen
  if (o.nei.has(t)) return null
  // The English names of the twin, right after the Norwegian ones: the server never knows which language is played.
  const engelsk = finnEngelsk(o, tekst, t)
  if (engelsk !== undefined) return engelsk
  if (o.streng) return null

  const treffKanonDirekte = o.kanonIndeks.get(t) ?? o.tittelIndeks.get(t)
  if (treffKanonDirekte !== undefined) return treffKanonDirekte

  // Canonical exact match: unifies Roman numerals, Arabic digits, Norwegian ordinals, "&"/"og"/"and",
  // "vitamin X"/"X-vitamin", and leading articles/titles typed by the player.
  // Skip multi-word/digit parsing on plain single-word inputs (keeps hot lookup paths O(1)).
  let kt = t
  let tall: string | null = null
  if (/[\s\d&.-]/.test(tekst)) {
    const wKanon = ordKanon(tekst)
    kt = wKanon.join("").replace(/aa/g, "a")
    tall = wKanon
      .filter((x) => /^\d+$/.test(x))
      .map((x) => String(Number(x)))
      .join(" ")
    if (kt && kt !== t) {
      const treffKanon = o.kanonIndeks.get(kt) ?? o.tittelIndeks.get(kt)
      if (treffKanon !== undefined) return treffKanon
    }
    if (wKanon.length > 1 && ARTIKLER.has(wKanon[0])) {
      const uten = wKanon.slice(1).join("").replace(/aa/g, "a")
      if (uten.length >= 4 && !o.nei.has(uten)) {
        const treff = o.kanonIndeks.get(uten) ?? o.indeks.get(uten)
        if (treff !== undefined) return treff
      }
    }
    if (o.harTittel && wKanon.length > 1 && TITLER.has(wKanon[0])) {
      const uten = wKanon.slice(1).join("").replace(/aa/g, "a")
      if (uten.length >= 4 && !o.nei.has(uten)) {
        const treff = o.kanonIndeks.get(uten) ?? o.indeks.get(uten) ?? o.tittelIndeks.get(uten) ?? o.loyseIndeks.get(uten)
        if (treff !== undefined) return treff
      }
    }
    if (o.harTittel && wKanon.length > 1) {
      // "Bush jr." is Bush; "Leo Messi", "Abe Lincoln" and "Barack Hussein Obama" have an answer's last name
      // and the same first initial.
      const navn = wKanon.filter((x) => !TITLER.has(x) && !ARTIKLER.has(x))
      const uten = navn.filter((x) => !GENERASJON.has(x))
      if (uten.length && uten.length < navn.length) {
        const k = uten.join("").replace(/aa/g, "a")
        const treff = k.length >= 4 && !o.nei.has(k) ? (o.indeks.get(k) ?? o.kanonIndeks.get(k) ?? o.etternavnIndeks.get(k)) : undefined
        if (treff !== undefined) return treff
      }
      const sist = uten.length >= 2 ? uten[uten.length - 1].replace(/aa/g, "a") : ""
      const person = o.personNavn.get(sist)?.find((x) => x.f === uten[0][0])
      if (person && !o.nei.has(kt) && !erKjent(tekst, t) && !kjente().has(kt)) return person.i
    }
  }

  const tVal = tall ?? ""
  // The generic rule (the prompt's own noun) is looser than the hand-written ones, so it waits until the input
  // is known not to be a real word from the bank.
  const katEksakt = o.katRegel?.generisk ? undefined : (finnKatTreff(o, t, tVal, false) ?? (kt !== t ? finnKatTreff(o, kt, tVal, false) : undefined))
  if (katEksakt !== undefined) return katEksakt

  // Another name the bank already knows for one of this prompt's answers ("mayo", "Cyprus", "tsatsiki").
  const viaAlias = finnViaAlias(o, t, tVal) ?? (kt !== t ? finnViaAlias(o, kt, tVal) : undefined)
  if (viaAlias !== undefined) return viaAlias

  // A surname the bank knows only as this same person elsewhere ("Dostojevskij") is still the person here.
  if (o.harTittel && erKjent(tekst, t)) {
    const e = o.etternavnIndeks.get(kt) ?? o.etternavnIndeks.get(t)
    const navn = aliaser().get(t)
    if (e !== undefined && navn) {
      const hoved = o.alternativer[e].nokler[0]
      const andre = [...navn.egen, ...navn.alias.map((x) => x.nokler)]
      if (andre.length && andre.every((n) => n[0] === hoved)) return e
    }
  }

  if (erKjent(tekst, t)) return finnBoydKjent(o, tekst, t) ?? null
  // An English word from the twins may still match by spelling ("chrysanthemum" → krysantemum), but never as a
  // Norwegian inflection, compound or typo ("bear" is no bær, "genie" no and).
  const engelskOrd = kjenteEngelske().has(t)

  if (o.katRegel?.kort && t.length >= 6) {
    const fraKatStamme = o.katStammer.get(t) ?? (kt !== t ? o.katStammer.get(kt) : undefined)
    if (fraKatStamme !== undefined) return fraKatStamme
  }
  const katFuzzy = (o.katRegel?.generisk ? finnKatTreff(o, t, tVal, false) : undefined) ?? finnKatTreff(o, t, tVal, true) ?? (kt !== t ? finnKatTreff(o, kt, tVal, true) : undefined)
  if (katFuzzy !== undefined) return katFuzzy

  const loyse = o.loyseIndeks.get(kt) ?? (kt !== t ? o.loyseIndeks.get(t) : undefined)
  if (loyse !== undefined) return loyse

  if (o.harTittel) {
    const etternavn = o.etternavnIndeks.get(kt) ?? (kt !== t ? o.etternavnIndeks.get(t) : undefined)
    if (etternavn !== undefined) return etternavn
  }

  if (kt.length >= 5) {
    const fon = o.fonetiskIndeks.get(`${fonetisk(kt)}|${tVal}`)
    if (fon !== undefined) return fon
  }

  if (engelskOrd) return null
  const boyd = finnBoyd(o, t)
  if (boyd !== undefined) return boyd
  const sammensatt = finnSammensatt(o, t, tVal)
  if (sammensatt !== undefined) return sammensatt

  let best: number | null = null
  let bestAvstand = Infinity
  const sjekkKart = (kart: Map<string, number>, tallKart: Map<string, string>, sok: string, engelsk = false) => {
    const fonStart = fonetisk(sok)[0]
    for (const [k, i] of kart) {
      if (tallKart.get(k) !== tVal) continue
      const sammeStart = k[0] === sok[0]
      // Short words keep the first-letter lock ("Mali" never matches "Bali"); longer non-bank words may slip on letter 1.
      if (!sammeStart && ((engelsk ? o.enForbokstav : o.forbokstav) || k.length < 6 || sok.length < 6)) continue
      const baseTol = toleranse(k.length)
      const tol = sammeStart || fonStart === fonetisk(k)[0] ? baseTol : Math.min(baseTol, 1)
      if (tol === 0) continue
      const d = avstand(sok, k, tol)
      if (d > tol) continue
      // An English name only wins when it is strictly closer, so Norwegian typos land where they always did.
      if (d < bestAvstand || (!engelsk && d === bestAvstand && best !== null && o.alternativer[i].nivaa < o.alternativer[best].nivaa)) {
        best = i
        bestAvstand = d
      }
    }
  }
  sjekkKart(o.indeks, o.tall, t)
  if (kt && kt !== t) sjekkKart(o.kanonIndeks, o.kanonTall, kt)
  if (!o.streng && o.enIndeks.size) sjekkKart(o.enIndeks, o.enTall, t, true)
  return best
}

const FORSLAG_MAKS_TREFF = 3
const FORSLAG_MAKS_UT = 2

function forslagToleranse(lengde: number) {
  return lengde <= 3 ? 0 : lengde <= 5 ? 1 : lengde <= 10 ? 2 : 3
}

/**
 * Anti-fishing live spelling suggestions ("Mente du …?") for a prompt.
 * Never fires on short inputs (< 4 chars), exact matches, explicitly excluded wrong answers, or
 * ambiguous inputs (> 3 matching answers) so players cannot fish for obscure tier-5 answers.
 * Candidates are ordered by closeness first, then most common tier first (never rarest first).
 */
export function forslagForOppgave(o: Oppgave, tekst: string): string[] {
  return forslagIndekser(o, tekst, false).map((i) => o.alternativer[i].vis)
}

/** The same for English players: English names count too, and each suggestion is shown by its English name. */
export function forslagForOppgaveEn(o: Oppgave, tekst: string): string[] {
  return forslagIndekser(o, tekst, true).map((i) => o.alternativer[i].en ?? o.alternativer[i].vis)
}

function forslagIndekser(o: Oppgave, tekst: string, engelsk: boolean): number[] {
  if (o.streng) return []
  const t = normaliser(tekst)
  if (t.length < 4 || o.nei.has(t)) return []
  if (o.indeks.has(t) || o.kanonIndeks.has(t) || o.tittelIndeks.has(t)) return []
  if (engelsk && finnEngelsk(o, tekst, t) !== undefined) return []

  let kt = t
  let tVal = ""
  if (/[\s\d&.-]/.test(tekst)) {
    const wKanon = ordKanon(tekst)
    kt = wKanon.join("").replace(/aa/g, "a")
    tVal = wKanon
      .filter((x) => /^\d+$/.test(x))
      .map((x) => String(Number(x)))
      .join(" ")
    if (kt && kt !== t && (o.kanonIndeks.has(kt) || o.tittelIndeks.has(kt))) return []
  }
  if (!kt || kt.length < 4) return []

  const erKjent = kjente().has(t) || (engelsk && kjenteEngelske().has(t))
  type Kandidat = { prio: number; dist: number; nivaa: number }
  const treff = new Map<number, Kandidat>()
  const leggTil = (i: number, prio: number, dist: number) => {
    const nivaa = o.alternativer[i].nivaa
    const g = treff.get(i)
    if (!g || prio < g.prio || (prio === g.prio && (dist < g.dist || (dist === g.dist && nivaa < g.nivaa)))) {
      treff.set(i, { prio, dist, nivaa })
    }
  }

  // 0. Exact structural, phonetic or category-compound matches (skipped for known bank words).
  if (!erKjent) {
    const loyse = o.loyseIndeks.get(kt) ?? (kt !== t ? o.loyseIndeks.get(t) : undefined)
    if (loyse !== undefined) leggTil(loyse, 0, 0)
    if (o.harTittel) {
      const etternavn = o.etternavnIndeks.get(kt) ?? (kt !== t ? o.etternavnIndeks.get(t) : undefined)
      if (etternavn !== undefined) leggTil(etternavn, 0, 0)
    }
    const kat = finnKatTreff(o, t, tVal, true) ?? (kt !== t ? finnKatTreff(o, kt, tVal, true) : undefined)
    if (kat !== undefined) leggTil(kat, 0, 0)
    if (o.katRegel?.kort && t.length >= 6) {
      const st = o.katStammer.get(t) ?? (kt !== t ? o.katStammer.get(kt) : undefined)
      if (st !== undefined) leggTil(st, 0, 0)
    }
    if (kt.length >= 5) {
      const fon = o.fonetiskIndeks.get(`${fonetisk(kt)}|${tVal}`)
      if (fon !== undefined) leggTil(fon, 0, 0)
    }
  }

  // 1. Tight typo and long-prefix matches on answer keys (skip fuzzy typos on known bank words like "Irak").
  const sokKart = (kart: Map<string, number>, tallKart: Map<string, string>, sok: string) => {
    const fonStart = fonetisk(sok)[0]
    for (const [k, i] of kart) {
      if (tallKart.get(k) !== tVal) continue
      if (erKjent) continue
      const maxLen = Math.max(sok.length, k.length)
      if (sok.length >= 6 && k.length > sok.length && k.startsWith(sok) && sok.length / k.length >= 0.55) {
        leggTil(i, 3, k.length - sok.length)
        continue
      }
      const sammeStart = k[0] === sok[0]
      if (!sammeStart && (o.forbokstav || maxLen < 6)) continue
      const baseTol = forslagToleranse(maxLen)
      const tol = sammeStart || fonStart === fonetisk(k)[0] ? baseTol : Math.min(baseTol, 1)
      if (tol === 0) continue
      const d = avstand(sok, k, tol)
      if (d > 0 && d <= tol && d / maxLen <= 0.34) {
        leggTil(i, 1, d)
      }
    }
  }
  sokKart(o.indeks, o.tall, t)
  if (kt !== t) sokKart(o.kanonIndeks, o.kanonTall, kt)
  if (engelsk) sokKart(o.enIndeks, o.enTall, t)

  // 2. Distinctive last-word / surname matching on multi-word answers (e.g. "dostojevski" -> "Fjodor Dostojevskij").
  if (!o.forbokstav && t.length >= 5) {
    const fonStart = fonetisk(t)[0]
    for (const { ord: sist, i } of o.sisteOrd) {
      if (t === sist) {
        if (!erKjent || sist.length >= 6) leggTil(i, 2, 0)
        continue
      }
      if (erKjent) continue
      if (t.length >= 6 && sist.length > t.length && sist.startsWith(t) && t.length / sist.length >= 0.55) {
        leggTil(i, 3, sist.length - t.length)
        continue
      }
      const maxLen = Math.max(t.length, sist.length)
      const sammeStart = t[0] === sist[0]
      if (!sammeStart && fonStart !== fonetisk(sist)[0]) continue
      const tol = sist.length <= 7 ? 1 : 2
      const d = avstand(t, sist, tol)
      if (d > 0 && d <= tol && d / maxLen <= 0.28) {
        leggTil(i, 2, d)
      }
    }
  }

  if (treff.size === 0 || treff.size > FORSLAG_MAKS_TREFF) return []
  return [...treff.entries()]
    .sort(([, a], [, b]) => a.prio - b.prio || a.dist - b.dist || a.nivaa - b.nivaa)
    .slice(0, FORSLAG_MAKS_UT)
    .map(([i]) => i)
}

type Alt = Oppgave["alternativer"][number]

/** The reveal: up to four of the most common answers and four of the rarest, shown by `navn`. */
function avsloring(liste: Alt[], navn: (a: Alt) => string) {
  const etter = (n: number, bareKuratert = false) => liste.filter((x) => x.nivaa === n && (!bareKuratert || !x.ekstra)).map(navn)
  const vanligste = [...etter(1, true), ...etter(2, true)].slice(0, 4)
  const kuratertSjeldne = [5, 4, 3].flatMap((n) => etter(n, true)).filter((v) => !vanligste.includes(v))
  const sjeldneste = (
    kuratertSjeldne.length >= 4 ? kuratertSjeldne : [5, 4, 3].flatMap((n) => etter(n)).filter((v) => !vanligste.includes(v))
  ).slice(0, 4)
  return { vanligste, sjeldneste, antall: liste.length }
}

/**
 * One answer judged, with the reveal in both languages. The English reveal shows English names, and for word play
 * the twin's own list, since the Norwegian rhymes mean nothing there.
 */
function vurderOppgave(o: Oppgave, tekst: string): Vurdering {
  const i = finnAlternativ(o, tekst)
  const a = i === null ? null : o.alternativer[i]
  const norske = o.alternativer.filter((x) => !x.kunEn)
  const no = avsloring(norske, (x) => x.vis)
  const en = avsloring(o.harEnSvar ? o.alternativer.filter((x) => x.kunEn) : norske, (x) => x.en ?? x.vis)
  return {
    nivaa: a?.nivaa ?? 0,
    treff: a?.vis ?? null,
    vanligste: no.vanligste,
    sjeldneste: no.sjeldneste,
    antall: no.antall,
    treffEn: a ? (a.en ?? a.vis) : null,
    vanligsteEn: en.vanligste,
    sjeldnesteEn: en.sjeldneste,
    antallEn: en.antall,
  }
}

export function kanSpillesStegern(dato: string, iDag = iDagOslo()) {
  return erGyldigDato(dato) && dato >= STEGERN_START && dato <= iDag
}

/** The bank runs in order from the start date and starts over when it runs out. */
export function dagFor(dato: string): StegernDag {
  const n = dagNummer(dato) - dagNummer(STEGERN_START)
  return stegernDager[((n % stegernDager.length) + stegernDager.length) % stegernDager.length]
}

/** Whether the date replays a day from an earlier round of the bank. */
export function erRepris(dato: string) {
  return dagNummer(dato) - dagNummer(STEGERN_START) >= stegernDager.length
}

// Receipts keep question 6 and the final honest without storing anything: the server signs each answer it
// judged, question 6 only checks an earlier answer that carries its receipt, and the final needs the ticket
// question 6 hands out. STEGERN_HEMMELIGHET can set the key; otherwise it is derived from SJAKK_GATEWAY_KEY,
// which Vercel already has, so the chess key itself never signs anything here. Without either (local
// development) the key lives for this process only.
let hemmelighet: Buffer | null = null
function nokkel() {
  if (hemmelighet) return hemmelighet
  const kilde = process.env.STEGERN_HEMMELIGHET || process.env.SJAKK_GATEWAY_KEY
  return (hemmelighet = kilde ? createHmac("sha256", kilde).update("67-stegern:kvittering").digest() : randomBytes(32))
}

const signer = (tekst: string) => createHmac("sha256", nokkel()).update(tekst).digest("base64url")

function stemmer(signatur: unknown, tekst: string) {
  if (typeof signatur !== "string") return false
  const a = Buffer.from(signatur)
  const b = Buffer.from(signer(tekst))
  return a.length === b.length && timingSafeEqual(a, b)
}

/** The receipt for answer `svar` to normal prompt `nr` (0–4) on `dato`. */
export const kvittering = (dato: string, nr: number, svar: string) => signer(`${dato}|${nr}|${normaliser(svar)}`)
export const harKvittering = (dato: string, nr: number, svar: string, k: unknown) => stemmer(k, `${dato}|${nr}|${normaliser(svar)}`)

/** The ticket to the final, handed out when question 6 is right. */
export const finaleBillett = (dato: string) => signer(`${dato}|finale`)
export const harFinaleBillett = (dato: string, b: unknown) => stemmer(b, `${dato}|finale`)

/** The five normal prompts; the final and question 6 are only told when they come up. */
export function dagensSporsmal(dato: string) {
  return dagFor(dato).sporsmal.map((s) => s.tekst)
}

/** The same five in English, null where the twin is missing (the page then shows the Norwegian). */
export function dagensSporsmalEn(dato: string) {
  return dagFor(dato).sporsmal.map((s) => engelskFor(s)?.tekst ?? null)
}

/** Which earlier question (1–5) question 6 asks about. */
export function sjetteNr(dato: string) {
  return 1 + Math.floor(tilfeldig(`stegern:sjette:${dato}`)() * NORMALE)
}

/** nr 0–4 are the normal prompts, 6 is the final. */
export function vurderSvar(dato: string, nr: number, tekst: string): Vurdering {
  const dag = dagFor(dato)
  const s = nr === 6 ? dag.finale : dag.sporsmal[nr]
  return vurderOppgave(oppgave(s), tekst)
}

/** Live spelling suggestions for question `nr` (0–4 or 6) on `dato`. */
export function forslagFor(dato: string, nr: number, tekst: string): string[] {
  const dag = dagFor(dato)
  const s = nr === 6 ? dag.finale : dag.sporsmal[nr]
  if (!s) return []
  return forslagForOppgave(oppgave(s), tekst)
}

/** The same for English players, shown by English names. */
export function forslagForEn(dato: string, nr: number, tekst: string): string[] {
  const dag = dagFor(dato)
  const s = nr === 6 ? dag.finale : dag.sporsmal[nr]
  if (!s) return []
  return forslagForOppgaveEn(oppgave(s), tekst)
}

// What counts as saying "nothing" when the earlier answer was left blank.
const INGENTING = new Set(
  ["", "ingenting", "ingen ting", "ingen", "ikke noe", "ikkeno", "tomt", "blankt", "blank", "pass", "ingen svar", "svarte ikke", "jeg svarte ikke", "jeg svarte ingenting", "hoppet over", "nada", "null", "-"].map(normaliser),
)

/**
 * Question 6: did the player give the same answer as on question `sjetteNr`? The same accepted answer counts
 * in any of its forms ("USA" then "Amerika"); otherwise the text itself must match, with a typo or two.
 * A blank answer back then is repeated by answering blank (or "ingenting") now.
 */
export function erGjentatt(dato: string, tidligere: string, svar: string) {
  const s = dagFor(dato).sporsmal[sjetteNr(dato) - 1]
  const a = normaliser(tidligere)
  const b = normaliser(svar)
  if (!a) return INGENTING.has(b)
  if (a === b) return true
  const o = oppgave(s)
  const ia = finnAlternativ(o, tidligere)
  if (ia !== null && ia === finnAlternativ(o, svar)) return true
  return b[0] === a[0] && tallIOrd(tidligere) === tallIOrd(svar) && avstand(a, b, toleranse(a.length)) <= toleranse(a.length)
}

export function finaleTekst(dato: string) {
  return dagFor(dato).finale.tekst
}

export function finaleTekstEn(dato: string) {
  return engelskFor(dagFor(dato).finale)?.tekst ?? null
}

/** Days ahead whose prompts a duel never uses, so it cannot spoil them once the bank starts over. */
export const DUELL_SPERRE_DAGER = 14

/**
 * The days a duel may take prompts from: only days before today, one per day in the bank, and never a bank day
 * that comes up again today or within DUELL_SPERRE_DAGER days.
 */
export function duellDager(iDag = iDagOslo()) {
  const sperret = new Set(Array.from({ length: DUELL_SPERRE_DAGER + 1 }, (_, k) => dagFor(leggTilDager(iDag, k))))
  const sett = new Set<StegernDag>()
  const ut: string[] = []
  // Newest first, so a bank day that repeats is used from its latest date.
  for (let d = leggTilDager(iDag, -1); d >= STEGERN_START; d = leggTilDager(d, -1)) {
    const dag = dagFor(d)
    if (sperret.has(dag) || sett.has(dag)) continue
    sett.add(dag)
    ut.push(d)
  }
  return ut.reverse()
}

export type DuellSporsmal = { dato: string; nr: number; tekst: string; tekstEn?: string }

/** Prompts of the duel bank are addressed with this in place of a date; `nr` is then the index in the bank. */
export const BANK = "bank"

/** A duel prompt by its address: a bank prompt, or prompt `nr` of an earlier day. */
function duellOppgaveFor(dato: string, nr: number): StegernSporsmal {
  return dato === BANK ? stegernDuellBank[nr] : dagFor(dato).sporsmal[nr]
}

/**
 * Every prompt a duel may use now: the whole duel bank, which the daily game never plays, and the five prompts of
 * each earlier day that duellDager allows.
 */
export function duellPulje(iDag = iDagOslo()): { dato: string; nr: number }[] {
  const bank = stegernDuellBank.map((_, nr) => ({ dato: BANK, nr }))
  const dager = duellDager(iDag).flatMap((dato) => Array.from({ length: NORMALE }, (_, nr) => ({ dato, nr })))
  return [...bank, ...dager]
}

/**
 * The prompts for round `runde` of the duel in room `kode`. Each round walks on through one shuffle of the pool,
 * so a room sees every prompt once before any comes back. Answers are judged by address, as on the daily page.
 */
export function duellSporsmal(kode: string, runde: number, iDag = iDagOslo(), antall = NORMALE): DuellSporsmal[] {
  const pulje = duellPulje(iDag)
  if (!pulje.length) return []
  const salt = `stegern:duell:${kode}`
  const n = Math.min(antall, pulje.length)
  return Array.from({ length: n }, (_, i) => {
    const { dato, nr } = iRotasjon(pulje, runde * n + i, salt)
    const s = duellOppgaveFor(dato, nr)
    const tekstEn = engelskFor(s)?.tekst
    return { dato, nr, tekst: s.tekst, ...(tekstEn ? { tekstEn } : {}) }
  })
}

/** Whether a duel may use this prompt now. Yesterday's list counts too, for a round that began before midnight. */
export function erDuellSporsmal(dato: string, nr: number, iDag = iDagOslo()) {
  if (!Number.isInteger(nr) || nr < 0) return false
  if (dato === BANK) return nr < stegernDuellBank.length
  return nr < NORMALE && (duellDager(iDag).includes(dato) || duellDager(leggTilDager(iDag, -1)).includes(dato))
}

/**
 * The signed verdict for a duel answer: what the player wrote, its tier, who wrote it, for which question of which
 * round in which room, and when the server judged it. Other players trust only this, never a tier a client claims.
 */
export function stegernDuellDom(p: { kode: string; runde: number; i: number; dato: string; nr: number; id: string; svar: string }, na = Date.now()) {
  const v = vurderOppgave(oppgave(duellOppgaveFor(p.dato, p.nr)), p.svar)
  // `te` is the English name of the matched answer, so English players see it; `tr` alone decides what counts.
  const dom = signerDom({ s: "stegern", k: p.kode, r: p.runde, i: p.i, d: p.dato, nr: p.nr, id: p.id, t: p.svar, n: v.nivaa, tr: v.treff, te: v.treffEn ?? null, ts: na })
  return { dom, vurdering: v }
}
