// Measures the CPU time 6/7-Stegern's server logic spends per request: module load, the first call of each kind on a
// cold instance, and warm calls after that. Each scenario runs in a fresh Node process, as a cold Vercel instance does.
//
//   node scripts/stegern-maal.mjs                     all scenarios, 3 runs each (median shown)
//   node scripts/stegern-maal.mjs 5                   5 runs each
//   node scripts/stegern-maal.mjs 3 <fil.ts>          another copy of stegern-logikk.ts (say, the last commit's), to compare
//
// JSON is loaded with JSON.parse, as Next's bundle does, not as an object literal.
//
// Answer texts are made up here from typing patterns; nothing from the lists is printed.

import { build } from "esbuild"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const runder = Number(process.argv[2]) || 3
const modul = process.argv[3] ? path.resolve(process.argv[3]) : path.join(rot, "features/spill/lib/server/stegern-logikk.ts")
const jsonSomNext = {
  name: "json-som-next",
  setup(b) {
    b.onLoad({ filter: /\.json$/ }, async (a) => {
      const { readFile } = await import("node:fs/promises")
      return { contents: `export default JSON.parse(${JSON.stringify(await readFile(a.path, "utf8"))})`, loader: "js" }
    })
  },
}
const mappe = await mkdtemp(path.join(tmpdir(), "stegern-maal-"))

// The scenario runner, bundled with the logic exactly as the tests are.
const inngang = path.join(rot, "scripts", ".stegern-maal-inngang.ts")
await writeFile(
  inngang,
  `
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000 }
const t0 = cpu()
const L = await import(${JSON.stringify(modul.split(path.sep).join("/"))})
const D = await import("../features/spill/lib/dag")
const lastet = cpu() - t0
// A fixed day (the bank's first), so runs compare.
const dato = process.env.DATO || "2026-11-02"
const scenario = process.env.SCENARIO
const ut: Record<string, number> = { modul: lastet }
const maal = (navn: string, f: () => unknown) => { const a = cpu(); f(); ut[navn] = cpu() - a }
// Texts as players type them, made from the day's own answers (read raw, so no cache is warmed): the start of an
// answer, the answer with a typo, the whole answer, plus a few made-up words. Never printed.
const dag = L.dagFor(dato)
const prompt = (nr: number) => (nr === 6 ? dag.finale : dag.sporsmal[nr])
const navn = (nr: number) => prompt(nr).svar.split("|").flatMap((g: string) => g.split(",")).map((x: string) => x.split("/")[0].trim()).filter((x: string) => /^[^#$@]/.test(x) && x.length >= 5)
const skrivefeil = (x: string) => x.slice(0, 2) + x[3] + x[2] + x.slice(4)
// Country prompts list ids ("#DE"), not names: then a few countries.
const typisk = (nr: number) => { const n = navn(nr).length ? navn(nr) : ["Frankrike", "Østerrike", "Nederland"]; return [n[0], n[1] ?? n[0], n[n.length - 1]].flatMap((x) => [x.slice(0, 4), skrivefeil(x.slice(0, 6)), skrivefeil(x), x]) }
const tekster = (nr: number) => [...typisk(nr), "zxqv", "asdfg", "the beatles", "kong haral"]
if (scenario === "forslag") {
  maal("forste", () => L.forslagFor(dato, 0, typisk(0)[2], "no"))
  maal("andre-sporsmal", () => L.forslagFor(dato, 1, typisk(1)[2], "no"))
  const a = cpu()
  let n = 0
  for (let nr = 0; nr < 5; nr++) for (const t of tekster(nr)) { L.forslagFor(dato, nr, t, "no"); n++ }
  ut["varm-snitt"] = (cpu() - a) / n
} else if (scenario === "forslag-en") {
  maal("forste", () => L.forslagFor(dato, 0, typisk(0)[2], "en"))
  const a = cpu()
  let n = 0
  for (let nr = 0; nr < 5; nr++) for (const t of tekster(nr)) { L.forslagFor(dato, nr, t, "en"); n++ }
  ut["varm-snitt"] = (cpu() - a) / n
} else if (scenario === "svar") {
  maal("forste", () => L.vurderSvar(dato, 0, typisk(0)[2], "no"))
  maal("ikkeOrd-forste", () => L.erIkkeOrd("sdgjk"))
  maal("kvittering", () => L.kvittering(dato, 0, "bananr"))
  const a = cpu()
  let n = 0
  for (let nr = 0; nr < 5; nr++) for (const t of tekster(nr)) { const r = L.vurderSvar(dato, nr, t, "no"); if (r.nivaa === 0) L.erIkkeOrd(t); n++ }
  ut["varm-snitt"] = (cpu() - a) / n
} else if (scenario === "ikkeord") {
  maal("forste", () => L.erIkkeOrd("sdgjk"))
} else if (scenario === "sjette") {
  maal("forste", () => L.sjetteNr(dato))
} else if (scenario === "okt") {
  // A whole day as one player plays it on a cold instance: typing (suggestions), five answers, question 6 and the final.
  const a = cpu()
  for (let nr = 0; nr < 5; nr++) {
    const [a1, a2, a3] = typisk(nr)
    for (const t of [a1, a2, a3]) L.forslagFor(dato, nr, t, "no")
    const r = L.vurderSvar(dato, nr, nr === 2 ? "kong haral" : a3, "no")
    if (r.nivaa === 0) L.erIkkeOrd("kong haral")
  }
  L.erGjentatt(dato, typisk(0)[2], typisk(0)[3], "no")
  const [f1, f2, f3] = typisk(6)
  for (const t of [f1, f2]) L.forslagFor(dato, 6, t, "no")
  L.vurderSvar(dato, 6, f3, "no")
  ut["hele-okta"] = cpu() - a
}
console.log(JSON.stringify(ut))
`,
)
try {
  const fil = path.join(mappe, "inngang.mjs")
  await build({ entryPoints: [inngang], outfile: fil, bundle: true, platform: "node", format: "esm", logLevel: "error", plugins: [jsonSomNext] })
  const scenarier = ["forslag", "forslag-en", "svar", "ikkeord", "sjette", "okt"]
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
  for (const scenario of scenarier) {
    const kjoringer = []
    for (let k = 0; k < runder; k++) {
      const r = spawnSync(process.execPath, [fil], { env: { ...process.env, SCENARIO: scenario }, encoding: "utf8" })
      if (r.status !== 0) throw new Error(r.stderr)
      kjoringer.push(JSON.parse(r.stdout.trim().split("\n").pop()))
    }
    const felt = Object.keys(kjoringer[0])
    console.log(`${scenario.padEnd(11)} ${felt.map((f) => `${f}=${median(kjoringer.map((x) => x[f])).toFixed(f === "varm-snitt" ? 2 : 0)} ms`).join("  ")}`)
  }
} finally {
  await rm(mappe, { recursive: true, force: true })
  await rm(inngang, { force: true })
}
