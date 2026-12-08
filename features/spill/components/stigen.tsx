"use client"

import { ArrowRight, Check, CircleHelp, Coins, Dumbbell, Lock, Play, Redo2, RotateCw, Split, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useSprak, useT, type Sprak } from "@/lib/sprak"
import { formaterDato, iDagOslo, leggTilDager } from "../lib/dag"
import { useDagligTilstand, useResultater, type Resultat } from "../lib/lagring"
import { lyder } from "../lib/lyd"
import {
  belopFor,
  BOKSTAVER,
  brukteHjelpemidler,
  delTekst,
  emojiRad,
  etikettFor,
  formaterKr,
  kortKr,
  STIGEN_START,
  STIGEN_VIDEO,
  riktigeAv,
  STEG,
  STIGE,
  statusFor,
  type Hjelpemiddel,
  type MHjelp,
  type MOvelse,
  type MSvar,
  type MTilstand,
  type MVisning,
} from "../lib/stigen"
import { spillSpor } from "../lib/resultat-klient"
import { DelKnapp } from "./spill-ramme"
import { spillskrift } from "./skrift"

// Stigen: fifteen questions up a money ladder, one wrong answer ends the run. The page holds no questions;
// the server sends the current one (options in the day's secret order) and, once a step is answered, which option
// was right. Everything it sends is the whole run (`MTilstand`), which the page keeps as it is.

type Tilstand = {
  v: 1
  sporsmal: MVisning[]
  svar: MSvar[]
  /** How many answers the player has moved on from. One less than `svar.length` while an answer is shown. */
  videre: number
  resultat: Resultat
  /** The lifelines used (missing in runs saved before they came). */
  hjelp?: MHjelp
}

const tom = (): Tilstand => ({ v: 1, sporsmal: [], svar: [], videre: 0, resultat: { status: "pagar" }, hjelp: {} })

type Svar = { tilstand: MTilstand; utakt?: boolean }
const spor = (body: Record<string, unknown>) => spillSpor<Svar>("stigen", "/spill/api/stigen", body)

/**
 * Playing on after a lost run, for fun: the rest of the ladder with its answers and what was chosen. It lives only
 * in this browser under its own key, never in the day's result, so nothing here reaches history or a leaderboard.
 */
type Ovelse = { sporsmal: MOvelse[]; valg: number[]; aktiv: boolean }
const ovelseNokkel = (dato: string) => `thodh:stigen-ovelse:${dato}`

function lesOvelse(dato: string): Ovelse | null {
  try {
    const x = JSON.parse(localStorage.getItem(ovelseNokkel(dato)) ?? "null") as Ovelse | null
    return x && Array.isArray(x.sporsmal) && Array.isArray(x.valg) ? x : null
  } catch {
    return null
  }
}

function lagreOvelse(dato: string, o: Ovelse) {
  try {
    localStorage.setItem(ovelseNokkel(dato), JSON.stringify(o))
  } catch {
    // Practice is only a nicety; without storage it simply starts over on a reload.
  }
}

const ovelseRiktige = (o: Ovelse) => o.valg.filter((v, i) => v === o.sporsmal[i]?.fasit).length

const FLATE = "rounded-[28px] border border-white/[0.07] bg-[var(--spill-flate)]"
// The same calm look as Gjetteløs: grey surfaces, white for what is active, colour only for how an answer went.
const GRONN = "#34d399"
const GUL = "#facc15"
const ORANSJE = "#fb923c"
const ROD = "#f43f5e"
const STOR_KNAPP =
  "inline-flex h-14 w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-neutral-950 text-base font-semibold text-[#18191b] shadow-[0_1px_0_rgb(255_255_255/0.4)_inset] transition hover:bg-white active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"

/** A finished run's colour, on Gjetteløs's scale from green to red. */
const fargeFor = (riktige: number) => (riktige >= 12 ? GRONN : riktige >= 7 ? GUL : riktige >= 1 ? ORANSJE : ROD)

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
  return {
    v: 1,
    sporsmal: ts.sporsmal,
    svar: ts.svar,
    videre: Math.max(0, Math.min(videre, ts.svar.length)),
    resultat: resultatFor(ts),
    hjelp: ts.hjelp ?? {},
  }
}

