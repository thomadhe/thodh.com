import "server-only"

import type { PostgrestError } from "@supabase/postgrest-js"
import { hentInnlogget } from "@/lib/supabase/innlogget"

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" }

export function jsonPrivat(data: unknown, status = 200) {
  return Response.json(data, { status, headers: PRIVATE_HEADERS })
}

/** The signed-in player for the social routes and pages, or null. */
export const hentBruker = hentInnlogget

/** Detects when the social SQL migration has not yet been applied to the Supabase database. */
export function erDatabaseMangel(err: PostgrestError | null | undefined): boolean {
  if (!err) return false
  return err.code === "42P01" || err.code === "42883" || err.code === "PGRST202" || err.code === "PGRST205"
}

export const DB_IKKE_KLAR_MELDING =
  "Databasetabellene for historikk, ledertavle og venner er ikke aktivert ennå. Be eieren kjøre migrasjonen i Supabase."

export const DB_IKKE_KLAR_MELDING_EN =
  "The database tables for history, leaderboards and friends aren't set up yet. Ask the owner to run the Supabase migration."

/**
 * A user-facing message in both languages. Pages are static, so the server can't know which language the reader
 * sees; the client picks `meldingEn` in English mode (see `apiMelding` in lib/sosial.ts).
 */
export function melding(no: string, en: string) {
  return { melding: no, meldingEn: en }
}

/** The "database not ready" message in both languages. */
export const DB_IKKE_KLAR = melding(DB_IKKE_KLAR_MELDING, DB_IKKE_KLAR_MELDING_EN)

/** The common request errors every social route shares. */
export const FEIL = {
  opprinnelse: melding("Ugyldig opprinnelse.", "Invalid origin."),
  innlogget: melding("Du må være innlogget.", "You need to be signed in."),
  foresporsel: melding("Ugyldig forespørsel.", "Invalid request."),
} as const
