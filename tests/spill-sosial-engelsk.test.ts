// English mode for the social game pages: every helper keeps its Norwegian output and gains an English twin.
import assert from "node:assert/strict"
import test from "node:test"
import { aggregerLedertavle, aggregerSeierherre, type RaTavleRad } from "../features/spill/lib/server/ledertavle-logikk"
import {
  apiMelding,
  DUELL_MODUS_VALG,
  DUELL_SPILL,
  duellSpillKortNavn,
  duellSpillNavn,
  formaterManed,
  formaterNavneliste,
  formaterTavleDato,
  formaterTidSek,
  metrikkEtikett,
  oversettEtikett,
  SERVER_SPILL,
  spillNavn,
  TAVLE_META,
  validerVisningsnavn,
} from "../features/spill/lib/sosial"
import { lesVenneBord, venneBordTekst } from "../features/spill/lib/venne-bord-data"

const NORSKE_BOKSTAVER = /[æøåÆØÅ]/

test("Norwegian output is unchanged by default", () => {
  assert.equal(formaterTidSek(3665), "1 t 01 m")
  assert.equal(duellSpillNavn("67-stegern", "pistol"), "6/7-Stegern · Startpistolen")
  assert.equal(duellSpillNavn("moggern", "runder"), "Moggern (kamera)")
  assert.equal(duellSpillNavn("gjettelos", "runder"), "Gjetteløs")
  assert.equal(duellSpillKortNavn("gjettelos"), "Gjetteløs")
  assert.equal(metrikkEtikett("anelseslos", "forsok"), "Færrest gjetninger")
  assert.equal(formaterNavneliste(["A", "B", "C"]), "A, B og C")
  assert.ok(formaterTavleDato("2026-11-23", "2026-11-23").startsWith("I dag · "))
  assert.equal(formaterManed("2026-11"), "November 2026")
  assert.equal(validerVisningsnavn("A").ok, false)
  const kort = validerVisningsnavn("A")
  assert.ok(!kort.ok && kort.feil.startsWith("Visningsnavnet"))
})

test("English twins for times, dates, names and lists", () => {
  assert.equal(formaterTidSek(3665, "en"), "1 h 01 m")
  assert.equal(formaterTidSek(125, "en"), "2 m 05 s")
  assert.equal(formaterNavneliste(["A", "B"], "en"), "A and B")
  assert.ok(formaterTavleDato("2026-11-23", "2026-11-23", "en").startsWith("Today · "))
  assert.ok(formaterTavleDato("2026-11-22", "2026-11-23", "en").startsWith("Yesterday · "))
  assert.equal(formaterManed("2026-11", "en"), "November 2026")
  assert.equal(spillNavn("gjettelos", "en"), "Guessless")
  assert.equal(spillNavn("anelseslos", "en"), "Clueless")
  assert.equal(spillNavn("moggern", "en"), "Moggern")
  assert.equal(duellSpillNavn("67-stegern", "pistol", "en"), "6/7-Stegern · Starter Pistol")
  assert.equal(duellSpillNavn("gjettelos", "runder", "en"), "Guessless")
  assert.equal(duellSpillNavn("moggern", "runder", "en"), "Moggern (camera)")
  for (const id of DUELL_SPILL) {
    for (const m of DUELL_MODUS_VALG[id]) {
      assert.ok(m.navnEn && m.kortEn && !NORSKE_BOKSTAVER.test(m.navnEn + m.kortEn), `${id}/${m.id}`)
    }
  }
})

test("every leaderboard metric label has an English version", () => {
  for (const id of SERVER_SPILL) {
    for (const periode of ["dag", "maned"] as const) {
      for (const m of TAVLE_META[id].metrikker) {
        const en = metrikkEtikett(id, m, periode, "en")
        assert.ok(en && !NORSKE_BOKSTAVER.test(en), `${id}/${m}/${periode}: ${en}`)
        assert.notEqual(en, metrikkEtikett(id, m, periode), `${id}/${m}/${periode} is not translated`)
      }
    }
  }
})

