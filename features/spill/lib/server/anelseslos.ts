import "server-only"

import { dagNummer, iRotasjon } from "../dag"
import { gjettMot, lastModell, normaliser, ordIndeks, rangering, tiNaermeste, velgHint, type GjettSvar } from "./anelseslos-logikk"
import { hemmeligeOrd } from "./hemmelige-ord"

// The word model, the ranking and the look-alike demotion live in ./anelseslos-logikk.ts; this file only knows
// which word is secret on which day.
export { normaliser, type GjettSvar }

function hemmeligIndeks(dato: string) {
  const m = lastModell()
  const ord = iRotasjon(hemmeligeOrd, dagNummer(dato), "anelseslos")
  // The day's word may be a form that same-words.tsv has made part of another word; then that word is the answer.
  const i = ordIndeks(m, ord)
  if (i === undefined) throw new Error(`Anelsesløs: "${ord}" mangler i ordlisten`)
  return i
}

export function gjett(dato: string, input: string): GjettSvar {
  return gjettMot(hemmeligIndeks(dato), input)
}

/** A hint word and its place, or null when no everyday word is left (see `velgHint`). */
export function hint(dato: string, beste: number | null, gjettet: string[]) {
  const m = lastModell()
  const r = rangering(hemmeligIndeks(dato))
  // Compared as places in the list, not as text: a page opened before two forms became one word still sends the old form.
  const avstand = velgHint(r, beste, new Set(gjettet.map((g) => ordIndeks(m, normaliser(g)))))
  return avstand === null ? null : { ord: m.ord[r.rekkefolge[avstand - 1]], avstand }
}

export function fasit(dato: string) {
  const m = lastModell()
  const r = rangering(hemmeligIndeks(dato))
  return { ord: m.ord[r.hemmelig], naermeste: tiNaermeste(m, r) }
}

export function antallOrd() {
  return lastModell().ord.length
}
