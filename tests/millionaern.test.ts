import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { millionaernBank, perNiva } from "../features/spill/data/millionaern"
import type { Niva } from "../features/spill/data/millionaern/typer"
import { leggTilDager } from "../features/spill/lib/dag"
import {
  belopFor,
  delTekst,
  erFerdig,
  etikettFor,
  MILLIONAERN_START,
  MILLIONAERN_VIDEO,
  riktigeAv,
  STEG,
  STIGE,
  statusFor,
} from "../features/spill/lib/millionaern"
import { forhandsbygdeDager, rutSpill } from "../features/spill/lib/ruting"
import { aggregerLedertavle, aggregerSeierherre, type RaTavleRad } from "../features/spill/lib/server/ledertavle-logikk"
import {
  dagIndeks,
  erRepris,
  fasitFor,
  harSporsmal,
  kanSpillesMillionaern,
  lesValg,
  oppsummer,
  plukk,
  rekkefolge,
  sisteUnikeDag,
  sporsmalFor,
  svarPa,
  tilstandFor,
  unikeDager,
  visning,
} from "../features/spill/lib/server/millionaern-logikk"
import { metrikkEtikett, SEIERHERRE_SPILL, SERVER_SPILL, TAVLE_META, TAVLE_SPILL } from "../features/spill/lib/sosial"
import { erHovedSpill, spill } from "../features/spill/lib/spill"

const START = MILLIONAERN_START
const dag = (n: number) => leggTilDager(START, n - 1)
const steg = Array.from({ length: STEG }, (_, i) => i)

/** The right answers for the first `n` steps of a day, in the day's order. */
const riktigeValg = (dato: string, n: number) => steg.slice(0, n).map((i) => fasitFor(dato, i))
/** Any wrong option for a step. */
const feilValg = (dato: string, i: number) => (fasitFor(dato, i) + 1) % 4

// ---- The bank (filled by other hands; passes once every step has its 60 questions) ----

test("millionaern: the bank has 15 steps with at least 60 well-formed questions each", () => {
  // Every problem is collected, so one run lists all that the bank still needs.
  const feil: string[] = []
  const sjekk = (ok: unknown, melding: string) => {
    if (!ok) feil.push(melding)
  }
  const sett = new Map<string, number>()
  const settEn = new Map<string, number>()
  const nokkel = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim()
  for (let n = 1; n <= STEG; n++) {
    const liste = perNiva[n as Niva]
    sjekk(liste.length >= 60, `step ${n}: ${liste.length} questions, needs 60`)
    for (const q of liste) {
      const navn = `step ${n}: ${q.s}`
      sjekk(q.niva === n, `${navn}: wrong niva`)
      sjekk(q.s.trim() && q.s === q.s.trim(), `${navn}: empty or padded question`)
      sjekk(q.en && q.en.s.trim(), `${navn}: needs en`)
      sjekk(q.a.length === 4 && q.en?.a.length === 4, `${navn}: needs four options in both languages`)
      for (const a of [...q.a, ...(q.en?.a ?? [])]) sjekk(typeof a === "string" && a.trim() && a === a.trim(), `${navn}: empty or padded option`)
      sjekk(new Set(q.a.map((a) => a.toLowerCase())).size === 4, `${navn}: options must differ`)
      sjekk(new Set((q.en?.a ?? []).map((a) => a.toLowerCase())).size === 4, `${navn}: English options must differ`)
      // The layout is tested for questions up to ~130 characters and options up to ~40.
      sjekk(q.s.length <= 160 && (q.en?.s.length ?? 0) <= 160, `${navn}: question too long`)
      sjekk([...q.a, ...(q.en?.a ?? [])].every((a) => a.length <= 48), `${navn}: option too long`)
      const k = nokkel(q.s)
      sjekk(!sett.has(k), `duplicate question (steps ${sett.get(k)} and ${n}): ${q.s}`)
      sett.set(k, n)
      const kEn = nokkel(q.en?.s ?? "")
      sjekk(!settEn.has(kEn), `duplicate English question (steps ${settEn.get(kEn)} and ${n}): ${q.en?.s}`)
      settEn.set(kEn, n)
    }
  }
  sjekk(millionaernBank.length === steg.reduce((sum, i) => sum + perNiva[(i + 1) as Niva].length, 0), "a question has a niva outside 1–15")
  assert.deepEqual(feil, [])
})

