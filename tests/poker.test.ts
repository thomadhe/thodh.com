import assert from "node:assert/strict"
import test from "node:test"
import { STANDARD_FIGUR } from "../features/spill/lib/duell/figur"
import { vurderHand } from "../features/spill/lib/poker/kort"
import {
  apneNesteGate,
  beregnPotter,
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
  utforHandling,
} from "../features/spill/lib/poker/spill"
import {
  avgjorShowdown,
  delGate,
  hentMineKort,
  opprettHandToken,
  utledSpillerId,
  verifiserAvslortKort,
} from "../features/spill/lib/server/poker-logikk"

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
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 0 })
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
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 0 })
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

test("max one buy-in: a busted player is out, and the ledger tracks net profit/loss", () => {
  let s = startPokerStatus({ startStack: 500, litenBlind: 10, tidSek: 0 })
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
  // One buy-in per player: a busted player cannot buy in again
  assert.equal(kanKjopeInn(s, s.spillere[0]), false)
  s = rebuySpiller(s, "a")
  assert.equal(s.spillere[0].stack, 0)
  assert.equal(s.spillere[0].innkjop, 500)
  // Player with chips cannot rebuy
  const uendret = rebuySpiller(s, "b")
  assert.equal(uendret.spillere[1].stack, 1000)

  const linjer = regnskap(s.spillere)
  assert.equal(linjer[0].id, "b")
  assert.equal(linjer[0].netto, 500)
  assert.equal(linjer[1].id, "a")
  assert.equal(linjer[1].netto, -500)
})

test("stateless server dealer prevents peeking, collisions, and forged showdown cards", () => {
  const hemA = "super-hemmelig-a-1234567890"
  const hemB = "super-hemmelig-b-1234567890"
  const hemC = "super-hemmelig-c-1234567890"
  const idA = utledSpillerId(hemA)
  const idB = utledSpillerId(hemB)
  const idC = utledSpillerId(hemC)

  const handToken = opprettHandToken("KRTB", 1, [idA, idB, idC])

  const kortA = hentMineKort(handToken, hemA)
  const kortB = hentMineKort(handToken, hemB)
  const kortC = hentMineKort(handToken, hemC)
  assert.ok(kortA && kortB && kortC)
  assert.equal(kortA.id, idA)

  // Unknown player secret is rejected
  assert.equal(hentMineKort(handToken, "ukjent-spiller-hemmelighet"), null)

  // Deal flop -> turn -> river and verify zero card duplicates across all 6 hole cards + 5 board cards
  const flop = delGate(handToken, "flop")
  assert.ok(flop && flop.bord.length === 3)
  const turn = delGate(handToken, "turn", flop.gateToken)
  assert.ok(turn && turn.bord.length === 4)
  const river = delGate(handToken, "river", turn.gateToken)
  assert.ok(river && river.bord.length === 5)

  // Cannot skip directly to river without turn token
  assert.equal(delGate(handToken, "river", flop.gateToken), null)

  const alle11 = [...kortA.kort, ...kortB.kort, ...kortC.kort, ...river.bord]
  assert.equal(new Set(alle11).size, 11, "All dealt hole and community cards must be unique")

  // Valid showdown succeeds
  const showdown = avgjorShowdown(handToken, river.gateToken, [
    { id: idA, kort: kortA.kort, bevis: kortA.bevis },
    { id: idB, kort: kortB.kort, bevis: kortB.bevis },
  ])
  assert.ok(showdown && showdown.length === 2)

  // Tampering with a card invalidates the proof
  const forfalsketKort: [number, number] = [(kortA.kort[0] + 1) % 52, kortA.kort[1]]
  assert.equal(
    avgjorShowdown(handToken, river.gateToken, [
      { id: idA, kort: forfalsketKort, bevis: kortA.bevis },
    ]),
    null,
  )

  // Voluntary card reveal verification
  assert.equal(verifiserAvslortKort(handToken, idA, kortA.kort, kortA.bevis), true)
  assert.equal(verifiserAvslortKort(handToken, idA, forfalsketKort, kortA.bevis), false)

  // End-to-end startShowdown -> fullforShowdown integration
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 0 })
  s = synkSpillere(s, [
    { id: idA, navn: "A", figur: STANDARD_FIGUR },
    { id: idB, navn: "B", figur: STANDARD_FIGUR },
  ])
  s = startNyHand(s, handToken, 100)
  s = utforHandling(s, idA, { type: "call" }, 101)
  s = utforHandling(s, idB, { type: "check" }, 102)
  s = apneNesteGate(s, "flop", flop.bord, flop.gateToken, 103)
  s = utforHandling(s, idB, { type: "check" }, 104)
  s = utforHandling(s, idA, { type: "check" }, 105)
  s = apneNesteGate(s, "turn", turn.bord, turn.gateToken, 106)
  s = utforHandling(s, idB, { type: "check" }, 107)
  s = utforHandling(s, idA, { type: "check" }, 108)
  s = apneNesteGate(s, "river", river.bord, river.gateToken, 109)
  s = utforHandling(s, idB, { type: "check" }, 110)
  s = utforHandling(s, idA, { type: "check" }, 111)
  s = startShowdown(s)
  s = fullforShowdown(s, showdown)
  assert.equal(s.fase, "oppgjor")
  assert.equal(s.spillere[0].stack + s.spillere[1].stack, 2000)
})
