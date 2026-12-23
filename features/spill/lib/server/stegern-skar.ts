// 6/7-Stegern's bank in pieces, loaded only when a request needs them, so a cold server reads a few kilobytes instead
// of the whole bank (the day lists, their English twins, the open-data extras, Ordbøkene's word forms and the
// bank-wide word lists). The days come from their own files; everything else is looked up by key in shards built
// ahead of time by scripts/stegern-bygg-indeks.mjs (stegern-skar-bygg.ts). Any read of a part not loaded yet throws
// `Mangler`; `kjor` (stegern-motor.ts) loads it and runs the call again.

import type { Sprak } from "@/lib/sprak"
import type { EnDag, EnSp } from "../../data/stegern/en-typer"
import type { StegernDag, StegernSporsmal } from "../../data/stegern/typer"
import { Mangler, type AliasNavn, type Bank, type EkstraSvar, type Har, type Kjente, type Oppgave, type ReservePost } from "./stegern-motor"

/**
 * One language's facts about a key: `f` its kinds (see `F`), `h` the bank prompts that have it, `a` its names elsewhere
 * (`AliasNavn`, see `pakkAliaser`).
 */
export type SprakPost = { f: number; h?: number[]; a?: string }
/**
 * Everything the bank knows about one key: per language (`no`, `en`; `en` is 1 when it is the same as `no`), the raa flags (`r`, see `R`) for a key with æ, ø
 * or å, whether it is a bank word (`b`), its Ordbøkene headwords (`o`) and whether it is one (`l`). The bank prompts
 * related to a bank prompt (`beslektede`) sit under `PROMPT + its text` (`p`), the close ones among them (`naere`,
 * Norwegian only) beside them (`n`), its open-data extras under `EKSTRA + its text` (`x`). `s` is what the reserve has under it (stegern-reserve-bygg.ts).
 */
export type Post = { no?: SprakPost; en?: SprakPost | 1; r?: number; b?: 1; o?: string | string[]; l?: 1; p?: Record<Sprak, number[]>; n?: number[]; x?: EkstraSvar; s?: string }
export type Skar = Record<string, Post>

/** `alene`: answers show the key as their own name and have no other names, and it is no other answer's name. */
export const F = { ord: 1, egen: 2, vanlige: 4, geo: 8, navneord: 16, alene: 32 }
export const R = { no: { raa: 1, raaEgen: 2 }, en: { raa: 4, raaEgen: 8 } }
// Normalised keys are letters and digits only, so these never clash with them.
export const PROMPT = "\u0001"
export const EKSTRA = "\u0002"

// Keys are letters and digits, so a list of them fits in one string, split by spaces: far smaller than JSON arrays.
const liste = (s: string) => (s ? s.split(" ") : [])

/** An answer whose names take more room than this is not repeated under each of them (see `pakkAlias`). */
const LANG_GRUPPE = 160
/** Each different answer that shows `k` as its own name, by its other keys. */
const egneGrupper = (a: AliasNavn) => [...new Set(a.egen.map((n) => "=" + n.slice(1).join(" ")))]

/**
 * Every key's `AliasNavn` packed in one text split by "|": "=" and the other keys of each answer showing `k` as its own
 * name, then each answer `k` is another name of by all its keys, "+" for a common noun and "-" for the rest, with "."
 * for `k`. The same answer on many prompts is there once: the matching only asks whether any or all of them fit.
 * An answer with many names (300 kinds of "lue") is only written out under the first; the others say where: "-@lue 2"
 * is the third text of "lue". That shard is loaded if the matching asks.
 */
export function pakkAliaser(kart: ReadonlyMap<string, AliasNavn>): Map<string, string> {
  const egne = new Map([...kart].map(([k, a]) => [k, egneGrupper(a)]))
  const ut = new Map<string, string>()
  for (const [k, a] of kart) {
    const alias = a.alias.map(({ nokler, vanlig }) => {
      const tekst = nokler.map((n) => (n === k ? "." : n)).join(" ")
      return (vanlig ? "+" : "-") + (tekst.length <= LANG_GRUPPE ? tekst : `@${nokler[0]} ${egne.get(nokler[0])!.indexOf("=" + nokler.slice(1).join(" "))}`)
    })
    ut.set(k, [...egne.get(k)!, ...new Set(alias)].join("|"))
  }
  return ut
}

