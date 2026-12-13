"use client"

import { Lock, LockOpen, Timer, TimerOff } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { useSprak, useT, type Sprak } from "@/lib/sprak"
import { formaterDato, iDagOslo, leggTilDager } from "../lib/dag"
import { lesLagret, skrivLagret, useDagligTilstand, useResultater, type Resultat } from "../lib/lagring"
import { lyder } from "../lib/lyd"
import { spillSpor } from "../lib/resultat-klient"
import { GJENTA_DM, hoppDm, MAKS_DM, meter, NIVAAER, nivaaNavn, NORMALE, SEKUNDER, STEGERN_START, STRAFF_SEK, type Nivaa, type Vurdering } from "../lib/stegern"
import { Bane, tidTilLanding, type Hopp } from "./stegern-bane"
import { Avsloring, DelKnapp, DuellInngang, Klokke, NivaaMerke } from "./stegern-ui"

// 6/7-stegern: seven open prompts ("Nevn en frukt"). The server rates each answer from common to rare, and
// Stegern jumps that far. Question 6 asks what you answered on one of the first five; get it right and the
// final, worth 1.7 times as much, opens.

/**
 * The most letters a text can have once the server normalises it for suggestions: letters and digits, with æ and ß
 * counted twice ("ae", "ss") and "#" and "+" as the words they become ("sharp", "pluss"). Below 4 there are no suggestions.
 */
