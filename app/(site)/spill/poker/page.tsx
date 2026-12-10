import type { Metadata } from "next"
import { Tekst } from "@/components/sprak-knapp"
import { PokerInngang } from "@/features/spill/components/poker-inngang"
import { stegernSkrift } from "@/features/spill/components/stegern-skrift"
import { SpillRamme } from "@/features/spill/components/spill-ramme"

// Static: nothing here depends on the request (rooms and players load in the browser), so the page and its prefetch
// come from the CDN instead of a function call.

export const metadata: Metadata = {
  title: "Poker med venner",
  description: "Rask, ren Texas Hold'em rundt et privat pokerbord for 2–8 venner med pikselkarakterer og kveldens regnskap.",
}

export default function Page() {
  return (
    <SpillRamme
      spillId="poker"
      bred
      klasse={`px-side ${stegernSkrift} overflow-x-clip`}
      regler={
        <>
          <p>
            <Tekst
              no="Lag et privat bord og del romkoden (4 bokstaver) eller lenken med venner. 2–8 spillere per bord."
              en="Create a private table and share the 4-letter room code or link with friends. 2–8 players per table."
            />
          </p>
          <p>
            <Tekst
              no="Vanlig No-Limit Texas Hold'em med blind-struktur, sidepotter og automatisk showdown. Kortene deles ut kryptert på serveren så ingen kan jukse."
              en="Standard No-Limit Texas Hold'em with blinds, side pots, and automatic showdown. Cards are dealt server-side with cryptographic verification so nobody can cheat."
            />
          </p>
          <p>
            <Tekst
              no="Ingen betaling eller ekte penger — kun sjetonger og kveldens regnskap (+/-) så dere eventuelt kan gjøre opp dere imellom. Pikselkarakterenes grimaser, pust og svette er helt tilfeldige og har ingenting med kortene å gjøre."
              en="No payments or real money — just play chips and a session ledger (+/-) if you want to settle privately. Pixel character tells (sweat, sighs, grimaces) are purely random and unrelated to their cards."
            />
          </p>
        </>
      }
    >
      <PokerInngang />
    </SpillRamme>
  )
}
