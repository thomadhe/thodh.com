// Stigen: a 15-step money ladder, one wrong answer ends the run. Shared rules and formatting only; the
// questions, the daily option order and the judging live on the server (lib/server/stigen*).

import type { Sprak } from "../../../lib/sprak"

/** The first day with a ladder. */
export const STIGEN_START = "2026-12-06"
export const STEG = 15
/** What each step is worth in kroner, from the first (easiest) to the fifteenth. Flavour only. */
export const STIGE = [100, 200, 300, 500, 1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 64_000, 125_000, 250_000, 500_000, 1_000_000] as const
/** The thodh video about the 2001 quiz-show scandal that the game comes from. */
export const STIGEN_VIDEO = "https://youtu.be/-2k3QGCFMe0"
export const BOKSTAVER = ["A", "B", "C", "D"] as const

/** A question as the page sees it: the words and the day's option order, never which option is right. */
export type MVisning = {
  /** 0-based step on the ladder. */
  steg: number
  s: string
  a: readonly [string, string, string, string]
  en: { s: string; a: readonly [string, string, string, string] }
  /** The two wrong options 50/50 took away, when it was used on this step. */
  fjernet?: readonly [number, number]
}

/**
 * One answered step: what the player chose and which option was right (in the day's order). `bom` is the wrong
 * first try a second chance used up on this step.
 */
export type MSvar = { valg: number; fasit: number; bom?: number }

/**
 * A question in the practice round after a lost run, with the right option (in the day's order). The run is over,
 * so the page may know it; nothing answered here is stored or counted.
 */
export type MOvelse = MVisning & { fasit: number }

/** The lifelines, each once a run. */
export const HJELPEMIDLER = ["femti", "sjanse"] as const
export type Hjelpemiddel = (typeof HJELPEMIDLER)[number]

/**
 * Which step (0-based) each lifeline was used on, if any. `bom` is the wrong first try under a second chance,
 * known as soon as it is made, while the step is still open.
 */
export type MHjelp = { femti?: number; sjanse?: number; bom?: number }

/** The server's view of a run. `sporsmal` holds every answered question plus the current one while it runs. */
export type MTilstand = {
  sporsmal: MVisning[]
  svar: MSvar[]
  ferdig: boolean
  /** Steps answered right in a row from the bottom (the score). */
  riktige: number
  hjelp: MHjelp
}

/** The kroner on the last step answered right; 0 before the first. */
export function belopFor(riktige: number) {
  const n = Math.max(0, Math.min(STEG, Math.floor(riktige)))
  return n === 0 ? 0 : STIGE[n - 1]
}

export function formaterKr(n: number, sprak: Sprak = "no") {
  return `${new Intl.NumberFormat(sprak === "en" ? "en-GB" : "nb-NO").format(n)} kr`
}

/** Short ladder amounts for tight spaces: "500", "16k", "1 mill." / "1m". */
export function kortKr(n: number, sprak: Sprak = "no") {
  if (n >= 1_000_000) return sprak === "en" ? `${n / 1_000_000}m` : `${n / 1_000_000} mill.`
  if (n >= 1_000) return `${n / 1_000}k`
  return String(n)
}

/** Steps answered right in a row from the bottom. */
export function riktigeAv(svar: readonly MSvar[]) {
  let n = 0
  for (const s of svar) {
    if (s.valg !== s.fasit) break
    n++
  }
  return n
}

/** A run is over after the first wrong answer or the fifteenth right one. */
export function erFerdig(svar: readonly MSvar[]) {
  return svar.length >= STEG || svar.some((s) => s.valg !== s.fasit)
}

/** The label stored with a result (history, calendar): the amount in Norwegian, e.g. "125 000 kr". */
export const etikettFor = (riktige: number) => formaterKr(belopFor(riktige))

/** Result status: the whole ladder is a win, anything else a finished day (it still scores how far you got). */
export const statusFor = (riktige: number): "vunnet" | "ferdig" => (riktige >= STEG ? "vunnet" : "ferdig")

/** The emoji row in the share text: one square per step reached, red for the miss. */
export function emojiRad(svar: readonly MSvar[]) {
  // Yellow: right on the second try.
  return svar.map((s) => (s.valg !== s.fasit ? "🟥" : s.bom !== undefined ? "🟨" : "🟩")).join("")
}

/** The lifelines a run used, by name, for the share text and the result card. */
export function brukteHjelpemidler(hjelp: MHjelp, sprak: Sprak) {
  const ut: string[] = []
  if (hjelp.femti !== undefined) ut.push("50/50")
  if (hjelp.sjanse !== undefined) ut.push(sprak === "en" ? "second chance" : "ny sjanse")
  return ut
}

/** The text the share button copies; `datoTekst` is the day as the page shows it. */
export function delTekst(svar: readonly MSvar[], sprak: Sprak, datoTekst: string, hjelp: MHjelp = {}) {
  const riktige = riktigeAv(svar)
  const navn = sprak === "en" ? "The Ladder" : "Stigen"
  const brukt = brukteHjelpemidler(hjelp, sprak)
  const trinn = sprak === "en" ? `${riktige}/${STEG} steps` : `${riktige}/${STEG} trinn`
  return [
    `${navn} · ${datoTekst} · ${formaterKr(belopFor(riktige), sprak)}`,
    `${emojiRad(svar)}${riktige >= STEG ? " 🏆" : ""}`,
    brukt.length ? `${trinn} · ${sprak === "en" ? "lifelines" : "hjelp"}: ${brukt.join(", ")}` : trinn,
    "thodh.com/spill/stigen",
  ].join("\n")
}