test("millionaern: reports the last day with unique questions", (t) => {
  const siste = sisteUnikeDag()
  t.diagnostic(`unique days: ${unikeDager()}, last unique day: ${siste ?? "none (a step has no questions)"}`)
  assert.ok(siste, "every step needs questions")
  assert.equal(siste, leggTilDager(START, unikeDager() - 1))
  assert.equal(erRepris(siste), false)
  assert.equal(erRepris(leggTilDager(siste, 1)), true)
})

// ---- Daily selection ----

test("millionaern: day N uses the N-th question of each step, the same for everyone", () => {
  assert.equal(dagIndeks(START), 0)
  for (const n of [1, 2, 17, Math.min(60, unikeDager())]) {
    for (const i of steg) assert.equal(sporsmalFor(dag(n), i), perNiva[(i + 1) as Niva][n - 1], `day ${n}, step ${i + 1}`)
  }
  assert.deepEqual(tilstandFor(dag(3), []), tilstandFor(dag(3), []), "deterministic")
  assert.notEqual(sporsmalFor(dag(1), 0)?.s, sporsmalFor(dag(2), 0)?.s, "a new question each day")
  assert.equal(harSporsmal(START), true)
  assert.equal(sporsmalFor(START, -1), undefined)
  assert.equal(sporsmalFor(START, STEG), undefined)
})

test("millionaern: when a step's list runs out, it starts over in a new order and uses every question once per round", () => {
  const liste = Array.from({ length: 7 }, (_, i) => `q${i}`)
  assert.deepEqual(liste.map((_, n) => plukk(liste, n, 3)), liste, "first round in list order")
  for (const runde of [1, 2, 5]) {
    const runden = liste.map((_, k) => plukk(liste, runde * liste.length + k, 3))
    assert.deepEqual([...runden].sort(), [...liste].sort(), `round ${runde} uses every question once`)
    assert.deepEqual(runden, liste.map((_, k) => plukk(liste, runde * liste.length + k, 3)), "deterministic")
  }
  assert.notDeepEqual(liste.map((_, k) => plukk(liste, liste.length + k, 3)), liste, "the repeat is reshuffled")
  assert.equal(plukk([], 4, 0), undefined)
  // The real bank keeps serving questions after the last unique day.
  const etter = leggTilDager(START, unikeDager() + 3)
  assert.equal(harSporsmal(etter), true)
  assert.equal(tilstandFor(etter, []).sporsmal.length, 1)
})

test("millionaern: only days from the start up to today can be played", () => {
  assert.equal(kanSpillesMillionaern(START, START), true)
  assert.equal(kanSpillesMillionaern(leggTilDager(START, -1), START), false)
  assert.equal(kanSpillesMillionaern(leggTilDager(START, 1), START), false)
  assert.equal(kanSpillesMillionaern("tull", START), false)
})

// ---- The secret option order ----

test("millionaern: the day's option order is a fixed permutation per day and step, and differs between days", () => {
  for (const i of steg) {
    const r = rekkefolge(START, i)
    assert.deepEqual([...r].sort(), [0, 1, 2, 3])
    assert.deepEqual(rekkefolge(START, i), r, "deterministic")
    assert.equal(fasitFor(START, i), r.indexOf(0))
  }
  // Over many days the orders vary, and the right answer lands on every letter about equally often.
  const ordener = new Set<string>()
  const plass = [0, 0, 0, 0]
  const dager = 400
  for (let n = 1; n <= dager; n++) {
    ordener.add(rekkefolge(dag(n), 0).join(""))
    plass[fasitFor(dag(n), 0)]++
  }
  assert.equal(ordener.size, 24, "all 24 orders occur")
  for (const p of plass) assert.ok(p > dager * 0.15 && p < dager * 0.35, `right answer spread: ${plass}`)
  const like = steg.filter((i) => rekkefolge(dag(1), i).join() === rekkefolge(dag(2), i).join()).length
  assert.ok(like < STEG / 2, "two days rarely share an order")
})

