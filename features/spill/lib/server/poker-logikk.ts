// Stateless cheat-proof Texas Hold'em dealer on the server.
//
// - Hole cards are bound to each player's private browser secret (never sent over Realtime), so nobody can peek at
//   another player's cards. Every revealed card carries a server HMAC proof verified at showdown.
// - The deck is deterministic: a server-keyed shuffle of the table code, the hand number, the seated players (sorted)
//   and one "bidrag" per player (see ../poker/bidrag.ts). Asking again gives the same deck, so the host cannot re-deal
//   until it likes its cards, and since the others publish their bidrag only after the previous hand, it cannot look
//   ahead either. A swapped bidrag is caught when that player fetches their cards.
// - The board is the deck's next five cards after the hole cards (flop 3, turn 1, river 1), so nobody can choose it.
//   A street is only revealed with "unlocks" from two different players in the hand (each player's browser asks for
//   its unlock only when the betting round is over), or after a long time lock if too few players are left online.
// - Friends-only tables: each player needs a seat pass the server gave them after checking the friendship with the
//   table's owner, and only players with a valid pass are dealt in.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { bidragTekst, BIDRAG_LENGDE, erBidrag, TIDSLAS_MS } from "../poker/bidrag"
import { erGyldigKort, vurderHand, type HandVurdering } from "../poker/kort"
import { POKER_MAKS, POKER_MIN } from "../poker/spill"

export { TIDSLAS_MS }
/** How long a seat pass is good for. */
export const PASS_GYLDIG_MS = 12 * 3600_000

export type Gate = "flop" | "turn" | "river"

type HandPayload = { k: string; n: number; s: string; p: string[]; c: string[]; t: number; e?: string }
type GatePayload = { k: string; n: number; s: string; b: number[]; t: number }
type PassPayload = { k: string; i: string; r: string; o: string; t: number }

let hemmelighet: Buffer | null = null
function nokkel() {
  if (hemmelighet) return hemmelighet
  const kilde = process.env.POKER_HEMMELIGHET || process.env.STEGERN_HEMMELIGHET || process.env.SJAKK_GATEWAY_KEY
  return (hemmelighet = kilde ? createHmac("sha256", kilde).update("poker:kortstokk").digest() : randomBytes(32))
}

function signerTekst(tekst: string) {
  return createHmac("sha256", nokkel()).update(tekst).digest("base64url")
}

function stemmer(signatur: unknown, tekst: string) {
  if (typeof signatur !== "string") return false
  const a = Buffer.from(signatur)
  const b = Buffer.from(signerTekst(tekst))
  return a.length === b.length && timingSafeEqual(a, b)
}

function pakkToken(data: object) {
  const b64 = Buffer.from(JSON.stringify(data)).toString("base64url")
  return `${b64}.${signerTekst(b64)}`
}

function lesToken<T>(token: unknown): T | null {
  if (typeof token !== "string") return null
  const punkt = token.indexOf(".")
  if (punkt <= 0 || punkt >= token.length - 1) return null
  const b64 = token.slice(0, punkt)
  const sig = token.slice(punkt + 1)
  if (!stemmer(sig, b64)) return null
  try {
    return JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as T
  } catch {
    return null
  }
}

/** Public seat ID derived from a player's private browser secret (16 lowercase hex chars). */
export function utledSpillerId(spillerHemmelighet: string) {
  return createHash("sha256").update(spillerHemmelighet).digest("hex").slice(0, 16)
}

/** The player's contribution to hand `handNr`'s deck: the same sha256 the browser computes (../poker/bidrag.ts). */
export function bidragFor(spillerHemmelighet: string, kode: string, handNr: number) {
  return createHash("sha256").update(bidragTekst(kode, handNr, spillerHemmelighet)).digest("hex").slice(0, BIDRAG_LENGDE)
}

/** Deterministic server-secret Fisher-Yates shuffle of 0..51 for a hand's seed. */
function stokkForSalt(salt: string): number[] {
  const kort = Array.from({ length: 52 }, (_, i) => i)
  for (let i = 51; i > 0; i--) {
    const buf = createHmac("sha256", nokkel()).update(`stokk|${salt}|${i}`).digest()
    const j = buf.readUInt32BE(0) % (i + 1)
    const tmp = kort[i]
    kort[i] = kort[j]
    kort[j] = tmp
  }
  return kort
}

/** The hand's five community cards: the deck positions right after everyone's hole cards. */
function fulltBord(hand: HandPayload) {
  const stokk = stokkForSalt(hand.s)
  return stokk.slice(hand.p.length * 2, hand.p.length * 2 + 5)
}

const BORD_ANTALL: Record<Gate, number> = { flop: 3, turn: 4, river: 5 }

function kortBevis(p: HandPayload, id: string, c1: number, c2: number) {
  return signerTekst(`bevis|${p.k}|${p.n}|${p.s}|${id}|${c1}|${c2}`)
}

