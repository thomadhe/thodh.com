// Staying in a Realtime room when phones sleep, tabs go to the background and the network drops, and choosing a
// host who actually knows the game. Pure rules without React or the network, so they can be tested; the hook that
// uses them is components/duell/bruk-sanntidskanal.ts.
//
// Why the host used to vanish: a tab in the background stops sending heartbeats, so the server drops the socket and
// its presence. The room then had no host until someone left and came back, because (1) a duel room re-announced
// itself only when its connection state *changed*, and a rejoin left it at "klar"; (2) a poker host that came back
// after a reload had an empty table but was still oldest, so it became host again, and since only the host answered
// "sporr" nobody told it the real state: its broadcasts were older than everyone's, so the table froze.

import { iRekkefolge } from "./rom"

/** A new or returning host listens this long for the room's latest state before it moves the game on. */
export const ROLIG_MS = 1200

/** Hidden longer than this, the socket is assumed dead and the channel is built again when the tab comes back. */
export const GJENOPPBYGG_ETTER_SKJULT_MS = 8000

/** How often the watchdog checks the channel while the tab is visible. */
export const VAKT_INTERVALL_MS = 3000

/** Not connected for this long: show an error (while still trying in the background). */
export const FEIL_ETTER_MS = 25_000

export type Tilkobling = "kobler" | "klar" | "gjenoppretter" | "feil"

export type Vertkandidat = { id: string; inn: number; runde: number }

/**
 * The host: among those who know the newest round, whoever has been in the room longest. A player who comes back
 * with an older (or empty) game is not host until the room has told them where it is; then the oldest takes over
 * again. `kanVaere` narrows the candidates (in poker: seated players), unless that leaves nobody.
 */
export function velgVert<T extends Vertkandidat>(tilstede: T[], kanVaere?: (t: T) => boolean): T | null {
  const smalere = kanVaere ? tilstede.filter(kanVaere) : tilstede
  const liste = smalere.length > 0 ? smalere : tilstede
  if (liste.length === 0) return null
  const nyeste = Math.max(...liste.map((t) => t.runde))
  return iRekkefolge(liste.filter((t) => t.runde === nyeste))[0] ?? null
}

/**
 * Whether the host may drive the game now: it has been host, and connected, for at least `rolig` ms, so any newer
 * state the room had has reached it first.
 */
export function kanStyre(na: number, vertSiden: number | null, tilkobletSiden: number | null, rolig = ROLIG_MS) {
  if (vertSiden === null || tilkobletSiden === null) return false
  return na - Math.max(vertSiden, tilkobletSiden) >= rolig
}

/**
 * Wait before rebuilding a channel that will not join: 8 s, 16 s, then every 30 s. Longer than a normal join (and
 * Supabase retries a lost channel by itself in between), so a slow first join is never torn down half-way.
 */
export function ventetid(forsok: number) {
  return Math.min(30_000, 8000 * 2 ** Math.max(0, Math.min(forsok, 10)))
}

/** What to do when the tab is visible again after `skjultMs` in the background. */
export function vedSynlig(skjultMs: number): "bygg" | "frisk" {
  return skjultMs >= GJENOPPBYGG_ETTER_SKJULT_MS ? "bygg" : "frisk"
}

/** The watchdog: rebuild when the channel has not been joined for longer than the current back-off. */
export function vaktSjekk(na: number, abonnert: boolean, ikkeAbonnertSiden: number | null, forsok: number): "bygg" | "vent" {
  if (abonnert || ikkeAbonnertSiden === null) return "vent"
  return na - ikkeAbonnertSiden >= ventetid(forsok) ? "bygg" : "vent"
}

/** What the player sees: connecting the first time, connected, reconnecting, or an error after a long time. */
export function tilkoblingsVisning(na: number, abonnert: boolean, harVaertKlar: boolean, ikkeAbonnertSiden: number): Tilkobling {
  if (abonnert) return "klar"
  if (na - ikkeAbonnertSiden >= FEIL_ETTER_MS) return "feil"
  return harVaertKlar ? "gjenoppretter" : "kobler"
}

/** A short random delay before answering "where is the game?", so the whole room does not answer at once. */
export function svarForsinkelse(tilfeldig: () => number = Math.random) {
  return Math.floor(tilfeldig() * 300)
}
