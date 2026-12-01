import { lesFigur } from "@/features/spill/lib/duell/figur"
import { erDatabaseMangel, FEIL, hentBruker, jsonPrivat, melding } from "@/features/spill/lib/server/sosial-api"
import { readJson, sameOrigin } from "@/lib/auth/validation"

/** Stores the player's duel figure on their game profile, so others can see it (e.g. as monthly winner). */
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return jsonPrivat(FEIL.opprinnelse, 403)
  const innlogget = await hentBruker()
  if (!innlogget) return jsonPrivat(FEIL.innlogget, 401)

  let kropp: unknown
  try {
    kropp = await readJson(request, 512)
  } catch {
    return jsonPrivat(FEIL.foresporsel, 400)
  }
  const figur = lesFigur((kropp as { figur?: unknown } | null)?.figur)
  if (!figur) return jsonPrivat(melding("Ugyldig figur.", "Invalid figure."), 400)

  const { error } = await innlogget.supabase.from("spill_profiler").update({ figur }).eq("user_id", innlogget.user.id)
  if (error) {
    if (erDatabaseMangel(error)) return jsonPrivat({ lagret: false })
    return jsonPrivat(melding("Klarte ikke å lagre figuren.", "Couldn't save your figure."), 500)
  }
  return jsonPrivat({ lagret: true })
}
