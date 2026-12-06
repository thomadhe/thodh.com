import { iDagOslo } from "@/features/spill/lib/dag"
import { lesFigur } from "@/features/spill/lib/duell/figur"
import { erGyldigManed, gjeldendeManed, manedGrenser, SEIERHERRE_SPILL, type ServerSpillId } from "@/features/spill/lib/sosial"
import { aggregerSeierherre, type RaTavleRad } from "@/features/spill/lib/server/ledertavle-logikk"
import { forrigeManed } from "@/features/spill/lib/manedsvinner"
import { harFastResultatNokkel } from "@/features/spill/lib/server/resultat-signatur"
import { hentBruker, jsonPrivat } from "@/features/spill/lib/server/sosial-api"
import { createClient } from "@/lib/supabase/server"

/**
 * The top three of a month's global overall board (last month by default), with their duel figures.
 * Finished months are open to everyone, logged in or not; the month still running (for a preview) needs a login.
 */
export async function GET(request: Request) {
  const innlogget = await hentBruker()
  const iDag = iDagOslo()
  const param = new URL(request.url).searchParams.get("maned")
  const maned = param ?? forrigeManed(iDag)
  if (!erGyldigManed(maned) || maned > gjeldendeManed(iDag)) return jsonPrivat({ melding: "Ugyldig måned." }, 400)
  const ferdig = maned < gjeldendeManed(iDag)
  if (!ferdig && !innlogget) return jsonPrivat({ melding: "Logg inn for å se denne måneden." }, 401)

  const supabase = innlogget?.supabase ?? (await createClient())
  const { fra, til } = manedGrenser(maned)
  const svar = await Promise.all(
    SEIERHERRE_SPILL.map((id) =>
      (ferdig
        ? supabase.rpc("spill_manedsvinner_rader", { p_spill_id: id, p_maned: maned })
        : supabase.rpc("spill_ledertavle_rader", { p_spill_id: id, p_fra: fra, p_til: til, p_omfang: "global" })
      ).then((s) => ({ id, s })),
    ),
  )
  if (svar.some((x) => x.s.error)) return jsonPrivat({ maned, vinnere: [] })

  const perSpill: Partial<Record<ServerSpillId, RaTavleRad[]>> = {}
  for (const { id, s } of svar) perSpill[id] = (s.data ?? []) as RaTavleRad[]
  const { rader } = aggregerSeierherre(perSpill, innlogget?.user.id ?? null, harFastResultatNokkel())
  const topp = rader.filter((r) => r.plass <= 3).slice(0, 5)

  const figurer = new Map<string, unknown>()
  if (topp.length) {
    const { data } = await supabase.rpc("spill_profil_figurer", { p_brukere: topp.map((r) => r.brukerId) })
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
