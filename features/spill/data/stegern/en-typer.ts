// English for 6/7-Stegern. Each dager-N.ts has an English twin en/dager-N.ts exporting `enDagerN: EnDag[]` in the same
// order as `dagerN`; the duel bank's X.ts has stegern-duell/en/X.ts exporting `en<X>: EnSp[]` in the same order as
// its list. A game accepts both languages but shows its own: an English name typed in a Norwegian game counts as the
// Norwegian answer it belongs to (stegern-logikk.ts `finnSvar`). Norwegian matching by itself never reads these files.
// Tiers (how rare an answer is) come from the Norwegian list, except in a twin's own `svar` list.

export type EnSp = {
  /** The prompt in English ("Name a fruit"). */
  tekst: string
  /**
   * English names for answers whose English differs from every Norwegian alias. Key: the answer's FIRST alias exactly
   * as written in the Norwegian `svar` (the shown one); value: English aliases separated by "/", the first being the
   * name shown to English players ("eple" → "apple/apples"). The answer keeps its tier. Leave out answers that are
   * already English or international (mango, kiwi, Rio de Janeiro) and country tokens (#DE, $DE, @naboer:...).
   */
  alias?: Record<string, string>
  /**
   * Only for word play that does not survive translation (rhymes, first letters, letter counts, Norwegian words):
   * a full English answer list in the same format as `svar` (five tiers split by "|", answers by ",", aliases by "/").
   * English games use it in place of the Norwegian list; Norwegian games never see it.
   */
  svar?: string
  /** English look-alikes that are wrong, rejected like `nei`. */
  nei?: string
}

export type EnDag = { sporsmal: [EnSp, EnSp, EnSp, EnSp, EnSp]; finale: EnSp }
