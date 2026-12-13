// 6/7-Stegern's route, called as the page and as a cheater would, against an in-memory Supabase
// (tests/fixtures/falsk-supabase.ts).
import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { POST } from "../app/(site)/spill/api/67-stegern/route"
import { iDagOslo } from "../features/spill/lib/dag"
import { erIkkeOrd, kvittering, normaliser, sjetteNr, vurderSvar } from "../features/spill/lib/server/stegern"
import { MAKS_BOM } from "../features/spill/lib/stegern"
import { lesOktRad, signerOktRad } from "../features/spill/lib/server/resultat-signatur"
import { db, post, sesjon, tomDb } from "./fixtures/falsk-supabase"

const dato = iDagOslo()
const BRUKER = "00000000-0000-4000-8000-000000000001"

async function send(body: Record<string, unknown>) {
  const svar = await POST(post("/spill/api/67-stegern", { dato, ...body }))
  return { status: svar.status, data: (await svar.json()) as Record<string, any> }
}

const lagretOkt = () => lesOktRad(db.spill_okter[0]?.data, BRUKER, "67-stegern", dato)?.x as Record<string, any> | undefined

beforeEach(() => {
  tomDb()
  sesjon.userId = BRUKER
})

test("6/7-Stegern: et nytt svar på et besvart spørsmål gir ingen kvittering, og en rettelse godtar bare det første svaret", async () => {
  // A miss first (a non-word, sent as when the clock ran out so it counts).
  const forste = await send({ type: "svar", nr: 0, svar: "qxzv", tidUte: true })
  assert.equal(forste.status, 200)
  assert.equal(forste.data.nivaa, 0)
  const dm = lagretOkt()?.dm?.["0"]
  assert.equal(typeof dm, "number")
  const sjelden: string = forste.data.sjeldneste[0]
  assert.ok(sjelden, "svaret har med de sjeldneste svarene")

  // The rarest answer, sent again for the same prompt: judged, but no receipt and no new jump.
  const andre = await send({ type: "svar", nr: 0, svar: sjelden, okt: forste.data.okt })
  assert.equal(andre.status, 200)
  assert.equal(andre.data.kvittering, undefined, "et nytt svar gir ingen kvittering")
  assert.equal(lagretOkt()?.dm?.["0"], dm)

  // Even with a valid receipt for that text (as from before this fix), a correction only judges the first answer.
  const rettelse = await send({ type: "rettelse", svar: [{ nr: 0, svar: sjelden, kvittering: kvittering(dato, 0, sjelden) }], okt: forste.data.okt })
  assert.equal(rettelse.status, 200)
  assert.deepEqual(rettelse.data.endret, [])
  assert.equal(lagretOkt()?.dm?.["0"], dm)
})

test("6/7-Stegern: en økt fra før de første svarene ble lagret, rettes fortsatt med kvitteringen alene", async () => {
  const forste = await send({ type: "svar", nr: 0, svar: "qxzv", tidUte: true })
  const dm = lagretOkt()?.dm?.["0"]
  const riktig: string = forste.data.sjeldneste[0]
  // The stored row as a session from before `t` existed: the same state, without the first answers.
  const rad = lesOktRad(db.spill_okter[0].data, BRUKER, "67-stegern", dato)!
  const { v: _v, t: _t, ...payload } = rad
  const { t: _forste, ...x } = rad.x as Record<string, unknown>
  db.spill_okter[0].data = signerOktRad({ ...payload, x })
  // The answer the lists now accept, with its receipt (as when an answer was added after the day was played).
  const rettelse = await send({ type: "rettelse", svar: [{ nr: 0, svar: riktig, kvittering: kvittering(dato, 0, riktig) }] })
  assert.equal(rettelse.status, 200)
  assert.equal(rettelse.data.endret.length, 1, "rettelsen går gjennom")
  assert.notEqual(lagretOkt()?.dm?.["0"], dm)
})