const forslagLengde = (tekst: string) =>
  (tekst.match(/[\p{L}\p{N}]/gu)?.length ?? 0) + (tekst.match(/[æÆßẞ]/g)?.length ?? 0) + 5 * (tekst.match(/[#+]/g)?.length ?? 0)

/**
 * One answer: the text, its tier, the answer it matched, the top and rarest answers for the reveal and the
 * server's receipt, which question 6 shows to prove what was answered. `te`, `ve`, `se` and `ae` are the same for
 * English players (missing on answers saved before English came).
 */
type Svar = { t: string; n: Nivaa; treff: string | null; v: string[]; s: string[]; a: number; k?: string; te?: string | null; ve?: string[]; se?: string[]; ae?: number }
type Tilstand = {
  v: 1
  startet: boolean
  klokke: boolean
  /** The question on screen: 0–4 normal, 5 the repeat, 6 the final. */
  nr: number
  /** Whether that question is waiting for an answer. */
  apen: boolean
  /** When the open question's time runs out (epoch ms), 0 without the clock. */
  frist: number
  svar: Svar[]
  /** Which earlier question (1–5) number 6 asks about; 0 until it comes up. */
  sjetteNr: number
  sjette: { t: string; ok: boolean } | null
  finale: string
  /** The final's prompt in English, when it has one. */
  finaleEn?: string
  /** The server's ticket to the final, given when question 6 is right. */
  billett?: string
  finaleSvar: Svar | null
  resultat: Resultat
  /**
   * The language the game is played in, locked when it starts: answers in either language count, but are shown in
   * this one. Only stored for English games, so Norwegian saves look exactly as before.
   */
  sprak?: "en"
}

const tom = (): Tilstand => ({
  v: 1,
  startet: false,
  klokke: true,
  nr: 0,
  apen: false,
  frist: 0,
  svar: [],
  sjetteNr: 0,
  sjette: null,
  finale: "",
  finaleSvar: null,
  resultat: { status: "pagar" },
})

const spor = <T,>(body: Record<string, unknown>) => spillSpor<T>("67-stegern", "/spill/api/67-stegern", body)

const tilSvar = (t: string, v: Vurdering & { kvittering?: string }): Svar => ({
  t,
  n: v.nivaa,
  treff: v.treff,
  v: v.vanligste,
  s: v.sjeldneste,
  a: v.antall,
  k: v.kvittering,
  te: v.treffEn,
  ve: v.vanligsteEn,
  se: v.sjeldnesteEn,
  ae: v.antallEn,
})

type Rettelse = Vurdering & { nr: number; kvittering?: string }

/** A day's state with answers judged again (see `rettLagredeDager`); a finished day gets its new length. */
function medRettelser(t: Tilstand, endret: readonly Rettelse[]): Tilstand {
  const ny = { ...t, svar: t.svar.map((s, i) => {
    const e = endret.find((x) => x.nr === i)
    return e ? tilSvar(s.t, e) : s
  }) }
  return ny.resultat.status === "pagar" ? ny : ferdigResultat(ny)
}

// Which bank version each day's saved answers were last judged against, so each day is asked about once per fix.
const RETTET = "stegern-rettet"
const RETT_DAGER = 7

function lesRettet(): Record<string, string> {
  try {
    const x = JSON.parse(localStorage.getItem(RETTET) ?? "{}") as unknown
    return x && typeof x === "object" ? (x as Record<string, string>) : {}
  } catch {
    return {}
  }
}

/**
 * After a fix to the answer lists (Pusur for Garfield, 9.12.2026), this device's answers from the last week (and the
 * day on screen) are sent back with their receipts and judged again. A better tier lengthens the jump, here and on the
 * server, and a finished day's saved result follows. Once per day and bank version; nothing is asked otherwise.
 */
async function rettLagredeDager(versjon: string, side: string, rettSiden: (endret: Rettelse[]) => void) {
  const rettet = lesRettet()
  const iDag = iDagOslo()
  const dager = new Set([side, ...Array.from({ length: RETT_DAGER }, (_, i) => leggTilDager(iDag, -i))])
  for (const d of dager) {
    if (rettet[d] === versjon || d < STEGERN_START) continue
    const t = lesLagret<Tilstand>("67-stegern", d)
    if (!t || !Array.isArray(t.svar)) continue
    const svar = t.svar
      .map((s, nr) => ({ nr, svar: s.t, kvittering: s.k, n: s.n }))
      .filter((s): s is { nr: number; svar: string; kvittering: string; n: Nivaa } => Boolean(s.kvittering && s.svar.trim()) && s.n < 5)
      .map(({ nr, svar, kvittering }) => ({ nr, svar, kvittering }))
    if (svar.length) {
      try {
        const r = await spor<{ endret?: Rettelse[] }>({ type: "rettelse", dato: d, svar, sprak: t.sprak ?? "no" })
        const endret = r.endret ?? []
        if (endret.length) {
          if (d === side) rettSiden(endret)
          else skrivLagret("67-stegern", d, medRettelser(t, endret))
        }
      } catch {
        continue
      }
    }
    rettet[d] = versjon
  }
  try {
    // Only the last weeks are kept.
    const grense = leggTilDager(iDag, -30)
    localStorage.setItem(RETTET, JSON.stringify(Object.fromEntries(Object.entries(rettet).filter(([d]) => d >= grense))))
  } catch {
    // Without storage the days are simply asked about again next time.
  }
}

/** The matched answer as the reader sees it: the English name for English players, when there is one. */
const vistTreff = (s: Pick<Svar, "treff" | "te">, sprak: Sprak) => (sprak === "en" ? (s.te ?? s.treff) : s.treff)

function hoppene(t: Tilstand): Hopp[] {
  const ut: Hopp[] = t.svar.map((s) => ({ dm: hoppDm(s.n), nivaa: s.n, type: "vanlig" }))
  if (t.sjette) ut.push({ dm: t.sjette.ok ? GJENTA_DM : hoppDm(0), nivaa: t.sjette.ok ? 5 : 0, type: "gjenta" })
  if (t.finaleSvar) ut.push({ dm: hoppDm(t.finaleSvar.n, true), nivaa: t.finaleSvar.n, type: "finale" })
  return ut
}

const sumDm = (t: Tilstand) => hoppene(t).reduce((s, h) => s + h.dm, 0)

// The label saved with the result stays Norwegian ("6,7 m"), like every other game's result.
function ferdigResultat(t: Tilstand): Tilstand {
  const dm = sumDm(t)
  return { ...t, apen: false, frist: 0, resultat: { status: t.sjette?.ok ? "vunnet" : "ferdig", etikett: meter(dm), poeng: dm / 10 } }
}

/** Seven chips for the day's questions: tier colours for the answered ones, a lock on the final. */
function Fremdrift({ t }: { t: Tilstand }) {
  const tr = useT()
  const prikker = Array.from({ length: 7 }, (_, i) => {
    const s = i < NORMALE ? t.svar[i] : i === 6 ? t.finaleSvar : null
    const farge = s ? NIVAAER[s.n].farge : i === 5 && t.sjette ? NIVAAER[t.sjette.ok ? 5 : 0].farge : null
    return { i, farge, aktiv: t.startet && t.nr === i && t.resultat.status === "pagar" }
  })
  return (
    <ol className="flex min-w-0 items-center gap-1" aria-label={tr("Spørsmål", "Questions")}>
      {prikker.map(({ i, farge, aktiv }) => (
        <li
          key={i}
          className={`px-brikke ${farge ? "text-[#0b1020]" : aktiv ? "bg-white text-[#0b1020]" : "bg-[#121a45]/90 text-[#a5b4e8]"}`}
          style={farge ? { background: farge } : undefined}
          aria-label={tr(`Spørsmål ${i + 1}`, `Question ${i + 1}`)}
          aria-current={aktiv ? "step" : undefined}
        >
          {i === 6 && !t.finale ? <Lock className={`h-3 w-3 ${t.sjette ? "" : "opacity-60"}`} /> : i === 5 ? "↺" : i + 1}
        </li>
      ))}
    </ol>
  )
}

const avsloring = (s: Svar, sprak: Sprak, finale = false) => (
  <Avsloring vanligste={s.v} sjeldneste={s.s} antall={s.a} vanligsteEn={s.ve} sjeldnesteEn={s.se} antallEn={s.ae} finale={finale} sprak={sprak} />
)

function streak(resultater: Record<string, Resultat>, iDag: string) {
  let n = 0
  const iDagFerdig = resultater[iDag] && resultater[iDag].status !== "pagar"
  for (let d = iDagFerdig ? iDag : leggTilDager(iDag, -1); d >= STEGERN_START; d = leggTilDager(d, -1)) {
    const r = resultater[d]
    if (!r || r.status === "pagar") break
    n++
  }
  return n
}

function Statistikk() {
  const t = useT()
  const sprak = useSprak()
  const resultater = useResultater("67-stegern")
  const ferdige = Object.values(resultater).filter((r) => r.status !== "pagar" && typeof r.poeng === "number")
  const snitt = ferdige.length ? ferdige.reduce((s, r) => s + (r.poeng ?? 0), 0) / ferdige.length : 0
  const beste = Math.max(0, ...ferdige.map((r) => r.poeng ?? 0))
  const tall = [
    { navn: t("Spilt", "Played"), verdi: String(ferdige.length) },
    { navn: t("Snitt", "Average"), verdi: meter(Math.round(snitt * 10), sprak) },
    { navn: t("Beste", "Best"), verdi: meter(Math.round(beste * 10), sprak) },
    { navn: t("Finaler", "Finals"), verdi: String(ferdige.filter((r) => r.status === "vunnet").length) },
    { navn: t("På rad", "Streak"), verdi: String(streak(resultater, iDagOslo())) },
  ]
  return (
    <dl className="grid grid-cols-5 gap-1 text-center">
      {tall.map((t) => (
        <div key={t.navn} className="flex min-w-0 flex-col-reverse gap-0.5">
          <dt className="px-etikett text-[11px] tracking-[0.03em] text-[#a5b4e8]">{t.navn}</dt>
          <dd className="px-skrift truncate text-[15px] font-semibold tabular-nums text-white">{t.verdi.replace(" m", "")}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Stegern({
  dato,
  sporsmal: sporsmalNo,
  sporsmalEn,
  repris = false,
  bankVersjon,
}: {
  dato: string
  sporsmal: string[]
  /** Fingerprint of the answer lists; when it changes, saved answers are judged again. */
  bankVersjon?: string
  /** The same prompts in English; null where a twin is missing. */
  sporsmalEn?: (string | null)[]
  repris?: boolean
}) {
  const tr = useT()
  const sprak = useSprak()
  const { verdi: t, lastet, oppdater } = useDagligTilstand<Tilstand>("67-stegern", dato, tom)
  // The game keeps the language it started in (a game started before languages were locked is Norwegian); the
  // prompts, answers and reveals follow it, while the rest of the page follows the reader.
  const spillSprak: Sprak = t.sprak ?? (t.startet ? "no" : sprak)
  const sporsmal = sporsmalNo.map((s, i) => (spillSprak === "en" ? (sporsmalEn?.[i] ?? s) : s))
  const [tekst, setTekst] = useState("")
  // Suggestions already fetched, by `forslagNokkel`, so going back to a text never asks the server again.
  const [forslagMinne, setForslagMinne] = useState<Map<string, string[]>>(() => new Map())
  const [opptatt, setOpptatt] = useState(false)
  const [melding, setMelding] = useState<string | null>(null)
  // The question (0–4) whose blank submit was just warned about; the next blank submit there goes through.
  const [tomtVarslet, setTomtVarslet] = useState(-1)
  const [oppsummering, setOppsummering] = useState(false)
  const [na, setNa] = useState(() => Date.now())
  const felt = useRef<HTMLInputElement>(null)
  const handling = useRef<HTMLDivElement>(null)
  // Set once an answer is judged, so the reveal's button takes focus.
  const tilKnapp = useRef(false)
  const ferdig = t.resultat.status !== "pagar"

  // Once the saved game is read: answers from this week judged again if the lists have changed since.
  const rettStartet = useRef(false)
  useEffect(() => {
    if (!lastet || !bankVersjon || rettStartet.current) return
    rettStartet.current = true
    void rettLagredeDager(bankVersjon, dato, (endret) => oppdater((x) => medRettelser(x, endret)))
  }, [lastet, bankVersjon, dato, oppdater])

  // Live anti-fishing spelling suggestions ("Mente du …?") on normal prompts and the unlocked final.
  const sokTekst = tekst.trim().slice(0, 80)
  // The server never suggests for fewer than four letters or digits once the text is normalised (see `forslagLengde`).
  const kanForesla = t.apen && !ferdig && !opptatt && t.nr !== 5 && forslagLengde(sokTekst) >= 4
  const billett = t.nr === 6 ? t.billett : undefined
  const forslagNokkel = `${dato}|${t.nr}|${spillSprak}|${billett ? 1 : 0}|${sokTekst}`
  const harForslag = forslagMinne.has(forslagNokkel)
  // Only suggestions for the text as it is now: an older list would let Tab complete what was typed before.
  const forslag = kanForesla ? (forslagMinne.get(forslagNokkel) ?? []) : []
  useEffect(() => {
    if (!kanForesla || harForslag) return
    const nr = t.nr
    // Asked once typing pauses for half a second: each ask is a server call, so not one per keystroke.
    const kontroller = new AbortController()
    const timer = window.setTimeout(() => {
      void fetch("/spill/api/67-stegern", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "forslag", dato, nr, tekst: sokTekst, billett, sprak: spillSprak }),
        signal: kontroller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { forslag?: string[] } | null) => {
          const liste = d?.forslag
          if (kontroller.signal.aborted || !Array.isArray(liste)) return
          // A long session starts the memory over rather than let it grow.
          setForslagMinne((m) => new Map(m.size >= 300 ? [] : m).set(forslagNokkel, liste))
        })
        .catch(() => {})
    }, 500)
    return () => {
      window.clearTimeout(timer)
      kontroller.abort()
    }
  }, [kanForesla, harForslag, forslagNokkel, dato, t.nr, billett, sokTekst, spillSprak])

  // A game that was already over when the page loaded opens on the summary.
  const [lastetFerdig, setLastetFerdig] = useState<boolean | null>(null)
  useEffect(() => {
    if (!lastet || lastetFerdig !== null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLastetFerdig(ferdig)
  }, [lastet, lastetFerdig, ferdig])
  const sammendrag = ferdig && (oppsummering || lastetFerdig === true)

  const igjen = t.apen && t.frist ? Math.max(0, Math.ceil((t.frist - na) / 1000)) : null

  const send = async (verdi: string, tidUte = false) => {
    if (opptatt || !t.apen || ferdig) return
    const svarTekst = verdi.trim().slice(0, 80)
    setOpptatt(true)
    setMelding(null)
    lyder.velg()
    try {
      if (t.nr === 5) {
        const tidligere = t.svar[t.sjetteNr - 1]
        const r = await spor<{ riktig: boolean; finale?: string; finaleEn?: string | null; billett?: string }>({
          type: "gjenta",
          dato,
          tidligere: tidligere?.t ?? "",
          kvittering: tidligere?.k ?? "",
          svar: svarTekst,
          sprak: spillSprak,
        })
        const hopp: Hopp = { dm: r.riktig ? GJENTA_DM : hoppDm(0), nivaa: r.riktig ? 5 : 0, type: "gjenta" }
        window.setTimeout(() => (r.riktig ? lyder.seier() : lyder.feil()), tidTilLanding(hopp))
        oppdater((x) => {
          if (x.nr !== 5 || !x.apen) return x
          const neste = { ...x, apen: false, frist: 0, sjette: { t: svarTekst, ok: r.riktig }, finale: r.finale ?? "", finaleEn: r.finaleEn ?? undefined, billett: r.billett }
          return r.riktig ? neste : ferdigResultat(neste)
        })
      } else {
        const nr = t.nr
        const v = await spor<
          (Vurdering & { kvittering?: string; sjette?: number; ikkeOrd?: undefined; bom?: undefined }) | { ikkeOrd: true; bom?: undefined } | { bom: true; igjen: number; ikkeOrd?: undefined }
        >({
          type: "svar",
          dato,
          nr,
          svar: svarTekst,
          billett: nr === 6 ? t.billett : undefined,
          sprak: spillSprak,
          ...(tidUte ? { tidUte: true } : {}),
        })
        if (v.ikkeOrd) {
          // Not a word at all: nothing counted, the text stays to be fixed and the clock keeps running.
          setMelding(tr(`«${svarTekst}» er ikke et ord jeg kjenner. Prøv igjen.`, `“${svarTekst}” isn't a word I know. Try again.`))
          lyder.tikk(0.2)
          felt.current?.focus({ preventScroll: true })
          // The clock ran out while this was on its way: the text counts as it is, a miss.
          if (t.frist && Date.now() >= t.frist) window.setTimeout(() => void sendRef.current(felt.current?.value ?? svarTekst, true), 0)
          return
        }
        if (v.bom) {
          // A word, but no answer: not counted, and it costs STRAFF_SEK seconds. Should that empty the clock, the clock
          // sends the field as it is, and then it counts.
          const sist = v.igjen === 0 ? tr(" Neste bom teller.", " The next miss counts.") : ""
          setMelding(
            t.frist
              ? tr(`«${svarTekst}» står ikke på lista. −${STRAFF_SEK} s, prøv et annet ord.`, `“${svarTekst}” isn't on the list. −${STRAFF_SEK} s, try another word.`) + sist
              : tr(`«${svarTekst}» står ikke på lista. Prøv et annet ord.`, `“${svarTekst}” isn't on the list. Try another word.`) + sist,
          )
          oppdater((x) => (x.nr === nr && x.apen && x.frist ? { ...x, frist: x.frist - STRAFF_SEK * 1000 } : x))
          setNa(Date.now())
          lyder.naer(0.2)
          felt.current?.focus({ preventScroll: true })
          felt.current?.select()
          return
        }
        const lyd = v.nivaa === 0 ? lyder.feil : v.nivaa >= 4 ? lyder.seier : v.nivaa >= 2 ? lyder.riktig : () => lyder.naer(0.4)
        window.setTimeout(lyd, tidTilLanding({ dm: hoppDm(v.nivaa, nr === 6), nivaa: v.nivaa, type: nr === 6 ? "finale" : "vanlig" }))
        oppdater((x) => {
          if (x.nr !== nr || !x.apen) return x
          const s = tilSvar(svarTekst, v)
          if (nr === 6) return ferdigResultat({ ...x, finaleSvar: s })
          return { ...x, apen: false, frist: 0, svar: [...x.svar.slice(0, nr), s], ...(v.sjette && !x.sjetteNr ? { sjetteNr: v.sjette } : {}) }
        })
        // The fifth answer brings the number question 6 asks about; a server from before that is asked while the
        // answer is shown, so moving on needs no wait.
        if (nr === 4 && !t.sjetteNr && !v.sjette) {
          spor<{ n: number }>({ type: "sjette", dato })
            .then(({ n }) => oppdater((x) => (x.sjetteNr ? x : { ...x, sjetteNr: n })))
            .catch(() => {})
        }
      }
      tilKnapp.current = true
      setTekst("")
    } catch (e) {
      setMelding((e as Error).message)
    } finally {
      setOpptatt(false)
    }
  }

  const neste = async () => {
    setMelding(null)
    const frist = t.klokke ? Date.now() + SEKUNDER * 1000 : 0
    if (t.nr === 4 && !t.sjetteNr) {
      setOpptatt(true)
      try {
        const { n } = await spor<{ n: number }>({ type: "sjette", dato })
        oppdater((x) => (x.nr === 4 && !x.apen ? { ...x, nr: 5, apen: true, frist: x.klokke ? Date.now() + SEKUNDER * 1000 : 0, sjetteNr: n } : x))
      } catch (e) {
        setMelding((e as Error).message)
      } finally {
        setOpptatt(false)
      }
      return
    }
    // Render the next question now and focus its field while still inside the tap: iOS only raises the
    // keyboard for focus that happens synchronously in a user gesture.
    flushSync(() =>
      oppdater((x) => {
        if (x.apen || x.resultat.status !== "pagar") return x
        if (x.nr === 5 && !x.sjette?.ok) return x
        return { ...x, nr: x.nr + 1, apen: true, frist }
      }),
    )
    felt.current?.focus({ preventScroll: true })
  }

  const start = () => {
    lyder.velg()
    // The reader's language now becomes the game's for the rest of the day.
    flushSync(() =>
      oppdater((x) => (x.startet ? x : { ...x, startet: true, nr: 0, apen: true, frist: x.klokke ? Date.now() + SEKUNDER * 1000 : 0, ...(sprak === "en" ? { sprak: "en" as const } : {}) })),
    )
    felt.current?.focus({ preventScroll: true })
  }

  // The clock: tick while a question is open, and send whatever is typed when time runs out.
  const tidUte = t.apen && t.frist > 0 && igjen === 0
  useEffect(() => {
    if (!t.apen || !t.frist) return
    const id = window.setInterval(() => setNa(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [t.apen, t.frist])
  const sistTikk = useRef<number | null>(null)
  useEffect(() => {
    if (igjen === null || igjen > 5 || igjen === sistTikk.current) return
    sistTikk.current = igjen
    if (igjen > 0) lyder.tikk(1 - igjen / 5)
  }, [igjen])
  const sendRef = useRef(send)
  useEffect(() => {
    sendRef.current = send
  })
  useEffect(() => {
    if (tidUte && lastet) void sendRef.current(felt.current?.value ?? "", true)
  }, [tidUte, lastet])

  // Keep the keyboard up between questions on phones: focus the field whenever a question opens.
  useEffect(() => {
    if (t.apen && lastet) felt.current?.focus({ preventScroll: true })
  }, [t.apen, t.nr, lastet])

  // After an answer, focus moves to the button that goes on, so Enter, Space and screen readers land there.
  useEffect(() => {
    if (!tilKnapp.current || t.apen) return
    tilKnapp.current = false
    handling.current?.querySelector("button")?.focus()
  })

  // Enter moves on once an answer has been revealed.
  useEffect(() => {
    const ved = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || (e.target as HTMLElement | null)?.closest("button, a, input")) return
      if (!t.startet) start()
      else if (!t.apen && !ferdig) void neste()
      else if (ferdig && !sammendrag) setOppsummering(true)
    }
    window.addEventListener("keydown", ved)
    return () => window.removeEventListener("keydown", ved)
  })

  if (!lastet) return <div key="laster" className="px-panel h-[260px] motion-safe:animate-pulse" />

  const hopp = hoppene(t)
  const total = sumDm(t)
  const finaleTekst = spillSprak === "en" ? (t.finaleEn ?? t.finale) : t.finale
  const sporsmalTekst = t.nr === 5 ? tr(`Hva svarte du på spørsmål ${t.sjetteNr}?`, `What did you answer on question ${t.sjetteNr}?`) : t.nr === 6 ? finaleTekst : sporsmal[t.nr]
  const m = (dm: number) => meter(dm, sprak)
  const sisteTreff = sisteSvarTreff(t, spillSprak)
  const sisteSvar = t.nr === 6 ? t.finaleSvar : t.nr < NORMALE ? t.svar[t.nr] : null
  // Read out by screen readers when an answer is judged.
  const kunngjoring =
    !t.startet || t.apen
      ? ""
      : t.nr === 5 && t.sjette
        ? t.sjette.ok
          ? tr(`Riktig husket! Stegern hopper ${m(GJENTA_DM)}, og finalen er låst opp.`, `You remembered! Stegern jumps ${m(GJENTA_DM)}, and the final is unlocked.`)
          : tr("Det var ikke det du svarte. Løpet er over.", "That's not what you said. Your run is over.")
        : sisteSvar
          ? `${nivaaNavn(sisteSvar.n, sprak)}, ${m(hoppDm(sisteSvar.n, t.nr === 6))}. ${sisteTreff ?? (sisteSvar.t ? tr(`«${sisteSvar.t}» er ikke på lista.`, `"${sisteSvar.t}" isn't on the list.`) : tr("Ikke noe svar.", "No answer."))}`
          : ""

  const delTekst = [
    `6/7-Stegern · ${formaterDato(dato, "kort", sprak)} · ${m(total)}`,
    `${t.svar.map((s) => NIVAAER[s.n].emoji).join("")} ${t.sjette?.ok ? "🔓" : "🔒"}${t.finaleSvar ? ` ${NIVAAER[t.finaleSvar.n].emoji}` : ""}`,
    "thodh.com/spill/67-stegern",
  ].join("\n")

  return (
    <div className="flex flex-col gap-4">
      <p role="status" aria-live="polite" className="sr-only">
        {kunngjoring}
      </p>
      <div className="px-panel overflow-hidden">
        <Bane lopere={[{ id: "stegern", hopp, farge: 0 }]} oversikt={sammendrag} vekker={`${tekst}|${t.nr}|${t.apen}`} etikett={tr(`Stegern har hoppet ${m(total)}`, `Stegern has jumped ${m(total)}`)}>
          {t.startet ? (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-2">
              <Fremdrift t={t} />
              <p className="px-neon px-neon-liten shrink-0 text-[22px] leading-none tabular-nums">
                {m(total).replace(" m", "")}
                <span className="text-[14px]"> M</span>
              </p>
            </div>
          ) : (
            <div className="pointer-events-none absolute inset-x-0 top-4 text-center">
              <p className="px-neon text-[32px] leading-none sm:text-[40px]">6/7-STEGERN</p>
              <p className="px-etikett mt-2 inline-block bg-[#050817]/70 px-1.5 py-1 text-[#ffd0f4]">
                {formaterDato(dato, "lang", sprak)}
                {repris ? tr(" · repris", " · rerun") : ""}
              </p>
            </div>
          )}
        </Bane>
      </div>

      {t.startet && spillSprak !== sprak ? (
        <p className="text-center text-[12px] text-[#a5b4e8]">
          {tr(
            "Dagens løp ble startet på engelsk, så svarene vises på engelsk. Du kan svare på begge språk.",
            "You started today's run in Norwegian, so answers are shown in Norwegian. You can answer in either language.",
          )}
        </p>
      ) : null}

      {!t.startet ? (
        <>
          <section className="px-panel px-hopp-inn space-y-4 p-4">
            <div>
              {repris ? <p className="px-merke mb-2 bg-[#263370] text-[#c7d2fe]">{tr("Repris · spørsmålene har vært brukt før", "Rerun · these prompts have been used before")}</p> : null}
              <h2 className="px-skrift text-[26px] leading-tight font-bold text-white">{tr("Sjeldne svar, lange hopp.", "Rare answers, long jumps.")}</h2>
              <p className="mt-1.5 text-sm leading-6 text-[#b9c3ea]">
                {tr(
                  "Fem spørsmål der alt som passer er riktig. Svarer du det alle sier, tar Stegern et kort steg. Finner du noe få tenker på, flyr han.",
                  "Five prompts where anything that fits is right. Say what everyone says and Stegern takes a short step. Find something few people think of and he flies.",
                )}
              </p>
            </div>
            <ul className="space-y-2 text-sm leading-6 text-[#b9c3ea]">
              <li className="flex gap-2.5">
                <span className="px-brikke mt-0.5 h-5 w-5 bg-[#facc15] text-[11px] text-[#0b1020]">↺</span>
                <span>
                  <span className="font-semibold text-white">{tr("Spørsmål 6", "Question 6")}</span>{" "}
                  {tr("spør hva du svarte på ett av de fem første. Husker du det, låses finalen opp.", "asks what you answered on one of the first five. Remember it and the final unlocks.")}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="px-brikke mt-0.5 h-5 w-5 bg-[#e879f9] text-[11px] text-[#0b1020]">7</span>
                <span>
                  <span className="font-semibold text-white">{tr("Finalen", "The final")}</span>{" "}
                  {tr(`teller 1,7 ganger. En perfekt dag er nøyaktig ${m(MAKS_DM)}.`, `counts 1.7 times. A perfect day is exactly ${m(MAKS_DM)}.`)}
                </span>
              </li>
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => oppdater((x) => ({ ...x, klokke: !x.klokke }))}
                aria-pressed={t.klokke}
                title={t.klokke ? tr(`${SEKUNDER} sekunder per spørsmål`, `${SEKUNDER} seconds per question`) : tr("Ingen tidsfrist", "No time limit")}
                className="px-knapp px-knapp-mork px-knapp-liten"
              >
                {t.klokke ? <Timer className="h-4 w-4" /> : <TimerOff className="h-4 w-4" />}
                {t.klokke ? tr(`Klokke ${SEKUNDER} s`, `Clock ${SEKUNDER} s`) : tr("Uten klokke", "No clock")}
              </button>
              <button type="button" className="px-knapp min-w-[132px]" onClick={start}>
                {tr("Start ▶", "Start ▶")}
              </button>
            </div>
          </section>
          <DuellInngang />
        </>
      ) : sammendrag ? (
        <Oppsummering t={t} sporsmal={sporsmal} total={total} delTekst={delTekst} spillSprak={spillSprak} />
      ) : (
        <section key={`${t.nr}-${t.apen}`} className={`px-panel px-hopp-inn p-4 ${t.nr === 6 ? "px-panel-rosa" : ""}`}>
          <div className="flex items-center justify-between gap-3">
            <p className="px-etikett">
              {t.nr === 5
                ? tr("Spørsmål 6 · husker du?", "Question 6 · remember?")
                : t.nr === 6
                  ? tr("Finale · 1,7×", "Final · 1.7×")
                  : tr(`Spørsmål ${t.nr + 1} av 5`, `Question ${t.nr + 1} of 5`)}
              {repris ? tr(" · repris", " · rerun") : ""}
            </p>
            {igjen !== null ? <p className={`px-skrift text-[22px] leading-none font-bold tabular-nums ${igjen <= 5 ? "text-[#ff4fd8]" : "text-white"}`}>{igjen}</p> : null}
          </div>
          <p className="mt-2 text-[22px] leading-[1.25] font-semibold tracking-[-0.01em] text-balance text-white sm:text-[24px]">{sporsmalTekst}</p>
          {t.apen && t.frist ? (
            <div className="mt-3">
              <Klokke igjenMs={t.frist - na} />
            </div>
          ) : null}

          {t.apen ? (
            <>
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  // A blank answer on questions 1–5 takes a second press, so Enter on an empty field never costs a
                  // question by accident. Time running out sends the field directly, and question 6 may be blank.
                  if (!tekst.trim() && t.nr < NORMALE && tomtVarslet !== t.nr) {
                    setTomtVarslet(t.nr)
                    setMelding(tr("Feltet er tomt. Trykk «Hopp!» igjen for å hoppe over.", "The field is empty. Press “Jump!” again to skip."))
                    felt.current?.focus({ preventScroll: true })
                    return
                  }
                  void send(tekst)
                }}
              >
                <input
                  ref={felt}
                  value={tekst}
                  onChange={(e) => {
                    setTekst(e.target.value)
                    if (tomtVarslet !== -1) {
                      setTomtVarslet(-1)
                      setMelding(null)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Tab" && forslag.length > 0) {
                      e.preventDefault()
                      setTekst(forslag[0])
                    }
                  }}
                  maxLength={80}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  placeholder={t.nr === 5 ? tr("Samme svar som da", "Same answer as then") : tr("Skriv et svar", "Type an answer")}
                  aria-label={tr("Svar", "Answer")}
                  className="px-felt h-[50px] min-w-0 flex-1 px-3"
                />
                <button type="submit" disabled={opptatt} className="px-knapp h-[50px]">
                  {tr("Hopp!", "Jump!")}
                </button>
              </form>
              {forslag.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5" role="listbox" aria-label={tr("Forslag", "Suggestions")}>
                  <span className="px-etikett text-[11px] text-[#a5b4e8]">{tr("Mente du:", "Did you mean:")}</span>
                  {forslag.map((f, idx) => (
                    <button
                      key={f}
                      type="button"
                      disabled={opptatt}
                      onClick={() => {
                        setTekst(f)
                        void send(f)
                      }}
                      className="inline-flex items-center gap-1.5 border-2 border-[#4f67d6] bg-[#162052] px-2.5 py-1 text-[13px] font-semibold text-white transition hover:border-[#ff4fd8] hover:bg-[#1f2c6b]"
                    >
                      <span>{f}</span>
                      {idx === 0 ? <kbd className="hidden text-[10px] font-normal text-[#a5b4e8] sm:inline">Tab</kbd> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
          {t.apen && t.nr === 5 ? (
            <p className="mt-2 text-[13px] text-[#a5b4e8]">{tr("Svarte du ingenting da, hopper du med tomt felt nå.", "If you left it blank then, jump with an empty field now.")}</p>
          ) : null}
          {melding ? <p className="mt-2 text-[13px] font-medium text-[#fda4af]">{melding}</p> : null}

          {!t.apen && t.nr === 5 && t.sjette ? (
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-2">
                <span className="px-brikke" style={{ background: NIVAAER[t.sjette.ok ? 5 : 0].farge }}>
                  {t.sjette.ok ? <LockOpen className="h-3.5 w-3.5 text-[#0b1020]" /> : <Lock className="h-3.5 w-3.5 text-[#0b1020]" />}
                </span>
                <p className="text-[16px] leading-6 font-semibold text-white">
                  {t.sjette.ok
                    ? tr("Riktig husket! Finalen er låst opp.", "You remembered! The final is unlocked.")
                    : tr("Det var ikke det du svarte. Løpet er over.", "That's not what you said. Your run is over.")}
                </p>
              </div>
              <p className="text-[13px] text-[#a5b4e8]">
                {tr(
                  `Da: «${t.svar[t.sjetteNr - 1]?.t || "ingenting"}» · nå: «${t.sjette.t || "ingenting"}»`,
                  `Then: "${t.svar[t.sjetteNr - 1]?.t || "nothing"}" · now: "${t.sjette.t || "nothing"}"`,
                )}
              </p>
              <div ref={handling} className="flex justify-end">
                {t.sjette.ok ? (
                  <button type="button" className="px-knapp px-knapp-rosa" onClick={neste}>
                    {tr("Til finalen ▶", "To the final ▶")}
                  </button>
                ) : (
                  <button type="button" className="px-knapp" onClick={() => setOppsummering(true)}>
                    {tr("Se resultatet", "See your result")}
                  </button>
                )}
              </div>
            </div>
          ) : !t.apen && sisteSvar ? (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <NivaaMerke n={sisteSvar.n} finale={t.nr === 6} />
                <p className="min-w-0 text-[16px] leading-6 font-semibold text-white">
                  {sisteTreff ? (
                    <>
                      {sisteTreff}
                      {sisteTreff.toLowerCase() !== sisteSvar.t.toLowerCase() ? (
                        <span className="text-[#a5b4e8]">{tr(` (du skrev «${sisteSvar.t}»)`, ` (you typed "${sisteSvar.t}")`)}</span>
                      ) : null}
                    </>
                  ) : sisteSvar.t ? (
                    tr(`«${sisteSvar.t}» er ikke på lista.`, `"${sisteSvar.t}" isn't on the list.`)
                  ) : (
                    tr("Ikke noe svar.", "No answer.")
                  )}
                </p>
              </div>
              {avsloring(sisteSvar, spillSprak, t.nr === 6)}
              <div ref={handling} className="flex justify-end">
                {ferdig ? (
                  <button type="button" className="px-knapp" onClick={() => setOppsummering(true)}>
                    {tr("Se resultatet", "See your result")}
                  </button>
                ) : (
                  <button type="button" className="px-knapp" onClick={neste} disabled={opptatt}>
                    {t.nr === 4 ? tr("Spørsmål 6 ▶", "Question 6 ▶") : tr("Neste ▶", "Next ▶")}
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </section>
      )}
    </div>
  )
}

/** The matched answer of the question on screen, in the reader's language. */
function sisteSvarTreff(t: Tilstand, sprak: Sprak) {
  const s = t.nr === 6 ? t.finaleSvar : t.nr < NORMALE ? t.svar[t.nr] : null
  return s ? vistTreff(s, sprak) : null
}

function Rad({ nr, tekst, s, finale, spillSprak }: { nr: number; tekst: string; s: Svar; finale: boolean; spillSprak: Sprak }) {
  const tr = useT()
  const treff = vistTreff(s, spillSprak)
  return (
    <li className="px-panel px-panel-dempet px-3.5 py-3">
      <div className="flex items-start gap-3">
        <span className="px-brikke mt-0.5 h-5 w-5 text-[11px] text-[#0b1020]" style={{ background: NIVAAER[s.n].farge }}>
          {nr}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white">{tekst}</p>
          <p className="mt-0.5 truncate text-[15px] font-semibold text-[#c7d2fe]">{treff ?? (s.t ? tr(`«${s.t}»`, `"${s.t}"`) : tr("Ikke noe svar", "No answer"))}</p>
        </div>
        <NivaaMerke n={s.n} finale={finale} />
      </div>
      <div className="mt-2 pl-8">{avsloring(s, spillSprak, finale)}</div>
    </li>
  )
}

function Oppsummering({ t, sporsmal, total, delTekst, spillSprak }: { t: Tilstand; sporsmal: string[]; total: number; delTekst: string; spillSprak: Sprak }) {
  const tr = useT()
  const sprak = useSprak()
  const m = (dm: number) => meter(dm, sprak)
  const rader = t.svar.map((s, i) => ({ nr: i + 1, tekst: sporsmal[i], s, finale: false, spillSprak }))
  if (t.finaleSvar) rader.push({ nr: 7, tekst: spillSprak === "en" ? (t.finaleEn ?? t.finale) : t.finale, s: t.finaleSvar, finale: true, spillSprak })
  const perfekt = total >= MAKS_DM
  return (
    <div className="px-hopp-inn flex flex-col gap-4">
      <section className="px-panel px-panel-rosa p-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="px-etikett text-[#ffb3ee]">{perfekt ? "Six seven!" : t.sjette?.ok ? tr("Alle sju hopp", "All seven jumps") : tr("Seks hopp", "Six jumps")}</p>
            <p className="mt-1.5 whitespace-nowrap">
              <span className="px-neon text-[40px] leading-none tabular-nums">{m(total).replace(" m", "")}</span>
              <span className="px-skrift text-[20px] text-[#a5b4e8]"> / {m(MAKS_DM).replace(" m", "")} M</span>
            </p>
          </div>
          <DelKnapp tekst={delTekst}>{tr("Del", "Share")}</DelKnapp>
        </div>
        <div className="mt-4 border-t-[3px] border-dotted border-[#263370] pt-3">
          <Statistikk />
        </div>
      </section>
      <ul className="flex flex-col gap-2">
        {rader.slice(0, NORMALE).map((r) => (
          <Rad key={r.nr} {...r} />
        ))}
        {t.sjette ? (
          <li className="px-panel px-panel-dempet flex items-center gap-3 px-3.5 py-3">
            <span className="px-brikke h-5 w-5 text-[#0b1020]" style={{ background: NIVAAER[t.sjette.ok ? 5 : 0].farge }}>
              {t.sjette.ok ? <LockOpen className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
            </span>
            <p className="min-w-0 flex-1 text-sm text-white">
              {tr(`Spørsmål 6: hva svarte du på ${t.sjetteNr}?`, `Question 6: what did you answer on ${t.sjetteNr}?`)}
              <span className="block truncate text-[15px] font-semibold text-[#c7d2fe]">
                {tr(
                  `«${t.sjette.t || "ingenting"}» ${t.sjette.ok ? "– husket!" : `– du svarte «${t.svar[t.sjetteNr - 1]?.t || "ingenting"}»`}`,
                  `"${t.sjette.t || "nothing"}" ${t.sjette.ok ? "– remembered!" : `– you said "${t.svar[t.sjetteNr - 1]?.t || "nothing"}"`}`,
                )}
              </span>
            </p>
            <span className="px-skrift text-[16px] font-semibold tabular-nums text-white">+{m(t.sjette.ok ? GJENTA_DM : hoppDm(0)).replace(" m", "")}</span>
          </li>
        ) : null}
        {rader.slice(NORMALE).map((r) => (
          <Rad key={r.nr} {...r} />
        ))}
      </ul>
      <DuellInngang />
    </div>
  )
}
