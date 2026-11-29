"use client"

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Crown,
  Download,
  Flame,
  Lightbulb,
  Loader2,
  RotateCcw,
  Share2,
  Trophy,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { lyder } from "../lib/lyd"
import {
  regnDuellUtfall,
  type MoggernDeltaker,
  type MoggernRapport,
  type SpillerSluttResultat,
} from "../lib/moggern/duell"
import {
  delDuellKortPng,
  deleTekstForKort,
  lastNedDuellKortPng,
  type DuellKortInput,
  type DuellKortSpiller,
} from "../lib/moggern/duell-kort"
import { DELPOENG_LISTE, formaterBonus, formaterMoggernPoeng } from "../lib/moggern/poeng"
import {
  ANSVARSFRASKRIVELSE_PAAMINNELSE,
  ANSVARSFRASKRIVELSE_PAAMINNELSE_EN,
  lagTipsOgDiss,
  rangForPoeng,
  uttrykkDom,
  vinnerLinje,
} from "../lib/moggern/tekster"
import { METIKETT, MFLATE, MKNAPP, MKNAPP_SEKUNDAR } from "./moggern-forklaring"

/** Score count-up length; the rank stamp and sub-score bars land right after it. */
const TELLE_MS = 900

function useTelleOpp(maal: number, varighetMs = TELLE_MS): number {
  const [verdi, setVerdi] = useState(0)
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVerdi(maal)
      return
    }
    let rammeId = 0
    const start = performance.now()
    const steg = (na: number) => {
      const t = Math.min(1, (na - start) / varighetMs)
      const myk = 1 - (1 - t) ** 3
      setVerdi(Math.round(maal * myk * 10) / 10)
      if (t < 1) rammeId = requestAnimationFrame(steg)
    }
    rammeId = requestAnimationFrame(steg)
    return () => cancelAnimationFrame(rammeId)
  }, [maal, varighetMs])
  return verdi
}

function barFarge(p: number): string {
  return p >= 8 ? "bg-[#bef264]" : p >= 6 ? "bg-[#22d3ee]" : p >= 4.5 ? "bg-[#fcd34d]" : "bg-[#fb7185]"
}

