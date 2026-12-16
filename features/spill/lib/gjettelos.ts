// Gjetteløs: shared rules, scoring and number handling. The answers live on the server (lib/server/gjettelos*).

import type { Sprak } from "../../../lib/sprak"

/** The first day with a puzzle. */
export const GJETTELOS_START = "2026-11-16"
export const ANTALL = 5
export const MAKS_POENG = 100
export const MAKS_SUM = ANTALL * MAKS_POENG

/**
 * Years are scored by how long ago they were, counted from this year, so 10 years off something 100 years
 * back costs as much as 1 year off something 10 years back. It lies a few years ahead so recent answers
 * still have some distance to work with, and no answer in the bank may be later than it.
 */
export const AARSTALL_REFERANSE = 2030

/**
 * The shape of the points curve. `nullVed`: a guess this many times too high or too low scores nothing.
 * `halvering`: the ratio where the curve would cross 50 before the soft fade to zero. `krumning`: how the points
 * bend (below 1 keeps far misses above zero while close guesses still earn the most).
 */
export type Skala = { nullVed: number; halvering: number; krumning: number }

/** From December 2026: kinder. Half again too high or low is still green (80.6), double or half 69.8. */
export const SKALA: Skala = { nullVed: 200, halvering: 4, krumning: 0.95 }
/** November 2026 (the first month): 25 % off was green, double or half 55.9, and 100 times off nothing. */
export const SKALA_NOVEMBER: Skala = { nullVed: 100, halvering: 2.35, krumning: 0.85 }
/** The first day on `SKALA`. Earlier days keep the scale they were played on, so a month is scored alike. */
const NY_SKALA_FRA = "2026-12-01"
/** The scale a day is scored on. */
export const skalaFor = (dato: string): Skala => (dato < NY_SKALA_FRA ? SKALA_NOVEMBER : SKALA)

/** Today's scale, for the rules, the curve and the duels. */
export const NULL_VED = SKALA.nullVed
/** Years count their ratio this many times over, since "how long ago" is a narrower scale than most numbers. */
const AARSTALL_FAKTOR = 2

/** The categories the bank uses today. The bank may bring others; `kategoriInfo` gives those a neutral look. */
export type KjentKategori =
  | "norge"
  | "verden"
  | "historie"
  | "sport"
  | "rommet"
  | "teknologi"
  | "kultur"
  | "okonomi"
  | "kropp"
  | "rekorder"
  | "hverdag"
  | "natur"
  | "dyr"
// Any other lower-case id works too; `string & {}` keeps the known ones in autocomplete.
export type Kategori = KjentKategori | (string & {})

export const KATEGORIER: Record<KjentKategori, { navn: string; en: string; farge: string }> = {
  norge: { navn: "Norge", en: "Norway", farge: "#f87171" },
  verden: { navn: "Verden", en: "World", farge: "#38bdf8" },
  historie: { navn: "Historie", en: "History", farge: "#d4a373" },
  sport: { navn: "Sport", en: "Sport", farge: "#4ade80" },
  rommet: { navn: "Vitenskap og rommet", en: "Science and space", farge: "#a78bfa" },
  teknologi: { navn: "Teknologi", en: "Technology", farge: "#22d3ee" },
  kultur: { navn: "Kultur", en: "Culture", farge: "#f472b6" },
  okonomi: { navn: "Økonomi", en: "Money", farge: "#facc15" },
  kropp: { navn: "Kropp og helse", en: "Body and health", farge: "#fb923c" },
  rekorder: { navn: "Rekorder", en: "Records", farge: "#e879f9" },
  hverdag: { navn: "Hverdag", en: "Everyday life", farge: "#94a3b8" },
  natur: { navn: "Natur", en: "Nature", farge: "#a3e635" },
  dyr: { navn: "Dyr", en: "Animals", farge: "#2dd4bf" },
}

export const erKjentKategori = (k: string): k is KjentKategori => Object.hasOwn(KATEGORIER, k)

