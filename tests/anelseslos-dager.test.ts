// Which word is the answer on which day in Anelsesløs (features/spill/data/anelseslos/day-order.txt). Messages give
// day numbers, never a word.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { dagNummer } from "../features/spill/lib/dag"
import { fasit } from "../features/spill/lib/server/anelseslos"
import { DAGER_MELLOM_LIKE, dagensOrd, dagrekke, lastModell, likeSvar, ordIndeks } from "../features/spill/lib/server/anelseslos-logikk"

const m = lastModell()
const dager = dagrekke()
const kilde = readFileSync("features/spill/lib/server/hemmelige-ord.ts", "utf8")
const liste = [...kilde.slice(kilde.indexOf("["), kilde.lastIndexOf("]")).matchAll(/"([a-z]+)"/g)].map((t) => t[1])
const KJOR = "Kjør node scripts/anelseslos-dager.mjs <siste dag som skal beholdes>"

// The days the old rotation chose, up to and including this one, hashed from master at e6348f85.
const SISTE_FASTE = "2026-12-27"
const HASH = "f92870025e6c5b6e1c50f7497b76e6ed1da5bdb623452d2e89c63ed38acc4032"

test("Anelsesløs: alle dager til og med 27.12.2026 har svaret de alltid har hatt", () => {
  const faste = Array.from({ length: dagNummer(SISTE_FASTE) + 1 }, (_, n) => dagensOrd(n))
  assert.equal(faste.length, 88)
  assert.equal(createHash("sha256").update(faste.join("\n")).digest("hex"), HASH, "en dag som er spilt, har fått nytt svar")
  // The page and the route read the same order.
  assert.equal(fasit("2026-10-01").ord, "cactus")
  assert.equal(fasit("2026-12-21").ord, "car")
})

test("Anelsesløs: hvert ord i lista har sin dag, og ingen kommer igjen før hele lista er brukt", () => {
  const ganger = new Map(liste.map((o) => [o, 0]))
  dager.forEach((o, n) => {
    assert.ok(ordIndeks(m, o) !== undefined, `dag ${n} har et ord som ikke finnes i ordlisten`)
    const brukt = ganger.get(o)
    if (brukt === undefined) return assert.ok(n <= dagNummer(SISTE_FASTE), `dag ${n} har et ord som er tatt ut av lista. ${KJOR}`)
    assert.ok([...ganger.values()].every((g) => g >= brukt), `dag ${n} gjentar et ord før hele lista er brukt`)
    ganger.set(o, brukt + 1)
  })
  assert.ok([...ganger.values()].every((g) => g > 0), `et ord i lista har ingen dag. ${KJOR}`)
})

test(`Anelsesløs: like svar kommer aldri innen ${DAGER_MELLOM_LIKE} dager fra hverandre`, () => {
  const ord = [...new Set(dager)]
  const like = likeSvar(m, ord)
  const nr = new Map(ord.map((o, i) => [o, i]))
  const antall = like.reduce((sum, s) => sum + s.size, 0)
  assert.ok(antall > ord.length, "likeSvar finner nesten ingen like ord")
  // The rule itself: played pairs that are alike, and one that is not.
  const erLike = (a: string, b: string) => like[nr.get(a)!].has(nr.get(b)!)
  assert.ok(erLike("ghost", "witch") && erLike("nose", "mouth") && erLike("bacon", "hamburger"))
  assert.ok(!erLike("ghost", "bacon"))
  // From the first day laid out by the rule, past the end of the order and into its next turn.
  for (let n = dagNummer(SISTE_FASTE) + 1; n < dager.length + DAGER_MELLOM_LIKE; n++) {
    for (let k = 1; k <= DAGER_MELLOM_LIKE; k++) {
      const [a, b] = [nr.get(dagensOrd(n))!, nr.get(dagensOrd(n - k))!]
      if (n - k >= dager.length) continue // Both in the next turn: the same kept days as in the first.
      assert.ok(a !== b && !like[a].has(b), `dag ${n - k} og ${n} har like svar`)
    }
  }
})