const tekstFor = (q: MVisning, sprak: Sprak) => (sprak === "en" ? q.en : q)
const kr = (n: number, sprak: Sprak) => formaterKr(n, sprak)
/** Ladder amounts in the chips: in full up to 500 000, the million short. */
const stigeKr = (n: number, sprak: Sprak) => (n >= 1_000_000 ? kortKr(n, sprak) : new Intl.NumberFormat(sprak === "en" ? "en-GB" : "nb-NO").format(n))

/**
 * The ladder around the current step (the one before, this one, the next three) beside how many steps are climbed,
 * laid out like Gjetteløs's row of categories. `utfall` colours the current step once its answer is known.
 */
function Stige({ aktiv, riktige, utfall }: { aktiv: number; riktige: number; utfall?: "riktig" | "feil" }) {
  const sprak = useSprak()
  const t = useT()
  const fra = Math.max(0, Math.min(aktiv - 1, STEG - 5))
  const vindu = STIGE.slice(fra, fra + 5).map((belop, i) => ({ belop, i: fra + i }))
  return (
    <div className="flex items-stretch gap-2">
      <ol
        className="flex min-w-0 flex-1 gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-1"
        aria-label={t(`Trinn ${aktiv + 1} av ${STEG}`, `Step ${aktiv + 1} of ${STEG}`)}
      >
        {vindu.map(({ belop, i }) => {
          const na = i === aktiv
          const klart = i < riktige
          const utfallFarge = na && utfall ? (utfall === "feil" ? ROD : GRONN) : undefined
          return (
            <li
              key={i}
              aria-current={na ? "step" : undefined}
              className={`relative flex h-11 min-w-0 flex-1 items-center justify-center rounded-xl leading-none transition-colors duration-300 ${
                utfallFarge ? "text-blekk shadow-sm" : na ? "bg-neutral-950 text-[#18191b] shadow-sm" : klart ? "" : "text-neutral-400"
              }`}
              style={utfallFarge ? { background: utfallFarge } : klart && !na ? { color: GRONN } : undefined}
            >
              <span className={`max-w-full truncate px-0.5 text-[12px] tabular-nums sm:text-[13px] ${na ? "font-bold" : "font-semibold"}`}>
                {stigeKr(belop, sprak)}
              </span>
              {klart && !na ? <span className="absolute bottom-1 h-1 w-1 rounded-full" style={{ background: GRONN }} /> : null}
            </li>
          )
        })}
      </ol>
      <div className="flex w-[4.5rem] shrink-0 flex-col items-center justify-center rounded-2xl border border-white/[0.06] bg-white/[0.03] leading-none">
        <span className="text-[17px] font-semibold tabular-nums text-neutral-950">{riktige}</span>
        <span className="mt-1 text-[10px] font-medium tracking-[0.12em] text-neutral-400 uppercase">
          {t("av", "of")} {STEG}
        </span>
      </div>
    </div>
  )
}

type Tilstandsnavn = "ledig" | "valgt" | "laast" | "riktig" | "feilvalgt" | "annen" | "fjernet"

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
    ledig: "border-white/10 bg-[rgb(0_0_0/0.24)] text-neutral-900 hover:border-white/25 hover:bg-[rgb(0_0_0/0.3)]",
    valgt: "border-white/45 bg-[rgb(0_0_0/0.34)] text-neutral-950 shadow-[0_0_0_1px_rgb(255_255_255/0.45)]",
    laast: "border-white/45 bg-[rgb(0_0_0/0.34)] text-neutral-950 shadow-[0_0_0_1px_rgb(255_255_255/0.45)]",
    riktig: "border-[#34d399] bg-[rgb(52_211_153/0.16)] text-neutral-950 shadow-[0_0_0_1px_#34d399]",
    feilvalgt: "border-[#f43f5e] bg-[rgb(244_63_94/0.16)] text-neutral-950 shadow-[0_0_0_1px_#f43f5e]",
    annen: "border-white/[0.05] bg-[rgb(0_0_0/0.12)] text-neutral-500",
    fjernet: "border-dashed border-white/[0.06] bg-transparent text-neutral-400 opacity-50",
  }
  const merke: Record<Tilstandsnavn, string> = {
    ledig: "bg-white/[0.07] text-neutral-700",
    valgt: "bg-neutral-950 text-[#18191b]",
    laast: "bg-neutral-950 text-[#18191b] motion-safe:animate-pulse",
    riktig: "bg-[#34d399] text-blekk",
    feilvalgt: "bg-[#f43f5e] text-white",
    annen: "bg-white/[0.04] text-neutral-500",
    fjernet: "bg-transparent text-neutral-400",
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
      <span className="min-w-0 flex-1 text-[15px] leading-snug font-medium [overflow-wrap:anywhere]">
        {tilstand === "fjernet" ? <span className="sr-only">{tekst}</span> : tekst}
      </span>
    </button>
  )
}

