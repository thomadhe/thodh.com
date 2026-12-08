// Stigen on the server: the day's questions, the secret option order and the judging of a run. Kept free of
// "server-only" so the tests can import it; only server code (./stigen.ts) uses it.
//
// The question bank is public (the right answer is always first in it), so the page never gets the bank's order.
// Each day shuffles the four options of each step with an HMAC keyed by the server secret, so the order the page
// sees cannot be worked out from the repo. Which option is right is only sent back once that step is answered.

import { createHmac, randomBytes } from "node:crypto"
import { perNiva } from "../../data/stigen"
import type { MSporsmal, Niva } from "../../data/stigen/typer"
import { dagNummer, erGyldigDato, iDagOslo, leggTilDager, stokk } from "../dag"
import { erFerdig, STIGEN_START, riktigeAv, STEG, type Hjelpemiddel, type MHjelp, type MOvelse, type MSvar, type MTilstand, type MVisning } from "../stigen"

let nokkel: Buffer | null = null

/**
 * The key for the option order. Same secret as the other server-judged games (STEGERN_HEMMELIGHET, else
 * SJAKK_GATEWAY_KEY) under its own HMAC domain. Without either (local dev, tests) a random key per process.
 */
function hentNokkel() {
  if (nokkel) return nokkel
  const kilde = process.env.STEGERN_HEMMELIGHET || process.env.SJAKK_GATEWAY_KEY
  // The seeds here and in the reshuffle below keep the game's first name (Millionærn), so no day's order changes.
  return (nokkel = kilde ? createHmac("sha256", kilde).update("millionaern:rekkefolge:v1").digest() : randomBytes(32))
}

export function kanSpillesStigen(dato: string, iDag = iDagOslo()) {
  return erGyldigDato(dato) && dato >= STIGEN_START && dato <= iDag
}

/** 0 on the first day. */
export const dagIndeks = (dato: string) => dagNummer(dato) - dagNummer(STIGEN_START)

const listeFor = (steg: number): MSporsmal[] => perNiva[(steg + 1) as Niva] ?? []

/** Days in a row that get questions no earlier day had: the shortest step list decides. */
export function unikeDager() {
  return Math.min(...Array.from({ length: STEG }, (_, i) => listeFor(i).length))
}

/** The last day before any step repeats a question, or null while the bank has a step without questions. */
export function sisteUnikeDag() {
  const n = unikeDager()
  return n > 0 ? leggTilDager(STIGEN_START, n - 1) : null
}

/** Whether the day replays questions from an earlier round of the bank. */
export const erRepris = (dato: string) => dagIndeks(dato) >= unikeDager()

/**
 * The question for step `steg` (0-based) on `dato`. Day N uses the N-th question of each step's list. Once a
 * step's list runs out it starts over in a new shuffled order per round (each step on its own, since the lists may
 * differ in length), so every question comes once per round before any comes back.
 */
export function sporsmalFor(dato: string, steg: number): MSporsmal | undefined {
  if (steg < 0 || steg >= STEG) return undefined
  return plukk(listeFor(steg), Math.max(0, dagIndeks(dato)), steg)
}

/** Element `n` (0-based day) of a step's list: in list order the first round, then one shuffle per round. */
export function plukk<T>(liste: readonly T[], n: number, steg: number): T | undefined {
  if (!liste.length) return undefined
  const runde = Math.floor(n / liste.length)
  const plass = n % liste.length
  return runde === 0 ? liste[plass] : stokk(liste, `millionaern:${steg + 1}:${runde}`)[plass]
}

/** Whether the bank has a question for every step on that day. */
export const harSporsmal = (dato: string) => Array.from({ length: STEG }, (_, i) => sporsmalFor(dato, i)).every(Boolean)

/**
 * The day's order of the four options for a step: `rekkefolge[i]` is the bank index shown as option i. The bank
 * keeps the right answer at index 0, so the right option on the page is `rekkefolge.indexOf(0)`.
 */
