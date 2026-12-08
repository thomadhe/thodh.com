"use client"

import { useEffect, useRef, useState } from "react"
import { useSprak, useT, type Sprak } from "@/lib/sprak"
import { formaterDato } from "../lib/dag"
import { fargetone, naerhetsfarge, type Fargeanker } from "../lib/farger"
import { useDagligTilstand, type Resultat } from "../lib/lagring"
import { lyder } from "../lib/lyd"
import { spillSpor } from "../lib/resultat-klient"
import { DelKnapp, Knapp, Kort, sekundarKnapp } from "./spill-ramme"

type Gjetning = { ord: string; avstand: number; hint?: boolean }
// v4: ensemble similarity model (Oct 2026). Older saves hold ranks from earlier models and start fresh.
type Tilstand = {
  v: 5
  gjetninger: Gjetning[]
  fasit?: { ord: string; naermeste: string[] }
  resultat: Resultat
}

const tom = (): Tilstand => ({ v: 5, gjetninger: [], resultat: { status: "pagar" } })

// Lessgames-style rows: coloured bar, light text on top. Every word past rank 1000 is red and hugs the left
// edge; from 1000 in, the colour shifts on a log scale of the rank: orange (~300), yellow-green (~100),
// green from about 30 in.
const GRENSE = 1000
/** How far a rank has come from 1000 (0) to the answer (1), on a log scale. */
const naerhet = (avstand: number) => Math.max(0, 1 - Math.log10(avstand) / Math.log10(GRENSE))
const ANKER: Fargeanker = [
  [0, 4],
  [1 / 3, 75], // #100
  [0.6, 120], // #16
  [1, 145],
]
const farge = (avstand: number) => naerhetsfarge(fargetone(ANKER, naerhet(avstand)))
const tallTekst = (n: number, sprak: Sprak) => n.toLocaleString(sprak === "en" ? "en-GB" : "nb-NO")

/** Server messages (Norwegian) the player can meet, for English mode. */
const MELDINGER_EN: Record<string, string> = {
  "Ugyldig forespørsel.": "Invalid request.",
  "Den dagen kan ikke spilles ennå.": "That day can't be played yet.",
  "Du er så nær at det ikke finnes flere hint.": "You're so close there are no hints left.",
  "Noe gikk galt.": "Something went wrong.",
}
const oversett = (melding: string, sprak: Sprak) => (sprak === "en" ? (MELDINGER_EN[melding] ?? melding) : melding)

/** Bar length: past 1000 a sliver (10 % down to 3 % at the last word); from there it grows to the whole row
 * (#100 ≈ 60 %, #6 ≈ 94 %). */
function andelFor(avstand: number, antall: number) {
  if (avstand >= GRENSE) return 0.1 - 0.07 * Math.min(1, Math.log(avstand / GRENSE) / Math.log(Math.max(antall, 2 * GRENSE) / GRENSE))
  return 0.1 + 0.9 * (1 - (1 - naerhet(avstand)) ** 2)
}

function Rad({ g, antall, fremhevet, nr }: { g: Gjetning; antall: number; fremhevet?: boolean; nr?: number }) {
  const sprak = useSprak()
  const andel = andelFor(g.avstand, antall)
  const bar = farge(g.avstand)
  return (
    <li
      className={`relative flex h-11 items-center overflow-hidden rounded-xl bg-neutral-100 px-3.5 transition ${
        fremhevet ? "ring-2 ring-neutral-900" : ""
      }`}
    >
      <span className="absolute inset-y-0 left-0 transition-[width] duration-500" style={{ width: `${andel * 100}%`, background: bar }} />
      {nr !== undefined ? (
        <span className="relative mr-2.5 w-6 shrink-0 font-mono text-[11px] tabular-nums text-neutral-950/70 [text-shadow:0_1px_1px_rgb(0_0_0/0.35)]">{nr}</span>
      ) : null}
      <span className="relative flex-1 truncate text-[15px] font-medium text-neutral-950 [text-shadow:0_1px_1px_rgb(0_0_0/0.35)]">
        {g.ord}
        {g.hint ? <span className="ml-2 font-mono text-[10px] uppercase tracking-wider opacity-70">hint</span> : null}
      </span>
      <span className="relative font-mono text-sm tabular-nums text-neutral-950 [text-shadow:0_1px_1px_rgb(0_0_0/0.35)]">
        {g.avstand === 1 ? "🏆" : tallTekst(g.avstand, sprak)}
      </span>
    </li>
  )
}

