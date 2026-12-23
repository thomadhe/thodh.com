// Builds what stegern-skar.ts loads (run by scripts/stegern-bygg-indeks.mjs; a test checks the files are up to date):
// the key shards from the whole bank, and stegern-lastere.ts, which tells the bank's files and how to load each one.

import { readFileSync } from "node:fs"
import path from "node:path"
import type { Sprak } from "@/lib/sprak"
import { stegernDagerFiler } from "../../data/stegern"
import ekstraSvarData from "../../data/stegern/ekstra-svar.json"
import ordbankBoyingData from "../../data/stegern/ordbank-boying.json"
import { stegernDuellFiler } from "../../data/stegern-duell"
import { beslektedeAlle, byggAliaser, byggBankOrd, byggKjente, byggVanligeNavneord, helBank, reserve, type EkstraSvar } from "./stegern-logikk"
import { ALENE, EKSTRA, F, pakkAliaser, pakkReserve, PROMPT, R, skarFor, type Post, type Skar, type SprakPost } from "./stegern-skar"

/** About 50 kB each: a request reads a handful. Twice as many cost more in the list of files than they save. */
export const ANTALL_SKAR = 2048

export function lagSkar(): Skar[] {
  const poster = new Map<string, Post>()
  const post = (k: string) => {
    let p = poster.get(k)
    if (!p) poster.set(k, (p = {}))
    return p
  }
  const sprakPost = (k: string, sprak: Sprak) => (post(k)[sprak] ??= { f: 0 }) as SprakPost
  // Related prompts are stored by text (see `latBank`), which the bank never repeats.
  const prompter = helBank.allePrompter!()
  if (new Set(prompter.map((s) => s.tekst)).size !== prompter.length) throw new Error("To spørsmål i banken har samme tekst")
  for (const sprak of ["no", "en"] as const) {
    const k = byggKjente(sprak)
    const kinds = [
      [k.ord, F.ord],
      [k.egen, F.egen],
      [k.vanlige, F.vanlige],
      [k.geo, F.geo],
      [byggVanligeNavneord(sprak), F.navneord],
    ] as const
    for (const [sett, bit] of kinds) for (const n of sett) sprakPost(n, sprak).f |= bit
    for (const [n, h] of k.hvor) sprakPost(n, sprak).h = h
    for (const [n, p] of pakkAliaser(byggAliaser(sprak))) {
      if (p === ALENE) sprakPost(n, sprak).f |= F.alene
      else sprakPost(n, sprak).a = p
    }
    // Only texts with æ, ø or å are asked about (see `erKjent`, `finnBoydKjent`).
    for (const n of k.raa) if (/[æøå]/.test(n)) post(n).r = (post(n).r ?? 0) | R[sprak].raa
    for (const n of k.raaEgen) if (/[æøå]/.test(n)) post(n).r = (post(n).r ?? 0) | R[sprak].raaEgen
    beslektedeAlle(sprak).forEach(({ beslektede, naere }, i) => {
      const p = post(PROMPT + prompter[i].tekst)
      ;(p.p ??= { no: [], en: [] })[sprak] = beslektede
      // Only Norwegian compounds ask for the close ones (`finnKjentSammensatt`).
      if (sprak === "no" && naere.length) p.n = naere
    })
  }
  // Most keys are the same in both languages.
  for (const p of poster.values()) if (p.no && JSON.stringify(p.no) === JSON.stringify(p.en)) p.en = 1
  for (const n of byggBankOrd()) post(n).b = 1
  const ordbank = ordbankBoyingData as Record<string, string | string[]>
  for (const [form, g] of Object.entries(ordbank)) {
    post(form).o = g
    for (const x of typeof g === "string" ? [g] : g) post(x).l = 1
  }
  for (const [tekst, x] of Object.entries(ekstraSvarData as Record<string, EkstraSvar>)) post(EKSTRA + tekst).x = x
  for (const [k, s] of reserve()) post(k).s = pakkReserve(s)
  const skar: Skar[] = Array.from({ length: ANTALL_SKAR }, () => ({}))
  for (const n of [...poster.keys()].sort()) skar[skarFor(n, ANTALL_SKAR)][n] = poster.get(n)!
  return skar
}

/** The day and duel files as their index.ts lists them: path and export name, in bank order. */
function filListe(rot: string, mappe: string, liste: string) {
  const kilde = readFileSync(path.join(rot, mappe, "index.ts"), "utf8")
  const fra = new Map([...kilde.matchAll(/import \{ (\w+) \} from "\.\/([^"]+)"/g)].map((m) => [m[1], m[2]]))
  const m = kilde.match(new RegExp(`export const ${liste}[^=]*= \\[([^\\]]*)\\]`))
  if (!m) throw new Error(`Fant ikke ${liste} i ${mappe}/index.ts`)
  return m[1].split(",").map((navn) => {
    const n = navn.trim()
    const fil = fra.get(n)
    if (!fil) throw new Error(`Fant ikke importen av ${n} i ${mappe}/index.ts`)
    return { navn: n, fil }
  })
}

/** The source of stegern-lastere.ts. `rot` is the repo. */
export function lagLastere(rot: string) {
  const dager = filListe(rot, "features/spill/data/stegern", "stegernDagerFiler")
  const enDager = filListe(rot, "features/spill/data/stegern/en", "enStegernDagerFiler")
  const duell = filListe(rot, "features/spill/data/stegern-duell", "stegernDuellFiler")
  const enDuell = filListe(rot, "features/spill/data/stegern-duell/en", "enStegernDuellFiler")
  if (dager.length !== stegernDagerFiler.length || enDager.length !== dager.length) throw new Error("Dagfilene stemmer ikke med index.ts")
  if (duell.length !== stegernDuellFiler.length || enDuell.length !== duell.length) throw new Error("Duellfilene stemmer ikke med index.ts")
  const linje = (n: number, no: string, en: string) => `  { n: ${n}, no: ${no}, en: ${en} },`
  const imp = (mappe: string, f: { navn: string; fil: string }) => `() => import("../../data/${mappe}/${f.fil}").then((m) => m.${f.navn})`
  return `// Generated by scripts/stegern-bygg-indeks.mjs (stegern-skar-bygg.ts). Do not edit.
import type { Kilde, Skar } from "./stegern-skar"

export const kilde: Kilde = {
  dagFiler: [
${dager.map((f, i) => linje(stegernDagerFiler[i].length, imp("stegern", f), imp("stegern/en", enDager[i]))).join("\n")}
  ],
  duellFiler: [
${duell.map((f, i) => linje(stegernDuellFiler[i].length, imp("stegern-duell", f), imp("stegern-duell/en", enDuell[i]))).join("\n")}
  ],
  antallSkar: ${ANTALL_SKAR},
  // A template, so the bundler makes each shard a chunk of its own and the type checker never reads them.
  skar: (i) => import(\`./stegern-skar/\${i}.json\`).then((m) => m.default as Skar),
  ordbankAvtrykk: "${helBank.ordbankAvtrykk()}",
  reserveAvtrykk: "${helBank.reserveAvtrykk()}",
}
`
}
