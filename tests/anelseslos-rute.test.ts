// Anelsesløs' route against an in-memory Supabase (tests/fixtures/falsk-supabase.ts): the server counts guesses the
// way the page shows them.
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { POST } from "../app/(site)/spill/api/anelseslos/route"
import { iDagOslo } from "../features/spill/lib/dag"
import { db, post, sesjon, tomDb } from "./fixtures/falsk-supabase"

const dato = iDagOslo()
const BRUKER = "00000000-0000-4000-8000-000000000003"

beforeEach(() => {
  tomDb()
  sesjon.userId = BRUKER
})

async function spill(ord: string[], innlogget: boolean) {
  sesjon.userId = innlogget ? BRUKER : null
  let okt: unknown
  const svar: Record<string, any>[] = []
  for (const o of ord) {
    const r = (await (await POST(post("/spill/api/anelseslos", { type: "gjett", dato, ord: o, ...(okt ? { okt } : {}) }))).json()) as Record<string, any>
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
