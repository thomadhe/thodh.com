import type { MerEllerMindreCategory, MerEllerMindreCategoryEn, MerEllerMindreItem, MerEllerMindreItemEn } from "../data/types"
import bilder from "../data/mer-eller-mindre/bilder.json"
import { engelskeKategorier } from "../data/mer-eller-mindre/en"
import { filmerImdb } from "../data/mer-eller-mindre/filmer-imdb"
import { serierImdb } from "../data/mer-eller-mindre/serier-imdb"
import { dagensRunder, type Runde } from "./mer-eller-mindre-runder"

export { kategorier, KATEGORIER_PER_DAG, RUNDER_PER_KATEGORI } from "./mer-eller-mindre-runder"

/** An item with its picture, when one was found (scripts/spill/hent-bilder.mjs), and its English text. */
export type MelItem = MerEllerMindreItem & { bilde?: string; kilde?: string; en?: MerEllerMindreItemEn }

export type MelRunde = Runde<MelItem>

export type MelKategori = Omit<MerEllerMindreCategory, "items" | "separation"> & {
  runder: MelRunde[]
  /** English title/question/unit/source; the client picks the language. */
  en?: MerEllerMindreCategoryEn
  /** Posters are portrait; everything else is shown square. */
  bildeformat: "portrett" | "kvadrat"
}

const bildeKart = bilder as Record<string, { src: string; kilde?: string } | undefined>

function medBilde(k: MerEllerMindreCategory, item: MerEllerMindreItem): MelItem {
  // Pictures and English text are both keyed by the Norwegian name.
  const b = bildeKart[`${k.id}::${item.name}`]
  const t = engelskeKategorier[k.id]?.items[item.name]
  const en: MerEllerMindreItemEn | undefined = t ? (t[1] === undefined ? { name: t[0] } : { name: t[0], detail: t[1] }) : undefined
  return { ...item, ...(b ? { bilde: b.src, kilde: b.kilde } : {}), ...(en ? { en } : {}) }
}

const dagBuffer = new Map<string, readonly MelKategori[]>()

/** The day's categories and rounds with pictures and English text. Shared between calls: read it, never change it. */
export function dagensMerEllerMindre(dato: string): MelKategori[] {
  const lagret = dagBuffer.get(dato)
  if (lagret) return lagret as MelKategori[]
  const dagen = dagensRunder(dato).map(({ kategori: k, runder }) => {
    const { items: _items, separation: _sep, ...meta } = k
    void _items
    void _sep
    const bildeformat: MelKategori["bildeformat"] = k === filmerImdb || k === serierImdb ? "portrett" : "kvadrat"
    const e = engelskeKategorier[k.id]
    const en = e ? { title: e.title, question: e.question, unit: e.unit, source: e.source } : undefined
    return { ...meta, runder: runder.map((r) => ({ ...r, a: medBilde(k, r.a), b: medBilde(k, r.b) })), bildeformat, ...(en ? { en } : {}) }
  })
  dagBuffer.set(dato, dagen)
  if (dagBuffer.size > 8) dagBuffer.delete(dagBuffer.keys().next().value!)
  return dagen
}

export type MelItemVisning = Omit<MelItem, "value">

export type MelKategoriVisning = Omit<MelKategori, "runder"> & {
  /** Known value of the first (left) card in round 1; all subsequent values come from the server after each answer. */
  startVerdi: number
  /** All six cards in chain order, without their numeric values. */
  kjede: MelItemVisning[]
  /** Number of rounds in this category (5). */
  antall: number
}

function skjulVerdi(item: MelItem): MelItemVisning {
  const { value: _v, ...rest } = item
  void _v
  return rest
}

/** Public page payload for Mer eller mindre: hides all answer values (except each category's initial left card) and fasit. */
export function dagensMerEllerMindreVisning(dato: string): MelKategoriVisning[] {
  return dagensMerEllerMindre(dato).map(({ runder, ...meta }) => ({
    ...meta,
    startVerdi: runder[0].a.value,
    kjede: [skjulVerdi(runder[0].a), ...runder.map((r) => skjulVerdi(r.b))],
    antall: runder.length,
  }))
}
