// 6/7-stegern on the server: the day's prompts, answer matching and the question 6 check.
// The engine only: it reads the bank through `Bank`, set with `brukBank`. ./stegern-logikk.ts gives it the whole bank
// (tests and scripts), ./stegern.ts the bank in pieces loaded on demand (pages and routes, see ./stegern-skar.ts).

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import type { Sprak } from "@/lib/sprak"
import type { EnSp } from "../../data/stegern/en-typer"
import type { StegernDag, StegernSporsmal } from "../../data/stegern/typer"
import { dagNummer, erGyldigDato, iDagOslo, iRotasjon, leggTilDager, tilfeldig } from "../dag"
import { land, omrader, type Kontinent } from "../geografi"
import { GJENTA_DM, hoppDm, NORMALE, STEGERN_START, type Nivaa, type Vurdering } from "../stegern"
import { signer as signerDom } from "./duell-signatur"
import { SLAG, slagFor } from "./stegern-slag"

export type EkstraSvar = { alias?: Record<string, string[]>; ekstra?: string[] }
export type Har = { has(k: string): boolean }
/**
 * A name in the reserve (stegern-slag.ts, stegern-reserve-bygg.ts): the number of its kind, the name shown, its tier, the
 * keys of the same thing on the lists of the prompts that ask for the kind (split by spaces), and its English name.
 */
export type ReservePost = [slag: number, vis: string, nivaa: 3 | 4 | 5, lista: string, en: string]

/**
 * The bank-wide word lists the matching asks about (see `Kjente`, `aliaser`, `hentVanligeNavneord`, `hentBankOrd`), when
 * a bank has them ready. Without them the engine builds them from every prompt (`Bank.allePrompter`).
 */
type FerdigeLister = {
  kjente(sprak: Sprak): Kjente
  aliaser(sprak: Sprak): { get(k: string): AliasNavn | undefined }
  navneord(sprak: Sprak): Har
  bankOrd: Har
}

/**
 * Where the engine reads the bank. Every read may throw `Mangler` while that part is not loaded yet; `kjor` loads it
 * and runs the call again. The whole bank (stegern-logikk.ts) never throws.
 */
export type Bank = {
  antallDager: number
  /** Day `i` of the bank (0 is the start date). */
  dag(i: number): StegernDag
  antallDuell: number
  duell(i: number): StegernSporsmal
  /** The English twin of a prompt read from this bank. */
  engelsk(s: StegernSporsmal): EnSp | undefined
  ekstra(tekst: string): EkstraSvar | undefined
  /** Ordbøkene's headwords for an inflected form (ordbank-boying.json). */
  boying(t: string): string | string[] | undefined
  /** Whether `t` is a headword in Ordbøkene's table. */
  erLemma(t: string): boolean
  /** The fingerprint of Ordbøkene's table, for `bankVersjon`. */
  ordbankAvtrykk(): string
  /** What the reserve has under a key, one entry per kind of thing. */
  reserve(k: string): readonly ReservePost[] | undefined
  /** The fingerprint of the reserve, for `bankVersjon`. */
  reserveAvtrykk(): string
  ferdige?: FerdigeLister
  /** Every daily prompt (finals too) in order, then the duel bank. Only the whole bank. */
  allePrompter?(): StegernSporsmal[]
  /** Everything `bankVersjon()` and `byggBankOrd` read at once. Only the whole bank. */
  helhet?(): { dager: unknown; enDager: unknown; duell: unknown; enDuell: unknown; ekstra: unknown }
}

/** Thrown by a bank read whose part is not loaded yet; `last` loads it. */
export class Mangler {
  constructor(readonly last: () => Promise<unknown>) {}
}

let bank: Bank | null = null
const hentBank = () => {
  if (!bank) throw new Error("6/7-Stegern: ingen bank (brukBank)")
  return bank
}

/** Runs `f` against the bank, loading what it is missing and running it again until it has all it needs. */
export async function kjor<T>(f: () => T): Promise<T> {
  for (;;) {
    try {
      return f()
    } catch (e) {
      if (!(e instanceof Mangler)) throw e
      await e.last()
    }
  }
}

/**
 * How kind the typo rules are. A typo counts when no more than this share of the longer text's letters is wrong
 * (see `toleranse` for how many typos a length allows at most). Lower it to make the game stricter, raise it to make
 * it kinder. Typos on top of a sound-alike spelling (`fonetisk`) use `MAKS_FEILANDEL_FONETISK`.
 */
const MAKS_FEILANDEL = 0.3
const MAKS_FEILANDEL_FONETISK = 0.3
/** A first letter may be wrong from this length on, in both texts ("Mali" never becomes Bali). */
const FORBOKSTAV_MIN = 5
/** A text at least this long that is the start of one answer only, and this share of it, counts ("Schwarzenegg"). */
export const PREFIKS_MIN = 5
export const PREFIKS_ANDEL = 0.6
/**
 * When a real word from elsewhere in the bank stops: when a related prompt has it as an answer or a wrong answer.
 * Related means sharing at least `minDelte` answers and `minAndel` of the shorter list. `{ minDelte: 1, minAndel: 0 }`
 * is the strict variant (any shared answer). Elsewhere the word gets one typo at most (see `finnAlternativ`).
 */
export const BESLEKTET = { minDelte: 2, minAndel: 0.04 }
/**
 * Prompts so alike that a kind of an answer in one is a kind of it in the other too ("giftslange" on egg-laying
 * animals is a slange, see `finnKjentSammensatt`): the same measure as `BESLEKTET`, with a fifth of the shorter list.
 */
export const NAER_SLEKT = { minDelte: 2, minAndel: 0.2 }
/** How many of the bank prompts that have a compound must also have its last part before it counts as a kind of it. */
const HODE_ANDEL = 0.75
/** A word in the names of hand-written answers in this many prompts or more is too common to name one answer alone. */
export const VANLIG_NAVNEORD = 8

// Text with nothing for `ord` to fold (no accents or other non-ASCII, no "#" or "+"), which only needs lowercase.
const ENKEL_ASCII = /^[^#+\u0080-\uffff]*$/

/** The words of a text in lowercase letters and digits, with the leading article dropped ("en banan" → ["banan"]). */
function ord(s: string) {
  const t = (ENKEL_ASCII.test(s) ? s.toLowerCase() : foldet(s))
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(?:en|ei|et) (?=\S)/, "")
  return t ? t.split(" ") : []
}

/** Lowercase with accents dropped and æ, ø, ß, "#" and "+" written out, for `ord`. */
function foldet(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/ß/g, "ss")
    // Keep "C#" and "C++" apart from "C".
    .replace(/#/g, " sharp")
    .replace(/\+/g, " pluss")
}

/** Like `normaliser`, but æ, ø and å are kept, so "løver" and the song "Lover" stay apart. */
export function raaNokkel(s: string) {
  // Printable ASCII has no accents to drop.
  return (/^[\x20-\x7e]*$/.test(s) ? s.toLowerCase() : s.toLowerCase().replace(/å/g, "\u0001").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u0001/g, "å"))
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

// English ordinals, read like the Norwegian ones after "the" ("Henry the Eighth" = "Henry VIII").
const ORDENSTALL_EN: Record<string, string> = {
  first: "1",
  second: "2",
  third: "3",
  fourth: "4",
  fifth: "5",
  sixth: "6",
  seventh: "7",
  eighth: "8",
  ninth: "9",
  tenth: "10",
  eleventh: "11",
  twelfth: "12",
  thirteenth: "13",
  fourteenth: "14",
  fifteenth: "15",
  sixteenth: "16",
  seventeenth: "17",
  eighteenth: "18",
  nineteenth: "19",
  twentieth: "20",
}

