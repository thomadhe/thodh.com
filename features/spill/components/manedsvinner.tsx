"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { kanVaereInnlogget } from "@/lib/innlogget-hint"
import { useSprak } from "@/lib/sprak"
import { iDagOslo } from "../lib/dag"
import { STANDARD_FIGUR, type Figur as FigurValg } from "../lib/duell/figur"
import { erFeiringsuke, forrigeManed, manedsnavn } from "../lib/manedsvinner"
import { Figur } from "./stegern-bane"

type Vinner = {
  plass: number
  visningsnavn: string
  erMeg: boolean
  poeng: number
  dagsseiere: number
  spilt: number
  figur: FigurValg | null
}

const settNokkel = (maned: string) => `manedsvinner:${maned}`

/** Confetti pieces: fixed positions so server and client agree; only CSS moves them. */
const KONFETTI = Array.from({ length: 16 }, (_, i) => ({
  venstre: (i * 37 + 5) % 100,
  forsinkelse: -((i * 0.91) % 6),
  varighet: 5 + ((i * 7) % 10) / 4,
  farge: ["#facc15", "#f472b6", "#22d3ee", "#a3e635", "#fb923c", "#f8fafc"][i % 6],
  bredde: i % 3 === 0 ? 4 : 6,
}))

/** Placeholder podium for `?vinner=demo`: shows the look without anyone's real results. */
const DEMO: Vinner[] = [
  { plass: 1, visningsnavn: "Vinneren", erMeg: false, poeng: 412, dagsseiere: 9, spilt: 28, figur: { kropp: 2, hode: 3, oyne: 1, ekstra: 3 } },
  { plass: 2, visningsnavn: "Nummer to", erMeg: false, poeng: 377, dagsseiere: 6, spilt: 27, figur: { kropp: 1, hode: 1, oyne: 0, ekstra: 2 } },
  { plass: 3, visningsnavn: "Nummer tre", erMeg: false, poeng: 341, dagsseiere: 4, spilt: 25, figur: { kropp: 5, hode: 2, oyne: 3, ekstra: 1 } },
]

/** Podium block per place: height, colour and the darker bottom edge. */
const PALL: Record<number, { hoyde: number; farge: string; kant: string }> = {
  1: { hoyde: 72, farge: "#facc15", kant: "#b45309" },
  2: { hoyde: 54, farge: "#d4d4d8", kant: "#71717a" },
  3: { hoyde: 42, farge: "#f59e0b", kant: "#92400e" },
}

type Data = { maned: string; vinnere: Vinner[] }

// One request per month per page view, shared by the popup and the corner podium.
const hentet = new Map<string, Promise<Data | null>>()

/** Last month's top three (or `?vinner=YYYY-MM` / `?vinner=demo`); null when nobody won anything. */
function lastVinnere(): Promise<Data | null> {
  const test = new URLSearchParams(window.location.search).get("vinner")
  const iDag = iDagOslo()
  if (test === "demo") return Promise.resolve({ maned: forrigeManed(iDag), vinnere: DEMO })
  const maned = test && /^\d{4}-\d{2}$/.test(test) ? test : forrigeManed(iDag)
  let p = hentet.get(maned)
  if (!p) {
    const inn = kanVaereInnlogget()
    const lagret = lesLagretPall(maned, inn)
    if (lagret !== undefined) {
      p = Promise.resolve(lagret)
    } else {
      // A guest asks for the shared copy the CDN can keep; a signed-in player gets their own (to be marked "you").
      const url = `/spill/api/manedsvinner?maned=${maned}${inn ? "" : "&gjest=1"}`
      p = fetch(url, inn ? { cache: "no-store" } : undefined)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: Data | null) => {
          const pall = d?.vinnere?.some((v) => v.plass === 1) ? d : null
          if (d) lagrePall(maned, inn, pall)
          return pall
        })
        .catch(() => null)
    }
    hentet.set(maned, p)
  }
  return p
}

// A finished month's podium does not change, so this device keeps it for a while instead of asking on every visit to
// the desktop (for a signed-in player that request is a function call each time). Half a day, like the CDN's copy.
const PALL_LAGRES_MS = 12 * 60 * 60_000
const pallNokkel = (maned: string, inn: boolean) => `manedsvinner-pall:${maned}:${inn ? "inn" : "gjest"}`

