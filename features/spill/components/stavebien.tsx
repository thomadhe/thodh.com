"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useSprak, useT } from "@/lib/sprak"
import type { StavebienWord } from "../data/types"
import { formaterDato } from "../lib/dag"
import { useDagligTilstand, useResultater, type Resultat } from "../lib/lagring"
import { lyder } from "../lib/lyd"
import { erRiktigStavet, LIV } from "../lib/stavebien-regler"
import { lydTekst, type LydDel } from "../lib/stavebien-lyd"
import { DelKnapp, Knapp, Kort } from "./spill-ramme"

/** A day's word plus URLs of its pre-recorded audio, when generated. */
export type StaveOrd = StavebienWord & { lyd?: Partial<Record<LydDel, string>> }

// v3: English words. Older saves (Norwegian words) are dropped by the version check.
type Tilstand = { v: 3; svar: string[]; resultat: Resultat }
const tom = (): Tilstand => ({ v: 3, svar: [], resultat: { status: "pagar" } })

function abonnerStemmer(varsle: () => void) {
  if (!("speechSynthesis" in window)) return () => {}
  speechSynthesis.addEventListener("voiceschanged", varsle)
  return () => speechSynthesis.removeEventListener("voiceschanged", varsle)
}

/** Fallback voice when a clip is missing: the most natural English voice the browser has. */
function finnStemme() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return undefined
  const stemmer = speechSynthesis.getVoices().filter((v) => /^en(-|_|$)/i.test(v.lang))
  // Neural voices (Edge "Natural", Google, Apple premium) sound far less robotic than the old desktop ones.
  const poeng = (v: SpeechSynthesisVoice) =>
    (/natural|neural|online|premium|enhanced|google/i.test(v.name) ? 2 : 0) + (/^en[-_]US/i.test(v.lang) ? 1 : 0)
  return stemmer.sort((a, b) => poeng(b) - poeng(a))[0]
}

/** "ja" / "nei" / "laster" — whether an English voice is installed. */
function useStemme() {
  return useSyncExternalStore(
    abonnerStemmer,
    () => {
      if (!("speechSynthesis" in window)) return "nei"
      if (speechSynthesis.getVoices().length === 0) return "laster"
      return finnStemme() ? "ja" : "nei"
    },
    () => "laster",
  )
}

let spiller: HTMLAudioElement | null = null

function stoppLyd() {
  spiller?.pause()
  if (typeof window !== "undefined" && "speechSynthesis" in window) speechSynthesis.cancel()
}

function si(tekst: string) {
  const stemme = finnStemme()
  if (!stemme) return
  stoppLyd()
  const u = new SpeechSynthesisUtterance(tekst)
  u.voice = stemme
  u.lang = stemme.lang
  u.rate = 0.9
  speechSynthesis.speak(u)
}

/** Plays the recorded clip when there is one, otherwise falls back to the browser's voice. */
function les(o: StaveOrd, del: LydDel) {
  const url = o.lyd?.[del]
  if (!url) return si(lydTekst(o, del))
  stoppLyd()
  spiller = new Audio(url)
  spiller.play().catch(() => si(lydTekst(o, del)))
}

function LesKnapp({ onClick, etikett }: { onClick: () => void; etikett: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-yellow-200 align-[-3px] text-[11px] not-italic transition hover:bg-yellow-300"
      aria-label={etikett}
      title={etikett}
    >
      🔊
    </button>
  )
}

function Hjerter({ igjen }: { igjen: number }) {
  const t = useT()
  return (
    <span className="flex gap-1" aria-label={t(`${igjen} liv igjen`, `${igjen} ${igjen === 1 ? "life" : "lives"} left`)}>
      {Array.from({ length: LIV }, (_, i) => (
        <span key={i} className={`text-base transition ${i < igjen ? "" : "opacity-20 grayscale"}`} aria-hidden="true">
          ❤️
        </span>
      ))}
    </span>
  )
}

const BOKSTAV_MS = 110

/**
 * The right spelling appears one letter at a time with a tick, like a spelling bee judge reading it out.
 * Letters the player got right are green, the rest red. Calls `onFerdig` once the whole word is shown.
 */