/** One side of the 1v1 scoreboard in the result hero. */
function TavleSide({ navn, poeng, vinner, side }: { navn: string; poeng: number | null; vinner: boolean; side: "v" | "h" }) {
  const sprak = useSprak()
  const vist = useTelleOpp(poeng ?? 0)
  return (
    <div className={`flex min-w-0 flex-col ${side === "v" ? "items-start text-left" : "items-end text-right"}`}>
      <span className={`flex max-w-full items-center gap-1 text-[13px] font-semibold ${vinner ? "text-[#d9f99d]" : "text-[#a5a5ac]"}`}>
        {vinner ? <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
        <span className="truncate">{navn}</span>
      </span>
      <span
        className={`mog-visning mt-1 text-[2.6rem] leading-none font-extrabold tracking-[-0.06em] sm:text-[4rem] ${
          vinner ? "mog-glod-tekst" : "text-white/55"
        }`}
      >
        {poeng === null ? "–" : formaterMoggernPoeng(vist, sprak)}
      </span>
    </div>
  )
}

function SpillerResultatKort({
  res,
  erMeg,
  erVinner,
  motstanderNavn,
  motstanderPoeng,
  bildeUrl,
  solo,
  fro,
}: {
  res: SpillerSluttResultat
  erMeg: boolean
  erVinner: boolean
  motstanderNavn: string
  motstanderPoeng?: number | null
  bildeUrl?: string | null
  solo?: boolean
  fro: string
}) {
  const sprak = useSprak()
  const t = useT()
  const en = sprak === "en"
  const maaling = res.offisiell
  const vistPoeng = useTelleOpp(maaling?.ok ? maaling.total : 0)
  const rang = maaling?.ok ? rangForPoeng(maaling.total, sprak) : null
  const dom = useMemo(() => (maaling?.ok ? uttrykkDom(maaling.uttrykkSnitt, sprak) : null), [maaling, sprak])
  const tipsOgDiss = useMemo(() => {
    if (!maaling?.ok) return null
    const moggetMed =
      !solo && typeof motstanderPoeng === "number"
        ? Math.max(0, Math.round((motstanderPoeng - maaling.total) * 10) / 10)
        : undefined
    return lagTipsOgDiss({
      delpoeng: maaling.delpoeng,
      lysStatus: maaling.lysStatus,
      kvalitet: maaling.kvalitet,
      total: maaling.total,
      moggetMed,
      fro: `${fro}:${res.deltaker.id}`,
      sprak,
    })
  }, [maaling, solo, motstanderPoeng, fro, res.deltaker.id, sprak])
  const fremhev = erVinner || !!solo

  return (
    <section className={`${MFLATE} mel-inn flex min-w-0 flex-col gap-5 overflow-hidden p-4 sm:p-6 ${erVinner ? "mog-vinner" : ""}`}>
      {/* Who */}
      <div className="flex min-w-0 items-center gap-3">
        {bildeUrl ? (
          <div className="relative h-[72px] w-[58px] shrink-0 overflow-hidden rounded-[16px] border border-white/15 bg-[#111214] shadow-[0_8px_20px_rgb(0_0_0/0.4)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={bildeUrl} alt={t(`Toppøyeblikk for ${res.deltaker.navn}`, `Peak mog moment for ${res.deltaker.navn}`)} className="h-full w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent pt-3 pb-0.5 text-center text-[9px] font-bold tracking-[0.12em] text-[#d9f99d] uppercase">
              Peak
            </span>
          </div>
        ) : (
          <span className="mog-visning flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[16px] border border-white/10 bg-[#17181b] text-xl font-extrabold text-white/50">
            {res.deltaker.navn.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {erVinner ? <Crown className="h-4 w-4 shrink-0 text-[#bef264]" aria-label={t("Vinner", "Winner")} /> : null}
            <h3 className="truncate text-lg font-semibold tracking-[-0.02em] text-white">{res.deltaker.navn}</h3>
            {erMeg && !solo ? <span className="shrink-0 text-xs text-[#8c8c94]">{t("(deg)", "(you)")}</span> : null}
          </div>
          <p className="mt-0.5 break-words text-[11px] leading-4 text-[#8c8c94] tabular-nums sm:text-xs">
            {solo
              ? t("Solo-test · kun i din nettleser", "Solo test · stays in your browser")
              : res.kilde === "motstander"
                ? en
                  ? `Measured by ${motstanderNavn}${res.egenMaaling?.ok ? ` · self-scan ${formaterMoggernPoeng(res.egenMaaling.total, "en")}` : ""}`
                  : `Målt av ${motstanderNavn}${res.egenMaaling?.ok ? ` · egen måling ${formaterMoggernPoeng(res.egenMaaling.total)}` : ""}`
                : res.kilde === "egen"
                  ? t("Kunne ikke måle over video — viser egen måling", "Couldn’t measure over video, showing self-scan")
                  : t("For få frontale bilder til å beregne poeng", "Too few frontal frames to score")}
            {bildeUrl ? ` · ${t("bildet lagres aldri", "snapshot never stored")}` : ""}
          </p>
        </div>
      </div>

      {/* Score + rank stamp */}
      {maaling?.ok && rang ? (
        <div className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
            <p className="flex items-baseline gap-1.5" aria-label={`${formaterMoggernPoeng(maaling.total, sprak)} ${t("av 10", "out of 10")}`}>
              <span
                aria-hidden="true"
                className={`mog-visning text-[4.25rem] leading-[0.85] font-extrabold tracking-[-0.07em] sm:text-[5rem] ${
                  fremhev ? "mog-glod-tekst" : "text-white"
                }`}
              >
                {formaterMoggernPoeng(vistPoeng, sprak)}
              </span>
              <span aria-hidden="true" className="text-base font-semibold text-[#8c8c94]">
                /10
              </span>
            </p>
            <span className="mog-stempel" style={{ "--mog-forsinkelse": `${TELLE_MS - 100}ms` } as CSSProperties}>
              <span
                className={`mog-visning rounded-[14px] px-3.5 py-2 text-[15px] font-extrabold tracking-[-0.02em] shadow-[0_8px_24px_rgb(0_0_0/0.35)] sm:text-base ${rang.farge}`}
              >
                {rang.tittel}
              </span>
            </span>
          </div>
          <p className="mt-3 break-words text-[14px] leading-6 text-[#c3c3c8]">{rang.linje}</p>

          {maaling.uttrykkBonus !== 0 || (maaling.finisherBonus ?? 0) !== 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {maaling.uttrykkBonus !== 0 ? (
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                    maaling.uttrykkBonus > 0 ? "bg-[#bef264]/15 text-[#d9f99d]" : "bg-rose-500/15 text-[#fecdd3]"
                  }`}
                >
                  {t("Mog-uttrykk", "Mog expressions")} {formaterBonus(maaling.uttrykkBonus, sprak)}
                </span>
              ) : null}
              {maaling.finisherBonus && maaling.finisherBonus > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-300/15 px-2.5 py-1 text-xs font-bold text-[#fde68a] tabular-nums">
                  🤫 {t("Rizzler-finisher", "Rizzler Finisher")} {formaterBonus(maaling.finisherBonus, sprak)}
                </span>
              ) : maaling.finisherBonus && maaling.finisherBonus < 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-[#fecdd3] tabular-nums">
                  😂 Rizz failed {formaterBonus(maaling.finisherBonus, sprak)}
                </span>
              ) : null}
            </div>
          ) : null}

          {dom ? (
            <p
              className={`mt-3 break-words rounded-[14px] border px-3 py-2 text-xs leading-5 font-medium ${
                dom.positiv ? "border-[#bef264]/20 bg-[#bef264]/[0.07] text-[#d9f99d]" : "border-rose-400/20 bg-rose-500/[0.08] text-[#fecdd3]"
              }`}
            >
              {dom.tekst}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="break-words rounded-[20px] border border-amber-400/25 bg-amber-400/10 p-4 text-sm leading-6 text-[#fef3c7]">
          {en
            ? `Only ${maaling?.kvalitet.gyldigeRammer ?? 0} valid frontal frames. The calculator can’t mog what it can’t see. Face the lens in good light next round!`
            : `Fikk bare ${maaling?.kvalitet.gyldigeRammer ?? 0} gyldige frontale bilder. Se rett inn i kameraet i godt lys neste runde!`}
        </div>
      )}

      {!solo && res.stortAvvik && res.motstanderMaaling?.ok && res.egenMaaling?.ok ? (
        <div className="flex min-w-0 items-start gap-2.5 rounded-[18px] border border-amber-400/30 bg-amber-400/10 p-3.5 text-xs leading-5 text-[#fef3c7]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <div className="min-w-0 flex-1 break-words">
            <p className="font-semibold">
              {en
                ? `The browsers disagree (${formaterMoggernPoeng(res.avvik, "en")} pts apart)`
                : `Uenighet mellom nettleserne (${formaterMoggernPoeng(res.avvik)} poeng forskjell)`}
            </p>
            <p className="mt-0.5 text-[#fde68a]/85">
              {en ? (
                <>
                  {motstanderNavn} measured <strong>{formaterMoggernPoeng(res.motstanderMaaling.total, "en")}</strong> · you measured yourself at{" "}
                  <strong>{formaterMoggernPoeng(res.egenMaaling.total, "en")}</strong>. The duel uses your opponent’s measurement.
                </>
              ) : (
                <>
                  {motstanderNavn} målte <strong>{formaterMoggernPoeng(res.motstanderMaaling.total)}</strong> · du målte deg selv til{" "}
                  <strong>{formaterMoggernPoeng(res.egenMaaling.total)}</strong>. Duellen bruker motstanderens måling.
                </>
              )}
            </p>
          </div>
        </div>
      ) : null}

      {/* Sub-scores */}
      {maaling?.ok ? (
        <div className="min-w-0">
          <p className="mb-2.5 text-[11px] font-semibold tracking-[0.14em] text-[#8c8c94] uppercase">{t("7 delpoeng", "7 sub-scores")}</p>
          <ul className="grid grid-cols-1 gap-x-5 gap-y-2.5 sm:grid-cols-2">
            {DELPOENG_LISTE.map((d, i) => {
              const p = maaling.delpoeng[d.id]
              const bredde = Math.max(4, Math.min(100, Math.round(p * 10)))
              return (
                <li key={d.id} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate text-[#c3c3c8]">{en ? d.navnEn : d.navn}</span>
                    <span className="mog-visning shrink-0 text-[13px] font-extrabold text-white">{formaterMoggernPoeng(p, sprak)}</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className={`mog-fyll h-full rounded-full ${barFarge(p)}`}
                      style={{ width: `${bredde}%`, "--i": i } as CSSProperties}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      {/* Roast + tips */}
      {tipsOgDiss ? (
        <div className="mt-auto min-w-0 space-y-2.5">
          <figure className="relative min-w-0 overflow-hidden rounded-[20px] border border-rose-400/25 bg-[linear-gradient(135deg,rgb(244_63_94/0.16),rgb(244_63_94/0.04))] p-4">
            <span aria-hidden="true" className="mog-visning pointer-events-none absolute -top-3 right-3 text-[5rem] leading-none font-extrabold text-rose-400/15">
              ”
            </span>
            <figcaption className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-rose-300 uppercase">
              <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {tipsOgDiss.dissFraLys ? t("Dagens lys-diss", "Lighting roast") : t("Dagens diss", "Roast of the round")}
            </figcaption>
            <blockquote className="relative mt-2 break-words text-[16px] leading-6 font-semibold text-white sm:text-[17px]">
              {en ? `“${tipsOgDiss.diss}”` : `«${tipsOgDiss.diss}»`}
            </blockquote>
          </figure>

          <div className="min-w-0 rounded-[20px] border border-white/[0.07] bg-[#17181b]/70 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-[#a3e635] uppercase">
              <Lightbulb className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t("Slik mogger du mer", "How to mog harder")}
            </p>
            <ol className="mt-2.5 space-y-2 text-[13px] leading-5 text-[#c3c3c8]">
              {tipsOgDiss.tips.map((tip, i) => (
                <li key={i} className="flex min-w-0 gap-2.5">
                  <span className="mog-visning mt-px shrink-0 text-[11px] font-extrabold text-[#bef264]">{i + 1}</span>
                  <span className="min-w-0 break-words">{tip}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : null}
    </section>
  )
}

export function MoggernResultat({
  kode,
  runde,
  deltakere,
  rapporter,
  meg,
  erVert,
  onOmkamp,
  solo = false,
  soloResultat = null,
  onTilbakeTilRom,
  bilder = {},
  stilling = {},
  dagensBeste = null,
}: {
  kode: string
  runde: number
  deltakere: MoggernDeltaker[]
  rapporter: Record<string, MoggernRapport>
  meg: string | null
  erVert: boolean
  onOmkamp: () => void
  solo?: boolean
  soloResultat?: SpillerSluttResultat | null
  onTilbakeTilRom?: () => void
  bilder?: Record<string, string | null>
  stilling?: Record<string, number>
  dagensBeste?: { poeng: number; nyRekord: boolean } | null
}) {
  const sprak = useSprak()
  const t = useT()
  const en = sprak === "en"
  const [lasterKort, setLasterKort] = useState(false)
  const [delerKort, setDelerKort] = useState(false)
  const [deltStatus, setDeltStatus] = useState<string | null>(null)
  const utfall = useMemo(() => {
    if (solo && soloResultat) {
      return {
        spillere: [soloResultat],
        vinnerId: null,
        uavgjort: false,
        beggeHarResultat: !!soloResultat.offisiell?.ok,
      }
    }
    return regnDuellUtfall(deltakere, rapporter)
  }, [solo, soloResultat, deltakere, rapporter])

  const fro = solo ? `solo:${kode}:${runde}` : `${kode}:${runde}`

  useEffect(() => {
    lyder.seier()
  }, [runde, solo])

  const hovedLinje = useMemo(() => {
    if (solo) {
      const s = utfall.spillere[0]
      if (!s?.offisiell?.ok) {
        return en ? "Solo test done! Too few valid frontal frames." : "Solo-testen er ferdig! For få gyldige frontale bilder."
      }
      const rang = rangForPoeng(s.offisiell.total, sprak)
      return en
        ? `${s.deltaker.navn} scored ${formaterMoggernPoeng(s.offisiell.total, "en")}/10 — ${rang.tittel}!`
        : `${s.deltaker.navn} landet på ${formaterMoggernPoeng(s.offisiell.total)}/10 — ${rang.tittel}!`
    }
    if (!utfall.beggeHarResultat || utfall.spillere.length !== 2) {
      return en
        ? "Round over! One of you was too camera-shy to score (too few frontal frames)."
        : "Runden er ferdig! En eller begge hadde for få gyldige frontale bilder."
    }
    const [a, b] = utfall.spillere
    return vinnerLinje(
      { navn: a.deltaker.navn, poeng: a.offisiell!.total },
      { navn: b.deltaker.navn, poeng: b.offisiell!.total },
      sprak,
      fro,
    )
  }, [solo, utfall, en, sprak, fro])

  const stillingTekst = useMemo(() => {
    if (solo || deltakere.length !== 2) return null
    const s0 = stilling[deltakere[0].id] ?? 0
    const s1 = stilling[deltakere[1].id] ?? 0
    if (s0 + s1 === 0) return null
    return `${deltakere[0].navn} ${s0} – ${s1} ${deltakere[1].navn}`
  }, [solo, deltakere, stilling])

  const kanLasteNedKort = utfall.spillere.some((s) => s.offisiell?.ok)

  const byggKortInput = useCallback((): DuellKortInput => {
    const kortSpillere: DuellKortSpiller[] = utfall.spillere
      .filter((s) => s.offisiell?.ok)
      .map((s) => {
        const maaling = s.offisiell!
        const mot = utfall.spillere.find((x) => x.deltaker.id !== s.deltaker.id)
        const motPoeng = mot?.offisiell?.ok ? mot.offisiell.total : null
        const moggetMed =
          !solo && typeof motPoeng === "number"
            ? Math.max(0, Math.round((motPoeng - maaling.total) * 10) / 10)
            : undefined
        const td = lagTipsOgDiss({
          delpoeng: maaling.delpoeng,
          lysStatus: maaling.lysStatus,
          kvalitet: maaling.kvalitet,
          total: maaling.total,
          moggetMed,
          fro: `${fro}:${s.deltaker.id}`,
          sprak,
        })
        return {
          navn: s.deltaker.navn,
          poeng: maaling.total,
          erVinner: !solo && utfall.vinnerId === s.deltaker.id,
          bildeUrl: bilder[s.deltaker.id] ?? null,
          diss: td.diss,
          finisherBonus: maaling.finisherBonus,
        }
      })
    return {
      tittel: solo ? null : hovedLinje,
      underTittel: solo
        ? en
          ? "Moggern (Solo test) · thodh.com"
          : "Moggern (Solo-test) · thodh.com"
        : `Moggern · thodh.com${stillingTekst ? ` · ${stillingTekst}` : ""}`,
      spillere: kortSpillere,
      filnavn: solo ? `moggern-solo-${kode.toLowerCase()}.png` : `moggern-duell-${kode.toLowerCase()}-r${runde + 1}.png`,
      sprak,
    }
  }, [utfall, fro, solo, bilder, hovedLinje, kode, runde, stillingTekst, sprak, en])

  const lastNedKort = useCallback(async () => {
    if (!kanLasteNedKort || lasterKort) return
    setLasterKort(true)
    try {
      await lastNedDuellKortPng(byggKortInput())
    } finally {
      setLasterKort(false)
    }
  }, [kanLasteNedKort, lasterKort, byggKortInput])

  const delKort = useCallback(async () => {
    if (!kanLasteNedKort || delerKort) return
    setDelerKort(true)
    try {
      const res = await delDuellKortPng({
        ...byggKortInput(),
        tekst: deleTekstForKort(solo, sprak),
      })
      if (res === "kopiert") {
        setDeltStatus(en ? "Image copied ✓" : "Bilde kopiert ✓")
        window.setTimeout(() => setDeltStatus(null), 2200)
      } else if (res === "lastet-ned") {
        setDeltStatus(en ? "Image downloaded ✓" : "Bilde lastet ned ✓")
        window.setTimeout(() => setDeltStatus(null), 2200)
      } else if (res === "delt") {
        setDeltStatus(en ? "Shared ✓" : "Delt ✓")
        window.setTimeout(() => setDeltStatus(null), 1800)
      }
    } finally {
      setDelerKort(false)
    }
  }, [kanLasteNedKort, delerKort, byggKortInput, solo, sprak, en])

  // The VS scoreboard only shows when both players got a real score.
  const tavle = !solo && utfall.spillere.length === 2 && utfall.beggeHarResultat ? utfall.spillere : null

  return (
    <section className="flex w-full min-w-0 flex-col gap-4 sm:gap-5" aria-live="polite">
      <div className={`${MFLATE} mog-spot mel-inn min-w-0 overflow-hidden px-4 py-6 text-center sm:px-8 sm:py-9`}>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <p className={METIKETT}>
            {solo ? t("Solo-test · resultat", "Solo test · result") : en ? `Round ${runde + 1} · result` : `Runde ${runde + 1} · resultat`}
          </p>
          {stillingTekst ? (
            <span className="inline-flex max-w-full items-center rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-semibold text-white/85 tabular-nums">
              <span className="truncate">{stillingTekst}</span>
            </span>
          ) : null}
          {dagensBeste ? (
            <span
              className={`inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                dagensBeste.nyRekord ? "bg-[#bef264] text-[#18191b]" : "border border-white/10 bg-white/[0.05] text-white/75"
              }`}
            >
              <Trophy className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {dagensBeste.nyRekord
                  ? en
                    ? `New daily best: ${formaterMoggernPoeng(dagensBeste.poeng, "en")}`
                    : `Ny dagsrekord: ${formaterMoggernPoeng(dagensBeste.poeng)}`
                  : en
                    ? `Today’s best: ${formaterMoggernPoeng(dagensBeste.poeng, "en")}`
                    : `Dagens beste: ${formaterMoggernPoeng(dagensBeste.poeng)}`}
              </span>
            </span>
          ) : null}
        </div>

        {tavle ? (
          <div className="mx-auto mt-5 grid max-w-xl grid-cols-[1fr_auto_1fr] items-end gap-3 sm:gap-6">
            <TavleSide
              navn={tavle[0].deltaker.navn}
              poeng={tavle[0].offisiell?.ok ? tavle[0].offisiell.total : null}
              vinner={utfall.vinnerId === tavle[0].deltaker.id}
              side="v"
            />
            <span className="mog-visning mb-2 rounded-full border border-white/10 bg-[#17181b] px-2.5 py-1 text-[11px] font-extrabold tracking-[0.1em] text-white/60">
              VS
            </span>
            <TavleSide
              navn={tavle[1].deltaker.navn}
              poeng={tavle[1].offisiell?.ok ? tavle[1].offisiell.total : null}
              vinner={utfall.vinnerId === tavle[1].deltaker.id}
              side="h"
            />
          </div>
        ) : null}

        <h2
          className={`mog-visning mx-auto max-w-2xl break-words font-extrabold tracking-[-0.045em] text-white ${
            tavle ? "mt-5 text-[1.2rem] leading-[1.2] sm:text-[1.7rem]" : "mt-3 text-[1.45rem] leading-[1.15] sm:text-[2.2rem]"
          }`}
        >
          {hovedLinje}
        </h2>

        <div className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-2.5">
          {solo ? (
            <>
              <button type="button" onClick={onOmkamp} className={`${MKNAPP} px-6`}>
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("Prøv igjen (15 s)", "Run it back (15 s)")}
              </button>
              {onTilbakeTilRom ? (
                <button type="button" onClick={onTilbakeTilRom} className={`${MKNAPP_SEKUNDAR} px-5`}>
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t("Tilbake til rommet", "Back to room")}
                </button>
              ) : null}
            </>
          ) : erVert ? (
            <button type="button" onClick={onOmkamp} className={`${MKNAPP} px-7`}>
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t("Omkamp", "Rematch")}
            </button>
          ) : (
            <span className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] px-4 py-2 text-center text-xs leading-4 text-[#a5a5ac]">
              {t("Venter på at verten starter omkamp …", "Waiting for the host to start the rematch …")}
            </span>
          )}
          {kanLasteNedKort ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void delKort()}
                disabled={delerKort}
                className={`${MKNAPP_SEKUNDAR} flex-1 px-4 sm:flex-none sm:px-5`}
              >
                {delerKort ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                ) : deltStatus ? (
                  <Check className="h-4 w-4 shrink-0 text-[#bef264]" aria-hidden="true" />
                ) : (
                  <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span aria-live="polite">{deltStatus ?? t("Del resultat", "Share result")}</span>
              </button>
              <button
                type="button"
                onClick={() => void lastNedKort()}
                disabled={lasterKort}
                aria-label={t("Last ned bilde", "Download image")}
                title={t("Last ned bilde", "Download image")}
                className={`${MKNAPP_SEKUNDAR} w-12 shrink-0 px-0`}
              >
                {lasterKort ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className={solo ? "mx-auto w-full min-w-0 max-w-xl" : "grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-2"}>
        {utfall.spillere.map((s) => {
          const mot = utfall.spillere.find((x) => x.deltaker.id !== s.deltaker.id)
          return (
            <SpillerResultatKort
              key={s.deltaker.id}
              res={s}
              erMeg={s.deltaker.id === meg}
              erVinner={!solo && utfall.vinnerId === s.deltaker.id}
              motstanderNavn={mot?.deltaker.navn ?? t("Motstanderen", "Opponent")}
              motstanderPoeng={mot?.offisiell?.ok ? mot.offisiell.total : null}
              bildeUrl={bilder[s.deltaker.id] ?? null}
              solo={solo}
              fro={fro}
            />
          )
        })}
      </div>

      <p className="mx-auto max-w-xl text-center text-xs leading-5 text-[#8c8c94]">
        {en ? ANSVARSFRASKRIVELSE_PAAMINNELSE_EN : ANSVARSFRASKRIVELSE_PAAMINNELSE}
      </p>
    </section>
  )
}
