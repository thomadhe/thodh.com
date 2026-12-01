import type { Metadata } from "next"
import { SpillLedertavle } from "@/features/spill/components/spill-ledertavle"
import { SpillSosialSide } from "@/features/spill/components/spill-sosial-ramme"
import { hentBruker } from "@/features/spill/lib/server/sosial-api"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Ledertavle · Daglige spill",
  description: "Daglige og månedlige ledertavler med dagens seierherre – både globalt og blant venner.",
  robots: { index: false },
}

export default async function Page() {
  const innlogget = await hentBruker()
  return (
    <SpillSosialSide
      aktiv="ledertavle"
      tittel="Ledertavle"
      tittelEn="Leaderboard"
      undertittel="Dagens seierherre og topplister per dag og måned – globalt og blant venner."
      undertittelEn="Today's champion and top lists by day and month — globally and among friends."
    >
      <SpillLedertavle innlogget={Boolean(innlogget)} />
    </SpillSosialSide>
  )
}
