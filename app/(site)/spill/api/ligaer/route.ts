import type { PostgrestError } from "@supabase/supabase-js"
import { z } from "zod"
import { erGyldigVennekode, LIGA_NAVN_MAKS, LIGA_NAVN_MIN, normaliserVennekode, type Liga } from "@/features/spill/lib/sosial"
import { DB_IKKE_KLAR, erDatabaseMangel, FEIL, hentBruker, jsonPrivat, melding } from "@/features/spill/lib/server/sosial-api"
import { readJson, sameOrigin } from "@/lib/auth/validation"

const postSkjema = z.discriminatedUnion("handling", [
  z.object({ handling: z.literal("opprett"), navn: z.string().max(200) }),
  z.object({ handling: z.literal("bli-med"), kode: z.string().max(24) }),
])
const slettSkjema = z.object({ ligaId: z.string().uuid(), brukerId: z.string().uuid().optional() })

type RpcLigaRad = {
  liga_id: string
  navn: string
  kode: string
  eier_id: string
  bruker_id: string
  visningsnavn: string
}

/** Maps the RAISE hints from the league functions to a message in both languages. */
function ligaFeil(err: PostgrestError) {
  if (erDatabaseMangel(err)) return { status: 503, kropp: DB_IKKE_KLAR }
  switch (err.hint) {
    case "visningsnavn":
      return { status: 400, kropp: melding("Velg et visningsnavn først.", "Pick a display name first.") }
    case "navn":
      return {
        status: 400,
        kropp: melding(
          `Liganavnet må ha ${LIGA_NAVN_MIN}–${LIGA_NAVN_MAKS} tegn.`,
          `League names are ${LIGA_NAVN_MIN}–${LIGA_NAVN_MAKS} characters.`,
        ),
      }
    case "grense":
      return {
        status: 400,
        kropp: melding("Du er med i for mange ligaer. Forlat en først.", "You're in too many leagues. Leave one first."),
      }
    case "full":
      return { status: 409, kropp: melding("Ligaen er full (50 medlemmer).", "That league is full (50 members).") }
    default:
      return { status: 500, kropp: melding("Noe gikk galt med ligaen.", "Something went wrong with the league.") }
  }
}

