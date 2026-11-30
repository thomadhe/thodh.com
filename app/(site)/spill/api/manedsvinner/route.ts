import { iDagOslo } from "@/features/spill/lib/dag"
import { lesFigur } from "@/features/spill/lib/duell/figur"
import { erGyldigManed, gjeldendeManed, manedGrenser, TAVLE_SPILL, type ServerSpillId } from "@/features/spill/lib/sosial"
import { aggregerSeierherre, type RaTavleRad } from "@/features/spill/lib/server/ledertavle-logikk"
import { forrigeManed } from "@/features/spill/lib/manedsvinner"
import { harFastResultatNokkel } from "@/features/spill/lib/server/resultat-signatur"
import { hentBruker, jsonPrivat } from "@/features/spill/lib/server/sosial-api"

/** The top three of a month's global overall board (last month by default), with their duel figures. */
export async function GET(request: Request) {
  const innlogget = await hentBruker()
  if (!innlogget) return jsonPrivat({ melding: "Logg inn for å se månedens vinner." }, 401)

  const iDag = iDagOslo()
  const param = new URL(request.url).searchParams.get("maned")
  const maned = param ?? forrigeManed(iDag)
  if (!erGyldigManed(maned) || maned > gjeldendeManed(iDag)) return jsonPrivat({ melding: "Ugyldig måned." }, 400)
  const { fra, til } = manedGrenser(maned)

  const svar = await Promise.all(
    TAVLE_SPILL.map((id) =>
      innlogget.supabase
        .rpc("spill_ledertavle_rader", { p_spill_id: id, p_fra: fra, p_til: til, p_omfang: "global" })
        .then((s) => ({ id, s })),
    ),
  )
  if (svar.some((x) => x.s.error)) return jsonPrivat({ maned, vinnere: [] })

  const perSpill: Partial<Record<ServerSpillId, RaTavleRad[]>> = {}
  for (const { id, s } of svar) perSpill[id] = (s.data ?? []) as RaTavleRad[]
  const { rader } = aggregerSeierherre(perSpill, innlogget.user.id, harFastResultatNokkel())
  const topp = rader.filter((r) => r.plass <= 3).slice(0, 5)

  const figurer = new Map<string, unknown>()
  if (topp.length) {
    const { data } = await innlogget.supabase.rpc("spill_profil_figurer", { p_brukere: topp.map((r) => r.brukerId) })
    for (const r of (data ?? []) as { bruker_id: string; figur: unknown }[]) figurer.set(r.bruker_id, r.figur)
  }

  return jsonPrivat({
    maned,
    vinnere: topp.map((r) => ({
      plass: r.plass,
      visningsnavn: r.visningsnavn,
      erMeg: r.erMeg,
      poeng: r.poeng,
      dagsseiere: r.dagsseiere,
      spilt: r.spilt,
      figur: lesFigur(figurer.get(r.brukerId)),
    })),
  })
}
