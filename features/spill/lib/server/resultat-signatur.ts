// Signatures for daily game sessions, offline result receipts and leaderboard rows. Only this server signs and checks
// them, so a secret-key HMAC-SHA256 (43 characters) is as strong here as the Ed25519 signatures (86 characters) used
// until December 2026, and checking one costs about a tenth of the CPU (0.07 against 0.88 ms; a monthly leaderboard
// checks hundreds of rows). Ed25519 signatures already handed out or stored still verify, told apart by their length.
// Both keys come from STEGERN_HEMMELIGHET (or SJAKK_GATEWAY_KEY) with their own HMAC domain. Set STEGERN_HEMMELIGHET in
// production so the chess gateway key is not the root of these signatures. Changing the key invalidates every stored
// signature. Kept free of "server-only" so unit tests can import it directly.

import { createHmac, createPrivateKey, createPublicKey, randomBytes, timingSafeEqual, verify, type KeyObject } from "node:crypto"
import { erServerSpill, klemTidSek, type ServerSpillId } from "../sosial"

const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex")

let nokler: { hmac: Buffer; offentlig: KeyObject; fast: boolean } | null = null

function hentNokler() {
  if (nokler) return nokler
  const kilde = process.env.STEGERN_HEMMELIGHET || process.env.SJAKK_GATEWAY_KEY
  const fro = kilde ? createHmac("sha256", kilde).update("spill-resultat:ed25519:v1").digest() : randomBytes(32)
  const hmac = kilde ? createHmac("sha256", kilde).update("spill-resultat:hmac:v1").digest() : randomBytes(32)
  const offentlig = createPublicKey(createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, fro]), format: "der", type: "pkcs8" }))
  return (nokler = { hmac, offentlig, fast: Boolean(kilde) })
}

/** True when a persistent env secret backs the key (production Vercel), false for ephemeral local dev keys. */
export function harFastResultatNokkel() {
  return hentNokler().fast
}

const mac = (tekst: string) => createHmac("sha256", hentNokler().hmac).update(tekst, "utf8").digest()

function signerTekst(tekst: string) {
  return mac(tekst).toString("base64url")
}

// The same leaderboard rows are checked on every view, so an Ed25519 check of a short text (a row) is remembered
// per instance.
const edSjekket = new Map<string, boolean>()

function verifiserEd(tekst: string, sig: string, nokkel: KeyObject, navn: "ny" | "legacy") {
  const k = `${navn}|${sig}|${tekst}`
  const kjent = edSjekket.get(k)
  if (kjent !== undefined) return kjent
  let ok = false
  try {
    ok = verify(null, Buffer.from(tekst, "utf8"), nokkel, Buffer.from(sig, "base64url"))
  } catch {
    // A malformed signature is simply not valid.
  }
  if (tekst.length <= 500) {
    if (edSjekket.size >= 50_000) edSjekket.clear()
    edSjekket.set(k, ok)
  }
  return ok
}

function verifiserTekst(tekst: string, sig: string) {
  if (sig.length === 43) {
    const gitt = Buffer.from(sig, "base64url")
    return gitt.length === 32 && timingSafeEqual(gitt, mac(tekst))
  }
  return verifiserEd(tekst, sig, hentNokler().offentlig, "ny")
}

/**
 * Signatures made before STEGERN_HEMMELIGHET was set (29 Nov 2026) used the chess gateway key. They still count for
 * days before LEGACY_FOR, so November stays on the leaderboards; nothing from December on is accepted with it.
 */
export const LEGACY_FOR = "2026-12-01"
let legacyNokkel: KeyObject | null | undefined

function hentLegacyNokkel() {
  if (legacyNokkel !== undefined) return legacyNokkel
  const gammel = process.env.SJAKK_GATEWAY_KEY
  if (!process.env.STEGERN_HEMMELIGHET || !gammel) return (legacyNokkel = null)
  const fro = createHmac("sha256", gammel).update("spill-resultat:ed25519:v1").digest()
  return (legacyNokkel = createPublicKey(createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, fro]), format: "der", type: "pkcs8" })))
}

function verifiserLegacy(tekst: string, sig: string, dato: unknown) {
  if (typeof dato !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(dato) || dato.slice(0, 10) >= LEGACY_FOR) return false
  const nokkel = hentLegacyNokkel()
  return nokkel ? verifiserEd(tekst, sig, nokkel, "legacy") : false
}

export type SignertPakke = { j: string; s: string }

function pakk(data: Record<string, unknown>): SignertPakke {
  const j = JSON.stringify(data)
  return { j, s: signerTekst(j) }
}

