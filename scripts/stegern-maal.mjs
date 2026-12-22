// Measures the CPU time 6/7-Stegern's server spends per request, as pages and routes call it (stegern.ts): module load,
// the first call of each kind on a cold instance, warm calls after that, and memory. Each scenario runs in a fresh Node
// process, as a cold Vercel instance does, and the bundle is split per dynamic import, as Next splits it.
//
//   node scripts/stegern-maal.mjs                     all scenarios, 3 runs each (mean shown)
//   node scripts/stegern-maal.mjs 5                   5 runs each
//   node scripts/stegern-maal.mjs 3 <repo> [<repo>]   other copies of the repo (say, the last commit's), run in turns
//
// Windows counts CPU time in steps of 15.6 ms, so a small difference needs many runs of one scenario:
//   SCENARIER=svar,duell node scripts/stegern-maal.mjs 30
// DATO=2027-02-27 measures another day.
//
// JSON is loaded with JSON.parse, as Next's bundle does. Answer texts are made up from the day's answers; nothing from
// the lists is printed.

import { build } from "esbuild"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const runder = Number(process.argv[2]) || 3
const rotter = process.argv.length > 3 ? process.argv.slice(3).map((r) => path.resolve(r)) : [rot]
const DATO = process.env.DATO || new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(new Date())
const scenarier = process.env.SCENARIER?.split(",") ?? ["svar", "bom", "forslag", "ikkeord", "sjette", "duell", "okt"]
const mappe = await mkdtemp(path.join(tmpdir(), "stegern-maal-"))
const sti = (...d) => path.join(...d).split(path.sep).join("/")

const plugins = [
  {
    name: "som-next",
    setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "tom" }))
      b.onLoad({ filter: /.*/, namespace: "tom" }, () => ({ contents: "", loader: "js" }))
      b.onLoad({ filter: /\.json$/ }, async (a) => ({ contents: `export default JSON.parse(${JSON.stringify(await readFile(a.path, "utf8"))})`, loader: "js" }))
    },
  },
]

// Texts players type, made in a process of their own from the whole bank, so the measured processes never load it.
async function tekster(r) {
  const inn = path.join(mappe, "tekster.ts")
  await writeFile(
    inn,
    `import { stegernDager } from "${sti(r, "features/spill/data/stegern")}"
import { dagNummer } from "${sti(r, "features/spill/lib/dag")}"
import { STEGERN_START } from "${sti(r, "features/spill/lib/stegern")}"
const dag = stegernDager[(dagNummer(${JSON.stringify(DATO)}) - dagNummer(STEGERN_START)) % stegernDager.length]
const navn = (nr: number) => (nr === 6 ? dag.finale : dag.sporsmal[nr]).svar.split("|").flatMap((g) => g.split(",")).map((x) => x.split("/")[0].trim()).filter((x) => /^[^#$@]/.test(x) && x.length >= 5)
const feil = (x: string) => x.slice(0, 2) + x[3] + x[2] + x.slice(4)
const typisk = (nr: number) => { const n = navn(nr).length ? navn(nr) : ["Frankrike", "Østerrike", "Nederland"]; return [n[0], n[1] ?? n[0], n[n.length - 1]].flatMap((x) => [x.slice(0, 4), feil(x.slice(0, 6)), feil(x), x]) }
console.log(JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 6].map((nr) => [nr, typisk(nr)]))))`,
  )
  const fil = path.join(mappe, "tekster.mjs")
  await build({ entryPoints: [inn], outfile: fil, bundle: true, platform: "node", format: "esm", logLevel: "error", plugins })
  return spawnSync(process.execPath, [fil], { encoding: "utf8" }).stdout.trim()
}

