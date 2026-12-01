import type { EnSp } from "../features/spill/data/stegern/en-typer"
import type { StegernSporsmal } from "../features/spill/data/stegern/typer"
import { omrader } from "../features/spill/lib/geografi"
import { byggOppgave, finnAlternativ, normaliser } from "../features/spill/lib/server/stegern-logikk"

// Shared checks for the English twins of 6/7-stegern (data/stegern/en-typer.ts), used by the day and duel bank tests.

/**
 * One prompt's English twin fits it: an English prompt, every `alias` key is the first alias of an answer in the
 * Norwegian list, every English name finds its own answer in an English game (never another answer of the prompt),
 * and every English look-alike is rejected there. Returns what is wrong, so a test can list every problem at once.
 */
export function sjekkTvilling(s: StegernSporsmal, e: EnSp | undefined, hvor: string): string[] {
  hvor = `${hvor} (${s.tekst})`
  if (!e) return [`${hvor}: mangler engelsk tvilling`]
  const feil: string[] = []
  const krev = (ok: unknown, melding: string) => {
    if (!ok) feil.push(melding)
  }
  krev(e.tekst.trim().length > 0 && e.tekst !== s.tekst, `${hvor}: engelsk tekst mangler`)
  krev(!/^\s*Nevn\b/i.test(e.tekst), `${hvor}: «${e.tekst}» er ikke oversatt`)

  const norsk = byggOppgave(s)
  const kilder = new Set(norsk.alternativer.filter((a) => !a.geo && !a.ekstra).map((a) => a.kilde))
  for (const [k, v] of Object.entries(e.alias ?? {})) {
    krev(kilder.has(k), `${hvor}: alias-nøkkelen «${k}» er ikke første alias i noe norsk svar`)
    krev(v.split("/").every((n) => n.trim()), `${hvor}: tomt engelsk navn for «${k}»`)
    // "|" separates tiers in `svar`; inside an alias it is a typo. (A comma is fine there: "Monsters, Inc.")
    krev(!v.includes("|"), `${hvor}: | i aliaset for «${k}»: ${v}`)
  }

  let o: ReturnType<typeof byggOppgave>
  try {
    o = byggOppgave(s, { sprak: "en", en: e })
  } catch (x) {
    return [...feil, `${hvor}: ${(x as Error).message}`]
  }
  // Every English alias finds the answer it belongs to.
  for (const [k, v] of Object.entries(e.alias ?? {})) {
    if (e.svar) break
    for (const n of v.split("/").map((x) => x.trim()).filter(Boolean)) {
      const j = finnAlternativ(o, n)
      const a = j === null ? null : o.alternativer[j]
      // A name the open-data extras or an answer's own name already holds counts as that one, as in Norwegian.
      krev(a && (a.kilde === k || a.ekstra || normaliser(a.vis) === normaliser(k)), `${hvor}: «${n}» (for ${k}) gir ${a ? a.vis : "ingenting"}`)
    }
  }
  // Every name of the twin's own list finds its own answer (or one that shows the same).
  if (e.svar) {
    for (const [i, a] of o.alternativer.entries()) {
      for (const k of a.nokler) {
        const j = finnAlternativ(o, k)
        krev(j !== null && (j === i || normaliser(o.alternativer[j].vis) === normaliser(a.vis)), `${hvor}: «${k}» (for ${a.vis}) gir ${j === null ? "ingenting" : o.alternativer[j].vis}`)
      }
    }
  }
  for (const n of (e.nei ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const j = finnAlternativ(o, n)
    krev(j === null, `${hvor}: nei-ordet «${n}» godtas som ${j === null ? "" : o.alternativer[j].vis}`)
  }
  return feil
}

const omradeEtterId = new Map(omrader.map((o) => [o.id, o]))

/** The Norwegian names of a prompt's answers as written in `svar`, country tokens by every name the data has. */
export function norskeNavn(s: StegernSporsmal): string[] {
  const ut: string[] = []
  for (const token of s.svar.split(/[|,]/).map((t) => t.trim()).filter(Boolean)) {
    if (token.startsWith("@")) continue
    const [forste, ...ekstra] = token.split("/").map((t) => t.trim())
    const o = /^[#$][A-Z]{2}$/.test(forste) ? omradeEtterId.get(forste.slice(1)) : undefined
    if (o && forste[0] === "#") ut.push(o.navn, o.en, ...o.svar)
    else if (o) ut.push(o.hovedstad, o.hovedstadEn, ...o.hovedstadSvar)
    else ut.push(forste)
    ut.push(...ekstra)
  }
  return ut.filter(Boolean)
}

/** Every English name in a twin: aliases, its own list (country tokens left out) and its look-alikes. */
export function engelskeNavn(e: EnSp | undefined): string[] {
  if (!e) return []
  const ut = Object.values(e.alias ?? {}).flatMap((v) => v.split("/"))
  for (const token of (e.svar ?? "").split(/[|,]/).map((t) => t.trim())) if (token && !/^[@#$]/.test(token)) ut.push(...token.split("/"))
  ut.push(...(e.nei ?? "").split(","))
  return ut.map((t) => t.trim()).filter(Boolean)
}

/** Near misses of a name: typos, Norwegian inflections and articles, as players type them. */
export function varianter(n: string): string[] {
  const ut = [n.slice(0, -1), `${n}er`, `${n}en`, `${n}et`, `${n}ene`, `${n}s`, `${n}a`, `en ${n}`, `the ${n}`, n.toUpperCase()]
  if (n.length > 3) ut.push(n[0] + n[2] + n[1] + n.slice(3), n.slice(0, 3) + n.slice(2), n.slice(0, -2) + n.slice(-1))
  const v = n.search(/[aeiouyæøå]/i)
  if (v >= 0) ut.push(n.slice(0, v) + (n[v].toLowerCase() === "e" ? "a" : "e") + n.slice(v + 1))
  return ut.filter((x) => x.trim())
}

/**
 * Texts to try on a prompt: every Norwegian name (and every shown answer, for the filled-in lists), every English
 * name of the twin, and near misses of a spread of both (`maks` names from each).
 */
export function provetekster(s: StegernSporsmal, e: EnSp | undefined, maks = 6): string[] {
  const norske = [...new Set([...norskeNavn(s), ...byggOppgave(s).alternativer.map((a) => a.vis)])]
  const engelske = [...new Set(engelskeNavn(e))]
  const utvalg = (l: string[]) => l.filter((_, i) => i % Math.max(1, Math.ceil(l.length / maks)) === 0)
  return [...new Set([...norske, ...engelske, ...utvalg(norske).flatMap(varianter), ...utvalg(engelske).flatMap(varianter)])]
}
