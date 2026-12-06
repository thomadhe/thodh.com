"use client"

import { ArrowRight, Check, Lock, Play, RotateCw, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useSprak, useT, type Sprak } from "@/lib/sprak"
import { formaterDato, iDagOslo, leggTilDager } from "../lib/dag"
import { useDagligTilstand, useResultater, type Resultat } from "../lib/lagring"
import { lyder } from "../lib/lyd"
import {
  belopFor,
  BOKSTAVER,
  delTekst,
  emojiRad,
  etikettFor,
  formaterKr,
  kortKr,
  MILLIONAERN_START,
  MILLIONAERN_VIDEO,
  riktigeAv,
  STEG,
  STIGE,
  statusFor,
  type MSvar,
  type MTilstand,
  type MVisning,
} from "../lib/millionaern"
import { spillSpor } from "../lib/resultat-klient"
import { DelKnapp } from "./spill-ramme"
import { spillskrift } from "./skrift"

// Millionærn: fifteen questions up a money ladder, one wrong answer ends the run. The page holds no questions;
// the server sends the current one (options in the day's secret order) and, once a step is answered, which option
// was right. Everything it sends is the whole run (`MTilstand`), which the page keeps as it is.

type Tilstand = {
  v: 1
  sporsmal: MVisning[]
  svar: MSvar[]
  /** How many answers the player has moved on from. One less than `svar.length` while an answer is shown. */
  videre: number
  resultat: Resultat
}

const tom = (): Tilstand => ({ v: 1, sporsmal: [], svar: [], videre: 0, resultat: { status: "pagar" } })

type Svar = { tilstand: MTilstand; utakt?: boolean }
const spor = (body: Record<string, unknown>) => spillSpor<Svar>("millionaern", "/spill/api/millionaern", body)

const FLATE = "rounded-[28px] border border-white/[0.07] bg-[var(--spill-flate)]"
const GULL = "#fcd34d"
const GRONN = "#34d399"
const ROD = "#f43f5e"
const HOVEDKNAPP =
  "inline-flex h-14 w-full touch-manipulation items-center justify-center gap-2 rounded-2xl text-base font-semibold shadow-[0_10px_30px_-12px_rgb(0_0_0/0.8)] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"

/** The pause between locking an answer and the reveal. It grows up the ladder; the server answers well within it. */
const spenning = (steg: number) => 650 + steg * 75

/** Resolves with `p`, but no sooner than `ms` from now. */
async function minst<T>(p: Promise<T>, ms: number): Promise<T> {
  const [svar] = await Promise.all([p, new Promise((r) => setTimeout(r, ms))])
  return svar
}

function resultatFor(ts: MTilstand): Resultat {
  if (!ts.ferdig) return { status: "pagar", etikett: `${ts.svar.length}/${STEG} svar` }
  return { status: statusFor(ts.riktige), etikett: etikettFor(ts.riktige), poeng: ts.riktige }
}

/** The local state after the server's view of the run; `videre` decides which answer (if any) is still shown. */
function anvend(ts: MTilstand, videre: number): Tilstand {
  return { v: 1, sporsmal: ts.sporsmal, svar: ts.svar, videre: Math.max(0, Math.min(videre, ts.svar.length)), resultat: resultatFor(ts) }
}

const tekstFor = (q: MVisning, sprak: Sprak) => (sprak === "en" ? q.en : q)
const kr = (n: number, sprak: Sprak) => formaterKr(n, sprak)
/** Ladder amounts in the chips: in full up to 500 000, the million short. */
const stigeKr = (n: number, sprak: Sprak) => (n >= 1_000_000 ? kortKr(n, sprak) : new Intl.NumberFormat(sprak === "en" ? "en-GB" : "nb-NO").format(n))

/**
 * The ladder, compact: five amounts around the current step (the past one, this one, the next three) and a thin
 * bar with all fifteen steps under it. `utfall` colours the current step once its answer is known.
 */
