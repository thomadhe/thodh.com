import assert from "node:assert/strict"
import { test } from "node:test"
import { stegernDager } from "../features/spill/data/stegern"
import { stegernDuellBank } from "../features/spill/data/stegern-duell"
import { sp } from "../features/spill/data/stegern/typer"
import { byggOppgave, finnAlternativ, type Oppgave } from "../features/spill/lib/server/stegern-logikk"

// Catch-rate regressions: valid answers players type that used to be rejected, and wrong answers that must stay
// rejected. Only synthetic prompts, days 1–27 (played before these rules were written) and the duel bank are used.

const spilte = [...stegernDager.slice(0, 27).flatMap((d) => [...d.sporsmal, d.finale]), ...stegernDuellBank]
const oppgaveFor = (tekst: string): Oppgave => {
  const s = spilte.find((x) => x.tekst === tekst)
  assert.ok(s, `fant ikke ${tekst}`)
  return byggOppgave(s)
}
const vis = (o: Oppgave, tekst: string) => {
  const i = finnAlternativ(o, tekst)
  return i === null ? null : o.alternativer[i].vis
}
const syn = (tekst: string, svar: string) => byggOppgave(sp(tekst, svar))

test("6/7-stegern fangst: korte ord på -e bøyes, og korte stammer tåler -en/-et", () => {
  const fugl = syn("Test", "due, bie, måke, rype | | | | ")
  assert.equal(vis(fugl, "duer"), "due")
  assert.equal(vis(fugl, "bien"), "bie")
  assert.equal(vis(fugl, "måkene"), "måke")
  assert.equal(vis(fugl, "ryper"), "rype")
  assert.equal(vis(syn("Test", "vok | | | | "), "voken"), "vok")
  // "-er" still needs a stem of four letters: "maler" is no "mål".
  assert.equal(vis(syn("Test", "mål | | | | "), "maler"), null)
})

test("6/7-stegern fangst: sammensatte ord som ender på et svar", () => {
  const o = syn("Test", "maur, gitar, lege, ingeniør, sel | | | | ")
  assert.equal(vis(o, "brannmaur"), "maur")
  assert.equal(vis(o, "akustisk gitar"), "gitar")
  assert.equal(vis(o, "fastlege"), "lege")
  assert.equal(vis(o, "dataingeniør"), "ingeniør")
  // Three-letter heads are too risky: a "pensel" is no seal.
  assert.equal(vis(o, "pensel"), null)
})

test("6/7-stegern fangst: kategoriordet i spørsmålet kan henge på svaret", () => {
  assert.equal(vis(syn("Nevn en slange", "boa, kobra | | | | "), "boaslange"), "boa")
  assert.equal(vis(syn("Nevn et brettspill", "sjakk, dam | | | | "), "sjakkspill"), "sjakk")
  assert.equal(vis(syn("Nevn et ølmerke eller et bryggeri", "Ringnes, Mack | | | | "), "Ringnes bryggeri"), "Ringnes")
  assert.equal(vis(syn("Nevn et ølmerke eller et bryggeri", "Ringnes, Mack | | | | "), "Mack øl"), "Mack")
  assert.equal(vis(syn("Nevn en sykdom", "Alzheimer | | | | "), "Alzheimers sykdom"), "Alzheimer")
  // Geography nouns are never stripped: "Finland" is not "fin" + land.
  assert.equal(vis(syn("Nevn et land i Europa", "fin | | | | "), "Finland"), null)
})

test("6/7-stegern fangst: personnavn med samme fornavnsinitial, titler og jr./sr.", () => {
  const p = syn("Nevn en amerikansk president", "Abraham Lincoln, Bill Clinton, George W. Bush/Bush | | | | ")
  assert.equal(vis(p, "Abe Lincoln"), "Abraham Lincoln")
  assert.equal(vis(p, "Bush jr."), "George W. Bush")
  assert.equal(vis(p, "Hillary Clinton"), null)
  assert.equal(vis(syn("Nevn en Disney-prinsesse", "Jasmin, Tiana | | | | "), "Prinsesse Jasmin"), "Jasmin")
})

test("6/7-stegern fangst: bøyninger og andre navn fra banken", () => {
  assert.equal(vis(oppgaveFor("Nevn en frukt"), "mandariner"), "mandarin")
  assert.equal(vis(oppgaveFor("Nevn et kattedyr"), "løver"), "løve")
  assert.equal(vis(oppgaveFor("Nevn en dessert"), "smultringer"), "donut")
  assert.equal(vis(oppgaveFor("Nevn en fugl som finnes i Norge"), "gjess"), "gås")
})

test("6/7-stegern fangst: like navn på ulike ting godtas ikke", () => {
  // A word that is its own headword is no plural: "morter" is no "mort", "fisker" no "fisk".
  assert.equal(vis(oppgaveFor("Nevn et yrke"), "fisk"), null)
  // A club and a town, a spirit and a duck: one shared name is not enough.
  assert.equal(vis(oppgaveFor("Nevn en norsk by"), "Glimt"), null)
  assert.equal(vis(oppgaveFor("Nevn en fugl som finnes i Norge"), "genie"), null)
})

test("6/7-stegern fangst: nye alias og svar i testede kategorier", () => {
  assert.equal(vis(oppgaveFor("Nevn en øy i Middelhavet"), "Sicily"), "Sicilia")
  assert.equal(vis(oppgaveFor("Nevn en elv i Europa"), "Thames"), "Themsen")
  assert.equal(vis(oppgaveFor("Nevn et sosialt medium eller en meldingsapp"), "Insta"), "Instagram")
  assert.notEqual(vis(oppgaveFor("Nevn et kjøkkenredskap"), "gaffel"), null)
  assert.equal(vis(oppgaveFor("Nevn en idrett i sommer-OL"), "spydkast"), "friidrett")
  assert.notEqual(vis(oppgaveFor("Nevn et yrke"), "låsesmed"), null)
  assert.equal(vis(oppgaveFor("Nevn en sykdom"), "sukkersyke"), "diabetes")
})

test("6/7-stegern fangst: vanlige feil svar avvises fortsatt", () => {
  assert.equal(vis(oppgaveFor("Nevn en idrett i sommer-OL"), "langrenn"), null)
  assert.equal(vis(oppgaveFor("Nevn en kjent fotballspiller (ikke norsk)"), "Erling Haaland"), null)
  assert.equal(vis(oppgaveFor("Nevn en amerikansk president"), "Hillary Clinton"), null)
  assert.equal(vis(oppgaveFor("Nevn et insekt"), "edderkopp"), null)
  assert.equal(vis(oppgaveFor("Nevn et yrke"), "student"), null)
})
