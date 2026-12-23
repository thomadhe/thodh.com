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
  finnPaBegge,
  finnSvar,
  forslagFor,
  forslagForOppgave,
  kanHaOppfolgere,
  normaliser,
  oppgave,
  sjetteNr,
  stegernDuellDom,
  tallIOrd,
  tallordKonflikter,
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
  const fugl = syn("Test", "due, tue, måke, rype | | | | ")
  assert.equal(vis(fugl, "duer"), "due")
  assert.equal(vis(fugl, "tuen"), "tue")
  assert.equal(vis(fugl, "måkene"), "måke")
  assert.equal(vis(fugl, "ryper"), "rype")
  assert.equal(vis(syn("Test", "vok | | | | "), "voken"), "vok")
  // "-er" still needs a stem of four letters: "maler" is no "mål".
  assert.equal(vis(syn("Test", "mål | | | | "), "maler"), null)
})

test("6/7-stegern fangst: sammensatte ord som ender på et svar", () => {
  const o = syn("Test", "maur, gitar, lege, ingeniør, sel | | | | ")
  assert.equal(vis(o, "brannmaur"), "maur")
  assert.equal(vis(o, "venstrehendt gitar"), "gitar")
  assert.equal(vis(o, "polarlege"), "lege")
  assert.equal(vis(o, "fjellingeniør"), "ingeniør")
  // Three-letter heads are too risky: a "pensel" is no seal.
  assert.equal(vis(o, "pensel"), null)
})

test("6/7-stegern fangst: et ord banken kjenner fra et annet spørsmål, er fortsatt samme ord i en annen form", () => {
  // "hunden", "legg" and "soldat" are answers of their own elsewhere; the list has the same word with another ending.
  assert.equal(vis(syn("Test", "hund | | | | "), "hunden"), "hund")
  assert.equal(vis(syn("Test", "legger | | | | "), "legg"), "legger")
  assert.equal(vis(syn("Test", "soldater | | | | "), "soldat"), "soldater")
  // Another word, or the same letters only without æ, ø and å, stays wrong.
  assert.equal(vis(syn("Test", "fisker | | | | "), "fisk"), null)
  assert.equal(vis(syn("Test", "skåler | | | | "), "skal"), null)
  assert.equal(vis(syn("Test", "ale | | | | "), "alene"), null)
  assert.equal(vis(syn("Test", "bar | | | | "), "bare"), null)
})

test("6/7-stegern fangst: en sammensetning som er eget svar på et nært spørsmål, er fortsatt en slags av svaret", () => {
  const dom = (tekst: string, inn: string) => {
    const s = allePrompter.find((x) => x.tekst === tekst)
    assert.ok(s, `fant ikke ${tekst}`)
    return vis(byggOppgave(s), inn)
  }
  for (const [tekst, inn, svar] of [
    ["Nevn et dyr som legger egg", "vannsalamander", "salamander"],
    ["Nevn et dyr som legger egg", "giftslange", "slange"],
    ["Nevn en trekkfugl", "polarterne", "terne"],
    ["Nevn et vinterplagg", "skiskjerf", "skjerf"],
  ])
    assert.ok([svar, inn].includes(dom(tekst, inn) ?? ""), `${tekst}: ${inn}`)
  // The bank never has these beside their last part, or only on prompts far from this one.
  for (const [tekst, inn] of [
    ["Nevn en italiensk rett", "tannpasta"],
    ["Nevn et rovdyr", "koalabjørn"],
    ["Nevn et melkeprodukt", "solkrem"],
    ["Nevn en idrett i sommer-OL", "utforsykling"],
    ["Nevn et dyr man kan ha som kjæledyr", "flodhest"],
  ])
    assert.equal(dom(tekst, inn), null, `${tekst}: ${inn}`)
})