/** The packed names of a key with only itself, stored as `F.alene`. */
export const ALENE = "="

/** `pakket` is what `k` has; `hent` gives another key's. */
function pakkUtAlias(k: string, pakket: string, hent: (k: string) => string): AliasNavn {
  const ut: AliasNavn = { egen: [], alias: [] }
  for (const x of pakket.split("|")) {
    const navn = x.slice(1)
    if (x[0] === "=") ut.egen.push([k, ...liste(navn)])
    else if (navn[0] === "@") {
      const [forste, nr] = navn.slice(1).split(" ")
      ut.alias.push({ nokler: [forste, ...liste(hent(forste).split("|")[Number(nr)].slice(1))], vanlig: x[0] === "+" })
    } else ut.alias.push({ nokler: liste(navn).map((n) => (n === "." ? k : n)), vanlig: x[0] === "+" })
  }
  return ut
}

/**
 * A key's reserve posts in one text, "|" between the parts of a post (without the empty ones it ends with) and "¤"
 * between posts. A shard has hundreds and a request looks at a few, and JSON reads one text much faster than nested lists.
 */
export function pakkReserve(poster: readonly ReservePost[]): string {
  if (poster.some((p) => /[|¤]/.test(p[1] + p[3] + p[4]))) throw new Error(`Skilletegn i navnet: ${poster.map((p) => p[1]).join(", ")}`)
  return poster.map((p) => p.join("|").replace(/\|+$/, "")).join("¤")
}
const pakkUtReserve = (tekst: string): ReservePost[] =>
  tekst.split("¤").map((p) => {
    const [slag, vis, nivaa, lista = "", en = ""] = p.split("|")
    return [Number(slag), vis, Number(nivaa) as ReservePost[2], lista, en]
  })

/** Which of `antall` shards a key is in (FNV-1a). */
export function skarFor(nokkel: string, antall: number) {
  let h = 0x811c9dc5
  for (let i = 0; i < nokkel.length; i++) h = Math.imul(h ^ nokkel.charCodeAt(i), 0x01000193)
  return (h >>> 0) % antall
}

export type Kilde = {
  /** The day files in bank order: their number of days, and the files with the days and with their English twins. */
  dagFiler: { n: number; no: () => Promise<StegernDag[]>; en: () => Promise<EnDag[]> }[]
  duellFiler: { n: number; no: () => Promise<StegernSporsmal[]>; en: () => Promise<EnSp[]> }[]
  antallSkar: number
  skar: (i: number) => Promise<Skar>
  ordbankAvtrykk: string
  reserveAvtrykk: string
}

/** Loads each thing once, also when two requests ask at the same time. */
function laster<T>(hent: (i: number) => Promise<T>) {
  const ferdig = new Map<number, T>()
  const underveis = new Map<number, Promise<unknown>>()
  const last = (i: number) => {
    let p = underveis.get(i)
    if (!p) {
      p = hent(i).then(
        (x) => void ferdig.set(i, x),
        (e) => {
          underveis.delete(i)
          throw e
        },
      )
      underveis.set(i, p)
    }
    return p
  }
  return {
    last,
    hent(i: number): T {
      const x = ferdig.get(i)
      if (x === undefined) throw new Mangler(() => last(i))
      return x
    },
  }
}

/** Index of the file holding item `i`, from the files' sizes. */
function filFinner(storrelser: number[]) {
  const start: number[] = []
  let sum = 0
  for (const n of storrelser) {
    start.push(sum)
    sum += n
  }
  return {
    antall: sum,
    finn(i: number): [number, number] {
      let lo = 0
      let hi = start.length - 1
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if (start[mid] <= i) lo = mid
        else hi = mid - 1
      }
      return [lo, i - start[lo]]
    },
  }
}

export type LatBank = Bank & {
  /** Loads the shards of these keys and these bank days at once, so `kjor` rarely has to run a call again. */
  forbered(nokler: Iterable<string>, dager?: Iterable<number>): Promise<unknown>
}

