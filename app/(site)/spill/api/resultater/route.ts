import { z } from "zod"
import { erGyldigManed, klemTidSek, manedGrenser, spillEtterId } from "@/features/spill/lib/sosial"
import type { SpillId } from "@/features/spill/lib/spill"
import { signerResultatRad } from "@/features/spill/lib/server/resultat-signatur"
import { DB_IKKE_KLAR, erDatabaseMangel, FEIL, hentBruker, jsonPrivat, melding } from "@/features/spill/lib/server/sosial-api"
import { readJson, sameOrigin } from "@/lib/auth/validation"

const bevisSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()

const oppforingSkjema = z.object({
  spillId: z.string().refine((id): id is SpillId => Boolean(spillEtterId(id))),
  dato: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tilstand: z.unknown().optional(),
  bevis: bevisSkjema,
})

const lagreSkjema = z.object({
  oppforinger: z.array(oppforingSkjema).min(1).max(40),
})

export async function GET(request: Request) {
  const innlogget = await hentBruker()
  if (!innlogget) return jsonPrivat(melding("Logg inn for å se historikk.", "Sign in to see your history."), 401)

  const url = new URL(request.url)
  const spillParam = url.searchParams.get("spill")
  const manedParam = url.searchParams.get("maned")
  const datoParam = url.searchParams.get("dato")

  let sporring = innlogget.supabase
    .from("spill_resultater")
    .select("spill_id, dato, status, etikett, poeng, forsok, hint_antall, tid_sek, verifisert, opprettet_kl")
    .eq("user_id", innlogget.user.id)
    .order("dato", { ascending: false })
    .order("opprettet_kl", { ascending: false })
    .limit(500)

  if (spillParam && spillEtterId(spillParam)) {
    sporring = sporring.eq("spill_id", spillParam)
  }
  // One game and day: the check a game page makes for a result saved on another device.
  if (datoParam && /^\d{4}-\d{2}-\d{2}$/.test(datoParam)) {
    sporring = sporring.eq("dato", datoParam)
  }
  if (manedParam && erGyldigManed(manedParam)) {
    const { fra, til } = manedGrenser(manedParam)
    sporring = sporring.gte("dato", fra).lte("dato", til)
  }

  const { data, error } = await sporring
  if (error) {
    if (erDatabaseMangel(error)) {
      return jsonPrivat({ resultater: [], databaseKlar: false, ...DB_IKKE_KLAR })
    }
    return jsonPrivat(melding("Klarte ikke å hente historikken.", "Couldn't load your history."), 500)
  }

  return jsonPrivat({ resultater: data ?? [], databaseKlar: true })
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonPrivat(FEIL.opprinnelse, 403)
  const innlogget = await hentBruker()
  if (!innlogget) return jsonPrivat(FEIL.innlogget, 401)

  let kropp: unknown
  try {
    kropp = await readJson(request, 256_000)
  } catch {
    return jsonPrivat(FEIL.foresporsel, 400)
  }

  const tolket = lagreSkjema.safeParse(kropp)
  if (!tolket.success) return jsonPrivat(melding("Ugyldige resultatdata.", "Invalid result data."), 400)

  // Loaded here, not at the top: it pulls in every game's answers (about 26 MB of bundled data), and the GET that each
  // game page sends for "already played elsewhere" must not pay for that on a cold start.
  const { verifiserKlientResultat } = await import("@/features/spill/lib/server/klient-verifisering")
  let lagret = 0
  let vurdert = 0
  for (const o of tolket.data.oppforinger) {
    const res = verifiserKlientResultat(o.spillId, o.dato, o.tilstand, o.bevis, innlogget.user.id)
    if (!res) continue
    vurdert++
    const tidSek = klemTidSek(res.tidSek)
    const signatur = res.verifisert
      ? signerResultatRad({
          userId: innlogget.user.id,
          spillId: res.spillId,
          dato: res.dato,
          status: res.status,
          poeng: res.poeng,
          forsok: res.forsok,
          hintAntall: res.hintAntall,
          tidSek,
        })
      : null
    const { error } = await innlogget.supabase.from("spill_resultater").insert({
      user_id: innlogget.user.id,
      spill_id: res.spillId,
      dato: res.dato,
      status: res.status,
      etikett: res.etikett.slice(0, 60),
      poeng: res.poeng,
      forsok: res.forsok,
      hint_antall: res.hintAntall,
      tid_sek: tidSek,
      verifisert: res.verifisert,
      signatur,
      detaljer: res.detaljer,
    })
    if (!error) {
      lagret++
    } else if (erDatabaseMangel(error)) {
      return jsonPrivat({ lagret, totalt: vurdert, databaseKlar: false, ...DB_IKKE_KLAR }, 503)
    }
    // 23505 (already saved for this game + day) is expected and silently skipped.
  }

  return jsonPrivat({ lagret, totalt: vurdert, databaseKlar: true })
}
