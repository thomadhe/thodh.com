import assert from "node:assert/strict"
import { test } from "node:test"
import { gjettelosSporsmal } from "../features/spill/data/gjettelos"
import { gjettelosDuellBank } from "../features/spill/data/gjettelos-duell"
import { gjettelosPlan } from "../features/spill/data/gjettelos/plan"
import { dagNummer, iDagOslo, leggTilDager } from "../features/spill/lib/dag"
import { AARSTALL_REFERANSE, erKjentKategori, GJETTELOS_START, poengFor } from "../features/spill/lib/gjettelos"
import { erRepris } from "../features/spill/lib/server/gjettelos-logikk"

/** Days of new questions the plan must always have left after today, so a refill is made in good time. */
const MIN_DAGER_IGJEN = 30

/** Lower case, letters and digits only, so that punctuation and spacing cannot hide a repeat. */
const normaliser = (tekst: string) => tekst.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()

/** FNV-1a, enough to notice that a day in the plan has changed. */
function fnv(tekst: string) {
  let h = 2166136261
  for (let i = 0; i < tekst.length; i++) h = Math.imul(h ^ tekst.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16)
}

test(`Gjetteløs: planen har minst ${MIN_DAGER_IGJEN} dager med nye spørsmål igjen etter i dag`, () => {
  const iDag = iDagOslo()
  const spilt = dagNummer(iDag) - dagNummer(GJETTELOS_START) + 1
  const igjen = gjettelosPlan.length - Math.max(spilt, 0)
  const sisteNye = leggTilDager(GJETTELOS_START, gjettelosPlan.length - 1)
  assert.ok(
    igjen >= MIN_DAGER_IGJEN,
    `Bare ${igjen} dager igjen (siste nye dag er ${sisteNye}, deretter gjentas planen). Skriv nye spørsmål og kjør ` +
      "node scripts/spill/lag-gjettelos-plan.mjs.",
  )
})

test("Gjetteløs: planen gjentar seg ikke før etter 1. september 2027", () => {
  assert.equal(erRepris("2027-09-01"), false)
  assert.ok(leggTilDager(GJETTELOS_START, gjettelosPlan.length - 1) >= "2027-09-01")
})

test("Gjetteløs: de 96 første dagene i planen er som før utvidelsen", () => {
  // The plan before the spring 2027 extension, frozen: played days must never change.
  assert.equal(fnv(JSON.stringify(gjettelosPlan.slice(0, 96))), "49f15452")
})

test("Gjetteløs: hver dag i planen er unik og bruker spørsmål som finnes i banken", () => {
  const ider = new Set(gjettelosSporsmal.map((s) => s.id))
  const brukt = new Set<string>()
  for (const [i, dag] of gjettelosPlan.entries()) {
    for (const id of dag) {
      assert.ok(ider.has(id), `dag ${i}: ukjent id ${id}`)
      assert.ok(!brukt.has(id), `dag ${i}: ${id} er brukt før`)
      brukt.add(id)
    }
  }
})

test("Gjetteløs: dagsbanken har unike id-er og ingen spørsmålstekst gjentas, heller ikke fra duellbanken", () => {
  const duellTekster = new Set(gjettelosDuellBank.map((s) => normaliser(s.tekst)))
  const duellIder = new Set(gjettelosDuellBank.map((s) => s.id))
  const ider = new Set<string>()
  const tekster = new Set<string>()
  for (const s of gjettelosSporsmal) {
    assert.ok(!ider.has(s.id), `dobbel id ${s.id}`)
    ider.add(s.id)
    assert.match(s.id, /^[a-z]+:[a-z0-9-]+$/, s.id)
    assert.ok(s.id.startsWith(`${s.kategori}:`), `${s.id} har feil kategori`)
    assert.ok(!duellIder.has(s.id), `${s.id} finnes i duellbanken`)
    const t = normaliser(s.tekst)
    assert.ok(!tekster.has(t), `${s.id} er dobbelt: ${s.tekst}`)
    assert.ok(!duellTekster.has(t), `${s.id} finnes i duellbanken: ${s.tekst}`)
    tekster.add(t)
  }
})

test("Gjetteløs: hvert spørsmål i dagsbanken er velformet, har positiv fasit, kilde og gyldig kategori", () => {
  for (const s of gjettelosSporsmal) {
    assert.ok(erKjentKategori(s.kategori), `${s.id}: ukjent kategori ${s.kategori}`)
    assert.ok(s.stil === "anslag" || s.stil === "fakta", s.id)
    assert.ok([1, 2, 3].includes(s.vansk), s.id)
    assert.ok(s.tekst.endsWith("?"), s.id)
    assert.ok(s.enhet.trim().length > 0, `${s.id} mangler enhet`)
    assert.ok(Number.isFinite(s.fasit) && s.fasit > 0, `${s.id}: fasit ${s.fasit}`)
    assert.ok(s.kilde.trim().length > 0, `${s.id} mangler kilde`)
    assert.ok(s.per === undefined || /\d{4}/.test(s.per), `${s.id}: per ${s.per}`)
    assert.ok(s.info === undefined || s.info.trim().length > 0, `${s.id}: tom info`)
    assert.equal(poengFor(s.fasit, s.fasit, s.aarstall), 100, s.id)
    if (s.aarstall) assert.ok(Number.isInteger(s.fasit) && s.fasit < AARSTALL_REFERANSE, `${s.id}: årstall ${s.fasit}`)
  }
})