function lesLagretPall(maned: string, inn: boolean): Data | null | undefined {
  if (maned >= iDagOslo().slice(0, 7)) return undefined
  try {
    const rad = JSON.parse(localStorage.getItem(pallNokkel(maned, inn)) ?? "null") as { tid: number; data: Data | null } | null
    return rad && Date.now() - rad.tid < PALL_LAGRES_MS ? rad.data : undefined
  } catch {
    return undefined
  }
}

function lagrePall(maned: string, inn: boolean, data: Data | null) {
  if (maned >= iDagOslo().slice(0, 7)) return
  try {
    localStorage.setItem(pallNokkel(maned, inn), JSON.stringify({ tid: Date.now(), data }))
  } catch {
    // Without storage the podium is simply fetched again next time.
  }
}

/** Top three in podium order, left to right: second, first, third. */
function iPallrekkefolge(vinnere: Vinner[]) {
  const topp = vinnere.filter((v) => v.plass <= 3).sort((a, b) => a.plass - b.plass).slice(0, 3)
  return [topp[1], topp[0], topp[2]].filter((v): v is Vinner => Boolean(v))
}

const skjultNokkel = (maned: string) => `minipall-skjult:${maned}`

/** Confetti over the corner podium: small pieces that fall a short way and fade, at fixed spots. */
const MINI_KONFETTI = Array.from({ length: 30 }, (_, i) => ({
  venstre: (i * 41 + 3) % 100,
  forsinkelse: -((i * 0.47) % 3.2),
  varighet: 2.2 + ((i * 7) % 10) / 6,
  farge: ["#facc15", "#f472b6", "#22d3ee", "#a3e635", "#fb923c", "#f8fafc", "#a78bfa"][i % 7],
  bredde: i % 3 === 0 ? 3 : i % 3 === 1 ? 4 : 5,
}))

const storForbokstav = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)

/** Long single-word names get a soft hyphen in the middle, so a narrow column breaks them as "Thomas-heesh". */
function delbartNavn(navn: string) {
  const mykBindestrek = "­"
  return navn
    .split(" ")
    .map((ord) => {
      if (ord.length < 8) return ord
      const midt = Math.ceil(ord.length / 2)
      return ord.slice(0, midt) + mykBindestrek + ord.slice(midt)
    })
    .join(" ")
}

/**
 * Last month's podium. On its own it pops up once per device the first week of a month; with `apen` it was
 * opened from the corner podium and always shows. `?vinner=YYYY-MM` or `?vinner=demo` forces it (to check the look).
 */
