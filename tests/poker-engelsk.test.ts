import assert from "node:assert/strict"
import test from "node:test"
import { STANDARD_FIGUR } from "../features/spill/lib/duell/figur"
import { vurderHand } from "../features/spill/lib/poker/kort"
import { POKERHENDER, POKERREGLER } from "../features/spill/lib/poker/regler"
import {
  apneNesteGate,
  engelskNavn,
  fullforShowdown,
  handlingEtikett,
  lesPokerStatus,
  startNyHand,
  startPokerStatus,
  startShowdown,
  statusMelding,
  synkSpillere,
  utforHandling,
  visNavn,
  type PokerStatus,
} from "../features/spill/lib/poker/spill"

// Card code: rank + 13 * suit (rank 0 = two .. 12 = ace; suit 0..3 = spades, hearts, diamonds, clubs).
const k = (rang: number, farge: number) => rang + 13 * farge

/** Words that only show up in the Norwegian texts, so an English text holding one was left untranslated. */
const NORSKE_ORD = /\b(og|til|vant|foldet|checket|callet|bettet|raiset|gikk|på|bordet|kortene|alle|andre|hånd|delt|pott|like|par|høyt|kort)\b|[æøå]/i

test("every poker hand and rule in the reference has an English twin", () => {
  for (const h of POKERHENDER) {
    assert.ok(h.navnEn.trim(), `${h.navn} has no English name`)
    assert.ok(h.tekstEn.trim(), `${h.navn} has no English text`)
    assert.doesNotMatch(`${h.navnEn} ${h.tekstEn}`, /[æøå]/i)
    // The example hand really is the hand it names, in both languages' evaluator.
    assert.equal(vurderHand(h.kort).kategori, h.kategori, h.navnEn)
  }
  assert.equal(new Set(POKERHENDER.map((h) => h.navnEn)).size, POKERHENDER.length)
  for (const r of POKERREGLER) {
    assert.ok(r.tittelEn.trim() && r.tekstEn.trim(), `${r.tittel} has no English`)
    assert.doesNotMatch(`${r.tittelEn} ${r.tekstEn}`, /[æøå]/i)
  }
})

test("hand names come in English next to the unchanged Norwegian", () => {
  const tilfeller: { kort: number[]; no: string; en: string }[] = [
    { kort: [k(12, 0), k(11, 0), k(10, 0), k(9, 0), k(8, 0)], no: "Royal flush!", en: "Royal flush!" },
    { kort: [k(7, 1), k(6, 1), k(5, 1), k(4, 1), k(3, 1)], no: "Straight flush til ni", en: "Straight flush, nine high" },
    { kort: [k(11, 0), k(11, 1), k(11, 2), k(11, 3), k(3, 0)], no: "Fire like, konger", en: "Four of a kind, kings" },
    { kort: [k(10, 0), k(10, 1), k(10, 2), k(2, 3), k(2, 0)], no: "Fullt hus, damer over firere", en: "Full house, queens full of fours" },
    { kort: [k(12, 2), k(9, 2), k(6, 2), k(4, 2), k(0, 2)], no: "Flush, ess høy", en: "Flush, ace high" },
    { kort: [k(12, 0), k(0, 1), k(1, 2), k(2, 3), k(3, 0)], no: "Straight til fem", en: "Straight, five high" },
    { kort: [k(5, 0), k(5, 1), k(5, 2), k(11, 3), k(0, 0)], no: "Tre like, sjuere", en: "Three of a kind, sevens" },
    { kort: [k(9, 0), k(9, 2), k(3, 1), k(3, 3), k(12, 0)], no: "To par, knekter og femmere", en: "Two pair, jacks and fives" },
    { kort: [k(8, 1), k(8, 0), k(11, 2), k(4, 3), k(1, 1)], no: "Par i tiere", en: "Pair of tens" },
    { kort: [k(12, 3), k(10, 2), k(7, 0), k(4, 1), k(1, 3)], no: "Høyt kort, ess", en: "High card, ace" },
  ]
  for (const t of tilfeller) {
    const v = vurderHand(t.kort)
    assert.equal(v.navn, t.no)
    assert.equal(v.navnEn, t.en)
  }
  // Seven cards: the English name follows the best five, like the Norwegian.
  const sju = vurderHand([k(10, 0), k(10, 1), k(10, 2), k(2, 3), k(2, 0), k(5, 1), k(7, 2)])
  assert.equal(sju.navnEn, "Full house, queens full of fours")
})

function bordMedTre(): PokerStatus {
  let s = startPokerStatus({ startStack: 1000, litenBlind: 10, tidSek: 0, bareVenner: false })
  s = synkSpillere(s, [
    { id: "spiller-a", navn: "Ada", figur: STANDARD_FIGUR },
    { id: "spiller-b", navn: "", figur: STANDARD_FIGUR },
    { id: "spiller-c", navn: "Cy", figur: STANDARD_FIGUR },
  ])
  return s
}