/** A word on its way to the server: shown at once, with a pulsing bar where its rank will come. */
function Venter({ ord }: { ord: string }) {
  const t = useT()
  return (
    <li className="relative flex h-11 items-center overflow-hidden rounded-xl bg-neutral-100 px-3.5 ring-2 ring-neutral-900/40">
      <span className="absolute inset-y-0 left-0 w-[10%] bg-neutral-300 motion-safe:animate-pulse" />
      <span className="relative flex-1 truncate text-[15px] font-medium text-neutral-950">{ord}</span>
      <span className="relative font-mono text-sm text-neutral-500 motion-safe:animate-pulse" aria-label={t("venter på svar", "waiting for the answer")}>
        …
      </span>
    </li>
  )
}

/**
 * The way there, like Clueless after a game: every guess in order as a dot (higher = closer, log scale)
 * and a line for the best so far.
 */
function Vei({ gjetninger, antall }: { gjetninger: Gjetning[]; antall: number }) {
  const t = useT()
  const B = 320
  const H = 140
  const V = 26
  const P = 8
  const n = gjetninger.length
  const x = (i: number) => V + (n === 1 ? (B - V - P) / 2 : (i / (n - 1)) * (B - V - P))
  const y = (avstand: number) => P + (Math.log10(avstand) / Math.log10(antall)) * (H - 2 * P)
  const linje = gjetninger.map((_, i) => {
    const best = Math.min(...gjetninger.slice(0, i + 1).map((g) => g.avstand))
    return `${x(i).toFixed(1)},${y(best).toFixed(1)}`
  })
  const nivaer = [1, 10, 100, 1000, 10000].filter((t) => t < antall)
  return (
    <svg viewBox={`0 0 ${B} ${H}`} className="w-full text-neutral-900" role="img" aria-label={t("Gjetningene dine i rekkefølge", "Your guesses in order")}>
      {nivaer.map((t) => (
        <g key={t}>
          <line x1={V} x2={B - P} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={0.08} />
          <text x={V - 4} y={y(t) + 3} textAnchor="end" className="fill-neutral-400 font-mono text-[8px]">
            {t >= 1000 ? `${t / 1000}k` : t}
          </text>
        </g>
      ))}
      <polyline points={linje.join(" ")} fill="none" stroke="currentColor" strokeOpacity={0.5} strokeWidth={1.5} strokeLinejoin="round" />
      {gjetninger.map((g, i) => (
        <circle key={g.ord} cx={x(i)} cy={y(g.avstand)} r={n > 60 ? 2.5 : 3.5} fill={farge(g.avstand)} stroke={g.hint ? "currentColor" : "none"} strokeWidth={1}>
          <title>{`${i + 1}. ${g.ord}: ${g.avstand}${g.hint ? " (hint)" : ""}`}</title>
        </circle>
      ))}
    </svg>
  )
}

const spor = <T,>(body: Record<string, unknown>) => spillSpor<T>("anelseslos", "/spill/api/anelseslos", body)

