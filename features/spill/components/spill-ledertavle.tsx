"use client"

import { ChevronLeft, ChevronRight, CircleHelp, Crown, Globe, Info, Users } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { iDagOslo, leggTilDager } from "../lib/dag"
import {
  flyttManed,
  formaterManed,
  formaterTavleDato,
  formaterTidSek,
  FORSTE_DATO,
  FORSTE_MANED,
  gjeldendeManed,
  metrikkEtikett,
  spillEtterId,
  TAVLE_META,
  TAVLE_SPILL,
  type ProfilInfo,
  type SpillVinnerKort,
  type TavleMetrikk,
  type TavleOmfang,
  type TavleOppforing,
  type TavlePeriode,
  type TavleValg,
  type TotaltOppforing,
} from "../lib/sosial"
import { LoggInnKort, VisningsnavnSkjema } from "./spill-sosial-ramme"

const MEDALJE = ["🥇", "🥈", "🥉"]
const PLASS_POENG: Record<number, number> = { 1: 4, 2: 2, 3: 1 }

type VisningValg = TavleValg | "poengsystem"

function formaterVinnerNavn(navn: string[]): string {
  if (navn.length <= 1) return navn[0] ?? ""
  if (navn.length === 2) return `${navn[0]} og ${navn[1]}`
  return `${navn.slice(0, -1).join(", ")} og ${navn[navn.length - 1]}`
}