/** The two lifelines, each once a run: spent ones stay in the row, struck through. */
function Hjelperad({
  hjelp,
  steg,
  aktiv,
  bruk,
}: {
  hjelp: MHjelp
  steg: number
  aktiv: boolean
  bruk: (h: Hjelpemiddel) => void
}) {
  const t = useT()
  const [forklar, setForklar] = useState(false)
  const sjanseNa = hjelp.sjanse === steg && hjelp.bom === undefined
  const knapper: { id: Hjelpemiddel; ikon: typeof Split; navn: string; hjelpTekst: string; brukt: boolean; pa: boolean }[] = [
    {
      id: "femti",
      ikon: Split,
      navn: "50/50",
      hjelpTekst: t("Tar bort to feil svar", "Removes two wrong answers"),
      brukt: hjelp.femti !== undefined,
      pa: hjelp.femti === steg,
    },
    {
      id: "sjanse",
      ikon: Redo2,
      navn: t("Ny sjanse", "Second chance"),
      hjelpTekst: t("Bommer du, får du prøve en gang til", "Miss, and you get one more try"),
      brukt: hjelp.sjanse !== undefined && !sjanseNa,
      pa: sjanseNa,
    },
  ]
  return (
    <div>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2" role="group" aria-label={t("Hjelpemidler, én gang hver", "Lifelines, once each")}>
        {knapper.map((k) => {
          const Ikon = k.ikon
          return (
            <button
              key={k.id}
              type="button"
              onClick={() => bruk(k.id)}
              disabled={!aktiv || k.brukt || k.pa}
              title={k.hjelpTekst}
              aria-label={`${k.navn}: ${k.hjelpTekst}${k.pa ? t(" (i bruk)", " (in use)") : k.brukt ? t(" (brukt)", " (used)") : ""}`}
              className={`flex h-11 touch-manipulation items-center justify-center gap-2 rounded-2xl border px-3 text-[14px] font-semibold transition select-none ${
                k.pa
                  ? "border-white/45 bg-[rgb(0_0_0/0.34)] text-neutral-950 shadow-[0_0_0_1px_rgb(255_255_255/0.45)]"
                  : k.brukt
                    ? "border-white/[0.05] bg-transparent text-neutral-400 line-through"
                    : "border-white/10 bg-white/[0.03] text-neutral-800 hover:border-white/25 hover:bg-white/[0.06] disabled:opacity-50"
              }`}
            >
              <Ikon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {k.navn}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setForklar((v) => !v)}
          aria-expanded={forklar}
          aria-controls="stigen-hjelp-forklaring"
          aria-label={t("Hva gjør hjelpemidlene?", "What do the lifelines do?")}
          title={t("Hva gjør hjelpemidlene?", "What do the lifelines do?")}
          className={`flex h-11 w-11 touch-manipulation items-center justify-center rounded-2xl border transition select-none ${
            forklar
              ? "border-white/45 bg-[rgb(0_0_0/0.34)] text-neutral-950"
              : "border-white/10 bg-white/[0.03] text-neutral-500 hover:border-white/25 hover:text-neutral-800"
          }`}
        >
          <CircleHelp className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {forklar ? (
        <div
          id="stigen-hjelp-forklaring"
          className="mel-pop mt-2 space-y-2 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-4 py-3 text-[13.5px] leading-snug text-neutral-700"
        >
          <p>
            <span className="font-semibold text-neutral-900">50/50</span>{" "}
            {t("tar bort to feil svar på spørsmålet du står på.", "removes two wrong answers from the question you're on.")}
          </p>
          <p>
            <span className="font-semibold text-neutral-900">{t("Ny sjanse", "Second chance")}</span>{" "}
            {t(
              "slår du på før du svarer. Bommer du, strykes det feile svaret og du får prøve en gang til. Svarer du riktig med en gang, er den likevel brukt.",
              "is turned on before you answer. If you miss, that answer is struck out and you get one more try. If you're right first time, it's still used up.",
            )}
          </p>
          <p className="text-neutral-500">
            {t("Begge kan brukes én gang per runde, også på samme spørsmål.", "Each can be used once a run, even on the same question.")}
          </p>
        </div>
      ) : null}
    </div>
  )
}

function VideoLenke({ className = "" }: { className?: string }) {
  const t = useT()
  return (
    <a href={STIGEN_VIDEO} target="_blank" rel="noopener" className={`inline-flex items-center gap-1.5 font-medium text-neutral-800 hover:underline ${className}`}>
      <Play className="h-3.5 w-3.5 fill-current text-rose-500" aria-hidden="true" />
      {t("Se historien bak", "See the story behind it")}
    </a>
  )
}

export function Stigen({ dato, repris = false }: { dato: string; repris?: boolean }) {
  const { verdi: t, lastet, oppdater } = useDagligTilstand<Tilstand>("stigen", dato, tom)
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
  // Playing on, read once per day from this browser so a round begun earlier picks up where it was.
  const [ovelseLest, setOvelseLest] = useState<{ dato: string; o: Ovelse | null } | null>(null)
  if (lastet && ovelseLest?.dato !== dato) setOvelseLest({ dato, o: lesOvelse(dato) })
  const ovelse = ovelseLest?.dato === dato ? ovelseLest.o : null
  const [henterOvelse, setHenterOvelse] = useState(false)
  const setOvelse = (o: Ovelse) => {
    setOvelseLest({ dato, o })
    lagreOvelse(dato, o)
  }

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
  const hjelp = t.hjelp ?? {}
  // The first try a second chance spent on the current step (shown red, can't be picked again).
  const bom = hjelp.sjanse === t.svar.length && visNr === null ? hjelp.bom : undefined
  const ute = (i: number) => (q?.fjernet?.includes(i) ?? false) || i === bom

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
      if (!svar.utakt && ts.svar.length === steg && ts.hjelp?.sjanse === steg && ts.hjelp.bom === valg) {
        // Wrong, but the second chance catches it: the step stays open without that option.
        oppdater(() => anvend(ts, steg))
        lyder.feil()
      } else if (svar.utakt) {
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

  const brukHjelp = async (hvilken: Hjelpemiddel) => {
    if (iGang.current || laast !== null || henter || visNr !== null || ferdig || !q) return
    iGang.current = true
    setHenter(true)
    setFeil(null)
    try {
      const svar = await spor({ type: "hjelp", dato, steg: t.svar.length, hjelp: hvilken })
      if (!montert.current) return
      const ts = svar.tilstand
      oppdater(() => anvend(ts, ts.svar.length))
      setForste(null)
      // An option 50/50 took away can't stay chosen.
      setValgt((v) => (v !== null && ts.sporsmal[ts.svar.length]?.fjernet?.includes(v) ? null : v))
      lyder.velg()
    } catch (e) {
      if (montert.current) setFeil((e as Error).message)
    } finally {
      iGang.current = false
      if (montert.current) setHenter(false)
    }
  }

  const velg = (i: number) => {
    if (laast !== null || visNr !== null || ute(i)) return
    // A second tap on the chosen answer locks it in, like the button.
    if (valgt === i) {
      void las(i)
      return
    }
    setValgt(i)
    lyder.tikk(0.3)
  }

  const spillVidere = async () => {
    if (ovelse) {
      setOvelse({ ...ovelse, aktiv: true })
      return
    }
    if (henterOvelse) return
    setHenterOvelse(true)
    setFeil(null)
    try {
      const svar = await spillSpor<{ ovelse: MOvelse[] }>("stigen", "/spill/api/stigen", { type: "ovelse", dato })
      if (montert.current) setOvelse({ sporsmal: svar.ovelse, valg: [], aktiv: true })
    } catch (e) {
      if (montert.current) setFeil((e as Error).message)
    } finally {
      if (montert.current) setHenterOvelse(false)
    }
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
      if (i >= 0 && visNr === null && laast === null && !ute(i)) {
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

  // Straight to the first question, as in Gjetteløs. It stays in memory until answered, so opening the game
  // marks no day as begun; a failed fetch waits for the player to try again.
  const autostart = useRef(false)
  useEffect(() => {
    if (!lastet || begynt || ferdig || autostart.current) return
    autostart.current = true
    void hent()
  })

  // While an answer is shown, the button that goes on takes focus (for keyboards and screen readers).
  useEffect(() => {
    if (visNr !== null) handling.current?.querySelector("button")?.focus({ preventScroll: true })
  }, [visNr])

  if (!lastet) return <div key="laster" className={`${spillskrift.className} h-[30rem] animate-pulse rounded-[28px] bg-white/5`} />

  if (ferdig && visNr === null) {
    if (ovelse?.aktiv) {
      return <OvelseRunde ovelse={ovelse} riktige={riktigeAv(t.svar)} endre={setOvelse} tilbake={() => setOvelse({ ...ovelse, aktiv: false })} />
    }
    return (
      <Oppsummering
        dato={dato}
        sporsmal={t.sporsmal}
        svar={t.svar}
        hjelp={hjelp}
        ovelse={ovelse}
        spillVidere={() => void spillVidere()}
        henterOvelse={henterOvelse}
        feil={feil}
      />
    )
  }

  // Before the first question is here, or a run saved on this device without its current question (an old or
  // damaged copy): the server has it.
  if (!q) {
    if (!feil && (henter || !begynt)) return <div key="henter" className={`${spillskrift.className} h-[30rem] animate-pulse rounded-[28px] bg-white/5`} />
    return (
      <div className={`${spillskrift.className} flex flex-col gap-3`}>
        <div className={`${FLATE} flex h-64 items-center justify-center p-6 text-center text-sm text-neutral-500`}>
          {feil ? <span className="text-rose-300">{feil}</span> : tr("Runden din venter på serveren.", "Your run is waiting on the server.")}
        </div>
        <button type="button" onClick={() => void hent()} disabled={henter} className={STOR_KNAPP}>
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          {henter ? tr("Henter …", "Fetching …") : begynt ? tr("Fortsett", "Continue") : tr("Prøv igjen", "Try again")}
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
    if (vist) return i === vist.fasit ? "riktig" : i === vist.valg || i === vist.bom ? "feilvalgt" : q.fjernet?.includes(i) ? "fjernet" : "annen"
    if (q.fjernet?.includes(i)) return "fjernet"
    if (i === bom) return "feilvalgt"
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
        className={`${FLATE} ${animer ? "" : "mel-inn"} relative overflow-hidden p-5 sm:p-6`}
        style={vist ? { backgroundImage: `radial-gradient(130% 85% at 0% 0%, ${vistRiktig ? GRONN : ROD}45, transparent 72%)` } : undefined}
      >
        <div className="flex items-center gap-3 text-[13px] text-neutral-500">
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <Coins className="h-4 w-4 shrink-0 text-neutral-700" aria-hidden="true" />
            <span className="truncate tabular-nums">
              {tr("For", "For")} {kr(belop, sprak)}
            </span>
          </span>
          <span className="shrink-0 text-right font-semibold tabular-nums text-neutral-800">
            {repris ? <span className="font-normal text-neutral-400">{tr("repris · ", "rerun · ")}</span> : null}
            {nr + 1}/{STEG}
          </span>
        </div>
        <h2 className="mt-6 text-[clamp(1.3rem,5.6vw,1.65rem)] leading-[1.22] font-semibold tracking-[-0.015em] [overflow-wrap:anywhere] text-neutral-950">
          {tekst.s}
        </h2>
        {!vist && bom !== undefined ? (
          <p className="mel-pop mt-3 text-[15px] font-semibold" style={{ color: ORANSJE }}>
            {tr("Feil, men du har én sjanse til.", "Wrong, but you have one more try.")}
          </p>
        ) : null}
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
            deaktivert={vist !== null || laast !== null || ute(i)}
          />
        ))}
      </div>

      <Hjelperad hjelp={hjelp} steg={nr} aktiv={!vist && laast === null && !henter} bruk={(h) => void brukHjelp(h)} />

      {feil ? (
        <p className="text-center text-[13px] text-rose-300" role="alert">
          {feil}
        </p>
      ) : null}

      <div ref={handling} className="sticky bottom-3 z-10 pt-1">
        {vist ? (
          <button type="button" onClick={videre} className={STOR_KNAPP}>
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
            className={STOR_KNAPP}
          >
            {valgt !== null || laast !== null ? <Lock className="h-4 w-4" aria-hidden="true" /> : null}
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

/**
 * Playing on after a miss: the rest of the ladder, one question at a time, with the answer shown after each. A wrong
 * answer doesn't stop it, there are no lifelines, and nothing is saved beyond this browser or counted anywhere.
 */
function OvelseRunde({ ovelse, riktige, endre, tilbake }: { ovelse: Ovelse; riktige: number; endre: (o: Ovelse) => void; tilbake: () => void }) {
  const sprak = useSprak()
  const tr = useT()
  const [valgt, setValgt] = useState<number | null>(null)
  // The answer just given, shown until the player moves on.
  const [vistNr, setVistNr] = useState<number | null>(null)
  const nr = vistNr ?? ovelse.valg.length
  const q = ovelse.sporsmal[nr] as MOvelse | undefined
  const handling = useRef<HTMLDivElement>(null)

  const svar = (i: number) => {
    if (vistNr !== null || !q) return
    const n = ovelse.valg.length
    endre({ ...ovelse, valg: [...ovelse.valg, i] })
    setVistNr(n)
    setValgt(null)
    if (i === q.fasit) lyder.riktig()
    else lyder.feil()
  }
  const velg = (i: number) => {
    if (vistNr !== null || q?.fjernet?.includes(i)) return
    if (valgt === i) svar(i)
    else {
      setValgt(i)
      lyder.tikk(0.3)
    }
  }
  const neste = () => {
    setVistNr(null)
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  }

  const tasteRef = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    tasteRef.current = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !q) return
      const mal = e.target as HTMLElement | null
      if (mal && (mal.tagName === "INPUT" || mal.tagName === "TEXTAREA" || mal.isContentEditable)) return
      const tast = e.key.toLowerCase()
      const tall = ["1", "2", "3", "4"].indexOf(tast)
      const i = tall >= 0 ? tall : ["a", "b", "c", "d"].indexOf(tast)
      if (i >= 0 && vistNr === null) {
        e.preventDefault()
        setValgt(i)
        lyder.tikk(0.3)
      } else if (tast === "enter" && mal?.tagName !== "BUTTON" && mal?.tagName !== "A") {
        if (vistNr !== null) neste()
        else if (valgt !== null) svar(valgt)
      }
    }
  })
  useEffect(() => {
    const ved = (e: KeyboardEvent) => tasteRef.current(e)
    window.addEventListener("keydown", ved)
    return () => window.removeEventListener("keydown", ved)
  }, [])
  useEffect(() => {
    if (vistNr !== null) handling.current?.querySelector("button")?.focus({ preventScroll: true })
  }, [vistNr])

  const merke = (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[12px] font-medium text-neutral-600">
      <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" />
      {tr("Spiller videre · teller ikke", "Playing on · doesn't count")}
    </span>
  )

  if (!q) {
    const fikk = ovelseRiktige(ovelse)
    return (
      <div className={`${spillskrift.className} mel-inn flex flex-col gap-3`}>
        <section className={`${FLATE} px-5 pt-5 pb-6 text-center`}>
          <div className="flex justify-center">{merke}</div>
          <p className="mt-4 text-[clamp(2.2rem,11vw,3.2rem)] leading-none font-bold tracking-[-0.03em] tabular-nums text-neutral-950">
            {fikk}/{ovelse.sporsmal.length}
          </p>
          <p className="mt-2 text-[15px] text-neutral-700">
            {tr(
              `riktige på resten av stigen. Dagens resultat står fortsatt på ${kr(belopFor(riktige), "no")}.`,
              `right on the rest of the ladder. Today's result still stands at ${kr(belopFor(riktige), "en")}.`,
            )}
          </p>
        </section>
        <button type="button" onClick={tilbake} className={STOR_KNAPP}>
          {tr("Tilbake til resultatet", "Back to your result")}
        </button>
      </div>
    )
  }

  const tekst = tekstFor(q, sprak)
  const vist = vistNr !== null ? ovelse.valg[vistNr] : null
  const vistRiktig = vist !== null && vist === q.fasit
  const tilstandFor = (i: number): Tilstandsnavn => {
    if (vist !== null) return i === q.fasit ? "riktig" : i === vist ? "feilvalgt" : "annen"
    return valgt === i ? "valgt" : "ledig"
  }
  const siste = nr === STEG - 1

  return (
    <div className={`${spillskrift.className} flex flex-col gap-3`}>
      <p role="status" aria-live="polite" className="sr-only">
        {vist !== null
          ? vistRiktig
            ? tr("Riktig.", "Correct.")
            : tr(`Feil. Riktig svar var ${BOKSTAVER[q.fasit]}: ${q.a[q.fasit]}.`, `Wrong. The answer was ${BOKSTAVER[q.fasit]}: ${q.en.a[q.fasit]}.`)
          : ""}
      </p>

      <Stige aktiv={q.steg} riktige={riktige} utfall={vist !== null ? (vistRiktig ? "riktig" : "feil") : undefined} />

      <section
        key={`${nr}-${vist !== null ? "svar" : "sporsmal"}`}
        className={`${FLATE} mel-inn relative overflow-hidden p-5 sm:p-6`}
        style={vist !== null ? { backgroundImage: `radial-gradient(130% 85% at 0% 0%, ${vistRiktig ? GRONN : ROD}45, transparent 72%)` } : undefined}
      >
        <div className="flex items-center gap-3 text-[13px] text-neutral-500">
          <span className="min-w-0 flex-1">{merke}</span>
          <span className="shrink-0 text-right font-semibold tabular-nums text-neutral-800">
            {q.steg + 1}/{STEG}
          </span>
        </div>
        <h2 className="mt-6 text-[clamp(1.3rem,5.6vw,1.65rem)] leading-[1.22] font-semibold tracking-[-0.015em] [overflow-wrap:anywhere] text-neutral-950">
          {tekst.s}
        </h2>
        {vist !== null ? (
          <p className="mel-pop mt-3 text-[15px] font-semibold" style={{ color: vistRiktig ? GRONN : ROD }}>
            {vistRiktig
              ? tr(`Riktig! Det hadde vært ${kr(STIGE[q.steg], "no")}.`, `Correct! That would have been ${kr(STIGE[q.steg], "en")}.`)
              : tr("Feil, men du kan spille videre.", "Wrong, but you can play on.")}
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
            deaktivert={vist !== null}
          />
        ))}
      </div>

      <div ref={handling} className="sticky bottom-3 z-10 pt-1">
        {vist !== null ? (
          <button type="button" onClick={neste} className={STOR_KNAPP}>
            {siste ? (
              tr("Se hvordan det gikk", "See how it went")
            ) : (
              <>
                {tr("Neste spørsmål", "Next question")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        ) : (
          <button type="button" onClick={() => valgt !== null && svar(valgt)} disabled={valgt === null} className={STOR_KNAPP}>
            {valgt !== null ? <Lock className="h-4 w-4" aria-hidden="true" /> : null}
            {valgt !== null ? tr(`Lås svar ${BOKSTAVER[valgt]}`, `Lock in ${BOKSTAVER[valgt]}`) : tr("Velg et svar", "Pick an answer")}
          </button>
        )}
        <button type="button" onClick={tilbake} className="mt-2 w-full py-1.5 text-center text-[13px] font-medium text-neutral-500 hover:text-neutral-800">
          {tr("Tilbake til resultatet", "Back to your result")}
        </button>
      </div>
    </div>
  )
}

function streak(resultater: Record<string, Resultat>, iDag: string) {
  let n = 0
  const iDagFerdig = resultater[iDag] && resultater[iDag].status !== "pagar"
  for (let d = iDagFerdig ? iDag : leggTilDager(iDag, -1); d >= STIGEN_START; d = leggTilDager(d, -1)) {
    const r = resultater[d]
    if (!r || r.status === "pagar") break
    n++
  }
  return n
}

function Statistikk() {
  const sprak = useSprak()
  const t = useT()
  const resultater = useResultater("stigen")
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

/** The way into playing on after a miss, or how it went once the rest of the ladder is done. */
function SpillVidere({ ovelse, spillVidere, henter, feil }: { ovelse: Ovelse | null; spillVidere: () => void; henter: boolean; feil: string | null }) {
  const t = useT()
  const ferdig = ovelse !== null && ovelse.valg.length >= ovelse.sporsmal.length
  if (ferdig) {
    return (
      <p className="flex items-center justify-center gap-1.5 text-center text-[13px] text-neutral-500">
        <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" />
        {t(
          `Du spilte videre: ${ovelseRiktige(ovelse)} av ${ovelse.sporsmal.length} riktige (teller ikke)`,
          `You played on: ${ovelseRiktige(ovelse)} of ${ovelse.sporsmal.length} right (doesn't count)`,
        )}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={spillVidere}
        disabled={henter}
        className="inline-flex h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] text-[15px] font-semibold text-neutral-900 transition hover:border-white/25 hover:bg-white/[0.06] active:scale-[0.99] disabled:opacity-50"
      >
        <Dumbbell className="h-4 w-4" aria-hidden="true" />
        {henter
          ? t("Henter …", "Fetching …")
          : ovelse
            ? t(`Fortsett å spille videre (${ovelse.valg.length}/${ovelse.sporsmal.length})`, `Keep playing on (${ovelse.valg.length}/${ovelse.sporsmal.length})`)
            : t("Spill videre", "Play on")}
      </button>
      <p className="text-center text-[12.5px] text-neutral-500">
        {t("Svar på resten av stigen for moro skyld. Teller ikke på resultatet eller ledertavla.", "Answer the rest of the ladder for fun. It doesn't count towards your result or the leaderboard.")}
      </p>
      {feil ? (
        <p className="text-center text-[13px] text-rose-300" role="alert">
          {feil}
        </p>
      ) : null}
    </div>
  )
}

function Oppsummering({
  dato,
  sporsmal,
  svar,
  hjelp,
  ovelse,
  spillVidere,
  henterOvelse,
  feil,
}: {
  dato: string
  sporsmal: MVisning[]
  svar: MSvar[]
  hjelp: MHjelp
  ovelse: Ovelse | null
  spillVidere: () => void
  henterOvelse: boolean
  feil: string | null
}) {
  const sprak = useSprak()
  const t = useT()
  const riktige = riktigeAv(svar)
  const belop = belopFor(riktige)
  const toppen = riktige >= STEG
  const farge = fargeFor(riktige)
  const del = delTekst(svar, sprak, formaterDato(dato, "kort", sprak), hjelp)
  const brukt = brukteHjelpemidler(hjelp, sprak)

  return (
    <div className={`${spillskrift.className} mel-inn flex flex-col gap-3`}>
      <section
        className={`${FLATE} px-5 pt-5 pb-6 text-center`}
        style={{ backgroundImage: `radial-gradient(120% 90% at 50% 0%, ${farge}40, transparent 72%)` }}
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
        <p className="mt-1 text-[13px] text-neutral-500">
          {brukt.length
            ? t(`Hjelp brukt: ${brukt.join(" og ")}`, `Lifelines used: ${brukt.join(" and ")}`)
            : t("Uten hjelpemidler", "No lifelines used")}
        </p>
        <p className="mt-3 text-base tracking-[0.12em] break-all" aria-hidden="true">
          {emojiRad(svar)}
          {toppen ? " 🏆" : ""}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
          <DelKnapp tekst={del} />
          <VideoLenke className="text-sm" />
        </div>
      </section>

      {toppen ? null : <SpillVidere ovelse={ovelse} spillVidere={spillVidere} henter={henterOvelse} feil={feil} />}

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
                  {s.bom !== undefined ? (
                    <span className="block">
                      {t("Første forsøk", "First try")}:{" "}
                      <span className="text-[#fdba74]">
                        {BOKSTAVER[s.bom]} · {tekst.a[s.bom]}
                      </span>
                    </span>
                  ) : null}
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
