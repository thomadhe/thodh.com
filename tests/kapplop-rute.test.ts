// Moves sent at the same time by a logged-in player, against an in-memory Supabase with the database's rules
// (tests/fixtures/falsk-supabase.ts). Only one of two moves built on the same state can be stored; the other must
// come back unjudged (409, `konflikt`), without the answer, or it could be asked again with the answer in hand.
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { POST as gjettelos } from "../app/(site)/spill/api/gjettelos/route"
import { POST as merEllerMindre } from "../app/(site)/spill/api/mer-eller-mindre/route"
import { POST as omriss } from "../app/(site)/spill/api/omriss/route"
import { iDagOslo } from "../features/spill/lib/dag"
import { landEtterId } from "../features/spill/lib/geografi-svar"
import { ANTALL } from "../features/spill/lib/gjettelos"
import { KATEGORIER_PER_DAG, RUNDER_PER_KATEGORI } from "../features/spill/lib/mer-eller-mindre-runder"
import { lesOktRad, verifiserResultatRad } from "../features/spill/lib/server/resultat-signatur"
import { db, post, sesjon, tomDb } from "./fixtures/falsk-supabase"

const dato = iDagOslo()
const BRUKER = "00000000-0000-4000-8000-000000000002"

async function send(rute: (r: Request) => Promise<Response>, url: string, body: Record<string, unknown>) {
  const svar = await rute(post(url, { dato, ...body }))
  return { status: svar.status, data: (await svar.json()) as Record<string, any> }
}

const lagret = (spillId: "gjettelos" | "mer-eller-mindre" | "omriss") =>
  (lesOktRad(db.spill_okter.find((r) => r.spill_id === spillId)?.data, BRUKER, spillId, dato)?.x ?? {}) as Record<string, any>

beforeEach(() => {
  tomDb()
  sesjon.userId = BRUKER
})

test("Gjetteløs: samtidige gjetninger gir fasit bare for gjetninger som ble lagret", async () => {
  for (let runde = 0; runde < 3; runde++) {
    tomDb()
    sesjon.userId = BRUKER
    const svar = await Promise.all(Array.from({ length: ANTALL }, (_, nr) => send(gjettelos, "/spill/api/gjettelos", { nr, gjett: 1 })))
    const s = lagret("gjettelos").s ?? {}
    svar.forEach((r, nr) => {
      if (r.status === 200) assert.notEqual(s[String(nr)], undefined, `spørsmål ${nr + 1} fikk fasit uten å bli lagret`)
      else {
        assert.equal(r.status, 409)
        assert.equal(r.data.konflikt, true)
        assert.equal(r.data.fasit, undefined)
        assert.equal(s[String(nr)], undefined)
      }
    })
  }
})

test("Mer eller mindre: samtidige valg gir fasit bare for valg som ble lagret", async () => {
  const totalt = KATEGORIER_PER_DAG * RUNDER_PER_KATEGORI
  for (let runde = 0; runde < 3; runde++) {
    tomDb()
    sesjon.userId = BRUKER
    const svar = await Promise.all(Array.from({ length: totalt }, (_, nr) => send(merEllerMindre, "/spill/api/mer-eller-mindre", { nr, valg: 0 })))
    const s = lagret("mer-eller-mindre").s ?? {}
    svar.forEach((r, nr) => {
      if (r.status === 200) assert.notEqual(s[String(nr)], undefined, `runde ${nr + 1} fikk fasit uten å bli lagret`)
      else {
        assert.equal(r.status, 409)
        assert.equal(r.data.fasit, undefined)
        assert.equal(r.data.verdi, undefined)
      }
    })
  }
})

test("Omriss: alle land gjettet samtidig gir ikke et verifisert resultat for et trekk som aldri ble lagret", async () => {
  const alle = [...landEtterId.keys()]
  for (let runde = 0; runde < 3; runde++) {
    tomDb()
    sesjon.userId = BRUKER
    const svar = await Promise.all(alle.map((gjett) => send(omriss, "/spill/api/omriss", { gjett })))
    const g: string[] = lagret("omriss").g ?? []
    svar.forEach((r, i) => {
      if (r.status === 200) assert.ok(g.includes(alle[i]), `${alle[i]} ble vurdert uten å bli lagret`)
      else assert.equal(r.data.riktig, undefined)
    })
    const rad = db.spill_resultater[0]
    if (rad) {
      // The stored result must match the stored guesses: the right country as guess number `forsok`.
      assert.equal(rad.forsok, g.length)
      assert.ok(verifiserResultatRad({ userId: rad.user_id, spillId: rad.spill_id, dato: rad.dato, status: rad.status, poeng: rad.poeng, forsok: rad.forsok, hintAntall: rad.hint_antall, tidSek: rad.tid_sek }, rad.signatur))
    }
  }
})

test("Gjetteløs: én gjetning om gangen går som før", async () => {
  let okt: unknown
  for (let nr = 0; nr < ANTALL; nr++) {
    const r = await send(gjettelos, "/spill/api/gjettelos", { nr, gjett: 1, ...(okt ? { okt } : {}) })
    assert.equal(r.status, 200)
    assert.equal(typeof r.data.fasit, "number")
    okt = r.data.okt
  }
  assert.equal(Object.keys(lagret("gjettelos").s).length, ANTALL)
  assert.equal(db.spill_resultater.length, 1)
})
