import assert from "node:assert/strict"
import { test } from "node:test"
import { gjettelosSporsmal } from "../features/spill/data/gjettelos"
import { gjettelosEn } from "../features/spill/data/gjettelos/en"
import { gjettelosPlan } from "../features/spill/data/gjettelos/plan"
import { gjettelosDuellBank } from "../features/spill/data/gjettelos-duell"
import { leggTilDager } from "../features/spill/lib/dag"
import { apne } from "../features/spill/lib/duell/signatur"
import {
  ANTALL,
  avvik,
  formaterPoeng,
  formaterTall,
  GJETTELOS_START,
  kategoriInfo,
  KATEGORIER,
  tolkTall,
} from "../features/spill/lib/gjettelos"
import { lesGjStatus } from "../features/spill/lib/gjettelos-duell"
import { dagensSporsmal, GJ_BANK, gjettelosDuellFasit, gjettelosDuellSporsmal, vurder } from "../features/spill/lib/server/gjettelos-logikk"

// Gjetteløs in English: every question has an English twin, and what the page and the duel send carries it.

const alle = [...gjettelosSporsmal, ...gjettelosDuellBank]

test("Gjetteløs EN: hvert spørsmål i dagsbanken (begge runder) og duellbanken har en engelsk tvilling", () => {
  const mangler: string[] = []
  for (const s of alle) {
    const en = Object.hasOwn(gjettelosEn, s.id) ? gjettelosEn[s.id] : undefined
    if (!en) {
      mangler.push(s.id)
      continue
    }
    assert.ok(en.tekst.trim(), `${s.id}: tom engelsk tekst`)
    assert.ok(en.enhet.trim(), `${s.id}: tom engelsk enhet`)
    assert.notEqual(en.tekst.trim(), s.tekst.trim(), `${s.id}: den engelske teksten er den norske`)
    if (s.aarstall) assert.equal(en.enhet, "year", `${s.id}: årstall skal ha enheten "year"`)
    if (s.info) assert.ok(en.info?.trim(), `${s.id}: mangler engelsk info`)
    else assert.equal(en.info, undefined, `${s.id}: engelsk info uten norsk info`)
    assert.ok(en.tekst.length <= 400, `${s.id}: engelsk tekst over 400 tegn`)
    assert.ok(en.enhet.length <= 60, `${s.id}: engelsk enhet over 60 tegn`)
  }
  assert.deepEqual(mangler, [], `${mangler.length} spørsmål mangler engelsk tvilling`)
})

test("Gjetteløs EN: ingen engelske tvillinger uten et norsk spørsmål", () => {
  const ider = new Set(alle.map((s) => s.id))
  const foreldrelose = Object.keys(gjettelosEn).filter((id) => !ider.has(id))
  assert.deepEqual(foreldrelose, [])
})

test("Gjetteløs EN: siden får engelsk tekst, men aldri fasit; svaret har engelsk info", () => {
  const dato = leggTilDager(GJETTELOS_START, 5)
  const sporsmal = dagensSporsmal(dato)
  for (const s of sporsmal) {
    assert.ok(s.en?.tekst && s.en.enhet, "mangler en")
    assert.deepEqual(Object.keys(s).sort(), ["aarstall", "en", "enhet", "kategori", "tekst"])
    assert.deepEqual(Object.keys(s.en).sort(), ["enhet", "tekst"])
  }
  for (let nr = 0; nr < ANTALL; nr++) {
    const f = vurder(dato, nr, 1000)
    assert.equal(!!f.info, !!f.infoEn, `${dato} ${nr}: info og infoEn følges ikke`)
  }
})

test("Gjetteløs EN: duellspørsmålene har engelsk tekst, og lesGjStatus beholder den", () => {
  const sporsmal = gjettelosDuellSporsmal("BCDF", 0, "2026-12-01")
  assert.equal(sporsmal.length, ANTALL)
  for (const s of sporsmal) assert.ok(s.en?.tekst, `${s.dato}/${s.nr} mangler en`)
  const status = lesGjStatus({ runde: 0, v: 1, fase: "sporsmal", nr: 0, sporsmal, frister: [0], fasiter: {}, deltakere: [], svar: {} })
  assert.ok(status)
  assert.deepEqual(
    status.sporsmal.map((s) => s.en),
    sporsmal.map((s) => s.en),
  )
  // A host on an older page sends no English: the status still reads, without it.
  const utenEn = sporsmal.map((s) => ({ dato: s.dato, nr: s.nr, tekst: s.tekst, enhet: s.enhet, kategori: s.kategori, aarstall: s.aarstall }))
  const gammel = lesGjStatus({ runde: 0, v: 1, fase: "sporsmal", nr: 0, sporsmal: utenEn, frister: [0], fasiter: {}, deltakere: [], svar: {} })
  assert.ok(gammel)
  assert.equal(gammel.sporsmal[0].en, undefined)
})

