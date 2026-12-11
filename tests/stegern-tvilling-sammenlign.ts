import assert from "node:assert/strict"
import { test } from "node:test"
import { stegernDager } from "../features/spill/data/stegern"
import { stegernDuellBank } from "../features/spill/data/stegern-duell"
import { brukTvillinger, engelskFor, finnAlternativ, forslagForOppgave, oppgave } from "../features/spill/lib/server/stegern-logikk"
import { provetekster } from "./stegern-tvilling"

// The slowest 6/7-stegern check, split by prompt so its parts run in parallel test files
// (stegern-fangst-tvilling-1.test.ts and -2.test.ts). Prompt n belongs to part n % DELER; together the parts check
// every prompt and every text exactly as one run did.

export const DELER = 2

const allePrompter = [...stegernDager.flatMap((d) => [...d.sporsmal, d.finale]), ...stegernDuellBank]

export function tvillingTest(del: number) {
  test(`6/7-stegern: norsk spill gir de samme svarene med og uten de engelske tvillingene (del ${del + 1} av ${DELER})`, () => {
    // Every Norwegian name, every English name of the twin, and typos and inflections of a spread of both.
    const tekster = allePrompter.map((s) => provetekster(s, engelskFor(s), 2))
    assert.ok(tekster.flat().length > 200_000, String(tekster.flat().length))
    const mine = allePrompter.flatMap((_, n) => (n % DELER === del ? [n] : []))
    const kjor = () =>
      mine.map((n) => {
        const o = oppgave(allePrompter[n])
        // Suggestions ("Mente du") on every seventh text, which keeps the run short.
        return tekster[n].map((t, k) => (k % 7 === 0 ? `${finnAlternativ(o, t)}|${forslagForOppgave(o, t).join("/")}` : finnAlternativ(o, t)))
      })
    // With the twins, the English side of every prompt (not only this part's) is built first, so anything it could
    // share is in place.
    for (const s of allePrompter) finnAlternativ(oppgave(s, "en"), "qqq zzz")
    assert.ok(engelskFor(allePrompter[0]))
    const med = kjor()
    let uten: ReturnType<typeof kjor>
    try {
      brukTvillinger(false)
      assert.equal(engelskFor(allePrompter[0]), undefined)
      uten = kjor()
    } finally {
      brukTvillinger(true)
    }
    const feil: string[] = []
    med.forEach((liste, i) => {
      const n = mine[i]
      liste.forEach((r, k) => {
        if (r !== uten[i][k] && feil.length < 20) feil.push(`${allePrompter[n].tekst}: «${tekster[n][k]}» ${r} mot ${uten[i][k]}`)
      })
    })
    assert.deepEqual(feil, [])
  })
}
