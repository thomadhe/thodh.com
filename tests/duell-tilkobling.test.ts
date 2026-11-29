import assert from "node:assert/strict"
import test from "node:test"
import {
  FEIL_ETTER_MS,
  GJENOPPBYGG_ETTER_SKJULT_MS,
  kanStyre,
  ROLIG_MS,
  svarForsinkelse,
  tilkoblingsVisning,
  vaktSjekk,
  vedSynlig,
  velgVert,
  ventetid,
} from "../features/spill/lib/duell/tilkobling"
import { lesVenneBord, venneBordLenke, venneBordTekst } from "../features/spill/lib/venne-bord-data"

const p = (id: string, inn: number, runde = 0) => ({ id, inn, runde })

test("host: the oldest of those who know the newest round", () => {
  // Plain lobby: the oldest is host, the same whatever order presence lists them in.
  assert.equal(velgVert([p("b", 20), p("a", 10), p("c", 30)])?.id, "a")
  assert.equal(velgVert([p("c", 30), p("b", 20)])?.id, "b")
  assert.equal(velgVert([]), null)
  // The old host came back after a reload with an empty table (round 0) while the table is at hand 5:
  // the oldest of those at hand 5 keeps driving until the room has told the returning host where the game is.
  assert.equal(velgVert([p("a", 10, 0), p("b", 20, 5), p("c", 30, 5)])?.id, "b")
  // Once it has caught up, the returning host takes over again.
  assert.equal(velgVert([p("a", 10, 5), p("b", 20, 5), p("c", 30, 5)])?.id, "a")
  // Poker: only seated players host, unless nobody seated is there.
  const sittende = new Set(["b", "c"])
  assert.equal(velgVert([p("a", 10), p("b", 20), p("c", 30)], (t) => sittende.has(t.id))?.id, "b")
  assert.equal(velgVert([p("a", 10)], (t) => sittende.has(t.id))?.id, "a")
})

test("a new host waits a moment before driving the game", () => {
  assert.equal(kanStyre(1000, null, 0), false)
  assert.equal(kanStyre(1000, 0, null), false)
  assert.equal(kanStyre(ROLIG_MS - 1, 0, 0), false)
  assert.equal(kanStyre(ROLIG_MS, 0, 0), true)
  // A rejoin restarts the calm, even for a host who has been host for long.
  assert.equal(kanStyre(10_000, 0, 9_500), false)
  assert.equal(kanStyre(10_000 + ROLIG_MS, 0, 10_000), true)
})

test("reconnecting: rebuild after a long spell in the background, back off when it will not connect", () => {
  assert.equal(vedSynlig(500), "frisk")
  assert.equal(vedSynlig(GJENOPPBYGG_ETTER_SKJULT_MS), "bygg")
  assert.equal(ventetid(0), 8000)
  assert.equal(ventetid(1), 16_000)
  assert.equal(ventetid(2), 30_000)
  assert.equal(ventetid(50), 30_000)
  // Joined: nothing to do. Lost for less than the back-off: wait. Longer: rebuild.
  assert.equal(vaktSjekk(20_000, true, 0, 0), "vent")
  assert.equal(vaktSjekk(20_000, false, 13_000, 0), "vent")
  assert.equal(vaktSjekk(20_000, false, 12_000, 0), "bygg")
  assert.equal(vaktSjekk(20_000, false, 12_000, 1), "vent")
})

test("what the player sees while connecting", () => {
  assert.equal(tilkoblingsVisning(5000, true, true, 0), "klar")
  assert.equal(tilkoblingsVisning(5000, false, false, 0), "kobler")
  assert.equal(tilkoblingsVisning(5000, false, true, 0), "gjenoppretter")
  assert.equal(tilkoblingsVisning(FEIL_ETTER_MS, false, true, 0), "feil")
  const forsinkelser = [0, 0.5, 0.999].map((x) => svarForsinkelse(() => x))
  assert.deepEqual(forsinkelser, [0, 150, 299])
})

test("friends' tables: reading what a host announces", () => {
  const b = lesVenneBord("u1", { spillId: "poker", kode: "BCDF", navn: "Thomas", antall: 3, bareVenner: true, inviterte: ["u2", 7] })
  assert.deepEqual(b, { brukerId: "u1", navn: "Thomas", spillId: "poker", kode: "BCDF", modus: "runder", antall: 3, bareVenner: true, inviterte: ["u2"] })
  assert.equal(venneBordTekst(b!), "Thomas sitter ved et pokerbord")
  assert.equal(venneBordLenke(b!), "/spill/poker/BCDF")
  const st = lesVenneBord("u3", { spillId: "67-stegern", kode: "KPMG", modus: "pistol", antall: 99 })
  assert.equal(st?.antall, 8)
  assert.equal(st?.navn, "En venn")
  assert.equal(venneBordTekst(st!), "En venn har en Startpistolen-duell")
  assert.equal(venneBordLenke(st!), "/spill/67-stegern/duell/KPMG?modus=pistol")
  assert.equal(venneBordLenke({ spillId: "gjettelos", kode: "KPMG", modus: "runder" }), "/spill/gjettelos/duell/KPMG")
  // Junk is ignored.
  assert.equal(lesVenneBord("u4", { spillId: "sjakk", kode: "BCDF" }), null)
  assert.equal(lesVenneBord("u4", { spillId: "poker", kode: "ABCD" }), null)
  assert.equal(lesVenneBord("u4", null), null)
})
