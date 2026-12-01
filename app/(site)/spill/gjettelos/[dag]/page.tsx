import type { Metadata } from "next"
import { Gjettelos } from "@/features/spill/components/gjettelos"
import { GjettelosDuellInngang } from "@/features/spill/components/gjettelos-duell-inngang"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { T } from "@/components/t"
import { AARSTALL_REFERANSE, formaterPoeng, NULL_VED, poengFor } from "@/features/spill/lib/gjettelos"
import { forhandsbygdeDager } from "@/features/spill/lib/ruting"
import { dagensSporsmal, erRepris } from "@/features/spill/lib/server/gjettelos"
import { dagForSide } from "@/features/spill/lib/server/side"

export const metadata: Metadata = {
  title: "Gjetteløs",
  description: "Fem tallspørsmål om dagen. Gjett så nær du kan, og få opptil 100 poeng for hvert.",
}

const EKSEMPLER = [1.25, 1.5, 2, 5, 10, 30]

// One cached page per date. Players use /spill/gjettelos(?dato=…); Proxy rewrites it here (features/spill/lib/ruting.ts).
export function generateStaticParams() {
  return forhandsbygdeDager("gjettelos")
}

export default async function Page({ params }: PageProps<"/spill/gjettelos/[dag]">) {
  const { dato, iDag } = dagForSide("gjettelos", (await params).dag)
  // Days before the game existed (spill.ts `start`) never get here: Proxy sends them to today's page.
  return (
    <SpillRamme
      spillId="gjettelos"
      dato={dato}
      iDag={iDag}
      regler={
        <>
          <p>
            <T
              no={
                <>
                  Poengene avhenger av hvor mange ganger for høyt eller lavt du bommer, ikke av hvor mange enheter. Jo nærmere fasit, jo høyere
                  poengsum — opptil halvannen gang for høyt eller lavt gir grønt, og poengene flater ut mot null ved {NULL_VED} ganger. Én desimal.
                </>
              }
              en={
                <>
                  Points depend on how many times too high or too low you are, not on how many units you miss by. The closer to the answer, the
                  more points — up to one and a half times too high or low is still green, and the points fade to zero at {NULL_VED} times. One
                  decimal.
                </>
              }
            />
          </p>
          <table className="w-full text-left tabular-nums">
            <thead className="text-neutral-500">
              <tr>
                <th className="font-normal">
                  <T no="Bom" en="Off by" />
                </th>
                {EKSEMPLER.map((r) => (
                  <th key={r} className="font-normal">
                    <T no={r.toLocaleString("nb-NO")} en={r.toLocaleString("en-GB")} />×
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-neutral-900">
              <tr>
                <td className="text-neutral-500">
                  <T no="Poeng" en="Points" />
                </td>
                {EKSEMPLER.map((r) => (
                  <td key={r}>
                    <T no={formaterPoeng(poengFor(r, 1))} en={formaterPoeng(poengFor(r, 1), "en")} />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <p>
            <T
              no={
                <>
                  Dobbelt så mye og halvparten gir like mange poeng, og det spiller ingen rolle om svaret er 8 eller 8 milliarder. Ved {NULL_VED}{" "}
                  ganger for høyt eller lavt er det tomt.
                </>
              }
              en={
                <>
                  Double and half score the same, and it makes no difference whether the answer is 8 or 8 billion. At {NULL_VED} times too high or
                  low, you get nothing.
                </>
              }
            />
          </p>
          <p>
            <T
              no={
                <>
                  Årstall teller etter hvor lenge siden det var, regnet fra {AARSTALL_REFERANSE}, og skalaen er dobbelt så bratt. Å bomme med 10 år
                  på noe fra 1900-tallet koster omtrent like mye som å bomme med ett år på noe fra de siste årene.
                </>
              }
              en={
                <>
                  Years count by how long ago they were, measured from {AARSTALL_REFERANSE}, on a scale twice as steep. Missing by 10 years on
                  something from the 1900s costs about as much as missing by one year on something from the last few years.
                </>
              }
            />
          </p>
          <p>
            <T
              no="Skriv tallet, for eksempel «5 500 000». Sifrene grupperes mens du skriver. «5,5 mill.» og «2 mrd.» går også."
              en="Type the number, for example “5500000”. The digits are grouped as you type. “5.5 million”, “5,500,000” and “2bn” work too."
            />
          </p>
        </>
      }
    >
      <Gjettelos key={dato} dato={dato} sporsmal={dagensSporsmal(dato)} repris={erRepris(dato)} />
      <GjettelosDuellInngang />
    </SpillRamme>
  )
}
