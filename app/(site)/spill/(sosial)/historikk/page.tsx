import type { Metadata } from "next"
import { SpillHistorikk } from "@/features/spill/components/spill-historikk"

export const metadata: Metadata = {
  title: "Historikk · Daglige spill",
  description: "Se dine egne resultater, gjetninger, tider og hint i de daglige spillene.",
  robots: { index: false },
}

export default function Page() {
  return <SpillHistorikk />
}
