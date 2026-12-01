// Shared data shapes for the daily games. Data files only import types from here.

export type MerEllerMindreItem = {
  /** Display name, e.g. "Taylor Swift" or "Japan". */
  name: string
  /** The compared value in `MerEllerMindreCategory.unit`. */
  value: number
  /** Optional short context shown under the name, e.g. "Film · 1994". Max ~30 chars. */
  detail?: string
  /** One emoji used as the card illustration. */
  emoji: string
}

export type MerEllerMindreCategory = {
  id: string
  /** Short Norwegian title, e.g. "Spotify-lyttere". */
  title: string
  /** Question shown above the two cards, e.g. "Hvem har flest månedlige lyttere?" */
  question: string
  /** "higher" = the larger value wins; "lower" = the smaller value wins (e.g. "Hva kom først?"). */
  winner: "higher" | "lower"
  /** How values are formatted. */
  format: "integer" | "decimal" | "year" | "compact"
  /** Unit label appended after the value, e.g. "lyttere", "moh.", "kcal". Empty string for none. */
  unit: string
  /**
   * Minimum separation for a pair to be used, so that approximate data never decides a round.
   * For ratio: larger / smaller must be >= value. For difference: |a - b| must be >= value.
   */
  separation: { kind: "ratio" | "difference"; value: number }
  /** Short source and freshness note shown in the UI. */
  source: string
  items: MerEllerMindreItem[]
}

/** English text for a category, sent next to the Norwegian so the client can pick a language. */
export type MerEllerMindreCategoryEn = Pick<MerEllerMindreCategory, "title" | "question" | "unit" | "source">

/** English text for one item. Never contains the value. */
export type MerEllerMindreItemEn = { name: string; detail?: string }

/**
 * English twin of a category file (data/mer-eller-mindre/en/<file>.ts). Items are keyed by the Norwegian
 * name so the big Norwegian files stay untouched: [English name, English detail (only when the item has one)].
 */
export type MerEllerMindreEnglish = MerEllerMindreCategoryEn & {
  items: Record<string, readonly [name: string, detail?: string]>
}

export type StavebienWord = {
  /** Correct American English spelling, lowercase. */
  word: string
  /** 1 (easy) to 5 (very hard). */
  level: 1 | 2 | 3 | 4 | 5
  /** Short original English definition that does not contain the word itself. */
  definition: string
  /** Original English example sentence. Use "___" where the word appears. */
  sentence: string
  /** Short origin note, e.g. "From French". */
  origin: string
  /** Accepted alternative spellings, mainly British ("colour" for "color"), if any. */
  alternatives?: string[]
}

export type SanglosSong = {
  /** Stable id, kebab-case: "a-ha-take-on-me". */
  id: string
  title: string
  artist: string
  year: number
  /** Apple iTunes trackId with a working preview (verified with the lookup API, country=no). */
  trackId: number
  /** "rock" and "hiphop" also have their own daily song; every song is in the "Alle" pool. */
  genre: "rock" | "hiphop" | "annet"
}
