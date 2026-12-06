/** A ladder step, 1 (easiest) to 15 (hardest). */
export type Niva = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15

type Fire = readonly [string, string, string, string]

/**
 * One question in both languages. The right answer is always first in `a` (and in `en.a`, in the same order);
 * the server shuffles the order per day, so the page never learns which one is right.
 */
export type MSporsmal = {
  niva: Niva
  /** The question in Norwegian (bokmål). */
  s: string
  a: Fire
  en: { s: string; a: Fire }
}