export function Anelseslos({ dato, antall }: { dato: string; antall: number }) {
  const { verdi, lastet, oppdater } = useDagligTilstand<Tilstand>("anelseslos", dato, tom)
  const sprak = useSprak()
  const t = useT()
  const [tekst, setTekst] = useState("")
  const [melding, setMelding] = useState<string | null>(null)
  const [siste, setSiste] = useState<string | null>(null)
  const [opptatt, setOpptatt] = useState(false)
  // Words sent but not yet answered. They show at once as waiting rows and go to the server one at a time, in order,
  // so the session token chains correctly; the player can keep typing meanwhile.
  const [ko, setKo] = useState<string[]>([])
  const koRef = useRef<string[]>([])
  const sender = useRef(false)
  const [bekreftGiOpp, setBekreftGiOpp] = useState(false)
  const [visVei, setVisVei] = useState(false)
  const felt = useRef<HTMLInputElement>(null)
  // The latest saved state, for checks made after an await (the render's `verdi` may be a guess or two behind).
  const verdiRef = useRef(verdi)
  useEffect(() => {
    verdiRef.current = verdi
  }, [verdi])

  const ferdig = verdi.resultat.status !== "pagar"
  const sortert = [...verdi.gjetninger].sort((a, b) => a.avstand - b.avstand)
  const beste = sortert[0]?.avstand ?? null
  const antallGjett = verdi.gjetninger.filter((g) => !g.hint).length
  const antallHint = verdi.gjetninger.length - antallGjett
  const sisteGjetning = verdi.gjetninger.find((g) => g.ord === siste)

  // The answer is fetched after the result is saved, and again after a reload if that request was lost.
  const trengerFasit = lastet && ferdig && !verdi.fasit
  useEffect(() => {
    if (!trengerFasit) return
    let aktiv = true
    spor<{ ord: string; naermeste: string[] }>({ type: "fasit", dato })
      .then((f) => {
        if (aktiv) oppdater((t) => ({ ...t, fasit: f }))
      })
      .catch(() => undefined)
    return () => {
      aktiv = false
    }
  }, [trengerFasit, dato, oppdater])

  const leggTil = (g: Gjetning, fasit?: Tilstand["fasit"]) => {
    if (g.avstand === 1) lyder.seier()
    else lyder.naer(andelFor(g.avstand, antall))
    // A winning guess and the win itself (with the answer, when the server sent it along) are stored in the same update.
    oppdater((t) => {
      if (t.gjetninger.some((x) => x.ord === g.ord)) return t
      const gjetninger = [...t.gjetninger, g]
      if (g.avstand !== 1) return { ...t, gjetninger }
      const n = gjetninger.filter((x) => !x.hint).length
      return { ...t, gjetninger, ...(fasit ? { fasit } : {}), resultat: { status: "vunnet", etikett: `${n} gjetninger`, poeng: n } }
    })
    setSiste(g.ord)
  }

  const settKo = (neste: string[]) => {
    koRef.current = neste
    setKo(neste)
  }

  /** A word that could not be judged goes back in the field, unless the player has already typed something new. */
  const tilbakeIFeltet = (ord: string) => setTekst((naa) => (naa.trim() ? naa : ord))

  type GjettSvar =
    | { ok: true; ord: string; avstand: number; fasit?: Tilstand["fasit"] }
    | { ok: false; feil?: "ugyldig" | "ukjent"; melding: string }

  const behandleKo = async () => {
    if (sender.current) return
    sender.current = true
    setOpptatt(true)
    try {
      while (koRef.current.length) {
        const ord = koRef.current[0]
        try {
          const svar = await spor<GjettSvar>({ type: "gjett", dato, ord })
          if (!svar.ok) {
            setMelding(
              sprak !== "en"
                ? svar.melding
                : svar.feil === "ugyldig"
                  ? "Type one English word, letters a–z only."
                  : svar.feil === "ukjent"
                    ? `Don't know “${ord}”. Try another word.`
                    : svar.melding,
            )
            tilbakeIFeltet(ord)
          } else if (verdiRef.current.gjetninger.some((g) => g.ord === svar.ord)) {
            setSiste(svar.ord)
            setMelding(t(`Du har allerede prøvd «${svar.ord}».`, `You already tried “${svar.ord}”.`))
          } else {
            if (svar.ord !== ord) setMelding(t(`Tolket som «${svar.ord}».`, `Read as “${svar.ord}”.`))
            leggTil({ ord: svar.ord, avstand: svar.avstand }, svar.fasit)
            if (svar.avstand === 1) {
              settKo([])
              break
            }
          }
        } catch (err) {
          // Network trouble: the words still waiting are dropped, and the first goes back in the field to send again.
          setMelding(oversett((err as Error).message, sprak))
          tilbakeIFeltet(ord)
          settKo([])
          break
        }
        settKo(koRef.current.slice(1))
      }
    } finally {
      sender.current = false
      setOpptatt(false)
    }
  }

  const send = (e: React.FormEvent) => {
    e.preventDefault()
    const ord = tekst.trim().toLowerCase()
    if (!ord || ferdig) return
    setMelding(null)
    setTekst("")
    felt.current?.focus()
    if (verdi.gjetninger.some((g) => g.ord === ord) || koRef.current.includes(ord)) {
      if (!koRef.current.includes(ord)) setSiste(ord)
      setMelding(t(`Du har allerede prøvd «${ord}».`, `You already tried “${ord}”.`))
      return
    }
    lyder.tikk(0.2)
    settKo([...koRef.current, ord])
    void behandleKo()
  }

  const hentHint = async () => {
    if (opptatt || ferdig) return
    setOpptatt(true)
    setMelding(null)
    try {
      const h = await spor<{ ord: string; avstand: number }>({
        type: "hint",
        dato,
        beste,
        gjettet: verdi.gjetninger.map((g) => g.ord),
      })
      leggTil({ ...h, hint: true })
    } catch (err) {
      setMelding(oversett((err as Error).message, sprak))
    } finally {
      setOpptatt(false)
    }
  }

  const giOpp = () => {
    setBekreftGiOpp(false)
    oppdater((t) => (t.resultat.status === "pagar" ? { ...t, resultat: { status: "tapt", etikett: "Ga opp" } } : t))
  }

  if (!lastet) return <div key="laster" className="h-96 animate-pulse rounded-3xl bg-white/5" />

  const gjettEn = `${antallGjett} ${antallGjett === 1 ? "guess" : "guesses"}`
  const hintEn = `${antallHint} ${antallHint === 1 ? "hint" : "hints"}`
  const delTekst = [
    `${t("Anelsesløs", "Clueless")} · ${formaterDato(dato, "kort", sprak)}`,
    verdi.resultat.status === "vunnet"
      ? t(`Funnet på ${antallGjett} gjetninger${antallHint ? ` og ${antallHint} hint` : ""}`, `Found in ${gjettEn}${antallHint ? ` and ${hintEn}` : ""}`)
      : t(`Ga opp etter ${antallGjett} gjetninger`, `Gave up after ${gjettEn}`),
    [...verdi.gjetninger]
      .filter((g) => !g.hint)
      .map((g) => (g.avstand === 1 ? "🟩" : g.avstand <= 50 ? "🟢" : g.avstand <= 200 ? "🟡" : g.avstand <= 1000 ? "🟠" : "🔴"))
      .slice(-30)
      .join(""),
    "thodh.com/spill",
  ].join("\n")

  return (
    <div className="flex flex-col gap-4">
      {ferdig ? (
        <Kort className="px-6 py-7 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-neutral-400">
            {verdi.resultat.status === "vunnet" ? t("Du fant det!", "You got it!") : t("Dagens ord var", "Today's word was")}
          </p>
          <p className="mt-2 text-4xl font-semibold tracking-tight text-neutral-950">{verdi.fasit?.ord ?? "…"}</p>
          <p className="mt-2 text-sm text-neutral-500">
            {t(
              `${antallGjett} gjetninger${antallHint ? ` · ${antallHint} hint (teller ikke på ledertavlen)` : ""}`,
              `${gjettEn}${antallHint ? ` · ${hintEn} (not on the leaderboard)` : ""}`,
            )}
          </p>
          {verdi.fasit?.naermeste.length ? (
            <p className="mx-auto mt-4 max-w-sm text-xs leading-5 text-neutral-500">
              {t("Nærmeste ord", "Closest words")}: {verdi.fasit.naermeste.join(", ")}
            </p>
          ) : null}
          <div className="mt-5 flex justify-center">
            <DelKnapp tekst={delTekst} />
          </div>
        </Kort>
      ) : (
        <form onSubmit={send} className="flex gap-2">
          <input
            ref={felt}
            value={tekst}
            onChange={(e) => setTekst(e.target.value)}
            placeholder={t("Skriv et engelsk ord", "Type an English word")}
            autoFocus
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            aria-label={t("Gjett et engelsk ord", "Guess an English word")}
            className="h-12 min-w-0 flex-1 rounded-2xl border border-black/10 bg-[var(--spill-flate)] px-4 text-base text-neutral-950 shadow-sm outline-none transition placeholder:text-neutral-400 focus:border-neutral-900"
          />
          <Knapp type="submit" disabled={!tekst.trim()} className="h-12 rounded-2xl">
            {t("Gjett", "Guess")}
          </Knapp>
        </form>
      )}

      <div className="flex min-h-5 items-center justify-between gap-3 px-1">
        <p className="font-mono text-[11px] text-neutral-500" role="status">
          {melding ??
            (verdi.gjetninger.length
              ? t(`Gjetninger: ${antallGjett}${antallHint ? ` · Hint: ${antallHint}` : ""}`, `Guesses: ${antallGjett}${antallHint ? ` · Hints: ${antallHint}` : ""}`)
              : "")}
        </p>
        {!ferdig ? (
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={hentHint}
              disabled={opptatt}
              title={t("Bruk av hint disker deg fra dagens ledertavle", "Using a hint takes you off today's leaderboard")}
              className={sekundarKnapp}
            >
              Hint
            </button>
            {bekreftGiOpp ? (
              <button
                type="button"
                onClick={giOpp}
                className="rounded-full bg-rose-600 px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-white"
              >
                {t("Sikker?", "Sure?")}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setBekreftGiOpp(true)}
                disabled={opptatt || verdi.gjetninger.length === 0}
                className={sekundarKnapp}
              >
                {t("Gi opp", "Give up")}
              </button>
            )}
          </div>
        ) : null}
      </div>

      {ko.length && !ferdig ? (
        <ul className="flex flex-col gap-1.5" aria-live="polite">
          {ko.map((ord) => (
            <Venter key={ord} ord={ord} />
          ))}
        </ul>
      ) : sisteGjetning && !ferdig ? (
        <ul>
          <Rad g={sisteGjetning} antall={antall} fremhevet />
        </ul>
      ) : null}

      {ferdig && verdi.gjetninger.length > 1 ? (
        <div className="flex justify-center gap-1" role="tablist">
          {[
            [t("Nærmest først", "Closest first"), false],
            [t("Din vei", "Your path"), true],
          ].map(([navn, vei]) => (
            <button
              key={String(vei)}
              type="button"
              role="tab"
              aria-selected={visVei === vei}
              onClick={() => setVisVei(vei as boolean)}
              className={`rounded-full px-3 py-1 font-mono text-[11px] uppercase tracking-widest transition ${
                visVei === vei ? "bg-neutral-900 text-neutral-50" : "text-neutral-500 hover:text-neutral-900"
              }`}
            >
              {navn}
            </button>
          ))}
        </div>
      ) : null}

      {ferdig && visVei && verdi.gjetninger.length > 1 ? (
        <>
          <Kort className="px-3 py-3">
            <Vei gjetninger={verdi.gjetninger} antall={antall} />
          </Kort>
          <ul className="flex flex-col gap-1.5">
            {verdi.gjetninger.map((g, i) => (
              <Rad key={g.ord} g={g} antall={antall} nr={i + 1} />
            ))}
          </ul>
        </>
      ) : sortert.length ? (
        <ul className="flex flex-col gap-1.5">
          {sortert.map((g) => (
            <Rad key={g.ord} g={g} antall={antall} />
          ))}
        </ul>
      ) : (
        <Kort className="px-6 py-8 text-center">
          <p className="text-sm text-neutral-600">{t("Jo nærmere i betydning, jo lavere tall.", "The closer in meaning, the lower the number.")}</p>
          <div className="mx-auto mt-5 flex max-w-xs flex-col gap-1.5 text-left">
            <Rad g={{ ord: "apple", avstand: 1 }} antall={antall} />
            <Rad g={{ ord: "fruit", avstand: 4 }} antall={antall} />
            <Rad g={{ ord: "food", avstand: 120 }} antall={antall} />
            <Rad g={{ ord: "car", avstand: 6400 }} antall={antall} />
          </div>
          <p className="mt-3 font-mono text-[10px] text-neutral-400">{t("Hvis ordet var «apple»", "If the word were “apple”")}</p>
        </Kort>
      )}
    </div>
  )
}