function pakkUt(pakke: unknown): Record<string, unknown> | null {
  if (!pakke || typeof pakke !== "object") return null
  const { j, s } = pakke as { j?: unknown; s?: unknown }
  if (typeof j !== "string" || typeof s !== "string" || j.length > 16_000 || s.length > 160) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(j) as unknown
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
  const obj = parsed as Record<string, unknown>
  if (!verifiserTekst(j, s) && !verifiserLegacy(j, s, obj.d)) return null
  return obj
}

// ---- 1. Signed in-progress session token (`okt`) ----

export type OktPayload = {
  v: 1
  t: "okt"
  sp: ServerSpillId
  d: string
  /** Server start timestamp (epoch ms) recorded on the first guess/hint/answer. */
  st: number
  /** Guesses/attempts made so far. */
  f: number
  /** Hints requested so far. */
  h: number
  /** True if `fasit` was fetched before finishing (disqualifies verified win). */
  fh?: boolean
  /** Compact game-specific verified state (per-question scores, solved groups, etc.). */
  x?: Record<string, unknown>
  /** The logged-in user the token was issued to. Missing: issued while logged out. */
  u?: string
  /** The session can no longer count on leaderboards (begun logged out, or its stored state was tampered with). */
  dq?: boolean
  /**
   * Write counter of the `spill_okter` row that was stored together with this token. Only set when that write went
   * through, so a row still at this counter holds exactly this state (see `kanFortsetteFraToken` in okt-flett.ts).
   */
  n?: number
}

const lesBrukerId = (u: unknown) => (typeof u === "string" && u.length > 0 && u.length <= 64 ? u : undefined)

export function signerOkt(payload: Omit<OktPayload, "v" | "t">): SignertPakke {
  return pakk({ v: 1, t: "okt", ...payload })
}

export function lesOkt(pakke: unknown, spillId: ServerSpillId, dato: string): OktPayload | null {
  const d = pakkUt(pakke)
  if (!d || d.v !== 1 || d.t !== "okt" || d.sp !== spillId || d.d !== dato) return null
  if (typeof d.st !== "number" || !Number.isFinite(d.st) || d.st <= 0) return null
  if (typeof d.f !== "number" || !Number.isInteger(d.f) || d.f < 0 || d.f > 5000) return null
  if (typeof d.h !== "number" || !Number.isInteger(d.h) || d.h < 0 || d.h > 500) return null
  return {
    v: 1,
    t: "okt",
    sp: spillId,
    d: dato,
    st: d.st,
    f: d.f,
    h: d.h,
    fh: d.fh === true,
    x: d.x && typeof d.x === "object" && !Array.isArray(d.x) ? (d.x as Record<string, unknown>) : undefined,
    ...(lesBrukerId(d.u) ? { u: lesBrukerId(d.u) } : {}),
    ...(d.dq === true ? { dq: true } : {}),
    ...(typeof d.n === "number" && Number.isSafeInteger(d.n) && d.n >= 1 ? { n: d.n } : {}),
  }
}

// ---- 2. Signed finished result receipt (`bevis`) ----

export type BevisPayload = {
  v: 1
  t: "bevis"
  sp: ServerSpillId
  d: string
  status: "vunnet" | "tapt" | "ferdig"
  etikett: string
  poeng: number | null
  forsok: number | null
  hint: number
  tidSek: number | null
  /** The logged-in user who played the whole session. Missing: played (at least partly) while logged out. */
  u?: string
}

export function signerBevis(payload: Omit<BevisPayload, "v" | "t">): SignertPakke {
  return pakk({
    v: 1,
    t: "bevis",
    ...payload,
    tidSek: klemTidSek(payload.tidSek),
  })
}

export function lesBevis(pakke: unknown): BevisPayload | null {
  const d = pakkUt(pakke)
  if (!d || d.v !== 1 || d.t !== "bevis") return null
  if (typeof d.sp !== "string" || !erServerSpill(d.sp) || typeof d.d !== "string") return null
  if (d.status !== "vunnet" && d.status !== "tapt" && d.status !== "ferdig") return null
  if (typeof d.etikett !== "string" || d.etikett.length > 60) return null
  const poeng = d.poeng === null ? null : typeof d.poeng === "number" && Number.isFinite(d.poeng) ? d.poeng : undefined
  const forsok = d.forsok === null ? null : typeof d.forsok === "number" && Number.isInteger(d.forsok) && d.forsok >= 0 ? d.forsok : undefined
  if (poeng === undefined || forsok === undefined) return null
  if (typeof d.hint !== "number" || !Number.isInteger(d.hint) || d.hint < 0 || d.hint > 500) return null
  const tidSek = d.tidSek === null ? null : typeof d.tidSek === "number" ? klemTidSek(d.tidSek) : undefined
  if (tidSek === undefined) return null
  return {
    v: 1,
    t: "bevis",
    sp: d.sp,
    d: d.d,
    status: d.status,
    etikett: d.etikett,
    poeng,
    forsok,
    hint: d.hint,
    tidSek,
    ...(lesBrukerId(d.u) ? { u: lesBrukerId(d.u) } : {}),
  }
}