test("every table headline the host writes has an English version", () => {
  let s = bordMedTre()
  assert.equal(s.spillere[1].navn, "Spiller 2")
  s = startNyHand(s, "token", 100)
  assert.equal(s.melding, "Hånd #1 · Blinds 10/20")
  assert.equal(s.meldingEn, "Hand #1 · Blinds 10/20")

  const tur = () => s.spillere[s.turIdx]
  const forste = tur()
  s = utforHandling(s, forste.id, { type: "raise", til: 60 }, 101)
  assert.equal(s.melding, `${forste.navn} raiset til 60`)
  assert.equal(s.meldingEn, `${engelskNavn(forste.navn)} raised to 60`)

  const andre = tur()
  s = utforHandling(s, andre.id, { type: "call" }, 102)
  assert.equal(s.meldingEn, `${engelskNavn(andre.navn)} called 60`)

  const tredje = tur()
  s = utforHandling(s, tredje.id, { type: "fold" }, 103)
  assert.equal(s.meldingEn, `${engelskNavn(tredje.navn)} folded`)

  s = apneNesteGate(s, "flop", [k(0, 0), k(5, 1), k(9, 2)], "gate", 104)
  assert.equal(s.melding, "Flop på bordet")
  assert.equal(s.meldingEn, "Flop on the board")

  const a = tur()
  s = utforHandling(s, a.id, { type: "check" }, 105)
  assert.equal(s.meldingEn, `${engelskNavn(a.navn)} checked`)
  const b = tur()
  s = utforHandling(s, b.id, { type: "raise", til: 40 }, 106)
  assert.equal(s.meldingEn, `${engelskNavn(b.navn)} bet 40`)
  s = utforHandling(s, tur().id, { type: "fold" }, 107)
  assert.match(s.meldingEn, /^.+ won \d+ \(everyone else folded\)$/)
  assert.equal(s.vinnere[0].handNavnEn, "Everyone else folded")

  for (const tekst of [s.meldingEn]) assert.doesNotMatch(tekst.replace(/Ada|Cy|Player \d/g, ""), NORSKE_ORD)
})

test("showdown headlines name the winning hand in English", () => {
  let s = bordMedTre()
  s = startNyHand(s, "token", 100)
  s = startShowdown(s)
  assert.equal(s.meldingEn, "Showdown – cards up!")

  const bord = [k(10, 0), k(10, 1), k(2, 3), k(5, 0), k(7, 2)]
  // The big blind gets the full house: only players who put chips in can win them.
  const iHand = s.spillere.filter((p) => p.iHand).sort((x, y) => y.handInnsats - x.handInnsats)
  const hender: [number, number][] = [
    [k(10, 2), k(2, 0)],
    [k(0, 1), k(1, 2)],
    [k(3, 3), k(4, 1)],
  ]
  const vurderinger = iHand.map((p, i) => ({ id: p.id, kort: hender[i], ...vurderHand([...hender[i], ...bord]) }))
  const ferdig = fullforShowdown(s, vurderinger)
  const vinner = ferdig.spillere.find((p) => p.id === ferdig.vinnere[0].id)!
  assert.equal(ferdig.meldingEn, `${engelskNavn(vinner.navn)} won ${ferdig.vinnere[0].gevinst} · Full house, queens full of fours`)
  assert.equal(ferdig.melding, `${vinner.navn} vant ${ferdig.vinnere[0].gevinst} · Fullt hus, damer over firere`)

  // A server without English names: the client works the name out from the best five cards.
  const utenEn = vurderinger.map((v) => ({ ...v, navnEn: undefined }))
  assert.equal(fullforShowdown(s, utenEn).vinnere[0].handNavnEn, "Full house, queens full of fours")

  // Split pot
  const likt = iHand.map((p) => ({ id: p.id, kort: [k(0, 0), k(1, 0)] as [number, number], ...vurderHand(bord) }))
  assert.match(fullforShowdown(s, likt).meldingEn, /^Split pot! /)
})

test("the English headline survives the broadcast, and an older host's status still reads", () => {
  let s = bordMedTre()
  s = startNyHand(s, "token", 100)
  const lest = lesPokerStatus(JSON.parse(JSON.stringify(s)))
  assert.ok(lest)
  assert.equal(lest.meldingEn, "Hand #1 · Blinds 10/20")
  assert.equal(statusMelding(lest, true), "Hand #1 · Blinds 10/20")
  assert.equal(statusMelding(lest, false), "Hånd #1 · Blinds 10/20")

  const gammel = JSON.parse(JSON.stringify(s)) as Record<string, unknown>
  delete gammel.meldingEn
  const lestGammel = lesPokerStatus(gammel)
  assert.ok(lestGammel)
  assert.equal(lestGammel.meldingEn, "")
  assert.equal(statusMelding(lestGammel, true), "Hånd #1 · Blinds 10/20")

  const ferdig = fullforShowdown(startShowdown(s), [])
  const medVinner = { ...ferdig, vinnere: [{ id: s.spillere[0].id, gevinst: 30, handNavn: "Par i tiere", handNavnEn: "Pair of tens" }] }
  assert.equal(lesPokerStatus(JSON.parse(JSON.stringify(medVinner)))?.vinnere[0].handNavnEn, "Pair of tens")
})

test("badges and stand-in names read in English", () => {
  assert.equal(handlingEtikett("Sitter over", true), "Sitting out")
  assert.equal(handlingEtikett("Sitter over", false), "Sitter over")
  assert.equal(handlingEtikett("Raise 120", true), "Raise 120")
  assert.equal(visNavn("Spiller 3", true), "Player 3")
  assert.equal(visNavn("Spiller 3", false), "Spiller 3")
  assert.equal(visNavn("Spillerkongen", true), "Spillerkongen")
})
