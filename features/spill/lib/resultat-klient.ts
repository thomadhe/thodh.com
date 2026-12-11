"use client"

import { kanVaereInnlogget } from "@/lib/innlogget-hint"
import { lesSprak } from "@/lib/sprak"
import { apiMelding, erServerSpill, type ServerSpillId } from "./sosial"
import type { SpillId } from "./spill"

// Client-side helpers for signed session tokens (`okt`), offline result receipts (`bevis`),
// auto-saving client-checked games when logged in, and syncing localStorage results after login.

type KlientSignertPakke = { j: string; s: string }

const OKT_PREFIX = "spill-okt"
const BEVIS_PREFIX = "spill-bevis"
// v2 (8.12.2026): before Stigen's migration ran, its uploads were refused yet marked as synced for the session.
// A new key makes every browser try its local results once more.
// v3 (10.12.2026): kept in localStorage instead of sessionStorage. Per session meant every new tab sent every
// finished game again (each checked on the server, then dropped as a duplicate). A sign-in or sign-out clears it
// (lib/auth/client.ts), so a new account still gets this browser's results.
const SYNK_CACHE = "spill-synket-v3"
// Which account each finished game (`spillId:dato`) was saved to, as the server named it (`konto`). Kept across
// sign-ins: on a shared browser the next account must not get the previous one's results (the server skips an
// entry whose `eier` is another account).
const EIER = "spill-eier-v1"

function lesJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function skrivJson(key: string, val: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(val))
  } catch {
    // Storage unavailable or full: gameplay still works.
  }
}

function lesKlientOkt(spillId: ServerSpillId, dato: string): KlientSignertPakke | null {
  const p = lesJson<{ j?: unknown; s?: unknown }>(`${OKT_PREFIX}:${spillId}:${dato}`)
  return p && typeof p.j === "string" && typeof p.s === "string" ? { j: p.j, s: p.s } : null
}

function lagreKlientOkt(spillId: ServerSpillId, dato: string, okt: unknown) {
  if (okt && typeof okt === "object" && typeof (okt as { j?: unknown }).j === "string" && typeof (okt as { s?: unknown }).s === "string") {
    skrivJson(`${OKT_PREFIX}:${spillId}:${dato}`, okt)
  }
}

function lesKlientBevis(spillId: string, dato: string): KlientSignertPakke | null {
  const p = lesJson<{ j?: unknown; s?: unknown }>(`${BEVIS_PREFIX}:${spillId}:${dato}`)
  return p && typeof p.j === "string" && typeof p.s === "string" ? { j: p.j, s: p.s } : null
}

function lagreKlientBevis(spillId: ServerSpillId, dato: string, bevis: unknown) {
  if (bevis && typeof bevis === "object" && typeof (bevis as { j?: unknown }).j === "string" && typeof (bevis as { s?: unknown }).s === "string") {
    skrivJson(`${BEVIS_PREFIX}:${spillId}:${dato}`, bevis)
  }
}

/** How long a move may wait for the server before the player is told to try again. */
const TIDSGRENSE_MS = 10_000

async function postJson(url: string, payload: unknown): Promise<Response> {
  const avbryt = new AbortController()
  const tid = setTimeout(() => avbryt.abort(), TIDSGRENSE_MS)
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: avbryt.signal,
    })
  } finally {
    clearTimeout(tid)
  }
}

const nettFeil = () =>
  new Error(lesSprak() === "en" ? "Slow or unstable connection. Try again." : "Tregt eller ustabilt nett. Prøv igjen.")

/** How many times a move the server turned away as a conflict (`konflikt`) is sent again. */
const KONFLIKT_FORSOK = 2

/**
 * Shared fetch wrapper for the 8 server-judged daily games.
 * Transparently attaches the stored signed `okt` token (if present) and persists
 * any returned `okt` / `bevis` tokens without altering the game's own payload shape.
 * A move the server could not store because the session changed at the same time (another move or device) comes
 * back unjudged with `konflikt`; it is sent again with the newest token, and the server judges it on the stored state.
 */
