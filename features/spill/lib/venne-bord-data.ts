// The pure half of venne-bord.ts: what a host announces to their friends, read safely, and how it is shown.

import { erGyldigKode } from "./duell/rom"
import { duellRomLenke, spillNavn, type DuellModus, type SosialSprak } from "./sosial"

export type VertSpill = "poker" | "67-stegern" | "gjettelos"

export type VenneBord = {
  brukerId: string
  navn: string
  spillId: VertSpill
  kode: string
  modus: DuellModus
  antall: number
  bareVenner: boolean
  /** User ids the host invited. */
  inviterte: string[]
}

export const vertKanal = (brukerId: string) => `spill-vert:${brukerId}`

const SPILL: readonly VertSpill[] = ["poker", "67-stegern", "gjettelos"]

/** Placeholder name when the host sent none (shown as "A friend" in English). */
const UKJENT_NAVN = "En venn"

/** Reads a host's presence (from someone else's browser, so anything may be in it). */
export function lesVenneBord(brukerId: string, x: unknown): VenneBord | null {
  if (typeof x !== "object" || x === null) return null
  const m = x as Record<string, unknown>
  if (typeof m.spillId !== "string" || !SPILL.includes(m.spillId as VertSpill) || !erGyldigKode(m.kode)) return null
  const navn = typeof m.navn === "string" ? m.navn.slice(0, 24) : ""
  const antall = typeof m.antall === "number" && Number.isInteger(m.antall) ? Math.max(1, Math.min(8, m.antall)) : 1
  const inviterte = Array.isArray(m.inviterte) ? m.inviterte.filter((i): i is string => typeof i === "string").slice(0, 40) : []
  return {
    brukerId,
    navn: navn || UKJENT_NAVN,
    spillId: m.spillId as VertSpill,
    kode: m.kode,
    modus: m.modus === "pistol" ? "pistol" : "runder",
    antall,
    bareVenner: m.bareVenner === true,
    inviterte,
  }
}

/** "Thomas sitter ved et pokerbord", "Thomas har en Gjetteløs-duell" (or the English twin). */
export function venneBordTekst(b: Pick<VenneBord, "navn" | "spillId" | "modus">, sprak: SosialSprak = "no") {
  if (sprak === "en") {
    const navn = b.navn === UKJENT_NAVN ? "A friend" : b.navn
    if (b.spillId === "poker") return `${navn} is at a poker table`
    if (b.spillId === "gjettelos") return `${navn} is hosting a ${spillNavn("gjettelos", "en")} duel`
    return `${navn} is hosting a ${b.modus === "pistol" ? "Starter Pistol" : "6/7-Stegern"} duel`
  }
  if (b.spillId === "poker") return `${b.navn} sitter ved et pokerbord`
  if (b.spillId === "gjettelos") return `${b.navn} har en Gjetteløs-duell`
  return `${b.navn} har en ${b.modus === "pistol" ? "Startpistolen" : "6/7-Stegern"}-duell`
}

export function venneBordLenke(b: Pick<VenneBord, "spillId" | "kode" | "modus">) {
  return b.spillId === "poker" ? `/spill/poker/${b.kode}` : duellRomLenke(b.spillId, b.kode, b.modus)
}

