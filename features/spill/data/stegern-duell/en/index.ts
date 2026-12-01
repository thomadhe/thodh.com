import type { EnSp } from "../../stegern/en-typer"
import { enFilmTvOgMusikk } from "./film-tv-og-musikk"
import { enGeografi } from "./geografi"
import { enHistorieOgNorge } from "./historie-og-norge"
import { enHverdagOgSprak } from "./hverdag-og-sprak"
import { enMatOgDrikke } from "./mat-og-drikke"
import { enNaturOgVitenskap } from "./natur-og-vitenskap"
import { enSportOgFritid } from "./sport-og-fritid"

// English twins of the duel bank (../../stegern/en-typer.ts), lined up with `stegernDuellFiler` in ../index.ts.
export const enStegernDuellFiler: EnSp[][] = [enGeografi, enMatOgDrikke, enFilmTvOgMusikk, enSportOgFritid, enNaturOgVitenskap, enHverdagOgSprak, enHistorieOgNorge]