async function bunt(r, i) {
  const inn = path.join(mappe, `inn-${i}.ts`)
  await writeFile(
    inn,
    `const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000 }
const ut: Record<string, number> = {}
const maal = async (navn: string, f: () => unknown) => { const a = cpu(); await f(); ut[navn] = cpu() - a }
const t0 = cpu()
const L: any = await import("${sti(r, "features/spill/lib/server/stegern")}")
ut.modul = cpu() - t0
const dato = process.env.DATO!
const T: Record<string, string[]> = JSON.parse(process.env.TEKSTER!)
const tekster = (nr: number) => [...T[nr], "zxqv", "asdfg", "the beatles", "kong haral"]
const varm = async (f: (nr: number, t: string) => unknown) => { const a = cpu(); let n = 0; for (let nr = 0; nr < 5; nr++) for (const t of tekster(nr)) { await f(nr, t); n++ } ut.varm = (cpu() - a) / n }
// A copy from before stegern.ts was async takes the day as its third argument.
const runde = (r: number) => (L.duellSporsmal.length >= 4 ? L.duellSporsmal("BCDF", r, dato) : L.duellSporsmal("BCDF", r))
const sc = process.env.SCENARIO
if (sc === "svar") {
  await maal("forste", async () => { await L.vurderSvar(dato, 0, T[0][2], "no"); L.kvittering(dato, 0, T[0][2]) })
  await varm(async (nr, t) => { const r = await L.vurderSvar(dato, nr, t, "no"); if (r.nivaa === 0) await L.erIkkeOrd(t) })
} else if (sc === "bom") {
  await maal("forste", async () => { const r = await L.vurderSvar(dato, 1, "sdgjk", "no"); if (r.nivaa === 0) await L.erIkkeOrd("sdgjk") })
} else if (sc === "forslag") {
  await maal("forste", () => L.forslagFor(dato, 0, T[0][2], "no"))
  await varm((nr, t) => L.forslagFor(dato, nr, t, "no"))
} else if (sc === "ikkeord") {
  await maal("forste", () => L.erIkkeOrd("sdgjk"))
} else if (sc === "sjette") {
  await maal("forste", () => L.sjetteNr(dato))
} else if (sc === "duell") {
  await maal("forste", async () => { const q = (await runde(0))[0]; L.erDuellSporsmal(q.dato, q.nr); await L.stegernDuellDom({ kode: "BCDF", runde: 0, i: 0, dato: q.dato, nr: q.nr, id: "x", svar: "norge" }) })
  const a = cpu(); let n = 0
  for (let r = 1; r < 4; r++) for (const q of await runde(r)) { L.erDuellSporsmal(q.dato, q.nr); await L.stegernDuellDom({ kode: "BCDF", runde: r, i: n, dato: q.dato, nr: q.nr, id: "x", svar: "sverige" }); n++ }
  ut.varm = (cpu() - a) / n
} else if (sc === "okt") {
  // A whole day as one player plays it on a cold instance: typing (suggestions), five answers, question 6 and the final.
  await maal("forste", async () => {
    for (let nr = 0; nr < 5; nr++) {
      for (const t of T[nr].slice(0, 3)) await L.forslagFor(dato, nr, t, "no")
      const r = await L.vurderSvar(dato, nr, nr === 2 ? "kong haral" : T[nr][2], "no")
      if (r.nivaa === 0) await L.erIkkeOrd("kong haral")
      L.kvittering(dato, nr, T[nr][2])
    }
    L.sjetteNr(dato)
    await L.erGjentatt(dato, T[0][2], T[0][3], "no")
    await L.finaleTekst(dato)
    for (const t of T[6].slice(0, 2)) await L.forslagFor(dato, 6, t, "no")
    await L.vurderSvar(dato, 6, T[6][2], "no")
  })
}
ut.minne = process.memoryUsage().rss / 1048576
console.log(JSON.stringify(ut))`,
  )
  const ut = path.join(mappe, `bunt-${i}`)
  await build({ entryPoints: { bunt: inn }, outdir: ut, splitting: true, bundle: true, platform: "node", format: "esm", logLevel: "error", plugins })
  return path.join(ut, "bunt.js")
}

try {
  const bunter = []
  for (const [i, r] of rotter.entries()) bunter.push({ r, fil: await bunt(r, i), tekster: await tekster(r) })
  const res = bunter.map(() => ({}))
  for (let k = 0; k < runder; k++)
    for (const scenario of scenarier)
      for (const [i, b] of bunter.entries()) {
        const p = spawnSync(process.execPath, [b.fil], { env: { ...process.env, SCENARIO: scenario, DATO, TEKSTER: b.tekster }, encoding: "utf8" })
        if (p.status !== 0) throw new Error(p.stderr)
        for (const [f, v] of Object.entries(JSON.parse(p.stdout.trim().split("\n").pop()))) ((res[i][scenario] ??= {})[f] ??= []).push(v)
      }
  const snitt = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
  console.log(`${DATO}, ${runder} runder, snitt. CPU i ms, minne (RSS) i MB.`)
  for (const [i, b] of bunter.entries()) {
    console.log(`\n${b.r}`)
    for (const scenario of scenarier) {
      const felt = Object.entries(res[i][scenario])
      console.log(`${scenario.padEnd(8)} ${felt.map(([f, v]) => `${f}=${snitt(v).toFixed(f === "varm" ? 2 : 0)}`).join("  ")}`)
    }
  }
} finally {
  await rm(mappe, { recursive: true, force: true })
}
