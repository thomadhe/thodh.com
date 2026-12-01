import type { Metadata } from "next"
import { T } from "@/components/t"
import { Soket } from "@/features/spill/components/soket"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { forhandsbygdeDager } from "@/features/spill/lib/ruting"
import { dagensSok } from "@/features/spill/lib/server/soket"
import { dagForSide } from "@/features/spill/lib/server/side"

export const metadata: Metadata = {
  title: "Søket",
  description: "Hva søker folk egentlig etter? Gjett ordet som fullfører søket.",
}

// One cached page per date. Players use /spill/soket(?dato=…); Proxy rewrites it here (features/spill/lib/ruting.ts).
export function generateStaticParams() {
  return forhandsbygdeDager("soket")
}

export default async function Page({ params }: PageProps<"/spill/soket/[dag]">) {
  const { dato, iDag } = dagForSide("soket", (await params).dag)
  const sok = dagensSok(dato)
  return (
    <SpillRamme
      spillId="soket"
      dato={dato}
      iDag={iDag}
      regler={
        <>
          <p>
            <T
              no="Grønn: riktig bokstav på riktig plass. Gul: bokstaven er med, men et annet sted. Seks forsøk."
              en="Green: right letter, right spot. Yellow: the letter is in the word, just somewhere else. Six tries."
            />
          </p>
          <p className="font-mono text-[11px] text-neutral-400">
            <T no="Søkene er skrevet for spillet, ikke hentet fra Google." en="The searches are written for the game, not taken from Google." />
          </p>
        </>
      }
    >
      {/* Both versions go to the page, never the answers; the client plays the reader's language. */}
      <Soket
        key={dato}
        dato={dato}
        prompt={sok.prompt}
        lengde={[...sok.svar].length}
        en={{ prompt: sok.en.prompt, lengde: [...sok.en.svar].length }}
      />
    </SpillRamme>
  )
}