function Avsloring({ svar, fasit, riktig, onFerdig }: { svar: string; fasit: string; riktig: boolean; onFerdig: () => void }) {
  const [vist, setVist] = useState(0)
  const ferdig = useRef(onFerdig)
  useEffect(() => {
    ferdig.current = onFerdig
  })
  useEffect(() => {
    let n = 0
    const t = setInterval(() => {
      n++
      setVist(n)
      lyder.tikk()
      if (n >= fasit.length) {
        clearInterval(t)
        setTimeout(() => {
          if (riktig) lyder.riktig()
          else lyder.feil()
          ferdig.current()
        }, 160)
      }
    }, BOKSTAV_MS)
    return () => clearInterval(t)
  }, [fasit, riktig])
  // Always one line: long words get narrower boxes and smaller letters (container units of the card's width).
  const n = fasit.length
  const mellom = n > 10 ? 2 : 4
  const bredde = `min(2rem, calc((100cqw - ${(n - 1) * mellom}px) / ${n}))`
  return (
    <span className="flex w-full justify-center font-mono font-semibold [container-type:inline-size]" style={{ gap: mellom }} aria-label={fasit}>
      {[...fasit].map((t, i) => (
        <span
          key={i}
          style={{ width: bredde, height: `calc(${bredde} * 1.25)`, fontSize: `calc(${bredde} * 0.75)` }}
          className={`flex shrink-0 items-center justify-center rounded-lg border-b-2 transition-all duration-200 ${
            i >= vist
              ? "translate-y-1 border-neutral-300 text-transparent"
              : svar[i]?.toLowerCase() === t.toLowerCase()
                ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                : "border-rose-500 bg-rose-50 text-rose-700"
          }`}
        >
          {t}
        </span>
      ))}
    </span>
  )
}

function Tilbakemelding({
  svar,
  fasit,
  riktig,
  sisteKnapp,
  onNeste,
}: {
  svar: string
  fasit: string
  riktig: boolean
  sisteKnapp: string
  onNeste: () => void
}) {
  const t = useT()
  const [klar, setKlar] = useState(false)
  const farge = !klar ? "" : riktig ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"
  return (
    <Kort className={`px-5 py-5 text-center transition-colors duration-300 ${farge}`}>
      <Avsloring svar={svar} fasit={fasit} riktig={riktig} onFerdig={() => setKlar(true)} />
      <div className={`transition-opacity duration-300 ${klar ? "opacity-100" : "opacity-0"}`}>
        <p className={`mt-3 text-lg font-semibold ${riktig ? "text-emerald-800" : "text-rose-700"}`}>{riktig ? t("Riktig! 🐝", "Correct! 🐝") : t("Ikke helt", "Not quite")}</p>
        {!riktig ? (
          <p className="mt-1 text-sm text-neutral-600">
            {t("Du skrev:", "You wrote:")} <span className="font-mono line-through decoration-rose-400">{svar}</span>
          </p>
        ) : null}
        <Knapp className="mt-4 min-w-36" onClick={onNeste} disabled={!klar}>
          {sisteKnapp}
        </Knapp>
      </div>
    </Kort>
  )
}