test("millionaern: what the page gets never says which option is right", () => {
  for (const n of [1, 2, 9]) {
    const dato = dag(n)
    for (const i of steg) {
      const v = visning(dato, i)
      assert.deepEqual(Object.keys(v).sort(), ["a", "en", "s", "steg"])
      assert.deepEqual(Object.keys(v.en).sort(), ["a", "s"])
      const q = sporsmalFor(dato, i)!
      // The same options as the bank, in the day's order (the bank's right answer is first).
      assert.deepEqual([...v.a].sort(), [...q.a].sort())
      assert.equal(v.a[fasitFor(dato, i)], q.a[0])
      assert.equal(v.en.a[fasitFor(dato, i)], q.en.a[0], "English options keep the same order")
    }
    // A new run: only the first question, no answers.
    const ny = tilstandFor(dato, [])
    assert.equal(ny.sporsmal.length, 1)
    assert.deepEqual(ny.svar, [])
    assert.doesNotMatch(JSON.stringify(ny), /fasit/)
  }
  // The right answer is not always in the bank's first place on the page.
  const forst = Array.from({ length: 60 }, (_, k) => fasitFor(dag(k + 1), 4)).filter((f) => f === 0).length
  assert.ok(forst < 30, `right answer shown first ${forst} of 60 days`)
})

test("millionaern: answered steps carry the right option, the current one does not", () => {
  const dato = dag(4)
  const valg = riktigeValg(dato, 3)
  const ts = tilstandFor(dato, valg)
  assert.equal(ts.ferdig, false)
  assert.equal(ts.riktige, 3)
  assert.equal(ts.svar.length, 3)
  assert.equal(ts.sporsmal.length, 4, "three answered and the current one")
  ts.svar.forEach((s, i) => assert.deepEqual(s, { valg: valg[i], fasit: fasitFor(dato, i) }))
  // Only the answered steps' right options appear; nothing about step 4 or later.
  assert.equal(JSON.stringify(ts).match(/"fasit"/g)?.length, 3)

  const tapt = tilstandFor(dato, [...riktigeValg(dato, 2), feilValg(dato, 2)])
  assert.equal(tapt.ferdig, true)
  assert.equal(tapt.riktige, 2)
  assert.equal(tapt.sporsmal.length, 3, "no question after the miss")
})

// ---- Judging and the order of a run ----

test("millionaern: a run goes one step at a time, once per step, and ends at the first miss", () => {
  const dato = dag(5)
  // Skipping ahead or answering a step again changes nothing.
  assert.deepEqual(svarPa(dato, [], 1, 0), { type: "utakt" })
  assert.deepEqual(svarPa(dato, riktigeValg(dato, 2), 1, fasitFor(dato, 1)), { type: "utakt" })
  assert.deepEqual(svarPa(dato, riktigeValg(dato, 2), 0, 0), { type: "utakt" })
  assert.deepEqual(svarPa(dato, [], 0, 4), { type: "utakt" })

  // Climb: each right answer moves one step up.
  let valg: number[] = []
  for (const i of steg.slice(0, 6)) {
    const u = svarPa(dato, valg, i, fasitFor(dato, i))
    assert.equal(u.type, "svar")
    if (u.type !== "svar") return
    assert.equal(u.riktig, true)
    assert.equal(u.ferdig, false)
    assert.equal(u.riktige, i + 1)
    valg = u.valg
  }

  // A miss ends it with the steps already climbed.
  const bom = svarPa(dato, valg, 6, feilValg(dato, 6))
  assert.equal(bom.type, "svar")
  if (bom.type !== "svar") return
  assert.deepEqual([bom.riktig, bom.ferdig, bom.riktige], [false, true, 6])
  // A lost run can't go on, not even with the right answer to the next step or a retry of the missed one.
  assert.deepEqual(svarPa(dato, bom.valg, 7, fasitFor(dato, 7)), { type: "utakt" })
  assert.deepEqual(svarPa(dato, bom.valg, 6, fasitFor(dato, 6)), { type: "utakt" })

  // The whole ladder is a finished, won run that can't go on either.
  const alle = riktigeValg(dato, STEG - 1)
  const topp = svarPa(dato, alle, STEG - 1, fasitFor(dato, STEG - 1))
  assert.ok(topp.type === "svar" && topp.riktig && topp.ferdig && topp.riktige === STEG)
  if (topp.type === "svar") assert.deepEqual(svarPa(dato, topp.valg, STEG - 1, 0), { type: "utakt" })
})

