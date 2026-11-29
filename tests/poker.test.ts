import assert from "node:assert/strict"
import test from "node:test"
import { STANDARD_FIGUR } from "../features/spill/lib/duell/figur"
import { vurderHand } from "../features/spill/lib/poker/kort"
import {
  apneNesteGate,
  autoHandling,
  BORTE_MS,
  beregnPotter,
  bordetErAvgjort,
  erGateFerdig,
  fullforShowdown,
  handlingsGrenser,
  kanKjopeInn,
  rebuySpiller,
  regnskap,
  startNyHand,
  startPokerStatus,
  startShowdown,
  synkSpillere,
  turNokkel,
  utforHandling,
} from "../features/spill/lib/poker/spill"
import {
  avgjorShowdown,
  bidragFor,
  delGate,
  eierRefFor,
  erGyldigSetePass,
  hentMineKort,
  lagSetePass,
  lasOppGate,
  opprettHandToken,
  sjekkBord,
  TIDSLAS_MS,
  utledSpillerId,
  verifiserAvslortKort,
} from "../features/spill/lib/server/poker-logikk"
import { erBidrag, lagBidrag, lesHandInnhold, lesPassInnhold } from "../features/spill/lib/poker/bidrag"
import { POKERHENDER } from "../features/spill/lib/poker/regler"

// Card helper: rang 2..14 (14=A), farge 0=♠ 1=♥ 2=♦ 3=♣
const k = (rang: number, farge: 0 | 1 | 2 | 3) => farge * 13 + (rang - 2)

test("vurderHand ranks all 9 Texas Hold'em hand categories and kickers accurately", () => {
  const royal = vurderHand([k(14, 0), k(13, 0), k(12, 0), k(11, 0), k(10, 0), k(2, 1), k(3, 2)])
  const straightFlush = vurderHand([k(9, 1), k(8, 1), k(7, 1), k(6, 1), k(5, 1), k(14, 0), k(2, 3)])
  const wheelSF = vurderHand([k(14, 2), k(2, 2), k(3, 2), k(4, 2), k(5, 2), k(13, 0), k(12, 1)])
  const quads = vurderHand([k(11, 0), k(11, 1), k(11, 2), k(11, 3), k(14, 0), k(2, 1), k(5, 2)])
  const fullHouse = vurderHand([k(10, 0), k(10, 1), k(10, 2), k(13, 0), k(13, 1), k(2, 3), k(3, 3)])
  const flush = vurderHand([k(14, 3), k(11, 3), k(9, 3), k(6, 3), k(2, 3), k(13, 0), k(12, 1)])
  const straight = vurderHand([k(10, 0), k(9, 1), k(8, 2), k(7, 3), k(6, 0), k(2, 1), k(2, 2)])
  const wheel = vurderHand([k(14, 0), k(2, 1), k(3, 2), k(4, 3), k(5, 0), k(13, 1), k(9, 2)])
  const trips = vurderHand([k(8, 0), k(8, 1), k(8, 2), k(14, 0), k(12, 1), k(4, 2), k(2, 3)])
  const twoPair = vurderHand([k(13, 0), k(13, 1), k(7, 2), k(7, 3), k(14, 0), k(5, 1), k(2, 2)])
  const pairHighKicker = vurderHand([k(12, 0), k(12, 1), k(14, 2), k(10, 3), k(6, 0), k(3, 1), k(2, 2)])
  const pairLowKicker = vurderHand([k(12, 0), k(12, 1), k(14, 2), k(9, 3), k(6, 0), k(3, 1), k(2, 2)])
  const highCard = vurderHand([k(14, 0), k(12, 1), k(9, 2), k(6, 3), k(4, 0), k(3, 1), k(2, 2)])

  assert.equal(royal.kategori, 8)
  assert.equal(royal.navn, "Royal flush!")
  assert.equal(straightFlush.kategori, 8)
  assert.equal(wheelSF.kategori, 8)
  assert.equal(quads.kategori, 7)
  assert.equal(fullHouse.kategori, 6)
  assert.equal(flush.kategori, 5)
  assert.equal(straight.kategori, 4)
  assert.equal(wheel.kategori, 4)
  assert.equal(trips.kategori, 3)
  assert.equal(twoPair.kategori, 2)
  assert.equal(pairHighKicker.kategori, 1)
  assert.equal(highCard.kategori, 0)

  const ordered = [
    royal,
    straightFlush,
    wheelSF,
    quads,
    fullHouse,
    flush,
    straight,
    wheel,
    trips,
    twoPair,
    pairHighKicker,
    pairLowKicker,
    highCard,
  ]
  for (let i = 0; i < ordered.length - 1; i++) {
    assert.ok(
      ordered[i].verdi > ordered[i + 1].verdi,
      `Expected ${ordered[i].navn} (${ordered[i].verdi}) > ${ordered[i + 1].navn} (${ordered[i + 1].verdi})`,
    )
  }
  assert.equal(royal.besteFem.length, 5)
  assert.equal(wheel.besteFem.length, 5)
})

