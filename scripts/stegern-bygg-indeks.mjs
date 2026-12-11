// Builds what 6/7-Stegern's server loads piece by piece (features/spill/lib/server/stegern-skar.ts): the key shards in
// features/spill/lib/server/stegern-skar/ and the list of the bank's files in stegern-lastere.ts. Both are build output
// and not in git (.gitignore): `npm run build`, `npm run dev`, `npm run typecheck` and scripts/test.mjs run this first.
// Run it by hand after changing the answer lists (features/spill/data/stegern*, ekstra-svar.json, ordbank-boying.json,
// the country data), adding a day file, or changing the matching code while a dev server is running.
//
//   node scripts/stegern-bygg-indeks.mjs

import { build } from "esbuild"
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const mappe = await mkdtemp(path.join(tmpdir(), "stegern-indeks-"))
try {
  const fil = path.join(mappe, "indeks.mjs")
  await build({
    entryPoints: [path.join(rot, "features/spill/lib/server/stegern-skar-bygg.ts")],
    outfile: fil,
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "error",
  })
  const { lagSkar, lagLastere } = await import(pathToFileURL(fil).href)
  const server = path.join(rot, "features/spill/lib/server")
  const ut = path.join(server, "stegern-skar")
  await mkdir(ut, { recursive: true })
  for (const f of await readdir(ut)) await rm(path.join(ut, f))
  const skar = lagSkar()
  let storrelse = 0
  for (const [i, s] of skar.entries()) {
    const tekst = JSON.stringify(s) + "\n"
    storrelse += tekst.length
    await writeFile(path.join(ut, `${i}.json`), tekst)
  }
  await writeFile(path.join(server, "stegern-lastere.ts"), lagLastere(rot))
  console.log(`Skrev ${skar.length} skår (${Math.round(storrelse / 1024)} kB) og stegern-lastere.ts`)
} finally {
  await rm(mappe, { recursive: true, force: true })
}