function lasTekst(p: HandPayload, id: string, gate: Gate) {
  return `las|${p.k}|${p.n}|${p.s}|${id}|${gate}`
}

function lesHandPayload(handToken: string): HandPayload | null {
  const p = lesToken<HandPayload>(handToken)
  if (
    !p ||
    typeof p.k !== "string" ||
    typeof p.n !== "number" ||
    typeof p.s !== "string" ||
    typeof p.t !== "number" ||
    !Array.isArray(p.p) ||
    !Array.isArray(p.c) ||
    p.p.length < POKER_MIN ||
    p.p.length > POKER_MAKS ||
    p.c.length !== p.p.length ||
    !p.p.every((id) => typeof id === "string" && id.length >= 6 && id.length <= 40) ||
    !p.c.every(erBidrag)
  ) {
    return null
  }
  return p
}

function lesGatePayload(gateToken: string, hand: HandPayload): GatePayload | null {
  const g = lesToken<GatePayload>(gateToken)
  if (!g || g.k !== hand.k || g.n !== hand.n || g.s !== hand.s || typeof g.t !== "number" || !Array.isArray(g.b) || !g.b.every(erGyldigKort)) {
    return null
  }
  // A board token always holds the real board so far.
  const bord = fulltBord(hand)
  if (g.b.length < 3 || g.b.length > 5 || g.b.some((c, i) => c !== bord[i])) return null
  return g
}

// ---- seat passes for friends-only tables ----

/** A stable, opaque reference to a user (so the owner's user id never goes over Realtime). */
export function eierRefFor(userId: string) {
  return signerTekst(`eier|${userId}`).slice(0, 22)
}

/** A pass to sit at `kode` as the seat derived from the secret, at the table owned by `eierRef`. */
export function lagSetePass(kode: string, spillerHemmelighet: string, userId: string, eierRef: string, naMs = Date.now()) {
  const payload: PassPayload = { k: kode, i: utledSpillerId(spillerHemmelighet), r: eierRefFor(userId), o: eierRef, t: naMs }
  return pakkToken(payload)
}

export function erGyldigSetePass(pass: unknown, kode: string, id: string, eierRef: string, naMs = Date.now()) {
  const p = lesToken<PassPayload>(pass)
  return Boolean(p && p.k === kode && p.i === id && p.o === eierRef && typeof p.t === "number" && p.t <= naMs + 60_000 && naMs - p.t <= PASS_GYLDIG_MS)
}

// ---- dealing ----

export type HandDeltaker = { id: string; bidrag: string; pass?: string }

export type OpprettHandSvar =
  | { ok: true; handToken: string }
  | { ok: false; grunn: "antall" | "bidrag" | "pass"; ugyldige: string[] }

/**
 * Starts a hand: a signed token with the sorted seat IDs, their bidrag and (friends-only) the owner. Asking twice
 * for the same hand with the same players gives the same deck.
 */
