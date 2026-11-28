"use client"

import { useState } from "react"
import { formaterDato } from "../lib/dag"
import type { Omrade as Land } from "../lib/geografi"
import { landEtterId } from "../lib/geografi-svar"
import { useDagligTilstand, type Resultat } from "../lib/lagring"
import { lyder } from "../lib/lyd"
import { spillSpor } from "../lib/resultat-klient"
import { delRadVerdier, GjetningsRadVerdier, LandVelger, styrke } from "./land-gjetting"
import { OmrissBonus } from "./omriss-bonus"
import { DelKnapp, Kort } from "./spill-ramme"

const FORSOK = 6

/** Marks an outline that is a territory rather than a state, so nobody looks among the countries only. */
export function TerritoriumMerke() {
  return (
    <span className="absolute top-3 left-3 rounded-full bg-amber-100 px-2.5 py-1 font-mono text-[11px] text-amber-900" title="Ikke et selvstendig land">
      Territorium
    </span>
  )
}

/** "Danmark" for Greenland: the state a territory belongs to, if any. */
export const tilhorerNavn = (o: Land) => (o.tilhorer ? landEtterId.get(o.tilhorer)?.navn : undefined)

type Gjetning = {
  id: string
  riktig: boolean
  avstandKm: number
  retningDeg: number
  naerhetPct: number
}

// v2: server-judged guesses with verified leaderboard receipts.
type Tilstand = { v: 2; gjetninger: Gjetning[]; fasitId?: string; resultat: Resultat }
const tom = (): Tilstand => ({ v: 2, gjetninger: [], resultat: { status: "pagar" } })

type Svar = Gjetning & { fasitId?: string }

export function Omriss({ dato, form, suveren }: { dato: string; form: string; suveren: boolean }) {
  const { verdi, lastet, oppdater } = useDagligTilstand<Tilstand>("omriss", dato, tom)
  const [melding, setMelding] = useState<string | null>(null)
  const [opptatt, setOpptatt] = useState(false)

  const gjettedeIder = verdi.gjetninger.map((g) => g.id)
  const ferdig = verdi.resultat.status !== "pagar"
  const fasit = verdi.fasitId ? landEtterId.get(verdi.fasitId) : undefined

  const gjett = async (l: Land) => {
    if (ferdig || opptatt) return
    if (gjettedeIder.includes(l.id)) {
      setMelding(`Du har allerede gjettet ${l.navn}.`)
      return
    }
    setMelding(null)
    setOpptatt(true)
    try {
      const svar = await spillSpor<Svar>("omriss", "/spill/api/omriss", { dato, gjett: l.id })
      if (svar.riktig) lyder.seier()
      else if (verdi.gjetninger.length + 1 >= FORSOK) lyder.feil()
      else lyder.naer(styrke(svar.naerhetPct))

      oppdater((t) => {
        if (t.resultat.status !== "pagar" || t.gjetninger.some((g) => g.id === svar.id)) return t
        const gjetninger: Gjetning[] = [
          ...t.gjetninger,
          {
            id: svar.id,
            riktig: svar.riktig,
            avstandKm: svar.avstandKm,
            retningDeg: svar.retningDeg,
            naerhetPct: svar.naerhetPct,
          },
        ]
        const n = gjetninger.length
        if (svar.riktig) {
          return {
            ...t,
            gjetninger,
            fasitId: svar.fasitId ?? svar.id,
            resultat: { status: "vunnet", etikett: `${n}/${FORSOK}`, poeng: FORSOK + 1 - n },
          }
        }
        if (n >= FORSOK) {
          return {
            ...t,
            gjetninger,
            fasitId: svar.fasitId,
            resultat: { status: "tapt", etikett: `X/${FORSOK}`, poeng: 0 },
          }
        }
        return { ...t, gjetninger }
      })
    } catch (err) {
      setMelding((err as Error).message)
    } finally {
      setOpptatt(false)
    }
  }

  if (!lastet) return <div key="laster" className="h-96 animate-pulse rounded-3xl bg-white/5" />

  const delTekst = [
    `Omriss · ${formaterDato(dato, "kort")} · ${verdi.resultat.status === "vunnet" ? verdi.gjetninger.length : "X"}/${FORSOK}`,
    ...verdi.gjetninger.map((g) => delRadVerdier(g.riktig, g.naerhetPct, g.retningDeg)),
    "thodh.com/spill/omriss",
  ].join("\n")

  return (
    <div className="flex flex-col gap-4">
      <Kort className="relative flex items-center justify-center p-6">
        <svg viewBox="0 0 200 200" className="h-56 w-56 sm:h-64 sm:w-64" role="img" aria-label="Omrisset av dagens land">
          <path d={form} className="fill-sky-400" />
        </svg>
        {suveren ? null : <TerritoriumMerke />}
      </Kort>

      {ferdig && fasit ? (
        <Kort className="px-6 py-6 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-neutral-400">
            {verdi.resultat.status === "vunnet" ? "Riktig!" : "Det var"}
          </p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-neutral-950">{fasit.navn}</p>
          <p className="mt-1 text-sm text-neutral-500">
            Hovedstad: {fasit.hovedstad}
            {tilhorerNavn(fasit) ? ` · tilhører ${tilhorerNavn(fasit)}` : ""}
          </p>
          <div className="mt-5 flex justify-center">
            <DelKnapp tekst={delTekst} />
          </div>
        </Kort>
      ) : (
        <LandVelger id="omriss-forslag" utelat={gjettedeIder} onVelg={(l) => void gjett(l)} deaktivert={opptatt || ferdig} />
      )}

      {melding ? (
        <p className="px-1 font-mono text-[11px] text-neutral-500" role="status">
          {melding}
        </p>
      ) : null}

      <ul className="flex flex-col gap-1.5">
        {verdi.gjetninger.map((g) => (
          <GjetningsRadVerdier
            key={g.id}
            navn={landEtterId.get(g.id)?.navn ?? g.id}
            riktig={g.riktig}
            avstandKm={g.avstandKm}
            retningDeg={g.retningDeg}
            naerhetPct={g.naerhetPct}
          />
        ))}
        {!ferdig
          ? Array.from({ length: FORSOK - verdi.gjetninger.length }, (_, i) => (
              <li key={i} className="h-11 rounded-xl border border-dashed border-neutral-200" />
            ))
          : null}
      </ul>

      {ferdig && fasit ? <OmrissBonus fasit={fasit} dato={dato} /> : null}
    </div>
  )
}