export async function spillSpor<T>(spillId: ServerSpillId, url: string, body: Record<string, unknown>, konflikter = 0): Promise<T> {
  const dato = typeof body.dato === "string" ? body.dato : null
  const okt = dato ? lesKlientOkt(spillId, dato) : null
  const payload = okt ? { ...body, okt } : body
  let svar: Response
  try {
    svar = await postJson(url, payload)
  } catch (err) {
    // A connection that failed outright (not one that timed out) usually never reached the server, so one more try
    // is safe; a timeout may have been judged already and goes back to the player instead.
    if ((err as Error)?.name === "AbortError") throw nettFeil()
    try {
      svar = await postJson(url, payload)
    } catch {
      throw nettFeil()
    }
  }
  const data = (await svar.json().catch(() => ({}))) as Record<string, unknown>
  if (svar.status === 409 && data.konflikt === true && konflikter < KONFLIKT_FORSOK) {
    await new Promise((r) => setTimeout(r, 100 + Math.random() * 200 * (konflikter + 1)))
    return spillSpor<T>(spillId, url, body, konflikter + 1)
  }
  if (!svar.ok) {
    // Routes may send `meldingEn` next to `melding`; the thrown message follows the reader's language.
    const sprak = lesSprak()
    throw new Error(apiMelding(data, sprak) ?? (sprak === "en" ? "Something went wrong." : "Noe gikk galt."))
  }
  if (dato) {
    if ("okt" in data) lagreKlientOkt(spillId, dato, data.okt)
    if ("bevis" in data) lagreKlientBevis(spillId, dato, data.bevis)
  }
  return data as T
}

function lesSynkSett(): Set<string> {
  try {
    const raw = localStorage.getItem(SYNK_CACHE)
    if (!raw) return new Set()
    const arr = JSON.parse(raw) as unknown
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === "string")) : new Set()
  } catch {
    return new Set()
  }
}

function markerSynket(nokler: string[]) {
  try {
    const sett = lesSynkSett()
    for (const k of nokler) sett.add(k)
    localStorage.setItem(SYNK_CACHE, JSON.stringify([...sett].slice(-1000)))
  } catch {
    // Ignore storage errors.
  }
}

/** Silently persists a completed client-checked daily game if the user is logged in. */
export function lagreKlientSpillResultat(spillId: SpillId, dato: string, tilstand: unknown) {
  if (typeof window === "undefined" || erServerSpill(spillId) || !kanVaereInnlogget()) return
  const nokkel = `${spillId}:${dato}`
  void fetch("/spill/api/resultater", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ oppforinger: [{ spillId, dato, tilstand }] }),
  })
    .then(async (r) => {
      if (!r.ok) return
      markerSynket([nokkel])
      const data = (await r.json().catch(() => null)) as { konto?: unknown } | null
      merkEier([{ spillId, dato }], data?.konto)
    })
    .catch(() => undefined)
}

type LokalOppforing = {
  spillId: string
  dato: string
  tilstand?: unknown
  bevis?: KlientSignertPakke
  eier?: string
}

function lesEiere(): Record<string, string> {
  const v = lesJson<Record<string, unknown>>(EIER)
  const ut: Record<string, string> = {}
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, id] of Object.entries(v)) if (typeof id === "string") ut[k] = id
  return ut
}

/** The account a server game's receipt names (it was played signed in), if any. */
function bevisKonto(bevis: KlientSignertPakke | undefined) {
  try {
    const u = bevis ? (JSON.parse(bevis.j) as { u?: unknown }).u : undefined
    return typeof u === "string" ? u : undefined
  } catch {
    return undefined
  }
}