/** Name (in `sprak`) and colour for a category; unknown ones get their id as a name and a neutral grey. */
export function kategoriInfo(k: Kategori, sprak: Sprak = "no"): { navn: string; farge: string; kjent: boolean } {
  if (erKjentKategori(k)) {
    const { navn, en, farge } = KATEGORIER[k]
    return { navn: sprak === "en" ? en : navn, farge, kjent: true }
  }
  const navn = k.replace(/[-_]+/g, " ").trim()
  return { navn: navn ? navn[0].toUpperCase() + navn.slice(1) : sprak === "en" ? "Question" : "Spørsmål", farge: "#a1a1aa", kjent: false }
}

export type Vansk = 1 | 2 | 3

/**
 * Whose number it is, marked only where a player could read it either way: everyone in the world together, everyone
 * in Norway together, or one person.
 */
export type Omfang = "verden" | "norge" | "person"
export const erOmfang = (x: unknown): x is Omfang => x === "verden" || x === "norge" || x === "person"
/** The mark as the reader says it. */
export function omfangTekst(o: Omfang, sprak: Sprak) {
  if (o === "verden") return sprak === "en" ? "Whole world, combined" : "Hele verden til sammen"
  if (o === "norge") return sprak === "en" ? "All of Norway, combined" : "Hele Norge til sammen"
  return sprak === "en" ? "Per person" : "Per person"
}

/** What the page gets for each of the day's questions: never the answer, its source or its difficulty. */
export type SporsmalVisning = {
  tekst: string
  enhet: string
  kategori: Kategori
  aarstall: boolean
  /** Whose number it is, on the few questions that need saying. */
  omfang?: Omfang
  /** The question in English, when it has a twin (data/gjettelos/en). The page picks by the reader's language. */
  en?: { tekst: string; enhet: string }
}

/** The question's text in the reader's language (Norwegian when there is no English twin). */
export const sporsmalTekst = (s: SporsmalVisning, sprak: Sprak) => (sprak === "en" && s.en ? s.en.tekst : s.tekst)
/** The question's unit in the reader's language. */
export const sporsmalEnhet = (s: SporsmalVisning, sprak: Sprak) => (sprak === "en" && s.en ? s.en.enhet : s.enhet)

/** What the server says once a guess is in. */
export type Fasit = {
  fasit: number
  poeng: number
  kilde: string
  /** The year the number is for, when it changes over time. */
  per?: string
  /** The answer is rounded. */
  ca?: boolean
  info?: string
  /** `info` in English. Answers saved before it existed have only `info`. */
  infoEn?: string
}

/** The extra fact in the reader's language. English readers get nothing rather than Norwegian when it is missing. */
export const infoTekst = (f: { info?: string; infoEn?: string }, sprak: Sprak) => (sprak === "en" ? f.infoEn : f.info)

/** "per 2024" as the reader says it. */
export const perTekst = (per: string, sprak: Sprak) => (sprak === "en" ? `as of ${per}` : `per ${per}`)