export function Manedsvinner({ apen = false, onLukk }: { apen?: boolean; onLukk?: () => void }) {
  const sprak = useSprak()
  const en = sprak === "en"
  const [data, setData] = useState<Data | null>(null)
  const [lukker, setLukker] = useState(false)

  useEffect(() => {
    if (!apen && !window.location.search.includes("vinner=")) {
      const iDag = iDagOslo()
      if (!erFeiringsuke(iDag)) return
      try {
        if (localStorage.getItem(settNokkel(forrigeManed(iDag)))) return
      } catch {
        return
      }
    }
    let aktiv = true
    void lastVinnere().then((d) => {
      if (aktiv && d) setData(d)
    })
    return () => {
      aktiv = false
    }
  }, [apen])

  useEffect(() => {
    if (!data) return
    const ved = (e: KeyboardEvent) => e.key === "Escape" && lukk()
    window.addEventListener("keydown", ved)
    return () => window.removeEventListener("keydown", ved)
  })

  if (!data) return null
  const { maned } = data
  const mnd = manedsnavn(maned, sprak)
  const Mnd = storForbokstav(mnd)
  const forste = data.vinnere.filter((v) => v.plass === 1)
  const pall = iPallrekkefolge(data.vinnere)
  const jegVant = forste.some((v) => v.erMeg)

  function lukk() {
    try {
      localStorage.setItem(settNokkel(maned), "1")
    } catch {}
    setLukker(true)
    window.setTimeout(() => {
      setData(null)
      onLukk?.()
    }, 180)
  }

  const tittel = jegVant
    ? en
      ? `You won ${mnd}!`
      : `Du vant ${mnd}!`
    : forste.length > 1
      ? en
        ? `${Mnd}'s winners`
        : `${Mnd}s vinnere`
      : en
        ? `${Mnd}'s winner`
        : `${Mnd}s vinner`

  return (
    <div
      className={`mv-bakgrunn fixed inset-0 z-[20000] flex items-center justify-center p-4 ${lukker ? "mv-lukker" : ""}`}
      onPointerDown={(e) => e.target === e.currentTarget && lukk()}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="mv-tittel" className="os-ut mv-vindu relative w-full max-w-[400px] p-[3px]">
        <div className="os-tittellinje flex h-7 items-center gap-1.5 pr-1 pl-2 text-[12px] font-bold" data-aktiv="true">
          <span aria-hidden="true">🏆</span>
          <span className="flex-1">{en ? "Monthly winner" : "Månedens vinner"}</span>
          <button
            type="button"
            onClick={lukk}
            aria-label={en ? "Close" : "Lukk"}
            className="os-knapp flex h-[18px] w-5 items-center justify-center p-0 text-[11px] leading-none font-bold text-black"
          >
            ✕
          </button>
        </div>

        <div className="mv-scene relative mt-[3px] overflow-hidden px-4 pt-5 text-center text-white">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            {KONFETTI.map((k, i) => (
              <span
                key={i}
                className="mv-konfetti absolute top-0"
                style={{
                  left: `${k.venstre}%`,
                  width: k.bredde,
                  height: k.bredde === 4 ? 4 : 3,
                  background: k.farge,
                  animationDelay: `${k.forsinkelse}s`,
                  animationDuration: `${k.varighet}s`,
                }}
              />
            ))}
          </div>

          <p className="relative text-[11px] font-bold tracking-[0.25em] text-[#facc15] uppercase">
            {en ? `${Mnd} is over` : `${Mnd} er over`}
          </p>
          <h2 id="mv-tittel" className="relative mt-1 text-[22px] leading-tight font-black">
            {tittel}
          </h2>

          {/* The podium: each character with their name over their head; they pop up third, second, first. */}
          <ol aria-label={en ? "Top three" : "Topp tre"} className="relative mx-auto mt-5 flex max-w-[320px] items-end justify-center">
            {pall.map((v) => {
              const p = PALL[v.plass] ?? PALL[3]
              const forsinkelse = `${v.plass === 1 ? 650 : v.plass === 2 ? 400 : 150}ms`
              return (
                <li key={v.visningsnavn} className="flex w-1/3 min-w-0 flex-col items-center">
                  {v.plass === 1 ? (
                    <span aria-hidden="true" className="mv-krone text-[22px] leading-none">
                      👑
                    </span>
                  ) : null}
                  <div className="mv-figur flex w-full min-w-0 flex-col items-center" style={{ animationDelay: forsinkelse }}>
                    <p className={`max-w-full px-1 text-center leading-tight font-black [overflow-wrap:anywhere] ${v.plass === 1 ? "text-[16px]" : "text-[13px]"}`}>
                      {delbartNavn(v.visningsnavn)}
                    </p>
                    {v.erMeg ? <p className="text-[10px] leading-tight text-white/70">{en ? "(you)" : "(deg)"}</p> : null}
                    <Figur figur={v.figur ?? STANDARD_FIGUR} stemning="glad" className={`mt-1 ${v.plass === 1 ? "h-28" : "h-20"}`} />
                  </div>
                  <div
                    className="flex w-full flex-col items-center pt-1.5 text-black"
                    style={{ height: p.hoyde, background: p.farge, boxShadow: `inset 0 -4px ${p.kant}, inset 1px 1px #fff9` }}
                  >
                    <span className="text-[18px] leading-none font-black">{v.plass}</span>
                    <span className="mt-0.5 text-[10px] font-bold tabular-nums">
                      {v.poeng} {en ? "pts" : "p"}
                    </span>
                  </div>
                </li>
              )
            })}
          </ol>
          <div aria-hidden="true" className="relative -mx-4 h-2.5 bg-[#0d0c33]" />
        </div>

        <div className="flex items-center justify-between gap-2 px-1 pt-[5px] pb-0.5">
          <Link prefetch={false} href="/spill/ledertavle" onClick={lukk} className="text-[12px] text-[#000080] underline">
            {en ? "See the leaderboard" : "Se ledertavla"}
          </Link>
          <button type="button" autoFocus onClick={lukk} className="os-knapp h-[26px] min-w-24 px-3 text-[12px] font-bold text-black">
            {jegVant ? (en ? "Thanks!" : "Takk!") : en ? "Congrats!" : "Gratulerer!"}
          </button>
        </div>
      </section>
    </div>
  )
}

