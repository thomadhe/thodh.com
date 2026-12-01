import type { Metadata } from "next"
import { T } from "@/components/t"
import { HeksagonalJakt } from "@/features/spill/components/heksagonal-jakt"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { forhandsbygdeDager } from "@/features/spill/lib/ruting"
import { dagensJakt } from "@/features/spill/lib/server/heksagonal-jakt"
import { dagForSide } from "@/features/spill/lib/server/side"

export const metadata: Metadata = {
  title: "Heksagonal Jakt",
  description: "Sju steder om dagen. Finn sekskanten de ligger i.",
}

// One cached page per date. Players use /spill/heksagonal-jakt(?dato=…); Proxy rewrites it here (features/spill/lib/ruting.ts).
export function generateStaticParams() {
  return forhandsbygdeDager("heksagonal-jakt")
}

export default async function Page({ params }: PageProps<"/spill/heksagonal-jakt/[dag]">) {
  const { dato, iDag } = dagForSide("heksagonal-jakt", (await params).dag)
  return (
    <SpillRamme
      spillId="heksagonal-jakt"
      dato={dato}
      iDag={iDag}
      bred
      regler={
        <>
          <p>
            <T
              no="Zoom inn for mindre sekskanter og flere poeng (80–200). Tre forsøk per sted. Het er under 1,5 sekskanter unna, varm under 3 og lunken under 6, og tallet på et bom sier omtrent hvor mange sekskanter unna stedet er. Nesten gir litt poeng, og senere forsøk gir mindre. En by teller innen 10 km fra sentrum, og store steder teller der de når."
              en="Zoom in for smaller hexes and more points (80–200). Three guesses per place. Hot is under 1.5 hexes away, warm under 3 and lukewarm under 6, and the number on a miss says roughly how many hexes away the place is. Close still scores a little, and later guesses score less. A city counts within 10 km of its centre, and big places count wherever they reach."
            />
          </p>
          <p className="mt-2 text-xs">
            <T no="Kart fra" en="Map from" /> <a href="https://openfreemap.org" className="underline">OpenFreeMap</a> ·{" "}
            <a href="https://www.openmaptiles.org/" className="underline">© OpenMapTiles</a> · <T no="data fra" en="data from" />{" "}
            <a href="https://www.openstreetmap.org/copyright" className="underline">
              <T no="© OpenStreetMap-bidragsytere" en="© OpenStreetMap contributors" />
            </a>
          </p>
        </>
      }
    >
      <HeksagonalJakt key={dato} dato={dato} steder={dagensJakt(dato)} />
    </SpillRamme>
  )
}