export function Stavebien({ dato, ord }: { dato: string; ord: StaveOrd[] }) {
  const { verdi, lastet, oppdater } = useDagligTilstand<Tilstand>("stavebien", dato, tom)
  const stemme = useStemme()
  const t = useT()
  const [tekst, setTekst] = useState("")
  const [vist, setVist] = useState<Set<"definisjon" | "setning" | "opprinnelse">>(new Set())
  const [tilbakemelding, setTilbakemelding] = useState<number | null>(null)
  const felt = useRef<HTMLInputElement>(null)

  const feil = verdi.svar.filter((s, i) => !erRiktigStavet(s, ord[i])).length
  const igjen = LIV - feil
  const indeks = verdi.svar.length
  const ferdig = (indeks >= ord.length || igjen <= 0) && tilbakemelding === null
  const visIndeks = tilbakemelding ?? indeks
  const naa = ord[Math.min(visIndeks, ord.length - 1)]

  useEffect(() => {
    if (tilbakemelding === null) felt.current?.focus()
  }, [tilbakemelding, indeks])

  useEffect(() => stoppLyd, [])

  const harLyd = (del: LydDel) => Boolean(naa.lyd?.[del]) || stemme === "ja"
  const utenStemme = stemme === "nei" && !naa.lyd?.ord
  const synlig = (n: "definisjon" | "setning" | "opprinnelse") => vist.has(n) || (utenStemme && n !== "opprinnelse")

  const send = (e: React.FormEvent) => {
    e.preventDefault()
    const svar = tekst.trim()
    if (!svar || tilbakemelding !== null || ferdig) return
    const n = indeks
    oppdater((t) => {
      if (t.svar.length !== n) return t
      const alle = [...t.svar, svar]
      const riktige = alle.filter((s, i) => erRiktigStavet(s, ord[i])).length
      const feil = alle.length - riktige
      const slutt = alle.length >= ord.length || feil >= LIV
      return {
        v: 3,
        svar: alle,
        resultat: slutt
          ? { status: riktige === ord.length ? "vunnet" : "ferdig", etikett: `${riktige}/${ord.length}`, poeng: riktige }
          : { status: "pagar", etikett: `${alle.length}/${ord.length} ord` },
      }
    })
    setTilbakemelding(n)
    setTekst("")
  }

  const neste = () => {
    setTilbakemelding(null)
    setVist(new Set())
    // The click is a user gesture, so the next word can be read straight away.
    if (indeks < ord.length && igjen > 0) les(ord[indeks], "ord")
  }

  if (!lastet) return <div key="laster" className="h-96 animate-pulse rounded-3xl bg-white/5" />
  if (ferdig) return <Resultat dato={dato} ord={ord} svar={verdi.svar} />

  const svart = tilbakemelding !== null ? verdi.svar[tilbakemelding] : undefined
  const riktig = svart !== undefined && erRiktigStavet(svart, naa)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex gap-1" aria-label={t(`Ord ${visIndeks + 1} av ${ord.length}`, `Word ${visIndeks + 1} of ${ord.length}`)}>
          {ord.map((o, i) => {
            const s = verdi.svar[i]
            const farge =
              s === undefined
                ? i === visIndeks
                  ? "bg-neutral-900"
                  : "bg-black/10"
                : erRiktigStavet(s, o)
                  ? "bg-emerald-500"
                  : "bg-rose-500"
            return <span key={i} className={`h-1.5 w-5 rounded-full ${farge}`} />
          })}
        </div>
        <Hjerter igjen={igjen} />
      </div>

      <Kort className="px-5 py-7 text-center sm:px-8">
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-neutral-400">
          {t(`Ord ${visIndeks + 1} av ${ord.length} · Nivå ${naa.level}`, `Word ${visIndeks + 1} of ${ord.length} · Level ${naa.level}`)}
        </p>

        {utenStemme ? (
          <p className="mx-auto mt-4 max-w-sm rounded-2xl bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
            {t("Ingen engelsk stemme i nettleseren. Bruk definisjon og eksempel.", "No English voice in this browser. Use the definition and example.")}
          </p>
        ) : (
          <div className="mt-5 flex items-center justify-center">
            <button
              type="button"
              onClick={() => les(naa, "ord")}
              disabled={!harLyd("ord")}
              className="flex h-20 w-20 items-center justify-center rounded-full bg-yellow-300 text-3xl shadow-sm transition hover:scale-105 hover:bg-yellow-400 active:scale-95 disabled:opacity-50"
              aria-label={t("Hør ordet", "Hear the word")}
            >
              🔊
            </button>
          </div>
        )}

        <p className="mt-4 font-mono text-[11px] text-neutral-400">{t(`${naa.word.length} bokstaver`, `${naa.word.length} letters`)}</p>

        <div className="mt-5 flex flex-wrap justify-center gap-1.5">
          {(
            [
              ["definisjon", t("Definisjon", "Definition")],
              ["setning", t("Eksempel", "Example")],
              ["opprinnelse", t("Opprinnelse", "Origin")],
            ] as const
          ).map(([n, etikett]) => (
            <button
              key={n}
              type="button"
              onClick={() => setVist((s) => new Set(s).add(n))}
              className={`rounded-full px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest transition ${
                synlig(n) ? "bg-neutral-900 text-neutral-50" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
              }`}
            >
              {etikett}
            </button>
          ))}
        </div>
        <div className="mt-4 space-y-2 text-left text-sm leading-6 text-neutral-700">
          {synlig("definisjon") ? (
            <p>
              {harLyd("definisjon") ? <LesKnapp onClick={() => les(naa, "definisjon")} etikett={t("Hør definisjonen", "Hear the definition")} /> : null}
              {naa.definition}
            </p>
          ) : null}
          {synlig("setning") ? (
            <p className="italic text-neutral-500">
              {harLyd("setning") ? <LesKnapp onClick={() => les(naa, "setning")} etikett={t("Hør eksempelet", "Hear the example")} /> : null}
              {naa.sentence.split("___").map((del, i, deler) => (
                <span key={i}>
                  {del}
                  {i < deler.length - 1 ? (
                    svart !== undefined ? (
                      <strong className="not-italic text-neutral-900">{naa.word}</strong>
                    ) : (
                      <span className="inline-block w-14 border-b border-neutral-400 align-baseline" />
                    )
                  ) : null}
                </span>
              ))}
            </p>
          ) : null}
          {synlig("opprinnelse") ? <p className="font-mono text-xs text-neutral-500">{naa.origin}</p> : null}
        </div>
      </Kort>

      {svart !== undefined ? (
        <Tilbakemelding
          key={visIndeks}
          svar={svart}
          fasit={naa.word}
          riktig={riktig}
          sisteKnapp={indeks >= ord.length || igjen <= 0 ? t("Se resultat", "See result") : t("Neste ord", "Next word")}
          onNeste={neste}
        />
      ) : (
        <form onSubmit={send} className="flex gap-2">
          <input
            ref={felt}
            value={tekst}
            onChange={(e) => setTekst(e.target.value)}
            placeholder={t("Stav ordet", "Spell the word")}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            aria-label={t("Stav ordet", "Spell the word")}
            className="h-12 min-w-0 flex-1 rounded-2xl border border-black/10 bg-[var(--spill-flate)] px-4 text-base tracking-wide text-neutral-950 shadow-sm outline-none transition placeholder:text-neutral-400 focus:border-neutral-900"
          />
          <Knapp type="submit" disabled={!tekst.trim()} className="h-12 rounded-2xl">
            {t("Stav", "Spell")}
          </Knapp>
        </form>
      )}
    </div>
  )
}