test("millionaern: stored choices are read strictly", () => {
  const dato = dag(6)
  const tre = riktigeValg(dato, 3)
  assert.deepEqual(lesValg(dato, tre), tre)
  assert.deepEqual(lesValg(dato, "tull"), [])
  assert.deepEqual(lesValg(dato, { 0: 1 }), [])
  // Anything after the first wrong answer, or a bad value, is dropped.
  const feil = [...tre, feilValg(dato, 3)]
  assert.deepEqual(lesValg(dato, [...feil, fasitFor(dato, 4), fasitFor(dato, 5)]), feil)
  assert.deepEqual(lesValg(dato, [...tre, 7, fasitFor(dato, 4)]), tre)
  assert.deepEqual(lesValg(dato, [...tre, 1.5]), tre)
  assert.equal(lesValg(dato, Array(40).fill(0)).length <= STEG, true)
})

// ---- Scoring ----

test("millionaern: the score is how far you got, the kroner are the ladder's", () => {
  assert.equal(STIGE.length, STEG)
  assert.deepEqual([...STIGE], [100, 200, 300, 500, 1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 64_000, 125_000, 250_000, 500_000, 1_000_000])
  assert.equal(belopFor(0), 0)
  assert.equal(belopFor(1), 100)
  assert.equal(belopFor(7), 4_000)
  assert.equal(belopFor(STEG), 1_000_000)
  assert.equal(etikettFor(12).replace(/\s/g, " "), "125 000 kr")
  assert.equal(statusFor(STEG), "vunnet")
  assert.equal(statusFor(14), "ferdig")
  assert.equal(statusFor(0), "ferdig")

  const dato = dag(7)
  const svar = (valg: number[]) => valg.map((v, i) => ({ valg: v, fasit: fasitFor(dato, i) }))
  assert.equal(riktigeAv(svar([...riktigeValg(dato, 4), feilValg(dato, 4)])), 4)
  assert.equal(erFerdig(svar(riktigeValg(dato, 4))), false)
  assert.equal(erFerdig(svar(riktigeValg(dato, STEG))), true)

  // A finished run recomputed from its choices (for a result saved after logging in); an unfinished one is not a result.
  assert.deepEqual(oppsummer(dato, [...riktigeValg(dato, 9), feilValg(dato, 9)]), { riktige: 9, forsok: 10 })
  assert.deepEqual(oppsummer(dato, [feilValg(dato, 0)]), { riktige: 0, forsok: 1 })
  assert.deepEqual(oppsummer(dato, riktigeValg(dato, STEG)), { riktige: STEG, forsok: STEG })
  assert.equal(oppsummer(dato, riktigeValg(dato, 9)), null)
  assert.equal(oppsummer(dato, []), null)
  assert.equal(oppsummer(dato, [...riktigeValg(dato, 2), 9]), null)

  const del = delTekst(svar([...riktigeValg(dato, 3), feilValg(dato, 3)]), "no", "6. des.")
  assert.match(del, /^Millionærn · 6\. des\. · 300\skr\n🟩🟩🟩🟥\n3\/15 trinn\nthodh\.com\/spill\/millionaern$/)
  assert.match(delTekst(svar(riktigeValg(dato, STEG)), "en", "6 Dec"), /^Millionaire · 6 Dec · 1,000,000 kr\n🟩{15} 🏆\n15\/15 steps/u)
})

