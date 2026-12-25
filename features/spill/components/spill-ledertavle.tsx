"use client"

import { ChevronLeft, ChevronRight, CircleHelp, Crown, Globe, Info, Plus, Trophy, Users } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { iDagOslo, leggTilDager } from "../lib/dag"
import {
  apiMelding,
  erGyldigVennekode,
  flyttManed,
  formaterManed,
  formaterTavleDato,
  formaterTidSek,
  FORSTE_DATO,
  FORSTE_MANED,
  formaterNavneliste,
  formaterTall,
  gjeldendeManed,
  metrikkEtikett,
  normaliserVennekode,
  SEIERHERRE_SPILL,
  spillEtterId,
  spillNavn,
  TAVLE_META,
  TAVLE_SPILL,
  type Liga,
  type ProfilInfo,
  type SpillVinnerKort,
  type TavleMetrikk,
  type TavleOmfang,
  type TavleOppforing,
  type TavlePeriode,
  type TavleValg,
  type TotaltOppforing,
} from "../lib/sosial"
import { LigaInfo, LigaInvitasjon, LigaNy } from "./spill-liga-panel"
import { LoggInnKort, useSosialInnlogget, useStartParameter, VisningsnavnSkjema } from "./spill-sosial-ramme"

const OMFANG_NOKKEL = "spill:ledertavle-omfang"

const MEDALJE = ["🥇", "🥈", "🥉"]
const PLASS_POENG: Record<number, number> = { 1: 4, 2: 2, 3: 1 }

type VisningValg = TavleValg | "poengsystem"