function Resultat({ dato, ord, svar }: { dato: string; ord: StavebienWord[]; svar: string[] }) {
  const alle = useResultater("stavebien")
  const sprak = useSprak()
  const t = useT()
  const riktige = svar.filter((s, i) => erRiktigStavet(s, ord[i])).length
  const ferdige = Object.values(alle).filter((r) => r.status !== "pagar" && typeof r.poeng === "number")
  const snitt = ferdige.length ? ferdige.reduce((s, r) => s + (r.poeng ?? 0), 0) / ferdige.length : riktige
  const delTekst = [
    `${t("Stavebien", "Spelling Bee")} · ${formaterDato(dato, "kort", sprak)}`,
    `${riktige}/${ord.length}`,
    ord.map((o, i) => (svar[i] === undefined ? "⬜" : erRiktigStavet(svar[i], o) ? "🟨" : "🟥")).join(""),
    "thodh.com/spill",
  ].join("\n")

  return (
    <div className="flex flex-col gap-4">
      <Kort className="px-6 py-8 text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-neutral-400">{t("Dagens resultat", "Today's result")}</p>
        <p className="mt-3 text-6xl font-semibold tabular-nums tracking-tight text-neutral-950">
          {riktige}
          <span className="text-2xl text-neutral-400">/{ord.length}</span>
        </p>
        <p className="mt-2 text-sm text-neutral-500">
          {riktige === ord.length
            ? t("Feilfritt! Du er dagens bie. 🐝", "Flawless! You're today's bee. 🐝")
            : riktige >= 4
              ? t("Sterkt stavet.", "Strong spelling.")
              : t("Ordene ble vanskelige.", "Tough words today.")}
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3 text-left">
          <div className="rounded-2xl bg-neutral-50 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">{t("Ditt snitt", "Your average")}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{snitt.toLocaleString(t("nb-NO", "en-GB"), { maximumFractionDigits: 1 })}</p>
          </div>
          <div className="rounded-2xl bg-neutral-50 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">{t("Spilt", "Played")}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{ferdige.length || 1} {(ferdige.length || 1) === 1 ? t("dag", "day") : t("dager", "days")}</p>
          </div>
        </div>
      </Kort>

      <Kort className="divide-y divide-black/5">
        {ord.map((o, i) => {
          const s = svar[i]
          const ok = s !== undefined && erRiktigStavet(s, o)
          return (
            <div key={o.word} className="flex items-center gap-3 px-5 py-3">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] text-white ${
                  s === undefined ? "bg-neutral-300" : ok ? "bg-emerald-500" : "bg-rose-500"
                }`}
              >
                {s === undefined ? "–" : ok ? "✓" : "✕"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-neutral-900">{o.word}</p>
                <p className="truncate text-xs text-neutral-500">{o.definition}</p>
              </div>
              {s !== undefined && !ok ? <span className="font-mono text-xs text-rose-600 line-through">{s}</span> : null}
              <span className="font-mono text-[10px] text-neutral-400">{t("N", "L")}{o.level}</span>
            </div>
          )
        })}
      </Kort>

      <div className="flex justify-center">
        <DelKnapp tekst={delTekst} />
      </div>
    </div>
  )
}