test("6/7-stegern fangst: kategoriordet i spørsmålet kan henge på svaret", () => {
  assert.equal(vis(syn("Nevn en slange", "taipan, kobra | | | | "), "taipanslange"), "taipan")
  // An example no list has: a word listed elsewhere (sjakkspill, on a cabin since 7.1.2027) is only taken where it is written.
  assert.equal(vis(syn("Nevn et brettspill", "othello, dam | | | | "), "othellospill"), "othello")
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

// «Norsk spill gir de samme svarene med og uten de engelske tvillingene» is the slowest check; it lives in
// stegern-tvilling-sammenlign.ts and runs in two halves (stegern-fangst-tvilling-1/2.test.ts) in parallel.

const nivaa = (o: Oppgave, tekst: string) => {
  const i = finnAlternativ(o, tekst)
  return i === null ? 0 : o.alternativer[i].nivaa
}
const medEngelsk = (tekst: string, svar: string, en: EnSp, ekstra: Parameters<typeof sp>[2] = {}) => {
  const s = sp(tekst, svar, ekstra)
  return { no: byggOppgave(s), en: byggOppgave(s, { sprak: "en", en }) }
}

test("6/7-stegern engelsk: dagens frukt godtar begge språk og viser svaret på spillets språk", () => {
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
  // The Norwegian name counts in English too, and is shown by the English one.
  for (const t of ["eple", "epler"]) {
    const v = vurderSvar(dato, 0, t, "en")
    assert.equal(v.nivaa, 1, t)
    assert.equal(v.treffEn, "apple", t)
  }
  // No English alias: mango is mango in both languages.
  assert.ok(vurderSvar(dato, 0, "mango", "en").nivaa > 0)
  assert.equal(vurderSvar(dato, 0, "mango", "en").nivaa, vurderSvar(dato, 0, "mango").nivaa)
  // And the other way: "apple" in a Norwegian game is eple.
  assert.equal(vurderSvar(dato, 0, "eple").nivaa, 1)
  for (const t of ["apple", "apples", "an apple"]) {
    const v = vurderSvar(dato, 0, t)
    assert.equal(v.nivaa, 1, t)
    assert.equal(v.treff, "eple", t)
    assert.equal(v.treffEn, "apple", t)
  }
  assert.equal(vurderSvar(dato, 0, "eple").treffEn, "apple")
  // An English name with one typo counts in a Norwegian game too (four plain letters or more), shown in Norwegian.
  assert.equal(vurderSvar(dato, 0, "aple").nivaa, 1)
  assert.equal(vurderSvar(dato, 0, "aple").treff, "eple")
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

test("6/7-stegern engelsk: spørsmål 6 godtar samme svar på begge språk", () => {
  let funnet = false
  for (let i = 0; i < 400 && !funnet; i++) {
    const dato = leggTilDager(STEGERN_START, i)
    const s = dagFor(dato).sporsmal[sjetteNr(dato) - 1]
    for (const [norsk, liste] of Object.entries(engelskFor(s)?.alias ?? {})) {
      const [e1, e2] = liste.split("/").map((x) => x.trim())
      if (!e2 || normaliser(e1) === normaliser(e2) || e1[0].toLowerCase() === norsk[0].toLowerCase()) continue
      assert.ok(erGjentatt(dato, e1, e2, "en"), `${dato}: ${e1} → ${e2}`)
      assert.ok(erGjentatt(dato, norsk, norsk, "no"), `${dato}: ${norsk}`)
      assert.ok(erGjentatt(dato, norsk, e1, "no"), `${dato}: ${norsk} → ${e1} (norsk)`)
      assert.ok(erGjentatt(dato, e1, norsk, "en"), `${dato}: ${e1} → ${norsk} (engelsk)`)
      funnet = true
      break
    }
  }
  assert.ok(funnet)
  assert.ok(erGjentatt(STEGERN_START, "", "nothing", "en"))
  assert.ok(erGjentatt(STEGERN_START, "", "ingenting", "no"))
  assert.ok(erGjentatt(STEGERN_START, "", "nothing", "no"))
  assert.ok(!erGjentatt(STEGERN_START, "", "eple", "no"))
})

test("6/7-stegern engelsk: en duell godtar begge språk og merker engelske spillere", () => {
  const p = { kode: "BCDF", runde: 0, i: 0, dato: STEGERN_START, nr: 0, id: "a", svar: "apple" }
  const en = stegernDuellDom({ ...p, sprak: "en" })
  assert.equal(en.vurdering.nivaa, 1)
  assert.equal(JSON.parse(en.dom.j).sp, "en")
  assert.equal(JSON.parse(en.dom.j).tr, "eple")
  assert.equal(JSON.parse(en.dom.j).te, "apple")
  const no = stegernDuellDom(p)
  assert.equal(no.vurdering.nivaa, 1)
  assert.equal(JSON.parse(no.dom.j).tr, "eple")
  assert.equal(JSON.parse(no.dom.j).sp, undefined)
  // The same answer in either language has the same `tr`, so Startpistolen sees "apple" after "eple" as said.
  assert.equal(JSON.parse(stegernDuellDom({ ...p, svar: "eple" }).dom.j).tr, "eple")
})

// ---- Number words: "seven", "sju", "syv" and "7" are one number, in both languages ----

test("6/7-stegern tall: et tall skrevet med ord eller sifre er samme svar", () => {
  const o = syn("Test", "Seven high, Ocean's Eleven, Rocky II, De to Sicilier, One Hundred and One Dalmatians, Twenty One Pilots, Henrik VIII/Henry VIII, Star Trek | | | | ")
  for (const t of ["seven high", "7 high", "sju high", "syv high", "Seven-High"]) assert.equal(vis(o, t), "Seven high", t)
  for (const t of ["Ocean's 11", "oceans elleve", "Ocean's Elevn"]) assert.equal(vis(o, t), "Ocean's Eleven", t)
  for (const t of ["Ocean's 12", "Ocean's Twelve"]) assert.equal(vis(o, t), null, t)
  for (const t of ["Rocky 2", "Rocky two"]) assert.equal(vis(o, t), "Rocky II", t)
  for (const t of ["Rocky Five", "Rocky three", "Rocky 3"]) assert.equal(vis(o, t), null, t)
  assert.equal(vis(o, "De 2 Sicilier"), "De to Sicilier")
  for (const t of ["101 Dalmatians", "one hundred one dalmatians"]) assert.equal(vis(o, t), "One Hundred and One Dalmatians", t)
  for (const t of ["21 Pilots", "twenty-one pilots", "tjueen pilots"]) assert.equal(vis(o, t), "Twenty One Pilots", t)
  for (const t of ["Henry the Eighth", "Henry 8th", "Henrik den åttende"]) assert.equal(vis(o, t), "Henrik VIII", t)
  // An ambiguous word cut short is still a typo: "Tre" here is a word, not 3.
  assert.equal(vis(o, "Star Tre"), "Star Trek")
})

test("6/7-stegern tall: tvetydige tallord står alene som ord, og «to» midt i en tittel er en preposisjon", () => {
  const element = syn("Nevn et element", "fire, vann, tre, ni | | | | ")
  for (const t of ["fire", "tre", "ni"]) assert.equal(vis(element, t), t)
  for (const t of ["4", "3", "9"]) assert.equal(vis(element, t), null, t)
  const film = syn("Nevn en film", "Coming to America, Coming 2 America, To tårn | | | | ")
  assert.equal(vis(film, "Coming to America"), "Coming to America")
  assert.equal(vis(film, "Coming 2 America"), "Coming 2 America")
  assert.equal(vis(film, "2 tårn"), "To tårn")
})

test("6/7-stegern tall: ingen to svar i banken blir like når tallord leses som tall", () => {
  const feil: string[] = []
  for (const s of allePrompter) for (const sprak of ["no", "en"] as const) for (const f of tallordKonflikter(s, sprak)) feil.push(`${s.tekst}: ${f}`)
  assert.deepEqual(feil, [])
})

// ---- Both languages count; the game shows its own ----

test("6/7-stegern begge språk: svaret godtas på det andre språket og vises på spillets", () => {
  const { no, en } = medEngelsk("Nevn en pokerhånd", "høyt kort, par, sju høy | to par | | | ", {
    tekst: "Name a poker hand",
    alias: { "høyt kort": "high card", "sju høy": "seven high", "to par": "two pair" },
  })
  const iNorsk = (t: string) => {
    const i = finnPaBegge(no, en, t)
    return i === null ? null : no.alternativer[i].vis
  }
  const iEngelsk = (t: string) => {
    const i = finnPaBegge(en, no, t)
    return i === null ? null : (en.alternativer[i].en ?? en.alternativer[i].vis)
  }
  // Norwegian game: the English name, with digits or number words, is the Norwegian answer.
  for (const t of ["seven high", "7 high", "Seven High", "sju høy", "syv høy", "7 høy"]) assert.equal(iNorsk(t), "sju høy", t)
  assert.equal(iNorsk("high card"), "høyt kort")
  assert.equal(iNorsk("two pair"), "to par")
  // English game: the Norwegian name is the English answer, and keeps its tier.
  assert.equal(iEngelsk("høyt kort"), "high card")
  assert.equal(iEngelsk("7 høy"), "seven high")
  assert.equal(en.alternativer[finnPaBegge(en, no, "to par")!].nivaa, 2)
  // Norwegian typos only count in a Norwegian game; an English name with one typo also counts there ("pineaple").
  assert.equal(iNorsk("hihg card"), "høyt kort")
  assert.equal(iNorsk("hihg krad"), null)
  assert.equal(iEngelsk("høyt kor"), null)
  assert.equal(iNorsk("høyt kor"), "høyt kort")
  // English names never have æ, ø or å, so a Norwegian word is not read as one ("ståt" is no "stat").
  assert.equal(finnPaBegge(no, byggOppgave(sp("Test", "stat | | | | "), { sprak: "en", en: { tekst: "Test" } }), "ståt"), null)
})

test("6/7-stegern begge språk: dagens spill, duellen og «Mente du» er enige", () => {
  const dato = STEGERN_START
  const s = dagFor(dato).sporsmal[0]
  assert.equal(finnSvar(s, "apple", "no"), finnSvar(s, "eple", "no"))
  assert.equal(finnSvar(s, "eple", "en"), finnSvar(s, "apple", "en"))
  // "Mente du" stays quiet on a text the other language already accepts.
  assert.deepEqual(forslagFor(dato, 0, "apples", "no"), [])
  const p = { kode: "BCDF", runde: 0, i: 0, dato, nr: 0, id: "a" }
  assert.equal(JSON.parse(stegernDuellDom({ ...p, svar: "apple" }).dom.j).tr, JSON.parse(stegernDuellDom({ ...p, svar: "eple", sprak: "en" }).dom.j).tr)
})

test("6/7-stegern begge språk: et navn treffer aldri et annet svar eller et annet spørsmål", () => {
  // The old bug: the spirit "ånd" is "genie" in English, and "ånd" and the duck "and" are one text once normalised.
  const fugl = allePrompter.find((x) => x.tekst === "Nevn en fugl som finnes i Norge")
  assert.ok(fugl)
  for (const sprak of ["no", "en"] as const) assert.equal(finnSvar(fugl, "genie", sprak), null, sprak)
  // A real word in one language is not a typo in the other: "Irak" stays wrong where only Iran fits.
  const iran = byggOppgave(sp("Test", "#IR | | | | "))
  const iranEn = byggOppgave(sp("Test", "#IR | | | | "), { sprak: "en", en: { tekst: "Test" } })
  assert.equal(finnPaBegge(iran, iranEn, "Irak"), null)
  assert.equal(finnPaBegge(iranEn, iran, "Irak"), null)
  // Every English name finds its own answer in a Norwegian game, and every Norwegian name its own in an English
  // game, across the bank. (Twins with a list of their own are checked in the next test.)
  const feil: string[] = []
  for (const s of allePrompter) {
    const e = engelskFor(s)
    if (!e || e.svar) continue
    const no = oppgave(s, "no")
    const samme = (j: number | null, i: number) => j === i || (j !== null && (no.alternativer[j].ekstra || normaliser(no.alternativer[j].vis) === normaliser(no.alternativer[i].vis)))
    for (const [kilde, navn] of Object.entries(e.alias ?? {})) {
      const i = no.alternativer.findIndex((a) => a.kilde === kilde && !a.ekstra)
      for (const n of navn.split("/").map((x) => x.trim()).filter(Boolean)) {
        const j = finnSvar(s, n, "no")
        if (j !== null && !samme(j, i)) feil.push(`${s.tekst}: «${n}» (${kilde}) gir ${no.alternativer[j].vis} i norsk spill`)
      }
    }
    for (const [i, a] of no.alternativer.entries()) {
      if (a.ekstra || a.geo || !a.kilde) continue
      const j = finnSvar(s, a.kilde, "en")
      if (!samme(j, i)) feil.push(`${s.tekst}: «${a.kilde}» gir ${j === null ? "ingenting" : no.alternativer[j].vis} i engelsk spill`)
    }
  }
  assert.deepEqual(feil.slice(0, 30), [])
})

test("6/7-stegern begge språk: ordlek bytter bare land som står på begge listene", () => {
  const { no, en } = medEngelsk("Nevn et land som begynner på S", "#SE, #ES | #SY | | | ", { tekst: "Name a country that begins with S", svar: "#SE, #ES | | #CH | | " })
  const vist = (o: Oppgave, i: number | null) => (i === null ? null : (o.alternativer[i].en ?? o.alternativer[i].vis))
  // Sverige is Sweden, which begins with S in both languages.
  assert.equal(vist(en, finnPaBegge(en, no, "Sverige")), "Sweden")
  assert.equal(vist(no, finnPaBegge(no, en, "Spain")), "Spania")
  // Syria is on the Norwegian list only and Switzerland (Sveits) on the English one: neither carries over.
  assert.equal(finnPaBegge(en, no, "Syria"), null)
  assert.equal(finnPaBegge(no, en, "Switzerland"), null)
  const rim = medEngelsk("Nevn et ord som rimer på «sol»", "pol, stol | | | | ", { tekst: "Name a word that rhymes with “sun”", svar: "fun, run | | | | " }, { streng: true })
  assert.equal(finnPaBegge(rim.no, rim.en, "fun"), null)
  assert.equal(finnPaBegge(rim.en, rim.no, "stol"), null)
})

// ---- Sequels: "Rocky V" is Rocky where the prompt lists Rocky, not each film by number ----

test("6/7-stegern oppfølgere: et nummer etter svaret gir svaret det fortsetter", () => {
  const stallone = syn("Nevn en film med Stallone", "Rocky, Rambo, Cliffhanger, Rocky Balboa | | | | ")
  for (const t of ["Rocky 5", "Rocky V", "Rocky Five", "rocky fem", "Rocky Part 5", "Rocky 6"]) assert.equal(vis(stallone, t), "Rocky", t)
  for (const t of ["Rambo 2", "Rambo III", "Rambo: First Blood Part II"]) assert.equal(vis(stallone, t), t === "Rambo: First Blood Part II" ? null : "Rambo", t)
  // A listed film wins over the rule.
  assert.equal(vis(stallone, "Rocky Balboa"), "Rocky Balboa")
  // Large numbers and years mean something else.
  for (const t of ["Rocky 11", "Rocky 1985", "Cliffhanger 2000"]) assert.equal(vis(stallone, t), null, t)
  const film = syn("Nevn en film", "The Godfather, Toy Story, Avatar: Den siste luftbetvinger/Avatar | | | | ")
  for (const t of ["The Godfather 2", "Godfather II"]) assert.equal(vis(film, t), "The Godfather", t)
  assert.equal(vis(film, "Toy Story 4"), "Toy Story")
  // Only by the answer's own name: "Avatar" is short for the series here, and "Avatar 2" is another film.
  assert.equal(vis(film, "Avatar 2"), null)
})

test("6/7-stegern oppfølgere: bare for filmer, serier, spill og bøker", () => {
  // Elsewhere a number after a name is something else: a shop, a TV channel, a fatty acid, a mountain, a club.
  assert.equal(vis(syn("Nevn en dagligvarekjede", "Spar, Kiwi | | | | "), "Spar 5"), null)
  assert.equal(vis(syn("Nevn en TV-kanal", "NRK, TV 2 | | | | "), "NRK1"), null)
  assert.equal(vis(syn("Nevn et romprogram", "Apollo, Gemini | | | | "), "Apollo 8"), null)
  // A character is no work, and a leading zero is no sequel.
  assert.equal(vis(syn("Nevn en videospillfigur", "Sonic, Mario | | | | "), "Sonic 2"), null)
  assert.equal(vis(syn("Nevn en film", "Sarpsborg | | | | "), "Sarpsborg 08"), null)
})

test("6/7-stegern oppfølgere: nummererte svar og personer må fortsatt stemme nøyaktig", () => {
  // The prompt lists the series by number, so each number is its own answer.
  const rocky = syn("Nevn en Rocky-film", "Rocky, Rocky II, Rocky III | Rocky IV | | | ")
  for (const t of ["Rocky V", "Rocky 5", "Rocky Five"]) assert.equal(vis(rocky, t), null, t)
  assert.equal(vis(rocky, "Rocky 2"), "Rocky II")
  const ocean = syn("Nevn en film", "Ocean's Eleven, Ocean's Twelve | | | | ")
  assert.equal(vis(ocean, "Ocean's Thirteen"), null)
  assert.equal(vis(ocean, "Ocean's Eleven 2"), null)
  // An answer with a number of its own is never continued: "seven high" is no sequel.
  assert.equal(vis(syn("Nevn en pokerhånd", "seven high, par | | | | "), "seven high 2"), null)
  // A number after a person's name is another person.
  const konger = syn("Nevn en norsk konge", "Olav Kyrre/Olav, Harald Hårfagre | | | | ")
  assert.equal(vis(konger, "Olav 5"), null)
  assert.equal(vis(konger, "Harald V"), null)
})

test("6/7-stegern oppfølgere: et nummer etter et svar treffer aldri et annet svar i banken", () => {
  const tall = ["2", "V", "Three"]
  const feil: string[] = []
  let dekket = 0
  for (const s of allePrompter) {
    for (const sprak of ["no", "en"] as const) {
      const o = oppgave(s, sprak)
      // Elsewhere the rule never runs (people, shops, mountains: a number means something else there).
      if (!kanHaOppfolgere(o)) continue
      dekket++
      o.alternativer.forEach((a, i) => {
        if (a.ekstra || a.geo) return
        const navn = sprak === "en" ? (a.en ?? a.vis) : a.vis
        // A name with a number already ("B1") just gets a longer number, which the rule leaves alone.
        if (tallIOrd(navn) !== "" || /\d/.test(navn)) return
        for (const n of tall) {
          const j = finnAlternativ(o, `${navn} ${n}`)
          if (j === null || j === i) continue
          const b = o.alternativer[j]
          // A listed numbered answer ("Rocky II" for "Rocky 2") or the same answer shown twice is a better match.
          if (b.nokler.some((k) => o.tall.get(k) === tallIOrd(`x ${n}`)) || normaliser(b.vis) === normaliser(a.vis)) continue
          feil.push(`${sprak}: ${s.tekst}: «${navn} ${n}» gir ${b.vis}`)
        }
      })
    }
  }
  assert.ok(dekket > 50, `bare ${dekket} spørsmål om verk`)
  assert.deepEqual(feil.slice(0, 40), [])
})

test("6/7-stegern: en skrivefeil oppå en lydlik skrivemåte godtas («Sakhyntos» er Zakynthos)", () => {
  const o = byggOppgave(sp("Nevn en øy i Middelhavet", "Kreta, Rhodos | Zakynthos | Kefalonia | Naxos | Mykonos"))
  const zakynthos = o.alternativer.findIndex((a) => a.vis === "Zakynthos")
  assert.equal(finnAlternativ(o, "Sakhyntos"), zakynthos)
  assert.equal(finnAlternativ(o, "Zakhyntos"), zakynthos)
  // Different islands stay different.
  assert.equal(finnAlternativ(o, "Paros"), null)
  assert.equal(finnAlternativ(o, "Mallorca"), null)
})

test("6/7-stegern fangst: figurer med fornavn, og likt antall skrivefeil går til lengst felles start", () => {
  const got = syn("Nevn en figur fra Game of Thrones", "Jon Snow, Bran Stark/Bran | Bronn, Samwell Tarly/Sam, Sandor Clegane/The Hound | Tormund, Tormod | | ")
  // A character by first name only, also with a typo.
  assert.equal(vis(got, "Samwel"), "Samwell Tarly")
  assert.equal(vis(got, "Sandr"), "Sandor Clegane")
  assert.equal(vis(got, "Frodo"), null)
  // One edit from both: the answer that shares the longer start wins.
  assert.equal(vis(got, "Tormud"), "Tormund")
})

test("6/7-stegern fangst: tulleord godtas nesten aldri", () => {
  // Made-up words, keyboard mash and bare first names on roughly every eighth daily prompt (about 180 prompts): at
  // most about 0.5 % may hit an answer, and then only a near spelling of a real one ("ronos" for Røros).
  const tull = ["sonos", "ronos", "bonos", "monos", "qwerty", "blabla", "james", "john"]
  const sporsmal = stegernDager.flatMap((d) => [...d.sporsmal, d.finale]).filter((_, n) => n % 8 === 0)
  const treff: string[] = []
  for (const s of sporsmal) {
    const o = oppgave(s)
    for (const w of tull) {
      const i = finnSvar(s, w)
      // A real part of the answer's name is no nonsense ("john" for John Lundvik, "blabla" for BlaBlaCar).
      const del = i !== null && [...o.indeks].some(([k, j]) => j === i && (k.startsWith(w) || k.endsWith(w)))
      if (i !== null && !del) treff.push(`${s.tekst}: ${w} → ${o.alternativer[i].vis}`)
    }
  }
  assert.ok(sporsmal.length >= 150, `bare ${sporsmal.length} spørsmål`)
  // 22.12.2026: 13 of 2 816 with full lists for the next weeks, all one or two letters off a real name ("ronos" → Røros).
  assert.ok(treff.length / (sporsmal.length * tull.length) <= 0.006, `${treff.length} tulleord godtatt:\n${treff.join("\n")}`)
})

test("6/7-stegern fangst: håndskrevne svar som må godtas og avvises på bankens spørsmål", () => {
  const alleSp = [...stegernDager.flatMap((d) => [...d.sporsmal, d.finale]), ...stegernDuellBank]
  // The prompts that have `svar` as a hand-written answer, and not `inn` as an answer or wrong answer of their own.
  const medSvar = (svar: string, inn: string) =>
    alleSp.filter((s) => {
      const o = oppgave(s)
      const i = o.indeks.get(normaliser(svar))
      const egen = normaliser(inn)
      return i !== undefined && !o.alternativer[i].ekstra && !o.indeks.has(egen) && !o.nei.has(egen)
    })
  const avvis: [string, string][] = [
    ["Irak", "Iran"],
    ["Iran", "Irak"],
    ["Bali", "Mali"],
    ["Mali", "Bali"],
    ["Nigeria", "Niger"],
    ["Niger", "Nigeria"],
    ["munk", "mink"],
    ["Henrik VII", "Henrik VIII"],
    ["Henrik VIII", "Henrik VII"],
    ["kylling", "killing"],
  ]
  const feil: string[] = []
  let sjekket = 0
  for (const [inn, galt] of avvis) {
    for (const s of medSvar(galt, inn)) {
      sjekket++
      const o = oppgave(s)
      const i = finnSvar(s, inn)
      if (i !== null && o.alternativer[i].nokler.includes(normaliser(galt))) feil.push(`${s.tekst}: ${inn} → ${o.alternativer[i].vis}`)
    }
  }
  assert.ok(sjekket >= 8, `bare ${sjekket} spørsmål sjekket`)
  assert.deepEqual(feil, [])

  // The same answer as the hand-written one, with its tier: a full name gives the short name's answer and points.
  const godta: [string, string, string][] = [
    ["Nevn en figur fra Game of Thrones", "Bron", "Bronn"],
    ["Nevn en figur fra Game of Thrones", "Jamie", "Jaime Lannister"],
    ["Nevn en figur fra Game of Thrones", "Lannister", "Tyrion Lannister"],
    ["Nevn en klassisk komponist", "Johann Sebastian Bach", "Bach"],
    ["Nevn en klassisk komponist", "J.S. Bach", "Bach"],
  ]
  for (const [tekst, inn, svar] of godta) {
    const s = alleSp.find((x) => x.tekst === tekst)
    assert.ok(s, `fant ikke ${tekst}`)
    const o = oppgave(s)
    const i = finnSvar(s, inn)
    const ventet = o.indeks.get(normaliser(svar))
    assert.ok(ventet !== undefined, `${tekst} mangler ${svar}`)
    assert.equal(i === null ? null : o.alternativer[i].vis, o.alternativer[ventet].vis, `${tekst}: ${inn}`)
    assert.equal(o.alternativer[i!].nivaa, o.alternativer[ventet].nivaa, `${tekst}: ${inn} gir et annet nivå`)
  }
  // On every prompt that has the answer: sound-alike spellings and a part of a name only one answer has.
  const overalt: [string, string][] = [
    ["Teksas", "Texas"],
    ["besjamel", "bechamel"],
    ["kinoa", "quinoa"],
    ["De Niro", "Robert De Niro"],
  ]
  for (const [inn, svar] of overalt) {
    const liste = medSvar(svar, inn)
    assert.ok(liste.length > 0, `ingen spørsmål har ${svar}`)
    for (const s of liste) {
      const o = oppgave(s)
      const i = finnSvar(s, inn)
      assert.ok(i !== null && o.alternativer[i].nokler.includes(normaliser(svar)), `${s.tekst}: ${inn} → ${i === null ? null : o.alternativer[i].vis}`)
    }
  }
})
