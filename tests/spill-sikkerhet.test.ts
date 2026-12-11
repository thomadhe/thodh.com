import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import former from "../features/spill/data/geografi/former.json"
import { tilfeldig } from "../features/spill/lib/dag"
import { forvrengForm } from "../features/spill/lib/omriss-form"
import { flettOkt, kanFortsetteFraToken, type DbOktRad } from "../features/spill/lib/server/okt-flett"
import { lesBevis, lesOkt, lesOktRad, signerBevis, signerOkt, signerOktRad, type OktPayload } from "../features/spill/lib/server/resultat-signatur"

const MEG = "11111111-1111-4111-8111-111111111111"
const ANNEN = "22222222-2222-4222-8222-222222222222"
const DATO = "2026-11-20"
const NA = Date.UTC(2026, 10, 20, 12)

const klient = (p: Partial<Omit<OktPayload, "v" | "t" | "sp" | "d">> = {}) =>
  lesOkt(signerOkt({ sp: "gjettelos", d: DATO, st: NA - 60_000, f: 0, h: 0, ...p }), "gjettelos", DATO)

const signertRad = (p: { n: number; f?: number; x: Record<string, unknown>; u?: string; dq?: boolean; st?: number }): DbOktRad => ({
  forsok: p.f ?? 0,
  hint_antall: 0,
  fasit_hentet: false,
  data: signerOktRad({ u: p.u ?? MEG, sp: "gjettelos", d: DATO, n: p.n, st: p.st ?? NA - 120_000, f: p.f ?? 0, h: 0, x: p.x, ...(p.dq ? { dq: true } : {}) }),
})

test("øktfletting: egenskrevet data i spill_okter (PostgREST) blir ignorert og diskvalifiserer økten", () => {
  const rad: DbOktRad = { forsok: 1, hint_antall: 0, fasit_hentet: false, data: { s: { 0: 10, 1: 10, 2: 10 } } }
  const okt = flettOkt(klient({ u: MEG, f: 1, x: { s: { 0: 2 } } }), rad, MEG, "gjettelos", DATO, NA)
  assert.deepEqual(okt.data, { s: { 0: 2 } }, "radens usignerte data skal aldri overstyre")
  assert.equal(okt.diskvalifisert, true)

  // A signature that is valid but forged around (other user, other day, other game, changed text) counts the same.
  const gyldig = signertRad({ n: 3, f: 1, x: { s: { 0: 4 } } }).data as { n: number; j: string; s: string }
  for (const data of [
    { ...gyldig, j: gyldig.j.replace('"0":4', '"0":10') },
    { ...gyldig, n: 99 },
    signertRad({ n: 3, f: 1, x: { s: { 0: 10 } }, u: ANNEN }).data,
    signerOkt({ sp: "gjettelos", d: DATO, st: NA, f: 1, h: 0, x: { s: { 0: 10 } } }),
  ]) {
    const o = flettOkt(null, { forsok: 1, hint_antall: 0, fasit_hentet: false, data }, MEG, "gjettelos", DATO, NA)
    assert.equal(o.diskvalifisert, true)
    assert.deepEqual(o.data, {})
  }
  assert.equal(lesOktRad(gyldig, MEG, "gjettelos", "2026-11-21"), null)
  assert.equal(lesOktRad(gyldig, MEG, "mer-eller-mindre", DATO), null)
})

test("øktfletting: server-signert raddata er fasit, også uten klienttoken", () => {
  const rad = signertRad({ n: 4, f: 2, x: { s: { 0: 3, 1: 5 } }, st: NA - 300_000 })
  const okt = flettOkt(null, rad, MEG, "gjettelos", DATO, NA)
  assert.equal(okt.diskvalifisert, false)
  assert.deepEqual(okt.data, { s: { 0: 3, 1: 5 } })
  assert.equal(okt.n, 4)
  assert.equal(okt.forsok, 2)
  assert.equal(okt.startetMs, NA - 300_000, "starttiden kommer fra den signerte tilstanden")

  // An older own token cannot override the row; the row wins on the same keys.
  const medGammel = flettOkt(klient({ u: MEG, f: 1, x: { s: { 0: 9 } }, st: NA - 200_000 }), rad, MEG, "gjettelos", DATO, NA)
  assert.deepEqual(medGammel.data, { s: { 0: 3, 1: 5 } })
  assert.equal(medGammel.diskvalifisert, false)

  // Raising plain counters only costs the player.
  const hevet = flettOkt(null, { ...rad, forsok: 40, fasit_hentet: true }, MEG, "gjettelos", DATO, NA)
  assert.equal(hevet.forsok, 40)
  assert.equal(hevet.fasitHentet, true)
})

