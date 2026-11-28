"use client"

import { ArrowRight, KeyRound, Plus, Users } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { erGyldigKode, lagKode, normaliserKode } from "../lib/duell/rom"
import { POKER_MAKS, POKER_MIN } from "../lib/poker/spill"
import { PokerFigur } from "./poker-figur"
import { SpilleKort } from "./poker-kort"

export function PokerInngang() {
  const router = useRouter()
  const [kode, setKode] = useState("")
  const [feil, setFeil] = useState(false)

  const opprett = () => {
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
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 py-4 pb-16">
      {/* Hero felt preview with pixel characters & cards */}
      <section className="relative overflow-hidden rounded-[32px] border border-amber-300/20 bg-[radial-gradient(ellipse_at_top,#14533e_0%,#0c382a_55%,#0a1e18_100%)] p-6 text-center shadow-[0_18px_45px_rgba(0,0,0,0.45)] sm:p-8">
        <div className="flex items-end justify-center gap-3">
          <PokerFigur figur={{ kropp: 0, hode: 1, oyne: 1, ekstra: 1 }} sete={0} className="h-14 w-12" />
          <div className="flex items-center gap-1.5 pb-1">
            <SpilleKort kort={12} storrelse="sm" />
            <SpilleKort kort={25} storrelse="sm" fremhev />
          </div>
          <PokerFigur figur={{ kropp: 2, hode: 3, oyne: 0, ekstra: 2 }} sete={2} speil className="h-14 w-12" />
        </div>

        <h2 className="mt-4 text-2xl font-bold tracking-[-0.03em] text-white sm:text-3xl">Texas Hold&apos;em med venner</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-emerald-100/80">
          Rask, ren poker rundt et privat bord for {POKER_MIN}–{POKER_MAKS} spillere. Ingen betaling eller innlogging – bare sjetonger, egne
          piksel-karakterer og kveldens regnskap.
        </p>

        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={opprett}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 text-sm font-bold text-neutral-950 shadow-lg transition hover:bg-amber-300 sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            <span>Lag nytt pokerbord</span>
          </button>
        </div>
      </section>

      {/* Join by 4-letter room code */}
      <section className="rounded-3xl border border-white/[0.08] bg-[#1b1f1e] p-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-neutral-400">
          <KeyRound className="h-3.5 w-3.5 text-amber-300" />
          <span>Har du fått en bordkode?</span>
        </div>
        <form onSubmit={bliMed} className="mt-3 flex gap-2">
          <input
            value={kode}
            onChange={(e) => {
              setKode(e.target.value.toUpperCase().slice(0, 4))
              setFeil(false)
            }}
            maxLength={4}
            placeholder="F.eks. KRTB"
            aria-label="Bordkode"
            className="h-11 min-w-0 flex-1 rounded-2xl border border-white/10 bg-[#121514] px-4 font-mono text-base font-bold tracking-[0.2em] text-white uppercase outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-emerald-500 px-5 text-sm font-semibold text-neutral-950 transition hover:bg-emerald-400"
          >
            <span>Bli med</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
        {feil ? <p className="mt-2 text-xs text-rose-300">Skriv inn en gyldig 4-bokstavs bordkode.</p> : null}
      </section>

      {/* Quick highlights */}
      <ul className="grid gap-2.5 text-xs text-neutral-300 sm:grid-cols-3">
        <li className="rounded-2xl border border-white/[0.07] bg-[#1b1f1e] p-3.5">
          <p className="font-semibold text-white">Ærlige kort på serveren</p>
          <p className="mt-1 leading-5 text-neutral-400">Hver spiller får kun sine egne to hullkort. Ingen kan sniktitte i nettleseren.</p>
        </li>
        <li className="rounded-2xl border border-white/[0.07] bg-[#1b1f1e] p-3.5">
          <p className="font-semibold text-white">Levende piksel-bord</p>
          <p className="mt-1 leading-5 text-neutral-400">Karakterene puster, blunker, svetter og skjærer grimaser helt uavhengig av kortene.</p>
        </li>
        <li className="rounded-2xl border border-white/[0.07] bg-[#1b1f1e] p-3.5">
          <p className="flex items-center gap-1.5 font-semibold text-white">
            <Users className="h-3.5 w-3.5 text-amber-300" />
            Kveldens regnskap
          </p>
          <p className="mt-1 leading-5 text-neutral-400">Full oversikt over startstack, rebuys og netto +/- hvis dere vil gjøre opp selv.</p>
        </li>
      </ul>
    </div>
  )
}