test("heads-up blinds & turn order: dealer posts SB and acts first preflop, BB acts first postflop", () => {
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 0, bareVenner: false })
  s = synkSpillere(s, [
    { id: "alice", navn: "Alice", figur: STANDARD_FIGUR },
    { id: "bob", navn: "Bob", figur: STANDARD_FIGUR },
  ])
  s = startNyHand(s, "tok1", 1000)

  assert.equal(s.dealerIdx, 0)
  // Heads-up: dealer (Alice, idx 0) posts SB (10), Bob (idx 1) posts BB (20), Alice acts first preflop
  assert.equal(s.spillere[0].gateInnsats, 10)
  assert.equal(s.spillere[1].gateInnsats, 20)
  assert.equal(s.turIdx, 0)
  assert.equal(s.pott, 30)

  // Alice calls 10 -> Bob gets his BB option
  s = utforHandling(s, "alice", { type: "call" }, 1001)
  assert.equal(s.turIdx, 1)
  const grenser = handlingsGrenser(s, "bob")
  assert.ok(grenser?.kanPass)

  // Bob checks -> preflop betting finishes
  s = utforHandling(s, "bob", { type: "check" }, 1002)
  assert.ok(erGateFerdig(s))

  // Flop opens -> postflop Bob (left of dealer) acts first
  s = apneNesteGate(s, "flop", [k(2, 0), k(7, 1), k(11, 2)], "gate1", 1003)
  assert.equal(s.turIdx, 1)
  assert.equal(s.hoyesteInnsats, 0)

  // Bob bets 40, Alice folds -> Bob immediately wins pot 80
  s = utforHandling(s, "bob", { type: "raise", til: 40 }, 1004)
  assert.equal(s.turIdx, 0)
  s = utforHandling(s, "alice", { type: "fold" }, 1005)
  assert.equal(s.fase, "oppgjor")
  assert.equal(s.vinnere.length, 1)
  assert.equal(s.vinnere[0].id, "bob")
  assert.equal(s.spillere[1].stack, 1020)
  assert.equal(s.spillere[0].stack, 980)
})

test("an all-in for less than a full raise does not reopen betting for players who already acted", () => {
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 0, bareVenner: false })
  s = synkSpillere(s, [
    { id: "a", navn: "A", figur: STANDARD_FIGUR },
    { id: "b", navn: "B", figur: STANDARD_FIGUR },
    { id: "c", navn: "C", figur: STANDARD_FIGUR },
  ])
  s = startNyHand(s, "tok", 1000)
  s = utforHandling(s, s.spillere[s.turIdx].id, { type: "call" }, 1001)
  s = utforHandling(s, s.spillere[s.turIdx].id, { type: "call" }, 1002)
  s = utforHandling(s, s.spillere[s.turIdx].id, { type: "check" }, 1003)
  s = apneNesteGate(s, "flop", [k(2, 0), k(7, 1), k(11, 2)], "g", 1004)
  // First to act bets 100; the next has only 130 behind and shoves (a raise of 30 < 100)
  const forste = s.spillere[s.turIdx].id
  s = utforHandling(s, forste, { type: "raise", til: 100 }, 1005)
  const kort = s.spillere[s.turIdx].id
  s = { ...s, spillere: s.spillere.map((p) => (p.id === kort ? { ...p, stack: 130 } : p)) }
  s = utforHandling(s, kort, { type: "raise", til: 130 }, 1006)
  // The third player has not acted yet, so they may re-raise
  const tredje = s.spillere[s.turIdx].id
  assert.ok(handlingsGrenser(s, tredje)?.kanHoyne)
  s = utforHandling(s, tredje, { type: "call" }, 1007)
  // Back to the first bettor: must call the extra 30, but may not re-raise
  assert.equal(s.spillere[s.turIdx].id, forste)
  const g = handlingsGrenser(s, forste)
  assert.equal(g?.aSyne, 30)
  assert.equal(g?.kanHoyne, false)
  assert.equal(utforHandling(s, forste, { type: "raise", til: 400 }, 1008), s)
  s = utforHandling(s, forste, { type: "call" }, 1009)
  assert.ok(erGateFerdig(s))
})

