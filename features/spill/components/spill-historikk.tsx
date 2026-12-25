"use client"

import { ChevronLeft, ChevronRight, RefreshCw, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { formaterDato, iDagOslo } from "../lib/dag"
import { finnLokaleFerdigeResultater, synkLokaleResultater } from "../lib/resultat-klient"
import {
  apiMelding,
  flyttManed,
  formaterManed,
  formaterTidSek,
  FORSTE_MANED,
  gjeldendeManed,
  oversettEtikett,
  spillEtterId,
  type SpillResultatRad,
} from "../lib/sosial"
import { spill, spillTekst } from "../lib/spill"
import { LoggInnKort, useSosialInnlogget } from "./spill-sosial-ramme"

const STATUS_TEKST: Record<SpillResultatRad["status"], { tekst: string; tekstEn: string; stil: string }> = {
  vunnet: { tekst: "Løst", tekstEn: "Solved", stil: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" },
  ferdig: { tekst: "Ferdig", tekstEn: "Done", stil: "bg-sky-500/20 text-sky-300 border-sky-500/30" },
  tapt: { tekst: "Ikke løst", tekstEn: "Not solved", stil: "bg-rose-500/20 text-rose-300 border-rose-500/30" },
}

export function SpillHistorikk() {
  const innlogget = useSosialInnlogget()
  const t = useT()
  const sprak = useSprak()
  const iDag = iDagOslo()
  const denneManeden = gjeldendeManed(iDag)
  const [valgtSpill, setValgtSpill] = useState<string>("alle")
  const [valgtManed, setValgtManed] = useState<string>("alle")
  const [rader, setRader] = useState<SpillResultatRad[]>([])
  const [laster, setLaster] = useState(innlogget)
  const [feil, setFeil] = useState<string | null>(null)
  const [databaseKlar, setDatabaseKlar] = useState(true)
  const [synker, setSynker] = useState(false)
  const [synkMelding, setSynkMelding] = useState<string | null>(null)
  const [lokaltAntall, setLokaltAntall] = useState(0)

  const hent = useCallback(async () => {
    if (!innlogget) return
    try {
      const qs = new URLSearchParams()
      if (valgtSpill !== "alle") qs.set("spill", valgtSpill)
      if (valgtManed !== "alle") qs.set("maned", valgtManed)
      const url = `/spill/api/resultater${qs.size ? `?${qs.toString()}` : ""}`
      const svar = await fetch(url, { cache: "no-store" })
      if (!svar.ok) {
        const d = (await svar.json().catch(() => ({}))) as { melding?: string; meldingEn?: string }
        setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å hente historikken.", "Couldn't load your history."))
        return
      }
      const d = (await svar.json()) as {
        resultater: SpillResultatRad[]
        databaseKlar?: boolean
        melding?: string
        meldingEn?: string
      }
      setFeil(apiMelding(d, sprak) ?? null)
      setRader(d.resultater ?? [])
      setDatabaseKlar(d.databaseKlar !== false)
    } catch {
      setFeil(t("Nettverksfeil ved henting av historikk.", "Network error while loading your history."))
    } finally {
      setLaster(false)
    }
    // The language only shapes error text; switching it must not refetch or re-run the local upload below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [innlogget, valgtSpill, valgtManed])

  useEffect(() => {
    if (!innlogget) return
    let aktiv = true
    void synkLokaleResultater(false)
      .then((res) => {
        if (!aktiv) return
        setLokaltAntall(res.totalt)
        if (res.lagret > 0) {
          setSynkMelding(
            t(
              `Lastet opp ${res.lagret} lokale resultater til kontoen din.`,
              `Uploaded ${res.lagret} local ${res.lagret === 1 ? "result" : "results"} to your account.`,
            ),
          )
        }
      })
      .catch(() => {
        if (aktiv) setLokaltAntall(finnLokaleFerdigeResultater().length)
      })
      .finally(() => {
        if (aktiv) void hent()
      })
    return () => {
      aktiv = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [innlogget, hent])

  const synkNa = async () => {
    setSynker(true)
    setSynkMelding(null)
    try {
      const res = await synkLokaleResultater(true)
      setSynkMelding(
        res.lagret > 0
          ? t(
              `Lastet opp ${res.lagret} nye resultater fra denne nettleseren.`,
              `Uploaded ${res.lagret} new ${res.lagret === 1 ? "result" : "results"} from this browser.`,
            )
          : res.totalt > 0
            ? t("Alle lokale resultater er allerede lagret på kontoen.", "All local results are already saved to your account.")
            : t("Fant ingen ferdige lokale spill i denne nettleseren.", "No finished local games found in this browser."),
      )
      await hent()
    } catch {
      setSynkMelding(t("Klarte ikke å laste opp lokale resultater akkurat nå.", "Couldn't upload local results right now."))
    } finally {
      setSynker(false)
    }
  }

  const oppsummering = useMemo(() => {
    const spilt = rader.length
    const lost = rader.filter((r) => r.status === "vunnet" || r.status === "ferdig").length
    const unikeDager = new Set(rader.map((r) => r.dato)).size
    const unikeSpill = new Set(rader.map((r) => r.spill_id)).size
    return { spilt, lost, unikeDager, unikeSpill }
  }, [rader])

  if (!innlogget) {
    return (
      <LoggInnKort
        neste="/spill/historikk"
        tittel="Logg inn for å se historikken din"
        tittelEn="Sign in to see your history"
        tekst="Når du er innlogget lagres resultatene dine på kontoen din på tvers av enheter, inkludert gjetninger, tid og hint. Dagens lokale spill lastes opp automatisk når du logger inn."
        tekstEn="When you're signed in, your results are saved to your account across devices, including guesses, time and hints. Today's local games upload automatically when you sign in."
      />
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { id: "spilt", navn: t("Spilte runder", "Rounds played"), verdi: String(oppsummering.spilt) },
          { id: "lost", navn: t("Løst / fullført", "Solved / finished"), verdi: String(oppsummering.lost) },
          { id: "dager", navn: t("Dager spilt", "Days played"), verdi: String(oppsummering.unikeDager) },
          { id: "spill", navn: t("Ulike spill", "Different games"), verdi: String(oppsummering.unikeSpill) },
        ].map((k) => (
          <div key={k.id} className="rounded-[28px] border border-white/[0.07] bg-[#26282c] px-4 py-3.5 text-center">
            <p className="font-mono text-2xl font-bold tabular-nums text-neutral-50">{k.verdi}</p>
            <p className="mt-1 text-xs text-neutral-400">{k.navn}</p>
          </div>
        ))}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[28px] border border-white/[0.07] bg-[#26282c] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="historikk-spill">
            {t("Velg spill", "Choose game")}
          </label>
          <select
            id="historikk-spill"
            value={valgtSpill}
            onChange={(e) => setValgtSpill(e.target.value)}
            className="h-9 rounded-full border border-white/15 bg-[#18191b] px-3 text-sm text-neutral-100 outline-none focus:border-white/35"
          >
            <option value="alle">{t("Alle spill", "All games")}</option>
            {spill.map((s) => (
              <option key={s.id} value={s.id}>
                {spillTekst(s, sprak).navn}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#18191b] px-1.5 py-1">
            {valgtManed === "alle" ? (
              <button
                type="button"
                onClick={() => setValgtManed(denneManeden)}
                className="px-2.5 py-1 text-xs font-medium text-neutral-200 hover:text-white"
              >
                {t("Alle måneder · Filtrer måned", "All months · Filter by month")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={valgtManed <= FORSTE_MANED}
                  onClick={() => setValgtManed((m) => flyttManed(m, -1))}
                  className="rounded-full p-1 text-neutral-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                  aria-label={t("Forrige måned", "Previous month")}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-28 text-center text-xs font-medium text-neutral-100">{formaterManed(valgtManed, sprak)}</span>
                <button
                  type="button"
                  disabled={valgtManed >= denneManeden}
                  onClick={() => setValgtManed((m) => flyttManed(m, 1))}
                  className="rounded-full p-1 text-neutral-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                  aria-label={t("Neste måned", "Next month")}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setValgtManed("alle")}
                  className="ml-1 rounded-full px-2 py-0.5 text-[11px] text-neutral-400 hover:bg-white/10 hover:text-white"
                >
                  {t("Alle", "All")}
                </button>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={synkNa}
          disabled={synker || !databaseKlar}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-neutral-200 transition hover:bg-white/[0.08] disabled:opacity-45"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${synker ? "animate-spin" : ""}`} />
          <span>
            {t("Last opp lokale", "Upload local")} ({lokaltAntall})
          </span>
        </button>
      </section>

      {synkMelding ? (
        <p className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">{synkMelding}</p>
      ) : null}
      {feil ? (
        <p className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">{feil}</p>
      ) : null}

      <section className="overflow-hidden rounded-[28px] border border-white/[0.07] bg-[#26282c]">
        {laster ? (
          <div className="p-8 text-center text-sm text-neutral-400">{t("Henter historikk…", "Loading history…")}</div>
        ) : rader.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-neutral-200">{t("Ingen lagrede resultater her ennå.", "No saved results here yet.")}</p>
            <p className="mt-1 text-xs text-neutral-400">
              {t(
                "Spill et av de daglige spillene, så dukker det opp her automatisk.",
                "Play one of the daily games and it shows up here automatically.",
              )}
            </p>
            <Link
              href="/"
              className="mt-4 inline-flex h-9 items-center rounded-full bg-neutral-100 px-4 text-xs font-semibold text-[#18191b] hover:bg-white"
            >
              {t("Gå til dagens spill", "Go to today's games")}
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] font-mono text-[11px] uppercase tracking-wider text-neutral-400">
                  <th className="px-4 py-3 font-medium">{t("Dato", "Date")}</th>
                  <th className="px-4 py-3 font-medium">{t("Spill", "Game")}</th>
                  <th className="px-4 py-3 font-medium">{t("Resultat", "Result")}</th>
                  <th className="px-4 py-3 font-medium text-right">{t("Forsøk", "Tries")}</th>
                  <th className="px-4 py-3 font-medium text-right">{t("Tid", "Time")}</th>
                  <th className="px-4 py-3 font-medium text-right">Hint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rader.map((r) => {
                  const info = spillEtterId(r.spill_id)
                  const st = STATUS_TEKST[r.status]
                  const href = info ? (r.dato === iDag ? info.href : `${info.href}?dato=${r.dato}`) : "/"
                  return (
                    <tr key={`${r.spill_id}-${r.dato}`} className="transition hover:bg-white/[0.03]">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-neutral-300">
                        <Link prefetch={false} href={href} className="underline-offset-4 hover:text-white hover:underline">
                          {formaterDato(r.dato, "kort", sprak)}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-neutral-100">
                        <Link prefetch={false} href={href} className="hover:underline">
                          {info ? spillTekst(info, sprak).navn : r.spill_id}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.stil}`}>
                          {oversettEtikett(r.etikett, sprak) || t(st.tekst, st.tekstEn)}
                        </span>
                        {r.verifisert && !(r.spill_id === "anelseslos" && r.hint_antall > 0) ? (
                          <span
                            className="ml-2 inline-flex align-middle text-emerald-400/80"
                            title={t("Serververifisert (teller på ledertavle)", "Server-verified (counts on the leaderboard)")}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" aria-label={t("Verifisert", "Verified")} />
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-300">
                        {r.forsok !== null ? r.forsok : "–"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-300">
                        {formaterTidSek(r.tid_sek, sprak)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-300">
                        {r.hint_antall > 0 ? r.hint_antall : "0"}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {rader.length > 0 ? (
        <p className="flex items-start gap-1.5 px-2 text-[11px] leading-relaxed text-neutral-500">
          <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400/70" aria-hidden />
          <span>
            {t(
              "Skjoldet betyr at resultatet teller på ledertavlen. Bare dagens spill teller: tidligere dager du tar igjen fra kalenderen, og spill du startet før du logget inn, vises bare her i historikken.",
              "The shield means the result counts on the leaderboard. Only today's game counts: earlier days you catch up on from the calendar, and games you started before signing in, only show up here in your history.",
            )}
          </span>
        </p>
      ) : null}
    </div>
  )
}
