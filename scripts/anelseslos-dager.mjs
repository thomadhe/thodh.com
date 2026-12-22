// Writes features/spill/data/anelseslos/day-order.txt: which word is the answer in Anelsesløs on which day.
//
//   node scripts/anelseslos-dager.mjs 2026-12-27
//
// Every day up to and including the date keeps the answer it has; the days after it are laid out again from
// hemmelige-ord.ts. Pick a date no earlier than the day the change goes live. No word comes again before the whole list
// is used, and no two alike words (`likeSvar`) are within DAGER_MELLOM_LIKE days of each other, also where the order
// starts over. The script never prints a word.
import { readFileSync, writeFileSync } from "node:fs"
import { dagNummer, erGyldigDato, iDagOslo, leggTilDager, START_DATO, tilfeldig } from "../features/spill/lib/dag.ts"
import { DAGER_MELLOM_LIKE, dagensOrd, lastModell, likeSvar } from "../features/spill/lib/server/anelseslos-logikk.ts"

const frys = process.argv[2]
if (!erGyldigDato(frys) || frys < iDagOslo()) {
  console.error("Bruk: node scripts/anelseslos-dager.mjs <ÅÅÅÅ-MM-DD>, siste dag som skal beholdes (i dag eller senere).")
  process.exit(1)
}
const kilde = readFileSync("features/spill/lib/server/hemmelige-ord.ts", "utf8")
const liste = [...kilde.slice(kilde.indexOf("["), kilde.lastIndexOf("]")).matchAll(/"([a-z]+)"/g)].map((t) => t[1])
const faste = Array.from({ length: dagNummer(frys) + 1 }, (_, n) => dagensOrd(n))

// Words that are only in the kept days (taken out of the list since) still count when alike words are kept apart.
const alle = [...new Set([...liste, ...faste])]
const like = likeSvar(lastModell(), alle)
const nr = new Map(alle.map((o, i) => [o, i]))
const start = faste.map((o) => nr.get(o))

/** One try: fill the days in order with a random usable word, the ones with most alike words left first. Null = stuck. */
function legg(rng) {
  const rekke = [...start]
  const brukt = alle.map((_, i) => rekke.filter((x) => x === i).length)
  const mine = liste.map((o) => nr.get(o))
  // The round is over when every word has been used equally often, and at least once after the kept days.
  const runder = Math.max(...mine.map((i) => brukt[i])) + (mine.every((i) => brukt[i] === brukt[mine[0]]) ? 1 : 0)
  const mangler = mine.reduce((sum, i) => sum + Math.max(0, runder - brukt[i]), 0)
  const slutt = rekke.length + mangler
  while (rekke.length < slutt) {
    const n = rekke.length
    const naer = rekke.slice(-DAGER_MELLOM_LIKE)
    for (let k = 0; k < DAGER_MELLOM_LIKE - (slutt - 1 - n); k++) naer.push(rekke[k])
    const minst = Math.min(...mine.map((i) => brukt[i]))
    let valgt = -1
    let best = -1
    for (const i of mine) {
      if (brukt[i] !== minst || naer.some((x) => x === i || like[i].has(x))) continue
      let igjen = 0
      for (const x of like[i]) if (brukt[x] === minst) igjen++
      const poeng = igjen + rng() * 6
      if (poeng > best) [best, valgt] = [poeng, i]
    }
    if (valgt < 0) return null
    brukt[valgt]++
    rekke.push(valgt)
  }
  return rekke
}

let rekke = null
let forsok = 0
while (!rekke && forsok < 3000) rekke = legg(tilfeldig(`anelseslos-dager:${frys}:${forsok++}`))
if (!rekke) throw new Error("Fant ingen rekkefølge. Er mange av ordene i lista like hverandre?")

writeFileSync(
  "features/spill/data/anelseslos/day-order.txt",
  "# The answers in Anelsesløs, one line per day from " + START_DATO + ", in base64 so nobody reads tomorrow's by accident.\n" +
    "# Written by scripts/anelseslos-dager.mjs. Never edit, move or remove the line of a day that has been played.\n" +
    rekke.map((i) => Buffer.from(alle[i]).toString("base64")).join("\n") + "\n",
)
console.log(`${faste.length} dager beholdt, ${rekke.length - faste.length} lagt på nytt, til og med ${leggTilDager(START_DATO, rekke.length - 1)} (forsøk ${forsok}).`)