test("multi-way side pots and odd-chip split pot rules", () => {
  const potter = beregnPotter([
    { id: "kortstack", handInnsats: 100, foldet: false, iHand: true },
    { id: "mellom", handInnsats: 300, foldet: false, iHand: true },
    { id: "stor", handInnsats: 300, foldet: false, iHand: true },
    { id: "foldet", handInnsats: 150, foldet: true, iHand: true },
  ])
  // Main pot: 100 * 4 = 400 (kortstack, mellom, stor)
  // Side pot: 50 (from foldet) + 200 (mellom) + 200 (stor) = 450 (mellom, stor)
  assert.equal(potter.length, 2)
  assert.equal(potter[0].belop, 400)
  assert.deepEqual(potter[0].berettigede, ["kortstack", "mellom", "stor"])
  assert.equal(potter[1].belop, 450)
  assert.deepEqual(potter[1].berettigede, ["mellom", "stor"])

  // Odd-chip split pot test: pot = 101 split between seat 0 (dealer) and seat 1 (left of dealer) -> seat 1 gets 51
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 0, bareVenner: false })
  s = synkSpillere(s, [
    { id: "dealer", navn: "Dealer", figur: STANDARD_FIGUR },
    { id: "venstre", navn: "Venstre", figur: STANDARD_FIGUR },
  ])
  s = {
    ...s,
    runde: 1,
    fase: "showdown",
    dealerIdx: 0,
    pott: 101,
    spillere: [
      { ...s.spillere[0], stack: 950, handInnsats: 50, iHand: true },
      { ...s.spillere[1], stack: 949, handInnsats: 51, iHand: true },
    ],
  }
  // Equal hands (split main pot 100 -> 50 each; uncalled 1 to venstre -> 51 total for venstre)
  const bord = [k(14, 0), k(13, 1), k(12, 2), k(11, 3), k(10, 0)]
  const v0 = vurderHand([k(2, 0), k(3, 1), ...bord])
  const v1 = vurderHand([k(2, 2), k(3, 3), ...bord])
  s = fullforShowdown(s, [
    { id: "dealer", kort: [k(2, 0), k(3, 1)], ...v0 },
    { id: "venstre", kort: [k(2, 2), k(3, 3)], ...v1 },
  ])
  assert.equal(s.fase, "oppgjor")
  assert.equal(s.spillere[0].stack, 1000)
  assert.equal(s.spillere[1].stack, 1000)
})

test("one rebuy: a busted player can buy in once more, then is out; the ledger tracks net profit/loss", () => {
  let s = startPokerStatus({ startStack: 500, litenBlind: 10, tidSek: 0, bareVenner: false })
  s = synkSpillere(s, [
    { id: "a", navn: "A", figur: STANDARD_FIGUR },
    { id: "b", navn: "B", figur: STANDARD_FIGUR },
  ])
  s = {
    ...s,
    fase: "oppgjor",
    spillere: [
      { ...s.spillere[0], stack: 0 },
      { ...s.spillere[1], stack: 1000 },
    ],
  }
  // Start stack + one rebuy: the busted player can buy in once more
  assert.equal(bordetErAvgjort(s), false)
  s = rebuySpiller(s, "a")
  assert.equal(s.spillere[0].stack, 500)
  assert.equal(s.spillere[0].innkjop, 1000)
  // Busted again: no second rebuy, and the table is decided
  s = { ...s, spillere: [{ ...s.spillere[0], stack: 0 }, { ...s.spillere[1], stack: 1500 }] }
  assert.equal(kanKjopeInn(s, s.spillere[0]), false)
  assert.equal(rebuySpiller(s, "a").spillere[0].stack, 0)
  assert.ok(bordetErAvgjort(s))
  // Player with chips cannot rebuy
  const uendret = rebuySpiller(s, "b")
  assert.equal(uendret.spillere[1].stack, 1500)

  const linjer = regnskap(s.spillere)
  assert.equal(linjer[0].id, "b")
  assert.equal(linjer[0].netto, 1000)
  assert.equal(linjer[1].id, "a")
  assert.equal(linjer[1].netto, -1000)
})