export function latBank(k: Kilde): LatBank {
  const engelskKart = new WeakMap<StegernSporsmal, EnSp>()
  const dagFiler = laster(async (f) => {
    const [no, en] = await Promise.all([k.dagFiler[f].no(), k.dagFiler[f].en()])
    no.forEach((d, i) => {
      const e = en[i]
      if (!e) return
      d.sporsmal.forEach((q, j) => e.sporsmal?.[j] && engelskKart.set(q, e.sporsmal[j]))
      if (e.finale) engelskKart.set(d.finale, e.finale)
    })
    return no
  })
  const duellFiler = laster(async (f) => {
    const [no, en] = await Promise.all([k.duellFiler[f].no(), k.duellFiler[f].en()])
    no.forEach((q, i) => en[i] && engelskKart.set(q, en[i]))
    return no
  })
  const dager = filFinner(k.dagFiler.map((f) => f.n))
  const dueller = filFinner(k.duellFiler.map((f) => f.n))
  const skar = laster(k.skar)
  const post = (nokkel: string): Post | undefined => {
    const s = skar.hent(skarFor(nokkel, k.antallSkar))
    return Object.hasOwn(s, nokkel) ? s[nokkel] : undefined
  }
  const sprakPost = (nokkel: string, sprak: Sprak): SprakPost | undefined => {
    const p = post(nokkel)
    return sprak === "en" && p?.en !== 1 ? p?.en : p?.no
  }
  const flagg = (sprak: Sprak, bit: number): Har => ({ has: (n) => ((sprakPost(n, sprak)?.f ?? 0) & bit) !== 0 })
  const raa = (bit: number): Har => ({ has: (n) => ((post(n)?.r ?? 0) & bit) !== 0 })
  const kjente = (sprak: Sprak): Kjente => {
    const beslektede = new WeakMap<Oppgave, ReadonlySet<number>>()
    const naere = new WeakMap<Oppgave, ReadonlySet<number>>()
    return {
      ord: flagg(sprak, F.ord),
      egen: flagg(sprak, F.egen),
      vanlige: flagg(sprak, F.vanlige),
      geo: flagg(sprak, F.geo),
      raa: raa(R[sprak].raa),
      raaEgen: raa(R[sprak].raaEgen),
      hvor: { get: (n) => sprakPost(n, sprak)?.h },
      prompt() {
        throw new Error("6/7-Stegern: spørsmålenes lister er ikke lastet; bruk beslektede")
      },
      beslektede(o) {
        let b = beslektede.get(o)
        if (!b) beslektede.set(o, (b = new Set(post(PROMPT + o.tekst)?.p?.[sprak] ?? [])))
        return b
      },
      naere(o) {
        let n = naere.get(o)
        if (!n) naere.set(o, (n = new Set(post(PROMPT + o.tekst)?.n ?? [])))
        return n
      },
    }
  }
  return {
    antallDager: dager.antall,
    dag(i) {
      const [f, j] = dager.finn(i)
      return dagFiler.hent(f)[j]
    },
    antallDuell: dueller.antall,
    duell(i) {
      const [f, j] = dueller.finn(i)
      return duellFiler.hent(f)[j]
    },
    engelsk: (s) => engelskKart.get(s),
    ekstra: (tekst) => post(EKSTRA + tekst)?.x,
    boying: (t) => post(t)?.o,
    erLemma: (t) => post(t)?.l === 1,
    ordbankAvtrykk: () => k.ordbankAvtrykk,
    reserve: (t) => {
      const s = post(t)?.s
      return s === undefined ? undefined : pakkUtReserve(s)
    },
    reserveAvtrykk: () => k.reserveAvtrykk,
    ferdige: {
      kjente,
      aliaser: (sprak) => {
        const kart = new Map<string, AliasNavn | undefined>()
        const pakket = (n: string) => {
          const p = sprakPost(n, sprak)
          return p && p.f & F.alene ? ALENE : p?.a
        }
        return {
          get(n) {
            if (!kart.has(n)) {
              const a = pakket(n)
              kart.set(n, a === undefined ? undefined : pakkUtAlias(n, a, (x) => pakket(x)!))
            }
            return kart.get(n)
          },
        }
      },
      navneord: (sprak) => flagg(sprak, F.navneord),
      bankOrd: { has: (n) => post(n)?.b === 1 },
    },
    forbered(nokler, dagListe = []) {
      const ventes: Promise<unknown>[] = []
      for (const n of nokler) if (n) ventes.push(skar.last(skarFor(n, k.antallSkar)))
      for (const i of dagListe) ventes.push(dagFiler.last(dager.finn(i)[0]))
      return Promise.all(ventes)
    },
  }
}