// Cardinal number words in both languages, as they look after `ord` ("åtte" → "atte", "førti" → "forti"). "en", "ei"
// and "et" are left out: they are far more often the article than the number.
const TALLORD: Record<string, number> = {
  null: 0, zero: 0, ett: 1, one: 1, to: 2, two: 2, tre: 3, three: 3, fire: 4, four: 4, fem: 5, five: 5, seks: 6, six: 6,
  sju: 7, syv: 7, seven: 7, atte: 8, eight: 8, ni: 9, nine: 9, ti: 10, ten: 10, elleve: 11, eleven: 11, tolv: 12, twelve: 12,
  tretten: 13, thirteen: 13, fjorten: 14, fourteen: 14, femten: 15, fifteen: 15, seksten: 16, sixteen: 16, sytten: 17,
  seventeen: 17, atten: 18, eighteen: 18, nitten: 19, nineteen: 19, tjue: 20, tyve: 20, twenty: 20, tretti: 30, thirty: 30,
  forti: 40, forty: 40, femti: 50, fifty: 50, seksti: 60, sixty: 60, sytti: 70, seventy: 70, atti: 80, eighty: 80, nitti: 90,
  ninety: 90, hundre: 100, hundred: 100, tusen: 1000, thousand: 1000,
}
// Number words that are also everyday words (a tree, fire, "to", nickel, titanium): alone they stay words, so the
// element "fire" never becomes 4. Next to other words they count as numbers ("De to Sicilier" = "De 2 Sicilier"), but
// never stop a typo match (see `tallPasser`): "Star Tre" is still a typo of "Star Trek".
const TVETYDIGE_TALLORD = new Set(["to", "tre", "fire", "ni", "ti"])
// "to" is mostly the English preposition ("Coming to America" is no "Coming 2 America"), so it is only a number
// first in a text or after these ("To tårn", "De to Sicilier").
const FOR_TO = new Set(["de", "dei", "the"])
// Norwegian and English tens and units written as one word: "tjuefem", "twentyfive" (a hyphen is already a space).
const SAMMENSATT_TALL =
  /^(tjue|tyve|tretti|forti|femti|seksti|sytti|atti|nitti|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(en|ett|to|tre|fire|fem|seks|sju|syv|atte|ni|one|two|three|four|five|six|seven|eight|nine)$/

/**
 * How number words are read: "alle" as numbers; "sikre" leaves the ambiguous ones (TVETYDIGE_TALLORD) as words;
 * "ingen" leaves every number word as a word, exactly as before number words counted.
 */
export type Tallord = "alle" | "sikre" | "ingen"

function tallVerdi(w: string | undefined, alene: boolean, sikre = false): number | undefined {
  if (w === undefined) return undefined
  const v = TALLORD[w]
  if (v !== undefined) return (alene || sikre) && TVETYDIGE_TALLORD.has(w) ? undefined : v
  const m = SAMMENSATT_TALL.exec(w)
  return m ? TALLORD[m[1]] + (m[2] === "en" ? 1 : TALLORD[m[2]]) : undefined
}

/**
 * Number words read as digits, so "seven high", "sju high" and "7 high" are one text. A run of number words is one
 * number when it reads as one ("twenty one" = 21, "one hundred and one" = 101, "nineteen hundred" = 1900); two units
 * in a row stay two numbers.
 */
function tallordSomSifre(ord: string[], sikre: boolean): string[] {
  const alene = ord.length === 1
  const ut: string[] = []
  let tusen = 0
  // The part below a thousand, -1 when nothing is open yet.
  let gruppe = -1
  // What the open group may still take: 99 after "hundred", 9 after a ten ("twenty"), 0 when it is complete.
  let rom = 0
  let harHundre = false
  let aktiv = false
  const avslutt = () => {
    if (aktiv) ut.push(String(tusen + Math.max(gruppe, 0)))
    tusen = 0
    gruppe = -1
    rom = 0
    harHundre = false
    aktiv = false
  }
  for (let i = 0; i < ord.length; i++) {
    const w = ord[i]
    const v = w === "to" && i > 0 && !FOR_TO.has(ord[i - 1]) ? undefined : tallVerdi(w, alene, sikre)
    if (v === undefined) {
      // "one hundred and one", "hundre og fem": the "and" belongs to the number.
      const neste = tallVerdi(ord[i + 1], alene, sikre)
      if (aktiv && w === "og" && rom === 99 && neste !== undefined && neste > 0 && neste < 100) continue
      avslutt()
      ut.push(w)
      continue
    }
    if (v === 100) {
      if (aktiv && !harHundre && gruppe >= 1 && gruppe < 100) gruppe *= 100
      else if (aktiv && gruppe < 0 && tusen > 0) gruppe = 100
      else {
        avslutt()
        aktiv = true
        gruppe = 100
      }
      harHundre = true
      rom = 99
    } else if (v === 1000) {
      if (aktiv && tusen === 0 && gruppe >= 1) tusen = gruppe * 1000
      else {
        avslutt()
        aktiv = true
        tusen = 1000
      }
      gruppe = -1
      harHundre = false
      rom = 99
    } else if (aktiv && v > 0 && v <= rom && !(rom === 9 && v >= 10)) {
      gruppe = Math.max(gruppe, 0) + v
      rom = v >= 20 && v % 10 === 0 ? 9 : 0
    } else {
      avslutt()
      aktiv = true
      gruppe = v
      rom = v >= 20 && v % 10 === 0 ? 9 : 0
    }
  }
  avslutt()
  return ut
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
// Small words that say nothing about which answer a part of a name means ("Saint Agnes and the Burning Train").
const FYLLORD = new Set(["og", "and", "of", "the", "i", "pa", "av", "de", "la", "le", "les", "du", "von", "van", "der", "den", "det", "el", "al", "di", "da", "to", "in", "on", "for", "med", "til", "fra", "som", "en", "et", "ei", "a", "an", "new", "ny", "nye", "saint", "san", "santa", "st", "sor", "nord", "ost", "vest", "south", "north", "east", "west", "store", "lille", "great", "little", "big"])
// Generation markers dropped from people's names ("Bush jr." → "Bush").
const GENERASJON = new Set(["jr", "sr", "junior", "senior", "jun", "sen"])
const VITAMIN = /^(?:[acdek]|b\d{0,2})$/

/**
 * Words with Roman numerals, Arabic digits, Norwegian and English ordinals, number words ("seven" = "sju" = "7", see
 * `tallordSomSifre`), "&"/"og"/"and" conjunctions and "vitamin X"/"X-vitamin" order unified ("Olav den fjerde" →
 * ["olav", "4"], "gin & tonic" = "gin og tonic"). `tallord` says which number words count (see `Tallord`); "ingen"
 * reads a text exactly as before number words counted.
 */
function ordKanon(s: string, tallord: Tallord = "alle") {
  const pre = s
    .toLowerCase()
    .replace(/åttende/g, "aattende")
    .replace(/\s*&\s*/g, " og ")
  const ra = ord(pre).flatMap((w) => {
    const m = /^([a-z]{2,})(\d+)$/.exec(w)
    if (m) return [m[1], m[2]]
    // "2nd", "21st", "4th": the digits are the number.
    const e = tallord === "ingen" ? null : /^(\d+)(?:st|nd|rd|th)$/.exec(w)
    return e ? [e[1]] : [w]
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
    if ((w === "den" || (w === "the" && tallord !== "ingen")) && i > 0 && i + 1 < ra.length) {
      const neste = ra[i + 1]
      const orden = w === "den" ? ORDENSTALL[neste] : ORDENSTALL_EN[neste]
      if (orden) {
        ut.push(orden)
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
  const ferdig = tallord === "ingen" ? ut : tallordSomSifre(ut, tallord === "sikre")
  if (ferdig.length === 2 && ferdig[0] === "vitamin" && VITAMIN.test(ferdig[1])) return [ferdig[1], "vitamin"]
  return ferdig
}

/** What any rule of `fonetisk` changes: most names have none of it. */
const LYDREGEL = /[chqxwzy]|skj|tj|gn|oe|ae|([a-z])\1/

/**
 * Phonetic skeleton unifying common Norwegian/English/Italian spelling variants: sch/sh/skj/tj → sj, th → t,
 * c/ch/ck/q/qu → k, x → ks, ph → f, a silent h after r/g/k/d/b ("Rhodos", "Afghanistan", "Bhutan"), gn → nj
 * ("lasagne" = "lasanje"), oe → o, ae → a, w → v, z → s, y → i and double letters as one ("Teksas" = "Texas",
 * "kapucino" = "cappuccino", "njokki" = "gnocchi").
 */
function fonetisk(s: string) {
  if (!LYDREGEL.test(s)) return s
  return s
    .replace(/sch/g, "sj")
    .replace(/skj/g, "sj")
    .replace(/tj/g, "sj")
    .replace(/sh/g, "sj")
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/ch/g, "k")
    .replace(/ck/g, "k")
    .replace(/qu?/g, "k")
    .replace(/x/g, "ks")
    .replace(/c/g, "k")
    .replace(/([rgkdb])h/g, "$1")
    .replace(/gn/g, "nj")
    .replace(/oe/g, "o")
    .replace(/ae/g, "a")
    .replace(/w/g, "v")
    .replace(/z/g, "s")
    .replace(/y/g, "i")
    // A doubled letter is one; a longer run is no spelling slip ("Rocky IIII" is no Rocky).
    .replace(/([a-z])\1+/g, (m: string, c: string) => (m.length === 2 ? c : m))
}

/** Canonical key unifying Roman numerals, Arabic digits, ordinals, number words and &/og/and. */
export function kanoniser(s: string, tallord: Tallord = "alle") {
  return ordKanon(s, tallord).join("").replace(/aa/g, "a")
}

/**
 * The numbers in a text, Roman numerals and Norwegian ordinals included: "Rocky II" and "Rocky 2" → "2",
 * "Henrik VIII" and "Henrik den åttende" → "8". A lone "i" is the preposition, not 1. Numbers are never typos of each other.
 */
export function tallIOrd(s: string, tallord: Tallord = "alle") {
  return tallAv(ordKanon(s, tallord))
}

/** The numbers among canonical words, as `tallIOrd` gives them. */
const tallAv = (w: string[]) =>
  w
    .filter((x) => /^\d+$/.test(x))
    .map((x) => String(Number(x)))
    .join(" ")

/** A text's numbers read three ways (see `Tallord`), for `tallPasser`. */
type TekstTall = { alle: string; sikre: string; ingen: string }
const ingenTall: TekstTall = { alle: "", sikre: "", ingen: "" }
const tekstTall = (tekst: string): TekstTall => ({ alle: tallIOrd(tekst), sikre: tallIOrd(tekst, "sikre"), ingen: tallIOrd(tekst, "ingen") })

/**
 * Whether a text's numbers allow a typo match with an answer key. Both sides read number words as numbers, so "Rocky
 * Five" is never a typo of "Rocky". A text whose only number words are ambiguous or misspelt is also compared as
 * before number words counted, so "Ocean's Elevn" still finds "Ocean's Eleven" and "Star Tre" "Star Trek".
 */
function tallPasser(o: Oppgave, k: string, t: TekstTall) {
  return o.tall.get(k) === t.alle || (t.sikre === t.ingen && o.tallUtenOrd.get(k) === t.ingen)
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

/**
 * Typos allowed at most for a text of this length: none up to 3 letters, 1 up to 5, 2 up to 15, then 3. The
 * matching takes the shorter of the two texts, and `MAKS_FEILANDEL` caps the share of wrong letters on top.
 * "Mente du …?" uses the same allowance, so what it suggests is also accepted.
 */
export function toleranse(lengde: number) {
  return lengde <= 3 ? 0 : lengde <= 5 ? 1 : lengde <= 15 ? 2 : 3
}

/** Whether `d` typos between texts of these lengths count (see `toleranse` and `MAKS_FEILANDEL`). */
function innenfor(d: number, a: number, b: number, andel = MAKS_FEILANDEL) {
  return d > 0 && d <= toleranse(Math.min(a, b)) && d / Math.max(a, b) <= andel
}

/** Whether two texts are the same but for two neighbouring letters swapped ("Jamie" and "Jaime"). */
function erOmbytting(a: string, b: string) {
  if (a.length !== b.length || a === b) return false
  let i = 0
  while (a[i] === b[i]) i++
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
}

// Plural and definite endings tried when the bare stem is a common noun in the list ("katter" → "katt",
// "eplet" → "eple"). A single letter only comes off a stem of five letters or more.
const ENDELSER = ["ene", "ane", "er", "ar", "en", "et", "r", "s", "e"]
/** Endings that make one form of a common noun of another (`finnSammeOrd`). */
const FORM_ENDELSER = ["ene", "ane", "er", "ar", "en", "et", "ne", "r", "n", "e", "a"]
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
  /** A country or capital: its id, which of the two, and the names written after the token ("#GB/England"). */
  sted?: { id: string; hovedstad: boolean; ekstra: string[] }
  /** English answers only: the name shown to English players. */
  en?: string
  /** English answers only: an answer from the twin's own list (word play). */
  kunEn?: boolean
}
/** The answer a text is judged as: one on the prompt's list, or one from the reserve. */
export type Treff = Pick<Alternativ, "vis" | "nivaa" | "en"> & { /** Its place on the list, null from the reserve. */ i: number | null }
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
  /** People's and characters' first names that only one answer has ("Samwell" is Samwell Tarly). */
  fornavnIndeks: Map<string, number>
  /** The first and last names above by their phonetic skeleton (`fonetisk`), where only one answer has it. */
  navnFonetisk: Map<string, number>
  /** Hand-written one-word names ("Bach", "Stannis"), which a full name may end or start with (see `finnFulltNavn`). */
  ettordsNokler: Map<string, number>
  /** Whole words of multi-word answers that only one answer has ("Shawshank", "Niro"); see `finnDelnavn`. */
  delOrd: Map<string, number>
  /** The words of each multi-word name, for a part of a name typed in several words. */
  navnOrd: { i: number; ord: string[] }[]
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
  /** Keys of lowercase common nouns, the only answers that are inflected (Norwegian only). */
  boyelige: Map<string, number>
  /** Singular stems of stored plural common nouns ("sokker" → "sokk", "bønner" → "bønne"). */
  boyeligeStammer: Map<string, number>
  /** The numbers in each key (see `tallIOrd`), number words included. */
  tall: Map<string, string>
  /** The same without number words, for typos inside one (see `tallPasser`). */
  tallUtenOrd: Map<string, string>
  kanonTall: Map<string, string>
  /** Whether the prompt is about people/characters/royalty, so a leading title ("Kong ", "Sir ", "Kaptein ") is optional. */
  harTittel: boolean
  /** Whether the prompt restricts answers to a specific starting letter. */
  forbokstav: boolean
  streng: boolean
  nei: Set<string>
  /** The language of these answers' names. A game also accepts the other language's (see `finnSvar`). */
  sprak: Sprak
  /** English only: the answers are the twin's own list (word play), not the Norwegian list by English names. */
  egenListe: boolean
}

const kontinenter = new Set<string>(["Europa", "Asia", "Afrika", "Nord-Amerika", "Sør-Amerika", "Oseania"])
const landEtterId = new Map(omrader.map((o) => [o.id, o]))

// Common misspellings that are real words elsewhere in the bank, so the typo rule would not catch them.
const EKSTRA_LANDNAVN: Record<string, string[]> = { LI: ["Lichtenstein"] }

function landNavn(id: string) {
  const o = landEtterId.get(id)
  if (!o) throw new Error(`Ukjent land: ${id}`)
  return { vis: o.navn, navn: [o.navn, o.en, ...o.svar, ...(EKSTRA_LANDNAVN[id] ?? [])] }
}

function hovedstadNavn(id: string) {
  const o = landEtterId.get(id)
  if (!o?.hovedstad) throw new Error(`Ukjent hovedstad: ${id}`)
  return { vis: o.hovedstad, navn: [o.hovedstad, o.hovedstadEn, ...o.hovedstadSvar] }
}

// The country data's extra names mix English, local and Norwegian ones. These words and spellings are Norwegian,
// so English players are not given them ("De forente stater", "Kanada", "Sør-Tarawa", "Bukarest").
const NORSKE_STEDSORD = new Set(["og", "den", "det", "av", "republikken", "republikk", "forente", "foderasjon", "foderasjonen", "staten", "kongerike", "by", "sor", "nord", "ost", "vest", "ny", "fransk", "nederlandsk", "del"])
const NORSKE_STEDSNAVN = new Set(
  [
    "Kanada", "Kuba", "Amerika", "Hviterussland", "Lettland", "Rumenia", "Kasakstan", "Azerbajdsjan", "Tadsjikia", "Kirgisia", "Mikronesia",
    "Katar", "Birma", "Swasiland", "Nederlandene", "Makedonia", "Emiratene", "Vatikanet", "Makao", "Italien", "Noreg", "DR Kongo",
    "Kongo-Kinshasa", "Kongo-Brazzaville", "Amerikanske Samoa", "Kapstaden", "Algier", "Athen", "Bukarest", "Varsjava", "Kijev", "Kisjinev",
    "Khartum", "Asjgabat",
  ].map(normaliser),
)

const norskeStedsnavn = new Map<string, boolean>()
function erNorskStedsnavn(n: string) {
  let norsk = norskeStedsnavn.get(n)
  if (norsk === undefined) {
    norsk = /[æøå]/i.test(n) || ord(n).some((w) => NORSKE_STEDSORD.has(w)) || NORSKE_STEDSNAVN.has(normaliser(n))
    norskeStedsnavn.set(n, norsk)
  }
  return norsk
}

/** A country's or capital's names for English players: the English name first, then the extra names that are not Norwegian. */
function engelskeStedsnavn(id: string, hovedstad: boolean) {
  const o = landEtterId.get(id)
  if (!o) throw new Error(`Ukjent land: ${id}`)
  if (hovedstad && !o.hovedstad) throw new Error(`Ukjent hovedstad: ${id}`)
  const [forste, ...andre] = hovedstad ? [o.hovedstadEn || o.hovedstad, ...o.hovedstadSvar] : [o.en, ...o.svar, ...(EKSTRA_LANDNAVN[id] ?? [])]
  return [forste, ...andre.filter((n) => !erNorskStedsnavn(n))]
}

const oppgaveCache: Record<Sprak, WeakMap<StegernSporsmal, Oppgave>> = { no: new WeakMap(), en: new WeakMap() }

/**
 * Expands a prompt's answer string into answers with tiers and a lookup from normalised text, for players of `sprak`
 * (Norwegian by default). Norwegian never looks at the English twin. English uses the twin (en-typer.ts): `en` gives
 * it, by default it is looked up in the bank, and null leaves it out.
 */
export function byggOppgave(s: StegernSporsmal, valg?: { utenEkstra?: boolean; sprak?: Sprak; en?: EnSp | null }): Oppgave {
  const sprak = valg?.sprak ?? "no"
  const medCache = !valg?.utenEkstra && valg?.en === undefined
  if (medCache) {
    const hurtig = oppgaveCache[sprak].get(s)
    if (hurtig) return hurtig
  }
  const oppgave = new SenOppgave(s, medCache ? grunnFor(s, sprak) : byggGrunn(s, sprak, valg))
  if (medCache) oppgaveCache[sprak].set(s, oppgave)
  return oppgave
}

/**
 * The cheap part of a prompt's answers: their keys, the exact lookup, the common nouns and the keys that keep æ, ø
 * and å. It is all the bank-wide word lists need (`hentKjente`, `aliaser`), so a cold server builds those from every
 * prompt in the bank without the costly looser lookups, which `byggIndekser` adds for the prompts actually played.
 */
type Grunn = Pick<Oppgave, "alternativer" | "indeks" | "boyelige" | "boyeligeStammer" | "raaNokler" | "raaEgennavn" | "nei" | "sprak" | "egenListe"> & {
  /** Each answer's names as written, one for each of its keys in `nokler`. */
  navn: string[][]
  forbokstav: string | null
}

const grunnCache: Record<Sprak, WeakMap<StegernSporsmal, Grunn>> = { no: new WeakMap(), en: new WeakMap() }

/** `byggGrunn` for a prompt in the bank, built once. */
function grunnFor(s: StegernSporsmal, sprak: Sprak) {
  let g = grunnCache[sprak].get(s)
  if (!g) grunnCache[sprak].set(s, (g = byggGrunn(s, sprak)))
  return g
}

/** The exact lookup of a bank prompt's answers, without building the costly looser ones (for the build of the shards). */
export const noklerFor = (s: StegernSporsmal, sprak: Sprak): ReadonlyMap<string, number> => grunnFor(s, sprak).indeks

const kuratertCache: Record<Sprak, WeakMap<StegernSporsmal, Grunn>> = { no: new WeakMap(), en: new WeakMap() }

/**
 * The hand-written answers of a prompt in the bank (with their open-data aliases, without the open-data extra
 * answers), built once. The bank-wide word lists (`hentKjente`, `aliaser`) only need these: the ~90 000 extras made
 * far too many texts "real words" that are never typos, and made a cold server slow.
 */
function kuratertGrunn(s: StegernSporsmal, sprak: Sprak) {
  let g = kuratertCache[sprak].get(s)
  if (!g) kuratertCache[sprak].set(s, (g = byggGrunn(s, sprak, { utenEkstra: "svar" })))
  return g
}

/** A prompt's answers for players of `sprak` with their keys (see `Grunn`); `valg` as for `byggOppgave`. */
function byggGrunn(s: StegernSporsmal, sprak: Sprak, valg?: { utenEkstra?: boolean | "svar"; en?: EnSp | null }): Grunn {
  const { alternativer, forbokstav } = norskeAlternativer(s, valg?.utenEkstra ?? false)
  const nei = new Set((s.nei ?? "").split(",").map(normaliser).filter(Boolean))
  if (sprak === "no") return grunnNokler(alternativer, forbokstav, nei, "no", false)
  const tvilling = valg?.en === undefined ? engelskFor(s) : (valg.en ?? undefined)
  const en = engelskeAlternativer(s, alternativer, tvilling)
  for (const k of (tvilling?.nei ?? "").split(",").map(normaliser)) if (k) nei.add(k)
  // A Norwegian name the English answers do not share is wrong in English, also as a near miss ("eple", "Kroatia").
  const engelske = new Set(en.alternativer.flatMap((a) => a.nokler.map(bankNokkel)))
  for (const n of en.norske) {
    const k = bankNokkel(n)
    if (k && !engelske.has(k)) nei.add(k)
  }
  return grunnNokler(en.alternativer, en.forbokstav, nei, "en", en.egenListe)
}

/**
 * The Norwegian answer list with tiers (names not yet normalised) and its starting letter, if any. `utenEkstra`
 * leaves out the open data (ekstra-svar.json): true leaves out all of it, "svar" only its extra tier-5 answers.
 */
function norskeAlternativer(s: StegernSporsmal, utenEkstra: boolean | "svar") {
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
        alternativer.push({ vis: l.vis, nokler: [...l.navn, ...ekstra], nivaa, geo: true, sted: { id, hovedstad: false, ekstra } })
      } else if (/^\$[A-Z]{2}$/.test(forste)) {
        const id = forste.slice(1)
        const h = hovedstadNavn(id)
        brukteHovedsteder.add(id)
        alternativer.push({ vis: h.vis, nokler: [...h.navn, ...ekstra], nivaa, geo: true, sted: { id, hovedstad: true, ekstra } })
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
        alternativer.push({ vis: l.vis, nokler: l.navn, nivaa, geo: true, sted: { id, hovedstad: false, ekstra: [] } })
      }
    } else if (type === "kontinent" || type === "hovedstad") {
      if (!kontinenter.has(verdi)) throw new Error(`Ukjent kontinent: ${verdi}`)
      for (const l of land) {
        if (l.kontinent !== (verdi as Kontinent)) continue
        if (type === "kontinent" && !brukteLand.has(l.id)) {
          brukteLand.add(l.id)
          alternativer.push({ vis: l.navn, nokler: landNavn(l.id).navn, nivaa, geo: true, sted: { id: l.id, hovedstad: false, ekstra: [] } })
        } else if (type === "hovedstad" && !brukteHovedsteder.has(l.id)) {
          brukteHovedsteder.add(l.id)
          const h = hovedstadNavn(l.id)
          alternativer.push({ vis: h.vis, nokler: h.navn, nivaa, geo: true, sted: { id: l.id, hovedstad: true, ekstra: [] } })
        }
      }
    } else if (type === "start") {
      const b = normaliser(verdi)
      for (const l of land) {
        if (brukteLand.has(l.id) || !normaliser(l.navn).startsWith(b)) continue
        brukteLand.add(l.id)
        alternativer.push({ vis: l.navn, nokler: landNavn(l.id).navn, nivaa, geo: true, sted: { id: l.id, hovedstad: false, ekstra: [] } })
      }
    } else {
      throw new Error(`Ukjent utfylling: ${token}`)
    }
  }

  // Merge open-data enrichments from Bokmålsordboka & Wikidata (aliases on existing tiers + extra answers at tier 5).
  const ekstra = utenEkstra === true ? undefined : hentBank().ekstra(s.tekst)
  if (ekstra?.alias) {
    for (const a of alternativer) {
      const k = bankNokkel(a.vis)
      const syn = ekstra.alias[k]
      if (syn?.length) a.nokler = [...a.nokler, ...syn]
    }
  }
  if (ekstra?.ekstra && !utenEkstra) {
    for (const ra of ekstra.ekstra) {
      const navn = ra.split("/").map((n) => n.trim()).filter(Boolean)
      if (navn.length) alternativer.push({ vis: navn[0], nokler: navn, nivaa: 5, geo: false, ekstra: true })
    }
  }
  return { alternativer, forbokstav: forbokstav as string | null }
}

/**
 * The answers for English players, with the Norwegian names they must not get (`norske`). The twin's own list
 * (word play) replaces the Norwegian one, and so does a Norwegian starting-letter list of countries, read by the
 * English names. Otherwise every Norwegian answer keeps its place and tier: by its English aliases when the twin has
 * them, by the English country names for countries, and by its own names when it has no English alias (they are
 * already English or international: mango, Rio de Janeiro).
 */
function engelskeAlternativer(s: StegernSporsmal, norske: Alternativ[], en: EnSp | undefined) {
  const liste = en?.svar ?? (s.svar.includes("@start:") ? s.svar : undefined)
  if (liste !== undefined) return { ...engelskListe(liste, en?.tekst ?? s.tekst), egenListe: true }

  const alias = new Map<string, string[]>()
  for (const [kilde, navn] of Object.entries(en?.alias ?? {})) {
    const navnene = navn.split("/").map((t) => t.trim()).filter(Boolean)
    if (navnene.length) alias.set(kilde, navnene)
  }
  const norskeNavn: string[] = []
  const alternativer = norske.map((a): Alternativ => {
    if (a.sted) {
      const navn = engelskeStedsnavn(a.sted.id, a.sted.hovedstad)
      norskeNavn.push(...a.nokler)
      return { ...a, nokler: [...navn, ...a.sted.ekstra.filter((n) => !erNorskStedsnavn(n))], en: navn[0] }
    }
    const engelske = !a.ekstra && a.kilde !== undefined ? alias.get(a.kilde) : undefined
    if (!engelske) return { ...a, nokler: [...a.nokler], en: a.vis }
    norskeNavn.push(...a.nokler)
    return { ...a, nokler: engelske, en: engelske[0] }
  })
  return { alternativer, forbokstav: null, norske: norskeNavn, egenListe: false }
}

/** An English answer list (the twin's `svar`, or a Norwegian starting-letter list), parsed like `svar`. */
function engelskListe(svar: string, tekst: string) {
  const grupper = svar.split("|")
  if (grupper.length !== 5) throw new Error(`Fem nivåer trengs (engelsk): ${tekst}`)
  const alternativer: Alternativ[] = []
  const norske: string[] = []
  const brukteLand = new Set<string>()
  const brukteHovedsteder = new Set<string>()
  const utfyll: [string, Alternativ["nivaa"]][] = []
  let forbokstav: string | null = null
  // Countries keep their Norwegian name as `vis`, so a duel sees "Spain" and "Spania" as the same answer.
  const sted = (id: string, hovedstad: boolean, nivaa: Alternativ["nivaa"], ekstra: string[] = []): Alternativ => {
    const navn = engelskeStedsnavn(id, hovedstad)
    const n = hovedstad ? hovedstadNavn(id) : landNavn(id)
    ;(hovedstad ? brukteHovedsteder : brukteLand).add(id)
    norske.push(...n.navn)
    return { vis: n.vis, nokler: [...navn, ...ekstra.filter((x) => !erNorskStedsnavn(x))], nivaa, geo: true, sted: { id, hovedstad, ekstra }, en: navn[0], kunEn: true }
  }
  grupper.forEach((gruppe, g) => {
    const nivaa = (g + 1) as Alternativ["nivaa"]
    for (const token of gruppe.split(",").map((t) => t.trim()).filter(Boolean)) {
      if (token.startsWith("@")) {
        utfyll.push([token, nivaa])
        if (token.startsWith("@start:")) forbokstav = normaliser(token.slice(7))
        continue
      }
      const [forste, ...ekstra] = token.split("/").map((t) => t.trim())
      if (/^#[A-Z]{2}$/.test(forste)) alternativer.push(sted(forste.slice(1), false, nivaa, ekstra))
      else if (/^\$[A-Z]{2}$/.test(forste)) alternativer.push(sted(forste.slice(1), true, nivaa, ekstra))
      else alternativer.push({ vis: forste, nokler: [forste, ...ekstra], nivaa, geo: false, en: forste, kunEn: true })
    }
  })
  for (const [token, nivaa] of utfyll) {
    const [type, verdi] = token.slice(1).split(":")
    if (type === "start") {
      const b = normaliser(verdi)
      for (const l of land) if (!brukteLand.has(l.id) && normaliser(l.en).startsWith(b)) alternativer.push(sted(l.id, false, nivaa))
    } else if (type === "naboer") {
      const o = landEtterId.get(verdi)
      if (!o) throw new Error(`Ukjent land: ${verdi}`)
      for (const id of o.naboer) if (!brukteLand.has(id) && landEtterId.get(id)?.suveren) alternativer.push(sted(id, false, nivaa))
    } else if (type === "kontinent" || type === "hovedstad") {
      if (!kontinenter.has(verdi)) throw new Error(`Ukjent kontinent: ${verdi}`)
      for (const l of land) {
        if (l.kontinent !== (verdi as Kontinent)) continue
        if (type === "kontinent" && !brukteLand.has(l.id)) alternativer.push(sted(l.id, false, nivaa))
        else if (type === "hovedstad" && !brukteHovedsteder.has(l.id)) alternativer.push(sted(l.id, true, nivaa))
      }
    } else throw new Error(`Ukjent utfylling (engelsk): ${token}`)
  }
  return { alternativer, forbokstav: forbokstav as string | null, norske }
}

// The category words a player may add in English ("bearnaise sauce", "Mount Fuji"); the Norwegian ones are left out.
// Club abbreviations ("FC", "IL") are the same in every language.
const ENGELSKE_KATORD = new Set([
  ...["sauce", "dressing", "cheese", "pizza", "sorbet", "soup", "salad", "cake", "cookies", "cookie", "biscuit", "tea", "beer", "brewery", "brewing"],
  ...["disease", "wine", "noodles", "soda", "coffee", "dance", "music", "falls", "bridge", "island", "mount", "mt", "river", "lake", "pasta"],
  ...["afc", "fc", "fk", "bk", "sk", "if", "il", "ik", "ac", "sc", "cf"],
])

/** The prompt's hand-written category rule with only its English words (no Norwegian compounds or linking letters). */
function engelskKatRegel(tekst: string): KatRegel | null {
  const r = KATEGORI_REGLER.find((x) => x.re.test(tekst))
  if (!r) return null
  const suff = r.suff.filter((w) => ENGELSKE_KATORD.has(w))
  const pref = r.pref?.filter((w) => ENGELSKE_KATORD.has(w))
  return suff.length || pref?.length ? { re: r.re, suff, pref, kort: r.kort } : null
}

// Keys of the bank's own names, remembered: the same country and capital names come back in hundreds of prompts.
// Only names from the bank go in, never players' texts, so they stay the size of the bank.
const bankNokler = new Map<string, string>()
const bankRaaNokler = new Map<string, string>()
function bankNokkel(n: string) {
  let k = bankNokler.get(n)
  if (k === undefined) bankNokler.set(n, (k = normaliser(n)))
  return k
}
function bankRaaNokkel(n: string) {
  let k = bankRaaNokler.get(n)
  if (k === undefined) bankRaaNokler.set(n, (k = raaNokkel(n)))
  return k
}

/**
 * The keys of one language's answers (see `Grunn`): each answer's names normalised, without repeats or names off the
 * starting letter. The first answer to claim a text keeps it ("Kongo" stays with whichever Congo came first).
 */
function grunnNokler(alternativer: Alternativ[], forbokstav: string | null, nei: Set<string>, sprak: Sprak, egenListe: boolean): Grunn {
  const indeks = new Map<string, number>()
  const boyelige = new Map<string, number>()
  const boyeligeStammer = new Map<string, number>()
  const raaNokler = new Set<string>()
  const raaEgennavn = new Set<string>()
  const navn: string[][] = []
  alternativer.forEach((a, i) => {
    // On a starting-letter list, an answer is shown by a name with that letter.
    if (forbokstav && sprak === "no" && !normaliser(a.vis).startsWith(forbokstav)) a.vis = a.nokler.find((n) => normaliser(n).startsWith(forbokstav)) ?? a.vis
    if (forbokstav && sprak === "en" && a.en && !normaliser(a.en).startsWith(forbokstav)) a.en = a.nokler.find((n) => normaliser(n).startsWith(forbokstav)) ?? a.en
    const nokler: string[] = []
    const egne: string[] = []
    for (const n of a.nokler) {
      const k = bankNokkel(n)
      if (!k || (forbokstav && !k.startsWith(forbokstav)) || nokler.includes(k)) continue
      nokler.push(k)
      egne.push(n)
      const raa = bankRaaNokkel(n)
      raaNokler.add(raa)
      if (a.geo || !/^[a-zæøå]/.test(n)) raaEgennavn.add(raa)
      if (indeks.has(k)) continue
      indeks.set(k, i)
      // Norwegian inflection only: English answers are matched with English plurals instead (finnEngelskForm).
      if (sprak === "no" && !a.geo && /^[a-zæøå]/.test(n)) {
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
    a.nokler = nokler
    navn.push(egne)
  })
  return { alternativer, navn, forbokstav, nei, sprak, egenListe, indeks, boyelige, boyeligeStammer, raaNokler, raaEgennavn }
}

/**
 * A prompt whose looser lookups (`byggIndekser`, most of the work) are built the first time one is read. An answer
 * that is on the list word for word, the usual one, needs none of them, in neither language.
 */
class SenOppgave implements Oppgave {
  readonly tekst: string
  readonly alternativer: Alternativ[]
  readonly indeks: Map<string, number>
  readonly raaNokler: Set<string>
  readonly raaEgennavn: Set<string>
  readonly boyelige: Map<string, number>
  readonly boyeligeStammer: Map<string, number>
  readonly forbokstav: boolean
  readonly streng: boolean
  readonly nei: Set<string>
  readonly sprak: Sprak
  readonly egenListe: boolean
  private readonly bygg: () => Oppgave
  private bygd: Oppgave | null = null

  constructor(s: StegernSporsmal, g: Grunn) {
    this.tekst = s.tekst
    this.alternativer = g.alternativer
    this.indeks = g.indeks
    this.raaNokler = g.raaNokler
    this.raaEgennavn = g.raaEgennavn
    this.boyelige = g.boyelige
    this.boyeligeStammer = g.boyeligeStammer
    this.forbokstav = Boolean(g.forbokstav)
    this.streng = s.streng ?? false
    this.nei = g.nei
    this.sprak = g.sprak
    this.egenListe = g.egenListe
    this.bygg = () => byggIndekser(s, g)
  }

  private get alt(): Oppgave {
    return (this.bygd ??= this.bygg())
  }
  get kanonIndeks() {
    return this.alt.kanonIndeks
  }
  get tittelIndeks() {
    return this.alt.tittelIndeks
  }
  get loyseIndeks() {
    return this.alt.loyseIndeks
  }
  get etternavnIndeks() {
    return this.alt.etternavnIndeks
  }
  get fornavnIndeks() {
    return this.alt.fornavnIndeks
  }
  get navnFonetisk() {
    return this.alt.navnFonetisk
  }
  get ettordsNokler() {
    return this.alt.ettordsNokler
  }
  get delOrd() {
    return this.alt.delOrd
  }
  get navnOrd() {
    return this.alt.navnOrd
  }
  get personNavn() {
    return this.alt.personNavn
  }
  get sisteOrd() {
    return this.alt.sisteOrd
  }
  get fonetiskIndeks() {
    return this.alt.fonetiskIndeks
  }
  get katRegel() {
    return this.alt.katRegel
  }
  get katStammer() {
    return this.alt.katStammer
  }
  get tall() {
    return this.alt.tall
  }
  get tallUtenOrd() {
    return this.alt.tallUtenOrd
  }
  get kanonTall() {
    return this.alt.kanonTall
  }
  get harTittel() {
    return this.alt.harTittel
  }
}

/** A name as `byggIndekser` reads it: its canonical words, their numbers (also without number words), and them as one text. */
type LestNavn = { w: string[]; tall: string; tallUtenOrd: string; kk: string; /** `fonetisk(kk)`, once asked for. */ lyd?: string }
function lesNavn(n: string): LestNavn {
  const w = ordKanon(n)
  const tall = tallAv(w)
  // Without any number there is none without number words either.
  return { w, tall, tallUtenOrd: tall && tallIOrd(n, "ingen"), kk: w.join("").replace(/aa/g, "a") }
}
/** The names read for a prompt in one language, kept until the other is built: most are the same in both. */
const lesteNavn = new WeakMap<StegernSporsmal, Map<string, LestNavn>>()

/** The lookups for one language's answers (see Oppgave). Norwegian builds exactly as before English came. */
function byggIndekser(s: StegernSporsmal, g: Grunn): Oppgave {
  const { alternativer, forbokstav, nei, sprak, indeks } = g
  const kanonIndeks = new Map<string, number>()
  const tittelIndeks = new Map<string, number>()
  const loyseIndeks = new Map<string, number>()
  const etternavnTreff = new Map<string, Set<number>>()
  const fornavnTreff = new Map<string, Set<number>>()
  const personNavn = new Map<string, { i: number; f: string }[]>()
  const sisteOrd: { ord: string; i: number }[] = []
  const settSiste = new Set<string>()
  const fonetiskIndeks = new Map<string, number>()
  const katStammer = new Map<string, number>()
  const tall = new Map<string, string>()
  const tallUtenOrd = new Map<string, string>()
  const kanonTall = new Map<string, string>()
  const ettordsNokler = new Map<string, number>()
  const delTreff = new Map<string, Set<number>>()
  const navnOrd: { i: number; ord: string[] }[] = []
  const streng = s.streng ?? false
  const leste = lesteNavn.get(s) ?? new Map<string, LestNavn>()
  if (!lesteNavn.delete(s)) lesteNavn.set(s, leste)
  const les = (n: string) => {
    let x = leste.get(n)
    if (!x) leste.set(n, (x = lesNavn(n)))
    return x
  }
  // The answers that have a first or last name: a name only counts when one hand-written answer has it, or else
  // when only one answer has it at all (an open-data extra such as "Johann Ambrosius Bach" never steals "Bach").
  const merk = (kart: Map<string, Set<number>>, k: string, i: number) => {
    const sett = kart.get(k)
    if (sett) sett.add(i)
    else kart.set(k, new Set([i]))
  }
  const vanligste = (sett: Set<number>) => {
    let best: number | undefined
    for (const i of sett) {
      const a = alternativer[i]
      const b = best === undefined ? undefined : alternativer[best]
      if (!b || a.nivaa < b.nivaa || (a.nivaa === b.nivaa && b.ekstra && !a.ekstra)) best = i
    }
    return best
  }
  const eneste = (sett: Set<number>) => {
    const kuraterte = [...sett].filter((i) => !alternativer[i].ekstra)
    return kuraterte.length === 1 ? kuraterte[0] : kuraterte.length === 0 && sett.size === 1 ? [...sett][0] : undefined
  }
  const harTittel =
    /\b(konge|dronning|kongefamilien|keiser|farao|person|figur|nordmann|skurk|helt|pirat|president|statsminister|vitenskapsperson|forfatter|komponist|skuespiller|artist|utøver|spiller|oppdagelsesreisende|nobelprisvinner|viking|bibelen|apostel|gud|gudinne|heks|trollmann|robot|bjørn|hund|katt|filosof|maler|kunstner|bokser|astronaut|musiker|medlem|verdensmester|detektiv|profet|helgen|fysiker|kjemiker|matematiker|syklist|svømmer|tsar|kongehuset|monster|vesen|skikkelse|sanger|rapper|komiker|oppfinner|dirigent)\b/i.test(
      s.tekst,
    ) ||
    // Compounds such as "fotballspiller", "idrettsutøver", "filmregissør" and "popartist" are about people too.
    /[\p{L}-](?:spiller|utøver|regissør|forfatter|sanger|rapper|artist|komiker|minister|prinsesse|helt|skurk|figur)\b/iu.test(s.tekst)
  const katRegel = streng ? null : sprak === "en" ? engelskKatRegel(s.tekst) : (KATEGORI_REGLER.find((r) => r.re.test(s.tekst)) ?? generiskKatRegel(s.tekst))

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

  const leggTilFonetisk = (lest: LestNavn, i: number) => {
    if (lest.kk.length < 4 || forbokstav) return
    const fk = `${(lest.lyd ??= fonetisk(lest.kk))}|${lest.tall}`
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
    for (let j = 0; j < a.nokler.length; j++) {
      const n = g.navn[i][j]
      const k = a.nokler[j]
      const nokkelNr = j + 1
      // The answer that claimed the key (see `grunnNokler`) also gets its numbers and category stem.
      const eier = indeks.get(k) === i
      if (eier) {
        const lest = les(n)
        tall.set(k, lest.tall)
        tallUtenOrd.set(k, lest.tallUtenOrd)
        leggTilKatStamme(k, i)
      }
      if (!streng) {
        const lest = les(n)
        const { w, tall: tVal, kk } = lest
        leggTilKanon(kk, tVal, i)
        leggTilFonetisk(lest, i)
        // A hand-written one-word name ("Bach", "Stannis"), which a full name typed by a player may end or start with.
        if (w.length === 1 && !a.ekstra && kk.length >= 3 && !/^\d+$/.test(kk) && !nei.has(kk) && !ettordsNokler.has(kk)) ettordsNokler.set(kk, i)
        if (!forbokstav && w.length > 1) {
          const ordene = w.map((x) => x.replace(/aa/g, "a"))
          navnOrd.push({ i, ord: ordene })
          for (const x of ordene) {
            if (x.length >= 4 && !/^\d+$/.test(x) && !FYLLORD.has(x) && !TITLER.has(x) && !ARTIKLER.has(x) && !nei.has(x)) merk(delTreff, x, i)
          }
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
            if (sist.length >= 4 && !/^\d+$/.test(sist) && !ARTIKLER.has(sist) && !TITLER.has(sist) && !nei.has(sist)) {
              const par = `${sist}|${i}`
              if (sist.length >= 5 && !settSiste.has(par)) {
                settSiste.add(par)
                sisteOrd.push({ ord: sist, i })
              }
              if (harTittel) merk(etternavnTreff, sist, i)
            }
          }
          // A first name only one answer has: players often name a character by it alone ("Samwell", "Sandor").
          if (harTittel && nokkelNr <= 4) {
            const navn = w.filter((x) => !TITLER.has(x) && !ARTIKLER.has(x))
            const forst = navn.length >= 2 ? navn[0].replace(/aa/g, "a") : ""
            if (forst.length >= 3 && !/^\d+$/.test(forst) && !nei.has(forst)) merk(fornavnTreff, forst, i)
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
  })
  const etternavnIndeks = new Map<string, number>()
  for (const [k, i] of etternavnTreff) {
    const e = eneste(i)
    if (e !== undefined && !indeks.has(k) && !kanonIndeks.has(k)) etternavnIndeks.set(k, e)
  }
  const fornavnIndeks = new Map<string, number>()
  for (const [k, i] of fornavnTreff) {
    const e = eneste(i)
    if (e !== undefined && !indeks.has(k) && !kanonIndeks.has(k) && !etternavnTreff.has(k)) fornavnIndeks.set(k, e)
  }
  // A word of a multi-word name that only one answer has; on prompts about people a shared one (a family name such as
  // "Lannister") goes to the commonest answer.
  const delOrd = new Map<string, number>()
  for (const [x, sett] of delTreff) {
    if (indeks.has(x) || kanonIndeks.has(x)) continue
    const i = eneste(sett) ?? (harTittel ? vanligste(sett) : undefined)
    if (i !== undefined) delOrd.set(x, i)
  }
  // The same names by their sound ("Tirion" is Tyrion), when only one answer has that sound.
  const navnFonetisk = new Map<string, number>()
  for (const kart of [etternavnIndeks, fornavnIndeks]) {
    for (const [k, i] of kart) {
      if (k.length < 4) continue
      const f = fonetisk(k)
      const forrige = navnFonetisk.get(f)
      navnFonetisk.set(f, forrige === undefined || forrige === i ? i : -1)
    }
  }
  for (const [f, i] of navnFonetisk) if (i < 0) navnFonetisk.delete(f)
  return {
    tekst: s.tekst,
    alternativer,
    indeks,
    kanonIndeks,
    tittelIndeks,
    loyseIndeks,
    etternavnIndeks,
    fornavnIndeks,
    navnFonetisk,
    ettordsNokler,
    delOrd,
    navnOrd,
    personNavn,
    raaNokler: g.raaNokler,
    raaEgennavn: g.raaEgennavn,
    sisteOrd,
    fonetiskIndeks,
    katRegel,
    katStammer,
    boyelige: g.boyelige,
    boyeligeStammer: g.boyeligeStammer,
    tall,
    tallUtenOrd,
    kanonTall,
    harTittel,
    forbokstav: Boolean(forbokstav),
    streng,
    nei,
    sprak,
    egenListe: g.egenListe,
  }
}

let medTvillinger = true

/** The English twin of a prompt in the bank, lined up file by file and by position (en/index.ts). */
export function engelskFor(s: StegernSporsmal): EnSp | undefined {
  return medTvillinger ? hentBank().engelsk(s) : undefined
}

/** Forgets everything built from the bank, for a new bank or for `brukTvillinger`. */
function glem() {
  nektetCache = new WeakMap()
  kortCache = new WeakMap()
  bankOrd = null
  for (const sprak of ["no", "en"] as const) {
    oppgaveCache[sprak] = new WeakMap()
    grunnCache[sprak] = new WeakMap()
    kuratertCache[sprak] = new WeakMap()
    bygde[sprak].clear()
    kjenteSett[sprak] = null
    aliasOrd[sprak] = null
    vanligeNavneord[sprak] = null
  }
}

/** The bank the engine reads from now on. */
export function brukBank(b: Bank) {
  bank = b
  glem()
}

/**
 * For tests: builds everything again as if the bank had no English twins (or with them again), so a test can show
 * that Norwegian matching gives the same results either way.
 */
export function brukTvillinger(med: boolean) {
  medTvillinger = med
  glem()
}

/** The key an English name is also found by: numbers unified and a leading "the", "a" or "an" dropped. */
function engelskKanon(n: string, tallord: Tallord = "alle") {
  const w = ordKanon(n, tallord)
  return (w.length > 1 && ARTIKLER.has(w[0]) ? w.slice(1) : w).join("").replace(/aa/g, "a")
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

/**
 * For tests: what reading number words as numbers breaks in one prompt for players of `sprak`. Two different answers
 * whose names become one text ("Seven" and "7" as two answers), unless they already were one before number words
 * counted, and names that no longer find their own answer.
 */
export function tallordKonflikter(s: StegernSporsmal, sprak: Sprak): string[] {
  const norske = norskeAlternativer(s, false).alternativer
  const liste = sprak === "en" ? engelskeAlternativer(s, norske, engelskFor(s)).alternativer : norske
  // The open-data extras (tier 5) may repeat a curated answer by another name, which then wins, as it should.
  const kuratert = (i: number) => !liste[i].ekstra
  const nokkel = (n: string, tallord: Tallord) => ordKanon(n, tallord).join("").replace(/aa/g, "a")
  const par = (tallord: Tallord) => {
    const eier = new Map<string, number>()
    const ut = new Map<string, string>()
    liste.forEach((a, i) => {
      for (const n of a.nokler) {
        const k = nokkel(n, tallord)
        const j = eier.get(k)
        if (j === undefined) eier.set(k, i)
        else if (j !== i && !(a.geo && liste[j].geo) && kuratert(i) && kuratert(j)) ut.set(`${j}|${i}`, n)
      }
    })
    return ut
  }
  const for_ = par("ingen")
  const ut = [...par("alle")].filter(([p]) => !for_.has(p)).map(([p, n]) => `${sprak}: «${n}» er også ${liste[Number(p.split("|")[0])].vis}`)
  const o = oppgave(s, sprak)
  o.alternativer.forEach((a, i) => {
    if (!kuratert(i)) return
    for (const n of liste[i]?.nokler ?? []) {
      if (!/\d/.test(n) && ordKanon(n).every((w) => !/^\d+$/.test(w))) continue
      const j = finnAlternativ(o, n)
      if (j !== i && (j === null || normaliser(o.alternativer[j].vis) !== normaliser(a.vis))) ut.push(`${sprak}: «${n}» gir ${j === null ? "ingenting" : o.alternativer[j].vis}`)
    }
  })
  return ut
}

const bygde: Record<Sprak, Map<StegernSporsmal, Oppgave>> = { no: new Map(), en: new Map() }
/** A prompt's answers for players of `sprak`, built once. */
export function oppgave(s: StegernSporsmal, sprak: Sprak = "no") {
  let o = bygde[sprak].get(s)
  if (!o) bygde[sprak].set(s, (o = byggOppgave(s, { sprak })))
  return o
}

/**
 * The bank's real words (see `hentKjente`): `ord` every key, `egen` the names (keys that are not common nouns),
 * `vanlige` the common nouns, and the same with æ, ø and å kept (`raa`, `raaEgen`).
 */
export type Kjente = {
  ord: Har
  egen: Har
  vanlige: Har
  raa: Har
  raaEgen: Har
  /** The bank prompts (by number in `allePrompter`) that have each key as a hand-written answer or wrong answer. */
  hvor: { get(k: string): readonly number[] | undefined }
  /** A bank prompt's hand-written keys and wrong answers (see `erBeslektet`). */
  prompt(nr: number): KjentPrompt
  /** The bank prompts related to a bank prompt's answers (`beslektede`), when known ahead of time. */
  beslektede?(o: Oppgave): ReadonlySet<number> | undefined
  /** The same for the close ones (`naere`). */
  naere?(o: Oppgave): ReadonlySet<number> | undefined
  /** Countries and capitals. */
  geo: Har
}
export type KjentPrompt = { indeks: ReadonlySet<string> | ReadonlyMap<string, number>; nei: ReadonlySet<string> }
type ByggetKjente = Kjente & { ord: Set<string>; egen: Set<string>; vanlige: Set<string>; raa: Set<string>; raaEgen: Set<string>; geo: Set<string>; hvor: Map<string, number[]>; prompter: KjentPrompt[] }
const kjenteSett: Record<Sprak, Kjente | null> = { no: null, en: null }
export type AliasNavn = { alias: { nokler: string[]; vanlig: boolean }[]; egen: string[][] }
const aliasOrd: Record<Sprak, { get(k: string): AliasNavn | undefined } | null> = { no: null, en: null }
/** Lists the bank has ready, unless a test has the twins left out (then everything is built here). */
const ferdige = () => (medTvillinger ? hentBank().ferdige : undefined)
const allePrompter = () => {
  const b = hentBank()
  if (!b.allePrompter) throw new Error("6/7-Stegern: banken har ikke alle spørsmålene")
  return b.allePrompter()
}

/**
 * Every hand-written answer in the bank (daily days and duels; not the open-data extras, see `kuratertGrunn`), every
 * hand-written wrong answer and every country and capital, in one language: a real word is never read as a typo of
 * another.
 */
function hentKjente(sprak: Sprak): Kjente {
  return (kjenteSett[sprak] ??= ferdige()?.kjente(sprak) ?? byggKjente(sprak))
}

export function byggKjente(sprak: Sprak): ByggetKjente {
  const ord = new Set<string>()
  const egen = new Set<string>()
  const vanlige = new Set<string>()
  const raa = new Set<string>()
  const raaEgen = new Set<string>()
  const hvor = new Map<string, number[]>()
  const prompter: KjentPrompt[] = []
  const geo = new Set<string>()
  const merk = (k: string, nr: number) => {
    const l = hvor.get(k)
    if (!l) hvor.set(k, [nr])
    else if (l[l.length - 1] !== nr) l.push(nr)
  }
  allePrompter().forEach((s, nr) => {
    const o = kuratertGrunn(s, sprak)
    prompter.push(o)
    o.raaNokler.forEach((k) => raa.add(k))
    o.raaEgennavn.forEach((k) => raaEgen.add(k))
    o.indeks.forEach((_, k) => {
      ord.add(k)
      merk(k, nr)
      if (o.boyelige.has(k)) vanlige.add(k)
      else egen.add(k)
    })
    o.nei.forEach((k) => {
      ord.add(k)
      merk(k, nr)
    })
  })
  for (const o of omrader) {
    const navn =
      sprak === "no"
        ? [o.navn, o.en, ...o.svar, o.hovedstad, o.hovedstadEn, ...o.hovedstadSvar]
        : [...engelskeStedsnavn(o.id, false), ...(o.hovedstad ? engelskeStedsnavn(o.id, true) : [])]
    for (const n of navn) {
      if (!n) continue
      ord.add(normaliser(n))
      egen.add(normaliser(n))
      geo.add(normaliser(n))
      raa.add(raaNokkel(n))
      raaEgen.add(raaNokkel(n))
    }
  }
  return { ord, egen, vanlige, raa, raaEgen, hvor, prompter, prompt: (nr) => prompter[nr], geo }
}

const kuraterteNokler = new WeakMap<object, Set<string>>()
/** A prompt's hand-written keys (no open-data extras). */
function kuratert(o: Pick<Oppgave, "indeks" | "alternativer">) {
  let k = kuraterteNokler.get(o)
  if (!k) {
    k = new Set<string>()
    for (const [n, i] of o.indeks) if (!o.alternativer[i].ekstra) k.add(n)
    kuraterteNokler.set(o, k)
  }
  return k
}

type Slekt = typeof BESLEKTET
const delteCache = new Map<Slekt, WeakMap<Oppgave, Map<number, boolean>>>([
  [BESLEKTET, new WeakMap()],
  [NAER_SLEKT, new WeakMap()],
])
/** Whether bank prompt `nr` is related to this one (see `BESLEKTET`): it shares enough answers and wrong answers. */
function beslektetMed(o: Oppgave, k: Kjente, nr: number, slekt: Slekt = BESLEKTET) {
  const alle = delteCache.get(slekt)!
  let cache = alle.get(o)
  if (!cache) alle.set(o, (cache = new Map()))
  let svar = cache.get(nr)
  if (svar === undefined) {
    const egne = kuratert(o)
    const andre = k.prompt(nr)
    const krav = Math.max(slekt.minDelte, slekt.minAndel * Math.min(egne.size, andre.indeks.size))
    let n = 0
    for (const x of o.nei) if (andre.indeks.has(x)) n++
    for (const x of andre.nei) if (egne.has(x)) n++
    const [liten, stor] = egne.size < andre.indeks.size ? [egne, andre.indeks] : [andre.indeks, egne]
    for (const x of liten.keys()) if (n >= krav || (stor.has(x as never) && ++n >= krav)) break
    cache.set(nr, (svar = n >= krav))
  }
  return svar
}

/**
 * Every bank prompt related to this one. Only one that shares an answer or wrong answer can be, so only those are
 * tried. Built ahead of time for the server (stegern-skar-bygg.ts), which then needs no other prompt's lists.
 */
export function beslektede(o: Oppgave): number[] {
  const k = hentKjente(o.sprak)
  const kandidater = new Set<number>()
  for (const x of [...kuratert(o), ...o.nei]) for (const nr of k.hvor.get(x) ?? []) kandidater.add(nr)
  return [...kandidater].filter((nr) => beslektetMed(o, k, nr)).sort((a, b) => a - b)
}

/** The close ones among them (`NAER_SLEKT`). */
export function naere(o: Oppgave, blant = beslektede(o)): number[] {
  const k = hentKjente(o.sprak)
  return blant.filter((nr) => beslektetMed(o, k, nr, NAER_SLEKT))
}

/**
 * `beslektede` and `naere` of every bank prompt, in bank order. It counts what each prompt shares with the others word by word, not
 * pair by pair (`beslektetMed`), and needs none of the looser lookups: seconds instead of half a minute.
 */
export function beslektedeAlle(sprak: Sprak): { beslektede: number[]; naere: number[] }[] {
  const { prompter } = byggKjente(sprak)
  const svar = new Map<string, number[]>()
  const nei = new Map<string, number[]>()
  const merk = (kart: Map<string, number[]>, k: string, nr: number) => {
    const l = kart.get(k)
    if (l) l.push(nr)
    else kart.set(k, [nr])
  }
  prompter.forEach((p, nr) => {
    for (const k of p.indeks.keys()) merk(svar, k, nr)
    for (const k of p.nei) merk(nei, k, nr)
  })
  return allePrompter().map((s) => {
    const o = grunnFor(s, sprak)
    const egne = kuratert(o)
    const delte = new Map<number, number>()
    const tell = (l: number[] | undefined) => {
      for (const nr of l ?? []) delte.set(nr, (delte.get(nr) ?? 0) + 1)
    }
    for (const x of o.nei) tell(svar.get(x))
    for (const x of egne) {
      tell(nei.get(x))
      tell(svar.get(x))
    }
    const nok = (slekt: Slekt) =>
      [...delte]
        .filter(([nr, n]) => n >= Math.max(slekt.minDelte, slekt.minAndel * Math.min(egne.size, prompter[nr].indeks.size)))
        .map(([nr]) => nr)
        .sort((a, b) => a - b)
    return { beslektede: nok(BESLEKTET), naere: nok(NAER_SLEKT) }
  })
}

/**
 * Whether a real word from the bank (`t`) belongs to a prompt related to this one (see `BESLEKTET`): a related prompt
 * has it as an answer or wrong answer, or it is a country or capital and this prompt has countries or capitals. Then
 * it means something else here ("Irak" on Iran's neighbours, "munk" where only mink fits) and is never a typo.
 */
function erBeslektet(o: Oppgave, t: string) {
  const k = hentKjente(o.sprak)
  if (k.geo.has(t) && o.alternativer.some((a) => a.geo)) return true
  const hvor = k.hvor.get(t)
  if (!hvor) return false
  const ferdig = k.beslektede?.(o)
  return ferdig ? hvor.some((nr) => ferdig.has(nr)) : hvor.some((nr) => beslektetMed(o, k, nr))
}

const kjente = (sprak: Sprak) => hentKjente(sprak).ord

const vanligeNavneord: Record<Sprak, Har | null> = { no: null, en: null }
/**
 * Words of multi-word names that hand-written answers in many prompts of the bank have ("John", "James", "Little",
 * "Park"; see `VANLIG_NAVNEORD`): alone they say nothing about which answer is meant, so `finnDelnavn` never reads
 * one alone as a part of a name. Built the first time a single word could be one.
 */
function hentVanligeNavneord(sprak: Sprak) {
  return (vanligeNavneord[sprak] ??= ferdige()?.navneord(sprak) ?? byggVanligeNavneord(sprak))
}

export function byggVanligeNavneord(sprak: Sprak) {
  const antall = new Map<string, number>()
  for (const s of allePrompter()) {
    const g = kuratertGrunn(s, sprak)
    const her = new Set<string>()
    for (const navn of g.navn) {
      for (const n of navn) {
        if (!/[\s-]/.test(n.trim())) continue
        const w = ordKanon(n)
        if (w.length > 1) for (const x of w) her.add(x.replace(/aa/g, "a"))
      }
    }
    for (const x of her) antall.set(x, (antall.get(x) ?? 0) + 1)
  }
  const vanlige = new Set<string>()
  for (const [x, n] of antall) if (n >= VANLIG_NAVNEORD) vanlige.add(x)
  return vanlige
}

/**
 * Whether a text is a real word from the bank. A text with æ, ø or å only counts when the bank has it with the
 * same letters: "løver" is not the song "Lover", though both are "lover" once normalised.
 */
function erKjent(sprak: Sprak, tekst: string, t: string) {
  const k = hentKjente(sprak)
  if (!k.ord.has(t)) return false
  return !/[æøå]/i.test(tekst) || k.raa.has(raaNokkel(tekst))
}

/**
 * Every curated answer in the bank by each of its names: `alias` holds answers the name is another name of,
 * `egen` answers that show the name as their own.
 */
function aliaser(sprak: Sprak) {
  return (aliasOrd[sprak] ??= ferdige()?.aliaser(sprak) ?? byggAliaser(sprak))
}

export function byggAliaser(sprak: Sprak) {
  const kart = new Map<string, AliasNavn>()
  const hent = (k: string) => {
    let x = kart.get(k)
    if (!x) kart.set(k, (x = { alias: [], egen: [] }))
    return x
  }
  for (const s of allePrompter()) {
    const o = kuratertGrunn(s, sprak)
    for (const a of o.alternativer) {
      if (a.ekstra) continue
      const vanlig = o.boyelige.has(a.nokler[0])
      a.nokler.forEach((k, j) => (j === 0 ? hent(k).egen.push(a.nokler) : hent(k).alias.push({ nokler: a.nokler, vanlig })))
    }
  }
  return kart
}

/**
 * This prompt's answer for a name the bank knows as another name of the same thing: "mayo" (majones on the
 * burger prompt) counts for the sauce majones, "Cyprus" for the island Kypros. Both answers must name each
 * other ("Washington D.C." is not George Washington), a name some answer shows as its own must mean the same
 * there ("tomat" is a vegetable, not tomatsaus), and the numbers must agree ("Haakon VII" is not the chocolate).
 */
export function finnViaAlias(o: Oppgave, t: string, tVal = ""): number | undefined {
  if (o.streng || t.length < 3) return undefined
  const navn = aliaser(o.sprak).get(t)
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

/** Headwords in the Ordbøkene inflection table: "morter" and "fisker" are words of their own, not plurals of mort and fisk. */
const erLemma = (t: string) => hentBank().erLemma(t)

/** The headwords Ordbøkene lists `t` as a form of. */
function boying(t: string): readonly string[] {
  const fra = hentBank().boying(t)
  return fra === undefined ? [] : typeof fra === "string" ? [fra] : fra
}

/**
 * A word the bank already knows only counts as an inflected common noun when Ordbøkene lists it as a form of
 * that noun and it is no headword of its own: "mandariner" is mandarin, but "Sveits" is no sveit, "morter" no mort.
 * Then the listed word itself in another form (`finnSammeOrd`). Norwegian only.
 */
export function finnBoydKjent(o: Oppgave, tekst: string, t: string): number | undefined {
  if (o.sprak !== "no") return undefined
  const k = hentKjente("no")
  const navn = /[æøå]/i.test(tekst) ? k.raaEgen.has(raaNokkel(tekst)) : k.egen.has(t)
  if (!navn && !erLemma(t)) {
    for (const g of boying(t)) {
      const i = o.boyelige.get(g)
      if (i !== undefined) return i
    }
  }
  return finnSammeOrd(o, tekst, t)
}

/**
 * A listed common noun with an ending on or off, letter for letter also in æ, ø and å, when Ordbøkene lists the
 * longer one as a form of the shorter: "nektarin" where the list has "nektariner", "kaniner" where it has "kanin".
 * Other prompts may have the text as an answer of their own; it is the same word all the same. A longer one that is
 * a headword is another word ("fisker" is no fisk), and "rotte" is no "røtter".
 */
function finnSammeOrd(o: Oppgave, tekst: string, t: string): number | undefined {
  if (t.length < 4) return undefined
  const raa = raaNokkel(tekst)
  for (const e of FORM_ENDELSER) {
    const i = o.raaNokler.has(raa + e) ? o.boyelige.get(t + e) : undefined
    if (i !== undefined && !erLemma(t + e) && boying(t + e).includes(t)) return i
  }
  for (const e of FORM_ENDELSER) {
    if (!t.endsWith(e) || !o.raaNokler.has(raa.slice(0, -e.length))) continue
    const st = t.slice(0, -e.length)
    // Three letters are enough before "-en", "-et" and "-ene" only ("båten"; "alene", "bare" and "damer" are no ale, bar and dam).
    const i = st.length >= (/^(?:en|et|ene)$/.test(e) ? 3 : 4) ? o.boyelige.get(st) : undefined
    if (i !== undefined && !erLemma(t) && boying(t).includes(st)) return i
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
  for (const g of boying(t)) {
    const i = o.boyelige.get(g)
    if (i !== undefined) return i
  }
  return o.boyeligeStammer.get(t)
}

/**
 * A Norwegian compound ending in a common noun from the list is a kind of it ("brannmaur" is a maur,
 * "dataingeniør" an ingeniør, "akustisk gitar" a gitar). The noun needs four letters or more and the first
 * part three or more; the longest such noun wins, and an inflected one counts too ("brannmaurene").
 */
function finnSammensatt(o: Oppgave, t: string, tallene: TekstTall, godta?: (hode: string, i: number) => boolean): number | undefined {
  for (let j = 3; j <= t.length - 4; j++) {
    const hode = t.slice(j)
    // "banan eple" is a list of two answers, not a kind of eple.
    if (o.nei.has(hode) || o.indeks.has(t.slice(0, j))) continue
    // Two of the prompt's answers typed together ("banan eple") are a list, not a compound.
    const fot = t.slice(0, j)
    if (o.indeks.has(fot) || o.kanonIndeks.has(fot) || ((fot.endsWith("s") || fot.endsWith("e")) && o.indeks.has(fot.slice(0, -1)))) continue
    const i = o.boyelige.get(hode) ?? (hode.length >= 6 ? finnBoyd(o, hode) : undefined)
    if (i !== undefined && tallPasser(o, o.alternativer[i].nokler[0], tallene) && (!godta || godta(hode, i))) return i
  }
  return undefined
}

/**
 * The same for a compound a related prompt has as an answer of its own, which else stops (`erBeslektet`). The bank must
 * show both that it is a kind of its last part, by having the two on the same prompts ("vannsalamander" and "salamander",
 * but not "tannpasta" and "pasta"), and that it belongs here, by one of those prompts being close to this one
 * (`NAER_SLEKT`: "polarterne" is a terne among migrating birds).
 */
function finnKjentSammensatt(o: Oppgave, t: string, tallene: TekstTall): number | undefined {
  if (o.sprak !== "no") return undefined
  const k = hentKjente("no")
  return finnSammensatt(o, t, tallene, (hode, i) => {
    const med = k.hvor.get(t) ?? []
    const hodet = new Set([...(k.hvor.get(hode) ?? []), ...(k.hvor.get(o.alternativer[i].nokler[0]) ?? [])])
    const begge = med.filter((nr) => hodet.has(nr))
    if (!begge.length || begge.length < HODE_ANDEL * med.length) return false
    const ferdig = k.naere?.(o)
    return begge.some((nr) => (ferdig ? ferdig.has(nr) : beslektetMed(o, k, nr, NAER_SLEKT)))
  })
}

/** The answer a compound from a related prompt deliberately is here (`finnKjentSammensatt`). For the tests. */
export const kjentSammensatt = (o: Oppgave, tekst: string) => finnKjentSammensatt(o, normaliser(tekst), tekstTall(tekst))

// Words between a title and its number ("Rocky Part 5", "del 2").
const DEL_ORD = new Set(["part", "del", "chapter", "kapittel"])
const DEL_NUMMER = /^(?:part|del|chapter|kapittel)?\d+$/
/** The highest sequel number: years, "Apollo 11", "Area 51" and "Blink-182" keep their meaning. */
const MAKS_OPPFOLGER = 10
// Prompts about works that have sequels: films, series, video games and books. Elsewhere a number after a name is
// something else ("Spar 5", "NRK1", "omega-3", "Gasherbrum II", "kløver 10"). A character ("videospillfigur") is no work.
const VERK = /(?:film|filmer|serie|serier|videospill|dataspill|tv-spill|bok|bøker|roman|romaner|franchise)(?![\p{L}])/iu

/** For tests: the answer a text names as a sequel (see `finnOppfolger`), if it does. */
export const oppfolgerAv = (o: Oppgave, tekst: string) => finnOppfolger(o, ordKanon(tekst))

/** Whether a prompt may take sequels at all (see `finnOppfolger`). */
export const kanHaOppfolgere = (o: Oppgave) => !o.streng && !o.forbokstav && !o.harTittel && VERK.test(o.tekst)

/**
 * A sequel typed by its number ("Rocky 5", "Rocky V", "Rocky Five", "Rocky Part 5") counts as the answer it
 * continues, so "Rocky" covers the series on a prompt about Stallone films. Only where that is safe:
 * - the prompt is about films, series, video games or books (VERK);
 * - the number is 1–10 (MAKS_OPPFOLGER) without a leading zero ("Sarpsborg 08" is a club);
 * - the rest is exactly one of this prompt's answers by its own shown name, not an alias ("Avatar 2" is not the
 *   series that "Avatar" is short for), and that answer has no number in any of its names (Ocean's Eleven is
 *   numbered itself);
 * - the prompt lists no numbered member of the series ("Rocky II", "Ocean's 12"): then each number is an answer of
 *   its own and must match exactly;
 * - the prompt is not about people, where a number is another person (Olav V is no Olav), nor strict or by letter.
 * A better match, such as a listed "Rocky II" or "Rocky Balboa", is found before this runs.
 */
function finnOppfolger(o: Oppgave, w: string[]): number | undefined {
  if (w.length < 2 || !kanHaOppfolgere(o)) return undefined
  const sist = w[w.length - 1]
  if (!/^[1-9]\d*$/.test(sist) || Number(sist) > MAKS_OPPFOLGER) return undefined
  let rest = w.slice(0, -1)
  if (rest.length > 1 && DEL_ORD.has(rest[rest.length - 1])) rest = rest.slice(0, -1)
  if (rest.some((x) => /^\d+$/.test(x))) return undefined
  for (const r of rest.length > 1 && ARTIKLER.has(rest[0]) ? [rest, rest.slice(1)] : [rest]) {
    const k = r.join("").replace(/aa/g, "a")
    if (k.length < 3 || o.nei.has(k)) continue
    const i = o.kanonIndeks.get(k) ?? o.indeks.get(k) ?? o.loyseIndeks.get(k)
    if (i === undefined) continue
    const a = o.alternativer[i]
    const vist = ordKanon(vistNavn(o, a))
    const egne = [vist, vist.length > 1 && ARTIKLER.has(vist[0]) ? vist.slice(1) : vist].map((x) => x.join("").replace(/aa/g, "a"))
    if (!egne.includes(k)) continue
    if (a.nokler.some((x) => (o.tall.get(x) ?? "") !== "")) return undefined
    for (const nokkel of o.kanonIndeks.keys()) {
      if (egne.some((e) => nokkel.startsWith(e) && DEL_NUMMER.test(nokkel.slice(e.length)))) return undefined
    }
    return i
  }
  return undefined
}

/** Match an input that appends/prepends the prompt's category word ("bearnaisesaus" → "bearnaise", "pizza margherita" → "margherita"). */
function finnKatTreff(o: Oppgave, sok: string, tallene: TekstTall, medFuzzy: boolean): number | undefined {
  const regel = o.katRegel
  if (!regel) return undefined
  const sokStamme = (st: string): number | undefined => {
    if (o.nei.has(st)) return undefined
    const eksakt = o.indeks.get(st) ?? o.kanonIndeks.get(st) ?? o.katStammer.get(st)
    if (eksakt !== undefined) return eksakt
    if (!medFuzzy || st.length < 4) return undefined
    if (st.length >= 5) {
      const fon = o.fonetiskIndeks.get(`${fonetisk(st)}|${tallene.alle}`)
      if (fon !== undefined) return fon
    }
    let best: number | undefined
    let bestD = Infinity
    for (const [k, i] of o.indeks) {
      if (k[0] !== st[0] || !tallPasser(o, k, tallene)) continue
      // One typo in a short stem, the usual allowance from six letters ("besjamelsaus" is bechamel).
      const tol = st.length >= 6 ? toleranse(Math.min(k.length, st.length)) : Math.min(1, toleranse(k.length))
      if (tol === 0 || Math.abs(k.length - st.length) > tol) continue
      const d = avstand(st, k, tol)
      if (d <= tol && d / Math.max(k.length, st.length) <= MAKS_FEILANDEL && (d < bestD || (d === bestD && best !== undefined && o.alternativer[i].nivaa < o.alternativer[best].nivaa))) {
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

/** English plural and singular forms to try: "apples" for apple, "cherry" for cherries, "knives" for knife. */
function engelskeFormer(k: string) {
  if (k.length < 3 || /\d$/.test(k)) return []
  const ut = [k + "s", k + "es"]
  if (k.endsWith("y")) ut.push(k.slice(0, -1) + "ies")
  if (k.endsWith("ies") && k.length > 4) ut.push(k.slice(0, -3) + "y")
  if (k.endsWith("ves") && k.length > 4) ut.push(k.slice(0, -3) + "f", k.slice(0, -3) + "fe")
  // "-es" only after s, x, z, ch, sh and o ("boxes", "tomatoes"): "James" is no plural of jam.
  if (/(?:[sxzo]|ch|sh)es$/.test(k) && k.length > 4) ut.push(k.slice(0, -2))
  if (k.endsWith("s") && !k.endsWith("ss") && k.length > 3) ut.push(k.slice(0, -1))
  return ut
}

/** English only: an answer typed as an English plural or singular, with or without "the" ("apples", "the cherry"). */
function finnEngelskForm(o: Oppgave, tekst: string): number | undefined {
  // Number words are also tried as words, so "four" still finds "fours".
  for (const kk of new Set([engelskKanon(tekst), engelskKanon(tekst, "ingen")])) {
    if (kk.length < 3 || o.nei.has(kk)) continue
    const uten = o.indeks.get(kk) ?? o.kanonIndeks.get(kk)
    if (uten !== undefined) return uten
    for (const v of engelskeFormer(kk)) {
      if (o.nei.has(v)) continue
      const i = o.indeks.get(v) ?? o.kanonIndeks.get(v)
      if (i !== undefined) return i
    }
  }
  return undefined
}

/**
 * Index of the answer a text matches, or null. Exact first, then canonical number/ordinal/conjunction/title/article
 * and category-noun compound forms, then loose article, phonetic spelling, inflected common nouns and small typos.
 * A real word from elsewhere in the bank ("Irak" when only Iran fits) is never loosely matched, inflected or read as a typo.
 * Only the prompt's language counts here (`o.sprak`): English has English plurals in place of Norwegian inflection.
 * `finnSvar` adds the other language's names on top.
 */
export function finnAlternativ(o: Oppgave, tekst: string): number | null {
  const t = normaliser(tekst)
  if (!t) return null
  const direkte = o.indeks.get(t)
  if (direkte !== undefined) return direkte
  if (o.nei.has(t) || o.streng) return null

  const treffKanonDirekte = o.kanonIndeks.get(t) ?? o.tittelIndeks.get(t)
  if (treffKanonDirekte !== undefined) return treffKanonDirekte

  // Canonical exact match: unifies Roman numerals, Arabic digits, Norwegian ordinals, "&"/"og"/"and",
  // "vitamin X"/"X-vitamin", and leading articles/titles typed by the player.
  // Skip multi-word/digit parsing on plain single-word inputs (keeps hot lookup paths O(1)).
  let kt = t
  let tall: string | null = null
  let tallene = ingenTall
  let ordene: string[] | null = null
  if (maaKanoniseres(tekst, t)) {
    const wKanon = ordKanon(tekst)
    ordene = wKanon
    kt = wKanon.join("").replace(/aa/g, "a")
    tall = tallAv(wKanon)
    tallene = tekstTall(tekst)
    if (kt && kt !== t) {
      const treffKanon = o.kanonIndeks.get(kt) ?? o.tittelIndeks.get(kt)
      if (treffKanon !== undefined) return treffKanon
    }
    if (wKanon.length > 1 && ARTIKLER.has(wKanon[0])) {
      const uten = wKanon.slice(1).join("").replace(/aa/g, "a")
      // A bare number is long enough: "the Nine" is "9" once the article is gone.
      if ((uten.length >= 4 || /^\d+$/.test(uten)) && !o.nei.has(uten)) {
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
      // "Johann Sebastian Bach" and "J.S. Bach" are the hand-written answer "Bach", the same as "Bach" alone.
      const helt = o.nei.has(kt) ? undefined : finnFulltNavn(o, uten)
      if (helt !== undefined) return helt
      const person = finnPerson(o, uten)
      if (person !== undefined && !o.nei.has(kt) && !erKjent(o.sprak, tekst, t) && !kjente(o.sprak).has(kt)) return person
    }
  }

  const tVal = tall ?? ""
  // The generic rule (the prompt's own noun) is looser than the hand-written ones, so it waits until the input
  // is known not to be a real word from the bank.
  const katEksakt = o.katRegel?.generisk ? undefined : (finnKatTreff(o, t, tallene, false) ?? (kt !== t ? finnKatTreff(o, kt, tallene, false) : undefined))
  if (katEksakt !== undefined) return katEksakt

  // Another name the bank already knows for one of this prompt's answers ("mayo", "Cyprus", "tsatsiki").
  const viaAlias = finnViaAlias(o, t, tVal) ?? (kt !== t ? finnViaAlias(o, kt, tVal) : undefined)
  if (viaAlias !== undefined) return viaAlias

  const person = sammePerson(o, tekst, t, kt)
  if (person !== undefined) return person

  // English plurals come before the known-word stop: "apples" may be another prompt's answer, but is still apple here.
  if (o.sprak === "en") {
    const form = finnEngelskForm(o, tekst)
    if (form !== undefined) return form
  }

  // A sequel by its number ("Rocky V") is the answer it continues, also when another prompt has it as a real word.
  const oppfolger = ordene ? finnOppfolger(o, ordene) : undefined
  if (oppfolger !== undefined) return oppfolger

  // A real word from elsewhere in the bank: inflected by Ordbøkene, or the same thing by sound or a swapped letter
  // pair (`finnKjentNaer`). Then it stops when a related prompt has it (`erBeslektet`: "Irak" on Iran's neighbours),
  // unless the bank shows it is a kind of an answer here (`finnKjentSammensatt`: "vannsalamander" is a salamander);
  // elsewhere it is "lifted": one typo at most with the same first letter, a part of a name or the start of an
  // answer, but no guessed inflection, compound or sound-alike typo ("Jamie" is Jaime, "Leonardo" Leonardo DiCaprio).
  let loftet = false
  if (erKjent(o.sprak, tekst, t)) {
    const naer = finnBoydKjent(o, tekst, t) ?? finnKjentNaer(o, t, kt, tVal, tallene)
    if (naer !== undefined) return naer
    if (erBeslektet(o, t)) return finnKjentSammensatt(o, t, tallene) ?? null
    loftet = true
  }

  if (o.katRegel?.kort && t.length >= 6) {
    const fraKatStamme = o.katStammer.get(t) ?? (kt !== t ? o.katStammer.get(kt) : undefined)
    if (fraKatStamme !== undefined) return fraKatStamme
  }
  const katFuzzy =
    (o.katRegel?.generisk ? finnKatTreff(o, t, tallene, false) : undefined) ?? finnKatTreff(o, t, tallene, !loftet) ?? (kt !== t ? finnKatTreff(o, kt, tallene, !loftet) : undefined)
  if (katFuzzy !== undefined) return katFuzzy

  const loyse = o.loyseIndeks.get(kt) ?? (kt !== t ? o.loyseIndeks.get(t) : undefined)
  if (loyse !== undefined) return loyse

  if (o.harTittel && !tVal) {
    const etternavn = o.etternavnIndeks.get(kt) ?? (kt !== t ? o.etternavnIndeks.get(t) : undefined)
    if (etternavn !== undefined) return etternavn
    // A first name only one answer here has: players name characters by it ("Samwel" for Samwell Tarly).
    const fornavn = o.fornavnIndeks.get(kt) ?? (kt !== t ? o.fornavnIndeks.get(t) : undefined)
    if (fornavn !== undefined) return fornavn
    // The same names by their sound ("Tirion" is Tyrion).
    const lyd = kt.length >= 4 && !loftet ? o.navnFonetisk.get(fonetisk(kt)) : undefined
    if (lyd !== undefined) return lyd
  }

  if (kt.length >= 4 && !loftet) {
    const fon = o.fonetiskIndeks.get(`${fonetisk(kt)}|${tVal}`)
    if (fon !== undefined) return fon
  }

  let sammensatt: number | undefined
  if (o.sprak === "no" && !loftet) {
    const boyd = finnBoyd(o, t)
    if (boyd !== undefined) return boyd
    sammensatt = finnSammensatt(o, t, tallene)
  }

  // A whole word of one answer's name only ("Shawshank", "De Niro", "Heavensbee"), before the typo search makes
  // "De Niro" Danny DeVito.
  const ordene2 = ordene ?? [kt]
  const del = finnDelnavn(o, ordene2, false)
  if (del !== undefined) return del

  let best: number | null = null
  let bestAvstand = Infinity
  let bestPrefiks = -1
  const kjent = loftet ? hentKjente(o.sprak) : null
  // `tallKart` false: name parts, which carry no numbers, so only an input without numbers is tried.
  const sjekkKart = (kart: Map<string, number>, tallKart: Map<string, string> | null | false, sok: string) => {
    if ((tallKart === false && tVal) || (loftet && sok.length < 6)) return
    const fonStart = forsteLyd(sok)
    // Only keys with the same first letter can match when it is locked (see below).
    const kilde = (loftet || o.forbokstav) && kart === o.indeks ? medForbokstav(o, sok[0]) : kart
    for (const [k, i] of kilde) {
      const sammeStart = k[0] === sok[0]
      // Short words keep the first-letter lock ("Mali" never matches "Bali"); longer non-bank words may slip on letter 1.
      if (!sammeStart && (o.forbokstav || loftet || !forbokstavKanGli(sok, k))) continue
      // A lifted real word: one typo, both six letters or more ("mainz" is no Maine, "Paris" no Paros).
      if (loftet && (k.length < 6 || sok.length < 6)) continue
      // Parts of names are only read for typos from five letters ("john" is no Jørn).
      if (tallKart === false && k.length < 5) continue
      const baseTol = loftet ? Math.min(1, toleranse(Math.min(k.length, sok.length))) : toleranse(Math.min(k.length, sok.length))
      if (baseTol === 0 || Math.abs(k.length - sok.length) > baseTol) continue
      if (tallKart !== false && (tallKart ? tallKart.get(k) !== tVal : !tallPasser(o, k, tallene))) continue
      const tol = sammeStart || fonStart === forsteLyd(k) ? baseTol : Math.min(baseTol, 1)
      // Names and places are not inflected: "Bergenen" is no typo of Bergen.
      if (sok.length > k.length && sok.startsWith(k) && NAVN_ENDELSER.has(sok.slice(k.length)) && !o.boyelige.has(k)) continue
      // A real common noun is never a typo of another ("kobber" is no kobbel, "løk" no lokk).
      if (kjent && kjent.vanlige.has(t) && o.boyelige.has(k)) continue
      const d = avstand(sok, k, tol)
      if (d > tol || d / Math.max(sok.length, k.length) > MAKS_FEILANDEL) continue
      // On a tie the answer that shares the longer start wins ("Tormud" is Tormund rather than Tormod), then the commoner one.
      const prefiks = felles(sok, k)
      if (d < bestAvstand || (d === bestAvstand && best !== null && (prefiks > bestPrefiks || (prefiks === bestPrefiks && o.alternativer[i].nivaa < o.alternativer[best].nivaa)))) {
        best = i
        bestAvstand = d
        bestPrefiks = prefiks
      }
    }
  }
  sjekkKart(o.indeks, null, t)
  if (kt && kt !== t) sjekkKart(o.kanonIndeks, o.kanonTall, kt)
  if (o.harTittel) {
    sjekkKart(o.etternavnIndeks, false, kt || t)
    sjekkKart(o.fornavnIndeks, false, kt || t)
  }
  // A whole answer one typo away beats a compound that ends in another answer: "akrell i tomat" is makrell i
  // tomat, not a kind of tomat.
  if (best !== null && (sammensatt === undefined || bestAvstand <= 1)) return best
  if (sammensatt !== undefined) {
    // So does a sound-alike one typo away ("gwakamole" is guacamole, not a kind of mole).
    const lyd = finnFonetiskSkrivefeil(o, kt, tVal, 1)
    return lyd ?? sammensatt
  }

  // Two neighbouring letters swapped in a lifted real word ("Jamie" is Jaime).
  const ombyttet = loftet ? finnOmbytting(o, kt, tallene) : undefined
  if (ombyttet !== undefined) return ombyttet
  // A part of a name with one typo ("Heavensby").
  const delFeil = finnDelnavn(o, ordene2, true)
  if (delFeil !== undefined) return delFeil
  // An answer with words added ("Tormund Kjempebane" is Tormund), unless the words name two answers ("banan eple").
  const medMer = !loftet && !tVal && !o.harTittel && ordene ? finnMedEkstraOrd(o, ordene) : undefined
  if (medMer !== undefined) return medMer
  // The start of one answer only ("Schwarzenegg", "Daenerys Targ").
  const start = tVal || /\d/.test(t) ? undefined : finnStart(o, t)
  if (start !== undefined) return start
  if (loftet) return null

  // Typos on top of a sound-alike spelling: "Sakhyntos" is Zakynthos (z/s and th/t, then one stray h), "fetucini"
  // fettuccine. The phonetic keys get the same typo allowance as plain spelling, a slightly smaller share of wrong
  // letters (MAKS_FEILANDEL_FONETISK), and must start with the same sound.
  const lyd = finnFonetiskSkrivefeil(o, kt, tVal, 3)
  if (lyd !== undefined) return lyd

  // An inflected common noun with a typo in it: "avacadoer" is avokado, "brokolien" brokkoli, "bukksa" bukse.
  if (o.sprak === "no") {
    const boydFeil = finnBoydSkrivefeil(o, t)
    if (boydFeil !== undefined) return boydFeil
  }

  // Last, what "Mente du …?" would suggest, when it suggests one answer only: what the game offers is also accepted.
  return entydigForslag(o, t, kt, tVal, tallene)
}

/**
 * A part of one answer's name (see `delOrd`, `navnOrd`): one whole word only that answer has ("Shawshank", "Niro";
 * a family name on prompts about people goes to the commonest answer), or several words that all stand in one
 * answer's name and no other's ("Saint Agnes"). `medFeil` allows one typo in a single word of six letters or more.
 */
function finnDelnavn(o: Oppgave, w0: string[], medFeil: boolean): number | undefined {
  if (o.forbokstav || o.streng || !o.navnOrd.length) return undefined
  const w = w0.map((x) => x.replace(/aa/g, "a")).filter((x) => !ARTIKLER.has(x) && !TITLER.has(x))
  if (!w.length || w.join("").length < 4 || w.some((x) => /^\d+$/.test(x) || o.nei.has(x))) return undefined
  if (w.length === 1) {
    // A first name or word many names in the bank have ("John", "Little") is no part of one name, except on a prompt
    // about people, where a shared family name goes to the commonest answer ("Solo" is Han Solo).
    const vanlig = (x: string) => !o.harTittel && hentVanligeNavneord(o.sprak).has(x)
    const i = o.delOrd.get(w[0])
    if (i !== undefined) return vanlig(w[0]) ? undefined : i
    if (!medFeil || w[0].length < 6) return undefined
    let treff: number | undefined
    const ordene: string[] = []
    for (const [x, j] of o.delOrd) {
      if (x.length < 6 || x[0] !== w[0][0] || Math.abs(x.length - w[0].length) > 1 || avstand(w[0], x, 1) > 1) continue
      if (treff !== undefined && treff !== j) return undefined
      treff = j
      ordene.push(x)
    }
    return treff !== undefined && !ordene.some(vanlig) ? treff : undefined
  }
  if (medFeil) return undefined
  const wv = w.filter((x) => !FYLLORD.has(x))
  if (!wv.length || wv.join("").length < 4) return undefined
  let treff: number | undefined
  for (const n of o.navnOrd) {
    if (n.ord.length <= wv.length || !wv.every((x) => n.ord.includes(x))) continue
    if (treff !== undefined && treff !== n.i) return undefined
    treff = n.i
  }
  return treff
}

/**
 * An answer typed with more words around it ("Tormund Kjempebane" is Tormund, "kongen Harald" Harald): some run of
 * the words, not all of them, is one of the answers exactly (five letters or more). Never when two runs name two
 * different answers ("banan eple").
 */
function finnMedEkstraOrd(o: Oppgave, ordene: string[]): number | undefined {
  const w = ordene.map((x) => x.replace(/aa/g, "a"))
  // A number among the words must stand in the answer ("Rocky IIII" is no Rocky).
  if (w.length < 2 || w.length > 6 || w.some((x) => /^(?:\d+|[ivx]{2,})$/.test(x))) return undefined
  let funnet: number | undefined
  let andre: number | undefined
  for (let a = 0; a < w.length; a++) {
    for (let b = a + 1; b <= w.length; b++) {
      if (b - a === w.length) continue
      const k = w.slice(a, b).join("")
      if (k.length < 3 || o.nei.has(k)) continue
      const i = o.indeks.get(k) ?? o.kanonIndeks.get(k)
      if (i === undefined) continue
      // Any other answer among the words, also a short one ("banan eple"), makes it two answers.
      if (andre !== undefined && andre !== i) return undefined
      andre = i
      if (k.length >= 5) funnet = i
    }
  }
  return funnet
}

/** The answer a text is the start of (see `PREFIKS_MIN`, `PREFIKS_ANDEL`), when it is the start of one answer only. */
function finnStart(o: Oppgave, t: string): number | undefined {
  if (t.length < PREFIKS_MIN || o.streng || o.nei.has(t)) return undefined
  let funnet: number | undefined
  for (const [k, i] of medForbokstav(o, t[0])) {
    if (k.length <= t.length || t.length / k.length < PREFIKS_ANDEL || !k.startsWith(t)) continue
    if (funnet !== undefined && funnet !== i) return undefined
    funnet = i
  }
  return funnet
}

const forbokstavCache = new WeakMap<Oppgave, Map<string, [string, number][]>>()
/** A prompt's keys (`indeks`) that start with a letter, grouped once per prompt the first time it is asked. */
function medForbokstav(o: Oppgave, bokstav: string): [string, number][] {
  let grupper = forbokstavCache.get(o)
  if (!grupper) {
    grupper = new Map()
    for (const [k, i] of o.indeks) {
      const l = grupper.get(k[0])
      if (l) l.push([k, i])
      else grupper.set(k[0], [[k, i]])
    }
    forbokstavCache.set(o, grupper)
  }
  return grupper.get(bokstav) ?? []
}

/**
 * Typos on top of a sound-alike spelling (`fonetisk`), at most `maks`: the same allowance as plain spelling, a
 * slightly smaller share of wrong letters (`MAKS_FEILANDEL_FONETISK`), and the same first sound.
 */
function finnFonetiskSkrivefeil(o: Oppgave, kt: string, tVal: string, maks: number): number | undefined {
  if (kt.length < 5) return undefined
  const fonSok = fonetisk(kt)
  const hale = `|${tVal}`
  let best: number | undefined
  let bestD = Infinity
  for (const [fk, i] of o.fonetiskIndeks) {
    if (!fk.endsWith(hale)) continue
    const k = fk.slice(0, -hale.length)
    if (k[0] !== fonSok[0]) continue
    const tol = Math.min(maks, toleranse(Math.min(k.length, fonSok.length)))
    if (tol === 0 || Math.abs(k.length - fonSok.length) > tol) continue
    const d = avstand(fonSok, k, tol)
    if (d > tol || d / Math.max(k.length, fonSok.length) > MAKS_FEILANDEL_FONETISK) continue
    // Names and places are not inflected ("Bergenen" is no Bergen), see `NAVN_ENDELSER`.
    if (fonSok.length > k.length && fonSok.startsWith(k) && NAVN_ENDELSER.has(fonSok.slice(k.length)) && !o.alternativer[i].nokler.some((n) => o.boyelige.has(n))) continue
    if (d < bestD || (d === bestD && best !== undefined && o.alternativer[i].nivaa < o.alternativer[best].nivaa)) {
      best = i
      bestD = d
    }
  }
  return best
}

// Norwegian endings a name never takes: "Bergenen" is not Bergen (common nouns are inflected, see `finnBoyd`).
const NAVN_ENDELSER = new Set(["ene", "ane", "er", "ar", "en", "et", "r", "e", "a"])
// Endings stripped before an inflected common noun is read for typos (`finnBoydSkrivefeil`).
const BOYNINGER = ["ene", "ane", "er", "ar", "en", "et", "a"]

/** The first sound of a text as `fonetisk` gives it, without building the whole skeleton. */
function forsteLyd(s: string) {
  const a = s[0]
  const b = s[1]
  if (a === "t" && b === "j") return "s"
  if (a === "p" && b === "h") return "f"
  if (a === "g" && b === "n") return "n"
  return a === "c" || a === "q" || a === "x" ? "k" : a === "w" ? "v" : a === "z" ? "s" : a === "y" ? "i" : a
}

/**
 * An inflected common noun with a typo in its stem: the ending ("-ene", "-er", "-en", "-a" …) comes off, and the
 * stem may then be a typo of one of the prompt's common nouns ("anannaser" → ananas). Norwegian only.
 */
function finnBoydSkrivefeil(o: Oppgave, t: string): number | undefined {
  let best: number | undefined
  let bestD = Infinity
  for (const e of BOYNINGER) {
    if (!t.endsWith(e) || t.length - e.length < 4) continue
    const st = t.slice(0, -e.length)
    {
      const sok = st
      for (const [k, i] of o.boyelige) {
        if (k[0] !== sok[0] || o.nei.has(k)) continue
        const tol = toleranse(Math.min(k.length, sok.length))
        if (tol === 0 || Math.abs(k.length - sok.length) > tol) continue
        const d = avstand(sok, k, tol)
        if (d <= tol && d / Math.max(k.length, sok.length) <= MAKS_FEILANDEL && d < bestD) {
          best = i
          bestD = d
        }
      }
    }
  }
  return best
}

/**
 * A text the bank knows as a real word elsewhere is still this prompt's answer when it can only mean that here:
 * - a first or last name only one answer has ("Samwell", "Washington" on presidents), when the bank never has the
 *   text as a common noun;
 * - the same phonetic skeleton (`fonetisk`: "Butan" is Bhutan, "tsatsiki" tzatziki), five letters or more;
 * - two neighbouring letters swapped ("Jamie" is Jaime), four letters or more with the same first letter.
 * The last two only when the bank never uses the text for the same kind of thing (a common noun for a common noun, a
 * name for a name), unless it names this same answer somewhere: "kylling" is never killing. Numbers must agree, and
 * any other letter off a real word stays wrong ("munk" is no mink, "Irak" no Iran).
 */
function finnKjentNaer(o: Oppgave, t: string, kt: string, tVal: string, tallene: TekstTall): number | undefined {
  if (o.nei.has(kt) || o.streng) return undefined
  const kjent = hentKjente(o.sprak)
  if (o.harTittel && !tVal && kt.length >= 5 && !kjent.vanlige.has(t)) {
    const navn = o.etternavnIndeks.get(kt) ?? o.fornavnIndeks.get(kt)
    if (navn !== undefined) return navn
  }
  // Another hand-written name of this same answer elsewhere, spelt nearly the same ("ketsjup" is ketchup there too).
  const navn = aliaser(o.sprak).get(t)
  const andreNavn = navn ? [...navn.egen, ...navn.alias.map((x) => x.nokler)] : []
  for (const n of andreNavn) {
    for (const x of n) {
      const i = x === t || o.nei.has(x) ? undefined : o.indeks.get(x)
      if (i !== undefined && !o.alternativer[i].ekstra && tallPasser(o, x, tallene) && avstand(t, x, 2) <= 2 && innenfor(avstand(t, x, 2), t.length, x.length)) return i
    }
  }
  const tillatt = (i: number) => {
    const egne = o.alternativer[i].nokler
    // Only two different common nouns are kept apart ("kylling" is no killing); a name may be spelt either way.
    if (!o.boyelige.has(egne[0]) || !kjent.vanlige.has(t)) return true
    return andreNavn.some((n) => n.some((x) => egne.includes(x)))
  }
  if (kt.length >= 5 && !o.forbokstav) {
    const i = o.fonetiskIndeks.get(`${fonetisk(kt)}|${tVal}`)
    if (i !== undefined && tillatt(i)) return i
  }
  const ombyttet = finnOmbytting(o, kt, tallene)
  return ombyttet !== undefined && tillatt(ombyttet) ? ombyttet : undefined
}

/**
 * The answer a real word from elsewhere in the bank deliberately is here (`sammePerson`, `finnKjentNaer`): the same
 * person, a name only one answer has, the same sound or swapped letters, or another name of this same answer. For
 * the tests.
 */
export function kjentNaer(o: Oppgave, tekst: string): number | undefined {
  const w = ordKanon(tekst)
  const t = normaliser(tekst)
  const kt = w.join("").replace(/aa/g, "a")
  return sammePerson(o, tekst, t, kt) ?? finnKjentNaer(o, t, kt, tallAv(w), tekstTall(tekst))
}

/** A surname the bank knows only as this same person elsewhere ("Dostojevskij") is still the person here. */
function sammePerson(o: Oppgave, tekst: string, t: string, kt: string): number | undefined {
  if (!o.harTittel || !erKjent(o.sprak, tekst, t)) return undefined
  const e = o.etternavnIndeks.get(kt) ?? o.etternavnIndeks.get(t)
  const navn = aliaser(o.sprak).get(t)
  if (e === undefined || !navn) return undefined
  const hoved = o.alternativer[e].nokler[0]
  const andre = [...navn.egen, ...navn.alias.map((x) => x.nokler)]
  return andre.length && andre.every((n) => n[0] === hoved) ? e : undefined
}

/** The one answer `kt` is with two neighbouring letters swapped (four letters or more, the same first letter). */
function finnOmbytting(o: Oppgave, kt: string, tallene: TekstTall): number | undefined {
  if (kt.length < 4 || o.streng) return undefined
  let funnet: number | undefined
  for (const [k, i] of medForbokstav(o, kt[0])) {
    if (k.length !== kt.length || !erOmbytting(kt, k) || !tallPasser(o, k, tallene)) continue
    if (funnet !== undefined && funnet !== i) return undefined
    funnet = i
  }
  return funnet
}

// Neighbouring keys on a Norwegian keyboard, for a slip on the first letter of a five-letter word.
const TASTERADER = ["qwertyuiopå", "asdfghjkløæ", "zxcvbnm"]
const NABOTASTER = new Map<string, string>()
TASTERADER.forEach((rad, r) => {
  for (let i = 0; i < rad.length; i++) {
    const naboer = [rad[i - 1], rad[i + 1], TASTERADER[r - 1]?.[i], TASTERADER[r - 1]?.[i + 1], TASTERADER[r + 1]?.[i], TASTERADER[r + 1]?.[i - 1]]
    NABOTASTER.set(rad[i], naboer.filter(Boolean).join(""))
  }
})

/**
 * Whether two texts may differ in their first letter: from six letters any letter, at `FORBOKSTAV_MIN` (five) only
 * a neighbouring key or the same sound ("Ssnsa", "Cansa"), and never in shorter words ("Mali" is no Bali).
 */
function forbokstavKanGli(a: string, b: string) {
  const n = Math.min(a.length, b.length)
  if (n >= 6) return true
  if (n < FORBOKSTAV_MIN) return false
  return forsteLyd(a) === forsteLyd(b) || (NABOTASTER.get(a[0])?.includes(b[0]) ?? false)
}

/**
 * A full name whose last word (or first, for characters: "Stannis Baratheon") is a hand-written one-word answer, or
 * one typo from one: "Johann Sebastian Bach", "J.S. Bach" and "Sebastian Bach" all are "Bach", the same answer and
 * tier as "Bach" alone. Never when the other end names another answer ("Bach Mozart"), and when the answer is also
 * written out in full ("George W. Bush/Bush"), the first initial or the last name must be the same ("Laura Bush" is
 * no George W. Bush, "Sam Gamgee" no Samwell Tarly).
 */
function finnFulltNavn(o: Oppgave, navn: string[]): number | undefined {
  if (navn.length < 2 || !o.ettordsNokler.size) return undefined
  const ordene = navn.map((x) => x.replace(/aa/g, "a"))
  if (ordene.some((x) => /^\d+$/.test(x))) return undefined
  let funnet: number | undefined
  for (const sist of [true, false]) {
    const w = sist ? ordene[ordene.length - 1] : ordene[0]
    if (w.length < (sist ? 4 : 3) || o.nei.has(w)) continue
    const i = o.ettordsNokler.get(w) ?? (w.length >= 6 ? naerEttord(o, w) : undefined)
    if (i === undefined) continue
    if (funnet !== undefined && funnet !== i) return undefined
    // No other word is itself another answer.
    if (ordene.some((x) => x !== w && x.length >= 3 && (o.ettordsNokler.get(x) ?? o.indeks.get(x) ?? i) !== i)) return undefined
    const fulle: { etternavn: string; f: string }[] = []
    for (const [etternavn, liste] of o.personNavn) for (const x of liste) if (x.i === i) fulle.push({ etternavn, f: x.f })
    if (fulle.length) {
      const passer = sist
        ? fulle.some((x) => x.f === ordene[0][0])
        : fulle.some((x) => x.etternavn === ordene[ordene.length - 1] || avstand(x.etternavn, ordene[ordene.length - 1], 1) <= 1)
      if (!passer) return undefined
    }
    funnet = i
  }
  return funnet
}

/** The hand-written one-word answer one typo from `w` ("Mozzart"), when only one is and `w` is no real word. */
function naerEttord(o: Oppgave, w: string): number | undefined {
  let funnet: number | undefined
  for (const [k, i] of o.ettordsNokler) {
    if (k[0] !== w[0] || Math.abs(k.length - w.length) > 1 || avstand(w, k, 1) !== 1) continue
    if (funnet !== undefined && funnet !== i) return undefined
    funnet = i
  }
  return funnet !== undefined && !kjente(o.sprak).has(w) ? funnet : undefined
}

/**
 * A person by first initial and last name ("Leo Messi" is Lionel Messi), the last name with one typo allowed
 * ("Lionel Mesi"). A hand-written answer wins over an open-data extra with the same name.
 */
function finnPerson(o: Oppgave, navn: string[]): number | undefined {
  if (navn.length < 2) return undefined
  const sist = navn[navn.length - 1].replace(/aa/g, "a")
  const f = navn[0][0]
  const velg = (liste: { i: number; f: string }[]) => {
    const passer = liste.filter((x) => x.f === f)
    return (passer.find((x) => !o.alternativer[x.i].ekstra) ?? passer[0])?.i
  }
  const eksakt = o.personNavn.get(sist)
  if (eksakt) return velg(eksakt)
  if (sist.length < 5) return undefined
  let funnet: number | undefined
  let kuratert = false
  for (const [k, liste] of o.personNavn) {
    if (k[0] !== sist[0] || Math.abs(k.length - sist.length) > 1 || avstand(sist, k, 1) !== 1) continue
    const i = velg(liste)
    if (i === undefined) continue
    const ny = !o.alternativer[i].ekstra
    if (funnet === undefined || (ny && !kuratert)) {
      funnet = i
      kuratert = ny
    } else if (funnet !== i && ny === kuratert) return undefined
  }
  return funnet
}

/** How many letters two keys share from the start. */
function felles(a: string, b: string) {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n++
  return n
}

/** Whether a text needs the canonical reading: several words, digits, "&", or a number word on its own ("sju"). */
const maaKanoniseres = (tekst: string, t: string) => /[\s\d&.-]/.test(tekst) || tallVerdi(t, true) !== undefined

// ---- Both languages: an answer in the other language counts, and is shown by the game's own name ----

/**
 * The answer a text names in a game played in `sprak`, as an index into `oppgave(s, sprak).alternativer`. First the
 * game's own names exactly, then the other language's names for the same prompt (strictly, see `finnStrengt`), and
 * last the game's own looser rules and typos (`finnAlternativ`). The game shows the answer by its own name, so "seven high" in a
 * Norwegian game is the Norwegian answer, and "eple" in an English game is "apple".
 */
export function finnSvar(s: StegernSporsmal, tekst: string, sprak: Sprak = "no"): number | null {
  return finnPaBegge(oppgave(s, sprak), oppgave(s, sprak === "en" ? "no" : "en"), tekst, nektet(s))
}

/**
 * `finnSvar` for one prompt built in both languages: `o` in the game's, `annen` in the other. `nei` holds the
 * hand-written wrong answers of both (by default the Norwegian list's own).
 */
export function finnPaBegge(o: Oppgave, annen: Oppgave, tekst: string, nei?: Set<string>): number | null {
  // The other language's exact name beats the game's own rules for near names: "watermelon" in a Norwegian game is
  // vannmelon, not a compound of melon; "grapes" is drue, not grape(frukt) with an -s; "Mrs Bastian" is Fru Bastian,
  // not a title in front of Bastian.
  return finnEksakt(o, tekst) ?? finnPaAnnetSprak(o, annen, tekst, nei) ?? finnAlternativ(o, tekst) ?? finnEngelskSkrivefeil(o, annen, tekst, nei)
}

/**
 * What a text is judged as in a game played in `sprak`: `finnSvar`, and on a prompt that asks for a kind of thing with a
 * reserve (stegern-slag.ts) also a short form of a name on the list ("Bodø" for Bodø lufthavn) and the reserve's names.
 * Those come after the list's own names and before its looser rules and typos, so "Malmö Stadion" is itself and not a
 * typo of Brann stadion.
 */
export function finnTreff(s: StegernSporsmal, tekst: string, sprak: Sprak = "no"): Treff | null {
  const treff = finnTreffUtenOrdvakt(s, tekst, sprak)
  return treff && ANNET_ORD[raaNokkel(tekst)] === treff.vis.toLowerCase() ? null : treff
}

/** Words that are no answer typed without its æ, ø or å: "hav" (sea) is not a "håv" (landing net), by the owner's ruling. */
const ANNET_ORD: Record<string, string> = { hav: "håv" }

function finnTreffUtenOrdvakt(s: StegernSporsmal, tekst: string, sprak: Sprak): Treff | null {
  const o = oppgave(s, sprak)
  const annen = oppgave(s, sprak === "en" ? "no" : "en")
  const fraLista = (i: number | null): Treff | null => (i === null ? null : { ...o.alternativer[i], i })
  if (slagFor(s.tekst) < 0) return fraLista(finnPaBegge(o, annen, tekst, nektet(s))) ?? (sprak === "no" ? finnSammensattRim(o, tekst) : null)
  const eksakt = finnEksakt(o, tekst) ?? finnPaAnnetSprak(o, annen, tekst, nektet(s))
  if (eksakt !== null) return fraLista(eksakt)
  const r = finnReserve(s, o, annen, tekst)
  if (r === undefined) return fraLista(finnPaBegge(o, annen, tekst, nektet(s)))
  return typeof r === "number" ? fraLista(r) : r
}

const RIM = /^Nevn et ord som rimer på «/
/**
 * A compound of a rhyme on the list: "flosshatt" and "julenatt" rhyme with "katt" as hatt and natt do, and no list has them
 * all. The first part must be a word the bank or Ordbøkene knows (also with a linking s or e). Anyone can make one up, so
 * it is never Unikum.
 */
function finnSammensattRim(o: Oppgave, tekst: string): Treff | null {
  if (!RIM.test(o.tekst) || /\s/.test(tekst.trim())) return null
  const vis = tekst.trim().toLowerCase()
  const t = normaliser(tekst)
  if (o.nei.has(t)) return null
  const kjent = (w: string) => w.length > 1 && (hentBankOrd().has(w) || erLemma(w) || hentBank().boying(w) !== undefined)
  for (let i = 2; i <= t.length - 2; i++) {
    const rim = o.indeks.get(t.slice(i))
    // Letters count here: "disko" does not end in "kø".
    if (rim === undefined || !vis.endsWith(o.alternativer[rim].vis.toLowerCase())) continue
    const forledd = t.slice(0, i)
    if (kjent(forledd) || (i > 3 && /[se]$/.test(forledd) && kjent(forledd.slice(0, -1)))) return { vis, nivaa: 4, en: vis, i: null }
  }
  return null
}

/**
 * The short form or reserve name a text is (see `finnTreff`): an answer on the list by its index, with that answer's
 * tier, or a reserve name with its own. `null` when the text names something the list has as wrong (`nei`), also by
 * another name, or only the kind itself (`Slag.aldri`); undefined when it is neither.
 */
function finnReserve(s: StegernSporsmal, o: Oppgave, annen: Oppgave, tekst: string): Treff | number | null | undefined {
  const nei = nektet(s)
  const t = normaliser(tekst)
  const nokler = [...new Set([t, kanoniser(tekst)])].filter(Boolean)
  const slag = slagFor(s.tekst)
  if (!nokler.length || nokler.some((k) => nei.has(k)) || SLAG[slag].aldri?.test(t)) return null
  const korte = kortformer(s)
  for (const k of nokler) {
    // "Dylan" is Bob, whom the list rejects, before it is Jakob.
    if (hentBank().reserve(k)?.some((x) => x[0] === slag && x[3]?.split(" ").some((y) => nei.has(y)))) return null
    const i = korte.get(k)
    if (i !== undefined && i >= 0) return i
  }
  for (const k of nokler) {
    const post = hentBank().reserve(k)?.find((x) => x[0] === slag)
    if (!post) continue
    const [, vis, nivaa, lista, en] = post
    const paLista = lista ? lista.split(" ") : []
    if (paLista.some((x) => nei.has(x))) return null
    for (const x of paLista) {
      const i = o.indeks.get(x)
      if (i !== undefined) return i
      const j = annen.indeks.get(x)
      const samme = j === undefined ? null : sammeSvar(annen, j, o)
      if (samme !== null) return samme
    }
    return { vis, nivaa, en: en || vis, i: null }
  }
  return undefined
}

let kortCache = new WeakMap<StegernSporsmal, Map<string, number>>()
/**
 * The short forms (`Slag.kort`) of the names on a prompt's list, in both languages, by answer; -1 when several answers
 * share one. A hand-written answer goes before the open-data extras, as elsewhere.
 */
function kortformer(s: StegernSporsmal) {
  let kart = kortCache.get(s)
  if (!kart) {
    kortCache.set(s, (kart = new Map()))
    const { kort, kortBareReserve } = SLAG[slagFor(s.tekst)]
    if (!kort || kortBareReserve) return kart
    for (const ekstra of [false, true]) {
      const nye = new Map<string, number>()
      for (const sprak of ["no", "en"] as const) {
        const g = grunnFor(s, sprak)
        for (const [i, navn] of g.navn.entries()) {
          if (!!g.alternativer[i].ekstra !== ekstra) continue
          for (const k of new Set(navn.flatMap(kort).flatMap((n) => [normaliser(n), kanoniser(n)]))) {
            if (k.length < 2 || kart.has(k)) continue
            const j = nye.get(k)
            nye.set(k, j === undefined || j === i ? i : -1)
          }
        }
      }
      for (const [k, i] of nye) kart.set(k, i)
    }
  }
  return kart
}

/**
 * An English name with one typo in a Norwegian game ("pineaple", "strawbery", "watermellon"): plain letters, four or
 * more, the same first letter, one answer only, and a text neither language's bank knows as a word. Not on word
 * play, where the English list is a list of its own.
 */
function finnEngelskSkrivefeil(o: Oppgave, annen: Oppgave, tekst: string, nei = o.nei): number | null {
  if (o.sprak !== "no" || annen.sprak !== "en" || o.egenListe || annen.egenListe || o.streng || annen.streng || o.forbokstav) return null
  if (!/^[a-z' -]+$/i.test(tekst.trim())) return null
  const t = normaliser(tekst)
  if (t.length < 4 || nei.has(t) || tallIOrd(tekst) !== "") return null
  if (erKjent("no", tekst, t)) return null
  let funnet: number | undefined
  for (const [k, j] of annen.indeks) {
    if (k[0] !== t[0] || Math.abs(k.length - t.length) > 1 || avstand(t, k, 1) !== 1) continue
    if (funnet !== undefined && funnet !== j) return null
    funnet = j
  }
  // The English word list is only built for a text that has a match at all.
  return funnet === undefined || kjente("en").has(t) ? null : sammeSvar(annen, funnet, o)
}

/** Only an answer's own name, as written or in its canonical form (numbers, "&"/"og"/"and"): the first step of `finnAlternativ`. */
function finnEksakt(o: Oppgave, tekst: string): number | null {
  const t = normaliser(tekst)
  if (!t) return null
  const direkte = o.indeks.get(t)
  if (direkte !== undefined) return direkte
  if (o.nei.has(t) || o.streng) return null
  const kt = maaKanoniseres(tekst, t) ? kanoniser(tekst) : t
  return o.kanonIndeks.get(t) ?? o.tittelIndeks.get(t) ?? o.kanonIndeks.get(kt) ?? o.tittelIndeks.get(kt) ?? null
}

/** A text in the other language than the game's (`o.sprak`): this prompt's own names only, matched by `finnStrengt`. */
function finnPaAnnetSprak(o: Oppgave, annen: Oppgave, tekst: string, nei = (o.sprak === "no" ? o : annen).nei): number | null {
  const t = normaliser(tekst)
  // A wrong answer listed by hand stays wrong in both languages.
  if (!t || nei.has(t)) return null
  // English names never have æ, ø or å: "båt" is no "bat".
  if (annen.sprak === "en" && /[æøå]/i.test(tekst) && !annen.raaNokler.has(raaNokkel(tekst))) return null
  const j = finnStrengt(annen, tekst)
  return j === null ? null : sammeSvar(annen, j, o)
}

let nektetCache = new WeakMap<StegernSporsmal, Set<string>>()
/** A prompt's hand-written wrong answers in both languages: its `nei` and its English twin's. */
function nektet(s: StegernSporsmal) {
  let n = nektetCache.get(s)
  if (!n) nektetCache.set(s, (n = new Set([s.nei, engelskFor(s)?.nei].flatMap((x) => (x ?? "").split(",")).map(normaliser).filter(Boolean))))
  return n
}

/**
 * Strict matching for a name in the other language: the name itself after normalisation (case, accents, punctuation,
 * a leading article or title, numbers and number words), with the prompt's category word ("bearnaise sauce"), and
 * plain plural or inflected forms (English plurals; Norwegian forms listed by Ordbøkene). No typos, sound-alikes,
 * surnames or names borrowed from other prompts: the guard against real words only knows the game's language, so
 * loose matching across languages would read real words as typos ("Irak" as Iran) or reuse another prompt's alias
 * ("genie" for the duck "and", through the spirit "ånd").
 */
function finnStrengt(o: Oppgave, tekst: string): number | null {
  const t = normaliser(tekst)
  if (!t || o.nei.has(t)) return null
  const direkte = o.indeks.get(t)
  if (direkte !== undefined || o.streng) return direkte ?? null
  const w = ordKanon(tekst)
  const kt = w.join("").replace(/aa/g, "a")
  if (o.nei.has(kt)) return null
  const kanon = o.kanonIndeks.get(kt) ?? o.kanonIndeks.get(t) ?? o.tittelIndeks.get(kt)
  if (kanon !== undefined) return kanon
  if (w.length > 1 && (ARTIKLER.has(w[0]) || (o.harTittel && TITLER.has(w[0])))) {
    const uten = w.slice(1).join("").replace(/aa/g, "a")
    const i = (uten.length >= 4 || /^\d+$/.test(uten)) && !o.nei.has(uten) ? (o.kanonIndeks.get(uten) ?? o.indeks.get(uten)) : undefined
    if (i !== undefined) return i
  }
  // Only the hand-written category rules: the generic one guesses from the prompt's noun.
  if (o.katRegel && !o.katRegel.generisk) {
    const tallene = tekstTall(tekst)
    const i = finnKatTreff(o, t, tallene, false) ?? (kt !== t ? finnKatTreff(o, kt, tallene, false) : undefined)
    if (i !== undefined) return i
  }
  if (o.sprak === "en") return finnEngelskForm(o, tekst) ?? null
  // Norwegian: an official inflection of a common noun ("epler"), never a guessed ending or a headword of its own.
  if (erLemma(t)) return null
  for (const g of boying(t)) {
    const i = o.boyelige.get(g)
    if (i !== undefined) return i
  }
  return null
}

/**
 * The game's answer for answer `j` of the other language. Both build on the Norwegian list in the same order, so it is
 * the same place. Word play (a list of its own) only shares what is on both lists: the same country or capital, so
 * "Jordania" counts for Jordan on "a country that begins with J", while a rhyme or a letter count never carries over.
 */
function sammeSvar(fra: Oppgave, j: number, til: Oppgave): number | null {
  if (!fra.egenListe && !til.egenListe) return fra.alternativer.length === til.alternativer.length ? j : null
  const sted = fra.alternativer[j].sted
  if (!sted) return null
  const i = til.alternativer.findIndex((a) => a.sted?.id === sted.id && a.sted.hovedstad === sted.hovedstad)
  return i < 0 ? null : i
}

const FORSLAG_MAKS_TREFF = 3
const FORSLAG_MAKS_UT = 2

/** The order "Mente du …?" ranks its answers in: closest kind of match first, then fewest typos, then the commonest. */
const forslagRekke = (a: { prio: number; dist: number; nivaa: number }, b: { prio: number; dist: number; nivaa: number }) =>
  a.prio - b.prio || a.dist - b.dist || a.nivaa - b.nivaa

/**
 * The answer "Mente du …?" suggests for a text that is no real word from the bank, when it points to one answer:
 * only one suggestion, or one clearly closer than the rest. `finnAlternativ` accepts it as its last step.
 */
function entydigForslag(o: Oppgave, t: string, kt: string, tVal: string, tallene: TekstTall): number | null {
  // A number must stand in the answer exactly ("Halloween 2" is no other Halloween film), which the suggestions'
  // last-word matching does not check.
  if (o.streng || t.length < 4 || kt.length < 4 || tVal || /\d/.test(t)) return null
  const treff = forslagTreff(o, t, kt, tVal, tallene, false)
  if (treff.size === 0 || treff.size > FORSLAG_MAKS_TREFF) return null
  const [forste, andre] = [...treff.entries()].sort(([, a], [, b]) => forslagRekke(a, b))
  if (andre && (andre[1].prio === forste[1].prio && andre[1].dist === forste[1].dist)) return null
  return forste[0]
}

/** An answer as players of the prompt's language see it. */
const vistNavn = (o: Oppgave, a: Alternativ) => (o.sprak === "en" ? (a.en ?? a.vis) : a.vis)

/**
 * Anti-fishing live spelling suggestions ("Mente du …?") for a prompt, in its language only.
 * Never fires on short inputs (< 4 chars), exact matches, explicitly excluded wrong answers, or
 * ambiguous inputs (> 3 matching answers) so players cannot fish for obscure tier-5 answers.
 * Candidates are ordered by closeness first, then most common tier first (never rarest first).
 */
export function forslagForOppgave(o: Oppgave, tekst: string): string[] {
  if (o.streng) return []
  const t = normaliser(tekst)
  if (t.length < 4 || o.nei.has(t)) return []
  if (o.indeks.has(t) || o.kanonIndeks.has(t) || o.tittelIndeks.has(t)) return []
  if (o.sprak === "en" && finnEngelskForm(o, tekst) !== undefined) return []

  let kt = t
  let tVal = ""
  let tallene = ingenTall
  if (maaKanoniseres(tekst, t)) {
    const wKanon = ordKanon(tekst)
    kt = wKanon.join("").replace(/aa/g, "a")
    tVal = tallAv(wKanon)
    tallene = tekstTall(tekst)
    if (kt && kt !== t && (o.kanonIndeks.has(kt) || o.tittelIndeks.has(kt))) return []
  }
  if (!kt || kt.length < 4) return []

  // A known bank word only ever gets some of the matches an unknown word gets, so the bank's word list is only asked
  // when there are matches at all.
  let treff = forslagTreff(o, t, kt, tVal, tallene, false)
  if (treff.size > 0 && kjente(o.sprak).has(t)) treff = forslagTreff(o, t, kt, tVal, tallene, true)
  if (treff.size === 0 || treff.size > FORSLAG_MAKS_TREFF) return []
  return [...treff.entries()]
    .sort(([, a], [, b]) => forslagRekke(a, b))
    .slice(0, FORSLAG_MAKS_UT)
    .map(([i]) => vistNavn(o, o.alternativer[i]))
}

/** The answers `forslagForOppgave` may suggest for text `t` (canonical `kt`), with `erKjent` telling whether `t` is a bank word. */
function forslagTreff(o: Oppgave, t: string, kt: string, tVal: string, tallene: TekstTall, erKjent: boolean) {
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
    const kat = finnKatTreff(o, t, tallene, true) ?? (kt !== t ? finnKatTreff(o, kt, tallene, true) : undefined)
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

  // 1. Typo and long-prefix matches on answer keys, with the typo allowance `finnAlternativ` uses. A real word
  // from the bank ("Irak", "munk") gets none: it is never a typo, so it is never offered one either.
  const sokKart = (kart: Map<string, number>, tallKart: Map<string, string> | null, sok: string) => {
    if (erKjent) return
    const fonStart = forsteLyd(sok)
    for (const [k, i] of kart) {
      const sammeStart = k[0] === sok[0]
      const prefiks = !tVal && !/\d/.test(sok) && sok.length >= PREFIKS_MIN && k.length > sok.length && sok.length / k.length >= PREFIKS_ANDEL && k.startsWith(sok)
      if (!prefiks && !sammeStart && (o.forbokstav || !forbokstavKanGli(sok, k))) continue
      const baseTol = toleranse(Math.min(sok.length, k.length))
      if (!prefiks && (baseTol === 0 || Math.abs(k.length - sok.length) > baseTol)) continue
      if (tallKart ? tallKart.get(k) !== tVal : !tallPasser(o, k, tallene)) continue
      // Names and places are not inflected, here either ("Bergenen" is no typo of Bergen).
      if (sok.length > k.length && sok.startsWith(k) && NAVN_ENDELSER.has(sok.slice(k.length)) && !o.boyelige.has(k)) continue
      if (prefiks) {
        leggTil(i, 3, k.length - sok.length)
        continue
      }
      const tol = sammeStart || fonStart === forsteLyd(k) ? baseTol : Math.min(baseTol, 1)
      const d = avstand(sok, k, tol)
      if (d <= tol && innenfor(d, sok.length, k.length)) leggTil(i, 1, d)
    }
  }
  sokKart(o.indeks, null, t)
  if (kt !== t) sokKart(o.kanonIndeks, o.kanonTall, kt)

  // 2. Distinctive last-word / surname matching on multi-word answers (e.g. "dostojevski" -> "Fjodor Dostojevskij").
  if (!o.forbokstav && t.length >= 5) {
    const fonStart = forsteLyd(t)
    for (const { ord: sist, i } of o.sisteOrd) {
      if (t === sist) {
        if (!erKjent || sist.length >= 6) leggTil(i, 2, 0)
        continue
      }
      if (erKjent) continue
      if (!tVal && t.length >= PREFIKS_MIN && sist.length > t.length && t.length / sist.length >= PREFIKS_ANDEL && sist.startsWith(t)) {
        leggTil(i, 3, sist.length - t.length)
        continue
      }
      const sammeStart = t[0] === sist[0]
      if (!sammeStart && fonStart !== forsteLyd(sist)) continue
      // A last word with a typo, like a part of a name (`finnDelnavn`): six letters or more.
      if (sist.length < 6) continue
      const tol = toleranse(Math.min(t.length, sist.length))
      const d = avstand(t, sist, tol)
      if (innenfor(d, t.length, sist.length)) leggTil(i, 2, d)
    }
  }
  return treff
}

/** The reveal: up to four of the most common answers and four of the rarest, shown by `navn`. */
function avsloring(liste: Alternativ[], navn: (a: Alternativ) => string) {
  const etter = (n: number, bareKuratert = false) => liste.filter((x) => x.nivaa === n && (!bareKuratert || !x.ekstra)).map(navn)
  const vanligste = [...etter(1, true), ...etter(2, true)].slice(0, 4)
  const kuratertSjeldne = [5, 4, 3].flatMap((n) => etter(n, true)).filter((v) => !vanligste.includes(v))
  const sjeldneste = (
    kuratertSjeldne.length >= 4 ? kuratertSjeldne : [5, 4, 3].flatMap((n) => etter(n)).filter((v) => !vanligste.includes(v))
  ).slice(0, 4)
  return { vanligste, sjeldneste, antall: liste.length }
}

/**
 * One answer judged for a game played in `sprak` (either language counts, see `finnTreff`), with the reveal in both
 * languages (the reader may switch). The English reveal shows English names, and for word play the twin's own list.
 */
function vurderOppgave(s: StegernSporsmal, tekst: string, sprak: Sprak): Vurdering {
  const no = oppgave(s, "no")
  const en = oppgave(s, "en")
  const a = finnTreff(s, tekst, sprak)
  // A Norwegian answer keeps its place in the English answers, unless the twin has its own list.
  const enNavn = !a ? null : sprak === "en" || en.egenListe || a.i === null ? (a.en ?? a.vis) : (en.alternativer[a.i]?.en ?? a.vis)
  const norsk = avsloring(no.alternativer, (x) => x.vis)
  const engelsk = avsloring(en.alternativer, (x) => x.en ?? x.vis)
  return {
    nivaa: a?.nivaa ?? 0,
    treff: a?.vis ?? null,
    vanligste: norsk.vanligste,
    sjeldneste: norsk.sjeldneste,
    antall: norsk.antall,
    treffEn: enNavn,
    vanligsteEn: engelsk.vanligste,
    sjeldnesteEn: engelsk.sjeldneste,
    antallEn: engelsk.antall,
  }
}

export function kanSpillesStegern(dato: string, iDag = iDagOslo()) {
  return erGyldigDato(dato) && dato >= STEGERN_START && dato <= iDag
}

/** The bank day a date plays: the bank runs in order from the start date and starts over when it runs out. */
export function dagIndeks(dato: string) {
  const n = dagNummer(dato) - dagNummer(STEGERN_START)
  const antall = hentBank().antallDager
  return ((n % antall) + antall) % antall
}

export function dagFor(dato: string): StegernDag {
  return hentBank().dag(dagIndeks(dato))
}

/** Whether the date replays a day from an earlier round of the bank. */
export function erRepris(dato: string) {
  return dagNummer(dato) - dagNummer(STEGERN_START) >= hentBank().antallDager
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

/** How many days back the page re-judges saved answers (stegern.tsx `RETT_DAGER`), with a day's margin. */
export const VERSJON_DAGER = 8
/** Raised to have every page send its saved answers of the last week again once (see `bankVersjon`). */
const RETTERUNDE = "2"

/**
 * A short fingerprint of what decides a verdict (the day lists, their English twins, the open extra names and the word
 * forms), so the page knows to have saved answers judged again after a fix (see `rettHopp`). Says nothing about the
 * answers themselves. The version of the lists the page's saved answers were judged against. Without a date it covers the whole bank;
 * with one, only the days the page re-judges (that day and the week before it). New days at the end of the bank or
 * an alias for a prompt outside that week then leave it unchanged, so players' pages don't send corrections for
 * nothing.
 */
export function bankVersjon(dato?: string) {
  const h = createHash("sha256")
  if (dato && erGyldigDato(dato)) {
    for (let i = 0; i < VERSJON_DAGER; i++) {
      const d = leggTilDager(dato, -i)
      if (d < STEGERN_START) break
      const dag = dagFor(d)
      for (const s of [...dag.sporsmal, dag.finale]) {
        h.update(JSON.stringify([s, hentBank().ekstra(s.tekst) ?? null, engelskFor(s) ?? null]))
        if (slagFor(s.tekst) >= 0) h.update(hentBank().reserveAvtrykk())
      }
    }
  } else {
    const { dager, enDager, ekstra } = helhet()
    h.update(JSON.stringify([dager, enDager, ekstra]))
    h.update(hentBank().reserveAvtrykk())
  }
  h.update(hentBank().ordbankAvtrykk())
  // A new round of corrections without a list change: 11.12.2026 a correction of a session from before the first
  // answers were kept was turned away, and the page had then marked the day as done.
  h.update(RETTERUNDE)
  return h.digest("base64url").slice(0, 12)
}

export type LagretSvar = { nr: number; svar: string; kvittering: string }

/**
 * Saved answers to the normal prompts judged again against today's lists, after a fix such as Pusur for Garfield
 * (9.12.2026). Only an answer carrying this server's receipt for that very text counts, and a jump only ever
 * grows: a list fix can give points, never take them. `dm` is the run's jumps by prompt; prompts not yet answered
 * there are left alone.
 */
export function rettHopp(dato: string, dm: Readonly<Record<string, number>>, svar: readonly LagretSvar[], sprak: Sprak = "no") {
  const ny: Record<string, number> = { ...dm }
  const endret: { nr: number; vurdering: Vurdering }[] = []
  for (const s of svar) {
    if (!Number.isInteger(s.nr) || s.nr < 0 || s.nr >= NORMALE || ny[String(s.nr)] === undefined) continue
    if (endret.some((e) => e.nr === s.nr) || !harKvittering(dato, s.nr, s.svar, s.kvittering)) continue
    const vurdering = vurderSvar(dato, s.nr, s.svar, sprak)
    if (hoppDm(vurdering.nivaa) <= ny[String(s.nr)]) continue
    ny[String(s.nr)] = hoppDm(vurdering.nivaa)
    endret.push({ nr: s.nr, vurdering })
  }
  return { dm: ny, endret }
}

/**
 * The texts a player sent on each prompt that did not count, or counted for less than the rarest tier, judged again
 * against today's lists. The server kept them itself in the signed session (`av`, by prompt; 6 is the final), so no
 * receipt is needed. The best of them now accepted gives the prompt its jump, if it is longer than the one it got:
 * had the list been right, the text would never have been turned away (21.12.2026, "Nevn et kjent skip").
 */
export function rettAvviste(dato: string, dm: Readonly<Record<string, number>>, avvist: Readonly<Record<string, readonly string[]>>, sprak: Sprak = "no") {
  const ny: Record<string, number> = { ...dm }
  const endret: { nr: number; svar: string; vurdering: Vurdering }[] = []
  for (const nr of [0, 1, 2, 3, 4, 6]) {
    const k = String(nr)
    if (ny[k] === undefined) continue
    let best: { svar: string; vurdering: Vurdering } | null = null
    for (const svar of avvist[k] ?? []) {
      const vurdering = vurderSvar(dato, nr, svar, sprak)
      if (hoppDm(vurdering.nivaa, nr === 6) <= ny[k]) continue
      ny[k] = hoppDm(vurdering.nivaa, nr === 6)
      best = { svar, vurdering }
    }
    if (best) endret.push({ nr, ...best })
  }
  return { dm: ny, endret }
}

/** A finished run's length in decimetres: the five jumps, then question 6 and the final, or the little hop for a miss on 6. */
export function stegernSum(dm: Readonly<Record<string, number>>, gjenta: boolean) {
  let sum = gjenta ? GJENTA_DM + (dm["6"] ?? 0) : hoppDm(0)
  for (let i = 0; i < NORMALE; i++) sum += dm[String(i)] ?? 0
  return sum
}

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

/** The language a request or a saved game asks for: "en" for English, Norwegian for anything else. */
export const lesSprak = (v: unknown): Sprak => (v === "en" ? "en" : "no")

// Every word in the bank's own lists, in either language: answers, wrong answers, English twins and places, built
// once, on the first miss that needs it (or looked up in the shards, see stegern-skar.ts). Ordbøkene's word forms count too (see
// `erIkkeOrd`). The open-data extras (ekstra-svar.json) are left out: they are large and slow to read, and a word only
// they know just gets a retry.
let bankOrd: Har | null = null
function hentBankOrd() {
  return (bankOrd ??= ferdige()?.bankOrd ?? byggBankOrd())
}

const helhet = () => {
  const b = hentBank()
  if (!b.helhet) throw new Error("6/7-Stegern: banken har ikke hele banken")
  return b.helhet()
}

export function byggBankOrd() {
  const ut = new Set<string>()
  const { dager, enDager, duell, enDuell } = helhet()
  const kilde = JSON.stringify([dager, enDager, duell, enDuell, land, omrader])
  // Each distinct spelling is normalised once: the bank repeats the same words many thousand times.
  for (const w of new Set(kilde.toLowerCase().split(/[\s"',.:;!?()[\]{}|/\&+\-–—#$@*=<>«»“”’]+/))) {
    const k = normaliser(w)
    if (k) ut.add(k)
  }
  return ut
}

/**
 * Whether a miss is no word at all ("asdf", "sdgjk"), as in Krillion: then the player may try again while the time
 * lasts, instead of losing the question to a slip of the keyboard. A text with any word the bank knows in either
 * language is a real attempt and stays a miss, so this never lets a player fish through real answers.
 */
export function erIkkeOrd(tekst: string) {
  const ordene = tekst.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  if (!ordene.length) return false
  const kjente = hentBankOrd()
  return ordene.every((w) => {
    const k = normaliser(w)
    // Ordbøkene's forms and headwords, as written there.
    return k.length > 0 && !/^\d+$/.test(k) && !kjente.has(k) && hentBank().boying(k) === undefined && !erLemma(k)
  })
}

/** nr 0–4 are the normal prompts, 6 is the final. Either language counts; the verdict names the game's answer. */
export function vurderSvar(dato: string, nr: number, tekst: string, sprak: Sprak = "no"): Vurdering {
  const dag = dagFor(dato)
  const s = nr === 6 ? dag.finale : dag.sporsmal[nr]
  return vurderOppgave(s, tekst, sprak)
}

/**
 * Live spelling suggestions for question `nr` (0–4 or 6) on `dato`, by the names of the language played. None for a
 * text the other language or the reserve already accepts, which would otherwise be offered a different answer.
 */
export function forslagFor(dato: string, nr: number, tekst: string, sprak: Sprak = "no"): string[] {
  const dag = dagFor(dato)
  const s = nr === 6 ? dag.finale : dag.sporsmal[nr]
  if (!s) return []
  const o = oppgave(s, sprak)
  const annen = oppgave(s, sprak === "en" ? "no" : "en")
  if (finnEksakt(o, tekst) === null && finnPaAnnetSprak(o, annen, tekst, nektet(s)) !== null) return []
  const forslag = forslagForOppgave(o, tekst)
  // A name the reserve knows is no typo, nor is a compound rhyme. Only asked when there is something to suggest, so most
  // calls load no more.
  if (!forslag.length) return forslag
  if (slagFor(s.tekst) < 0) return sprak === "no" && finnSammensattRim(o, tekst) ? [] : forslag
  return finnReserve(s, o, annen, tekst) === undefined ? forslag : []
}

// What counts as saying "nothing" when the earlier answer was left blank.
const INGENTING: Record<Sprak, Set<string>> = {
  no: new Set(
    ["", "ingenting", "ingen ting", "ingen", "ikke noe", "ikkeno", "tomt", "blankt", "blank", "pass", "ingen svar", "svarte ikke", "jeg svarte ikke", "jeg svarte ingenting", "hoppet over", "nada", "null", "-"].map(normaliser),
  ),
  en: new Set(["", "nothing", "none", "no answer", "blank", "pass", "skip", "skipped", "nada", "null", "-", "n/a", "didnt answer", "i didnt answer", "left it blank"].map(normaliser)),
}

/**
 * Question 6: did the player give the same answer as on question `sjetteNr`? The same accepted answer counts
 * in any of its forms and in either language ("USA" then "Amerika", "apple" then "eple"); otherwise the text itself
 * must match, with a typo or two. A blank answer back then is repeated by answering blank (or "ingenting"/"nothing")
 * now. Both answers are read as `vurderSvar` reads them for the game's language.
 */
export function erGjentatt(dato: string, tidligere: string, svar: string, sprak: Sprak = "no") {
  const s = dagFor(dato).sporsmal[sjetteNr(dato) - 1]
  const a = normaliser(tidligere)
  const b = normaliser(svar)
  if (!a) return INGENTING[sprak].has(b) || INGENTING[sprak === "en" ? "no" : "en"].has(b)
  if (a === b) return true
  const ta = finnTreff(s, tidligere, sprak)
  const tb = ta && finnTreff(s, svar, sprak)
  if (tb && ta.i === tb.i && ta.vis === tb.vis) return true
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
  const sperret = new Set(Array.from({ length: DUELL_SPERRE_DAGER + 1 }, (_, k) => dagIndeks(leggTilDager(iDag, k))))
  const sett = new Set<number>()
  const ut: string[] = []
  // Newest first, so a bank day that repeats is used from its latest date.
  for (let d = leggTilDager(iDag, -1); d >= STEGERN_START; d = leggTilDager(d, -1)) {
    const dag = dagIndeks(d)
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
  return dato === BANK ? hentBank().duell(nr) : dagFor(dato).sporsmal[nr]
}

/**
 * Every prompt a duel may use now: the whole duel bank, which the daily game never plays, and the five prompts of
 * each earlier day that duellDager allows.
 */
export function duellPulje(iDag = iDagOslo()): { dato: string; nr: number }[] {
  const bank = Array.from({ length: hentBank().antallDuell }, (_, nr) => ({ dato: BANK, nr }))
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
  if (dato === BANK) return nr < hentBank().antallDuell
  return nr < NORMALE && (duellDager(iDag).includes(dato) || duellDager(leggTilDager(iDag, -1)).includes(dato))
}

/**
 * The signed verdict for a duel answer: what the player wrote, its tier, who wrote it, for which question of which
 * round in which room, and when the server judged it. Other players trust only this, never a tier a client claims.
 */
export function stegernDuellDom(
  p: { kode: string; runde: number; i: number; dato: string; nr: number; id: string; svar: string; sprak?: Sprak },
  na = Date.now(),
) {
  // Each player is judged in their own language at answer time; `sp` records it for an English verdict.
  const sprak = p.sprak ?? "no"
  const v = vurderOppgave(duellOppgaveFor(p.dato, p.nr), p.svar, sprak)
  // `te` is the English name of the matched answer, so English players see it; `tr` alone decides what counts.
  const dom = signerDom({
    s: "stegern",
    k: p.kode,
    r: p.runde,
    i: p.i,
    d: p.dato,
    nr: p.nr,
    id: p.id,
    t: p.svar,
    n: v.nivaa,
    tr: v.treff,
    te: v.treffEn ?? null,
    ...(sprak === "en" ? { sp: "en" } : {}),
    ts: na,
  })
  return { dom, vurdering: v }
}
