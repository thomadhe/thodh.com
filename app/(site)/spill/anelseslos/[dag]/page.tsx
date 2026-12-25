import type { Metadata } from "next"
import { T } from "@/components/t"
import { Anelseslos } from "@/features/spill/components/anelseslos"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { forhandsbygdeDager } from "@/features/spill/lib/ruting"
import { antallOrd } from "@/features/spill/lib/server/anelseslos"
import { dagForSpillside } from "../../dag-for-side"

export const metadata: Metadata = {
  title: "Anelsesløs",
  description: "Finn dagens hemmelige engelske ord. Ordene rangeres etter hvor like de er i betydning.",
}

// One cached page per date. Players use /spill/anelseslos(?dato=…); Proxy rewrites it here (features/spill/lib/ruting.ts).
export function generateStaticParams() {
  return forhandsbygdeDager("anelseslos")
}

export default async function Page({ params }: PageProps<"/spill/anelseslos/[dag]">) {
  const { dato, iDag } = dagForSpillside("anelseslos", (await params).dag)
  const antall = antallOrd()
  return (
    <SpillRamme
      spillId="anelseslos"
      dato={dato}
      iDag={iDag}
      regler={
        <>
          <p>
            <T
              no="Grønt er veldig nært, gult nært, oransje lunkent og rødt langt unna. Bøyde former som «dogs» regnes som «dog». Et hint gir et ord omtrent dobbelt så nært som ditt beste, men da havner du nederst på dagens ledertavle, uten poeng. Ellers avgjør raskest tid."
              en="Green is very close, yellow close, orange lukewarm and red far off. Inflected forms like “dogs” count as “dog”. A hint gives a word about twice as close as your best, but using one puts you at the bottom of today's leaderboard with no points. Otherwise the fastest time wins."
            />
          </p>
          <p className="font-mono text-[11px] text-neutral-400">
            <T
              no={
                <>
                  Likhet beregnet med et ensemble av GloVe-ordvektorer (Pennington, Socher &amp; Manning 2014, PDDL 1.0),
                  mxbai-embed-large-v1 (Mixedbread, Apache 2.0) og Qwen3-Embedding-0.6B (Qwen-teamet, Alibaba, Apache 2.0).
                  Ordutvalg med WordNet 3.0, © 2006 Princeton University, og wordfreq (Robyn Speer, CC BY-SA 4.0).
                </>
              }
              en={
                <>
                  Similarity from an ensemble of GloVe word vectors (Pennington, Socher &amp; Manning 2014, PDDL 1.0),
                  mxbai-embed-large-v1 (Mixedbread, Apache 2.0) and Qwen3-Embedding-0.6B (the Qwen team, Alibaba, Apache 2.0).
                  Word list from WordNet 3.0, © 2006 Princeton University, and wordfreq (Robyn Speer, CC BY-SA 4.0).
                </>
              }
            />
          </p>
        </>
      }
    >
      <Anelseslos key={dato} dato={dato} antall={antall} />
    </SpillRamme>
  )
}