/** A source name for English readers: "mfl." (et al.) and "tall fra" are the only Norwegian in most of them. */
export const kildeTekst = (kilde: string, sprak: Sprak) =>
  sprak === "en" ? kilde.replace(/\bmfl\./g, "et al.").replace(/\(tall fra /g, "(figures from ") : kilde

// The API's error messages in English, for a fetch helper that passes on only the Norwegian `melding`.
const FEIL_EN: Record<string, string> = {
  "Ugyldig forespørsel.": "Invalid request.",
  "Noe gikk galt.": "Something went wrong.",
  "Duellen trenger minst én tidligere dag å hente spørsmål fra.": "The duel needs at least one earlier day to take questions from.",
  "Spørsmålet hører ikke til en duell.": "That question isn't part of a duel.",
}

/** An error message from the API in the reader's language. Anything else (already English, or a browser error) stays. */
export const feilmelding = (melding: string, sprak: Sprak) => (sprak === "en" && Object.hasOwn(FEIL_EN, melding) ? FEIL_EN[melding] : melding)

/**
 * How many times off a guess is, as a signed power of ten: 0 is exact, 1 is ten times too high, −1 ten
 * times too low. Years compare how long before `AARSTALL_REFERANSE` they are, count `AARSTALL_FAKTOR` times
 * over, and are signed so that too early is negative. Null when the guess cannot be scored (a year at or
 * after the reference).
 */
export function avstand(gjett: number, fasit: number, aarstall = false): number | null {
  if (aarstall) {
    const a = AARSTALL_REFERANSE - gjett
    const b = AARSTALL_REFERANSE - fasit
    if (!(a > 0) || !(b > 0) || !Number.isFinite(a) || !Number.isFinite(b)) return null
    return -AARSTALL_FAKTOR * Math.log10(a / b)
  }
  if (!(gjett > 0) || !(fasit > 0) || !Number.isFinite(gjett) || !Number.isFinite(fasit)) return null
  return Math.log10(gjett / fasit)
}

/** Points for a distance from `avstand`, with one decimal. */
export function poengForAvstand(x: number | null, skala: Skala = SKALA) {
  if (x === null) return 0
  const a = Math.abs(x)
  const kant = Math.log10(skala.nullVed)
  if (a >= kant) return 0
  // Logarithmic falloff with a soft fade to nothing at nullVed.
  const steg = a / Math.log10(skala.halvering)
  return Math.round(MAKS_POENG * 2 ** -(steg ** skala.krumning) * (1 - (a / kant) ** 4) * 10) / 10
}

/**
 * Points for one guess, from 0 to 100 with one decimal, on a symmetric logarithmic scale:
 *
 *   poeng = 100 · 2^(−d^0.95) · (1 − (log r / log 200)^4),   r = larger / smaller of guess and answer, d = log₄ r
 *
 * Exactly right is 100, 25 % off 88.5, half again 80.6, double or half 69.8, five times 44.6, ten times 31.4,
 * thirty times 16.3 and two hundred times or more 0. Being twice too high costs the same as being half, and the
 * same ratio scores the same whether the answer is 8 or 8 billion. Days before `NY_SKALA_FRA` use
 * `SKALA_NOVEMBER` (pass `skalaFor(dato)`).
 *
 * Years use r = how many years before 2030 the guess is against the answer, squared (`AARSTALL_FAKTOR`),
 * so years score like numbers on a scale twice as steep. A guess at or after 2030 scores 0.
 */
export function poengFor(gjett: number, fasit: number, aarstall = false, skala: Skala = SKALA) {
  return poengForAvstand(avstand(gjett, fasit, aarstall), skala)
}

/** A points value, always with one decimal: "74,6", "100,0" in Norwegian, "74.6" in English. */
export const formaterPoeng = (p: number, sprak: Sprak = "no") =>
  p.toLocaleString(sprak === "en" ? "en-GB" : "nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Sum of points without floating-point crumbs. */
export const summer = (poeng: number[]) => Math.round(poeng.reduce((s, p) => s + p, 0) * 10) / 10

const ORD: [RegExp, number][] = [
  [/^(?:tusen|k)$/, 1e3],
  [/^(?:mill|millioner|million|mil|mln)$/, 1e6],
  [/^(?:mrd|milliarder|milliard|mia)$/, 1e9],
  [/^(?:bill|billioner|billion)$/, 1e12],
  [/^(?:trill|trillioner|trillion)$/, 1e18],
]

// English words, tried before the Norwegian ones in English, where a billion is 10^9 and not 10^12.
const ORD_EN: [RegExp, number][] = [
  [/^(?:k|thousand|thousands)$/, 1e3],
  [/^(?:m|mil|mill|mio|mln|million|millions)$/, 1e6],
  [/^(?:b|bn|bil|bill|billion|billions)$/, 1e9],
  [/^(?:t|tn|tril|trill|trillion|trillions)$/, 1e12],
  [/^(?:quadrillion|quadrillions)$/, 1e15],
  [/^(?:quintillion|quintillions)$/, 1e18],
]

/**
 * Reads a number the way Norwegians type it: "1 200 000", "1,5 mill.", "2 mrd", "12 000", "1.500" (a thousand
 * separator when three digits follow each dot), "3.5" or "6e23". Any kind of space separates thousands.
 * Returns null for anything else or for numbers that are not above zero. With `sprak` "en" it reads the
 * English way instead (tolkTallEn).
 */
export function tolkTall(tekst: string, sprak: Sprak = "no"): number | null {
  if (sprak === "en") return tolkTallEn(tekst)
  const t = tekst
    .toLowerCase()
    .replace(/[\s'’]+/g, " ")
    .replace(/\.$/, "")
    .trim()
  const treff = /^([0-9][0-9 .,]*?)(?:\s*(?:e|·\s*10\^?)\s*([+-]?\d{1,3}))?\s*([a-zæøå]+)?\.?$/.exec(t)
  if (!treff) return null
  let tall = treff[1].replace(/ /g, "")
  if (/^\d{1,3}(?:,\d{3}){2,}$/.test(tall)) {
    // Pasted with English thousand commas: "1,234,567". One comma stays a decimal mark.
    tall = tall.replace(/,/g, "")
  } else if (tall.includes(",")) {
    // Comma is the decimal mark; any dots are thousand separators.
    if ((tall.match(/,/g) ?? []).length > 1) return null
    tall = tall.replace(/\./g, "").replace(",", ".")
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(tall)) {
    tall = tall.replace(/\./g, "")
  } else if ((tall.match(/\./g) ?? []).length > 1) {
    return null
  }
  if (!/^\d+(?:\.\d+)?$/.test(tall)) return null
  let verdi = Number(tall)
  if (treff[2]) verdi *= 10 ** Number(treff[2])
  if (treff[3]) {
    const faktor = ORD.find(([r]) => r.test(treff[3]!))?.[1]
    if (!faktor) return null
    verdi *= faktor
  }
  return Number.isFinite(verdi) && verdi > 0 ? verdi : null
}

/**
 * Reads a number the way English speakers type it: "1,200,000", "1.5 million", "2bn", "3.5", "6e23", or
 * "1 500 000" as the field groups it. Commas separate thousands when three digits follow each one; a lone
 * "1,5" still reads as a decimal, for Europeans. A dot is the decimal point unless it groups thousands at
 * least twice ("1.500.000").
 */
function tolkTallEn(tekst: string): number | null {
  const t = tekst
    .toLowerCase()
    .replace(/[\s'’]+/g, " ")
    .replace(/\.$/, "")
    .trim()
  const treff = /^([0-9][0-9 .,]*?)(?:\s*(?:e|[·x×*]\s*10\^?)\s*([+-]?\d{1,3}))?\s*([a-zæøå]+)?\.?$/.exec(t)
  if (!treff) return null
  let tall = treff[1].replace(/ /g, "")
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(tall)) tall = tall.replace(/,/g, "")
  else if (/^\d{1,3}(?:\.\d{3}){2,}$/.test(tall)) tall = tall.replace(/\./g, "")
  else if (/^\d+,\d+$/.test(tall)) tall = tall.replace(",", ".")
  if (!/^\d+(?:\.\d+)?$/.test(tall)) return null
  let verdi = Number(tall)
  if (treff[2]) verdi *= 10 ** Number(treff[2])
  const ord = treff[3]
  if (ord) {
    const faktor = (ORD_EN.find(([r]) => r.test(ord)) ?? ORD.find(([r]) => r.test(ord)))?.[1]
    if (!faktor) return null
    verdi *= faktor
  }
  return Number.isFinite(verdi) && verdi > 0 ? verdi : null
}

/** A year: whole numbers from 1 to 9999, nothing else. */
export function tolkAar(tekst: string): number | null {
  const treff = /^\s*(\d{1,4})\s*$/.exec(tekst)
  const aar = treff ? Number(treff[1]) : 0
  return aar >= 1 ? aar : null
}

/** A guess as typed, read as a year or a number depending on the question. */
export const tolkGjett = (tekst: string, aarstall: boolean, sprak: Sprak = "no") => (aarstall ? tolkAar(tekst) : tolkTall(tekst, sprak))

/**
 * The thousand separator the field puts in while typing: a no-break space, as Intl writes "nb-NO". The narrow
 * one (U+202F) is nearly invisible at input size in most fonts, and the point is to see how big the number is.
 */
export const SKILLE = String.fromCharCode(0xa0)

/**
 * Groups the leading digits of what is being typed in threes: "1500000" becomes "1 500 000", "2500,75" keeps
 * its decimals as typed, and "1,5 mill" or "2 mrd" are left as they are apart from the leading digits.
 * Spaces typed inside the digits are replaced; one after them (before a word) stays.
 */
export function grupperInndata(tekst: string) {
  return tekst.replace(/^(\s*)(\d(?:[\d\s]*\d)?)(?=\s*$|[^\d\s]|\s+\D)/, (_, foran: string, siffer: string) => {
    const rene = siffer.replace(/\s/g, "")
    return foran + rene.replace(/\B(?=(\d{3})+(?!\d))/g, SKILLE)
  })
}

/**
 * Where the caret goes after grouping: after the same number of non-space characters as before it. Spaces
 * come and go with the grouping, so counting everything else keeps the caret next to the same digit.
 */
export function markorEtterGruppering(gruppert: string, foran: string) {
  const antall = foran.replace(/\s/g, "").length
  // Spaces typed just before the caret ("2,5 |") stay before it.
  let mellomrom = /\s*$/.exec(foran)![0].length
  let pos = gruppert.length
  if (antall === 0) pos = 0
  else {
    let sett = 0
    for (let i = 0; i < gruppert.length; i++) {
      if (!/\s/.test(gruppert[i])) sett++
      if (sett === antall) {
        pos = i + 1
        break
      }
    }
  }
  while (mellomrom > 0 && pos < gruppert.length && /\s/.test(gruppert[pos])) {
    pos++
    mellomrom--
  }
  return pos
}

const vanlig = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 2 })
const vanligEn = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 })

function desimal(n: number, maksSiffer = 4, sprak: Sprak = "no") {
  return n.toLocaleString(sprak === "en" ? "en-GB" : "nb-NO", { maximumSignificantDigits: maksSiffer })
}

const opphoyd = (eksponent: number) => String(eksponent).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)])