function Stige({ aktiv, riktige, utfall }: { aktiv: number; riktige: number; utfall?: "riktig" | "feil" }) {
  const sprak = useSprak()
  const t = useT()
  const fra = Math.max(0, Math.min(aktiv - 1, STEG - 5))
  const vindu = STIGE.slice(fra, fra + 5).map((belop, i) => ({ belop, i: fra + i }))
  return (
    <div role="group" className="flex flex-col gap-2" aria-label={t(`Trinn ${aktiv + 1} av ${STEG}`, `Step ${aktiv + 1} of ${STEG}`)}>
      <ol className="grid grid-cols-5 gap-1">
        {vindu.map(({ belop, i }) => {
          const na = i === aktiv
          const klart = i < riktige
          const farge = na ? (utfall === "feil" ? ROD : utfall === "riktig" ? GRONN : GULL) : undefined
          return (
            <li
              key={i}
              aria-current={na ? "step" : undefined}
              className={`flex h-11 min-w-0 flex-col items-center justify-center rounded-xl border leading-none transition-colors duration-300 ${
                na ? "border-transparent text-blekk" : klart ? "border-white/[0.06] bg-white/[0.03] text-[#6ee7b7]" : "border-white/[0.06] bg-white/[0.02] text-neutral-500"
              }`}
              style={na ? { background: farge } : undefined}
            >
              <span className={`text-[9px] font-semibold tracking-[0.12em] uppercase ${na ? "opacity-70" : "opacity-60"}`}>{i + 1}</span>
              <span className={`mt-1 max-w-full truncate px-0.5 text-[12px] tabular-nums sm:text-[13px] ${na ? "font-bold" : "font-medium"}`}>{stigeKr(belop, sprak)}</span>
            </li>
          )
        })}
      </ol>
      <div className="flex gap-[3px]" aria-hidden="true">
        {STIGE.map((_, i) => (
          <span
            key={i}
            className="h-1 flex-1 rounded-full transition-colors duration-300"
            style={{
              background:
                i === aktiv
                  ? utfall === "feil"
                    ? ROD
                    : utfall === "riktig"
                      ? GRONN
                      : GULL
                  : i < riktige
                    ? GRONN
                    : i === STEG - 1
                      ? "rgb(252 211 77 / 0.28)"
                      : "rgb(255 255 255 / 0.09)",
            }}
          />
        ))}
      </div>
    </div>
  )
}

type Tilstandsnavn = "ledig" | "valgt" | "laast" | "riktig" | "feilvalgt" | "annen"

