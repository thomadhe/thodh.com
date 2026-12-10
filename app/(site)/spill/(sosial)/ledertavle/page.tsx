import type { Metadata } from "next"
import { SpillLedertavle } from "@/features/spill/components/spill-ledertavle"

export const metadata: Metadata = {
  title: "Ledertavle · Daglige spill",
  description: "Daglige og månedlige ledertavler med dagens seierherre – globalt, blant venner og i ligaer.",
  robots: { index: false },
}

export default function Page() {
  return <SpillLedertavle />
}