test("millionaern: equal steps share the place on the day's board, and it stays out of Seierherre", () => {
  const rad = (bruker: string, trinn: number): RaTavleRad => ({
    bruker_id: bruker,
    visningsnavn: bruker,
    dato: START,
    status: trinn === STEG ? "vunnet" : "ferdig",
    poeng: trinn,
    forsok: Math.min(STEG, trinn + 1),
    hint_antall: 0,
    tid_sek: null,
    signatur: null,
  })
  const tavle = aggregerLedertavle("millionaern", [rad("a", 7), rad("b", 12), rad("c", 7), rad("d", 0)], null, "poeng", false, true)
  assert.deepEqual(
    tavle.map((r) => [r.brukerId, r.plass, r.verdiTekst]),
    [
      ["b", 1, "12/15"],
      ["a", 2, "7/15"],
      ["c", 2, "7/15"],
      ["d", 4, "0/15"],
    ],
  )
  const { rader } = aggregerSeierherre({ millionaern: [rad("a", 15)] }, null, false, START)
  assert.deepEqual(rader, [])
})

// ---- Registered everywhere a daily game is ----

test("millionaern: registered as a daily, server-judged game with its own leaderboard", () => {
  const info = spill.find((s) => s.id === "millionaern")
  assert.ok(info)
  assert.equal(info.start, START)
  assert.equal(info.href, "/spill/millionaern")
  assert.equal(info.en.navn, "Millionaire")
  assert.equal(erHovedSpill("millionaern"), false)
  assert.ok((SERVER_SPILL as readonly string[]).includes("millionaern"))
  assert.ok((TAVLE_SPILL as readonly string[]).includes("millionaern"))
  assert.ok(!(SEIERHERRE_SPILL as readonly string[]).includes("millionaern"))
  assert.equal(TAVLE_META.millionaern.dagStandard, "poeng")
  assert.equal(metrikkEtikett("millionaern", "poeng", "dag", "en"), "Steps")

  // Days before the start send players to today's ladder; the start day itself is a page.
  assert.deepEqual(rutSpill("/spill/millionaern", "2026-12-01", "2026-12-08"), { type: "redirect", sti: "/spill/millionaern" })
  assert.deepEqual(rutSpill("/spill/millionaern", START, "2026-12-08"), { type: "rewrite", sti: `/spill/millionaern/${START}` })
  assert.deepEqual(forhandsbygdeDager("millionaern", START), [{ dag: `i-dag-${START}` }])

  // Never the show's look or wording, and the video link is the owner's own.
  assert.equal(MILLIONAERN_VIDEO, "https://youtu.be/-2k3QGCFMe0")
  const kilde = [
    readFileSync("features/spill/components/millionaern.tsx", "utf8"),
    readFileSync("app/(site)/spill/millionaern/[dag]/page.tsx", "utf8"),
    readFileSync("features/spill/lib/millionaern.ts", "utf8"),
  ].join("\n")
  assert.doesNotMatch(kilde, /Who Wants|final answer|Phone a Friend|Ask the Audience|50:50|Ring en venn|Spør publikum/i)
  assert.match(kilde, /MILLIONAERN_VIDEO/)

  // The page, the API route, the proxy matcher and the desktop (YT folder, own icon).
  readFileSync("app/(site)/spill/api/millionaern/route.ts", "utf8")
  assert.match(readFileSync("proxy.ts", "utf8"), /\|millionaern\)\/:dag\?/)
  const skrivebord = readFileSync("components/skrivebord/skrivebord.tsx", "utf8")
  const yt = skrivebord.slice(skrivebord.indexOf("const ytVideoProgrammer"), skrivebord.indexOf("const sosialProgrammer"))
  assert.match(yt, /mal: "\/spill\/millionaern", ikon: "millionaern"/)
  assert.match(readFileSync("components/skrivebord/ikoner.tsx", "utf8"), /\n {2}millionaern: \(/)
  // A result played logged out can be saved to the account later.
  assert.match(readFileSync("features/spill/lib/server/klient-verifisering.ts", "utf8"), /case "millionaern"/)
  // The page never gets the bank: no question data is imported by the page or the component.
  for (const fil of ["features/spill/components/millionaern.tsx", "app/(site)/spill/millionaern/[dag]/page.tsx"]) {
    assert.doesNotMatch(readFileSync(fil, "utf8"), /data\/millionaern|millionaern-logikk/, fil)
  }
})