export function rekkefolge(dato: string, steg: number): number[] {
  const tilfeldig = createHmac("sha256", hentNokkel()).update(`${dato}|${steg}`).digest()
  const ut = [0, 1, 2, 3]
  for (let i = ut.length - 1; i > 0; i--) {
    const j = tilfeldig.readUInt32BE(i * 4) % (i + 1)
    ;[ut[i], ut[j]] = [ut[j], ut[i]]
  }
  return ut
}

/** The right option, in the day's order, for a step. Only ever sent once that step has been answered. */
export const fasitFor = (dato: string, steg: number) => rekkefolge(dato, steg).indexOf(0)

/**
 * The two wrong options 50/50 takes away on a step, in the day's order. Fixed per day and step (keyed like the
 * order), so asking again never shows a different pair.
 */
export function femtiFor(dato: string, steg: number): [number, number] {
  const r = rekkefolge(dato, steg)
  const tilfeldig = createHmac("sha256", hentNokkel()).update(`${dato}|${steg}|femti`).digest()
  // Bank options 1–3 are wrong; one of them stays.
  const blir = 1 + (tilfeldig.readUInt32BE(0) % 3)
  const ut = [1, 2, 3].filter((b) => b !== blir).map((b) => r.indexOf(b))
  return [Math.min(ut[0], ut[1]), Math.max(ut[0], ut[1])]
}

/** What the page may see of a question: its words and options in the day's order, never which one is right. */
export function visning(dato: string, steg: number, hjelp: MHjelp = {}): MVisning {
  const q = sporsmalFor(dato, steg)
  if (!q) throw new Error(`Stigen: ingen spørsmål for trinn ${steg + 1}`)
  const r = rekkefolge(dato, steg)
  const ordne = (a: readonly string[]) => r.map((i) => a[i]) as unknown as MVisning["a"]
  return { steg, s: q.s, a: ordne(q.a), en: { s: q.en.s, a: ordne(q.en.a) }, ...(hjelp.femti === steg ? { fjernet: femtiFor(dato, steg) } : {}) }
}

/**
 * The chosen options of a run from stored session data: whole numbers 0–3, at most one per step. A run stops at
 * its first wrong answer, so anything after one is dropped (the server never stores that, but be strict).
 */
export function lesValg(dato: string, x: unknown): number[] {
  if (!Array.isArray(x)) return []
  const ut: number[] = []
  for (const v of x.slice(0, STEG)) {
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 3) break
    ut.push(v)
    if (v !== fasitFor(dato, ut.length - 1)) break
  }
  return ut
}

export const svarFor = (dato: string, valg: readonly number[], hjelp: MHjelp = {}): MSvar[] =>
  valg.map((v, i) => ({ valg: v, fasit: fasitFor(dato, i), ...(hjelp.sjanse === i && hjelp.bom !== undefined ? { bom: hjelp.bom } : {}) }))

/**
 * The lifelines from stored session data, checked against the run: each on a step the run has reached, a second
 * chance's wrong first try really wrong, and never an option 50/50 took away.
 */
export function lesHjelp(dato: string, valg: readonly number[], x: unknown): MHjelp {
  if (!x || typeof x !== "object") return {}
  const h = x as Record<string, unknown>
  const steg = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= Math.min(valg.length, STEG - 1) ? v : undefined)
  const ut: MHjelp = {}
  const femti = steg(h.femti)
  if (femti !== undefined) ut.femti = femti
  const sjanse = steg(h.sjanse)
  if (sjanse !== undefined) {
    ut.sjanse = sjanse
    const bom = h.bom
    const fjernet: number[] = ut.femti === sjanse ? femtiFor(dato, sjanse) : []
    if (typeof bom === "number" && Number.isInteger(bom) && bom >= 0 && bom <= 3 && bom !== fasitFor(dato, sjanse) && !fjernet.includes(bom)) {
      ut.bom = bom
    }
  }
  return ut
}

