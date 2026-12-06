import type { MSporsmal, Niva } from "./typer"
import { sporsmal as lett } from "./niva-01-05"
import { sporsmal as middels } from "./niva-06-10"
import { sporsmal as vanskelig } from "./niva-11-15"

export const millionaernBank: MSporsmal[] = [...lett, ...middels, ...vanskelig]

/** The bank per ladder step, in the order the days use them. */
export const perNiva: Record<Niva, MSporsmal[]> = Object.fromEntries(
  Array.from({ length: 15 }, (_, i) => [i + 1, millionaernBank.filter((q) => q.niva === i + 1)]),
) as Record<Niva, MSporsmal[]>