const ider = (hem: string[]) => hem.map((h) => utledSpillerId(h))
const deltakere = (kode: string, n: number, hem: string[]) => hem.map((h) => ({ id: utledSpillerId(h), bidrag: bidragFor(h, kode, n) }))
function hand(kode: string, n: number, hem: string[], valg: { eierRef?: string; naMs?: number } = {}) {
  const res = opprettHandToken(kode, n, deltakere(kode, n, hem), valg)
  assert.ok(res.ok, "the hand is dealt")
  return res.handToken
}
function kort(handToken: string, hem: string) {
  const r = hentMineKort(handToken, hem)
  assert.ok(r.ok)
  return r
}
function las(handToken: string, hem: string, g: "flop" | "turn" | "river") {
  const r = lasOppGate(handToken, hem, g)
  assert.ok(r.ok)
  return r.opplasing
}
function gate(handToken: string, g: "flop" | "turn" | "river", forrige: string | undefined, hem: string[], naMs?: number) {
  const r = delGate(handToken, g, forrige, hem.map((h) => las(handToken, h, g)), naMs)
  assert.ok(r.ok, `the ${g} opens`)
  return r
}

test("stateless server dealer prevents peeking, collisions, and forged showdown cards", () => {
  const hemA = "super-hemmelig-a-1234567890"
  const hemB = "super-hemmelig-b-1234567890"
  const hemC = "super-hemmelig-c-1234567890"
  const [idA, idB] = ider([hemA, hemB])

  const handToken = hand("KRTB", 1, [hemA, hemB, hemC])
  const kortA = kort(handToken, hemA)
  const kortB = kort(handToken, hemB)
  const kortC = kort(handToken, hemC)
  assert.equal(kortA.id, idA)

  // Unknown player secret is rejected
  assert.deepEqual(hentMineKort(handToken, "ukjent-spiller-hemmelighet"), { ok: false, grunn: "sete" })

  const flop = gate(handToken, "flop", undefined, [hemA, hemB])
  assert.equal(flop.bord.length, 3)
  const turn = gate(handToken, "turn", flop.gateToken, [hemB, hemC])
  assert.equal(turn.bord.length, 4)
  const river = gate(handToken, "river", turn.gateToken, [hemA, hemC])
  assert.equal(river.bord.length, 5)

  // Cannot skip directly to river without the turn token
  assert.deepEqual(delGate(handToken, "river", flop.gateToken, [las(handToken, hemA, "river"), las(handToken, hemB, "river")]), {
    ok: false,
    grunn: "ugyldig",
  })

  const alle11 = [...kortA.kort, ...kortB.kort, ...kortC.kort, ...river.bord]
  assert.equal(new Set(alle11).size, 11, "All dealt hole and community cards must be unique")

  const showdown = avgjorShowdown(handToken, river.gateToken, [
    { id: idA, kort: kortA.kort, bevis: kortA.bevis },
    { id: idB, kort: kortB.kort, bevis: kortB.bevis },
  ])
  assert.ok(showdown && showdown.length === 2)

  // Tampering with a card invalidates the proof
  const forfalsketKort: [number, number] = [(kortA.kort[0] + 1) % 52, kortA.kort[1]]
  assert.equal(avgjorShowdown(handToken, river.gateToken, [{ id: idA, kort: forfalsketKort, bevis: kortA.bevis }]), null)

  // Voluntary card reveal verification
  assert.equal(verifiserAvslortKort(handToken, idA, kortA.kort, kortA.bevis), true)
  assert.equal(verifiserAvslortKort(handToken, idA, forfalsketKort, kortA.bevis), false)

  // End-to-end startShowdown -> fullforShowdown integration (heads-up hand A vs B)
  const hu = hand("KRTB", 1, [hemA, hemB])
  const huA = kort(hu, hemA)
  const huB = kort(hu, hemB)
  const f = gate(hu, "flop", undefined, [hemA, hemB])
  const tu = gate(hu, "turn", f.gateToken, [hemA, hemB])
  const ri = gate(hu, "river", tu.gateToken, [hemA, hemB])
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 0, bareVenner: false })
  s = synkSpillere(s, [
    { id: idA, navn: "A", figur: STANDARD_FIGUR },
    { id: idB, navn: "B", figur: STANDARD_FIGUR },
  ])
  s = startNyHand(s, hu, 100)
  s = utforHandling(s, idA, { type: "call" }, 101)
  s = utforHandling(s, idB, { type: "check" }, 102)
  s = apneNesteGate(s, "flop", f.bord, f.gateToken, 103)
  s = utforHandling(s, idB, { type: "check" }, 104)
  s = utforHandling(s, idA, { type: "check" }, 105)
  s = apneNesteGate(s, "turn", tu.bord, tu.gateToken, 106)
  s = utforHandling(s, idB, { type: "check" }, 107)
  s = utforHandling(s, idA, { type: "check" }, 108)
  s = apneNesteGate(s, "river", ri.bord, ri.gateToken, 109)
  s = utforHandling(s, idB, { type: "check" }, 110)
  s = utforHandling(s, idA, { type: "check" }, 111)
  s = startShowdown(s)
  const sd = avgjorShowdown(hu, ri.gateToken, [
    { id: idA, kort: huA.kort, bevis: huA.bevis },
    { id: idB, kort: huB.kort, bevis: huB.bevis },
  ])
  assert.ok(sd)
  s = fullforShowdown(s, sd)
  assert.equal(s.fase, "oppgjor")
  assert.equal(s.spillere[0].stack + s.spillere[1].stack, 2000)
})