test("øktfletting: en tom rad uten fremdrift er grei, men startet_kl fra raden brukes aldri", () => {
  const okt = flettOkt(null, { forsok: 0, hint_antall: 0, fasit_hentet: false, data: {} }, MEG, "gjettelos", DATO, NA)
  assert.equal(okt.diskvalifisert, false)
  assert.equal(okt.startetMs, NA)
  assert.equal(okt.n, 0)
  // An unsigned row that only carries counters (e.g. data cleared before the migration) still disqualifies.
  assert.equal(flettOkt(null, { forsok: 3, hint_antall: 0, fasit_hentet: false, data: {} }, MEG, "gjettelos", DATO, NA).diskvalifisert, true)
})

test("øktfletting: spill startet utlogget teller ikke på ledertavlen, og flagget følger økten videre", () => {
  // Logged out: the token alone decides; nothing is disqualified there (it shows on the receipt instead).
  const ute = flettOkt(klient({ f: 2, x: { s: { 0: 1, 1: 1 } } }), null, null, "gjettelos", DATO, NA)
  assert.equal(ute.diskvalifisert, false)
  assert.deepEqual(ute.data, { s: { 0: 1, 1: 1 } })

  // Logging in mid-game with a logged-out (or another account's) token that has progress disqualifies.
  assert.equal(flettOkt(klient({ f: 2, x: { s: { 0: 1 } } }), null, MEG, "gjettelos", DATO, NA).diskvalifisert, true)
  assert.equal(flettOkt(klient({ u: ANNEN, f: 1, x: { s: { 0: 1 } } }), null, MEG, "gjettelos", DATO, NA).diskvalifisert, true)
  // A fresh logged-out token without progress, or one's own token, is fine.
  assert.equal(flettOkt(klient(), null, MEG, "gjettelos", DATO, NA).diskvalifisert, false)
  assert.equal(flettOkt(klient({ u: MEG, f: 1, x: { s: { 0: 1 } } }), null, MEG, "gjettelos", DATO, NA).diskvalifisert, false)

  // Once disqualified, the signed row and the token carry it.
  assert.equal(flettOkt(null, signertRad({ n: 2, x: {}, dq: true }), MEG, "gjettelos", DATO, NA).diskvalifisert, true)
  assert.equal(flettOkt(klient({ u: MEG, dq: true }), null, MEG, "gjettelos", DATO, NA).diskvalifisert, true)
})

test("bevis: navngir brukeren bare når hele økten var innlogget", () => {
  const felles = { sp: "omriss" as const, d: DATO, status: "vunnet" as const, etikett: "2/6", poeng: 5, forsok: 2, hint: 0, tidSek: 40 }
  assert.equal(lesBevis(signerBevis({ ...felles, u: MEG }))?.u, MEG)
  assert.equal(lesBevis(signerBevis(felles))?.u, undefined)
  const kilde = readFileSync("features/spill/lib/server/klient-verifisering.ts", "utf8")
  assert.match(kilde, /verifisert: !diska && b\.u === userId/)
  const rute = readFileSync("app/(site)/spill/api/resultater/route.ts", "utf8")
  assert.match(rute, /verifiserKlientResultat\([^)]*innlogget\.user\.id\)/)
})

test("spill_okter-migrasjonen hindrer tilbakerulling av signert tilstand og sletting", () => {
  const sql = readFileSync("supabase/migrations/20261129120000_spill_okter_signert_data.sql", "utf8")
  assert.match(sql, /create or replace function public\.spill_okter_monoton\(\)/)
  assert.match(sql, /\(new\.data ->> 'n'\)::numeric <= \(old\.data ->> 'n'\)::numeric/)
  assert.match(sql, /new\.forsok := greatest\(old\.forsok, new\.forsok\)/)
  assert.match(sql, /new\.startet_kl := old\.startet_kl/)
  assert.match(sql, /revoke delete, truncate on public\.spill_okter from anon, authenticated/)
  assert.ok(readFileSync("tests/spill-okter-rls.sql", "utf8").includes("rollback;"))
})

