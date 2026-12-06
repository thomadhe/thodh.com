import type { Metadata } from "next"
import { T } from "@/components/t"
import { Millionaern } from "@/features/spill/components/millionaern"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { MILLIONAERN_VIDEO } from "@/features/spill/lib/millionaern"
import { forhandsbygdeDager } from "@/features/spill/lib/ruting"
import { erRepris } from "@/features/spill/lib/server/millionaern"
import { dagForSide } from "@/features/spill/lib/server/side"

export const metadata: Metadata = {
  title: "Millionærn",
  description: "Femten spørsmål om dagen, fra lett til svært vanskelig. Ett feil svar, og runden er over. Hvor langt kommer du?",
}

// One cached page per date. Players use /spill/millionaern(?dato=…); Proxy rewrites it here (features/spill/lib/ruting.ts).
// The page holds no questions: the first one comes from the server when the run starts, so no option order or
// later question is in the cached HTML.
export function generateStaticParams() {
  return forhandsbygdeDager("millionaern")
}

export default async function Page({ params }: PageProps<"/spill/millionaern/[dag]">) {
  const { dato, iDag } = dagForSide("millionaern", (await params).dag)
  return (
    <SpillRamme
      spillId="millionaern"
      dato={dato}
      iDag={iDag}
      regler={
        <>
          <p>
            <T
              no="Alle får de samme femten spørsmålene hver dag. Trykk på et svar og lås det med knappen (eller trykk på svaret en gang til). Er det feil, vises det riktige svaret, og du står igjen med beløpet på trinnet under."
              en="Everyone gets the same fifteen questions each day. Tap an answer and lock it in with the button (or tap the answer again). If it's wrong, the right answer is shown and you keep the amount on the step below."
            />
          </p>
          <p>
            <T
              no="Ingen hjelpemidler og ingen sikre trinn. På ledertavlen teller hvor mange trinn du klarte, og likt antall deler plassen. Kronene er på liksom."
              en="No lifelines and no safe steps. The leaderboard counts how many steps you climbed, and equal steps share the place. The kroner are pretend."
            />
          </p>
          <p>
            <T no="Tastatur: 1–4 eller A–D velger, Enter låser." en="Keyboard: 1–4 or A–D picks, Enter locks in." />
          </p>
          <p>
            <a href={MILLIONAERN_VIDEO} target="_blank" rel="noopener" className="font-medium text-neutral-900 underline">
              <T no="Se historien bak: hostemajoren, 2001 ↗" en="See the story behind it: the coughing major, 2001 ↗" />
            </a>
          </p>
        </>
      }
    >
      <Millionaern key={dato} dato={dato} repris={erRepris(dato)} />
    </SpillRamme>
  )
}