/** `formaterTall` in English: "2,469", "91,000", "5.594 million", "19.74 trillion", "6.671 × 10²¹". */
function formaterTallEn(n: number) {
  const abs = Math.abs(n)
  if (abs >= 1e21) {
    const eksponent = Math.floor(Math.log10(abs))
    return `${desimal(n / 10 ** eksponent, 4, "en")} × 10${opphoyd(eksponent)}`
  }
  if (abs >= 1e18) return `${desimal(n / 1e18, 4, "en")} quintillion`
  if (abs >= 1e15) return `${desimal(n / 1e15, 4, "en")} quadrillion`
  if (abs >= 1e12) return `${desimal(n / 1e12, 4, "en")} trillion`
  if (abs >= 1e9) return `${desimal(n / 1e9, 4, "en")} billion`
  if (abs >= 1e6) return `${desimal(n / 1e6, 4, "en")} million`
  if (abs >= 100) return vanligEn.format(n)
  return desimal(n, 4, "en")
}

/**
 * A number for display: "1905" for years, "2 469", "91 000", "5,594 mill.", "19 742 mrd.", "43 trillioner".
 * With `sprak` "en" the English way (formaterTallEn).
 */
export function formaterTall(n: number, aarstall = false, sprak: Sprak = "no") {
  if (aarstall) return String(Math.round(n))
  if (sprak === "en") return formaterTallEn(n)
  const abs = Math.abs(n)
  if (abs >= 1e21) {
    const eksponent = Math.floor(Math.log10(abs))
    return `${desimal(n / 10 ** eksponent)} · 10${opphoyd(eksponent)}`
  }
  if (abs >= 1e18) return `${desimal(n / 1e18)} trillioner`
  if (abs >= 1e14) return `${desimal(n / 1e12)} billioner`
  if (abs >= 1e9) return `${desimal(n / 1e9, 5)} mrd.`
  if (abs >= 1e6) return `${desimal(n / 1e6)} mill.`
  if (abs >= 100) return vanlig.format(n)
  return desimal(n)
}