export async function GET(request: Request) {
  const innlogget = await hentBruker()
  if (!innlogget) return jsonPrivat(melding("Logg inn for å se ligaene dine.", "Sign in to see your leagues."), 401)
  const { supabase, user } = innlogget

  // ?kode=XXXXXX previews a league from an invite link before joining.
  const kodeParam = new URL(request.url).searchParams.get("kode")
  if (kodeParam !== null) {
    const kode = normaliserVennekode(kodeParam)
    if (!erGyldigVennekode(kode)) return jsonPrivat(melding("Ligakoden må ha 6 gyldige tegn.", "League codes are 6 valid characters."), 400)
    const { data, error } = await supabase.rpc("spill_liga_forhandsvis", { p_kode: kode })
    if (error) {
      const f = ligaFeil(error)
      return jsonPrivat(f.kropp, f.status)
    }
    const rad = (Array.isArray(data) ? data[0] : undefined) as
      | { id: string; navn: string; antall: number; er_medlem: boolean }
      | undefined
    if (!rad) return jsonPrivat(melding("Fant ingen liga med den koden.", "No league has that code."), 404)
    return jsonPrivat({ liga: { id: rad.id, navn: rad.navn, antall: rad.antall, erMedlem: rad.er_medlem, kode } })
  }

  const { data, error } = await supabase.rpc("spill_mine_ligaer")
  if (error) {
    if (erDatabaseMangel(error)) return jsonPrivat({ ligaer: [], databaseKlar: false })
    return jsonPrivat(melding("Klarte ikke å hente ligaene.", "Couldn't load your leagues."), 500)
  }

  const ligaer = new Map<string, Liga>()
  for (const r of (data ?? []) as RpcLigaRad[]) {
    let liga = ligaer.get(r.liga_id)
    if (!liga) {
      liga = { id: r.liga_id, navn: r.navn, kode: r.kode, erEier: r.eier_id === user.id, medlemmer: [] }
      ligaer.set(r.liga_id, liga)
    }
    liga.medlemmer.push({
      brukerId: r.bruker_id,
      visningsnavn: r.visningsnavn,
      erEier: r.bruker_id === r.eier_id,
      erMeg: r.bruker_id === user.id,
    })
  }
  return jsonPrivat({ ligaer: [...ligaer.values()], databaseKlar: true })
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonPrivat(FEIL.opprinnelse, 403)
  const innlogget = await hentBruker()
  if (!innlogget) return jsonPrivat(FEIL.innlogget, 401)

  let kropp: unknown
  try {
    kropp = await readJson(request, 2048)
  } catch {
    return jsonPrivat(FEIL.foresporsel, 400)
  }
  const tolket = postSkjema.safeParse(kropp)
  if (!tolket.success) return jsonPrivat(FEIL.foresporsel, 400)

  if (tolket.data.handling === "opprett") {
    const navn = tolket.data.navn.replace(/\s+/g, " ").trim()
    if (navn.length < LIGA_NAVN_MIN || navn.length > LIGA_NAVN_MAKS || /[\x00-\x1f\x7f]/.test(navn)) {
      return jsonPrivat(ligaFeil({ hint: "navn" } as PostgrestError).kropp, 400)
    }
    const { data, error } = await innlogget.supabase.rpc("spill_liga_opprett", { p_navn: navn })
    if (error) {
      const f = ligaFeil(error)
      return jsonPrivat(f.kropp, f.status)
    }
    const rad = (Array.isArray(data) ? data[0] : undefined) as { id: string; navn: string; kode: string } | undefined
    if (!rad) return jsonPrivat(melding("Klarte ikke å opprette ligaen.", "Couldn't create the league."), 500)
    return jsonPrivat({ ok: true, ligaId: rad.id, navn: rad.navn, kode: rad.kode }, 201)
  }

  const kode = normaliserVennekode(tolket.data.kode)
  if (!erGyldigVennekode(kode)) return jsonPrivat(melding("Ligakoden må ha 6 gyldige tegn.", "League codes are 6 valid characters."), 400)
  const { data, error } = await innlogget.supabase.rpc("spill_liga_bli_med", { p_kode: kode })
  if (error) {
    const f = ligaFeil(error)
    return jsonPrivat(f.kropp, f.status)
  }
  const rad = (Array.isArray(data) ? data[0] : undefined) as { id: string; navn: string } | undefined
  if (!rad) return jsonPrivat(melding("Fant ingen liga med den koden.", "No league has that code."), 404)
  return jsonPrivat({ ok: true, ligaId: rad.id, navn: rad.navn })
}

/** Leave a league ({ ligaId }), or as its owner remove a member ({ ligaId, brukerId }). */
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return jsonPrivat(FEIL.opprinnelse, 403)
  const innlogget = await hentBruker()
  if (!innlogget) return jsonPrivat(FEIL.innlogget, 401)

  let kropp: unknown
  try {
    kropp = await readJson(request, 2048)
  } catch {
    return jsonPrivat(FEIL.foresporsel, 400)
  }
  const tolket = slettSkjema.safeParse(kropp)
  if (!tolket.success) return jsonPrivat(FEIL.foresporsel, 400)
  const { ligaId, brukerId } = tolket.data

  if (brukerId && brukerId !== innlogget.user.id) {
    const { data, error } = await innlogget.supabase.rpc("spill_liga_fjern_medlem", { p_liga: ligaId, p_bruker: brukerId })
    if (error) return jsonPrivat(melding("Klarte ikke å fjerne medlemmet.", "Couldn't remove the member."), 500)
    if (data !== true) return jsonPrivat(melding("Bare den som eier ligaen kan fjerne medlemmer.", "Only the league's owner can remove members."), 403)
    return jsonPrivat({ ok: true })
  }

  const { error } = await innlogget.supabase.rpc("spill_liga_forlat", { p_liga: ligaId })
  if (error) return jsonPrivat(melding("Klarte ikke å forlate ligaen.", "Couldn't leave the league."), 500)
  return jsonPrivat({ ok: true })
}
