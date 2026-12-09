// Merges a daily game session from the signed client token and the player's `spill_okter` row.
// Kept free of "server-only" so unit tests can import it directly.
//
// The row is writable by its owner through PostgREST, so only its signed `data` (see `lesOktRad`) is trusted.
// Raising the plain counters only hurts the player, so those are still taken into account.
// A session counts on leaderboards only if it was played logged in from the first move: a token issued while
// logged out (or to another account) that already has progress, or a row with progress but no valid signature,
// disqualifies it for good (the flag is carried in every later signed state).

import { iDagOslo } from "../dag"
import type { ServerSpillId } from "../sosial"
import { lesOktRad, type OktPayload } from "./resultat-signatur"

/**
 * Whether a daily game was played on its own day (Oslo), so it may count on leaderboards. Days caught up later from
 * the calendar only go to history. A game started on its day still counts when it is finished after midnight.
 */
export function spiltPaaDagen(dato: string, startetMs: number | null | undefined, na = new Date()) {
  if (dato === iDagOslo(na)) return true
  return typeof startetMs === "number" && Number.isFinite(startetMs) && startetMs > 0 && iDagOslo(new Date(startetMs)) === dato
}

export type DbOktRad = {
  forsok: number
  hint_antall: number
  fasit_hentet: boolean
  data: unknown
}

export type FlettetOkt = {
  startetMs: number
  forsok: number
  hint: number
  fasitHentet: boolean
  data: Record<string, unknown>
  /** No longer eligible for leaderboards (begun logged out, or the stored state was not signed by the server). */
  diskvalifisert: boolean
  /** Highest write counter seen on the row; the next write must use a higher one. */
  n: number
}

const erObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)

function harFremdrift(o: { f: number; h: number; fh?: boolean; x?: Record<string, unknown> }) {
  return o.f > 0 || o.h > 0 || Boolean(o.fh) || Object.keys(o.x ?? {}).length > 0
}

function radHarFremdrift(rad: DbOktRad) {
  return rad.forsok > 0 || rad.hint_antall > 0 || rad.fasit_hentet || !erObj(rad.data) || Object.keys(rad.data).length > 0
}

function radTeller(data: unknown) {
  const n = erObj(data) ? data.n : undefined
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : 0
}

const tall = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0)

export function flettOkt(
  klient: OktPayload | null,
  rad: DbOktRad | null,
  userId: string | null,
  spillId: ServerSpillId,
  dato: string,
  na = Date.now(),
): FlettetOkt {
  const blob = rad && userId ? lesOktRad(rad.data, userId, spillId, dato) : null

  let diskvalifisert = Boolean(klient?.dq || blob?.dq)
  if (userId) {
    if (rad && !blob && radHarFremdrift(rad)) diskvalifisert = true
    if (klient && klient.u !== userId && harFremdrift(klient)) diskvalifisert = true
  }

  const tider = [blob?.st, klient?.st].filter((t): t is number => typeof t === "number" && Number.isFinite(t) && t > 0)
  const brukRad = Boolean(userId && rad)

  return {
    startetMs: tider.length ? Math.min(...tider) : na,
    forsok: Math.max(brukRad ? tall(rad!.forsok) : 0, blob?.f ?? 0, klient?.f ?? 0),
    hint: Math.max(brukRad ? tall(rad!.hint_antall) : 0, blob?.h ?? 0, klient?.h ?? 0),
    fasitHentet: Boolean((brukRad && rad!.fasit_hentet) || blob?.fh || klient?.fh),
    data: { ...(klient?.x ?? {}), ...(blob?.x ?? {}) },
    diskvalifisert,
    n: brukRad ? Math.max(radTeller(rad!.data), blob?.n ?? 0) : 0,
  }
}

/**
 * Whether a move may be built on the signed client token alone, without first reading the player's row.
 *
 * A token carries `n` only when the server stored the row with that same counter in the same write, and the database
 * refuses any later write that does not raise the counter (trigger `spill_okter_monoton`; rows cannot be deleted).
 * So a row whose counter still equals the token's holds exactly the token's state, and merging the two would give
 * the token back. The caller must make its write conditional on that counter (`data->>n` = `n`) and fall back to
 * reading the row when nothing was updated: an older token, another device or a hand-edited row never matches.
 */
export function kanFortsetteFraToken(klient: OktPayload | null, userId: string | null): klient is OktPayload & { u: string; n: number } {
  return Boolean(klient && userId && klient.u === userId && typeof klient.n === "number" && Number.isSafeInteger(klient.n) && klient.n >= 1)
}