/** One of the four options. Big, labelled A–D, and wrapping long text instead of cutting it. */
function Alternativ({
  bokstav,
  tekst,
  tilstand,
  onClick,
  deaktivert,
}: {
  bokstav: string
  tekst: string
  tilstand: Tilstandsnavn
  onClick?: () => void
  deaktivert: boolean
}) {
  const ramme: Record<Tilstandsnavn, string> = {
    ledig: "border-white/10 bg-[rgb(0_0_0/0.22)] text-neutral-900 hover:border-white/25 hover:bg-[rgb(0_0_0/0.3)]",
    valgt: "border-[#fcd34d] bg-[rgb(252_211_77/0.1)] text-neutral-950 shadow-[0_0_0_1px_#fcd34d]",
    laast: "border-[#fcd34d] bg-[rgb(252_211_77/0.18)] text-neutral-950 shadow-[0_0_0_1px_#fcd34d,0_0_24px_-6px_#fcd34d]",
    riktig: "border-[#34d399] bg-[rgb(52_211_153/0.16)] text-neutral-950 shadow-[0_0_0_1px_#34d399]",
    feilvalgt: "border-[#f43f5e] bg-[rgb(244_63_94/0.16)] text-neutral-950 shadow-[0_0_0_1px_#f43f5e]",
    annen: "border-white/[0.05] bg-[rgb(0_0_0/0.12)] text-neutral-500",
  }
  const merke: Record<Tilstandsnavn, string> = {
    ledig: "bg-white/[0.07] text-neutral-700",
    valgt: "bg-[#fcd34d] text-blekk",
    laast: "bg-[#fcd34d] text-blekk motion-safe:animate-pulse",
    riktig: "bg-[#34d399] text-blekk",
    feilvalgt: "bg-[#f43f5e] text-white",
    annen: "bg-white/[0.04] text-neutral-500",
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deaktivert}
      aria-pressed={tilstand === "valgt" || tilstand === "laast" ? true : undefined}
      className={`flex min-h-[3.4rem] w-full touch-manipulation items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-[background-color,border-color,box-shadow,color,opacity] duration-200 select-none disabled:cursor-default ${ramme[tilstand]}`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors ${merke[tilstand]} ${
          tilstand === "riktig" || tilstand === "feilvalgt" ? "mel-pop" : ""
        }`}
        aria-hidden="true"
      >
        {tilstand === "riktig" ? <Check className="h-4 w-4" strokeWidth={3} /> : tilstand === "feilvalgt" ? <X className="h-4 w-4" strokeWidth={3} /> : bokstav}
      </span>
      <span className="sr-only">{bokstav}: </span>
      <span className="min-w-0 flex-1 text-[15px] leading-snug font-medium [overflow-wrap:anywhere]">{tekst}</span>
    </button>
  )
}

function VideoLenke({ className = "" }: { className?: string }) {
  const t = useT()
  return (
    <a href={MILLIONAERN_VIDEO} target="_blank" rel="noopener" className={`inline-flex items-center gap-1.5 font-medium text-neutral-800 hover:underline ${className}`}>
      <Play className="h-3.5 w-3.5 fill-current text-rose-500" aria-hidden="true" />
      {t("Se historien bak", "See the story behind it")}
    </a>
  )
}

export function Millionaern({ dato, repris = false }: { dato: string; repris?: boolean }) {
  const { verdi: t, lastet, oppdater } = useDagligTilstand<Tilstand>("millionaern", dato, tom)
  const sprak = useSprak()
  const tr = useT()
  // The first question before anything is answered stays in memory only, so opening the game marks no day as begun.
  const [forste, setForste] = useState<MVisning | null>(null)
  const [valgt, setValgt] = useState<number | null>(null)
  const [laast, setLaast] = useState<number | null>(null)
  const [henter, setHenter] = useState(false)
  const [feil, setFeil] = useState<string | null>(null)
  const [fersk, setFersk] = useState<number | null>(null)
  const montert = useRef(true)
  // Guards against a second lock-in from the same tap burst, before the state above has re-rendered.
  const iGang = useRef(false)
  const handling = useRef<HTMLDivElement>(null)

  useEffect(() => {
    montert.current = true
    return () => {
      montert.current = false
    }
  }, [])

  const ferdig = t.resultat.status !== "pagar"
  const sporsmal = t.sporsmal.length ? t.sporsmal : forste ? [forste] : []
  const visNr = t.videre < t.svar.length ? t.videre : null
  const nr = visNr ?? t.svar.length
  const q = sporsmal[nr] as MVisning | undefined
  const begynt = t.svar.length > 0 || forste !== null

  const hent = async () => {
    if (henter) return
    setHenter(true)
    setFeil(null)
    try {
      const { tilstand: ts } = await spor({ type: "start", dato })
      if (!montert.current) return
      // Progress on the server (another device, or a damaged copy here) replaces what this device has.
      if (ts.svar.length || t.svar.length) oppdater(() => anvend(ts, ts.svar.length))
      else setForste(ts.sporsmal[0] ?? null)
    } catch (e) {
      if (montert.current) setFeil((e as Error).message)
    } finally {
      if (montert.current) setHenter(false)
    }
  }

  const las = async (valg: number) => {
    if (iGang.current || laast !== null || henter || visNr !== null || ferdig || !q) return
    iGang.current = true
    const steg = t.svar.length
    setLaast(valg)
    setFeil(null)
    lyder.velg()
    try {
      const svar = await minst(spor({ type: "svar", dato, steg, valg }), spenning(steg))
      if (!montert.current) return
      const ts = svar.tilstand
      if (svar.utakt) {
        // The server has this run further along (another tab or device): show it as it stands.
        oppdater(() => anvend(ts, ts.svar.length))
      } else {
        setFersk(steg)
        oppdater(() => anvend(ts, steg))
        const s = ts.svar[steg]
        if (s.valg !== s.fasit) lyder.feil()
        else if (steg === STEG - 1) lyder.seier()
        else lyder.riktig()
      }
      setForste(null)
    } catch (e) {
      if (montert.current) setFeil((e as Error).message)
    } finally {
      iGang.current = false
      if (montert.current) {
        setLaast(null)
        setValgt(null)
      }
    }
  }

  const velg = (i: number) => {
    if (laast !== null || visNr !== null) return
    // A second tap on the chosen answer locks it in, like the button.
    if (valgt === i) {
      void las(i)
      return
    }
    setValgt(i)
    lyder.tikk(0.3)
  }

  const videre = () => {
    oppdater((x) => (x.videre < x.svar.length ? { ...x, videre: x.videre + 1 } : x))
    // The next question starts at the ladder; on a phone the player has often scrolled down to the options.
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  }

  // Keyboard: 1–4 or A–D picks, Enter locks in or moves on. The listener reads the latest render through a ref.
  const tasteRef = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    tasteRef.current = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !q || (ferdig && visNr === null)) return
      const mal = e.target as HTMLElement | null
      if (mal && (mal.tagName === "INPUT" || mal.tagName === "TEXTAREA" || mal.isContentEditable)) return
      const tast = e.key.toLowerCase()
      const tall = ["1", "2", "3", "4"].indexOf(tast)
      const i = tall >= 0 ? tall : ["a", "b", "c", "d"].indexOf(tast)
      if (i >= 0 && visNr === null && laast === null) {
        e.preventDefault()
        setValgt(i)
        lyder.tikk(0.3)
      } else if (tast === "enter" && mal?.tagName !== "BUTTON" && mal?.tagName !== "A") {
        if (visNr !== null) videre()
        else if (valgt !== null) void las(valgt)
      }
    }
  })
  useEffect(() => {
    const ved = (e: KeyboardEvent) => tasteRef.current(e)
    window.addEventListener("keydown", ved)
    return () => window.removeEventListener("keydown", ved)
  }, [])

  // While an answer is shown, the button that goes on takes focus (for keyboards and screen readers).
  useEffect(() => {
    if (visNr !== null) handling.current?.querySelector("button")?.focus({ preventScroll: true })
  }, [visNr])

  if (!lastet) return <div key="laster" className={`${spillskrift.className} h-[30rem] animate-pulse rounded-[28px] bg-white/5`} />

  if (ferdig && visNr === null) return <Oppsummering dato={dato} sporsmal={t.sporsmal} svar={t.svar} />

  if (!begynt) return <Intro henter={henter} feil={feil} start={() => void hent()} />

  // A run saved on this device without its current question (an old or damaged copy): the server has it.
  if (!q) {
    return (
      <div className={`${spillskrift.className} flex flex-col gap-3`}>
        <div className={`${FLATE} flex h-64 items-center justify-center p-6 text-center text-sm text-neutral-500`}>
          {feil ? <span className="text-rose-300">{feil}</span> : tr("Runden din venter på serveren.", "Your run is waiting on the server.")}
        </div>
        <button type="button" onClick={() => void hent()} disabled={henter} className={`${HOVEDKNAPP} bg-neutral-950 text-[#18191b]`}>
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          {henter ? tr("Henter …", "Fetching …") : tr("Fortsett", "Continue")}
        </button>
      </div>
    )
  }

  const vist = visNr !== null ? t.svar[visNr] : null
  const tekst = tekstFor(q, sprak)
  const belop = STIGE[nr]
  // Before the reveal the ladder shows what is held so far; after it, this step's outcome.
  const riktige = riktigeAv(t.svar.slice(0, vist ? nr + 1 : nr))
  const vistRiktig = vist ? vist.valg === vist.fasit : false
  const utfall = vist ? (vistRiktig ? "riktig" : "feil") : undefined
  const animer = vist !== null && fersk === visNr

  const tilstandFor = (i: number): Tilstandsnavn => {
    if (vist) return i === vist.fasit ? "riktig" : i === vist.valg ? "feilvalgt" : "annen"
    if (laast === i) return "laast"
    if (laast !== null) return "annen"
    return valgt === i ? "valgt" : "ledig"
  }

  return (
    <div className={`${spillskrift.className} flex flex-col gap-3`}>
      <p role="status" aria-live="polite" className="sr-only">
        {vist
          ? vistRiktig
            ? tr(`Riktig. Du har ${kr(belop, "no")}.`, `Correct. You have ${kr(belop, "en")}.`)
            : tr(
                `Feil. Riktig svar var ${BOKSTAVER[vist.fasit]}: ${q.a[vist.fasit]}. Du endte på ${kr(belopFor(riktige), "no")}.`,
                `Wrong. The answer was ${BOKSTAVER[vist.fasit]}: ${q.en.a[vist.fasit]}. You finished on ${kr(belopFor(riktige), "en")}.`,
              )
          : laast !== null
            ? tr(`Låst: ${BOKSTAVER[laast]}.`, `Locked in: ${BOKSTAVER[laast]}.`)
            : ""}
      </p>

      <Stige aktiv={nr} riktige={riktige} utfall={utfall} />

      <section
        key={`${nr}-${vist ? "svar" : "sporsmal"}`}
        className={`${FLATE} ${animer ? "" : "mel-inn"} relative overflow-hidden p-4 sm:p-6`}
        style={
          vist
            ? { backgroundImage: `radial-gradient(130% 80% at 0% 0%, ${vistRiktig ? GRONN : ROD}26, transparent 70%)` }
            : { backgroundImage: `radial-gradient(120% 70% at 100% 0%, ${GULL}14, transparent 70%)` }
        }
      >
        <div className="flex items-center justify-between gap-3 text-[13px] text-neutral-500">
          <span className="font-medium">
            {tr("Spørsmål", "Question")} {nr + 1}
            <span className="text-neutral-400">/{STEG}</span>
            {repris ? <span className="text-neutral-400"> · {tr("repris", "rerun")}</span> : null}
          </span>
          <span className="shrink-0 font-semibold tabular-nums" style={{ color: vist ? (vistRiktig ? GRONN : ROD) : GULL }}>
            {kr(belop, sprak)}
          </span>
        </div>
        <h2 className="mt-4 text-[clamp(1.15rem,5.1vw,1.45rem)] leading-[1.28] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere] text-neutral-950">
          {tekst.s}
        </h2>
        {vist ? (
          <p className={`mt-3 text-[15px] font-semibold ${animer ? "mel-pop" : ""}`} style={{ color: vistRiktig ? GRONN : ROD }}>
            {vistRiktig
              ? nr === STEG - 1
                ? tr("Riktig! Millionen er din.", "Correct! The million is yours.")
                : tr(`Riktig! Du har ${kr(belop, "no")}.`, `Correct! You have ${kr(belop, "en")}.`)
              : tr(`Feil. Du endte på ${kr(belopFor(riktige), "no")}.`, `Wrong. You finished on ${kr(belopFor(riktige), "en")}.`)}
          </p>
        ) : null}
      </section>

      <div className="flex flex-col gap-2" role="group" aria-label={tr("Svaralternativer", "Answer options")}>
        {tekst.a.map((a, i) => (
          <Alternativ
            key={`${nr}-${i}`}
            bokstav={BOKSTAVER[i]}
            tekst={a}
            tilstand={tilstandFor(i)}
            onClick={() => velg(i)}
            deaktivert={vist !== null || laast !== null}
          />
        ))}
      </div>

      {feil ? (
        <p className="text-center text-[13px] text-rose-300" role="alert">
          {feil}
        </p>
      ) : null}

      <div ref={handling} className="sticky bottom-3 z-10 pt-1">
        {vist ? (
          <button type="button" onClick={videre} className={`${HOVEDKNAPP} bg-neutral-950 text-[#18191b] hover:bg-white`}>
            {vistRiktig && nr < STEG - 1 ? (
              <>
                {tr("Neste spørsmål", "Next question")}
                <span className="font-normal opacity-60">· {kr(STIGE[nr + 1], sprak)}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            ) : (
              tr("Se resultatet", "See your result")
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => valgt !== null && void las(valgt)}
            disabled={valgt === null || laast !== null}
            className={`${HOVEDKNAPP} ${valgt !== null || laast !== null ? "bg-[#fcd34d] text-blekk hover:bg-[#fde68a]" : "bg-[#2c2e33] text-neutral-500"}`}
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            {laast !== null
              ? tr(`Låst: ${BOKSTAVER[laast]} …`, `Locked in: ${BOKSTAVER[laast]} …`)
              : valgt !== null
                ? tr(`Lås svar ${BOKSTAVER[valgt]}`, `Lock in ${BOKSTAVER[valgt]}`)
                : tr("Velg et svar", "Pick an answer")}
          </button>
        )}
      </div>
    </div>
  )
}

/** Before the first question: the whole ladder, the rules in short and the start button. */
function Intro({ henter, feil, start }: { henter: boolean; feil: string | null; start: () => void }) {
  const sprak = useSprak()
  const t = useT()
  return (
    <div className={`${spillskrift.className} mel-inn flex flex-col gap-3`}>
      <section className={`${FLATE} p-5 sm:p-6`} style={{ backgroundImage: `radial-gradient(120% 60% at 50% 0%, ${GULL}1f, transparent 70%)` }}>
        <p className="text-[13px] font-medium text-neutral-500">{t("Dagens stige", "Today's ladder")}</p>
        <h2 className="mt-1 text-[clamp(1.4rem,6vw,1.75rem)] leading-tight font-semibold tracking-[-0.015em] text-neutral-950">
          {t("Femten spørsmål. Ett feil, og det er over.", "Fifteen questions. One wrong, and it's over.")}
        </h2>
        <p className="mt-2 text-sm leading-6 text-neutral-600">
          {t(
            "Alle får de samme spørsmålene i dag. Velg et svar og lås det. Kommer du lengre enn de andre, vinner du dagen.",
            "Everyone gets the same questions today. Pick an answer and lock it in. Climb further than the rest and you win the day.",
          )}
        </p>
        <ol className="mt-5 flex flex-col-reverse gap-1" aria-label={t("Pengestigen", "The money ladder")}>
          {STIGE.map((belop, i) => (
            <li
              key={i}
              className={`flex h-7 items-center justify-between rounded-lg px-3 text-[13px] tabular-nums ${
                i === STEG - 1 ? "bg-[rgb(252_211_77/0.14)] font-semibold text-[#fde68a]" : i % 5 === 4 ? "bg-white/[0.04] text-neutral-800" : "text-neutral-600"
              }`}
            >
              <span className="text-neutral-400">{i + 1}</span>
              <span>{kr(belop, sprak)}</span>
            </li>
          ))}
        </ol>
      </section>
      {feil ? (
        <p className="text-center text-[13px] text-rose-300" role="alert">
          {feil}
        </p>
      ) : null}
      <div className="sticky bottom-3 z-10 pt-1">
        <button type="button" onClick={start} disabled={henter} className={`${HOVEDKNAPP} bg-[#fcd34d] text-blekk hover:bg-[#fde68a]`}>
          {henter ? t("Henter første spørsmål …", "Fetching the first question …") : feil ? t("Prøv igjen", "Try again") : t("Start", "Start")}
          {henter ? null : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      <p className="text-center text-xs text-neutral-500">
        {t("Kronene er på liksom.", "The kroner are pretend.")} <VideoLenke className="ml-2" />
      </p>
    </div>
  )
}

function streak(resultater: Record<string, Resultat>, iDag: string) {
  let n = 0
  const iDagFerdig = resultater[iDag] && resultater[iDag].status !== "pagar"
  for (let d = iDagFerdig ? iDag : leggTilDager(iDag, -1); d >= MILLIONAERN_START; d = leggTilDager(d, -1)) {
    const r = resultater[d]
    if (!r || r.status === "pagar") break
    n++
  }
  return n
}

function Statistikk() {
  const sprak = useSprak()
  const t = useT()
  const resultater = useResultater("millionaern")
  const ferdige = Object.values(resultater).filter((r) => r.status !== "pagar" && typeof r.poeng === "number")
  const snitt = ferdige.length ? ferdige.reduce((s, r) => s + (r.poeng ?? 0), 0) / ferdige.length : 0
  const beste = Math.max(0, ...ferdige.map((r) => r.poeng ?? 0))
  const tall = [
    { navn: t("Spilt", "Played"), verdi: String(ferdige.length) },
    { navn: t("Snitt trinn", "Avg. steps"), verdi: snitt.toLocaleString(sprak === "en" ? "en-GB" : "nb-NO", { maximumFractionDigits: 1 }) },
    { navn: t("Beste", "Best"), verdi: beste ? stigeKr(belopFor(beste), sprak) : "0" },
    { navn: t("På rad", "Streak"), verdi: String(streak(resultater, iDagOslo())) },
  ]
  return (
    <dl className="grid grid-cols-4 gap-1 text-center">
      {tall.map((x) => (
        <div key={x.navn} className="flex min-w-0 flex-col-reverse">
          <dt className="mt-1 text-[11px] font-medium text-neutral-400">{x.navn}</dt>
          <dd className="truncate text-lg font-semibold tabular-nums text-neutral-950">{x.verdi}</dd>
        </div>
      ))}
    </dl>
  )
}

function omtale(riktige: number, sprak: Sprak) {
  const en = sprak === "en"
  if (riktige >= STEG) return en ? "The whole ladder without a single slip." : "Hele stigen uten en eneste glipp."
  if (riktige >= 12) return en ? "Almost all the way to the top." : "Nesten helt til topps."
  if (riktige >= 8) return en ? "A solid climb." : "Godt klatret."
  if (riktige >= 4) return en ? "Not bad, but the ladder got steep." : "Ikke verst, men stigen ble bratt."
  if (riktige >= 1) return en ? "It ended early today." : "Det stoppet tidlig i dag."
  return en ? "The first step was a slippery one." : "Første trinn var glatt i dag."
}

function Oppsummering({ dato, sporsmal, svar }: { dato: string; sporsmal: MVisning[]; svar: MSvar[] }) {
  const sprak = useSprak()
  const t = useT()
  const riktige = riktigeAv(svar)
  const belop = belopFor(riktige)
  const toppen = riktige >= STEG
  const farge = toppen ? GULL : riktige >= 8 ? GRONN : riktige >= 1 ? "#e9e9eb" : ROD
  const del = delTekst(svar, sprak, formaterDato(dato, "kort", sprak))

  return (
    <div className={`${spillskrift.className} mel-inn flex flex-col gap-3`}>
      <section
        className={`${FLATE} px-5 pt-5 pb-6 text-center`}
        style={{ backgroundImage: `radial-gradient(120% 90% at 50% 0%, ${toppen ? GULL : GRONN}${toppen ? "40" : "1f"}, transparent 72%)` }}
      >
        <p className="text-[13px] font-medium text-neutral-500">
          {t("Dagens resultat", "Today's result")} · {formaterDato(dato, "kort", sprak)}
        </p>
        <p className="mt-3 text-[clamp(2.6rem,13vw,4rem)] leading-none font-bold tracking-[-0.04em] tabular-nums" style={{ color: farge }}>
          {kr(belop, sprak)}
        </p>
        <p className="mt-2 text-sm font-medium text-neutral-700 tabular-nums">
          {t(`${riktige} av ${STEG} trinn`, `${riktige} of ${STEG} steps`)}
        </p>
        <p className="mt-3 text-[15px] text-neutral-700">{omtale(riktige, sprak)}</p>
        <p className="mt-3 text-base tracking-[0.12em] break-all" aria-hidden="true">
          {emojiRad(svar)}
          {toppen ? " 🏆" : ""}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
          <DelKnapp tekst={del} />
          <VideoLenke className="text-sm" />
        </div>
      </section>

      <section className={`${FLATE} px-4 py-4`}>
        <Statistikk />
      </section>

      <ol className="flex flex-col gap-2">
        {svar.map((s, i) => {
          const q = sporsmal[i]
          if (!q) return null
          const tekst = tekstFor(q, sprak)
          const ok = s.valg === s.fasit
          return (
            <li key={i} className="flex items-start gap-3 rounded-[22px] border border-white/[0.06] bg-[var(--spill-flate)] px-4 py-3.5">
              <span
                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-blekk"
                style={{ background: ok ? GRONN : ROD }}
                aria-hidden="true"
              >
                {ok ? <Check className="h-4 w-4" strokeWidth={3} /> : <X className="h-4 w-4" strokeWidth={3} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] text-neutral-500 tabular-nums">
                  {i + 1} · {kr(STIGE[i], sprak)}
                </p>
                <p className="mt-0.5 text-sm leading-snug font-medium [overflow-wrap:anywhere] text-neutral-900">{tekst.s}</p>
                <p className="mt-1.5 text-[13px] leading-snug [overflow-wrap:anywhere] text-neutral-500">
                  {ok ? null : (
                    <span className="block">
                      {t("Ditt svar", "Your answer")}:{" "}
                      <span className="text-[#fda4af]">
                        {BOKSTAVER[s.valg]} · {tekst.a[s.valg]}
                      </span>
                    </span>
                  )}
                  <span className="block">
                    {t("Riktig", "Right answer")}:{" "}
                    <span className="font-semibold text-[#6ee7b7]">
                      {BOKSTAVER[s.fasit]} · {tekst.a[s.fasit]}
                    </span>
                  </span>
                </p>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
