// Anelsesløs' route against an in-memory Supabase (tests/fixtures/falsk-supabase.ts): the server counts guesses the
// way the page shows them.
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { POST } from "../app/(site)/spill/api/anelseslos/route"
import { iDagOslo } from "../features/spill/lib/dag"
import { fasit, hint } from "../features/spill/lib/server/anelseslos"
import { signerOkt } from "../features/spill/lib/server/resultat-signatur"
import { db, post, sesjon, tomDb } from "./fixtures/falsk-supabase"

const dato = iDagOslo()
/** What these tests read from the route's replies. */
type Svar = { ord?: string; avstand?: number; gjentatt?: boolean; okt?: unknown; fasit?: { ord: string; naermeste: string[] } }
const BRUKER = "00000000-0000-4000-8000-000000000003"

beforeEach(() => {
  tomDb()
  sesjon.userId = BRUKER
})

async function spill(ord: string[], innlogget: boolean) {
  sesjon.userId = innlogget ? BRUKER : null
  let okt: unknown
  const svar: Svar[] = []
  for (const o of ord) {
    const r = (await (await POST(post("/spill/api/anelseslos", { type: "gjett", dato, ord: o, ...(okt ? { okt } : {}) }))).json()) as Svar
    if (r.okt) okt = r.okt
    svar.push(r)
  }
  return svar
}

test("Anelsesløs: en bøyd form av et ord du har prøvd, teller ikke som ny gjetning", async () => {
  const svar = await spill(["cat", "cats", "houses", "house"], true)
  assert.deepEqual(
    svar.map((s) => s.ord),
    ["cat", "cat", "house", "house"],
  )
  assert.deepEqual(
    svar.map((s) => Boolean(s.gjentatt)),
    [false, true, false, true],
  )
  // The page shows two guesses (cat, houses → house); the stored session says the same.
  assert.equal(db.spill_okter[0].forsok, 2)
})

test("Anelsesløs: utlogget følger tellingen tokenet, også for bøyde former", async () => {
  const svar = await spill(["running", "run", "dog"], false)
  assert.deepEqual(
    svar.map((s) => Boolean(s.gjentatt)),
    [false, true, false],
  )
})

// The day the answer was «scissors» and «scissor» was a word of its own at #2.
const SAKSEDAGEN = "2026-12-22"

test("Anelsesløs: en økt fra før «scissor» og «scissors» ble ett ord, kan fortsatt vinnes", { skip: SAKSEDAGEN > dato }, async () => {
  sesjon.userId = null
  const okt = signerOkt({ sp: "anelseslos", d: SAKSEDAGEN, st: Date.now() - 60_000, f: 2, h: 0, x: { o: "cat scissor" } })
  const svar = (await (await POST(post("/spill/api/anelseslos", { type: "gjett", dato: SAKSEDAGEN, ord: "scissors", okt }))).json()) as Svar
  assert.equal(svar.avstand, 1)
  assert.equal(svar.ord, "scissors")
  assert.ok(!svar.gjentatt, "seieren telles, selv om den gamle formen står i økta")
  assert.equal(svar.fasit?.ord, "scissors")
  assert.ok(svar.okt)
})

test("Anelsesløs: ingen form av svaret er hint eller blant de ti nærmeste", { skip: SAKSEDAGEN > dato }, () => {
  assert.ok(!fasit(SAKSEDAGEN).naermeste.some((o) => o.startsWith("scissor")))
  const gjettet: string[] = []
  for (let i = 0, beste: number | null = null; i < 20; i++) {
    const h = hint(SAKSEDAGEN, beste, gjettet)!
    assert.ok(!h.ord.startsWith("scissor"))
    gjettet.push(h.ord)
    beste = Math.min(beste ?? h.avstand, h.avstand)
  }
})

test("Anelsesløs: et ord gjettet i en gammel form gis ikke som hint", { skip: SAKSEDAGEN > dato }, () => {
  // A page opened before the change sends the old form (trouser); the hint must not be the same word (trousers).
  const plass = 1 + fasit(SAKSEDAGEN).naermeste.length
  const forste = hint(SAKSEDAGEN, plass, [])!
  assert.notEqual(hint(SAKSEDAGEN, plass, [`${forste.ord}s`])!.ord, forste.ord)
})