function PoengsystemSlide() {
  const spillRegler: { id: (typeof TAVLE_SPILL)[number]; tekst: string }[] = [
    { id: "anelseslos", tekst: "Raskest tid avgjør (antall gjett vises ved siden av). Bruk av hint disker deg fra dagens ledertavle." },
    { id: "67-stegern", tekst: "Lengste totale hopplengde i meter." },
    { id: "gjettelos", tekst: "Høyest samlet poengsum på de fem spørsmålene (opptil 500 p)." },
    { id: "omriss", tekst: "Færrest forsøk på å finne dagens land (raskest tid skiller ved likt antall forsøk)." },
    { id: "mer-eller-mindre", tekst: "Flest riktige av 25 runder." },
  ]

  return (
    <section className="flex flex-col gap-5 rounded-[28px] border border-white/[0.07] bg-[#26282c] p-5 sm:p-7">
      <div>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">Poengsystem</p>
        <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-neutral-50">Slik kåres dagens og månedens seierherre</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-300">
          Hver dag gir hvert av de fem hovedspillene plasseringspoeng til topp 3. Poengene legges sammen til{" "}
          <span className="font-medium text-neutral-100">Totalt</span> for dagen – og alle dagene i kalendermåneden summeres til{" "}
          <span className="font-medium text-neutral-100">Månedens seierherre</span>.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { medalje: "🥇", plass: "1. plass", poeng: "+4 p", fremhev: true },
          { medalje: "🥈", plass: "2. plass", poeng: "+2 p", fremhev: false },
          { medalje: "🥉", plass: "3. plass", poeng: "+1 p", fremhev: false },
          { medalje: "4.+", plass: "4. plass og ned", poeng: "0 p", fremhev: false },
        ].map((k) => (
          <div
            key={k.plass}
            className={`rounded-2xl border p-3.5 text-center ${
              k.fremhev ? "border-amber-400/35 bg-amber-500/[0.12]" : "border-white/[0.07] bg-[#18191b]"
            }`}
          >
            <p className="text-xl leading-none">{k.medalje}</p>
            <p className="mt-2 text-xs font-medium text-neutral-300">{k.plass}</p>
            <p className={`mt-1 font-mono text-lg font-bold tabular-nums ${k.fremhev ? "text-amber-200" : "text-neutral-100"}`}>
              {k.poeng}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-white/[0.07] bg-[#18191b] p-4 text-xs leading-6 text-neutral-300">
        <p className="font-semibold text-neutral-100">Dynamiske poeng gjennom dagen</p>
        <p className="mt-1">
          Poengene regnes på nytt hver gang noen fullfører. Ligger du på 1.-plass med <span className="font-mono text-amber-200">4 p</span> om
          morgenen og noen slår resultatet ditt senere på dagen, flyttes du automatisk ned til 2.-plass (<span className="font-mono">2 p</span>).
          Ved likt resultat deles plassen – for eksempel får to delte 1.-plasser <span className="font-mono">4 p</span> hver, og neste plass blir 3.-plass (<span className="font-mono">1 p</span>).
        </p>
        <p className="mt-2 text-neutral-400">
          <span className="font-medium text-neutral-200">Global</span> regner plassering blant alle spillere, mens{" "}
          <span className="font-medium text-neutral-200">Venner</span> regner plassering bare blant deg og vennene dine.
        </p>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-400">Hva som avgjør i hvert spill</h3>
        <ul className="mt-2.5 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#18191b]">
          {spillRegler.map((r) => {
            const info = spillEtterId(r.id)
            return (
              <li key={r.id} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-3">
                <span className="w-36 shrink-0 text-xs font-semibold text-neutral-100">{info?.navn ?? r.id}</span>
                <span className="text-xs leading-5 text-neutral-400">{r.tekst}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

export function SpillLedertavle({ innlogget }: { innlogget: boolean }) {
  const iDag = iDagOslo()
  const denneManeden = gjeldendeManed(iDag)
  const [valg, setValg] = useState<VisningValg>("totalt")
  const [periode, setPeriode] = useState<TavlePeriode>("dag")
  const [omfang, setOmfang] = useState<TavleOmfang>("global")
  const [dato, setDato] = useState<string>(iDag)
  const [maned, setManed] = useState<string>(denneManeden)
  const [metrikk, setMetrikk] = useState<TavleMetrikk>(TAVLE_META.anelseslos.dagStandard)

  const [totaltRader, setTotaltRader] = useState<TotaltOppforing[]>([])
  const [spillVinnere, setSpillVinnere] = useState<SpillVinnerKort[]>([])
  const [spillRader, setSpillRader] = useState<TavleOppforing[]>([])
  const [harVisningsnavn, setHarVisningsnavn] = useState(true)
  const [profil, setProfil] = useState<ProfilInfo | null>(null)
  const [laster, setLaster] = useState(innlogget)
  const [feil, setFeil] = useState<string | null>(null)
  const [oppdaterNokkel, setOppdaterNokkel] = useState(0)

  const velgSpill = (ny: VisningValg) => {
    setValg(ny)
    if (ny !== "totalt" && ny !== "poengsystem") {
      const meta = TAVLE_META[ny]
      const tillatte = periode === "dag" ? meta.dagMetrikker : meta.metrikker
      if (!(tillatte as readonly string[]).includes(metrikk)) {
        setMetrikk(periode === "dag" ? meta.dagStandard : meta.standard)
      }
    }
  }

  const velgPeriode = (ny: TavlePeriode) => {
    setPeriode(ny)
    if (valg !== "totalt" && valg !== "poengsystem") {
      const meta = TAVLE_META[valg]
      const tillatte = ny === "dag" ? meta.dagMetrikker : meta.metrikker
      if (!(tillatte as readonly string[]).includes(metrikk)) {
        setMetrikk(ny === "dag" ? meta.dagStandard : meta.standard)
      }
    }
  }

  const hent = useCallback(() => setOppdaterNokkel((n) => n + 1), [])

  useEffect(() => {
    if (!innlogget || valg === "poengsystem") return
    let aktiv = true
    const qs = new URLSearchParams({
      spill: valg,
      periode,
      omfang,
      ...(periode === "dag" ? { dato } : { maned }),
      ...(valg !== "totalt" ? { metrikk } : {}),
    })
    void fetch(`/spill/api/ledertavle?${qs.toString()}`, { cache: "no-store" })
      .then(async (svar) => {
        const d = (await svar.json().catch(() => ({}))) as {
          modus?: "totalt" | "spill"
          rader?: TotaltOppforing[] | TavleOppforing[]
          spillVinnere?: SpillVinnerKort[]
          harVisningsnavn?: boolean
          melding?: string
        }
        if (!aktiv) return
        if (!svar.ok) {
          setFeil(d.melding ?? "Klarte ikke å hente ledertavlen.")
          setTotaltRader([])
          setSpillVinnere([])
          setSpillRader([])
          return
        }
        setFeil(d.melding ?? null)
        if (d.modus === "totalt" || valg === "totalt") {
          setTotaltRader((d.rader ?? []) as TotaltOppforing[])
          setSpillVinnere(d.spillVinnere ?? [])
          setSpillRader([])
        } else {
          setSpillRader((d.rader ?? []) as TavleOppforing[])
          setTotaltRader([])
          setSpillVinnere([])
        }
        setHarVisningsnavn(d.harVisningsnavn !== false)
      })
      .catch(() => {
        if (aktiv) setFeil("Nettverksfeil ved henting av ledertavle.")
      })
      .finally(() => {
        if (aktiv) setLaster(false)
      })
    return () => {
      aktiv = false
    }
  }, [innlogget, valg, periode, dato, maned, omfang, metrikk, oppdaterNokkel])

  if (!innlogget) {
    return (
      <LoggInnKort
        neste="/spill/ledertavle"
        tittel="Logg inn for å se ledertavlen"
        tekst="Se dagens seierherre og sammenlign resultater med venner eller alle spillere – både per dag og per måned. E-postadressen din vises aldri."
      />
    )
  }

  const erPoengsystem = valg === "poengsystem"
  const erTotalt = valg === "totalt"
  const erDag = periode === "dag"
  const erAktivPeriode = erDag ? dato === iDag : maned === denneManeden
  const meta = erTotalt || erPoengsystem ? null : TAVLE_META[valg]
  const synligeMetrikker = meta ? (erDag ? meta.dagMetrikker : meta.metrikker) : []
  const visDagPoeng = !erTotalt && !erPoengsystem && erDag && meta !== null && metrikk === meta.dagStandard

  const vinnereTotalt = totaltRader.filter((r) => r.plass === 1)
  const vinnereSpill = spillRader.filter((r) => r.plass === 1)
  const harVinner = erTotalt ? vinnereTotalt.length > 0 : !erPoengsystem && vinnereSpill.length > 0
  const erDeltSeier = erTotalt ? vinnereTotalt.length > 1 : vinnereSpill.length > 1

  const kroneTittel = erDag
    ? erAktivPeriode
      ? erDeltSeier
        ? "Delt ledelse i dag"
        : "Leder i dag"
      : erDeltSeier
        ? "Delte seierherrer"
        : "Dagens seierherre"
    : erAktivPeriode
      ? erDeltSeier
        ? "Delt ledelse denne måneden"
        : "Leder denne måneden"
      : erDeltSeier
        ? "Månedens seierherrer"
        : "Månedens seierherre"

  const spillVinnerKart = new Map(spillVinnere.map((s) => [s.spillId, s]))

  return (
    <div className="flex flex-col gap-5">
      {!harVisningsnavn ? (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
          <h2 className="text-sm font-semibold text-amber-100">Velg et offentlig visningsnavn</h2>
          <p className="mt-1 text-xs leading-5 text-amber-200/80">
            For å synes på ledertavlen må du velge et visningsnavn. E-postadressen din vises aldri til andre.
          </p>
          <div className="mt-3">
            <VisningsnavnSkjema
              profil={profil}
              visKode={false}
              onLagret={(p) => {
                setProfil(p)
                setHarVisningsnavn(true)
                void hent()
              }}
            />
          </div>
        </section>
      ) : null}

      {/* Overall + Game selector + Poengsystem tab */}
      <section className="flex flex-wrap items-center gap-1.5" aria-label="Velg visning">
        <button
          type="button"
          onClick={() => velgSpill("totalt")}
          aria-pressed={erTotalt}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
            erTotalt
              ? "border-amber-300/60 bg-amber-400 text-[#18191b]"
              : "border-amber-400/25 bg-amber-500/10 text-amber-200 hover:border-amber-300/50 hover:text-amber-100"
          }`}
        >
          <Crown className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Totalt</span>
        </button>
        {TAVLE_SPILL.map((id) => {
          const info = spillEtterId(id)
          const valgt = id === valg
          return (
            <button
              key={id}
              type="button"
              onClick={() => velgSpill(id)}
              aria-pressed={valgt}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                valgt
                  ? "border-white/30 bg-neutral-100 text-[#18191b]"
                  : "border-white/10 bg-[#26282c] text-neutral-300 hover:border-white/25 hover:text-white"
              }`}
            >
              {info?.navn ?? id}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => velgSpill("poengsystem")}
          aria-pressed={erPoengsystem}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition sm:ml-auto ${
            erPoengsystem
              ? "border-white/30 bg-neutral-100 text-[#18191b]"
              : "border-white/10 bg-white/[0.04] text-neutral-400 hover:border-white/25 hover:text-white"
          }`}
        >
          <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Poengsystem</span>
        </button>
      </section>

      {erPoengsystem ? (
        <PoengsystemSlide />
      ) : (
        <>
          {/* Scope, period, date/month switcher, and metric tabs */}
          <section className="flex flex-col gap-3 rounded-[28px] border border-white/[0.07] bg-[#26282c] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-full border border-white/10 bg-[#18191b] p-1">
                  <button
                    type="button"
                    onClick={() => setOmfang("global")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      omfang === "global" ? "bg-neutral-100 text-[#18191b]" : "text-neutral-300 hover:text-white"
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Global
                  </button>
                  <button
                    type="button"
                    onClick={() => setOmfang("venner")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      omfang === "venner" ? "bg-neutral-100 text-[#18191b]" : "text-neutral-300 hover:text-white"
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Venner
                  </button>
                </div>

                <div className="inline-flex rounded-full border border-white/10 bg-[#18191b] p-1">
                  <button
                    type="button"
                    onClick={() => velgPeriode("dag")}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      erDag ? "bg-neutral-100 text-[#18191b]" : "text-neutral-300 hover:text-white"
                    }`}
                  >
                    Per dag
                  </button>
                  <button
                    type="button"
                    onClick={() => velgPeriode("maned")}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      !erDag ? "bg-neutral-100 text-[#18191b]" : "text-neutral-300 hover:text-white"
                    }`}
                  >
                    Måned
                  </button>
                </div>
              </div>

              {erDag ? (
                <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#18191b] px-1.5 py-1">
                  <button
                    type="button"
                    disabled={dato <= FORSTE_DATO}
                    onClick={() => setDato((d) => leggTilDager(d, -1))}
                    className="rounded-full p-1.5 text-neutral-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                    aria-label="Forrige dag"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-32 text-center text-xs font-semibold text-neutral-100">{formaterTavleDato(dato, iDag)}</span>
                  <button
                    type="button"
                    disabled={dato >= iDag}
                    onClick={() => setDato((d) => leggTilDager(d, 1))}
                    className="rounded-full p-1.5 text-neutral-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                    aria-label="Neste dag"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#18191b] px-1.5 py-1">
                  <button
                    type="button"
                    disabled={maned <= FORSTE_MANED}
                    onClick={() => setManed((m) => flyttManed(m, -1))}
                    className="rounded-full p-1.5 text-neutral-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                    aria-label="Forrige måned"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-32 text-center text-xs font-semibold text-neutral-100">{formaterManed(maned)}</span>
                  <button
                    type="button"
                    disabled={maned >= denneManeden}
                    onClick={() => setManed((m) => flyttManed(m, 1))}
                    className="rounded-full p-1.5 text-neutral-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                    aria-label="Neste måned"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {!erTotalt && synligeMetrikker.length > 1 ? (
              <div className="flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3" role="tablist" aria-label="Rangering">
                {synligeMetrikker.map((m) => {
                  const valgt = m === metrikk
                  return (
                    <button
                      key={m}
                      type="button"
                      role="tab"
                      aria-selected={valgt}
                      onClick={() => setMetrikk(m)}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                        valgt ? "bg-white/15 text-white" : "text-neutral-400 hover:bg-white/[0.06] hover:text-neutral-200"
                      }`}
                    >
                      {metrikkEtikett(valg, m, periode)}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </section>

          {feil ? (
            <p className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">{feil}</p>
          ) : null}

          {/* Champion banner ("Dagens seierherre" / "Leder i dag") */}
          {!laster && harVinner ? (
            <section className="relative overflow-hidden rounded-[28px] border border-amber-400/30 bg-gradient-to-br from-amber-500/[0.16] via-[#26282c] to-[#26282c] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-300/30 bg-amber-400/15 text-amber-300">
                    <Crown className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">
                      {kroneTittel}
                      {!erTotalt ? ` · ${spillEtterId(valg)?.navn ?? valg}` : ""}
                    </p>
                    <p className="mt-0.5 text-xl font-bold tracking-[-0.02em] text-neutral-50 sm:text-2xl">
                      {erTotalt
                        ? formaterVinnerNavn(vinnereTotalt.map((v) => v.visningsnavn))
                        : formaterVinnerNavn(vinnereSpill.map((v) => v.visningsnavn))}
                    </p>
                  </div>
                </div>

                {erTotalt ? (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 font-bold text-amber-200 tabular-nums">
                      {vinnereTotalt[0].poeng} p
                    </span>
                    <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-neutral-200 tabular-nums">
                      🥇 {vinnereTotalt[0].seiere} {vinnereTotalt[0].seiere === 1 ? "seier" : "seiere"}
                    </span>
                    <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-neutral-300 tabular-nums">
                      {erDag
                        ? `${vinnereTotalt[0].spilt}/${TAVLE_SPILL.length} spill`
                        : `${vinnereTotalt[0].dagsseiere} ${vinnereTotalt[0].dagsseiere === 1 ? "dagsseier" : "dagsseiere"}`}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 font-bold text-amber-200 tabular-nums">
                      {vinnereSpill[0].verdiTekst}
                    </span>
                    {erDag && vinnereSpill[0].snittTidSek !== null && metrikk !== "tid" ? (
                      <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-neutral-300 tabular-nums">
                        {formaterTidSek(vinnereSpill[0].snittTidSek)}
                      </span>
                    ) : erDag && metrikk === "tid" && vinnereSpill[0].snittForsok !== null ? (
                      <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-neutral-300 tabular-nums">
                        {vinnereSpill[0].snittForsok.toLocaleString("nb-NO", { maximumFractionDigits: 1 })}{" "}
                        {valg === "anelseslos" ? "gjett" : "forsøk"}
                      </span>
                    ) : null}
                    {visDagPoeng ? (
                      <span className="rounded-full border border-amber-300/25 bg-black/25 px-2.5 py-1 font-bold text-amber-200 tabular-nums">
                        +4 p
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            </section>
          ) : null}

          {/* Main leaderboard table */}
          <section className="overflow-hidden rounded-[28px] border border-white/[0.07] bg-[#26282c]">
            {laster ? (
              <div className="p-8 text-center text-sm text-neutral-400">Henter ledertavle…</div>
            ) : (erTotalt ? totaltRader.length : spillRader.length) === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-neutral-200">
                  {erDag
                    ? `Ingen verifiserte resultater ${dato === iDag ? "i dag" : formaterTavleDato(dato, iDag).toLowerCase()} ennå.`
                    : `Ingen verifiserte resultater i ${formaterManed(maned).toLowerCase()} ennå.`}
                </p>
                <p className="mt-1 text-xs text-neutral-400">
                  {omfang === "venner"
                    ? "Spill dagens runde eller legg til flere venner for å kjempe om seierherre-tittelen."
                    : erDag
                      ? "Bli den første til å ta ledelsen i dag!"
                      : "Bli den første på tavlen denne måneden!"}
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <Link
                    href={erTotalt ? "/" : (spillEtterId(valg)?.href ?? "/")}
                    className="inline-flex h-9 items-center rounded-full bg-neutral-100 px-4 text-xs font-semibold text-[#18191b] hover:bg-white"
                  >
                    {erTotalt ? "Spill dagens spill" : `Spill ${spillEtterId(valg)?.navn}`}
                  </Link>
                  {omfang === "venner" ? (
                    <Link
                      href="/spill/venner"
                      className="inline-flex h-9 items-center rounded-full border border-white/15 px-4 text-xs font-medium text-neutral-200 hover:bg-white/10"
                    >
                      Legg til venner
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : erTotalt ? (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] font-mono text-[11px] uppercase tracking-wide sm:tracking-wider text-neutral-400">
                    <th className="w-9 sm:w-14 px-2.5 py-3 sm:px-4 font-medium">#</th>
                    <th className="px-2.5 py-3 sm:px-4 font-medium">Spiller</th>
                    {!erDag ? <th className="hidden px-2.5 py-3 sm:px-4 text-right font-medium sm:table-cell">Dagsseiere</th> : null}
                    <th className="px-2.5 py-3 sm:px-4 text-right font-medium">Seiere</th>
                    <th className="hidden px-2.5 py-3 sm:px-4 text-right font-medium sm:table-cell">Spill</th>
                    <th className="px-2.5 py-3 sm:px-4 text-right font-medium">Poeng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {totaltRader.map((r) => (
                    <tr key={r.brukerId} className={r.erMeg ? "bg-emerald-500/[0.09]" : "hover:bg-white/[0.03]"}>
                      <td className="px-2.5 py-3 sm:px-4 font-mono text-xs tabular-nums text-neutral-300">
                        {r.plass <= 3 ? MEDALJE[r.plass - 1] : `${r.plass}.`}
                      </td>
                      <td className="px-2.5 py-3 font-medium [overflow-wrap:anywhere] text-neutral-100 sm:px-4">
                        {r.visningsnavn}
                        {r.erMeg ? (
                          <span className="ml-2 rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                            Deg
                          </span>
                        ) : null}
                      </td>
                      {!erDag ? (
                        <td className="hidden whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-amber-300 sm:table-cell">
                          {r.dagsseiere > 0 ? `👑 ${r.dagsseiere}` : "–"}
                        </td>
                      ) : null}
                      <td className="whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-neutral-300">
                        {r.seiere}
                      </td>
                      <td className="hidden whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-neutral-400 sm:table-cell">
                        {erDag ? `${r.spilt}/${TAVLE_SPILL.length}` : r.spilt}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-sm font-semibold tabular-nums text-neutral-50">
                        {r.poeng} p
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] font-mono text-[11px] uppercase tracking-wide sm:tracking-wider text-neutral-400">
                    <th className="w-9 sm:w-14 px-2.5 py-3 sm:px-4 font-medium">#</th>
                    <th className="px-2.5 py-3 sm:px-4 font-medium">Spiller</th>
                    {erDag && metrikk === "tid" && (valg === "anelseslos" || valg === "omriss") ? (
                      <th className="px-2.5 py-3 sm:px-4 text-right font-medium">{valg === "anelseslos" ? "Gjett" : "Forsøk"}</th>
                    ) : null}
                    <th className="px-2.5 py-3 sm:px-4 text-right font-medium">{metrikkEtikett(valg, metrikk, periode)}</th>
                    {erDag && metrikk !== "tid" && (valg === "anelseslos" || valg === "omriss") ? (
                      <th className="hidden px-2.5 py-3 sm:px-4 text-right font-medium sm:table-cell">Tid</th>
                    ) : !erDag && metrikk !== "lost" ? (
                      <th className="hidden px-2.5 py-3 sm:px-4 text-right font-medium sm:table-cell">Løst</th>
                    ) : null}
                    {visDagPoeng ? <th className="px-2.5 py-3 sm:px-4 text-right font-medium">Poeng</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {spillRader.map((r) => {
                    const p = PLASS_POENG[r.plass] ?? 0
                    return (
                      <tr key={r.brukerId} className={r.erMeg ? "bg-emerald-500/[0.09]" : "hover:bg-white/[0.03]"}>
                        <td className="px-2.5 py-3 sm:px-4 font-mono text-xs tabular-nums text-neutral-300">
                          {r.plass <= 3 ? MEDALJE[r.plass - 1] : `${r.plass}.`}
                        </td>
                        <td className="px-2.5 py-3 font-medium [overflow-wrap:anywhere] text-neutral-100 sm:px-4">
                          {r.visningsnavn}
                          {r.erMeg ? (
                            <span className="ml-2 rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                              Deg
                            </span>
                          ) : null}
                        </td>
                        {erDag && metrikk === "tid" && (valg === "anelseslos" || valg === "omriss") ? (
                          <td className="whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-neutral-400">
                            {r.snittForsok !== null
                              ? `${r.snittForsok.toLocaleString("nb-NO", { maximumFractionDigits: 1 })} ${valg === "anelseslos" ? "gjett" : "forsøk"}`
                              : "–"}
                          </td>
                        ) : null}
                        <td className="whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-sm font-semibold tabular-nums text-neutral-50">
                          {r.verdiTekst}
                        </td>
                        {erDag && metrikk !== "tid" && (valg === "anelseslos" || valg === "omriss") ? (
                          <td className="hidden whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-neutral-400 sm:table-cell">
                            {formaterTidSek(r.snittTidSek)}
                          </td>
                        ) : !erDag && metrikk !== "lost" ? (
                          <td className="hidden whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-neutral-400 sm:table-cell">
                            {r.lost} {r.lost === 1 ? "dag" : "dager"}
                          </td>
                        ) : null}
                        {visDagPoeng ? (
                          <td className="whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums">
                            {p > 0 ? (
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${
                                  r.plass === 1
                                    ? "bg-amber-400/15 text-amber-200"
                                    : r.plass === 2
                                      ? "bg-white/10 text-neutral-200"
                                      : "bg-orange-400/10 text-orange-200"
                                }`}
                              >
                                +{p} p
                              </span>
                            ) : (
                              <span className="text-neutral-500">0 p</span>
                            )}
                          </td>
                        ) : null}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </section>

          {/* Per-game winners grid on Daily Overall view */}
          {!laster && erTotalt && erDag ? (
            <section className="rounded-[28px] border border-white/[0.07] bg-[#26282c] p-5 sm:p-6">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold tracking-[-0.01em] text-neutral-100">
                  {dato === iDag ? "Leder per spill i dag" : "Vinnere per spill"}
                </h2>
                <span className="font-mono text-[11px] text-neutral-500">
                  {spillVinnere.length}/{TAVLE_SPILL.length} spilt
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {TAVLE_SPILL.map((id) => {
                  const info = spillEtterId(id)
                  const v = spillVinnerKart.get(id)
                  if (!v) {
                    return (
                      <Link
                        key={id}
                        href={info?.href ?? "/"}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.05] bg-[#18191b]/70 px-3.5 py-2.5 text-xs transition hover:border-white/15 hover:bg-[#18191b]"
                      >
                        <span className="font-medium text-neutral-400">{info?.navn ?? id}</span>
                        <span className="font-mono text-[11px] text-neutral-500">Ingen ennå · Spill →</span>
                      </Link>
                    )
                  }
                  const jegVant = v.vinnere.some((x) => x.erMeg)
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => velgSpill(id)}
                      className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs transition ${
                        jegVant
                          ? "border-emerald-400/25 bg-emerald-500/[0.08] hover:border-emerald-400/40"
                          : "border-white/[0.07] bg-[#18191b] hover:border-white/20"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-neutral-300">{info?.navn ?? id}</p>
                        <p className="mt-0.5 truncate font-semibold text-neutral-50">
                          🥇 {formaterVinnerNavn(v.vinnere.map((x) => x.visningsnavn))}
                        </p>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <p className="font-semibold tabular-nums text-amber-200">
                          {v.verdiTekst}
                          {v.sekundarTekst ? <span className="ml-1.5 font-normal text-neutral-400">· {v.sekundarTekst}</span> : null}
                        </p>
                        <p className="text-[10px] text-neutral-500">
                          +4 p · {v.deltakere} {v.deltakere === 1 ? "spiller" : "spillere"}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}

          <p className="flex items-start gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-xs leading-5 text-neutral-400">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
            <span>
              🥇 4 p · 🥈 2 p · 🥉 1 p per spill og dag (regnes på nytt etter hvert som flere spiller).{" "}
              <button
                type="button"
                onClick={() => velgSpill("poengsystem")}
                className="underline decoration-white/30 underline-offset-2 transition hover:text-neutral-200"
              >
                Se hele poengsystemet
              </button>
            </span>
          </p>
        </>
      )}
    </div>
  )
}
