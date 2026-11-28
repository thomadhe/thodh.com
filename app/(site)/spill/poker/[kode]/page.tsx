import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Tekst } from "@/components/sprak-knapp"
import { PokerRom } from "@/features/spill/components/poker-rom"
import { stegernSkrift } from "@/features/spill/components/stegern-skrift"
import { SpillRamme } from "@/features/spill/components/spill-ramme"
import { erGyldigKode, normaliserKode } from "@/features/spill/lib/duell/rom"
import { utledVisningsnavn } from "@/features/spill/lib/moggern/duell"
import { hentBruker } from "@/features/spill/lib/server/sosial-api"
import { supabaseConfig } from "@/lib/supabase/config"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Bord · Poker med venner",
  description: "Privat Texas Hold'em-bord for 2–8 venner med pikselkarakterer og kveldens regnskap.",
  robots: { index: false },
}

export default async function Page({ params }: PageProps<"/spill/poker/[kode]">) {
  const kode = normaliserKode(decodeURIComponent((await params).kode))
  if (!erGyldigKode(kode)) notFound()

  let bruker: { id: string; visningsnavn: string } | null = null
  const innlogget = await hentBruker()
  if (innlogget) {
    let visningsnavn = utledVisningsnavn(innlogget.user)
    const { data: profil } = await innlogget.supabase
      .from("spill_profiler")
      .select("visningsnavn")
      .eq("user_id", innlogget.user.id)
      .maybeSingle()
    if (profil?.visningsnavn) visningsnavn = profil.visningsnavn
    bruker = { id: innlogget.user.id, visningsnavn }
  }
  const { url, key } = supabaseConfig()

  return (
    <SpillRamme
      spillId="poker"
      fullbredde
      klasse={`px-side ${stegernSkrift} overflow-x-clip`}
      regler={
        <>
          <p>
            <Tekst
              no="No-Limit Texas Hold'em for 2–8 venner. Del romkoden eller lenken for å invitere flere til bordet."
              en="No-Limit Texas Hold'em for 2–8 friends. Share the room code or link to invite more players to the table."
            />
          </p>
          <p>
            <Tekst
              no="Hurtigtaster når det er din tur: F for kast, C for pass/syn. Bruk «Skjul kort» hvis dere sitter i samme rom."
              en="Keyboard shortcuts on your turn: F to fold, C to check/call. Toggle Hide cards if you are sitting in the same room."
            />
          </p>
          <p>
            <Tekst
              no="Pikselkarakterene puster, blunker og svetter litt tilfeldig i ny og ne — helt uavhengig av hvilke kort de har."
              en="Pixel characters randomly breathe, blink, and sweat occasionally — completely unrelated to the cards they hold."
            />
          </p>
        </>
      }
    >
      <PokerRom kode={kode} bruker={bruker} supabaseUrl={url} supabaseNokkel={key} />
    </SpillRamme>
  )
}
