import { timingSafeEqual } from "node:crypto"
import { signerResultatRad, verifiserResultatRad } from "@/features/spill/lib/server/resultat-signatur"

// TEMPORARY (9.12.2026): signs two corrected 6/7-Stegern results (Pusur). Removed again right after use.
// Only callers with ADMIN_SIGNER_NOKKEL get an answer, and only for a row whose current values verify.
export async function POST(request: Request) {
  const nokkel = process.env.ADMIN_SIGNER_NOKKEL
  const gitt = request.headers.get("x-admin-nokkel") ?? ""
  if (!nokkel || nokkel.length < 32 || gitt.length !== nokkel.length || !timingSafeEqual(Buffer.from(gitt), Buffer.from(nokkel))) {
    return new Response(null, { status: 404 })
  }
  const b = (await request.json().catch(() => null)) as {
    gammel: { userId: string; spillId: string; dato: string; status: "vunnet" | "tapt" | "ferdig"; poeng: number; forsok: number | null; hintAntall: number; tidSek: number | null }
    gammelSignatur: string
    nyPoeng: number
  } | null
  if (!b || b.gammel.spillId !== "67-stegern" || b.gammel.dato !== "2026-12-09") return new Response(null, { status: 400 })
  if (!verifiserResultatRad(b.gammel, b.gammelSignatur)) return Response.json({ feil: "gammel signatur stemmer ikke" }, { status: 409 })
  if (!(b.nyPoeng > b.gammel.poeng && b.nyPoeng - b.gammel.poeng <= 2.6 + 1e-9)) return new Response(null, { status: 400 })
  return Response.json({ signatur: signerResultatRad({ ...b.gammel, poeng: b.nyPoeng }) })
}
