// Honest dealing, the parts both the browser and the server need. Each seated player adds a "bidrag" (contribution)
// to every hand's deck: sha256 of their private seat secret, the table and the hand number. Nobody else can work it
// out before the player publishes it, and the player only does that once the previous hand is over, so the host can
// neither re-deal until it likes its cards nor look ahead. The server checks each bidrag against the secret when that
// player fetches their cards, so a host who swapped someone's bidrag is caught at once.

export const BIDRAG_LENGDE = 32

/** Without unlocks from two players, a street opens this long after the previous one (or the deal), server time. */
export const TIDSLAS_MS = 150_000

export function bidragTekst(kode: string, handNr: number, hemmelighet: string) {
  return `poker:bidrag|${kode}|${handNr}|${hemmelighet}`
}

export function erBidrag(x: unknown): x is string {
  return typeof x === "string" && x.length === BIDRAG_LENGDE && /^[0-9a-f]+$/.test(x)
}

/** The bidrag with WebCrypto (browser, or Node 20+). */
export async function lagBidrag(kode: string, handNr: number, hemmelighet: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(bidragTekst(kode, handNr, hemmelighet)))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, BIDRAG_LENGDE)
}

/** The readable (unverified) part of a server token: `<base64url json>.<signature>`. */
export function lesTokenInnhold(token: unknown): Record<string, unknown> | null {
  if (typeof token !== "string") return null
  const punkt = token.indexOf(".")
  if (punkt <= 0) return null
  try {
    const b64 = token.slice(0, punkt).replace(/-/g, "+").replace(/_/g, "/")
    const json = decodeURIComponent(
      Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`).join(""),
    )
    const x = JSON.parse(json) as unknown
    return typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export type HandInnhold = { kode: string; handNr: number; deltakere: string[]; utstedt: number; bareVenner: boolean }

/** What a hand token says, read on the client: table, hand number, who was dealt in, when. */
export function lesHandInnhold(token: unknown): HandInnhold | null {
  const x = lesTokenInnhold(token)
  if (!x || typeof x.k !== "string" || typeof x.n !== "number" || !Array.isArray(x.p) || typeof x.t !== "number") return null
  if (!x.p.every((id) => typeof id === "string")) return null
  return { kode: x.k, handNr: x.n, deltakere: x.p as string[], utstedt: x.t, bareVenner: typeof x.e === "string" }
}

/** When a board token was made (server time), to time the fallback unlock. */
export function lesGateUtstedt(token: unknown): number | null {
  const x = lesTokenInnhold(token)
  return x && typeof x.t === "number" ? x.t : null
}

export type PassInnhold = { kode: string; id: string; eier: string }

/** A seat pass for a friends-only table, read on the client (the server verifies it before dealing). */
export function lesPassInnhold(pass: unknown): PassInnhold | null {
  const x = lesTokenInnhold(pass)
  if (!x || typeof x.k !== "string" || typeof x.i !== "string" || typeof x.o !== "string") return null
  return { kode: x.k, id: x.i, eier: x.o }
}