test("Gjetteløs EN: den signerte duellfasiten har engelsk info og holder seg under 2000 tegn", () => {
  const ref = { kode: "BCDF", runde: 0, i: 0 }
  const sjekk = (dato: string, nr: number, info: boolean) => {
    const dom = gjettelosDuellFasit({ ...ref, dato, nr })
    assert.ok(dom.j.length <= 2000, `${dato}/${nr}: ${dom.j.length} tegn`)
    const data = apne(dom)!
    assert.equal(typeof data.infoEn === "string", info, `${dato}/${nr}: infoEn`)
  }
  gjettelosDuellBank.forEach((s, nr) => sjekk(GJ_BANK, nr, !!s.info))
  // Every day of the plan (the duel also asks earlier days' questions).
  for (let d = 0; d < gjettelosPlan.length + 3; d++) {
    const dato = leggTilDager(GJETTELOS_START, d)
    for (let nr = 0; nr < ANTALL; nr++) sjekk(dato, nr, !!vurder(dato, nr, 1).info)
  }
})

test("Gjetteløs EN: tall leses og skrives på engelsk, norsk er som før", () => {
  assert.equal(tolkTall("1,500", "en"), 1500)
  assert.equal(tolkTall("1,234,567", "en"), 1234567)
  assert.equal(tolkTall("1,234.5", "en"), 1234.5)
  assert.equal(tolkTall("1.5", "en"), 1.5)
  assert.equal(tolkTall("1,5", "en"), 1.5)
  assert.equal(tolkTall("1.500.000", "en"), 1500000)
  assert.equal(tolkTall("2 500 000", "en"), 2500000)
  assert.equal(tolkTall("1.5 million", "en"), 1.5e6)
  assert.equal(tolkTall("2bn", "en"), 2e9)
  assert.equal(tolkTall("2 billion", "en"), 2e9)
  assert.equal(tolkTall("3 trillion", "en"), 3e12)
  assert.equal(tolkTall("5k", "en"), 5000)
  assert.equal(tolkTall("2 mrd", "en"), 2e9)
  assert.equal(tolkTall("6e23", "en"), 6e23)
  assert.equal(tolkTall("0", "en"), null)
  assert.equal(tolkTall("abc", "en"), null)
  // Norwegian keeps its own reading: comma is the decimal mark, a billion is 10^12.
  assert.equal(tolkTall("1,500"), 1.5)
  assert.equal(tolkTall("2 billioner"), 2e12)
  assert.equal(tolkTall("1.500"), 1500)

  assert.equal(formaterTall(2469, false, "en"), "2,469")
  assert.equal(formaterTall(5594000, false, "en"), "5.594 million")
  assert.equal(formaterTall(1.386e9, false, "en"), "1.386 billion")
  assert.equal(formaterTall(111.7e12, false, "en"), "111.7 trillion")
  assert.equal(formaterTall(1.8447e19, false, "en"), "18.45 quintillion")
  assert.equal(formaterTall(1905, true, "en"), "1905")
  assert.equal(formaterPoeng(74.6, "en"), "74.6")
  assert.equal(formaterPoeng(74.6), "74,6")
  assert.equal(formaterTall(5594000), "5,594 mill.")

  assert.equal(avvik(100, 100, false, "en"), "Spot on")
  assert.equal(avvik(320, 100, false, "en"), "3.2× too high")
  assert.equal(avvik(88, 100, false, "en"), "12% too low")
  assert.equal(avvik(1900, 1910, true, "en"), "10 years too early")
  assert.equal(avvik(1911, 1910, true, "en"), "1 year too late")
  assert.equal(avvik(1910, 1910, true, "en"), "Right year")
  assert.equal(avvik(88, 100), "12 % for lavt")
})

test("Gjetteløs EN: hver kategori har et engelsk navn", () => {
  for (const k of Object.keys(KATEGORIER)) {
    const navn = kategoriInfo(k, "en").navn
    assert.ok(navn, k)
    if (k !== "sport") assert.notEqual(navn, kategoriInfo(k).navn, k)
  }
  assert.equal(kategoriInfo("noe-nytt", "en").navn, "Noe nytt")
})

test("Gjetteløs: omfang-merket er gyldig, sjeldent, og overlever lesGjStatus", () => {
  const alle = [...gjettelosSporsmal, ...gjettelosDuellBank]
  const merket = alle.filter((s) => s.omfang)
  for (const s of merket) assert.ok(s.omfang === "verden" || s.omfang === "norge" || s.omfang === "person", s.id)
  // Only where a player could read the scale either way, so a small share of the bank.
  assert.ok(merket.length > 0 && merket.length < alle.length / 20, `${merket.length} merket`)
  assert.equal(alle.find((s) => s.id === "teknologi:google")?.omfang, "verden")
  const sporsmal = [{ dato: "2026-12-01", nr: 0, tekst: "x", enhet: "søk", kategori: "teknologi", aarstall: false, omfang: "verden" }]
  const status = lesGjStatus({ runde: 0, v: 1, fase: "sporsmal", nr: 0, sporsmal, frister: [0], fasiter: {}, deltakere: [], svar: {} })
  assert.equal(status?.sporsmal[0].omfang, "verden")
  const feil = lesGjStatus({ runde: 0, v: 1, fase: "sporsmal", nr: 0, sporsmal: [{ ...sporsmal[0], omfang: "mars" }], frister: [0], fasiter: {}, deltakere: [], svar: {} })
  assert.equal(feil?.sporsmal[0].omfang, undefined)
})
