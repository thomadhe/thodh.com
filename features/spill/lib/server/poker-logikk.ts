// Stateless cheat-proof Texas Hold'em dealer on the server.
// Hole cards are bound to each player's private browser secret (never sent over Realtime) so nobody
// can peek at another player's cards, and each community street (flop/turn/river) draws fresh server
// entropy only when that street opens. Every revealed card carries a server HMAC proof verified at showdown.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { erGyldigKort, vurderHand, type HandVurdering } from "../poker/kort"
import { POKER_MAKS, POKER_MIN } from "../poker/spill"

type HandPayload = { k: string; n: number; s: string; p: string[] }
type GatePayload = { k: string; n: number; s: string; b: number[] }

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

/** Deterministic server-secret Fisher-Yates shuffle of 0..51 for a hand's salt. */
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

function kortBevis(p: HandPayload, id: string, c1: number, c2: number) {
  return signerTekst(`bevis|${p.k}|${p.n}|${p.s}|${id}|${c1}|${c2}`)
}

function lesHandPayload(handToken: string): HandPayload | null {
  const p = lesToken<HandPayload>(handToken)
  if (
    !p ||
    typeof p.k !== "string" ||
    typeof p.n !== "number" ||
    typeof p.s !== "string" ||
    !Array.isArray(p.p) ||
    p.p.length < POKER_MIN ||
    p.p.length > POKER_MAKS ||
    !p.p.every((id) => typeof id === "string" && id.length >= 6 && id.length <= 40)
  ) {
    return null
  }
  return p
}

function lesGatePayload(gateToken: string, hand: HandPayload): GatePayload | null {
  const g = lesToken<GatePayload>(gateToken)
  if (!g || g.k !== hand.k || g.n !== hand.n || g.s !== hand.s || !Array.isArray(g.b) || !g.b.every(erGyldigKort)) {
    return null
  }
  return g
}

/** Starts a new hand by minting a signed token containing a fresh random salt and the seated player IDs. */
export function opprettHandToken(kode: string, handNr: number, deltakerIds: string[]): string {
  const unike = [...new Set(deltakerIds)]
  if (unike.length < POKER_MIN || unike.length > POKER_MAKS) {
    throw new Error("Ugyldig antall spillere for ny hånd.")
  }
  const payload: HandPayload = { k: kode, n: handNr, s: randomBytes(16).toString("hex"), p: unike }
  return pakkToken(payload)
}

/** Returns only the requesting player's own 2 hole cards + a server-signed proof for showdown. */
export function hentMineKort(handToken: string, spillerHemmelighet: string): { id: string; kort: [number, number]; bevis: string } | null {
  const hand = lesHandPayload(handToken)
  if (!hand) return null
  const id = utledSpillerId(spillerHemmelighet)
  const idx = hand.p.indexOf(id)
  if (idx < 0) return null
  const stokk = stokkForSalt(hand.s)
  const c1 = stokk[idx * 2]
  const c2 = stokk[idx * 2 + 1]
  return { id, kort: [c1, c2], bevis: kortBevis(hand, id, c1, c2) }
}

/** Draws fresh community cards for flop (3), turn (1), or river (1) without colliding with any dealt card. */
export function delGate(
  handToken: string,
  gate: "flop" | "turn" | "river",
  forrigeGateToken?: string,
): { bord: number[]; gateToken: string } | null {
  const hand = lesHandPayload(handToken)
  if (!hand) return null

  let forrigeBord: number[] = []
  if (gate === "flop") {
    forrigeBord = []
  } else {
    if (!forrigeGateToken) return null
    const g = lesGatePayload(forrigeGateToken, hand)
    if (!g) return null
    const forventet = gate === "turn" ? 3 : 4
    if (g.b.length !== forventet) return null
    forrigeBord = g.b
  }

  const stokk = stokkForSalt(hand.s)
  const brukt = new Set<number>([...stokk.slice(0, hand.p.length * 2), ...forrigeBord])
  const tilgjengelig = Array.from({ length: 52 }, (_, c) => c).filter((c) => !brukt.has(c))
  const antall = gate === "flop" ? 3 : 1
  const trukket: number[] = []
  for (let i = 0; i < antall; i++) {
    const idx = randomBytes(4).readUInt32BE(0) % tilgjengelig.length
    trukket.push(tilgjengelig.splice(idx, 1)[0])
  }
  const bord = [...forrigeBord, ...trukket]
  const payload: GatePayload = { k: hand.k, n: hand.n, s: hand.s, b: bord }
  return { bord, gateToken: pakkToken(payload) }
}

export type AvsloringInn = { id: string; kort: [number, number]; bevis: string }
export type VerifisertShowdownRad = HandVurdering & { id: string; kort: [number, number] }

/** Verifies every revealed hand's proof against `handToken` and evaluates all 7-card hands on the server. */
export function avgjorShowdown(
  handToken: string,
  gateToken: string,
  avslorte: AvsloringInn[],
): VerifisertShowdownRad[] | null {
  const hand = lesHandPayload(handToken)
  if (!hand) return null
  const gate = lesGatePayload(gateToken, hand)
  if (!gate || gate.b.length !== 5) return null

  const sett = new Set<string>()
  const ut: VerifisertShowdownRad[] = []
  for (const a of avslorte) {
    if (sett.has(a.id) || !hand.p.includes(a.id)) return null
    if (!erGyldigKort(a.kort[0]) || !erGyldigKort(a.kort[1])) return null
    const forventet = kortBevis(hand, a.id, a.kort[0], a.kort[1])
    if (a.bevis !== forventet) return null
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
  return bevis === kortBevis(hand, id, kort[0], kort[1])
}
