// What Anelsesløs shows by itself: hints are everyday words, and neither a hint nor the ten closest words is rude.
// Messages never name a secret word.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { FORSTE_HINT, groveOrd, gjettMot, lastModell, ordIndeks, rangering, tiNaermeste, vanligeOrd, velgHint } from "../features/spill/lib/server/anelseslos-logikk"

const m = lastModell()
const kilde = readFileSync("features/spill/lib/server/hemmelige-ord.ts", "utf8")
const hemmelige = [...kilde.slice(kilde.indexOf("["), kilde.lastIndexOf("]")).matchAll(/"([a-z]+)"/g)].map((t) => t[1])

test("Anelsesløs: hintlista og lista over grove ord har ingen ord felles", () => {
  const vanlige = vanligeOrd()
  const grove = groveOrd()
  assert.ok(vanlige.size > 3000 && grove.size > 80)
  assert.deepEqual([...vanlige].filter((i) => grove.has(i)).map((i) => m.ord[i]), [])
  // Rare words from the old hints, and words no hint may show.
  for (const ord of ["hydrocarbon", "keel", "bastion", "abrasive", "vagina", "whore", "rape", "negro", "slave", "suicide"]) {
    assert.ok(!vanlige.has(ordIndeks(m, ord)!), `${ord} er ikke et hintord`)
  }
  for (const ord of ["friend", "animal", "family", "music", "chicken"]) assert.ok(vanlige.has(ordIndeks(m, ord)!), `${ord} er et hintord`)
})

test("Anelsesløs: hvert svar gir vanlige og rene hint fra alle startplasser, og de ti nærmeste er rene", () => {
  const vanlige = vanligeOrd()
  const grove = groveOrd()
  let hull = 0
  hemmelige.forEach((ord, nr) => {
    const r = rangering(ordIndeks(m, ord)!)
    for (const beste of [null, m.ord.length, 5000, 1000, 400, 150, 60, 25, 14, 11, 10, 6, 3, 2]) {
      const p = velgHint(r, beste, new Set())
      const hvor = `ord nr. ${nr}, beste ${beste}`
      assert.ok(p !== null && p >= 2, `${hvor}: intet hint, eller svaret selv`)
      const i = r.rekkefolge[p - 1]
      assert.ok(vanlige.has(i) && !grove.has(i), `${hvor}: hintet er ikke et vanlig, rent ord`)
      if (beste === null || beste > 20) {
        const mal = Math.min(FORSTE_HINT, Math.floor((beste ?? Infinity) / 2))
        assert.ok(Math.abs(p - mal) <= 10, `${hvor}: hintet er på ${p}, langt fra ${mal}`)
        assert.ok(beste === null || p < beste, `${hvor}: hintet er ikke nærmere`)
      }
    }
    // The ten closest words: a rude one leaves its spot open, so the others keep their place.
    const liste = tiNaermeste(m, r)
    assert.equal(liste.length, 10)
    liste.forEach((o, k) => {
      const i = r.rekkefolge[k + 1]
      assert.equal(o, grove.has(i) ? "…" : m.ord[i], `ord nr. ${nr}: feil ord på plass ${k + 2}`)
      if (grove.has(i)) hull++
    })
  })
  assert.ok(hull < 5, "nesten alle dager viser ti ord")
  // The rude word is still a guess like any other, at the place the list leaves open.
  const h = ordIndeks(m, "finger")!
  assert.equal(tiNaermeste(m, rangering(h)).indexOf("…") + 2, (gjettMot(h, "fingering") as { avstand: number }).avstand)
})

test("Anelsesløs: spilleren får hint så lenge det finnes vanlige ord igjen", () => {
  const h = ordIndeks(m, "cactus")!
  const r = rangering(h)
  const brukt = new Set<number>([h])
  let beste: number | null = null
  for (let n = 0; n < vanligeOrd().size - (vanligeOrd().has(h) ? 1 : 0); n++) {
    const p = velgHint(r, beste, brukt)
    assert.ok(p !== null, `ikke flere hint etter ${n}`)
    assert.ok(!brukt.has(r.rekkefolge[p - 1]), "samme hint to ganger")
    brukt.add(r.rekkefolge[p - 1])
    beste = Math.min(beste ?? p, p)
  }
  assert.equal(velgHint(r, beste, brukt), null)
})
