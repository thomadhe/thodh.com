import type { Metadata } from "next"
import { T } from "@/components/t"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { Stegern } from "@/features/spill/components/stegern"
import { stegernSkrift } from "@/features/spill/components/stegern-skrift"
import { forhandsbygdeDager } from "@/features/spill/lib/ruting"
import { bankVersjon, dagensSporsmal, dagensSporsmalEn, erRepris } from "@/features/spill/lib/server/stegern"
import { FINALE_FAKTOR, GJENTA_DM, hoppDm, meter, NIVAAER, SEKUNDER, type Nivaa } from "@/features/spill/lib/stegern"
import { dagForSpillside } from "../../dag-for-side"

export const metadata: Metadata = {
  title: "6/7-Stegern",
  description: "Sju spørsmål om dagen. Jo sjeldnere svar, jo lengre hopper Stegern.",
}

// One cached page per date. Players use /spill/67-stegern(?dato=…); Proxy rewrites it here (features/spill/lib/ruting.ts).
export function generateStaticParams() {
  return forhandsbygdeDager("67-stegern")
}

export default async function Page({ params }: PageProps<"/spill/67-stegern/[dag]">) {
  // Days to come throw before the bank is read; days before the game existed (spill.ts `start`) are a 404.
  const { dato, iDag } = dagForSpillside("67-stegern", (await params).dag)
  return (
    <SpillRamme
      spillId="67-stegern"
      dato={dato}
      iDag={iDag}
      klasse={`stegern-side ${stegernSkrift}`}
      regler={
        <>
          <p>
            <T
              no="Alt som passer, er riktig, men vanlige svar gir korte hopp og sjeldne svar lange. Hvert svar har et fast nivå i fasiten, og et svar som ikke passer, gir bare et lite hink:"
              en="Anything that fits is right, but common answers give short jumps and rare ones long jumps. Every answer has a fixed tier in the answer list, and an answer that doesn't fit only gives a little hop:"
            />
          </p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px]">
            {([1, 2, 3, 4, 5, 0] as Nivaa[]).map((n) => (
              <li key={n} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: NIVAAER[n].farge }} />
                <span className="text-neutral-900">
                  <T no={NIVAAER[n].navn} en={NIVAAER[n].en} />
                </span>
                <span>
                  <T no={meter(hoppDm(n))} en={meter(hoppDm(n), "en")} />
                </span>
              </li>
            ))}
          </ul>
          <p>
            <T
              no={`Spørsmål 6 spør hva du svarte på et av de fem første. Samme svar i en annen form teller (USA og Amerika), og små skrivefeil er greit. Var svaret ditt feil da, gjentar du det du skrev. Svarte du ingenting, hopper du med tomt felt (eller skriver «ingenting»). Husker du riktig, hopper Stegern ${meter(GJENTA_DM)} og finalen åpner. Den teller ${String(FINALE_FAKTOR).replace(".", ",")} ganger.`}
              en={`Question 6 asks what you answered on one of the first five. The same answer in another form counts (USA and America, or "eple" and "apple"), and small typos are fine. If your answer was wrong back then, repeat what you typed. If you left it blank, jump with an empty field (or type "nothing"). Remember it right and Stegern jumps ${meter(GJENTA_DM, "en")} and the final opens. It counts ${FINALE_FAKTOR} times.`}
            />
          </p>
          <p>
            <T
              no={`Store og små bokstaver, aksenter og små skrivefeil spiller ingen rolle. Er du bare et par bokstaver unna et svar mens du skriver, dukker det opp et forslag du kan trykke på eller velge med Tab. Med klokka på har du ${SEKUNDER} sekunder per spørsmål, og det som står i feltet når tida er ute, blir sendt.`}
              en={`Capitals, accents and small typos don't matter. If you're just a couple of letters off an answer while typing, a suggestion pops up that you can tap or pick with Tab. With the clock on you get ${SEKUNDER} seconds per question, and whatever is in the field when time runs out gets sent. Answers in English and Norwegian both count; in English it can be a little harder.`}
            />
          </p>
          <p className="font-mono text-[11px] text-neutral-400">
            <T
              no="Svarlistene bygger blant annet på stedsnavn fra Kartverket (CC BY 4.0), etternavn fra Statistisk sentralbyrå (CC BY 4.0), byer fra GeoNames (CC BY 4.0), veier fra Statens vegvesen (NLOD) og Wikidata (CC0)."
              en="The answer lists build on, among others, place names from Kartverket (CC BY 4.0), surnames from Statistics Norway (CC BY 4.0), towns from GeoNames (CC BY 4.0), roads from the Norwegian Public Roads Administration (NLOD) and Wikidata (CC0)."
            />
          </p>
        </>
      }
    >
      <Stegern
        key={dato}
        dato={dato}
        sporsmal={await dagensSporsmal(dato)}
        sporsmalEn={await dagensSporsmalEn(dato)}
        repris={erRepris(dato)}
        bankVersjon={await bankVersjon(dato)}
      />
    </SpillRamme>
  )
}