function PoengsystemSlide() {
  const t = useT()
  const sprak = useSprak()
  const spillRegler: { id: (typeof SEIERHERRE_SPILL)[number]; tekst: string; tekstEn: string }[] = [
    {
      id: "anelseslos",
      tekst: "Raskest tid avgjør, og færrest gjett skiller ved lik tid. Bruker du hint, havner du nederst uten poeng.",
      tekstEn: "Fastest time wins, and fewer guesses break a tie on time. Using a hint puts you at the bottom with no points.",
    },
    { id: "67-stegern", tekst: "Lengste totale hopplengde i meter.", tekstEn: "Longest total jump distance in metres." },
    {
      id: "gjettelos",
      tekst: "Høyest samlet poengsum på de fem spørsmålene (opptil 500 p).",
      tekstEn: "Highest total score across the five questions (up to 500 p).",
    },
    {
      id: "omriss",
      tekst: "Færrest forsøk på å finne dagens land (raskest tid skiller ved likt antall forsøk). Bommer du på alle seks, står du nederst som «Ikke løst».",
      tekstEn: "Fewest tries to find the day's country (fastest time breaks ties). Miss all six and you're listed at the bottom as “Not solved”.",
    },
    { id: "mer-eller-mindre", tekst: "Flest riktige av 25 runder.", tekstEn: "Most correct out of 25 rounds." },
    {
      id: "stigen",
      tekst: "Flest trinn på stigen. Likt antall trinn deler plassen.",
      tekstEn: "Most steps up the ladder. Equal steps share the place.",
    },
  ]

  return (
    <section className="flex flex-col gap-5 rounded-[28px] border border-white/[0.07] bg-[#26282c] p-5 sm:p-7">
      <div>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">{t("Poengsystem", "Points system")}</p>
        <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-neutral-50">
          {t("Slik kåres dagens og månedens seierherre", "How the daily and monthly champions are crowned")}
        </h2>
        {sprak === "en" ? (
          <p className="mt-2 text-sm leading-6 text-neutral-300">
            Every day, each of the six main games gives placement points to the top 3. The points add up to{" "}
            <span className="font-medium text-neutral-100">Overall</span> for the day — and every day of the calendar month
            adds up to <span className="font-medium text-neutral-100">Champion of the month</span>.
          </p>
        ) : (
          <p className="mt-2 text-sm leading-6 text-neutral-300">
            Hver dag gir hvert av de seks hovedspillene plasseringspoeng til topp 3. Poengene legges sammen til{" "}
            <span className="font-medium text-neutral-100">Totalt</span> for dagen – og alle dagene i kalendermåneden summeres til{" "}
            <span className="font-medium text-neutral-100">Månedens seierherre</span>.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { medalje: "🥇", plass: t("1. plass", "1st place"), poeng: "+4 p", fremhev: true },
          { medalje: "🥈", plass: t("2. plass", "2nd place"), poeng: "+2 p", fremhev: false },
          { medalje: "🥉", plass: t("3. plass", "3rd place"), poeng: "+1 p", fremhev: false },
          { medalje: "4.+", plass: t("4. plass og ned", "4th place and below"), poeng: "0 p", fremhev: false },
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
        <p className="font-semibold text-neutral-100">{t("Dynamiske poeng gjennom dagen", "Points move during the day")}</p>
        {sprak === "en" ? (
          <>
            <p className="mt-1">
              Points are recalculated every time someone finishes. If you&apos;re 1st with{" "}
              <span className="font-mono text-amber-200">4 p</span> in the morning and someone beats you later that day, you
              drop to 2nd automatically (<span className="font-mono">2 p</span>). Ties share the place — two players tied for
              1st both get <span className="font-mono">4 p</span>, and the next place is 3rd (<span className="font-mono">1 p</span>).
            </p>
            <p className="mt-2 text-neutral-400">
              <span className="font-medium text-neutral-200">Global</span> ranks you among all players, while{" "}
              <span className="font-medium text-neutral-200">Friends</span> ranks you only among you and your friends. A{" "}
              <span className="font-medium text-neutral-200">league</span> is a fixed group where everyone sees exactly the same board.
            </p>
          </>
        ) : (
          <>
            <p className="mt-1">
              Poengene regnes på nytt hver gang noen fullfører. Ligger du på 1.-plass med <span className="font-mono text-amber-200">4 p</span> om
              morgenen og noen slår resultatet ditt senere på dagen, flyttes du automatisk ned til 2.-plass (<span className="font-mono">2 p</span>).
              Ved likt resultat deles plassen – for eksempel får to delte 1.-plasser <span className="font-mono">4 p</span> hver, og neste plass blir 3.-plass (<span className="font-mono">1 p</span>).
            </p>
            <p className="mt-2 text-neutral-400">
              <span className="font-medium text-neutral-200">Global</span> regner plassering blant alle spillere, mens{" "}
              <span className="font-medium text-neutral-200">Venner</span> regner plassering bare blant deg og vennene dine. En{" "}
              <span className="font-medium text-neutral-200">liga</span> er en fast gjeng der alle ser nøyaktig samme tavle.
            </p>
          </>
        )}
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-400">
          {t("Hva som avgjør i hvert spill", "What decides each game")}
        </h3>
        <ul className="mt-2.5 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#18191b]">
          {spillRegler.map((r) => (
            <li key={r.id} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-3">
              <span className="w-36 shrink-0 text-xs font-semibold text-neutral-100">{spillNavn(r.id, sprak)}</span>
              <span className="text-xs leading-5 text-neutral-400">{t(r.tekst, r.tekstEn)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function SpillLedertavle() {
  const innlogget = useSosialInnlogget()
  // ?liga=CODE comes from a league invite link.
  const ligaParameter = normaliserVennekode(useStartParameter("liga") ?? "")
  const startLigaKode = erGyldigVennekode(ligaParameter) ? ligaParameter : undefined
  const t = useT()
  const sprak = useSprak()
  const iDag = iDagOslo()
  const denneManeden = gjeldendeManed(iDag)
  const [valg, setValg] = useState<VisningValg>("totalt")
  const [periode, setPeriode] = useState<TavlePeriode>("dag")
  const [omfang, setOmfang] = useState<TavleOmfang>("global")
  const [ligaId, setLigaId] = useState<string | null>(null)
  const [ligaer, setLigaer] = useState<Liga[]>([])
  const [ligaerLastet, setLigaerLastet] = useState(false)
  const [ligaNokkel, setLigaNokkel] = useState(0)
  const [visNyLiga, setVisNyLiga] = useState(false)
  const [invitasjon, setInvitasjon] = useState<string | null>(startLigaKode ?? null)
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

  // The chosen scope (global, friends or a league) is remembered on this device.
  const velgOmfang = (ny: TavleOmfang, nyLiga: string | null = null) => {
    setOmfang(ny)
    setLigaId(ny === "liga" ? nyLiga : null)
    if (ny !== "liga") setVisNyLiga(false)
    try {
      localStorage.setItem(OMFANG_NOKKEL, ny === "liga" ? `liga:${nyLiga}` : ny)
    } catch {}
  }

  useEffect(() => {
    if (!innlogget) return
    let aktiv = true
    void fetch("/spill/api/ligaer", { cache: "no-store" })
      .then(async (svar) => {
        const d = (await svar.json().catch(() => ({}))) as { ligaer?: Liga[] }
        if (aktiv && svar.ok) setLigaer(d.ligaer ?? [])
      })
      .catch(() => {})
      .finally(() => {
        if (aktiv) setLigaerLastet(true)
      })
    return () => {
      aktiv = false
    }
  }, [innlogget, ligaNokkel])

  // Restore the remembered scope once the leagues are known (a league you've left falls back to global).
  const [omfangGjenopprettet, setOmfangGjenopprettet] = useState(false)
  if (ligaerLastet && !omfangGjenopprettet) {
    setOmfangGjenopprettet(true)
    let lagret: string | null = null
    try {
      lagret = localStorage.getItem(OMFANG_NOKKEL)
    } catch {}
    if (omfang !== "global" || ligaId) {
      // The player already picked a scope while the leagues loaded.
    } else if (lagret === "venner") setOmfang("venner")
    else if (lagret?.startsWith("liga:") && ligaer.some((l) => l.id === lagret.slice(5))) {
      setOmfang("liga")
      setLigaId(lagret.slice(5))
    }
  }

  // A league that disappears (left, or removed by its owner) sends the board back to global.
  if (ligaerLastet && omfang === "liga" && ligaId && !ligaer.some((l) => l.id === ligaId)) {
    setOmfang("global")
    setLigaId(null)
  }

  const valgtLiga = omfang === "liga" ? (ligaer.find((l) => l.id === ligaId) ?? null) : null

  const visLiga = (id: string) => {
    setVisNyLiga(false)
    setInvitasjon(null)
    try {
      window.history.replaceState(null, "", "/spill/ledertavle")
    } catch {}
    velgOmfang("liga", id)
    setLigaerLastet(false)
    setLigaNokkel((n) => n + 1)
  }

  useEffect(() => {
    if (!innlogget || valg === "poengsystem") return
    if (omfang === "liga" && !ligaId) return
    let aktiv = true
    const qs = new URLSearchParams({
      spill: valg,
      periode,
      omfang,
      ...(omfang === "liga" && ligaId ? { liga: ligaId } : {}),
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
          meldingEn?: string
        }
        if (!aktiv) return
        if (!svar.ok) {
          setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å hente ledertavlen.", "Couldn't load the leaderboard."))
          setTotaltRader([])
          setSpillVinnere([])
          setSpillRader([])
          return
        }
        setFeil(apiMelding(d, sprak) ?? null)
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
        if (aktiv) setFeil(t("Nettverksfeil ved henting av ledertavle.", "Network error while loading the leaderboard."))
      })
      .finally(() => {
        if (aktiv) setLaster(false)
      })
    return () => {
      aktiv = false
    }
  }, [innlogget, valg, periode, dato, maned, omfang, ligaId, metrikk, oppdaterNokkel, sprak, t])

  if (!innlogget) {
    return (
      <LoggInnKort
        neste={startLigaKode ? `/spill/ledertavle?liga=${startLigaKode}` : "/spill/ledertavle"}
        tittel="Logg inn for å se ledertavlen"
        tittelEn="Sign in to see the leaderboard"
        tekst="Se dagens seierherre og sammenlign resultater med venner eller alle spillere – både per dag og per måned. E-postadressen din vises aldri."
        tekstEn="See today's champion and compare results with friends or everyone — by day and by month. Your email address is never shown."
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
  const vinnereSpill = spillRader.filter((r) => r.plass === 1 && !r.ikkeLost && !r.medHint)
  const harVinner = erTotalt ? vinnereTotalt.length > 0 : !erPoengsystem && vinnereSpill.length > 0
  const erDeltSeier = erTotalt ? vinnereTotalt.length > 1 : vinnereSpill.length > 1

  const kroneTittel = erDag
    ? erAktivPeriode
      ? erDeltSeier
        ? t("Delt ledelse i dag", "Tied for the lead today")
        : t("Leder i dag", "Leading today")
      : erDeltSeier
        ? t("Delte seierherrer", "Shared champions")
        : t("Dagens seierherre", "Champion of the day")
    : erAktivPeriode
      ? erDeltSeier
        ? t("Delt ledelse denne måneden", "Tied for the lead this month")
        : t("Leder denne måneden", "Leading this month")
      : erDeltSeier
        ? t("Månedens seierherrer", "Champions of the month")
        : t("Månedens seierherre", "Champion of the month")

  // Server values come in both languages; older responses without the English twin fall back to Norwegian.
  const verdi = (r: { verdiTekst: string; verdiTekstEn?: string }) => (sprak === "en" ? (r.verdiTekstEn ?? r.verdiTekst) : r.verdiTekst)
  const antallForsok = (n: number) =>
    sprak === "en"
      ? `${formaterTall(n, "en")} ${valg === "anelseslos" ? (n === 1 ? "guess" : "guesses") : n === 1 ? "try" : "tries"}`
      : `${n.toLocaleString("nb-NO", { maximumFractionDigits: 1 })} ${valg === "anelseslos" ? "gjett" : "forsøk"}`

  const spillVinnerKart = new Map(spillVinnere.map((s) => [s.spillId, s]))

  return (
    <div className="flex flex-col gap-5">
      {!harVisningsnavn ? (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
          <h2 className="text-sm font-semibold text-amber-100">{t("Velg et offentlig visningsnavn", "Choose a public display name")}</h2>
          <p className="mt-1 text-xs leading-5 text-amber-200/80">
            {t(
              "For å synes på ledertavlen må du velge et visningsnavn. E-postadressen din vises aldri til andre.",
              "Pick a display name to show up on the leaderboard. Your email address is never shown to others.",
            )}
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

      {invitasjon ? (
        <LigaInvitasjon
          kode={invitasjon}
          onBlittMed={visLiga}
          onLukk={() => {
            setInvitasjon(null)
            try {
              window.history.replaceState(null, "", "/spill/ledertavle")
            } catch {}
          }}
        />
      ) : null}

      {/* Overall + Game selector + Poengsystem tab */}
      <section className="flex flex-wrap items-center gap-1.5" aria-label={t("Velg visning", "Choose view")}>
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
          <span>{t("Totalt", "Overall")}</span>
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
              {info ? spillNavn(id, sprak) : id}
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
          <span>{t("Poengsystem", "Points system")}</span>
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
                <div className="inline-flex max-w-full flex-wrap rounded-[18px] border border-white/10 bg-[#18191b] p-1">
                  <button
                    type="button"
                    onClick={() => velgOmfang("global")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      omfang === "global" ? "bg-neutral-100 text-[#18191b]" : "text-neutral-300 hover:text-white"
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Global
                  </button>
                  <button
                    type="button"
                    onClick={() => velgOmfang("venner")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      omfang === "venner" ? "bg-neutral-100 text-[#18191b]" : "text-neutral-300 hover:text-white"
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    {t("Venner", "Friends")}
                  </button>
                  {ligaer.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => velgOmfang("liga", l.id)}
                      title={l.navn}
                      className={`inline-flex max-w-[11rem] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                        omfang === "liga" && ligaId === l.id ? "bg-neutral-100 text-[#18191b]" : "text-neutral-300 hover:text-white"
                      }`}
                    >
                      <Trophy className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{l.navn}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setVisNyLiga((v) => !v)}
                    aria-expanded={visNyLiga}
                    aria-label={t("Ny liga", "New league")}
                    title={t("Opprett eller bli med i en liga", "Create or join a league")}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium transition ${
                      visNyLiga ? "bg-white/15 text-white" : "text-neutral-400 hover:text-white"
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {ligaer.length === 0 ? t("Liga", "League") : null}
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
                    {t("Per dag", "Daily")}
                  </button>
                  <button
                    type="button"
                    onClick={() => velgPeriode("maned")}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      !erDag ? "bg-neutral-100 text-[#18191b]" : "text-neutral-300 hover:text-white"
                    }`}
                  >
                    {t("Måned", "Monthly")}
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
                    aria-label={t("Forrige dag", "Previous day")}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-32 text-center text-xs font-semibold text-neutral-100">{formaterTavleDato(dato, iDag, sprak)}</span>
                  <button
                    type="button"
                    disabled={dato >= iDag}
                    onClick={() => setDato((d) => leggTilDager(d, 1))}
                    className="rounded-full p-1.5 text-neutral-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                    aria-label={t("Neste dag", "Next day")}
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
                    aria-label={t("Forrige måned", "Previous month")}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-32 text-center text-xs font-semibold text-neutral-100">{formaterManed(maned, sprak)}</span>
                  <button
                    type="button"
                    disabled={maned >= denneManeden}
                    onClick={() => setManed((m) => flyttManed(m, 1))}
                    className="rounded-full p-1.5 text-neutral-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                    aria-label={t("Neste måned", "Next month")}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {!erTotalt && synligeMetrikker.length > 1 ? (
              <div className="flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3" role="tablist" aria-label={t("Rangering", "Ranking")}>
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
                      {metrikkEtikett(valg, m, periode, sprak)}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </section>

          {visNyLiga ? <LigaNy onFerdig={visLiga} onAvbryt={() => setVisNyLiga(false)} /> : null}
          {valgtLiga && !visNyLiga ? (
            <LigaInfo
              liga={valgtLiga}
              onEndret={(forlatt) => {
                if (forlatt) velgOmfang("global")
                setLigaerLastet(false)
                setLigaNokkel((n) => n + 1)
                hent()
              }}
            />
          ) : null}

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
                      {!erTotalt ? ` · ${spillNavn(valg, sprak)}` : ""}
                    </p>
                    <p className="mt-0.5 text-xl font-bold tracking-[-0.02em] text-neutral-50 sm:text-2xl">
                      {erTotalt
                        ? formaterNavneliste(vinnereTotalt.map((v) => v.visningsnavn), sprak)
                        : formaterNavneliste(vinnereSpill.map((v) => v.visningsnavn), sprak)}
                    </p>
                  </div>
                </div>

                {erTotalt ? (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 font-bold text-amber-200 tabular-nums">
                      {vinnereTotalt[0].poeng} p
                    </span>
                    <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-neutral-200 tabular-nums">
                      🥇 {vinnereTotalt[0].seiere}{" "}
                      {vinnereTotalt[0].seiere === 1 ? t("seier", "win") : t("seiere", "wins")}
                    </span>
                    <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-neutral-300 tabular-nums">
                      {erDag
                        ? `${vinnereTotalt[0].spilt}/${SEIERHERRE_SPILL.length} ${t("spill", "games")}`
                        : `${vinnereTotalt[0].dagsseiere} ${
                            vinnereTotalt[0].dagsseiere === 1 ? t("dagsseier", "daily win") : t("dagsseiere", "daily wins")
                          }`}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 font-bold text-amber-200 tabular-nums">
                      {verdi(vinnereSpill[0])}
                    </span>
                    {erDag && vinnereSpill[0].snittTidSek !== null && metrikk !== "tid" ? (
                      <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-neutral-300 tabular-nums">
                        {formaterTidSek(vinnereSpill[0].snittTidSek, sprak)}
                      </span>
                    ) : erDag && metrikk === "tid" && vinnereSpill[0].snittForsok !== null ? (
                      <span className="rounded-full border border-white/10 bg-black/25 px-3 py-1 text-neutral-300 tabular-nums">
                        {antallForsok(vinnereSpill[0].snittForsok)}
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
              <div className="p-8 text-center text-sm text-neutral-400">{t("Henter ledertavle…", "Loading leaderboard…")}</div>
            ) : (erTotalt ? totaltRader.length : spillRader.length) === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-neutral-200">
                  {sprak === "en"
                    ? erDag
                      ? dato === iDag
                        ? "No verified results today yet."
                        : `No verified results for ${formaterTavleDato(dato, iDag, "en")} yet.`
                      : `No verified results in ${formaterManed(maned, "en")} yet.`
                    : erDag
                      ? `Ingen verifiserte resultater ${dato === iDag ? "i dag" : formaterTavleDato(dato, iDag).toLowerCase()} ennå.`
                      : `Ingen verifiserte resultater i ${formaterManed(maned).toLowerCase()} ennå.`}
                </p>
                <p className="mt-1 text-xs text-neutral-400">
                  {omfang === "liga"
                    ? t(
                        "Ingen i ligaen har spilt ennå. Spill dagens runde eller inviter flere med lenken over.",
                        "No one in the league has played yet. Play today's round or invite more people with the link above.",
                      )
                    : omfang === "venner"
                    ? t(
                        "Spill dagens runde eller legg til flere venner for å kjempe om seierherre-tittelen.",
                        "Play today's round or add more friends to fight for the champion title.",
                      )
                    : erDag
                      ? t("Bli den første til å ta ledelsen i dag!", "Be the first to take the lead today!")
                      : t("Bli den første på tavlen denne måneden!", "Be the first on the board this month!")}
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <Link prefetch={false}
                    href={erTotalt ? "/" : (spillEtterId(valg)?.href ?? "/")}
                    className="inline-flex h-9 items-center rounded-full bg-neutral-100 px-4 text-xs font-semibold text-[#18191b] hover:bg-white"
                  >
                    {erTotalt ? t("Spill dagens spill", "Play today's games") : `${t("Spill", "Play")} ${spillNavn(valg, sprak)}`}
                  </Link>
                  {omfang === "venner" ? (
                    <Link prefetch={false}
                      href="/spill/venner"
                      className="inline-flex h-9 items-center rounded-full border border-white/15 px-4 text-xs font-medium text-neutral-200 hover:bg-white/10"
                    >
                      {t("Legg til venner", "Add friends")}
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : erTotalt ? (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] font-mono text-[11px] uppercase tracking-wide sm:tracking-wider text-neutral-400">
                    <th className="w-9 sm:w-14 px-2.5 py-3 sm:px-4 font-medium">#</th>
                    <th className="px-2.5 py-3 sm:px-4 font-medium">{t("Spiller", "Player")}</th>
                    {!erDag ? <th className="hidden px-2.5 py-3 sm:px-4 text-right font-medium sm:table-cell">{t("Dagsseiere", "Daily wins")}</th> : null}
                    <th className="px-2.5 py-3 sm:px-4 text-right font-medium">{t("Seiere", "Wins")}</th>
                    <th className="hidden px-2.5 py-3 sm:px-4 text-right font-medium sm:table-cell">{t("Spill", "Games")}</th>
                    <th className="px-2.5 py-3 sm:px-4 text-right font-medium">{t("Poeng", "Points")}</th>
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
                            {t("Deg", "You")}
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
                        {erDag ? `${r.spilt}/${SEIERHERRE_SPILL.length}` : r.spilt}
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
                    <th className="px-2.5 py-3 sm:px-4 font-medium">{t("Spiller", "Player")}</th>
                    {erDag && metrikk === "tid" && (valg === "anelseslos" || valg === "omriss") ? (
                      <th className="px-2.5 py-3 sm:px-4 text-right font-medium">{valg === "anelseslos" ? t("Gjett", "Guesses") : t("Forsøk", "Tries")}</th>
                    ) : null}
                    <th className="px-2.5 py-3 sm:px-4 text-right font-medium">{metrikkEtikett(valg, metrikk, periode, sprak)}</th>
                    {erDag && metrikk !== "tid" && (valg === "anelseslos" || valg === "omriss") ? (
                      <th className="hidden px-2.5 py-3 sm:px-4 text-right font-medium sm:table-cell">{t("Tid", "Time")}</th>
                    ) : !erDag && metrikk !== "lost" ? (
                      <th className="hidden px-2.5 py-3 sm:px-4 text-right font-medium sm:table-cell">{t("Løst", "Solved")}</th>
                    ) : null}
                    {visDagPoeng ? <th className="px-2.5 py-3 sm:px-4 text-right font-medium">{t("Poeng", "Points")}</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {spillRader.map((r) => {
                    const utenPlass = r.ikkeLost || r.medHint
                    const p = utenPlass ? 0 : (PLASS_POENG[r.plass] ?? 0)
                    return (
                      <tr key={r.brukerId} className={r.erMeg ? "bg-emerald-500/[0.09]" : "hover:bg-white/[0.03]"}>
                        <td className="px-2.5 py-3 sm:px-4 font-mono text-xs tabular-nums text-neutral-300">
                          {utenPlass ? <span className="text-neutral-500">–</span> : r.plass <= 3 ? MEDALJE[r.plass - 1] : `${r.plass}.`}
                        </td>
                        <td className="px-2.5 py-3 font-medium [overflow-wrap:anywhere] text-neutral-100 sm:px-4">
                          {r.visningsnavn}
                          {r.erMeg ? (
                            <span className="ml-2 rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                              {t("Deg", "You")}
                            </span>
                          ) : null}
                        </td>
                        {erDag && metrikk === "tid" && (valg === "anelseslos" || valg === "omriss") ? (
                          <td className="whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-neutral-400">
                            {r.snittForsok !== null ? antallForsok(r.snittForsok) : "–"}
                          </td>
                        ) : null}
                        <td
                          className={`px-2.5 py-3 sm:px-4 text-right font-mono tabular-nums ${
                            r.medHint
                              ? "text-xs text-amber-200/80"
                              : r.ikkeLost
                                ? "whitespace-nowrap text-xs text-rose-300/80"
                                : "whitespace-nowrap text-sm font-semibold text-neutral-50"
                          }`}
                        >
                          {/* A run with hints keeps its time or guesses, with the label under it. */}
                          {r.medHint ? (
                            <span className="block whitespace-nowrap text-sm text-neutral-300">
                              {metrikk === "tid" ? formaterTidSek(r.snittTidSek, sprak) : r.snittForsok !== null ? antallForsok(r.snittForsok) : "–"}
                            </span>
                          ) : null}
                          {verdi(r)}
                        </td>
                        {erDag && metrikk !== "tid" && (valg === "anelseslos" || valg === "omriss") ? (
                          <td className="hidden whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-neutral-400 sm:table-cell">
                            {formaterTidSek(r.snittTidSek, sprak)}
                          </td>
                        ) : !erDag && metrikk !== "lost" ? (
                          <td className="hidden whitespace-nowrap px-2.5 py-3 sm:px-4 text-right font-mono text-xs tabular-nums text-neutral-400 sm:table-cell">
                            {r.lost} {r.lost === 1 ? t("dag", "day") : t("dager", "days")}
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
                  {dato === iDag ? t("Leder per spill i dag", "Today's leader in each game") : t("Vinnere per spill", "Winners by game")}
                </h2>
                <span className="font-mono text-[11px] text-neutral-500">
                  {spillVinnere.length}/{SEIERHERRE_SPILL.length} {t("spilt", "played")}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {SEIERHERRE_SPILL.map((id) => {
                  const info = spillEtterId(id)
                  const v = spillVinnerKart.get(id)
                  if (!v) {
                    return (
                      <Link prefetch={false}
                        key={id}
                        href={info?.href ?? "/"}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.05] bg-[#18191b]/70 px-3.5 py-2.5 text-xs transition hover:border-white/15 hover:bg-[#18191b]"
                      >
                        <span className="font-medium text-neutral-400">{info ? spillNavn(id, sprak) : id}</span>
                        <span className="font-mono text-[11px] text-neutral-500">{t("Ingen ennå · Spill →", "None yet · Play →")}</span>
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
                        <p className="font-medium text-neutral-300">{info ? spillNavn(id, sprak) : id}</p>
                        <p className="mt-0.5 truncate font-semibold text-neutral-50">
                          🥇 {formaterNavneliste(v.vinnere.map((x) => x.visningsnavn), sprak)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <p className="font-semibold tabular-nums text-amber-200">
                          {verdi(v)}
                          {v.sekundarTekst ? (
                            <span className="ml-1.5 font-normal text-neutral-400">
                              · {sprak === "en" ? (v.sekundarTekstEn ?? v.sekundarTekst) : v.sekundarTekst}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[10px] text-neutral-500">
                          +4 p · {v.deltakere} {v.deltakere === 1 ? t("spiller", "player") : t("spillere", "players")}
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
              {t(
                "🥇 4 p · 🥈 2 p · 🥉 1 p per spill og dag (regnes på nytt etter hvert som flere spiller).",
                "🥇 4 p · 🥈 2 p · 🥉 1 p per game per day (recalculated as more people play).",
              )}{" "}
              <button
                type="button"
                onClick={() => velgSpill("poengsystem")}
                className="underline decoration-white/30 underline-offset-2 transition hover:text-neutral-200"
              >
                {t("Se hele poengsystemet", "See the full points system")}
              </button>
            </span>
          </p>
        </>
      )}
    </div>
  )
}