/** Records that these games were saved to account `konto`, unless they already belong to one (or another's receipt). */
function merkEier(oppforinger: { spillId: string; dato: string; bevis?: KlientSignertPakke }[], konto: unknown) {
  if (typeof konto !== "string" || !konto) return
  const eiere = lesEiere()
  for (const o of oppforinger) {
    const u = bevisKonto(o.bevis)
    if (u === undefined || u === konto) eiere[`${o.spillId}:${o.dato}`] ??= konto
  }
  skrivJson(EIER, Object.fromEntries(Object.entries(eiere).slice(-2000)))
}

/** Scans localStorage for all finished daily games (plus any signed `bevis` receipts). */
export function finnLokaleFerdigeResultater(): LokalOppforing[] {
  if (typeof window === "undefined") return []
  const kart = new Map<string, LokalOppforing>()
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k) continue
      const deler = k.split(":")
      if (deler.length !== 3) continue
      const [prefix, spillId, dato] = deler
      if (!spillId || !/^\d{4}-\d{2}-\d{2}$/.test(dato)) continue
      const id = `${spillId}:${dato}`
      if (prefix === "spill") {
        const val = lesJson<{ resultat?: { status?: string } }>(k)
        if (!val?.resultat?.status || val.resultat.status === "pagar") continue
        const eks = kart.get(id) ?? { spillId, dato }
        eks.tilstand = val
        kart.set(id, eks)
      } else if (prefix === BEVIS_PREFIX) {
        const bevis = lesKlientBevis(spillId, dato)
        if (!bevis) continue
        const eks = kart.get(id) ?? { spillId, dato }
        eks.bevis = bevis
        kart.set(id, eks)
      }
    }
  } catch {
    return []
  }
  return [...kart.values()]
}

/**
 * Uploads finished local results (and signed offline `bevis` receipts) to the logged-in account.
 * Skips items this browser already synced (since the last sign-in) unless `tving` is true.
 */
export async function synkLokaleResultater(tving = false): Promise<{ lagret: number; totalt: number; innlogget: boolean }> {
  const alle = finnLokaleFerdigeResultater()
  if (!kanVaereInnlogget()) return { lagret: 0, totalt: alle.length, innlogget: false }
  const synket = tving ? new Set<string>() : lesSynkSett()
  const eiere = lesEiere()
  const nye = alle
    .filter((o) => !synket.has(`${o.spillId}:${o.dato}`))
    .map((o) => {
      const eier = eiere[`${o.spillId}:${o.dato}`]
      return eier ? { ...o, eier } : o
    })
  if (!nye.length) return { lagret: 0, totalt: alle.length, innlogget: true }

  let lagret = 0
  const send = (del: LokalOppforing[]) =>
    fetch("/spill/api/resultater", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oppforinger: del }),
    })
  const batchStorrelse = 30
  for (let i = 0; i < nye.length; i += batchStorrelse) {
    const del = nye.slice(i, i + batchStorrelse)
    const svar = await send(del)
    if (svar.status === 401) return { lagret: 0, totalt: alle.length, innlogget: false }
    if (svar.status === 400) {
      // The server refused the batch as a whole (one odd entry, or too large). Sent again unchanged it would be
      // refused on every page visit, so try each entry once on its own and then leave them all be.
      if (del.length > 1) {
        for (const o of del) {
          const enkelt = await send([o]).catch(() => null)
          if (enkelt?.status === 401) return { lagret, totalt: alle.length, innlogget: false }
          if (enkelt?.ok) {
            const data = (await enkelt.json().catch(() => ({}))) as { lagret?: number; konto?: unknown }
            lagret += typeof data.lagret === "number" ? data.lagret : 0
            merkEier([o], data.konto)
          }
        }
      }
      markerSynket(del.map((o) => `${o.spillId}:${o.dato}`))
      continue
    }
    if (!svar.ok) continue
    const data = (await svar.json().catch(() => ({}))) as { lagret?: number; konto?: unknown }
    lagret += typeof data.lagret === "number" ? data.lagret : 0
    markerSynket(del.map((o) => `${o.spillId}:${o.dato}`))
    merkEier(del, data.konto)
  }
  return { lagret, totalt: alle.length, innlogget: true }
}
