import assert from "node:assert/strict"
import { test } from "node:test"
import { stegernDager } from "../features/spill/data/stegern"
import { stegernDuellBank } from "../features/spill/data/stegern-duell"
import { sp } from "../features/spill/data/stegern/typer"
import type { EnSp } from "../features/spill/data/stegern/en-typer"
import { leggTilDager } from "../features/spill/lib/dag"
import {
  brukTvillinger,
  byggOppgave,
  dagFor,
  engelskFor,
  erGjentatt,
  finnAlternativ,
  forslagForOppgave,
  normaliser,
  oppgave,
  sjetteNr,
  stegernDuellDom,
  vurderSvar,
  type Oppgave,
} from "../features/spill/lib/server/stegern-logikk"
import { STEGERN_START } from "../features/spill/lib/stegern"
import { provetekster } from "./stegern-tvilling"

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

// ---- One language per game: Norwegian as before, English by the twins (data/stegern/en-typer.ts) ----

const allePrompter = [...stegernDager.flatMap((d) => [...d.sporsmal, d.finale]), ...stegernDuellBank]

test("6/7-stegern: norsk spill gir de samme svarene med og uten de engelske tvillingene", () => {
  // Every Norwegian name, every English name of the twin, and typos and inflections of a spread of both.
  const tekster = allePrompter.map((s) => provetekster(s, engelskFor(s), 2))
  assert.ok(tekster.flat().length > 200_000, String(tekster.flat().length))
  const kjor = () =>
    allePrompter.map((s, n) => {
      const o = oppgave(s)
      // Suggestions ("Mente du") on every seventh text, which keeps the run short.
      return tekster[n].map((t, k) => (k % 7 === 0 ? `${finnAlternativ(o, t)}|${forslagForOppgave(o, t).join("/")}` : finnAlternativ(o, t)))
    })
  // With the twins, the English side of every prompt is built first, so anything it could share is in place.
  for (const s of allePrompter) finnAlternativ(oppgave(s, "en"), "qqq zzz")
  assert.ok(engelskFor(allePrompter[0]))
  const med = kjor()
  let uten: ReturnType<typeof kjor>
  try {
    brukTvillinger(false)
    assert.equal(engelskFor(allePrompter[0]), undefined)
    uten = kjor()
  } finally {
    brukTvillinger(true)
  }
  const feil: string[] = []
  med.forEach((liste, n) =>
    liste.forEach((r, k) => {
      if (r !== uten[n][k] && feil.length < 20) feil.push(`${allePrompter[n].tekst}: «${tekster[n][k]}» ${r} mot ${uten[n][k]}`)
    }),
  )
  assert.deepEqual(feil, [])
})

const nivaa = (o: Oppgave, tekst: string) => {
  const i = finnAlternativ(o, tekst)
  return i === null ? 0 : o.alternativer[i].nivaa
}
const medEngelsk = (tekst: string, svar: string, en: EnSp, ekstra: Parameters<typeof sp>[2] = {}) => {
  const s = sp(tekst, svar, ekstra)
  return { no: byggOppgave(s), en: byggOppgave(s, { sprak: "en", en }) }
}

test("6/7-stegern engelsk: dagens frukt godtar apple og mango, ikke eple, og norsk godtar ikke apple", () => {
  const dato = STEGERN_START
  assert.equal(dagFor(dato).sporsmal[0].tekst, "Nevn en frukt")
  const apple = vurderSvar(dato, 0, "apple", "en")
  assert.equal(apple.nivaa, 1)
  assert.equal(apple.treff, "eple")
  assert.equal(apple.treffEn, "apple")
  assert.ok(apple.vanligsteEn?.includes("apple"), String(apple.vanligsteEn))
  assert.ok(apple.vanligste.includes("eple"))
  assert.equal(apple.antall, apple.antallEn)
  assert.equal(vurderSvar(dato, 0, "Apples", "en").nivaa, 1)
  assert.equal(vurderSvar(dato, 0, "an apple", "en").nivaa, 1)
  assert.equal(vurderSvar(dato, 0, "aple", "en").nivaa, 1)
  assert.equal(vurderSvar(dato, 0, "eple", "en").nivaa, 0)
  assert.equal(vurderSvar(dato, 0, "epler", "en").nivaa, 0)
  // No English alias: mango is mango in both languages.
  assert.ok(vurderSvar(dato, 0, "mango", "en").nivaa > 0)
  assert.equal(vurderSvar(dato, 0, "mango", "en").nivaa, vurderSvar(dato, 0, "mango").nivaa)
  // Norwegian is played in Norwegian.
  assert.equal(vurderSvar(dato, 0, "eple").nivaa, 1)
  assert.equal(vurderSvar(dato, 0, "apple").nivaa, 0)
  assert.equal(vurderSvar(dato, 0, "apple", "no").treffEn, null)
  assert.equal(vurderSvar(dato, 0, "eple").treffEn, "apple")
})

