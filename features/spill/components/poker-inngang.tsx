"use client"

import { ArrowRight, Plus } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { erGyldigKode, lagKode, normaliserKode } from "../lib/duell/rom"
import { lyder } from "../lib/lyd"
import { POKER_MAKS, POKER_MIN } from "../lib/poker/spill"
import { PokerFigur } from "./poker-figur"
import { PokerRegler } from "./poker-regler"
import { SpilleKort } from "./poker-kort"
import "./stegern-bane.css"
import "./poker.css"

// The way in to Poker med venner, in the duels' retro studio look: a little felt stage, make a table, or join one
// with its code.

const FORDELER = [
  { tittel: "Ærlige kort", tekst: "Alle ved bordet bidrar til kortstokken, og serveren deler ut. Ingen kan sniktitte, dele på nytt eller velge bordkortene." },
  { tittel: "Levende pikselbord", tekst: "Figurene puster, blunker, svetter og skjærer grimaser helt tilfeldig, uavhengig av kortene." },
  { tittel: "Kveldens regnskap", tekst: "Maks én rebuy per spiller. Regnskapet viser stack, innkjøp og netto +/- hvis dere vil gjøre opp selv." },
]

export function PokerInngang() {
  const router = useRouter()
  const [kode, setKode] = useState("")
  const [feil, setFeil] = useState(false)

  const opprett = () => {
    lyder.velg()
    router.push(`/spill/poker/${lagKode()}`)
  }

  const bliMed = (e: React.FormEvent) => {
    e.preventDefault()
    const ren = normaliserKode(kode)
    if (!erGyldigKode(ren)) {
      setFeil(true)
      return
    }
    setFeil(false)
    router.push(`/spill/poker/${ren}`)
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 py-2 pb-16">
      <section className="px-panel px-hopp-inn overflow-hidden">
        {/* A slice of the table: felt, a rail, two players and the cards between them. */}
        <div className="poker-filt relative flex items-end justify-center gap-4 border-b-[3px] border-[#facc15]/60 px-4 pt-6 pb-4 sm:gap-6">
          <PokerFigur figur={{ kropp: 0, hode: 1, oyne: 1, ekstra: 1 }} sete={0} className="h-16 w-14" />
          <div className="flex items-center gap-1.5 pb-1">
            <SpilleKort kort={12} storrelse="md" />
            <SpilleKort kort={25} storrelse="md" fremhev />
          </div>
          <PokerFigur figur={{ kropp: 2, hode: 3, oyne: 0, ekstra: 2 }} sete={2} speil className="h-16 w-14" />
        </div>
        <div className="p-4 text-center sm:p-5">
          <h2 className="px-neon text-[26px] leading-tight sm:text-[32px]">Texas Hold&apos;em med venner</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] leading-6 text-[#c7d2fe]">
            Rask poker rundt et privat bord for {POKER_MIN}–{POKER_MAKS} spillere. Ingen betaling, bare sjetonger, egne pikselfigurer og kveldens
            regnskap. Er du logget inn, er bordet bare for vennene dine.
          </p>
          <button type="button" onClick={opprett} className="px-knapp px-knapp-rosa mt-5 w-full sm:w-auto">
            <Plus className="h-4 w-4" />
            Lag nytt pokerbord
          </button>
        </div>
      </section>

      <section className="px-panel p-4">
        <label htmlFor="poker-kode" className="px-etikett">
          Har du fått en bordkode?
        </label>
        <form onSubmit={bliMed} className="mt-2 flex gap-2">
          <input
            id="poker-kode"
            value={kode}
            onChange={(e) => {
              setKode(e.target.value.toUpperCase().slice(0, 4))
              setFeil(false)
            }}
            maxLength={4}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="KODE"
            aria-invalid={feil}
            className="px-felt h-[46px] w-full min-w-0 flex-1 px-3 font-[family-name:var(--font-etikett)] text-[20px] font-bold tracking-[0.22em] uppercase"
          />
          <button type="submit" className="px-knapp">
            Bli med
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
        {feil ? <p className="mt-2 text-[13px] font-medium text-[#fda4af]">Koden er fire bokstaver, uten vokaler.</p> : null}
      </section>

      <PokerRegler />

      <ul className="grid gap-2 sm:grid-cols-3">
        {FORDELER.map((f) => (
          <li key={f.tittel} className="px-panel px-panel-dempet p-3.5">
            <p className="px-skrift text-[16px] font-bold text-white">{f.tittel}</p>
            <p className="mt-1 text-[13px] leading-5 text-[#a5b4e8]">{f.tekst}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}
