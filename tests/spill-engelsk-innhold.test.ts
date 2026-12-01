import assert from "node:assert/strict"
import { test } from "node:test"
import { emoviFilmer } from "../features/spill/data/emovi/filmer"
import { filmtitler } from "../features/spill/data/emovi/titler"
import { soketOppgaver } from "../features/spill/data/soket/oppgaver"
import { stavebienOrd } from "../features/spill/data/stavebien/ord"
import { hintPaEngelsk, hintTekst, SJANGER_EN } from "../features/spill/lib/emovi"
import { SANG_KATEGORIER } from "../features/spill/lib/sanglos"
import { normaliserSok, vurderOrd } from "../features/spill/lib/soket"

// English content for Søket, Emovi, Sangløs and Stavebien: every puzzle must be playable in English.

test("every Søket puzzle has an English search with a playable answer", () => {
  for (const o of soketOppgaver) {
    const { prompt, svar } = o.en
    const navn = `${o.prompt} ${o.svar}`
    assert.ok(prompt.length > 0 && prompt === prompt.trim(), navn)
    // Same style as the Norwegian prompts: lower case, no last word.
    assert.equal(prompt, prompt.toLowerCase(), navn)
    // The English keyboard has a–z only, and the board must fit a phone (Norwegian answers are at most 9).
    assert.match(svar, /^[a-z]{3,10}$/, navn)
    assert.equal(normaliserSok(svar), svar, navn)
    assert.ok(vurderOrd(svar, svar).every((f) => f === "riktig"), navn)
    // The answer must not already stand in the search.
    assert.ok(!prompt.split(/[^a-z']+/).includes(svar), `${navn}: "${svar}" is in "${prompt}"`)
  }
})

test("English Søket searches are unique", () => {
  const sett = new Set(soketOppgaver.map((o) => `${o.en.prompt} ${o.en.svar}`))
  assert.equal(sett.size, soketOppgaver.length)
})

const nordisk = /[æøåäöÆØÅÄÖ]/

test("every Emovi film has an English title that the guess list knows", () => {
  for (const f of emoviFilmer) {
    // A Nordic-lettered title needs a deliberate English title (it may be the same).
    if (nordisk.test(f.tittel)) assert.ok(f.en, `${f.tittel} needs \`en\``)
    if (f.en) assert.notEqual(f.en.trim(), "", f.tittel)
    const valg = filmtitler.find((t) => t.tittel === f.tittel && t.aar === f.aar)
    assert.ok(valg, `${f.tittel} (${f.aar}) is missing from titler.ts`)
    assert.equal(valg.en, f.en, `${f.tittel}: en in titler.ts and filmer.ts differ`)
  }
})

test("English film titles don't collide with another film of the same year", () => {
  const sett = new Map<string, string>()
  for (const f of filmtitler) {
    const nokkel = `${(f.en ?? f.tittel).toLowerCase()}|${f.aar}`
    assert.ok(!sett.has(nokkel), `${f.tittel} and ${sett.get(nokkel)} both show as ${nokkel}`)
    sett.set(nokkel, f.tittel)
  }
})

test("every Emovi hint has an English version", () => {
  for (const f of emoviFilmer) {
    assert.ok(SJANGER_EN[f.sjanger], `genre ${f.sjanger} (${f.tittel})`)
    for (const nr of [1, 2, 3]) {
      const no = hintTekst(f, nr)
      const en = hintPaEngelsk(no)
      assert.notEqual(en, no, `${f.tittel} hint ${nr}`)
      assert.doesNotMatch(en, /^Fra |\(regi\)|Sjanger| og /, `${f.tittel} hint ${nr}: ${en}`)
    }
  }
  assert.equal(hintPaEngelsk("Fra 1997"), "From 1997")
  assert.equal(hintPaEngelsk("Sjanger: skrekk"), "Genre: horror")
  assert.equal(
    hintPaEngelsk("Joachim Rønning og Espen Sandberg (regi) · Aksel Hennie, Nicolai Cleve Broch"),
    "Joachim Rønning and Espen Sandberg (director) · Aksel Hennie, Nicolai Cleve Broch",
  )
})

test("Sangløs categories have English names", () => {
  for (const k of SANG_KATEGORIER) assert.ok(k.en.trim(), k.id)
})

test("Stavebien words have English definitions, sentences and origins", () => {
  for (const o of stavebienOrd) {
    for (const tekst of [o.definition, o.sentence, o.origin]) assert.doesNotMatch(tekst, /[æøåÆØÅ]/, o.word)
    assert.doesNotMatch(` ${o.definition} ${o.origin} `, / (og|fra|ukjent|ord) /i, o.word)
  }
})