test("6/7-stegern engelsk: et land godtas på spillets språk", () => {
  const s = allePrompter.find((x) => x.tekst === "Nevn et land i Europa")
  assert.ok(s)
  const [no, en] = [oppgave(s, "no"), oppgave(s, "en")]
  assert.equal(en.alternativer[finnAlternativ(en, "Germany")!].vis, "Tyskland")
  assert.equal(en.alternativer[finnAlternativ(en, "Germany")!].en, "Germany")
  assert.equal(finnAlternativ(en, "Tyskland"), null)
  // A Norwegian-only name is no near miss of the English one either ("Kroatia" for Croatia).
  assert.equal(finnAlternativ(en, "Kroatia"), null)
  assert.notEqual(finnAlternativ(en, "Croatai"), null)
  assert.notEqual(finnAlternativ(en, "Holland"), null)
  assert.equal(nivaa(en, "Germany"), nivaa(no, "Tyskland"))
  assert.equal(no.alternativer[finnAlternativ(no, "Tyskland")!].vis, "Tyskland")
  // Norwegian games have always taken a country's English name from the country data (geografi.ts `en`), long
  // before the English twins: that stays exactly as it was.
  assert.equal(no.alternativer[finnAlternativ(no, "Germany")!].vis, "Tyskland")
  assert.deepEqual(forslagForOppgave(en, "Germnay"), ["Germany"])
  assert.deepEqual(forslagForOppgave(no, "Tysklnd"), ["Tyskland"])
})

test("6/7-stegern engelsk: engelske alias med norske nivåer, norske navn bare når svaret mangler engelsk alias", () => {
  const { no, en } = medEngelsk("Nevn en frukt", "eple/epler/apple, banan | pære | plomme, kiwi | | ", {
    tekst: "Name a fruit",
    alias: { eple: "apple/apples", pære: "pear", plomme: "plum" },
    nei: "hast",
  })
  assert.equal(nivaa(en, "apple"), 1)
  assert.equal(nivaa(en, "pears"), 2)
  assert.equal(nivaa(en, "the plum"), 3)
  // No English alias: the Norwegian names count.
  assert.equal(nivaa(en, "banan"), 1)
  assert.equal(nivaa(en, "kiwi"), 3)
  // A Norwegian-only name of an answer with an English alias is wrong in English, also as a near miss or inflected.
  assert.equal(nivaa(en, "eple"), 0)
  assert.equal(nivaa(en, "epler"), 0)
  assert.equal(nivaa(en, "eplet"), 0)
  assert.equal(nivaa(en, "pære"), 0)
  assert.equal(nivaa(en, "plommer"), 0)
  // Typos only against the English names, and English look-alikes are rejected.
  assert.equal(nivaa(en, "aple"), 1)
  assert.equal(nivaa(en, "hast"), 0)
  // The English name is what English players see, also in "Did you mean".
  assert.equal(en.alternativer[finnAlternativ(en, "apple")!].en, "apple")
  assert.deepEqual(forslagForOppgave(en, "appel"), ["apple"])
  assert.deepEqual(forslagForOppgave(en, "epel"), [])
  assert.deepEqual(forslagForOppgave(no, "epel"), ["eple"])
  // Norwegian is untouched by the twin: "apple" counts only because the Norwegian list names it.
  assert.equal(nivaa(no, "apple"), 1)
  assert.equal(nivaa(no, "pear"), 0)
  assert.equal(nivaa(no, "plommer"), 3)
})

