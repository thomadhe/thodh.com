// Builds features/spill/lib/server/stegern-bankindeks.json: 6/7-Stegern's bank-wide word lists, built ahead of time
// so a cold server need not build every prompt in the bank on its first answer or suggestion. Run it after changing
// the answer lists (features/spill/data/stegern*, ekstra-svar.json, the country data) or the matching code; a test
// fails until it is run. A stale file is never used: the server checks its fingerprint and then builds the lists itself.
//
//   node scripts/stegern-bygg-indeks.mjs

import { build } from "esbuild"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const mappe = await mkdtemp(path.join(tmpdir(), "stegern-indeks-"))
try {
  const fil = path.join(mappe, "indeks.mjs")
  await build({
    entryPoints: [path.join(rot, "features/spill/lib/server/stegern-logikk.ts")],
    outfile: fil,
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "error",
  })
  const { lagBankIndeks } = await import(pathToFileURL(fil).href)
  const indeks = lagBankIndeks()
  const ut = path.join(rot, "features/spill/lib/server/stegern-bankindeks.json")
  await writeFile(ut, JSON.stringify(indeks) + "\n")
  console.log(`Skrev ${path.relative(rot, ut)} (${indeks.no.ord.split("\n").length} + ${indeks.en.ord.split("\n").length} ord, avtrykk ${indeks.avtrykk.slice(0, 12)})`)
} finally {
  await rm(mappe, { recursive: true, force: true })
}
