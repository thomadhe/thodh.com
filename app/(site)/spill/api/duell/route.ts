import { liste, objekt, tekst } from "@/lib/sjekk"
import { erSignert, offentligNokkel } from "@/features/spill/lib/server/duell-signatur"

const ingenLagring = { "Cache-Control": "no-store" }

// The duels' public key and the server's clock (features/spill/lib/duell/signatur.ts). A duel page asks as soon as
// it opens, which also wakes this function before the first answer.
export function GET() {
  return Response.json({ nokkel: offentligNokkel(), na: Date.now() }, { headers: ingenLagring })
}

const sjekk = objekt({ liste: liste(objekt({ j: tekst(2000), s: tekst(100) }), 40) })

// For browsers without Ed25519 in WebCrypto: the server checks the signatures instead.
export async function POST(request: Request) {
  const kropp: unknown = await request.json().catch(() => null)
  if (!sjekk(kropp)) return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  return Response.json({ ok: kropp.liste.map(erSignert), na: Date.now() }, { headers: ingenLagring })
}