test("6/7-stegern engelsk: tvillingens egen liste erstatter den norske i engelske spill", () => {
  const { no, en } = medEngelsk(
    "Nevn et ord som rimer på «sol»",
    "pol, bol | stol | fiol | | ",
    { tekst: "Name a word that rhymes with “sun”", svar: "fun, run | bun | | | spun", nei: "son" },
    { streng: true },
  )
  assert.equal(nivaa(en, "fun"), 1)
  assert.equal(nivaa(en, "bun"), 2)
  assert.equal(nivaa(en, "spun"), 5)
  assert.equal(nivaa(en, "stol"), 0)
  assert.equal(nivaa(no, "stol"), 2)
  assert.equal(nivaa(no, "fun"), 0)
  // Exact only on a strict prompt, and the English look-alike is rejected.
  assert.equal(nivaa(en, "funn"), 0)
  assert.equal(nivaa(en, "son"), 0)
  // Empty tiers in the English list are fine.
  assert.doesNotThrow(() => byggOppgave(sp("Test", "a | | | | "), { sprak: "en", en: { tekst: "Test", svar: " | hei | | | " } }))
})

test("6/7-stegern engelsk: en norsk forbokstav-liste over land leses med de engelske navnene", () => {
  const { no, en } = medEngelsk("Nevn et land som begynner på J", "#JP | #JM | @start:J | | ", { tekst: "Name a country that begins with J" })
  assert.equal(nivaa(en, "Japan"), 1)
  assert.equal(nivaa(en, "Jamaica"), 2)
  assert.equal(nivaa(en, "Jordan"), 3)
  // Jemen starts with J only in Norwegian.
  assert.equal(nivaa(en, "Yemen"), 0)
  assert.equal(nivaa(no, "Jemen"), 3)
})

test("6/7-stegern engelsk: spørsmål 6 godtar samme svar på spillets språk, ikke det andre", () => {
  let funnet = false
  for (let i = 0; i < 400 && !funnet; i++) {
    const dato = leggTilDager(STEGERN_START, i)
    const s = dagFor(dato).sporsmal[sjetteNr(dato) - 1]
    for (const [norsk, liste] of Object.entries(engelskFor(s)?.alias ?? {})) {
      const [e1, e2] = liste.split("/").map((x) => x.trim())
      if (!e2 || normaliser(e1) === normaliser(e2) || e1[0].toLowerCase() === norsk[0].toLowerCase()) continue
      assert.ok(erGjentatt(dato, e1, e2, "en"), `${dato}: ${e1} → ${e2}`)
      assert.ok(erGjentatt(dato, norsk, norsk, "no"), `${dato}: ${norsk}`)
      assert.ok(!erGjentatt(dato, norsk, e1, "no"), `${dato}: ${norsk} → ${e1} (norsk)`)
      assert.ok(!erGjentatt(dato, e1, norsk, "en"), `${dato}: ${e1} → ${norsk} (engelsk)`)
      funnet = true
      break
    }
  }
  assert.ok(funnet)
  assert.ok(erGjentatt(STEGERN_START, "", "nothing", "en"))
  assert.ok(erGjentatt(STEGERN_START, "", "ingenting", "no"))
})

test("6/7-stegern engelsk: hver spiller i en duell dømmes på sitt eget språk", () => {
  const p = { kode: "BCDF", runde: 0, i: 0, dato: STEGERN_START, nr: 0, id: "a", svar: "apple" }
  const en = stegernDuellDom({ ...p, sprak: "en" })
  assert.equal(en.vurdering.nivaa, 1)
  assert.equal(JSON.parse(en.dom.j).sp, "en")
  assert.equal(JSON.parse(en.dom.j).tr, "eple")
  const no = stegernDuellDom(p)
  assert.equal(no.vurdering.nivaa, 0)
  assert.equal(JSON.parse(no.dom.j).sp, undefined)
  // The same answer in either language has the same `tr`, so Startpistolen sees "apple" after "eple" as said.
  assert.equal(JSON.parse(stegernDuellDom({ ...p, svar: "eple" }).dom.j).tr, "eple")
})
