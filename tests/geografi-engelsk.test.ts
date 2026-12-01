import assert from "node:assert/strict"
import { test } from "node:test"
import attraksjoner from "../features/spill/data/geografi/attraksjoner.json"
import attraksjonerEn from "../features/spill/data/geografi/attraksjoner-en.json"
import stederJson from "../features/spill/data/geografi/steder.json"
import stederEnJson from "../features/spill/data/geografi/steder-en.json"
import { land, omrader } from "../features/spill/lib/geografi"
import { SPRAK_EN } from "../features/spill/lib/geografi-en"
import { egenskaper, HAV_EN, steder } from "../features/spill/lib/geografi-egenskaper"
import { KATEGORIER as HAVET } from "../features/spill/lib/havet-kategorier"
import { NIVAER, UTFALL_NAVN } from "../features/spill/lib/heksagon"
import { kategorier as TILKOBLINGER } from "../features/spill/lib/tilkoblinger-kategorier"

// Havet, Tilkoblinger and Heksagonal jakt in English: every category, label and place needs English text.

const harTekst = (s: unknown) => typeof s === "string" && s.trim().length > 0
const norskeBokstaver = /[æøå]/i

test("every Havet category has an English name and rule", () => {
  for (const k of HAVET) {
    assert.ok(harTekst(k.navnEn) && harTekst(k.regelEn), k.id)
    assert.ok(!norskeBokstaver.test(k.navnEn + k.regelEn), `${k.id}: ${k.navnEn} / ${k.regelEn}`)
    // Yes/no categories are told apart by their rule; the English rule says the same.
    assert.equal(k.regel.startsWith("100"), k.regelEn.startsWith("100"), k.id)
  }
  assert.equal(new Set(HAVET.map((k) => k.navnEn)).size, HAVET.length, "English Havet names are unique")
})

test("every Tilkoblinger category has an English name", () => {
  for (const k of TILKOBLINGER) {
    assert.ok(harTekst(k.navnEn), k.id)
    assert.ok(!k.navnEn.includes("undefined") && !norskeBokstaver.test(k.navnEn), `${k.id}: ${k.navnEn}`)
    // Name categories say when they lean on the Norwegian names.
    if (k.passerEn) assert.ok(harTekst(k.navnEnNorsk), k.id)
  }
  assert.equal(new Set(TILKOBLINGER.map((k) => k.navnEn)).size, TILKOBLINGER.length, "English Tilkoblinger names are unique")
})

test("Tilkoblinger's tiles have English: languages, seas, sights", () => {
  for (const l of land) for (const s of l.sprak) assert.ok(harTekst(SPRAK_EN[s]), `${l.id}: language ${s}`)
  for (const e of Object.values(egenskaper)) for (const h of e.hav) assert.ok(harTekst(HAV_EN[h]), h)
  const sight = attraksjoner as Record<string, { navn: string }>
  const sightEn = attraksjonerEn as Record<string, string>
  assert.deepEqual(Object.keys(sightEn).sort(), Object.keys(sight).sort(), "attraksjoner-en.json has exactly the sights")
  for (const [id, navn] of Object.entries(sightEn)) assert.ok(harTekst(navn) && !norskeBokstaver.test(navn), `${id}: ${navn}`)
})

test("every Heksagonal jakt place has an English name and country", () => {
  const ider = (stederJson as { id: string }[]).map((s) => s.id)
  const en = stederEnJson as Record<string, string>
  assert.deepEqual(Object.keys(en).sort(), [...ider].sort(), "steder-en.json has exactly the places")
  const omrade = new Map(omrader.map((o) => [o.id, o]))
  for (const s of steder) {
    assert.ok(harTekst(s.en), s.id)
    assert.ok(harTekst(omrade.get(s.land)?.en), `${s.id}: country ${s.land}`)
  }
  // Spot checks: English where it differs, the local name where English uses it.
  const navn = (id: string) => steder.find((s) => s.id === id)?.en
  assert.equal(navn("firenze"), "Florence")
  assert.equal(navn("bergen"), "Bergen")
  assert.equal(navn("eiffeltarnet"), "Eiffel Tower")
})

test("Heksagonal jakt's levels and feedback have English names", () => {
  for (const n of NIVAER) assert.ok(harTekst(n.en), n.navn)
  for (const [u, v] of Object.entries(UTFALL_NAVN)) assert.ok(harTekst(v.no) && harTekst(v.en), u)
})
