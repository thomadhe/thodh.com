"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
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

/**
 * The first week of a month, last month's overall winner pops up on the desktop with their 6/7-stegern figure.
 * Shown once per device per month; `?vinner=YYYY-MM` shows any month (for checking how it looks).
 */
export function Manedsvinner() {
  const sprak = useSprak()
  const en = sprak === "en"
  const [data, setData] = useState<{ maned: string; vinnere: Vinner[] } | null>(null)
  const [lukker, setLukker] = useState(false)

  useEffect(() => {
    const test = new URLSearchParams(window.location.search).get("vinner")
    const iDag = iDagOslo()
    if (test === "demo") {
      const id = window.setTimeout(() => setData({ maned: forrigeManed(iDag), vinnere: DEMO }), 0)
      return () => window.clearTimeout(id)
    }
    const maned = test && /^\d{4}-\d{2}$/.test(test) ? test : forrigeManed(iDag)
    if (!test) {
      if (!erFeiringsuke(iDag)) return
      try {
        if (localStorage.getItem(settNokkel(maned))) return
      } catch {
        return
      }
    }
    let aktiv = true
    void fetch(`/spill/api/manedsvinner?maned=${maned}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { maned: string; vinnere: Vinner[] } | null) => {
        if (aktiv && d?.vinnere?.some((v) => v.plass === 1)) setData(d)
      })
      .catch(() => undefined)
    return () => {
      aktiv = false
    }
  }, [])

  useEffect(() => {
    if (!data) return
    const ved = (e: KeyboardEvent) => e.key === "Escape" && lukk()
    window.addEventListener("keydown", ved)
    return () => window.removeEventListener("keydown", ved)
  })

  if (!data) return null
  const { maned } = data
  const mnd = manedsnavn(maned, sprak)
  const Mnd = mnd.charAt(0).toUpperCase() + mnd.slice(1)
  const forste = data.vinnere.filter((v) => v.plass === 1)
  const topp = data.vinnere.filter((v) => v.plass <= 3).sort((a, b) => a.plass - b.plass).slice(0, 3)
  // Podium order left to right: second, first, third.
  const pall = [topp[1], topp[0], topp[2]].filter((v): v is Vinner => Boolean(v))
  const jegVant = forste.some((v) => v.erMeg)

  function lukk() {
    try {
      localStorage.setItem(settNokkel(maned), "1")
    } catch {}
    setLukker(true)
    window.setTimeout(() => setData(null), 180)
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
                    <p className={`max-w-full truncate px-1 leading-tight font-black ${v.plass === 1 ? "text-[16px]" : "text-[13px]"}`}>
                      {v.visningsnavn}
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
          <Link href="/spill/ledertavle" onClick={lukk} className="text-[12px] text-[#000080] underline">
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
