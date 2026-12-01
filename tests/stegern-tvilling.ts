import type { EnSp } from "../features/spill/data/stegern/en-typer"
import type { StegernSporsmal } from "../features/spill/data/stegern/typer"
import { byggOppgave, finnAlternativ, normaliser } from "../features/spill/lib/server/stegern-logikk"

// Shared check for the English twins of 6/7-stegern (data/stegern/en-typer.ts), used by the day and duel bank tests.

/**
 * One prompt's English twin fits it: an English prompt, every `alias` key is the first alias of an answer in the
 * Norwegian list, every English name finds its own answer (never another answer of the prompt), and every English
 * look-alike is rejected. Returns what is wrong, so a test can list every problem at once.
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

  const norsk = byggOppgave(s, { en: null })
  const kilder = new Set(norsk.alternativer.filter((a) => !a.geo && !a.ekstra).map((a) => a.kilde))
  for (const [k, v] of Object.entries(e.alias ?? {})) {
    krev(kilder.has(k), `${hvor}: alias-nøkkelen «${k}» er ikke første alias i noe norsk svar`)
    krev(v.split("/").every((n) => n.trim()), `${hvor}: tomt engelsk navn for «${k}»`)
    // "|" separates tiers in `svar`; inside an alias it is a typo. (A comma is fine there: "Monsters, Inc.")
    krev(!v.includes("|"), `${hvor}: | i aliaset for «${k}»: ${v}`)
  }

  let o: ReturnType<typeof byggOppgave>
  try {
    o = byggOppgave(s, { en: e })
  } catch (x) {
    return [...feil, `${hvor}: ${(x as Error).message}`]
  }
  for (const [i, a] of o.alternativer.entries()) {
    for (const n of a.enNavn ?? []) {
      // A country on a starting-letter list is only found by its names with that letter.
      if (a.kunEn && o.enForbokstav && !o.enIndeks.has(normaliser(n))) continue
      const j = finnAlternativ(o, n)
      // An English-only answer may repeat one of the Norwegian list ("grr", "Iceland"); it then counts as that one.
      // A name the open-data extras already hold ("nutmeg") keeps that extra, as it does for Norwegian players.
      const samme = j !== null && (j === i || (a.kunEn && !o.alternativer[j].kunEn) || o.alternativer[j].ekstra || normaliser(o.alternativer[j].vis) === normaliser(a.vis))
      krev(samme, `${hvor}: «${n}» (for ${a.vis}) gir ${j === null ? "ingenting" : o.alternativer[j].vis}`)
    }
  }
  for (const n of (e.nei ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const j = finnAlternativ(o, n)
    krev(j === null, `${hvor}: nei-ordet «${n}» godtas som ${j === null ? "" : o.alternativer[j].vis}`)
  }
  return feil
}
