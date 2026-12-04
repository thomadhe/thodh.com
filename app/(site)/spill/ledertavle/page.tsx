import type { Metadata } from "next"
import { SpillLedertavle } from "@/features/spill/components/spill-ledertavle"
import { SpillSosialSide } from "@/features/spill/components/spill-sosial-ramme"
import { erGyldigVennekode, normaliserVennekode } from "@/features/spill/lib/sosial"
import { hentBruker } from "@/features/spill/lib/server/sosial-api"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Ledertavle · Daglige spill",
  description: "Daglige og månedlige ledertavler med dagens seierherre – globalt, blant venner og i ligaer.",
  robots: { index: false },
}

export default async function Page({ searchParams }: PageProps<"/spill/ledertavle">) {
  const [innlogget, sp] = await Promise.all([hentBruker(), searchParams])
  // ?liga=CODE comes from a league invite link.
  const ligaKode = typeof sp.liga === "string" ? normaliserVennekode(sp.liga) : ""
  return (
    <SpillSosialSide
      aktiv="ledertavle"
      tittel="Ledertavle"
      tittelEn="Leaderboard"
      undertittel="Dagens seierherre og topplister per dag og måned – globalt, blant venner og i ligaer."
      undertittelEn="Today's champion and top lists by day and month — globally, among friends and in leagues."
    >
      <SpillLedertavle innlogget={Boolean(innlogget)} startLigaKode={erGyldigVennekode(ligaKode) ? ligaKode : undefined} />
    </SpillSosialSide>
  )
}