/** The run as the page gets it: every answered step with its answer, and the current question while it runs. */
export function tilstandFor(dato: string, valg: readonly number[], hjelp: MHjelp = {}): MTilstand {
  const svar = svarFor(dato, valg, hjelp)
  const ferdig = erFerdig(svar)
  const antall = ferdig ? svar.length : svar.length + 1
  return {
    sporsmal: Array.from({ length: antall }, (_, i) => visning(dato, i, hjelp)),
    svar,
    ferdig,
    riktige: riktigeAv(svar),
    hjelp,
  }
}

/**
 * Uses a lifeline on step `steg`. Only on the step the run is on, once each a run, and a second chance only
 * before that step has been tried. Anything else changes nothing (null).
 */
export function brukHjelp(dato: string, valg: readonly number[], hjelp: MHjelp, steg: number, hvilken: Hjelpemiddel): MHjelp | null {
  if (erFerdig(svarFor(dato, valg)) || steg !== valg.length || steg >= STEG) return null
  if (hvilken === "femti") return hjelp.femti === undefined ? { ...hjelp, femti: steg } : null
  return hjelp.sjanse === undefined ? { ...hjelp, sjanse: steg } : null
}

export type Utfall =
  | { type: "svar"; valg: number[]; riktig: boolean; ferdig: boolean; riktige: number }
  /** A wrong first try under a second chance: the step stays open, with that option ruled out. */
  | { type: "bom"; hjelp: MHjelp }
  /** Not the step the run is on (skipped ahead, answered twice) or the run is already over: nothing changes. */
  | { type: "utakt" }

/**
 * Answers step `steg` with option `valg`. Only the next unanswered step of a run that is still going counts:
 * a step can't be skipped or answered twice, and a lost or won run can't go on.
 */
export function svarPa(dato: string, tidligere: readonly number[], steg: number, valg: number, hjelp: MHjelp = {}): Utfall {
  const svar = svarFor(dato, tidligere)
  if (erFerdig(svar) || steg !== tidligere.length || !Number.isInteger(valg) || valg < 0 || valg > 3) return { type: "utakt" }
  // An option 50/50 took away, or the one a second chance already ruled out, can't be chosen.
  if (hjelp.femti === steg && femtiFor(dato, steg).includes(valg)) return { type: "utakt" }
  if (hjelp.sjanse === steg && hjelp.bom === valg) return { type: "utakt" }
  if (hjelp.sjanse === steg && hjelp.bom === undefined && valg !== fasitFor(dato, steg)) return { type: "bom", hjelp: { ...hjelp, bom: valg } }
  const ny = [...tidligere, valg]
  const nySvar = svarFor(dato, ny)
  return { type: "svar", valg: ny, riktig: valg === nySvar[steg].fasit, ferdig: erFerdig(nySvar), riktige: riktigeAv(nySvar) }
}

/**
 * The practice round after a lost run: the steps above the miss, each with its right option. Null while the run is
 * still going or after the whole ladder (nothing left to practise). Never stored or counted anywhere.
 */
export function ovelseFor(dato: string, valg: readonly number[]): MOvelse[] | null {
  const svar = svarFor(dato, valg)
  if (!erFerdig(svar) || riktigeAv(svar) >= STEG) return null
  return Array.from({ length: STEG - valg.length }, (_, i) => {
    const steg = valg.length + i
    return { ...visning(dato, steg), fasit: fasitFor(dato, steg) }
  })
}

/** A finished run recomputed from the chosen options (for saving a local result later), or null if it isn't one. */
export function oppsummer(dato: string, valg: unknown): { riktige: number; forsok: number } | null {
  if (!Array.isArray(valg) || valg.length === 0 || valg.length > STEG) return null
  const lest = lesValg(dato, valg)
  if (lest.length !== valg.length) return null
  const svar = svarFor(dato, lest)
  if (!erFerdig(svar)) return null
  return { riktige: riktigeAv(svar), forsok: lest.length }
}
