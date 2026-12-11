import { erGyldigManed, klemTidSek, manedGrenser, spillEtterId } from "@/features/spill/lib/sosial"
import type { SpillId } from "@/features/spill/lib/spill"
import { verifiserKlientResultat } from "@/features/spill/lib/server/klient-verifisering"
import { signerResultatRad } from "@/features/spill/lib/server/resultat-signatur"
import { DB_IKKE_KLAR, erDatabaseMangel, FEIL, hentBruker, jsonPrivat, melding } from "@/features/spill/lib/server/sosial-api"
import { readJson, sameOrigin } from "@/lib/foresporsel"
import { hvaSomHelst, liste, objekt, signert, tekst, valgfri } from "@/lib/sjekk"

const oppforingSkjema = objekt({
  spillId: (id: unknown): id is SpillId => typeof id === "string" && Boolean(spillEtterId(id)),
  dato: (d: unknown): d is string => tekst()(d) && /^\d{4}-\d{2}-\d{2}$/.test(d),
  tilstand: hvaSomHelst,
  bevis: signert,
  // The account this browser already saved the result to (`konto` from an earlier upload), if any.
  eier: valgfri(tekst(64)),
})

const lagreSkjema = objekt({ oppforinger: liste(oppforingSkjema, 40, 1) })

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

  if (!lagreSkjema(kropp)) return jsonPrivat(melding("Ugyldige resultatdata.", "Invalid result data."), 400)

  let lagret = 0
  let vurdert = 0
  for (const o of kropp.oppforinger) {
    // A result this browser saved to another account (a shared device) stays with that account.
    if (o.eier !== undefined && o.eier !== innlogget.user.id) continue
    const res = await verifiserKlientResultat(o.spillId, o.dato, o.tilstand, o.bevis, innlogget.user.id)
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

  // `konto` lets the browser remember whose results these are, so the next account on it does not get them.
  return jsonPrivat({ lagret, totalt: vurdert, databaseKlar: true, konto: innlogget.user.id })
}
