import type { Metadata } from "next"
import { T } from "@/components/t"
import { LandQuiz } from "@/features/spill/components/land-quiz"
import { SpillRamme } from "@/features/spill/components/spill-ramme"

export const metadata: Metadata = {
  title: "Verdens Land",
  description: "Hvor mange av verdens 197 land klarer du å skrive på 15 minutter?",
}

export default function Page() {
  return (
    <SpillRamme
      spillId="verdens-land"
      bred
      regler={
        <p>
          <T
            no="Norske og engelske navn godtas. Små land vises som prikker. Dra og zoom i kartet."
            en="English and Norwegian names both count. Small countries show up as dots. Drag and zoom the map."
          />
        </p>
      }
    >
      <LandQuiz modus="land" />
    </SpillRamme>
  )
}