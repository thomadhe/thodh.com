import assert from "node:assert/strict"
import { test } from "node:test"
import {
  erGull,
  feltPa,
  gevinst,
  GULLRUTER,
  KOLONNER,
  lagBrett,
  land,
  lysPa,
  MAKS_KONK,
  MAKS_SNURR,
  nyStand,
  plass,
  RADER,
  RUTER,
  RUTER_LYS,
  snurrIgjen,
  START_SNURR,
  taPotten,
} from "../features/spill/lib/blinkern"

/** Small seeded generator so the board tests are repeatable. */
function fro(n: number) {
  let x = n
  return () => {
    x = (x * 9301 + 49297) % 233280
    return x / 233280
  }
}

test("blinkern: the 18 tiles sit on the edge of the grid, each in its own cell", () => {
  assert.equal(RUTER, 18)
  const celler = new Set<string>()
  for (let r = 0; r < RUTER; r++) {
    const { rad, kol } = plass(r)
    assert.ok(rad === 0 || rad === RADER - 1 || kol === 0 || kol === KOLONNER - 1, `rute ${r} er ikke på kanten`)
    celler.add(`${rad},${kol}`)
  }
  assert.equal(celler.size, RUTER)
  // Neighbouring tiles are neighbouring cells, so the numbering runs round the board.
  for (let r = 0; r < RUTER; r++) {
    const a = plass(r)
    const b = plass((r + 1) % RUTER)
    assert.equal(Math.abs(a.rad - b.rad) + Math.abs(a.kol - b.kol), 1, `${r} → ${(r + 1) % RUTER}`)
  }
})

test("blinkern: every route is a learnable loop that passes each gold tile once", () => {
  const starter = new Set<number>()
  for (const vei of RUTER_LYS) {
    starter.add(vei[0])
    assert.ok(!erGull(vei[0]), "lyset starter ikke på gull")
    for (const g of GULLRUTER) assert.equal(vei.filter((r) => r === g).length, 1)
    vei.forEach((r, i) => {
      assert.ok(Number.isInteger(r) && r >= 0 && r < RUTER)
      assert.notEqual(r, vei[(i + 1) % vei.length], "lyset står aldri stille")
    })
  }
  // The first tile tells the routes apart.
  assert.equal(starter.size, RUTER_LYS.length)
  assert.equal(lysPa(0, 0), RUTER_LYS[0][0])
  assert.equal(lysPa(0, RUTER_LYS[0].length), RUTER_LYS[0][0])
})

test("blinkern: boards keep the gold tiles steady and mix busts into the rest", () => {
  for (let n = 1; n < 40; n++) {
    const brett = lagBrett(fro(n))
    assert.equal(brett.length, RUTER)
    for (const g of GULLRUTER) {
      const fast = feltPa(brett, g, 0)
      assert.equal(fast.type, "kr+snurr")
      for (let h = 0; h < 12; h++) assert.deepEqual(feltPa(brett, g, h), fast)
    }
    // Over one full cycle of faces, four busts and three spin tiles per layer of plain tiles.
    const alle = brett.flat()
    assert.equal(alle.filter((f) => f.type === "konk").length, 12)
    assert.equal(alle.filter((f) => f.type === "kr+snurr").length, 9 + GULLRUTER.length * 3)
    for (const f of alle) if (f.type !== "konk") assert.ok(f.kr > 0)
    for (let r = 0; r < RUTER; r++) assert.equal(brett[r].length, 3)
  }
})

test("blinkern: money, extra spins, busts and taking the pot", () => {
  let s = nyStand()
  assert.equal(s.snurr, START_SNURR)
  s = { ...s, snurr: 5 }
  s = land(s, { type: "kr", kr: 500 }, 0)
  assert.deepEqual([s.pott, s.snurr, s.brukt], [500, 4, 1])
  s = land(s, { type: "kr+snurr", kr: 4000 }, GULLRUTER[0])
  assert.deepEqual([s.pott, s.snurr, s.gull], [4500, 4, 1])
  s = land(s, { type: "konk" }, 1)
  assert.deepEqual([s.pott, s.konk, s.slutt], [0, 1, null])
  s = land(s, { type: "kr", kr: 1000 }, 3)
  s = taPotten(s)
  assert.equal(s.slutt, "tatt")
  assert.equal(gevinst(s), 1000)
  // A finished game does not change.
  assert.deepEqual(land(s, { type: "kr", kr: 99 }, 0), s)
})

test("blinkern: out of spins keeps the pot, too many busts loses it", () => {
  let s = nyStand()
  for (let i = 0; i < START_SNURR; i++) s = land(s, { type: "kr", kr: 100 }, 0)
  assert.equal(s.slutt, "tom")
  assert.equal(gevinst(s), START_SNURR * 100)

  let u = { ...nyStand(), snurr: 10 }
  for (let i = 0; i < MAKS_KONK; i++) u = land(u, { type: "konk" }, 0)
  assert.equal(u.slutt, "ute")
  assert.equal(gevinst(u), 0)

  // A cracked pattern earns a spin every time, but the airtime cap still ends the game with the pot kept.
  let g = nyStand()
  while (!g.slutt) g = land(g, { type: "kr+snurr", kr: 5000 }, 2)
  assert.equal(g.slutt, "tak")
  assert.equal(g.brukt, MAKS_SNURR)
  assert.equal(gevinst(g), MAKS_SNURR * 5000)
  assert.equal(snurrIgjen({ ...nyStand(), snurr: 9, brukt: MAKS_SNURR - 2 }), 2)
})
