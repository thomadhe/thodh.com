// Omriss on two devices, against an in-memory Supabase (tests/fixtures/falsk-supabase.ts).
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { POST } from "../app/(site)/spill/api/omriss/route"
import { iDagOslo } from "../features/spill/lib/dag"
import { landEtterId } from "../features/spill/lib/geografi-svar"
import { dagensOmriss } from "../features/spill/lib/server/omriss"
import { db, post, sesjon, tomDb } from "./fixtures/falsk-supabase"

const dato = iDagOslo()
const BRUKER = "00000000-0000-4000-8000-000000000004"
const fasit = dagensOmriss(dato).id
const bom = [...landEtterId.keys()].filter((id) => id !== fasit)

/** One device: its own token, as the page keeps it. */
function enhet() {
  let okt: unknown
  return async (gjett: string) => {
    const svar = await POST(post("/spill/api/omriss", { dato, gjett, ...(okt ? { okt } : {}) }))
    const data = (await svar.json()) as Record<string, any>
    if (data.okt) okt = data.okt
    return { status: svar.status, data }
  }
}

beforeEach(() => {
  tomDb()
  sesjon.userId = BRUKER
})

test("Omriss: etter en runde som er ferdig på en annen enhet, blir gjetninger vurdert som øving («Spill likevel»)", async () => {
  const a = enhet()
  for (let i = 0; i < 6; i++) await a(bom[i])
  assert.equal(db.spill_resultater.length, 1)
  assert.equal(db.spill_resultater[0].status, "tapt")

  const b = enhet()
  const forbi = await b(bom[10])
  assert.equal(forbi.status, 200)
  assert.equal(forbi.data.ovelse, true)
  assert.equal(forbi.data.riktig, false)
  assert.equal(typeof forbi.data.naerhetPct, "number")
  const riktig = await b(fasit)
  assert.equal(riktig.status, 200)
  assert.equal(riktig.data.riktig, true)
  assert.equal(riktig.data.fasitId, fasit)
  // Practice changes nothing stored.
  assert.equal(db.spill_resultater.length, 1)
  assert.equal(db.spill_resultater[0].status, "tapt")
})

test("Omriss: midt i en runde på to enheter følger svaret serverens telling", async () => {
  const a = enhet()
  for (let i = 0; i < 3; i++) await a(bom[i])
  const b = enhet()
  const forste = await b(bom[3])
  assert.equal(forste.data.forsok, 4)
  assert.equal(forste.data.ferdig, false)
  await b(bom[4])
  const siste = await b(bom[5])
  // The round ends on the server at B's third guess, and B is told so, with the answer.
  assert.equal(siste.data.forsok, 6)
  assert.equal(siste.data.ferdig, true)
  assert.equal(siste.data.fasitId, fasit)
  assert.equal(db.spill_resultater[0].forsok, 6)
})