/** Every digit, grouped: "1 500 000" for what was typed as "1,5 mill." ("1,500,000" in English). */
export const formaterFullt = (n: number, sprak: Sprak = "no") =>
  Math.abs(n) < 1e21 ? (sprak === "en" ? vanligEn : vanlig).format(n) : formaterTall(n, false, sprak)

const ganger = (f: number, sprak: Sprak = "no") =>
  f.toLocaleString(sprak === "en" ? "en-GB" : "nb-NO", { maximumFractionDigits: f < 10 ? 1 : 0 })

/** `avvik` in English: "Spot on", "12% too low", "3.2× too high", "10 years too late". */
function avvikEn(gjett: number, fasit: number, aarstall: boolean) {
  if (aarstall) {
    const d = Math.round(gjett - fasit)
    if (d === 0) return "Right year"
    return `${Math.abs(d)} ${Math.abs(d) === 1 ? "year" : "years"} too ${d < 0 ? "early" : "late"}`
  }
  if (gjett === fasit) return "Spot on"
  const forhold = gjett / fasit
  const retning = forhold < 1 ? "low" : "high"
  if (forhold >= 1.95 || forhold <= 1 / 1.95) return `${ganger(forhold >= 1 ? forhold : 1 / forhold, "en")}× too ${retning}`
  const prosent = Math.abs(forhold - 1) * 100
  if (prosent < 0.5) return "Almost spot on"
  return `${prosent.toLocaleString("en-GB", { maximumFractionDigits: prosent < 10 ? 1 : 0 })}% too ${retning}`
}