// ---- 2b. Signed session state stored in `spill_okter.data` ----
// Players can write their own `spill_okter` row through PostgREST (the app has no admin key), so the server
// never trusts the row's plain columns or data: it stores `{ n, j, s }`, where `j` is the state as JSON bound to
// the user, game and date, and `s` its signature. `n` grows on every write; a trigger refuses a lower one, so an
// older signed state cannot be put back.

export type OktRadPayload = {
  v: 1
  t: "okt-rad"
  u: string
  sp: ServerSpillId
  d: string
  n: number
  st: number
  f: number
  h: number
  fh?: boolean
  dq?: boolean
  x: Record<string, unknown>
}

export type OktRadData = { n: number; j: string; s: string }

export function signerOktRad(payload: Omit<OktRadPayload, "v" | "t">): OktRadData {
  const j = JSON.stringify({ v: 1, t: "okt-rad", ...payload })
  return { n: payload.n, j, s: signerTekst(j) }
}

/** The signed state in a `spill_okter.data` value, or null if it is missing, foreign or not signed by this server. */
export function lesOktRad(data: unknown, userId: string, spillId: ServerSpillId, dato: string): OktRadPayload | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null
  const { n, j, s } = data as { n?: unknown; j?: unknown; s?: unknown }
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1) return null
  if (typeof j !== "string" || typeof s !== "string" || j.length > 60_000 || s.length > 160) return null
  if (!verifiserTekst(j, s)) return null
  let d: Record<string, unknown>
  try {
    const parsed = JSON.parse(j) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
    d = parsed as Record<string, unknown>
  } catch {
    return null
  }
  if (d.v !== 1 || d.t !== "okt-rad" || d.u !== userId || d.sp !== spillId || d.d !== dato || d.n !== n) return null
  if (typeof d.st !== "number" || !Number.isFinite(d.st) || d.st <= 0) return null
  if (typeof d.f !== "number" || !Number.isInteger(d.f) || d.f < 0 || d.f > 5000) return null
  if (typeof d.h !== "number" || !Number.isInteger(d.h) || d.h < 0 || d.h > 500) return null
  if (!d.x || typeof d.x !== "object" || Array.isArray(d.x)) return null
  return {
    v: 1,
    t: "okt-rad",
    u: userId,
    sp: spillId,
    d: dato,
    n,
    st: d.st,
    f: d.f,
    h: d.h,
    ...(d.fh === true ? { fh: true } : {}),
    ...(d.dq === true ? { dq: true } : {}),
    x: d.x as Record<string, unknown>,
  }
}

// ---- 3. Database row signature bound to userId + leaderboard columns ----

export type ResultatRadSignaturInput = {
  userId: string
  spillId: string
  dato: string
  status: "vunnet" | "tapt" | "ferdig"
  poeng: number | null
  forsok: number | null
  hintAntall: number
  tidSek: number | null
}

function kanoniskRad(r: ResultatRadSignaturInput): string {
  const poeng = r.poeng === null || r.poeng === undefined ? null : Math.round(Number(r.poeng) * 100) / 100
  const forsok = r.forsok === null || r.forsok === undefined ? null : Math.trunc(Number(r.forsok))
  const hint = Math.trunc(Number(r.hintAntall ?? 0))
  const tid = r.tidSek === null || r.tidSek === undefined ? null : Math.trunc(Number(r.tidSek))
  return JSON.stringify(["rad:v1", r.userId, r.spillId, r.dato, r.status, poeng, forsok, hint, tid])
}

export function signerResultatRad(r: ResultatRadSignaturInput): string {
  return signerTekst(kanoniskRad(r))
}

export function verifiserResultatRad(r: ResultatRadSignaturInput, signatur: string | null | undefined): boolean {
  if (!signatur || typeof signatur !== "string" || signatur.length > 200) return false
  const tekst = kanoniskRad(r)
  return verifiserTekst(tekst, signatur) || verifiserLegacy(tekst, signatur, r.dato)
}

/** Computes clamped elapsed seconds from a server start timestamp (epoch ms). */
export function beregnTidSek(startetMs: number | null | undefined, sluttMs = Date.now()): number | null {
  if (typeof startetMs !== "number" || !Number.isFinite(startetMs) || startetMs <= 0) return null
  return klemTidSek(Math.max(1, Math.round((sluttMs - startetMs) / 1000)))
}
