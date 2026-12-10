import type { MerEllerMindreCategory, MerEllerMindreItem } from "../data/types"
import { artisterLyttere } from "../data/mer-eller-mindre/artister-lyttere"
import { artisterLytterNorden } from "../data/mer-eller-mindre/artister-lyttere-norden"
import { avstandOslo } from "../data/mer-eller-mindre/avstand-oslo"
import { dyrVekt } from "../data/mer-eller-mindre/dyr-vekt"
import { fakta } from "../data/mer-eller-mindre/fakta"
import { filmerImdb } from "../data/mer-eller-mindre/filmer-imdb"
import { hoyde } from "../data/mer-eller-mindre/hoyde"
import { hvaVeierMest } from "../data/mer-eller-mindre/hva-veier-mest"
import { hvaKomForst } from "../data/mer-eller-mindre/hva-kom-forst"
import { landAreal } from "../data/mer-eller-mindre/land-areal"
import { landBefolkning } from "../data/mer-eller-mindre/land-befolkning"
import { kuriositeter } from "../data/mer-eller-mindre/kuriositeter"
import { levealder } from "../data/mer-eller-mindre/levealder"
import { matKalorier } from "../data/mer-eller-mindre/mat-kalorier"
import { norskeKommuner } from "../data/mer-eller-mindre/norske-kommuner"
import { oppkjop } from "../data/mer-eller-mindre/oppkjop"
import { overgangssummer } from "../data/mer-eller-mindre/overgangssummer"
import { priserNorge } from "../data/mer-eller-mindre/priser-norge"
import { ran } from "../data/mer-eller-mindre/ran"
import { sangerStrommer } from "../data/mer-eller-mindre/sanger-strommer"
import { sangerStrommerNorden } from "../data/mer-eller-mindre/sanger-strommer-norden"
import { serierImdb } from "../data/mer-eller-mindre/serier-imdb"
import { toppfart } from "../data/mer-eller-mindre/toppfart"
import { dagNummer, iRotasjon, stokk } from "./dag"

// The day's rounds of Mer eller mindre without pictures or English text: all the API needs to judge an answer, so it
// does not load the 660 kB picture list. The page's version with pictures is built from these in ./mer-eller-mindre.ts.

const PLASSER: MerEllerMindreCategory[][] = [
  [hvaKomForst, priserNorge, toppfart, hvaVeierMest, matKalorier, kuriositeter],
  [overgangssummer, oppkjop, ran, fakta],
  [dyrVekt, hoyde, levealder],
  [landBefolkning, landAreal, norskeKommuner, avstandOslo],
  [filmerImdb, serierImdb, artisterLyttere, sangerStrommer, artisterLytterNorden, sangerStrommerNorden],
]

export const kategorier: MerEllerMindreCategory[] = PLASSER.flat()

export const KATEGORIER_PER_DAG = PLASSER.length
export const RUNDER_PER_KATEGORI = 5
/** Items reserved per category per day; extra room so every pair can meet the separation rule. */
const VINDU = 16

export type Runde<T extends MerEllerMindreItem = MerEllerMindreItem> = { a: T; b: T; /** 0 = a wins, 1 = b wins */ fasit: 0 | 1 }

function godtPar(k: MerEllerMindreCategory, a: MerEllerMindreItem, b: MerEllerMindreItem) {
  if (k.separation.kind === "difference") return Math.abs(a.value - b.value) >= k.separation.value
  const [lav, hoy] = a.value < b.value ? [a.value, b.value] : [b.value, a.value]
  return lav > 0 && hoy / lav >= k.separation.value
}

/** Greedy chain where every neighbour pair is far enough apart; tries each start until one is long enough. */
function byggKjede(k: MerEllerMindreCategory, kandidater: MerEllerMindreItem[]) {
  const lengde = RUNDER_PER_KATEGORI + 1
  let beste: MerEllerMindreItem[] = []
  for (let s = 0; s < kandidater.length && beste.length < lengde; s++) {
    const igjen = kandidater.filter((_, i) => i !== s)
    const kjede = [kandidater[s]]
    while (kjede.length < lengde) {
      const j = igjen.findIndex((x) => godtPar(k, kjede.at(-1)!, x))
      if (j < 0) break
      kjede.push(igjen.splice(j, 1)[0])
    }
    if (kjede.length > beste.length) beste = kjede
  }
  return beste
}

/**
 * Like More/less: six items in a chain, so the right card of one round is the left card of the next
 * (and its value is already known). Built from the category's rotation window for this day.
 */
function lagRunder(k: MerEllerMindreCategory, dag: number): Runde[] {
  const vindu = Array.from({ length: Math.min(VINDU, k.items.length) }, (_, i) => iRotasjon(k.items, dag * VINDU + i, k.id))
  // A window can straddle two shuffles; drop the rare repeat.
  const ledige = vindu.filter((x, i) => vindu.findIndex((y) => y.name === x.name) === i)
  let kjede = byggKjede(k, ledige)
  // Fallback for rare unlucky windows: the whole category in a date-seeded order.
  if (kjede.length <= RUNDER_PER_KATEGORI) kjede = byggKjede(k, stokk(k.items, `${k.id}:reserve:${dag}`))
  return kjede.slice(1).map((b, i) => {
    const a = kjede[i]
    const aVinner = k.winner === "higher" ? a.value > b.value : a.value < b.value
    return { a, b, fasit: aVinner ? 0 : 1 }
  })
}

// Each answer asks for the whole day (about 5 ms of work); a warm server keeps a few recent days instead.
const dagBuffer = new Map<string, readonly { kategori: MerEllerMindreCategory; runder: Runde[] }[]>()

/** The day's category in each slot with its rounds. Shared between calls: read it, never change it. */
export function dagensRunder(dato: string): readonly { kategori: MerEllerMindreCategory; runder: Runde[] }[] {
  const lagret = dagBuffer.get(dato)
  if (lagret) return lagret
  const dag = dagNummer(dato)
  const dagen = PLASSER.map((plass, i) => {
    const kategori = iRotasjon(plass, dag, `plass:${i}`)
    return { kategori, runder: lagRunder(kategori, dag) }
  })
  dagBuffer.set(dato, dagen)
  if (dagBuffer.size > 8) dagBuffer.delete(dagBuffer.keys().next().value!)
  return dagen
}
