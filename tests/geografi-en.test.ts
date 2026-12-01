import assert from "node:assert/strict"
import { test } from "node:test"
import { hovedstadNavn, kontinentNavn, land, landNavn, omrader, sprakNavn, valutaNavn, type Kontinent } from "../features/spill/lib/geografi"
import { KONTINENT_EN, SPRAK_EN, VALUTA_EN } from "../features/spill/lib/geografi-en"
import { finnSvar, forslag } from "../features/spill/lib/geografi-svar"

// The geography games (Omriss and its bonus rounds, Canvas, Rusle, Verdens land, Hovedsteder) show English names
// in English mode. These keep every Norwegian value paired with exactly one English one.

test("every place has an English name, and a capital in English when it has a capital", () => {
  for (const o of omrader) {
    assert.ok(o.en.trim(), `${o.id} mangler en`)
    if (o.hovedstad) assert.ok(o.hovedstadEn.trim(), `${o.id} mangler hovedstadEn`)
    assert.equal(landNavn(o, "no"), o.navn)
    assert.equal(hovedstadNavn(o, "no"), o.hovedstad)
  }
})

test("English country and capital names are accepted as answers in the map quizzes", () => {
  for (const l of land) {
    assert.ok(finnSvar("land", l.en).includes(l.id), `${l.en} godtas ikke`)
    assert.ok(finnSvar("hovedsteder", l.hovedstadEn).includes(l.id), `${l.hovedstadEn} godtas ikke`)
  }
})

test("English names show up in the suggestions", () => {
  for (const o of omrader) assert.ok(forslag(o.en, 300).includes(o), `${o.en} mangler i forslagene`)
})

test("every continent has an English name", () => {
  const brukt = new Set(omrader.map((o) => o.kontinent))
  for (const k of brukt) assert.ok(KONTINENT_EN[k as Kontinent], `${k} mangler`)
  assert.equal(kontinentNavn("Sør-Amerika", "en"), "South America")
  assert.equal(kontinentNavn("Sør-Amerika", "no"), "Sør-Amerika")
})

test("every currency has one English name, and no two currencies share one", () => {
  const navnTilKode = new Map<string, string>()
  for (const o of omrader) {
    if (!o.valuta) continue
    const { navn, kode } = o.valuta
    assert.ok(VALUTA_EN[kode], `${kode} (${navn}) mangler engelsk navn`)
    // The bonus round stores the Norwegian name, so it must map to a single currency.
    assert.equal(navnTilKode.get(navn) ?? kode, kode, `${navn} brukes for to koder`)
    navnTilKode.set(navn, kode)
    assert.equal(valutaNavn(o.valuta, "no"), navn)
  }
  const engelsk = [...navnTilKode.values()].map((k) => VALUTA_EN[k])
  assert.equal(new Set(engelsk).size, engelsk.length, "to valutaer har samme engelske navn")
})

test("every language has one English name, and no two languages share one", () => {
  const alle = new Set(omrader.flatMap((o) => o.sprak))
  for (const s of alle) {
    assert.ok(SPRAK_EN[s], `${s} mangler engelsk navn`)
    assert.equal(sprakNavn(s, "no"), s)
  }
  const engelsk = [...alle].map((s) => SPRAK_EN[s])
  assert.equal(new Set(engelsk).size, engelsk.length, "to språk har samme engelske navn")
})