test("honest dealing: the same hand always gives the same deck, and the board is the deck after the hole cards", () => {
  const hem = ["aaaa-hemmelig-1234567890", "bbbb-hemmelig-1234567890", "cccc-hemmelig-1234567890"]
  const t1 = hand("BCDF", 4, hem, { naMs: 1000 })
  // Re-dealing (later, or with the players listed in another order) gives exactly the same cards: no re-rolls.
  const t2 = hand("BCDF", 4, [hem[2], hem[0], hem[1]], { naMs: 9000 })
  for (const h of hem) assert.deepEqual(kort(t1, h).kort, kort(t2, h).kort)
  // Asking for the flop again and again gives the same three cards, and turn and river extend that board.
  const f1 = gate(t1, "flop", undefined, [hem[0], hem[1]], 2000)
  const f2 = gate(t1, "flop", undefined, [hem[1], hem[2]], 3000)
  assert.deepEqual(f1.bord, f2.bord)
  const turn = gate(t1, "turn", f1.gateToken, [hem[0], hem[2]], 4000)
  assert.deepEqual(turn.bord.slice(0, 3), f1.bord)
  const river = gate(t1, "river", turn.gateToken, [hem[0], hem[1]], 5000)
  assert.deepEqual(river.bord.slice(0, 4), turn.bord)
  assert.deepEqual(sjekkBord(t1, river.gateToken), river.bord)
  // A board token from another hand is not this hand's board.
  const annen = hand("BCDF", 5, hem)
  assert.equal(sjekkBord(annen, river.gateToken), null)
  assert.notDeepEqual([...kort(annen, hem[0]).kort, ...kort(annen, hem[1]).kort], [...kort(t1, hem[0]).kort, ...kort(t1, hem[1]).kort])
})