export function opprettHandToken(
  kode: string,
  handNr: number,
  deltakere: HandDeltaker[],
  valg: { eierRef?: string; naMs?: number } = {},
): OpprettHandSvar {
  const na = valg.naMs ?? Date.now()
  const unike = new Map<string, HandDeltaker>()
  for (const d of deltakere) unike.set(d.id, d)
  if (unike.size !== deltakere.length || unike.size < POKER_MIN || unike.size > POKER_MAKS) return { ok: false, grunn: "antall", ugyldige: [] }
  const utenBidrag = deltakere.filter((d) => !erBidrag(d.bidrag)).map((d) => d.id)
  if (utenBidrag.length) return { ok: false, grunn: "bidrag", ugyldige: utenBidrag }
  if (valg.eierRef) {
    const utenPass = deltakere.filter((d) => !erGyldigSetePass(d.pass, kode, d.id, valg.eierRef!, na)).map((d) => d.id)
    if (utenPass.length) return { ok: false, grunn: "pass", ugyldige: utenPass }
  }
  const sortert = [...unike.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const p = sortert.map((d) => d.id)
  const c = sortert.map((d) => d.bidrag)
  const s = signerTekst(`hand|${kode}|${handNr}|${p.join(",")}|${c.join(",")}|${valg.eierRef ?? ""}`)
  const payload: HandPayload = { k: kode, n: handNr, s, p, c, t: na, ...(valg.eierRef ? { e: valg.eierRef } : {}) }
  return { ok: true, handToken: pakkToken(payload) }
}

export type MineKortSvar =
  | { ok: true; id: string; kort: [number, number]; bevis: string }
  | { ok: false; grunn: "ugyldig" | "sete" | "bidrag" }

/** Returns only the requesting player's own 2 hole cards + a server-signed proof for showdown. */
export function hentMineKort(handToken: string, spillerHemmelighet: string): MineKortSvar {
  const hand = lesHandPayload(handToken)
  if (!hand) return { ok: false, grunn: "ugyldig" }
  const id = utledSpillerId(spillerHemmelighet)
  const idx = hand.p.indexOf(id)
  if (idx < 0) return { ok: false, grunn: "sete" }
  // The host put a bidrag in this player's name that the player never made: refuse, and the player is told.
  if (hand.c[idx] !== bidragFor(spillerHemmelighet, hand.k, hand.n)) return { ok: false, grunn: "bidrag" }
  const stokk = stokkForSalt(hand.s)
  const c1 = stokk[idx * 2]
  const c2 = stokk[idx * 2 + 1]
  return { ok: true, id, kort: [c1, c2], bevis: kortBevis(hand, id, c1, c2) }
}

export type Opplasing = { id: string; sig: string }

/** A seated player's unlock for the next street (their browser asks only when the betting round is over). */
export function lasOppGate(handToken: string, spillerHemmelighet: string, gate: Gate): { ok: true; opplasing: Opplasing } | { ok: false } {
  const hand = lesHandPayload(handToken)
  if (!hand) return { ok: false }
  const id = utledSpillerId(spillerHemmelighet)
  const idx = hand.p.indexOf(id)
  if (idx < 0 || hand.c[idx] !== bidragFor(spillerHemmelighet, hand.k, hand.n)) return { ok: false }
  return { ok: true, opplasing: { id, sig: signerTekst(lasTekst(hand, id, gate)) } }
}

export type GateSvar = { ok: true; bord: number[]; gateToken: string } | { ok: false; grunn: "ugyldig" | "laast" }

/** Opens the flop (3), turn (+1) or river (+1): always the same cards for a hand, given two players' unlocks. */
export function delGate(handToken: string, gate: Gate, forrigeGateToken: string | undefined, opplasinger: Opplasing[] = [], naMs = Date.now()): GateSvar {
  const hand = lesHandPayload(handToken)
  if (!hand) return { ok: false, grunn: "ugyldig" }

  let fra = hand.t
  if (gate !== "flop") {
    if (!forrigeGateToken) return { ok: false, grunn: "ugyldig" }
    const g = lesGatePayload(forrigeGateToken, hand)
    if (!g || g.b.length !== BORD_ANTALL[gate] - 1) return { ok: false, grunn: "ugyldig" }
    fra = g.t
  }

  const gyldige = new Set<string>()
  for (const o of opplasinger) {
    if (hand.p.includes(o.id) && stemmer(o.sig, lasTekst(hand, o.id, gate))) gyldige.add(o.id)
  }
  if (gyldige.size < Math.min(2, hand.p.length) && naMs - fra < TIDSLAS_MS) return { ok: false, grunn: "laast" }

  const bord = fulltBord(hand).slice(0, BORD_ANTALL[gate])
  const payload: GatePayload = { k: hand.k, n: hand.n, s: hand.s, b: bord, t: naMs }
  return { ok: true, bord, gateToken: pakkToken(payload) }
}

/** The board a gate token stands for, if it is real (lets every player check what the host shows them). */
export function sjekkBord(handToken: string, gateToken: string): number[] | null {
  const hand = lesHandPayload(handToken)
  if (!hand) return null
  return lesGatePayload(gateToken, hand)?.b ?? null
}

export type AvsloringInn = { id: string; kort: [number, number]; bevis: string }
export type VerifisertShowdownRad = HandVurdering & { id: string; kort: [number, number] }

/** Verifies every revealed hand's proof against `handToken` and evaluates all 7-card hands on the server. */
export function avgjorShowdown(handToken: string, gateToken: string, avslorte: AvsloringInn[]): VerifisertShowdownRad[] | null {
  const hand = lesHandPayload(handToken)
  if (!hand) return null
  const gate = lesGatePayload(gateToken, hand)
  if (!gate || gate.b.length !== 5) return null

  const sett = new Set<string>()
  const ut: VerifisertShowdownRad[] = []
  for (const a of avslorte) {
    if (sett.has(a.id) || !hand.p.includes(a.id)) return null
    if (!erGyldigKort(a.kort[0]) || !erGyldigKort(a.kort[1])) return null
    if (!stemmer(a.bevis, `bevis|${hand.k}|${hand.n}|${hand.s}|${a.id}|${a.kort[0]}|${a.kort[1]}`)) return null
    sett.add(a.id)
    const v = vurderHand([a.kort[0], a.kort[1], ...gate.b])
    ut.push({ id: a.id, kort: [a.kort[0], a.kort[1]], ...v })
  }
  return ut
}

/** Verifies a single player's voluntarily shown cards (e.g. showing a bluff after everyone else folded). */
export function verifiserAvslortKort(handToken: string, id: string, kort: [number, number], bevis: string): boolean {
  const hand = lesHandPayload(handToken)
  if (!hand || !hand.p.includes(id)) return false
  if (!erGyldigKort(kort[0]) || !erGyldigKort(kort[1])) return false
  return stemmer(bevis, `bevis|${hand.k}|${hand.n}|${hand.s}|${id}|${kort[0]}|${kort[1]}`)
}