test("Omriss: dagens side viser et omriss som ikke er tekstlikt noe offentlig omriss", () => {
  const alle = Object.values(former as Record<string, string>)
  const kjente = new Set(alle)
  const r = tilfeldig("test")
  for (const form of alle.slice(0, 40)) {
    const ut = forvrengForm(form, r)
    assert.notEqual(ut, form)
    assert.ok(!kjente.has(ut))
    assert.equal(ut.split("z").length, form.split("z").length, "samme antall ringer")
    assert.match(ut, /^(M-?[\d.]+ -?[\d.]+l[-\d. ]*z)+$/)
    const boks = (p: string) => {
      const xs: number[] = []
      const ys: number[] = []
      for (const ring of p.split("z").filter(Boolean)) {
        const [m, rest] = ring.slice(1).split("l")
        let [x, y] = m.split(" ").map(Number)
        xs.push(x)
        ys.push(y)
        const t = (rest.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
        for (let i = 0; i < t.length; i += 2) {
          x += t[i]
          y += t[i + 1]
          xs.push(x)
          ys.push(y)
        }
      }
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    }
    const [a, b] = [boks(form), boks(ut)]
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(a[i] - b[i]) < 0.25, `omrisset skal se likt ut (${a[i]} / ${b[i]})`)
  }
  const side = readFileSync("app/(site)/spill/omriss/[dag]/page.tsx", "utf8")
  assert.match(side, /dagensOmrissForm\(dato\)/)
  const server = readFileSync("features/spill/lib/server/omriss.ts", "utf8")
  assert.doesNotMatch(server, /return \{ id: l\.id, form:/, "dagensOmriss skal ikke gi ut den rå formen")
})

test("Moggern ICE: TURN bare for innloggede, sjekket mot Supabase Auth", () => {
  const rute = readFileSync("app/(site)/spill/api/moggern/ice/route.ts", "utf8")
  assert.match(rute, /await hentInnlogget\(request\)/)
  assert.doesNotMatch(rute, /^\s*true,\s*$/m)
  assert.ok(readFileSync("proxy.ts", "utf8").includes('"/spill/api/moggern/ice"'))
})

test("ledertavle: bare dagens spill teller, også når det fullføres etter midnatt", async () => {
  const { spiltPaaDagen } = await import("../features/spill/lib/server/okt-flett")
  const kveld = new Date("2026-11-29T22:30:00Z") // 23:30 i Oslo, 29. november
  const natt = new Date("2026-11-29T23:30:00Z") // 00:30 i Oslo, 30. november
  assert.equal(spiltPaaDagen("2026-11-29", null, kveld), true)
  // An earlier day caught up from the calendar does not count.
  assert.equal(spiltPaaDagen("2026-11-20", null, kveld), false)
  assert.equal(spiltPaaDagen("2026-11-20", kveld.getTime(), kveld), false)
  // Started on its day, finished after midnight: still counts. Started after midnight: does not.
  assert.equal(spiltPaaDagen("2026-11-29", kveld.getTime(), natt), true)
  assert.equal(spiltPaaDagen("2026-11-29", natt.getTime(), natt), false)
})

test("økt uten radlesing: bare et token med radens teller, utstedt til samme konto, kan brukes alene", () => {
  // No counter (issued logged out, by older code, or after a write that failed): the row must be read.
  assert.equal(kanFortsetteFraToken(klient({ u: MEG, f: 3 }), MEG), false)
  assert.equal(kanFortsetteFraToken(null, MEG), false)
  // Another account's token, a logged-out token or a logged-out request never skips the row.
  assert.equal(kanFortsetteFraToken(klient({ u: ANNEN, f: 3, n: 3 }), MEG), false)
  assert.equal(kanFortsetteFraToken(klient({ f: 3, n: 3 }), MEG), false)
  assert.equal(kanFortsetteFraToken(klient({ u: MEG, f: 3, n: 3 }), null), false)
  assert.equal(kanFortsetteFraToken(klient({ u: MEG, f: 3, n: 3 }), MEG), true)
  // Only whole positive counters survive reading the token.
  for (const n of [0, -1, 1.5, Number.NaN]) assert.equal(klient({ u: MEG, n })?.n, undefined)
  // The counter is signed with the rest: changing it by hand voids the token.
  const pakke = signerOkt({ sp: "gjettelos", d: DATO, st: NA, f: 20, h: 0, u: MEG, n: 20 })
  assert.equal(lesOkt({ ...pakke, j: pakke.j.replace('"n":20', '"n":21') }, "gjettelos", DATO), null)
})

test("økt uten radlesing: tokenet alene gir samme økt som fletting med raden det ble lagret sammen med", () => {
  const felt = { st: NA - 90_000, f: 7, x: { vunnet: true } }
  for (const dq of [false, true]) {
    const token = klient({ u: MEG, h: 2, fh: true, n: 9, ...felt, ...(dq ? { dq: true } : {}) })
    const rad: DbOktRad = {
      forsok: 7,
      hint_antall: 2,
      fasit_hentet: true,
      data: signerOktRad({ u: MEG, sp: "gjettelos", d: DATO, n: 9, h: 2, fh: true, ...felt, ...(dq ? { dq: true } : {}) }),
    }
    const medRad = flettOkt(token, rad, MEG, "gjettelos", DATO, NA)
    assert.deepEqual({ ...flettOkt(token, null, MEG, "gjettelos", DATO, NA), n: token!.n }, medRad)
  }
})

test("dagsspill uten proxy: hver side som nås gjennom /spill/d/ avviser dager som ikke er kommet", () => {
  const utenProxy: string[] = JSON.parse(readFileSync("features/spill/components/dagsspill-uten-proxy.json", "utf8"))
  assert.ok(utenProxy.includes("67-stegern"))
  for (const id of utenProxy) {
    const side = readFileSync(`app/(site)/spill/${id}/[dag]/page.tsx`, "utf8")
    assert.ok(side.includes(`dagForSpillside("${id}"`), `${id} må bruke dagForSpillside`)
    assert.ok(!/\bdagForSide\(/.test(side), `${id} må ikke bruke dagForSide, som svarer 404 (cachet) for dager som kommer`)
  }
})