test("6/7-Stegern: det første svaret, sendt på nytt, får kvitteringen sin tilbake og kan rettes", async () => {
  const forste = await send({ type: "svar", nr: 1, svar: "Kjøttkaker", tidUte: true })
  assert.ok(forste.data.kvittering)
  const igjen = await send({ type: "svar", nr: 1, svar: "kjøttkaker", okt: forste.data.okt })
  assert.equal(igjen.data.kvittering, forste.data.kvittering)
  // The same text is accepted by a correction (here nothing changes, since the lists are the same).
  const rettelse = await send({ type: "rettelse", svar: [{ nr: 1, svar: "Kjøttkaker", kvittering: forste.data.kvittering }], okt: forste.data.okt })
  assert.equal(rettelse.status, 200)
  assert.deepEqual(rettelse.data.endret, [])
})

test("6/7-Stegern: et nytt forsøk på spørsmål 6 etter et feil første svar gir ingen finalebillett", async () => {
  let okt: unknown
  const kvitteringer: string[] = []
  for (let nr = 0; nr < 5; nr++) {
    const r = await send({ type: "svar", nr, svar: "qxzv", tidUte: true, ...(okt ? { okt } : {}) })
    assert.equal(r.status, 200)
    okt = r.data.okt
    kvitteringer.push(r.data.kvittering)
  }
  const nr = sjetteNr(dato) - 1
  const sjette = { type: "gjenta", tidligere: "qxzv", kvittering: kvitteringer[nr] }
  // Tab A misses; tab B, still on the same token, answers right.
  const a = await send({ ...sjette, svar: "banan", okt })
  assert.equal(a.data.riktig, false)
  const b = await send({ ...sjette, svar: "qxzv", okt })
  assert.equal(b.status, 200)
  assert.equal(b.data.riktig, false)
  assert.equal(b.data.billett, undefined)
  assert.equal(b.data.finale, undefined)
  assert.equal(lagretOkt()?.gjenta, false)
})

/** A real word that is no answer to prompt `nr` today. */
async function bomOrd(nr: number) {
  for (const w of ["kanskje", "dessverre", "hvorfor", "altså", "imidlertid", "nettopp"]) {
    if ((await vurderSvar(dato, nr, w)).nivaa === 0 && !(await erIkkeOrd(w))) return w
  }
  throw new Error("fant ikke noe bom-ord")
}

test("6/7-Stegern: et ekte ord som ikke står på lista, gir nytt forsøk uten svarlister, og etter MAKS_BOM teller det", async () => {
  const ord = await bomOrd(0)
  let okt: unknown
  for (let i = 1; i <= MAKS_BOM; i++) {
    const r = await send({ type: "svar", nr: 0, svar: ord, ...(okt ? { okt } : {}) })
    assert.equal(r.status, 200)
    assert.deepEqual(Object.keys(r.data).sort(), ["bom", "igjen", "okt"], "ingen lister eller kvittering ved bom")
    assert.equal(r.data.igjen, MAKS_BOM - i)
    assert.equal(lagretOkt()?.dm?.["0"], undefined, "bommen er ikke lagret som svar")
    okt = r.data.okt
  }
  const teller = await send({ type: "svar", nr: 0, svar: ord, okt })
  assert.equal(teller.data.nivaa, 0)
  assert.ok(teller.data.kvittering)
  assert.equal(typeof lagretOkt()?.dm?.["0"], "number")
})

test("6/7-Stegern: et riktig svar etter en bom teller som første svar, og tomt felt eller tiden ute teller med en gang", async () => {
  const ord = await bomOrd(1)
  const bom = await send({ type: "svar", nr: 1, svar: ord })
  assert.equal(bom.data.bom, true)
  const riktig: string = (await vurderSvar(dato, 1, ord)).vanligste[0]
  const r = await send({ type: "svar", nr: 1, svar: riktig, okt: bom.data.okt })
  assert.ok(r.data.nivaa > 0)
  assert.equal(r.data.kvittering, kvittering(dato, 1, riktig))
  assert.equal(lagretOkt()?.t?.["1"], normaliser(riktig))

  const tomt = await send({ type: "svar", nr: 2, svar: "", okt: r.data.okt })
  assert.equal(tomt.data.nivaa, 0)
  assert.equal(typeof lagretOkt()?.dm?.["2"], "number")

  const ute = await send({ type: "svar", nr: 3, svar: await bomOrd(3), tidUte: true, okt: tomt.data.okt })
  assert.equal(ute.data.nivaa, 0)
  assert.equal(typeof lagretOkt()?.dm?.["3"], "number")
})
