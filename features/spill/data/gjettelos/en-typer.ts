// English text for Gjetteløs questions. Each data file X.ts has an English twin en/X.ts (del-2/X.ts → en/del-2/X.ts,
// the duel bank's X.ts → gjettelos-duell/en/X.ts) exporting `en: GjEnBank`, keyed by the question's full id
// ("<kategori>:<slug>"). Numbers, sources and years stay in the Norwegian file; only the words are here.

export type GjEn = {
  /** The question in English. */
  tekst: string
  /** The unit in English: "meters", "people", "NOK" for kroner. "year" for year questions. */
  enhet: string
  /** The extra fact shown with the answer, when the Norwegian question has one. */
  info?: string
}

export type GjEnBank = Record<string, GjEn>
