// A browser shared by two accounts: what the first one played stays with it (tests/fixtures/falsk-supabase.ts).
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { POST } from "../app/(site)/spill/api/resultater/route"
import { iDagOslo } from "../features/spill/lib/dag"
import { signerBevis, signerOkt } from "../features/spill/lib/server/resultat-signatur"
import { forgetAccountGameSessions } from "../lib/auth/client"
import { db, sesjon, tomDb } from "./fixtures/falsk-supabase"

const dato = iDagOslo()
const A = "00000000-0000-4000-8000-00000000000a"
const B = "00000000-0000-4000-8000-00000000000b"

const bevis = (u?: string) =>
  signerBevis({ sp: "omriss", d: dato, status: "vunnet", etikett: "2/6", poeng: 5, forsok: 2, hint: 0, tidSek: 40, ...(u ? { u } : {}) })

async function last(oppforinger: Record<string, unknown>[]) {
  const svar = await POST(
    new Request("http://localhost/spill/api/resultater", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost", cookie: "thodh-auth=1" },
      body: JSON.stringify({ oppforinger }),
    }),
  )
  return { status: svar.status, data: (await svar.json()) as Record<string, any> }
}

beforeEach(() => {
  tomDb()
  sesjon.userId = B
})

test("delt enhet: et resultat en annen konto spilte innlogget, lastes ikke opp til den som logger inn", async () => {
  const r = await last([{ spillId: "omriss", dato, bevis: bevis(A) }])
  assert.equal(r.status, 200)
  assert.equal(r.data.lagret, 0)
  assert.equal(db.spill_resultater.length, 0)
})

test("delt enhet: et resultat nettleseren alt har lagret på en annen konto, hoppes over", async () => {
  const r = await last([{ spillId: "omriss", dato, bevis: bevis(), eier: A }])
  assert.equal(r.data.lagret, 0)
  assert.equal(db.spill_resultater.length, 0)
})

test("delt enhet: et spill fra før innlogging lastes fortsatt opp, og svaret navngir kontoen", async () => {
  const r = await last([{ spillId: "omriss", dato, bevis: bevis() }])
  assert.equal(r.data.lagret, 1)
  assert.equal(r.data.konto, B)
  assert.equal(db.spill_resultater[0].user_id, B)
  assert.equal(db.spill_resultater[0].verifisert, false)
  // The account's own result, sent again with itself as owner, is a duplicate as before (not an error).
  const igjen = await last([{ spillId: "omriss", dato, bevis: bevis(), eier: B }])
  assert.equal(igjen.status, 200)
})

test("delt enhet: ved kontobytte glemmes økt-tokens fra en innlogget konto, ikke de fra utlogget spill", () => {
  const lager = new Map<string, string>([
    ["spill-okt:omriss:" + dato, JSON.stringify(signerOkt({ sp: "omriss", d: dato, st: 1, f: 2, h: 0, u: A, n: 3 }))],
    ["spill-okt:gjettelos:" + dato, JSON.stringify(signerOkt({ sp: "gjettelos", d: dato, st: 1, f: 1, h: 0 }))],
    ["spill-okt:stigen:" + dato, "ikke json"],
    ["spill:omriss:" + dato, "{}"],
  ])
  const storage = {
    get length() {
      return lager.size
    },
    key: (i: number) => [...lager.keys()][i] ?? null,
    getItem: (k: string) => lager.get(k) ?? null,
    removeItem: (k: string) => void lager.delete(k),
  }
  forgetAccountGameSessions(storage)
  assert.deepEqual([...lager.keys()].sort(), ["spill-okt:gjettelos:" + dato, "spill:omriss:" + dato])
})
