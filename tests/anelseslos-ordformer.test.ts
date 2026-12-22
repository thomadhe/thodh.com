// Forms of one word are ONE word in Anelsesløs (features/spill/data/anelseslos/same-words.tsv), and a guard over the
// whole word list finds pairs nobody has read yet. Messages never name a secret word.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { gjettMot, lastModell, ordIndeks, rangering } from "../features/spill/lib/server/anelseslos-logikk"
import { boyninger, lesSammeOrd, lesUlikeOrd, mistenkeligePar } from "./fixtures/anelseslos-ordformer"

const m = lastModell()
const DATA = "features/spill/data/anelseslos"
const raaOrd = readFileSync(`${DATA}/vocab.txt`, "utf8").split(/\r?\n/)
const kilde = readFileSync("features/spill/lib/server/hemmelige-ord.ts", "utf8")
const hemmelige = [...kilde.slice(kilde.indexOf("["), kilde.lastIndexOf("]")).matchAll(/"([a-z]+)"/g)].map((t) => t[1])

test("Anelsesløs: scissor vinner når svaret er scissors, og tar ingen plass", () => {
  const h = m.indeks.get("scissors")!
  for (const form of ["scissors", "scissor", "Scissor ", "scissored", "scissoring"]) {
    assert.deepEqual(gjettMot(h, form), { ok: true, ord: "scissors", avstand: 1 })
  }
  // Hints and the ten closest words are both read from this ranking.
  const r = rangering(h)
  assert.equal(r.rekkefolge.length, m.ord.length)
  assert.ok(!Array.from(r.rekkefolge, (i) => m.ord[i]).includes("scissor"))
})

test("Anelsesløs: former av samme ord er ett ord, ulike ord er to", () => {
  for (const [a, b] of [["trouser", "trousers"], ["teach", "teaching"], ["elf", "elves"], ["bacterium", "bacteria"], ["shake", "shook"], ["bad", "worst"], ["good", "better"], ["sulphur", "sulfur"], ["fibre", "fiber"], ["pyjamas", "pajamas"], ["planes", "plane"], ["going", "gone"], ["person", "people"], ["historic", "historical"], ["electric", "electrical"], ["twenty", "twenties"]]) {
    assert.ok(ordIndeks(m, a) !== undefined && ordIndeks(m, a) === ordIndeks(m, b), `${a}/${b} er samme ord`)
  }
  assert.equal(m.ord[ordIndeks(m, "trouser")!], "trousers")
  for (const [a, b] of [["new", "news"], ["custom", "customs"], ["happy", "happiness"], ["bake", "baker"], ["build", "building"], ["cheque", "check"], ["mummy", "mommy"], ["rise", "rose"], ["short", "shorts"], ["plan", "plane"]]) {
    assert.ok(ordIndeks(m, a) !== undefined && ordIndeks(m, b) !== undefined, `${a} og ${b} finnes`)
    assert.notEqual(ordIndeks(m, a), ordIndeks(m, b), `${a}/${b} er to ord`)
  }
})

test("Anelsesløs: same-words.tsv er hel, og hvert ord beholder sin egen vektor", () => {
  const sett = new Set<string>()
  for (const gruppe of lesSammeOrd()) {
    assert.ok(gruppe.length > 1, `«${gruppe[0]}» har ingen former`)
    for (const o of gruppe) {
      assert.match(o, /^[a-z]{2,22}$/)
      assert.ok(!sett.has(o), `«${o}» står to ganger`)
      sett.add(o)
      assert.equal(m.ord[ordIndeks(m, o)!], gruppe[0], `«${o}» gir ikke «${gruppe[0]}»`)
    }
  }
  // The files were built together: a word's vector is the one at its line in vocab.txt.
  const raa = readFileSync(`${DATA}/vectors.bin`)
  const raaIndeks = new Map(raaOrd.map((o, i) => [o, i]))
  let nyeNavn = 0
  m.ord.forEach((o, i) => {
    const j = raaIndeks.get(o)
    if (j === undefined) return void nyeNavn++
    const fra = Buffer.from(m.vektorer.buffer, m.vektorer.byteOffset + i * 300, 300)
    assert.ok(fra.equals(raa.subarray(j * 300, (j + 1) * 300)), `feil vektor for «${o}»`)
  })
  assert.ok(nyeNavn < 30, "bare noen få ord har fått nytt navn (trouser → trousers)")
  assert.equal(m.vektorer.length, m.ord.length * 300)
  for (const [f, i] of m.former) assert.ok(i >= 0 && i < m.ord.length && !m.indeks.has(f), `formen «${f}» er også et eget ord`)
})

test("Anelsesløs: hvert hemmelige ord finnes, og ingen to dager har samme svar", () => {
  const svar = hemmelige.map((o) => ordIndeks(m, o))
  assert.ok(svar.every((i) => i !== undefined), "et hemmelig ord mangler i ordlisten")
  assert.equal(new Set(svar).size, svar.length, "to hemmelige ord er former av samme ord")
})

test("Anelsesløs: ingen uvurderte par i ordlisten kan være former av samme ord", () => {
  const vurdert = lesUlikeOrd()
  const nye = mistenkeligePar(m.ord).filter((p) => !vurdert.has(p))
  assert.deepEqual(
    nye,
    [],
    "Les parene: er de samme ord, legg dem i same-words.tsv; er de ulike ord, i tests/fixtures/anelseslos-ulike-ord.txt",
  )
  // The guard itself works: it finds nearly every pair merged by hand when the untouched list is read again.
  const funnet = new Set(mistenkeligePar(raaOrd).flatMap((p) => p.split(" ")))
  const iRaa = new Set(raaOrd)
  // (trouser only took a new name; trousers was never a second word in the list.)
  const slatt = raaOrd.filter((o) => m.former.has(o) && iRaa.has(m.ord[m.former.get(o)!]))
  const oversett = slatt.filter((o) => !funnet.has(o))
  assert.ok(slatt.length > 500)
  assert.ok(oversett.length <= 5, `vakta ser ikke: ${oversett.join(", ")}`)
})

test("Anelsesløs: en bøyd form peker på ordet den er bøyd av", () => {
  // planes once meant plan, and robes rob: the form fits another word by the rules, but not the one it points to.
  const former = new Map<number, string[]>()
  for (const [f, i] of m.former) former.set(i, [...(former.get(i) ?? []), f])
  const passer = new Map<string, string>()
  for (const o of m.ord) for (const f of boyninger(o)) passer.set(f, o)
  // Spelling variants and words whose stem is another word on purpose (exhausting is exhausted, not exhaust).
  const riktige = new Set("better traveller diagnoses adviser airing arming banding booking bored bounded conditioned coupling exhausting flier ironing mated parked parting plier reasoned spacing tiring".split(" "))
  const feil: string[] = []
  for (const [f, i] of m.former) {
    if (!passer.has(f) || riktige.has(f)) continue
    if (![m.ord[i], ...former.get(i)!].some((o) => boyninger(o).has(f))) feil.push(`${f} → ${m.ord[i]}, ikke ${passer.get(f)}`)
  }
  assert.deepEqual(feil, [])
})
