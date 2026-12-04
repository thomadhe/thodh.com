import type { Metadata } from "next"
import { T } from "@/components/t"
import { Blinkern } from "@/features/spill/components/blinkern"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { LARSON_VIDEO } from "@/features/spill/lib/blinkern"

export const metadata: Metadata = {
  title: "Blinkern",
  description: "Stopp lyset på brettet, ta potten eller press lykken. Et gratis spill fra thodh på YouTube.",
}

export default function Page() {
  return (
    <SpillRamme
      spillId="blinkern"
      regler={
        <>
          <p>
            <T
              no="Kroner går i potten. Ruter med +1 gir ett snurr til. Gullrutene gir mest. Konk tømmer potten."
              en="Kroner go into the pot. Tiles marked +1 give another spin. The gold tiles pay the most. Bust empties the pot."
            />
          </p>
          <p>
            <T no="Tastatur: mellomrom eller Enter stopper lyset." en="Keyboard: Space or Enter stops the light." />
          </p>
          <p>
            <T no="Kronene er på liksom. Ingen ekte penger." en="The kroner are pretend. No real money." />
          </p>
          <p>
            <a href={LARSON_VIDEO} target="_blank" rel="noopener" className="font-medium text-neutral-900 underline">
              <T no="Se historien bak: Michael Larson, 1984 ↗" en="See the story behind it: Michael Larson, 1984 ↗" />
            </a>
          </p>
        </>
      }
    >
      <Blinkern />
    </SpillRamme>
  )
}