/**
 * The corner of the desktop: last month's top three on a small podium, all month long. A click brings back the
 * big celebration; the ✕ hides it on this device until next month's winners arrive.
 */
export function VinnerPall({ apne }: { apne: () => void }) {
  const sprak = useSprak()
  const en = sprak === "en"
  const [data, setData] = useState<Data | null>(null)
  const [fest, setFest] = useState(false)

  useEffect(() => {
    let aktiv = true
    const iDag = iDagOslo()
    void lastVinnere().then((d) => {
      if (!aktiv || !d) return
      // Hidden with the ✕ means gone on this device until next month's winners, the first day included.
      try {
        if (localStorage.getItem(skjultNokkel(d.maned))) return
      } catch {}
      // Confetti the first week (or when `?vinner=` asks for the look).
      setFest(erFeiringsuke(iDag) || window.location.search.includes("vinner="))
      setData(d)
    })
    return () => {
      aktiv = false
    }
  }, [])

  if (!data) return null
  const Mnd = storForbokstav(manedsnavn(data.maned, sprak))
  const skjul = () => {
    try {
      localStorage.setItem(skjultNokkel(data.maned), "1")
    } catch {}
    setData(null)
  }
  const tittel = en ? `${Mnd}'s winners` : `${Mnd}s vinnere`

  return (
    <div className="group/pall relative">
      {fest ? (
        <div aria-hidden="true" className="pointer-events-none absolute -inset-x-4 -top-14 bottom-2 overflow-hidden">
          {MINI_KONFETTI.map((k, i) => (
            <span
              key={i}
              className="mv-konfetti-liten absolute top-0"
              style={{
                left: `${k.venstre}%`,
                width: k.bredde,
                height: k.bredde === 5 ? 3 : k.bredde,
                background: k.farge,
                animationDelay: `${k.forsinkelse}s`,
                animationDuration: `${k.varighet}s`,
              }}
            />
          ))}
        </div>
      ) : null}
      <button
        type="button"
        onClick={apne}
        aria-label={en ? `See ${Mnd}'s winners` : `Se ${tittel.toLowerCase()}`}
        className="mv-minipall group flex flex-col items-center rounded-[3px] px-1 pt-0.5 pb-1 hover:bg-white/10 focus-visible:outline focus-visible:outline-1 focus-visible:outline-white focus-visible:outline-dotted"
      >
        <span className="mb-0.5 text-[10px] tracking-[0.2em] text-white/70 uppercase">🏆 {tittel}</span>
        <ol className="flex items-end">
          {iPallrekkefolge(data.vinnere).map((v) => {
            const p = PALL[v.plass] ?? PALL[3]
            return (
              <li key={v.visningsnavn} className="flex w-[52px] min-w-0 flex-col items-center">
                <span className="max-w-full px-0.5 text-center text-[10px] leading-tight font-bold text-white [overflow-wrap:anywhere] [text-shadow:1px_1px_0_#000a]">
                  {delbartNavn(v.visningsnavn)}
                </span>
                <Figur
                  figur={v.figur ?? STANDARD_FIGUR}
                  stemning="glad"
                  className={`transition-transform duration-150 group-hover:-translate-y-0.5 ${v.plass === 1 ? "h-12" : "h-9"}`}
                />
                <span
                  className="flex w-full justify-center pt-px text-[9px] leading-none font-black text-black"
                  style={{ height: Math.round(p.hoyde / 4), background: p.farge, boxShadow: `inset 0 -2px ${p.kant}` }}
                >
                  {v.plass}
                </span>
              </li>
            )
          })}
        </ol>
      </button>
      <button
        type="button"
        onClick={skjul}
        aria-label={en ? "Hide the podium" : "Skjul pallen"}
        title={en ? "Hide until next month" : "Skjul til neste måned"}
        className="os-knapp absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center p-0 text-[9px] leading-none font-bold text-black opacity-80 sm:opacity-0 sm:group-hover/pall:opacity-100 sm:focus-visible:opacity-100"
      >
        ✕
      </button>
    </div>
  )
}