/** How far off a guess was, in few words: "Helt riktig", "12 % for lavt", "3,2× for høyt", "10 år for sent". */
export function avvik(gjett: number, fasit: number, aarstall = false, sprak: Sprak = "no") {
  if (sprak === "en") return avvikEn(gjett, fasit, aarstall)
  if (aarstall) {
    const d = Math.round(gjett - fasit)
    if (d === 0) return "Riktig år"
    return `${Math.abs(d)} år for ${d < 0 ? "tidlig" : "sent"}`
  }
  if (gjett === fasit) return "Helt riktig"
  const forhold = gjett / fasit
  const retning = forhold < 1 ? "lavt" : "høyt"
  if (forhold >= 1.95 || forhold <= 1 / 1.95) return `${ganger(forhold >= 1 ? forhold : 1 / forhold)}× for ${retning}`
  const prosent = Math.abs(forhold - 1) * 100
  if (prosent < 0.5) return "Nesten helt riktig"
  return `${prosent.toLocaleString("nb-NO", { maximumFractionDigits: prosent < 10 ? 1 : 0 })} % for ${retning}`
}

/** Colour band for a score, for the reveal and the share text. */
export function poengTrinn(poeng: number): { farge: string; emoji: string; ord: string } {
  if (poeng >= 96) return { farge: "#34d399", emoji: "🟩", ord: "Blink!" }
  if (poeng >= 80) return { farge: "#34d399", emoji: "🟩", ord: "Veldig nær" }
  if (poeng >= 55) return { farge: "#facc15", emoji: "🟨", ord: "Nær" }
  if (poeng >= 25) return { farge: "#fb923c", emoji: "🟧", ord: "Et stykke unna" }
  return { farge: "#f43f5e", emoji: "🟥", ord: "Langt unna" }
}
