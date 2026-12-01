import assert from "node:assert/strict"
import { test } from "node:test"
import { stegernDager } from "../features/spill/data/stegern"
import { stegernDuellBank } from "../features/spill/data/stegern-duell"
import { sp } from "../features/spill/data/stegern/typer"
import type { EnSp } from "../features/spill/data/stegern/en-typer"
import { leggTilDager } from "../features/spill/lib/dag"
import {
  byggOppgave,
  dagFor,
  engelskFor,
  erGjentatt,
  finnAlternativ,
  forslagForOppgave,
  forslagForOppgaveEn,
  sjetteNr,
  vurderSvar,
  type Oppgave,
} from "../features/spill/lib/server/stegern-logikk"
import { STEGERN_START } from "../features/spill/lib/stegern"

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

// ---- English: the twins (data/stegern/en-typer.ts) ----

const nivaa = (o: Oppgave, tekst: string) => {
  const i = finnAlternativ(o, tekst)
  return i === null ? 0 : o.alternativer[i].nivaa
}
const medEngelsk = (tekst: string, svar: string, en: EnSp, ekstra: Parameters<typeof sp>[2] = {}) => byggOppgave(sp(tekst, svar, ekstra), { en })

test("6/7-stegern engelsk: et engelsk alias gir det norske svarets nivå, også i flertall og med artikkel", () => {
  const o = medEngelsk("Nevn en frukt", "eple/epler, banan | pære | plomme | | ", { tekst: "Name a fruit", alias: { eple: "apple/apples", pære: "pear", plomme: "plum" } })
  assert.equal(vis(o, "apple"), "eple")
  assert.equal(nivaa(o, "Apples"), 1)
  assert.equal(nivaa(o, "an apple"), 1)
  assert.equal(nivaa(o, "pears"), 2)
  assert.equal(nivaa(o, "plums"), 3)
  // A typo in an English name is caught too, and Norwegian still works as before.
  assert.equal(vis(o, "aple"), "eple")
  assert.equal(vis(o, "pære"), "pære")
  assert.equal(vis(o, "epler"), "eple")
  // The English name is what English players see.
  assert.equal(o.alternativer[finnAlternativ(o, "eple")!].en, "apple")
})

test("6/7-stegern engelsk: tvillingens egen liste godtas ved siden av den norske, med egne nivåer", () => {
  const o = medEngelsk(
    "Nevn et ord som rimer på «sol»",
    "pol, bol | stol | fiol | | ",
    { tekst: "Name a word that rhymes with “sun”", svar: "fun, run | bun | | | spun", nei: "son" },
    { streng: true },
  )
  assert.equal(nivaa(o, "fun"), 1)
  assert.equal(nivaa(o, "bun"), 2)
  assert.equal(nivaa(o, "spun"), 5)
  assert.equal(nivaa(o, "stol"), 2)
  // Exact only on a strict prompt, and the English look-alike is rejected.
  assert.equal(nivaa(o, "funn"), 0)
  assert.equal(nivaa(o, "son"), 0)
  // Empty tiers in the English list are fine.
  assert.doesNotThrow(() => medEngelsk("Test", "a | | | | ", { tekst: "Test", svar: " | hei | | | " }))
})

test("6/7-stegern engelsk: engelske nei-ord avvises, og et engelsk ord fra banken leses ikke som en norsk skrivefeil", () => {
  // "bear" (bjørn in the twins) is one letter from "baer", but an English word is never a Norwegian typo.
  assert.equal(vis(byggOppgave(sp("Nevn et bær", "blåbær, bær | | | | "), { en: null }), "bear"), null)
  const hest = sp("Nevn et husdyr", "hest, ku | | | | ")
  assert.equal(vis(byggOppgave(hest, { en: null }), "hast"), "hest")
  assert.equal(vis(byggOppgave(hest, { en: { tekst: "Name a farm animal", alias: { hest: "horse" }, nei: "hast" } }), "hast"), null)
  // "genie" (Ånden in the Disney twin) is no and (duck), but an English word can still match by spelling.
  assert.equal(vis(oppgaveFor("Nevn en fugl som finnes i Norge"), "genie"), null)
  assert.equal(vis(byggOppgave(sp("Nevn en blomst", "rose, krysantemum | | | | "), { en: null }), "chrysanthemum"), "krysantemum")
})

test("6/7-stegern engelsk: forslag («Did you mean») vises med det engelske navnet", () => {
  const o = medEngelsk("Nevn en frukt", "eple, appelsin | pære | | | ", { tekst: "Name a fruit", alias: { eple: "apple", appelsin: "orange" } })
  assert.deepEqual(forslagForOppgaveEn(o, "appel"), ["apple"])
  assert.deepEqual(forslagForOppgave(o, "epel"), ["eple"])
})

test("6/7-stegern engelsk: dagens svar har engelsk navn og avsløring, og spørsmål 6 godtar svaret på det andre språket", () => {
  const v = vurderSvar(STEGERN_START, 0, "apple")
  assert.equal(v.treff, "eple")
  assert.equal(v.treffEn, "apple")
  assert.equal(v.nivaa, 1)
  assert.ok(v.vanligsteEn?.includes("apple"), String(v.vanligsteEn))
  assert.ok(v.vanligste.includes("eple"))
  assert.equal(v.antall, v.antallEn)

  // A day whose question 6 asks about a prompt with an English alias: "eple" then "apple" is the same answer.
  let funnet = false
  for (let i = 0; i < 120 && !funnet; i++) {
    const dato = leggTilDager(STEGERN_START, i)
    const s = dagFor(dato).sporsmal[sjetteNr(dato) - 1]
    const alias = Object.entries(engelskFor(s)?.alias ?? {})[0]
    if (!alias) continue
    const [norsk, engelsk] = [alias[0], alias[1].split("/")[0]]
    assert.ok(erGjentatt(dato, norsk, engelsk), `${dato}: ${norsk} → ${engelsk}`)
    assert.ok(erGjentatt(dato, engelsk, norsk), `${dato}: ${engelsk} → ${norsk}`)
    funnet = true
  }
  assert.ok(funnet)
})
