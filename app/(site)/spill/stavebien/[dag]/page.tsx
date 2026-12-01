import type { Metadata } from "next"
import lydfiler from "@/features/spill/data/stavebien/lyd.json"
import { T } from "@/components/t"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { Stavebien, type StaveOrd } from "@/features/spill/components/stavebien"
import { forhandsbygdeDager } from "@/features/spill/lib/ruting"
import { dagensStavebien } from "@/features/spill/lib/stavebien"
import { LYD_DELER, LYD_MAPPE, lydId, type LydDel } from "@/features/spill/lib/stavebien-lyd"
import { dagForSide } from "@/features/spill/lib/server/side"

export const metadata: Metadata = {
  title: "Stavebien",
  description: "Hør ordet og stav det riktig. Fem ord som blir stadig vanskeligere – nye hver dag.",
}

const finnes = new Set<string>(lydfiler)

/** Attaches the recorded clips that exist for each word; missing ones fall back to the browser voice. */
function medLyd(dato: string): StaveOrd[] {
  return dagensStavebien(dato).map((o) => {
    const lyd: Partial<Record<LydDel, string>> = {}
    for (const [del, kode] of Object.entries(LYD_DELER) as [LydDel, string][]) {
      const fil = `${lydId(o.word)}-${kode}.mp3`
      if (finnes.has(fil)) lyd[del] = `${LYD_MAPPE}/${fil}`
    }
    return { ...o, lyd }
  })
}

// One cached page per date. Players use /spill/stavebien(?dato=…); Proxy rewrites it here (features/spill/lib/ruting.ts).
export function generateStaticParams() {
  return forhandsbygdeDager("stavebien")
}

export default async function Page({ params }: PageProps<"/spill/stavebien/[dag]">) {
  const { dato, iDag } = dagForSide("stavebien", (await params).dag)
  return (
    <SpillRamme
      spillId="stavebien"
      dato={dato}
      iDag={iDag}
      regler={
        <p>
          <T no="Definisjon og eksempel er lov å bruke. Britisk staving godtas." en="Definitions and examples are allowed. British spelling counts." />
        </p>
      }
    >
      <Stavebien key={dato} dato={dato} ord={medLyd(dato)} />
    </SpillRamme>
  )
}