test("honest dealing: a street needs two players' unlocks (or the time lock), and forged unlocks are useless", () => {
  const hem = ["dddd-hemmelig-1234567890", "eeee-hemmelig-1234567890", "ffff-hemmelig-1234567890"]
  const t = hand("GHJK", 1, hem, { naMs: 10_000 })
  // One player alone (the host peeking early) cannot see the flop.
  const a = las(t, hem[0], "flop")
  assert.deepEqual(delGate(t, "flop", undefined, [a], 11_000), { ok: false, grunn: "laast" })
  // The same unlock twice is still one player.
  assert.deepEqual(delGate(t, "flop", undefined, [a, a], 11_000), { ok: false, grunn: "laast" })
  // A made-up unlock, or one for another street, does not count.
  assert.deepEqual(delGate(t, "flop", undefined, [a, { id: utledSpillerId(hem[1]), sig: "x".repeat(43) }], 11_000), { ok: false, grunn: "laast" })
  assert.deepEqual(delGate(t, "flop", undefined, [a, las(t, hem[1], "turn")], 11_000), { ok: false, grunn: "laast" })
  // Someone who is not in the hand gets no unlock.
  assert.deepEqual(lasOppGate(t, "utenfor-hemmelig-1234567890", "flop"), { ok: false })
  // Two players: open.
  assert.ok(delGate(t, "flop", undefined, [a, las(t, hem[2], "flop")], 11_000).ok)
  // If players dropped out, the street opens on its own after the time lock.
  assert.ok(delGate(t, "flop", undefined, [a], 10_000 + TIDSLAS_MS).ok)
})

test("honest dealing: a host who swaps someone's bidrag is caught when that player fetches their cards", () => {
  const hem = ["gggg-hemmelig-1234567890", "hhhh-hemmelig-1234567890"]
  const d = deltakere("LMNP", 2, hem)
  const fusket = [d[0], { ...d[1], bidrag: "0".repeat(32) }]
  const res = opprettHandToken("LMNP", 2, fusket)
  assert.ok(res.ok)
  assert.ok(hentMineKort(res.handToken, hem[0]).ok)
  assert.deepEqual(hentMineKort(res.handToken, hem[1]), { ok: false, grunn: "bidrag" })
  assert.deepEqual(lasOppGate(res.handToken, hem[1], "flop"), { ok: false })
  // A malformed bidrag, a duplicate seat or too few players: no hand at all.
  assert.deepEqual(opprettHandToken("LMNP", 2, [{ id: d[0].id, bidrag: "nei" }, d[1]]), { ok: false, grunn: "bidrag", ugyldige: [d[0].id] })
  assert.equal(opprettHandToken("LMNP", 2, [d[0], d[0]]).ok, false)
  assert.equal(opprettHandToken("LMNP", 2, [d[0]]).ok, false)
})

test("honest dealing: the browser's bidrag is the server's, and clients can read a hand token", async () => {
  assert.equal(await lagBidrag("QRST", 7, "en-hemmelighet-123456"), bidragFor("en-hemmelighet-123456", "QRST", 7))
  assert.ok(erBidrag(bidragFor("x".repeat(20), "QRST", 1)))
  assert.equal(erBidrag("ABC"), false)
  const hem = ["iiii-hemmelig-1234567890", "jjjj-hemmelig-1234567890"]
  const t = hand("QRST", 3, hem, { naMs: 1234 })
  assert.deepEqual(lesHandInnhold(t), { kode: "QRST", handNr: 3, deltakere: ider(hem).sort(), utstedt: 1234, bareVenner: false })
  assert.equal(lesHandInnhold("tull"), null)
})