test("display-name errors come in English", () => {
  const kort = validerVisningsnavn("A", "en")
  assert.ok(!kort.ok && kort.feil.includes("at least"))
  const epost = validerVisningsnavn("ola@example.com", "en")
  assert.ok(!epost.ok && epost.feil.includes("email"))
  assert.deepEqual(validerVisningsnavn("  Ola  ", "en"), { ok: true, navn: "Ola" })
})

test("API messages prefer the English twin only in English", () => {
  const d = { melding: "Ugyldig dato.", meldingEn: "Invalid date." }
  assert.equal(apiMelding(d, "no"), "Ugyldig dato.")
  assert.equal(apiMelding(d, "en"), "Invalid date.")
  assert.equal(apiMelding({ melding: "Bare norsk." }, "en"), "Bare norsk.")
  assert.equal(apiMelding({}, "en"), undefined)
})

test("stored result labels are shown in English", () => {
  assert.equal(oversettEtikett("12 gjetninger", "en"), "12 guesses")
  assert.equal(oversettEtikett("Ga opp", "en"), "Gave up")
  assert.equal(oversettEtikett("2 feil", "en"), "2 mistakes")
  assert.equal(oversettEtikett("3/5 runder", "en"), "3/5 rounds")
  assert.equal(oversettEtikett("12,3 m", "en"), "12.3 m")
  assert.equal(oversettEtikett("1 234,5/1500", "en"), "1,234.5/1500")
  assert.equal(oversettEtikett("X/6", "en"), "X/6")
  assert.equal(oversettEtikett("12 gjetninger", "no"), "12 gjetninger")
})

test("leaderboard values carry an English twin", () => {
  const rad = (bruker: string, forsok: number, tid: number): RaTavleRad => ({
    bruker_id: bruker,
    visningsnavn: bruker,
    dato: "2026-11-23",
    status: "vunnet",
    poeng: 1,
    forsok,
    hint_antall: 0,
    tid_sek: tid,
    signatur: null,
  })
  const rader = [rad("a", 3, 4000), rad("b", 1, 40)]
  const forsok = aggregerLedertavle("anelseslos", rader, null, "forsok", false)
  assert.equal(forsok[0].verdiTekst, "1 gjett")
  assert.equal(forsok[0].verdiTekstEn, "1 guess")
  assert.equal(forsok[1].verdiTekstEn, "3 guesses")
  const tid = aggregerLedertavle("anelseslos", rader, null, "tid", false)
  assert.equal(tid[1].verdiTekst, "1 t 06 m")
  assert.equal(tid[1].verdiTekstEn, "1 h 06 m")
  const lost = aggregerLedertavle("67-stegern", [{ ...rad("a", 1, 10), status: "ferdig", poeng: "74.6" }], null, "lost", false)
  assert.equal(lost[0].verdiTekstEn, "1 day")
  const poeng = aggregerLedertavle("67-stegern", [{ ...rad("a", 1, 10), status: "ferdig", poeng: "74.6" }], null, "poeng", false)
  assert.equal(poeng[0].verdiTekst, "74,6 m")
  assert.equal(poeng[0].verdiTekstEn, "74.6 m")

  const dag = aggregerSeierherre({ anelseslos: [rad("b", 14, 35)] }, null, false, "2026-11-23")
  assert.equal(dag.spillVinnere[0].sekundarTekst, "14 gjett")
  assert.equal(dag.spillVinnere[0].sekundarTekstEn, "14 guesses")
  assert.equal(dag.spillVinnere[0].verdiTekstEn, "35 s")
})

test("friends' tables read in English", () => {
  const poker = lesVenneBord("u1", { spillId: "poker", kode: "BCDF", navn: "Thomas" })!
  assert.equal(venneBordTekst(poker), "Thomas sitter ved et pokerbord")
  assert.equal(venneBordTekst(poker, "en"), "Thomas is at a poker table")
  const pistol = lesVenneBord("u2", { spillId: "67-stegern", kode: "KPMG", modus: "pistol" })!
  assert.equal(venneBordTekst(pistol), "En venn har en Startpistolen-duell")
  assert.equal(venneBordTekst(pistol, "en"), "A friend is hosting a Starter Pistol duel")
  const gj = lesVenneBord("u3", { spillId: "gjettelos", kode: "BCDF", navn: "Kari" })!
  assert.equal(venneBordTekst(gj, "en"), "Kari is hosting a Guessless duel")
})
