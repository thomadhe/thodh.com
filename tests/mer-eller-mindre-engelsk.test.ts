import assert from "node:assert/strict"
import { test } from "node:test"
import { engelskeKategorier } from "../features/spill/data/mer-eller-mindre/en"
import { leggTilDager, START_DATO } from "../features/spill/lib/dag"
import { formaterVerdi } from "../features/spill/lib/format"
import { omrader } from "../features/spill/lib/geografi"
import { dagensMerEllerMindre, dagensMerEllerMindreVisning, kategorier } from "../features/spill/lib/mer-eller-mindre"

const dager = Array.from({ length: 60 }, (_, i) => leggTilDager(START_DATO, i))

test("Mer eller mindre: every category and every item has English text", () => {
  assert.deepEqual(Object.keys(engelskeKategorier).sort(), kategorier.map((k) => k.id).sort())
  for (const k of kategorier) {
    const en = engelskeKategorier[k.id]
    for (const felt of ["title", "question", "source"] as const) assert.ok(en[felt].trim(), `${k.id}: mangler ${felt}`)
    assert.equal(Boolean(en.unit), Boolean(k.unit), `${k.id}: enhet`)
    const navn = new Set(k.items.map((i) => i.name))
    for (const n of Object.keys(en.items)) assert.ok(navn.has(n), `${k.id}: engelsk tekst for ukjent element «${n}»`)
    for (const i of k.items) {
      const t = en.items[i.name]
      assert.ok(t, `${k.id}: «${i.name}» mangler engelsk tekst`)
      assert.ok(t[0].trim(), `${k.id}: «${i.name}» har tomt engelsk navn`)
      assert.equal(Boolean(t[1]), Boolean(i.detail), `${k.id}: «${i.name}» detail på engelsk`)
      // Norwegian guillemets mean an untranslated string slipped through.
      assert.ok(!/[«»]/.test(`${t[0]} ${t[1] ?? ""}`), `${k.id}: «${i.name}» har norske anførselstegn`)
    }
    // React keys and picture credits use the shown name, so English names must be unique too.
    const engelske = k.items.map((i) => en.items[i.name][0])
    assert.equal(new Set(engelske).size, engelske.length, `${k.id}: like engelske navn`)
  }
})

test("Mer eller mindre: countries use the English names from geografi", () => {
  const geo = new Map<string, string>()
  for (const o of omrader) for (const n of [o.navn, ...o.svar]) if (!geo.has(n)) geo.set(n, o.en)
  for (const id of ["land-befolkning", "land-areal"]) {
    const k = kategorier.find((x) => x.id === id)!
    for (const i of k.items) assert.equal(engelskeKategorier[id].items[i.name][0], geo.get(i.name), `${id}: ${i.name}`)
  }
})

test("Mer eller mindre: the English text reaches the page without revealing values", () => {
  for (const dato of dager) {
    const fasit = dagensMerEllerMindre(dato)
    const visning = dagensMerEllerMindreVisning(dato)
    visning.forEach((k, ki) => {
      assert.ok(k.en?.title && k.en.question, `${dato} ${k.id}`)
      for (const item of k.kjede) {
        assert.ok(item.en?.name, `${dato} ${k.id}: ${item.name}`)
        assert.ok(!("value" in item), `${dato} ${k.id}: verdi lekker`)
        assert.ok(!("value" in item.en!), `${dato} ${k.id}: verdi lekker på engelsk`)
      }
      // Same hidden payload shape as before: only the first left card's value and no fasit.
      assert.ok(!JSON.stringify(k).includes('"fasit"'), `${dato} ${k.id}: fasit lekker`)
      assert.equal(k.startVerdi, fasit[ki].runder[0].a.value)
    })
  }
})

test("Mer eller mindre: values are formatted in English, Norwegian unchanged", () => {
  assert.equal(formaterVerdi(8.25, "decimal", "en"), "8.3")
  assert.equal(formaterVerdi(2_400_000, "compact", "en"), "2.4m")
  assert.equal(formaterVerdi(1_450_936_000, "compact", "en"), "1.5bn")
  assert.equal(formaterVerdi(130_000, "compact", "en"), "130,000")
  assert.equal(formaterVerdi(0.018, "compact", "en"), "0.018")
  assert.equal(formaterVerdi(1_148, "integer", "en"), "1,148")
  assert.equal(formaterVerdi(1994, "year", "en"), "1994")
  assert.equal(formaterVerdi(8.25, "decimal"), "8,3")
  assert.equal(formaterVerdi(8.25, "decimal", "no"), "8,3")
  assert.match(formaterVerdi(2_400_000, "compact"), /^2,4 mill\.$/)
  assert.match(formaterVerdi(1_450_936_000, "compact"), /^1,5 mrd\.$/)
})