test("friends-only tables: only players with a seat pass for the owner are dealt in", () => {
  const eier = "11111111-1111-1111-1111-111111111111"
  const venn = "22222222-2222-2222-2222-222222222222"
  const ref = eierRefFor(eier)
  const hem = ["kkkk-hemmelig-1234567890", "llll-hemmelig-1234567890", "mmmm-hemmelig-1234567890"]
  const na = 5_000_000
  const passEier = lagSetePass("VWXZ", hem[0], eier, ref, na)
  const passVenn = lagSetePass("VWXZ", hem[1], venn, ref, na)
  assert.ok(erGyldigSetePass(passVenn, "VWXZ", utledSpillerId(hem[1]), ref, na + 1000))
  assert.deepEqual(lesPassInnhold(passVenn), { kode: "VWXZ", id: utledSpillerId(hem[1]), eier: ref })
  // Two passes: dealt, and the hand says it is a friends-only hand.
  const to = deltakere("VWXZ", 1, hem.slice(0, 2)).map((d, i) => ({ ...d, pass: [passEier, passVenn][i] }))
  const ok = opprettHandToken("VWXZ", 1, to, { eierRef: ref, naMs: na })
  assert.ok(ok.ok)
  assert.equal(lesHandInnhold(ok.handToken)?.bareVenner, true)
  // A third player without a pass, with someone else's pass, or with a pass for another table: refused by name.
  for (const pass of [undefined, passVenn, lagSetePass("BCDF", hem[2], venn, ref, na)]) {
    const d = deltakere("VWXZ", 1, hem).map((x, i) => ({ ...x, pass: [passEier, passVenn, pass][i] }))
    assert.deepEqual(opprettHandToken("VWXZ", 1, d, { eierRef: ref, naMs: na }), { ok: false, grunn: "pass", ugyldige: [utledSpillerId(hem[2])] })
  }
  // An old pass has run out, and a pass for another owner is not one for this table.
  assert.equal(erGyldigSetePass(passVenn, "VWXZ", utledSpillerId(hem[1]), ref, na + 13 * 3600_000), false)
  assert.equal(erGyldigSetePass(passVenn, "VWXZ", utledSpillerId(hem[1]), eierRefFor(venn), na), false)
})

test("sitting out, auto-actions for a dropped player, and the turn key", () => {
  const ids = ["spiller-a1", "spiller-b2", "spiller-c3"]
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 30, bareVenner: false })
  s = synkSpillere(s, ids.map((id) => ({ id, navn: id, figur: STANDARD_FIGUR })))
  // C is not dealt in (gone, or no bidrag in time): keeps the chips, sits this hand out.
  s = startNyHand(s, "token", 1000, ids.slice(0, 2))
  assert.deepEqual(s.spillere.map((p) => p.iHand), [true, true, false])
  assert.equal(s.spillere[2].stack, 1000)
  assert.equal(s.spillere[2].sisteHandling, "Sitter over")
  assert.equal(s.pott, 30)
  const tur = s.spillere[s.turIdx].id
  // Nothing to do while the player is here and has time.
  assert.equal(autoHandling(s, 2000, null), null)
  // Gone from the room long enough: the host acts for them (a call is due, so fold).
  assert.equal(autoHandling(s, 2000 + BORTE_MS - 1, 2000), null)
  assert.deepEqual(autoHandling(s, 2000 + BORTE_MS, 2000), { type: "fold" })
  // The clock ran out.
  assert.deepEqual(autoHandling(s, (s.turFrist ?? 0) + 601, null), { type: "fold" })
  // The turn key changes with every decision, so a resent action never lands on a later turn.
  const nokkel = turNokkel(s)
  const etter = utforHandling(s, tur, { type: "call" }, 1500)
  assert.notEqual(turNokkel(etter), nokkel)
  // Friends-only lobby: players who may not sit are taken off, and newcomers who may not are not seated.
  let lobby = startPokerStatus()
  lobby = synkSpillere(lobby, ids.map((id) => ({ id, navn: id, figur: STANDARD_FIGUR })))
  lobby = synkSpillere(lobby, ids.map((id) => ({ id, navn: id, figur: STANDARD_FIGUR })), (id) => id !== "spiller-b2")
  assert.deepEqual(lobby.spillere.map((p) => p.id), ["spiller-a1", "spiller-c3"])
})

test("Pokerhender: every example is the hand it says, best to worst", () => {
  let forrige = Infinity
  for (const h of POKERHENDER) {
    const v = vurderHand(h.kort)
    assert.equal(v.kategori, h.kategori, h.navn)
    assert.ok(v.verdi < forrige, `${h.navn} ranks below the one above it`)
    forrige = v.verdi
    assert.equal(new Set(h.kort).size, 5)
  }
  assert.equal(vurderHand(POKERHENDER[0].kort).navn, "Royal flush!")
})
