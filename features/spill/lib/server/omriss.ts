import "server-only"

import former from "../../data/geografi/former.json"
import kart from "../../data/geografi/kart.json"
import { dagNummer, iRotasjon } from "../dag"
import { land, omrader, type Omrade } from "../geografi"
import { omrissNokkel } from "../geografi-svar"
import { forvrengForm } from "../omriss-form"

const formKart = former as Record<string, string>
// Microstates and tiny islands are shown as dots on the map; their outlines are too hard to recognise.
const smaa = new Set(Object.keys((kart as { punkter: Record<string, unknown> }).punkter))
const brukbar = (o: Omrade) => Boolean(formKart[o.id]) && !smaa.has(o.id) && !o.liten

/** Territories (Greenland, Puerto Rico, …) join the daily pool from this date; earlier days stay as they were. */
export const TERRITORIER_FRA = "2026-10-31"
const bareLand = land.filter(brukbar)
const medTerritorier = omrader.filter(brukbar)

/** The daily answer pool for a date (also used by Canvas). */
export function dagensPulje(dato: string): Omrade[] {
  return dato >= TERRITORIER_FRA ? medTerritorier : bareLand
}

/** Practice pools: all 197 states, or the territories too. Tiny ones are in as well; it is only practice. */
const OVELSE = {
  land: land.filter((o) => formKart[o.id]),
  alle: omrader.filter((o) => formKart[o.id]),
}
export type OvelsesUtvalg = keyof typeof OVELSE
export const erOvelsesUtvalg = (u: unknown): u is OvelsesUtvalg => u === "land" || u === "alle"

/** A batch of random outlines for practice (answers included; nothing to hide there). */
export function ovelsesformer(antall: number, utvalg: OvelsesUtvalg) {
  const pulje = OVELSE[utvalg]
  const valgt = new Set<string>()
  while (valgt.size < Math.min(antall, pulje.length)) valgt.add(pulje[Math.floor(Math.random() * pulje.length)].id)
  return [...valgt].map((id) => ({ id, form: formKart[id] }))
}

/** Today's answer and whether it is a sovereign state (the answer stays on the server). */
export function dagensOmriss(dato: string) {
  const l = iRotasjon(dagensPulje(dato), dagNummer(dato), "omriss")
  return { id: l.id, suveren: l.suveren, nokkel: omrissNokkel(l.id, dato) }
}

/**
 * The outline for the daily page. Practice, the bonus round and the repository have the exact paths, so the page
 * gets a randomly altered copy that looks the same but cannot be matched against them by comparing text.
 */
export function dagensOmrissForm(dato: string) {
  return forvrengForm(formKart[dagensOmriss(dato).id])
}
