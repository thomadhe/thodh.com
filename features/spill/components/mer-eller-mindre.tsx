"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { formaterDato } from "../lib/dag"
import { formaterVerdi } from "../lib/format"
import { useDagligTilstand, useResultater, type Resultat } from "../lib/lagring"
import { lyder } from "../lib/lyd"
import type { MelItemVisning, MelKategoriVisning } from "../lib/mer-eller-mindre"
import { spillSpor } from "../lib/resultat-klient"
import { DelKnapp, Knapp, Kort } from "./spill-ramme"

type SvarRad = { valg: 0 | 1; fasit: 0 | 1; verdi: number }

// v4: server-judged rounds with verified leaderboard receipts.
type Tilstand = { v: 4; svar: SvarRad[]; resultat: Resultat }

const tom = (): Tilstand => ({ v: 4, svar: [], resultat: { status: "pagar" } })
/** Count-up, then a beat to see the result, then the chain slides on. */
const TELL_MS = 1700
const VIS_SVAR_MS = 1200

/** Swaps in the English text the server sent alongside the Norwegian (values are never part of it). */
function paEngelsk(k: MelKategoriVisning): MelKategoriVisning {
  if (!k.en) return k
  return {
    ...k,
    ...k.en,
    kjede: k.kjede.map((item) => (item.en ? { ...item, name: item.en.name, detail: item.en.detail } : item)),
  }
}

// spillSpor already picks `meldingEn` when the route sends one; this covers a message thrown in Norwegian
// before the reader switched language.
const FEIL_EN: Record<string, string> = {
  "Ugyldig forespørsel.": "Invalid request.",
  "Ugyldig runde.": "Invalid round.",
  "Noe gikk galt.": "Something went wrong.",
}

// Races up and then crawls the last stretch, so the final digits keep you waiting.
const myk = (p: number) => (p >= 1 ? 1 : (1 - Math.pow(2, -9 * p)) / (1 - Math.pow(2, -9)))

/** Rolls the number up from zero with soft ticks, then reports when it has landed. */
function Teller({ verdi, format, onFerdig }: { verdi: number; format: MelKategoriVisning["format"]; onFerdig?: () => void }) {
  const sprak = useSprak()
  const [vist, setVist] = useState(format === "year" ? verdi : 0)
  const [landet, setLandet] = useState(false)
  const ferdig = useRef(onFerdig)
  useEffect(() => {
    ferdig.current = onFerdig
  })
  useEffect(() => {
    if (format === "year") {
      ferdig.current?.()
      return
    }
    let ramme = 0
    let sisteTikk = -Infinity
    const start = performance.now()
    const steg = (t: number) => {
      const p = Math.min(1, (t - start) / TELL_MS)
      setVist(verdi * myk(p))
      // Ticks start fast and slow down with the number, rising in pitch towards the end.
      if (p < 1 && t - sisteTikk >= 35 + 230 * p * p) {
        sisteTikk = t
        lyder.tikk(p)
      }
      if (p < 1) ramme = requestAnimationFrame(steg)
      else {
        setLandet(true)
        ferdig.current?.()
      }
    }
    ramme = requestAnimationFrame(steg)
    return () => cancelAnimationFrame(ramme)
  }, [verdi, format])
  // A little bump when the number lands.
  return <span className={`inline-block ${landet ? "mel-landet" : ""}`}>{formaterVerdi(format === "decimal" ? Math.round(vist * 10) / 10 : vist, format, sprak)}</span>
}

