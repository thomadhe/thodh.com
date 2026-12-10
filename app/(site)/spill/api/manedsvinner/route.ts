import { iDagOslo } from "@/features/spill/lib/dag"
import { lesFigur } from "@/features/spill/lib/duell/figur"
import { erGyldigManed, gjeldendeManed, manedGrenser, SEIERHERRE_SPILL, type ServerSpillId } from "@/features/spill/lib/sosial"
import { aggregerSeierherre, type RaTavleRad } from "@/features/spill/lib/server/ledertavle-logikk"
import { forrigeManed } from "@/features/spill/lib/manedsvinner"
import { harFastResultatNokkel } from "@/features/spill/lib/server/resultat-signatur"
import { hentBruker, jsonPrivat } from "@/features/spill/lib/server/sosial-api"
import { anonDb, type Db } from "@/lib/supabase/innlogget"

/**
 * The top three of a month's global overall board (last month by default), with their duel figures.
 * Finished months are open to everyone, logged in or not; the month still running (for a preview) needs a login.
 *
 * `?gjest=1` (sent by browsers without a session cookie) is the same podium without "you" in it. It never reads the
 * session, so the CDN may keep it for everyone: a finished month does not change.
 */
const OFFENTLIG = { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" }

type Vinner = { brukerId: string; plass: number; visningsnavn: string; poeng: number; dagsseiere: number; spilt: number; figur: ReturnType<typeof lesFigur> }

// A finished month's podium is the same for everyone, so an instance keeps it as long as the CDN does (one hour)
// instead of seven database calls and hundreds of signature checks per visit. Only `erMeg` differs per reader.
const FERDIG_TTL_MS = 3_600_000
const ferdigePaller = new Map<string, { tid: number; vinnere: Vinner[] }>()

async function hentPall(supabase: Db, maned: string, ferdig: boolean): Promise<Vinner[] | null> {
  const lagret = ferdig ? ferdigePaller.get(maned) : undefined
  if (lagret && Date.now() - lagret.tid < FERDIG_TTL_MS) return lagret.vinnere
  const { fra, til } = manedGrenser(maned)
  const svar = await Promise.all(
    SEIERHERRE_SPILL.map((id) =>
      (ferdig
        ? supabase.rpc("spill_manedsvinner_rader", { p_spill_id: id, p_maned: maned })
        : supabase.rpc("spill_ledertavle_rader", { p_spill_id: id, p_fra: fra, p_til: til, p_omfang: "global" })
      ).then((s) => ({ id, s })),
    ),
  )
  // An error is never cached.
  if (svar.some((x) => x.s.error)) return null

  const perSpill: Partial<Record<ServerSpillId, RaTavleRad[]>> = {}
  for (const { id, s } of svar) perSpill[id] = (s.data ?? []) as RaTavleRad[]
  const { rader } = aggregerSeierherre(perSpill, null, harFastResultatNokkel())
  const topp = rader.filter((r) => r.plass <= 3).slice(0, 5)

  const figurer = new Map<string, unknown>()
  if (topp.length) {
    const { data } = await supabase.rpc("spill_profil_figurer", { p_brukere: topp.map((r) => r.brukerId) })
    for (const r of (data ?? []) as { bruker_id: string; figur: unknown }[]) figurer.set(r.bruker_id, r.figur)
  }
  const vinnere = topp.map((r) => ({
    brukerId: r.brukerId,
    plass: r.plass,
    visningsnavn: r.visningsnavn,
    poeng: r.poeng,
    dagsseiere: r.dagsseiere,
    spilt: r.spilt,
    figur: lesFigur(figurer.get(r.brukerId)),
  }))
  if (ferdig) ferdigePaller.set(maned, { tid: Date.now(), vinnere })
  return vinnere
}

export async function GET(request: Request) {
  const sok = new URL(request.url).searchParams
  const gjest = sok.get("gjest") === "1"
  const innlogget = gjest ? null : await hentBruker()
  const iDag = iDagOslo()
  const param = sok.get("maned")
  const maned = param ?? forrigeManed(iDag)
  if (!erGyldigManed(maned) || maned > gjeldendeManed(iDag)) return jsonPrivat({ melding: "Ugyldig måned." }, 400)
  const ferdig = maned < gjeldendeManed(iDag)
  if (!ferdig && !innlogget) return jsonPrivat({ melding: "Logg inn for å se denne måneden." }, 401)

  const vinnere = await hentPall(innlogget?.supabase ?? anonDb(), maned, ferdig)
  if (!vinnere) return jsonPrivat({ maned, vinnere: [] })
  const meg = innlogget?.user.id ?? null
  const kropp = {
    maned,
    vinnere: vinnere.map(({ brukerId, plass, visningsnavn, poeng, dagsseiere, spilt, figur }) => ({
      plass,
      visningsnavn,
      erMeg: meg !== null && brukerId === meg,
      poeng,
      dagsseiere,
      spilt,
      figur,
    })),
  }
  return gjest && ferdig ? Response.json(kropp, { headers: OFFENTLIG }) : jsonPrivat(kropp)
}
