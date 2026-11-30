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
const KONFETTI = Array.from({ length: 36 }, (_, i) => ({
  venstre: (i * 37) % 100,
  forsinkelse: -((i * 0.53) % 4),
  varighet: 3.2 + ((i * 7) % 10) / 6,
  farge: ["#facc15", "#f472b6", "#22d3ee", "#a3e635", "#fb923c", "#f8fafc"][i % 6],
  bredde: i % 3 === 0 ? 4 : 6,
}))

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
  const resten = data.vinnere.filter((v) => v.plass > 1 && v.plass <= 3)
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

        <div className="mv-scene relative mt-[3px] overflow-hidden px-4 pt-6 pb-5 text-center text-white">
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

          <div className="relative mt-4 flex items-end justify-center gap-6">
            {forste.map((v) => (
              <div key={v.visningsnavn} className="flex flex-col items-center">
                <span aria-hidden="true" className="mv-krone text-[28px] leading-none">
                  👑
                </span>
                <div className="mv-figur">
                  <Figur figur={v.figur ?? STANDARD_FIGUR} stemning="glad" className={forste.length > 1 ? "h-28" : "h-40"} />
                </div>
                <div className="mv-sokkel -mt-1 h-3 w-24 bg-[#facc15] shadow-[inset_0_-3px_#b45309]" />
                <p className="mt-3 max-w-[11rem] truncate text-[24px] leading-none font-black">{v.visningsnavn}</p>
                <p className="mt-1.5 text-[12px] text-white/75">
                  {v.poeng} {en ? "points" : "poeng"} · {v.dagsseiere} {en ? (v.dagsseiere === 1 ? "day won" : "days won") : v.dagsseiere === 1 ? "dagsseier" : "dagsseiere"}
                </p>
              </div>
            ))}
          </div>

          {resten.length ? (
            <ul className="relative mt-5 space-y-1 border-t border-white/15 pt-3 text-left text-[12px]">
              {resten.map((v) => (
                <li key={v.visningsnavn} className="flex items-center gap-2">
                  <span className="w-5 text-center" aria-hidden="true">
                    {v.plass === 2 ? "🥈" : "🥉"}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-bold">
                    {v.visningsnavn}
                    {v.erMeg ? <span className="font-normal text-white/60">{en ? " (you)" : " (deg)"}</span> : null}
                  </span>
                  <span className="text-white/70 tabular-nums">
                    {v.poeng} {en ? "pts" : "p"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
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