function Bilde({ item, format }: { item: MelItemVisning; format: MelKategoriVisning["bildeformat"] }) {
  const [feilet, setFeilet] = useState(false)
  const storrelse = format === "portrett" ? "aspect-[2/3] w-full max-w-36" : "aspect-square w-full max-w-40"
  if (!item.bilde || feilet) {
    return (
      <span
        className={`flex items-center justify-center rounded-2xl bg-neutral-50 text-5xl leading-none transition duration-300 group-hover:scale-[1.03] ${storrelse}`}
        aria-hidden="true"
      >
        {item.emoji}
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote pictures from several hosts, sized by CSS
    <img
      src={item.bilde}
      alt=""
      loading="eager"
      referrerPolicy="no-referrer"
      onError={() => setFeilet(true)}
      className={`rounded-2xl bg-neutral-100 object-cover shadow-sm transition duration-300 group-hover:scale-[1.03] ${storrelse}`}
    />
  )
}

type Rolle = "forbi" | "venstre" | "hoyre" | "kommer"

function ValgKort({
  item,
  verdi,
  kategori,
  rolle,
  onVelg,
  avslort,
  deaktivert,
  vinner,
  valgt,
  onTalt,
}: {
  item: MelItemVisning
  verdi?: number
  kategori: MelKategoriVisning
  rolle: Rolle
  onVelg: () => void
  /** The current round has been answered. */
  avslort: boolean
  deaktivert: boolean
  vinner: boolean
  valgt: boolean
  onTalt?: () => void
}) {
  const sprak = useSprak()
  const aktiv = rolle === "venstre" || rolle === "hoyre"
  // The left card carries over from the previous round, so its value is known from the start.
  const visVerdi = (rolle === "venstre" || rolle === "forbi" || (rolle === "hoyre" && avslort)) && verdi !== undefined
  const ramme =
    !aktiv || !avslort
      ? "border-black/5 hover:-translate-y-1 hover:border-black/15 hover:shadow-lg"
      : vinner
        ? "border-emerald-500 bg-emerald-50 scale-[1.02]"
        : valgt
          ? "border-rose-400 bg-rose-50"
          : "border-black/5 opacity-75"
  return (
    <button
      type="button"
      onClick={onVelg}
      disabled={!aktiv || avslort || deaktivert}
      tabIndex={aktiv ? 0 : -1}
      aria-hidden={!aktiv}
      className={`group relative flex min-h-60 w-[calc((100%-0.75rem)/2)] shrink-0 flex-col items-center justify-start rounded-3xl border-2 bg-[var(--spill-flate)] px-3 pt-5 pb-4 text-center transition-[transform,border-color,background-color,opacity,box-shadow] duration-300 ease-out disabled:cursor-default ${ramme} ${
        aktiv ? "" : "opacity-0"
      }`}
    >
      {aktiv && avslort && valgt ? (
        <span
          className={`mel-pop absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-full text-xs text-white ${
            vinner ? "bg-emerald-500" : "bg-rose-500"
          }`}
        >
          {vinner ? "✓" : "✕"}
        </span>
      ) : null}
      <Bilde item={item} format={kategori.bildeformat} />
      <span className="mt-4 text-[15px] font-semibold leading-tight tracking-tight text-neutral-950">{item.name}</span>
      {item.detail ? <span className="mt-1 font-mono text-[10px] text-neutral-400">{item.detail}</span> : null}
      <span
        className={`mt-4 min-h-12 text-lg font-semibold tabular-nums tracking-tight transition-colors duration-300 ${
          visVerdi ? (aktiv && avslort && vinner ? "text-emerald-700" : "text-neutral-700") : "text-neutral-300"
        }`}
      >
        {visVerdi ? (
          <>
            {rolle === "hoyre" ? <Teller verdi={verdi} format={kategori.format} onFerdig={onTalt} /> : formaterVerdi(verdi, kategori.format, sprak)}
            {kategori.unit ? <span className="block text-[11px] font-normal text-neutral-500">{kategori.unit}</span> : null}
          </>
        ) : (
          "?"
        )}
      </span>
    </button>
  )
}

function Fremdrift({ kategorier, svar }: { kategorier: MelKategoriVisning[]; svar: SvarRad[] }) {
  const t = useT()
  const antall = kategorier.reduce((s, k) => s + k.antall, 0)
  let i = 0
  return (
    <div className="flex flex-1 gap-1.5" aria-label={t(`${svar.length} av ${antall} runder`, `${svar.length} of ${antall} rounds`)}>
      {kategorier.map((k) => (
        <div key={k.id} className="flex flex-1 gap-0.5">
          {Array.from({ length: k.antall }, (_, j) => {
            const n = i++
            const s = svar[n]
            const farge = s === undefined ? "bg-black/10" : s.valg === s.fasit ? "bg-emerald-500" : "bg-rose-500"
            return <span key={j} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${farge}`} />
          })}
        </div>
      ))}
    </div>
  )
}

type RundeVisning = {
  a: MelItemVisning
  b: MelItemVisning
  kategori: MelKategoriVisning
  ki: number
  nr: number
  startIndeks: number
}

export function MerEllerMindre({ dato, kategorier: medBeggeSprak }: { dato: string; kategorier: MelKategoriVisning[] }) {
  const sprak = useSprak()
  const t = useT()
  const kategorier = useMemo(() => (sprak === "en" ? medBeggeSprak.map(paEngelsk) : medBeggeSprak), [sprak, medBeggeSprak])
  const { verdi, lastet, oppdater } = useDagligTilstand<Tilstand>("mer-eller-mindre", dato, tom)
  const runder: RundeVisning[] = []
  let startIndeks = 0
  kategorier.forEach((k, ki) => {
    for (let nr = 0; nr < k.antall; nr++) {
      runder.push({ a: k.kjede[nr], b: k.kjede[nr + 1], kategori: k, ki, nr, startIndeks })
    }
    startIndeks += k.antall
  })
  const totalt = runder.length
  const [visning, setVisning] = useState<number | null>(null)
  const [opptatt, setOpptatt] = useState(false)
  const [feil, setFeil] = useState<string | null>(null)
  const [klareKategorier, setKlare] = useState<Set<number>>(new Set())
  const tidsur = useRef<ReturnType<typeof setTimeout> | null>(null)

  const neste = verdi.svar.length
  const aktiv = visning ?? neste
  const ferdig = neste >= totalt && visning === null
  const runde = runder[Math.min(aktiv, totalt - 1)]
  const visOverskrift = !ferdig && visning === null && runde.nr === 0 && !klareKategorier.has(runde.ki)

  useEffect(
    () => () => {
      if (tidsur.current) clearTimeout(tidsur.current)
    },
    [],
  )

  const velg = async (valg: 0 | 1) => {
    if (visning !== null || opptatt || ferdig || visOverskrift) return
    const n = neste
    setFeil(null)
    setOpptatt(true)
    lyder.velg()
    try {
      const res = await spillSpor<{ fasit: 0 | 1; verdi: number }>("mer-eller-mindre", "/spill/api/mer-eller-mindre", {
        dato,
        nr: n,
        valg,
      })
      oppdater((t) => {
        if (t.svar.length !== n) return t
        const svar: SvarRad[] = [...t.svar, { valg, fasit: res.fasit, verdi: res.verdi }]
        if (svar.length < totalt) return { v: 4, svar, resultat: { status: "pagar", etikett: `${svar.length}/${totalt} runder` } }
        const poeng = svar.filter((s) => s.valg === s.fasit).length
        return { v: 4, svar, resultat: { status: "ferdig", etikett: `${poeng}/${totalt}`, poeng } }
      })
      setVisning(n)
      tidsur.current = setTimeout(() => setVisning(null), TELL_MS + VIS_SVAR_MS)
    } catch (err) {
      setFeil((err as Error).message)
    } finally {
      setOpptatt(false)
    }
  }

  const gaVidere = () => {
    if (tidsur.current) clearTimeout(tidsur.current)
    setVisning(null)
  }

  // Keyboard: 1/← picks left, 2/→ picks right, Enter/space continues.
  const tastRef = useRef({ velg, gaVidere, visOverskrift, visning, ki: runde?.ki })
  useEffect(() => {
    tastRef.current = { velg, gaVidere, visOverskrift, visning, ki: runde?.ki }
  })
  useEffect(() => {
    const ved = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable]")) return
      const t = tastRef.current
      if (t.visOverskrift && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault()
        setKlare((s) => new Set(s).add(t.ki))
      } else if (t.visning !== null && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault()
        t.gaVidere()
      } else if (e.key === "1" || e.key === "ArrowLeft") void t.velg(0)
      else if (e.key === "2" || e.key === "ArrowRight") void t.velg(1)
    }
    window.addEventListener("keydown", ved)
    return () => window.removeEventListener("keydown", ved)
  }, [])

  if (!lastet) return <div key="laster" className="h-96 animate-pulse rounded-3xl bg-white/5" />

  if (ferdig) return <Resultater dato={dato} kategorier={kategorier} svar={verdi.svar} />

  const svartRad = visning !== null ? verdi.svar[visning] : undefined
  const kjede = runde.kategori.kjede
  const verdiForKort = (i: number): number | undefined =>
    i === 0 ? runde.kategori.startVerdi : verdi.svar[runde.startIndeks + i - 1]?.verdi
  const rolle = (i: number): Rolle => (i < runde.nr ? "forbi" : i === runde.nr ? "venstre" : i === runde.nr + 1 ? "hoyre" : "kommer")

  return (
    <div className="flex flex-1 flex-col gap-5">
      <Fremdrift kategorier={kategorier} svar={verdi.svar} />

      {visOverskrift ? (
        <Kort key={`intro-${runde.ki}`} className="mel-inn flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-neutral-400">
            {t("Kategori", "Category")} {runde.ki + 1} {t("av", "of")} {kategorier.length}
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-neutral-950">{runde.kategori.title}</h2>
          <p className="mt-2 max-w-xs text-sm leading-6 text-neutral-500">{runde.kategori.question}</p>
          <Knapp className="mt-8 min-w-40" onClick={() => setKlare((s) => new Set(s).add(runde.ki))} autoFocus>
            {neste === 0 ? "Start" : t("Fortsett", "Continue")}
          </Knapp>
          <p className="mt-6 font-mono text-[10px] text-neutral-400">
            {t("Kilde:", "Source:")} {runde.kategori.source}
          </p>
        </Kort>
      ) : (
        <div key={`kategori-${runde.ki}`} className="mel-inn flex flex-col gap-5">
          <div className="text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-neutral-400">
              {runde.kategori.title} · {runde.nr + 1}/{runde.kategori.antall}
            </p>
            <h2 className="mt-2 text-lg font-semibold tracking-tight text-neutral-950">{runde.kategori.question}</h2>
          </div>

          {/* The whole chain sits on one track; each round slides it one card to the left. */}
          <div className="relative -mx-1 overflow-hidden px-1 py-2">
            <div
              className="flex gap-3 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `translateX(calc(${-runde.nr} * (50% + 0.375rem)))` }}
            >
              {kjede.map((item, i) => (
                <ValgKort
                  key={`${item.name}-${i}`}
                  item={item}
                  verdi={verdiForKort(i)}
                  kategori={runde.kategori}
                  rolle={rolle(i)}
                  onVelg={() => void velg(i === runde.nr ? 0 : 1)}
                  avslort={svartRad !== undefined}
                  deaktivert={opptatt}
                  vinner={svartRad !== undefined && ((i === runde.nr && svartRad.fasit === 0) || (i === runde.nr + 1 && svartRad.fasit === 1))}
                  valgt={svartRad !== undefined && ((i === runde.nr && svartRad.valg === 0) || (i === runde.nr + 1 && svartRad.valg === 1))}
                  onTalt={
                    i === runde.nr + 1 && svartRad !== undefined
                      ? () => (svartRad.valg === svartRad.fasit ? lyder.riktig() : lyder.feil())
                      : undefined
                  }
                />
              ))}
            </div>
            <span className="pointer-events-none absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-black/5 bg-[var(--spill-flate)] font-mono text-[10px] uppercase text-neutral-500 shadow-sm">
              {t("eller", "or")}
            </span>
          </div>

          <Forhandslast runde={runder[aktiv + 1]} />

          <div className="flex h-11 items-center justify-center">
            {/* The next pair comes by itself shortly after the number lands. */}
            {feil ? (
              <p className="font-mono text-[11px] text-rose-600" role="status">
                {t(feil, FEIL_EN[feil] ?? feil)}
              </p>
            ) : svartRad !== undefined ? (
              <p className={`mel-inn font-mono text-[11px] uppercase tracking-widest ${svartRad.valg === svartRad.fasit ? "text-emerald-700" : "text-rose-700"}`}>
                {svartRad.valg === svartRad.fasit ? t("Riktig!", "Correct!") : t("Feil", "Wrong")}
              </p>
            ) : (
              <p className="font-mono text-[11px] text-neutral-400">
                {t("Poeng:", "Score:")} {verdi.svar.filter((s) => s.valg === s.fasit).length}
              </p>
            )}
          </div>
          <Kreditering runde={runde} />
        </div>
      )}
    </div>
  )
}

/** Warms the browser cache so the next pair appears without a flash. */
function Forhandslast({ runde }: { runde?: RundeVisning }) {
  useEffect(() => {
    for (const item of runde ? [runde.a, runde.b] : []) if (item.bilde) new Image().src = item.bilde
  }, [runde])
  return null
}

const kildenavn = (url: string) => {
  const vert = new URL(url).hostname
  if (vert.includes("deezer")) return "Deezer"
  if (vert.includes("tvmaze")) return "TVmaze"
  if (vert.includes("commons")) return "Wikimedia Commons"
  return "Wikipedia"
}

/** Every picture links to its source page, where author and licence are listed. */
function Kreditering({ runde }: { runde: RundeVisning }) {
  const t = useT()
  const kilder = [runde.a, runde.b].filter((x) => x.bilde && x.kilde)
  if (!kilder.length) return null
  return (
    <p className="text-center font-mono text-[9px] text-neutral-400">
      {t("Bilder:", "Images:")}{" "}
      {kilder.map((x, i) => (
        <span key={x.name}>
          {i > 0 ? " · " : null}
          <a href={x.kilde} target="_blank" rel="noreferrer" className="underline decoration-neutral-300 hover:text-neutral-600">
            {x.name}
          </a>{" "}
          ({kildenavn(x.kilde!)})
        </span>
      ))}
    </p>
  )
}

function Resultater({ dato, kategorier, svar }: { dato: string; kategorier: MelKategoriVisning[]; svar: SvarRad[] }) {
  const sprak = useSprak()
  const t = useT()
  const alle = useResultater("mer-eller-mindre")
  let i = 0
  const rader = kategorier.map((k) => {
    const merker = Array.from({ length: k.antall }, () => {
      const s = svar[i++]
      return Boolean(s && s.valg === s.fasit)
    })
    return { k, merker, riktige: merker.filter(Boolean).length }
  })
  const poeng = rader.reduce((s, r) => s + r.riktige, 0)
  const totalt = rader.reduce((s, r) => s + r.merker.length, 0)
  const ferdige = Object.values(alle).filter((r) => r.status === "ferdig" && typeof r.poeng === "number")
  const snitt = ferdige.length ? ferdige.reduce((s, r) => s + (r.poeng ?? 0), 0) / ferdige.length : poeng
  const omtale =
    poeng >= 23
      ? t("Helt rått.", "Absolutely unreal.")
      : poeng >= 19
        ? t("Sterkt!", "Strong!")
        : poeng >= 15
          ? t("Godt jobba.", "Nice work.")
          : poeng >= 11
            ? t("Ikke verst.", "Not bad.")
            : t("Det var en tøff dag.", "That was a tough one.")

  const delTekst = [
    `${t("Mer eller Mindre", "More or Less")} · ${formaterDato(dato, "kort", sprak)}`,
    `${poeng}/${totalt}`,
    ...rader.map((r) => `${r.merker.map((m) => (m ? "🟩" : "🟥")).join("")} ${r.k.title}`),
    "thodh.com/spill",
  ].join("\n")

  return (
    <div className="flex flex-col gap-4">
      <Kort className="px-6 py-8 text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-neutral-400">{t("Dagens resultat", "Today's result")}</p>
        <p className="mt-3 text-6xl font-semibold tabular-nums tracking-tight text-neutral-950">
          {poeng}
          <span className="text-2xl text-neutral-400">/{totalt}</span>
        </p>
        <p className="mt-2 text-sm text-neutral-500">{omtale}</p>
        <div className="mt-6 grid grid-cols-2 gap-3 text-left">
          <div className="rounded-2xl bg-neutral-50 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">{t("Ditt snitt", "Your average")}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {snitt.toLocaleString(sprak === "en" ? "en-GB" : "nb-NO", { maximumFractionDigits: 1 })}
            </p>
          </div>
          <div className="rounded-2xl bg-neutral-50 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">{t("Spilt", "Played")}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {ferdige.length || 1} {(ferdige.length || 1) === 1 ? t("dag", "day") : t("dager", "days")}
            </p>
          </div>
        </div>
      </Kort>

      <Kort className="divide-y divide-black/5">
        {rader.map(({ k, merker, riktige }) => (
          <div key={k.id} className="flex items-center gap-3 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-neutral-900">{k.title}</p>
              <p className="truncate font-mono text-[10px] text-neutral-400">{k.source}</p>
            </div>
            <div className="flex gap-1">
              {merker.map((m, j) => (
                <span key={j} className={`h-4 w-4 rounded ${m ? "bg-emerald-500" : "bg-rose-500"}`} />
              ))}
            </div>
            <span className="w-8 text-right font-mono text-xs tabular-nums text-neutral-500">
              {riktige}/{merker.length}
            </span>
          </div>
        ))}
      </Kort>

      <div className="flex justify-center gap-2">
        <DelKnapp tekst={delTekst} />
      </div>
    </div>
  )
}
