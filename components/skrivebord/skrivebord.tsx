"use client"

import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { SprakKnapp } from "@/components/sprak-knapp"
import { dagsspillAdresse, stillKlokke } from "@/features/spill/components/dagsspill-adresse"
import { sjekkInnloggetHintEnGang } from "@/features/spill/components/innlogget-hint-sjekk"
import { iDagOslo } from "@/features/spill/lib/dag"
import { synkLagretFigurEnGang } from "@/features/spill/lib/duell/figur"
import { useAlleResultater } from "@/features/spill/lib/lagring"
import { settJul } from "@/features/spill/lib/jul"
import { erFeiringsuke } from "@/features/spill/lib/manedsvinner"
import { oversettEtikett } from "@/features/spill/lib/sosial"
import { spill, type SpillId } from "@/features/spill/lib/spill"
import { CONTACT_EMAIL } from "@/lib/projects"
import { useSprak, useT, type Sprak } from "@/lib/sprak"
import { Ikon, type IkonNavn } from "./ikoner"
import { OmThodh, Papirkurv, YOUTUBE_KANAL, YouTubeHilsen } from "./innhold"
import { AppTips, InstallerApp } from "./installer"

// thodh 98: the front page is a small desktop where games and apps are programs you open.
// Games and pages open full screen; only the little system dialogs are movable windows.

type Program = {
  id: string
  navn: string
  navnEn?: string
  /** Internal path (full page), https URL (new tab) or a built-in window id. */
  mal: string
  ikon?: IkonNavn
  logo?: string
  b?: number
  h?: number
  /** Daily game whose status shows in the "I dag" gadget. */
  spill?: SpillId
}

const dagligeProgrammer: Program[] = [
  { id: "mel", navn: "Mer eller Mindre", navnEn: "More or Less", mal: "/spill/mer-eller-mindre", ikon: "mel", spill: "mer-eller-mindre" },
  { id: "anelse", navn: "Anelsesløs", navnEn: "Clueless", mal: "/spill/anelseslos", ikon: "anelse", spill: "anelseslos" },
  { id: "omriss", navn: "Omriss", navnEn: "Outline", mal: "/spill/omriss", ikon: "form", spill: "omriss" },
  { id: "67-stegern", navn: "6/7-Stegern", navnEn: "6/7-Stegern", mal: "/spill/67-stegern", ikon: "stegern", spill: "67-stegern" },
  { id: "gjettelos", navn: "Gjetteløs", navnEn: "Guessless", mal: "/spill/gjettelos", ikon: "anslag", spill: "gjettelos" },
  { id: "stigen", navn: "Stigen", navnEn: "The Ladder", mal: "/spill/stigen", ikon: "stigen", spill: "stigen" },
]

const spillProgrammer: Program[] = [
  { id: "poker", navn: "Poker", navnEn: "Poker", mal: "/spill/poker", ikon: "poker" },
  { id: "moggern", navn: "Moggern", navnEn: "Moggern", mal: "/spill/moggern", ikon: "moggern" },
  { id: "sjakk-1", navn: "Sjakk for 1", navnEn: "Chess for 1", mal: "/sjakk-for-1", ikon: "sjakk1" },
  { id: "sjakk", navn: "Sjakk for 2", navnEn: "Chess for 2", mal: "/sjakk", logo: "/sjakk/favicon.svg" },
  { id: "flere-spill", navn: "Flere spill", navnEn: "More games", mal: "flere-spill", ikon: "spillmappe", b: 500, h: 370 },
  { id: "yt-videoer", navn: "YT-videoer", navnEn: "YT videos", mal: "yt-videoer", ikon: "ytmappe", b: 460, h: 300 },
]

const flereSpillProgrammer: Program[] = [
  { id: "bie", navn: "Stavebien", navnEn: "Spelling Bee", mal: "/spill/stavebien", ikon: "bie", spill: "stavebien" },
  { id: "note", navn: "Sangløs", navnEn: "Songless", mal: "/spill/sanglos", ikon: "note", spill: "sanglos" },
  { id: "canvas", navn: "Canvas", navnEn: "Canvas", mal: "/spill/canvas", ikon: "flagg", spill: "canvas" },
  { id: "soket", navn: "Søket", navnEn: "The Search", mal: "/spill/soket", ikon: "sok", spill: "soket" },
  { id: "emovi", navn: "Emovi", navnEn: "Emovi", mal: "/spill/emovi", ikon: "film", spill: "emovi" },
  { id: "rusle", navn: "Rusle", navnEn: "Wander", mal: "/spill/rusle", ikon: "sti", spill: "rusle" },
  { id: "tilkoblinger", navn: "Tilkoblinger", navnEn: "Connections", mal: "/spill/tilkoblinger", ikon: "grupper", spill: "tilkoblinger" },
  { id: "havet", navn: "Havet", navnEn: "The Ocean", mal: "/spill/havet", ikon: "bolge", spill: "havet" },
  { id: "heksagonal-jakt", navn: "Heksagonal Jakt", navnEn: "Hex Hunt", mal: "/spill/heksagonal-jakt", ikon: "sekskant", spill: "heksagonal-jakt" },
  { id: "land", navn: "Verdens Land", navnEn: "World Countries", mal: "/spill/verdens-land", ikon: "jord" },
  { id: "hovedsteder", navn: "Hovedsteder", navnEn: "Capitals", mal: "/spill/hovedsteder", ikon: "stjerne" },
]

/** Games that go with the videos on thodh's YouTube channel. Add new ones here (poker is planned). */
const ytVideoProgrammer: Program[] = [
  { id: "blinkern", navn: "Blinkern", navnEn: "Blinker", mal: "/spill/blinkern", ikon: "blinkern" },
]

const sosialProgrammer: Program[] = [
  { id: "venner", navn: "Venner", navnEn: "Friends", mal: "/spill/venner", ikon: "venner" },
  { id: "ledertavle", navn: "Ledertavle", navnEn: "Leaderboard", mal: "/spill/ledertavle", ikon: "ledertavle" },
  { id: "dueller", navn: "Dueller", navnEn: "Duels", mal: "/spill/dueller", ikon: "dueller" },
  { id: "historikk", navn: "Historikk", navnEn: "History", mal: "/spill/historikk", ikon: "historikk" },
]

const appProgrammer: Program[] = [
  { id: "youtube", navn: "thodh på YouTube", navnEn: "thodh on YouTube", mal: "youtube", ikon: "tv", b: 420, h: 250 },
]

const systemProgrammer: Program[] = [
  { id: "papirkurv", navn: "Papirkurv", navnEn: "Recycle Bin", mal: "papirkurv", ikon: "papirkurv", b: 340, h: 170 },
  { id: "om", navn: "Om thodh.com", navnEn: "About thodh.com", mal: "om", ikon: "datamaskin", b: 420, h: 360 },
  { id: "konto", navn: "Konto", navnEn: "Account", mal: "/konto", ikon: "person" },
  { id: "installer", navn: "Installer som app", navnEn: "Install as app", mal: "installer", logo: "/app/ikon-192.png", b: 420, h: 380 },
]

const alleProgrammer = [...dagligeProgrammer, ...spillProgrammer, ...flereSpillProgrammer, ...ytVideoProgrammer, ...sosialProgrammer, ...appProgrammer, ...systemProgrammer]

function programNavn(p: Program, sprak: Sprak) {
  return sprak === "en" ? (p.navnEn ?? p.navn) : p.navn
}

const grupper: (readonly [string, string, Program[]])[] = [
  ["Daglig", "Daily", dagligeProgrammer],
  ["Spill", "Games", spillProgrammer],
  ["Sosialt", "Social", sosialProgrammer],
  ["Apper", "Apps", appProgrammer],
]

type Vindu = { mal: string; x: number; y: number; b: number; h: number; z: number; min: boolean; maks: boolean }

const OPPGAVELINJE = 40

function finnProgram(mal: string) {
  return alleProgrammer.find((p) => p.mal === mal)
}

function ProgramIkon({ p, storrelse = 32 }: { p: Program; storrelse?: number }) {
  if (p.logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- tiny local logos at icon size
      <img
        src={p.logo}
        alt=""
        width={storrelse}
        height={storrelse}
        style={{ width: storrelse, height: storrelse }}
        className="rounded-[4px] bg-white object-cover shadow-[1px_1px_0_#0007]"
      />
    )
  }
  return <Ikon navn={p.ikon ?? "dokument"} storrelse={storrelse} />
}

// Last month's podium: a popup the first week of a month, and a small podium in the corner all month.
// Both come from one lazy chunk (the pixel figure is not needed for the first paint).
const Manedsvinner = dynamic(() => import("@/features/spill/components/manedsvinner").then((m) => m.Manedsvinner), { ssr: false })
const VinnerPall = dynamic(() => import("@/features/spill/components/manedsvinner").then((m) => m.VinnerPall), { ssr: false })

const ingenEndring = () => () => {}

function useFeiringsuke() {
  return useSyncExternalStore(
    ingenEndring,
    () => erFeiringsuke(iDagOslo()) || window.location.search.includes("vinner="),
    () => false,
  )
}

const dagligeSpill = new Set<string>(spill.map((s) => s.href))

/** A daily game opens on its day's page without Proxy when the browser is sure of the day; anything else as it is. */
function innenforAppen(mal: string) {
  return dagligeSpill.has(mal) ? dagsspillAdresse(mal.slice("/spill/".length) as SpillId) : mal
}

// ---- small external stores (no state set inside effects) ----

function abonnerMedie(varsle: () => void) {
  const m = window.matchMedia("(max-width: 640px)")
  m.addEventListener("change", varsle)
  return () => m.removeEventListener("change", varsle)
}

function useLiten() {
  return useSyncExternalStore(abonnerMedie, () => window.matchMedia("(max-width: 640px)").matches, () => false)
}

function abonnerKlokke(varsle: () => void) {
  const t = setInterval(varsle, 5_000)
  return () => clearInterval(t)
}

const osloTid = (valg: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", ...valg }).format(new Date())

function useKlokke() {
  return useSyncExternalStore(abonnerKlokke, () => osloTid({ hour: "2-digit", minute: "2-digit" }), () => "")
}

/** "5 t 12 min" / "5h 12m" until the games change at midnight in Oslo. */
function useNedtelling(sprak: Sprak) {
  return useSyncExternalStore(
    abonnerKlokke,
    () => {
      const [t, m] = osloTid({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number)
      const igjen = 24 * 60 - (t * 60 + m)
      return sprak === "en" ? `${Math.floor(igjen / 60)}h ${igjen % 60}m` : `${Math.floor(igjen / 60)} t ${igjen % 60} min`
    },
    () => "",
  )
}

const iDag = () => osloTid({ year: "numeric", month: "2-digit", day: "2-digit" }).split(".").reverse().join("-")

function useIDag() {
  return useSyncExternalStore(abonnerKlokke, iDag, () => "")
}

// ---- pieces ----

function Tittellinje({
  tittel,
  ikon,
  aktiv,
  liten,
  maks,
  onDra,
  onMin,
  onMaks,
  onLukk,
}: {
  tittel: string
  ikon: React.ReactNode
  aktiv: boolean
  liten: boolean
  maks: boolean
  onDra: (e: React.PointerEvent) => void
  onMin: () => void
  onMaks: () => void
  onLukk: () => void
}) {
  const t = useT()
  const knapp = "os-knapp flex h-[18px] min-h-0 w-5 items-center p-0 justify-center text-[11px] leading-none font-bold text-black"
  const stopp = (e: React.PointerEvent) => e.stopPropagation()
  return (
    <div
      className="os-tittellinje flex h-7 shrink-0 cursor-default touch-none items-center gap-1.5 pr-1 pl-1.5 select-none"
      data-aktiv={aktiv}
      onPointerDown={onDra}
      onDoubleClick={() => !liten && onMaks()}
    >
      <span className="flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden">{ikon}</span>
      <span className="min-w-0 flex-1 truncate text-[12px] font-bold">{tittel}</span>
      <button type="button" className={knapp} onClick={onMin} onPointerDown={stopp} aria-label={t("Minimer", "Minimize")}>
        <span className="mt-1.5 block h-0.5 w-2 bg-black" />
      </button>
      {!liten ? (
        <button type="button" className={knapp} onClick={onMaks} onPointerDown={stopp} aria-label={maks ? t("Gjenopprett", "Restore") : t("Maksimer", "Maximize")}>
          <span className="block h-2 w-2.5 border border-t-2 border-black" />
        </button>
      ) : null}
      <button type="button" className={`${knapp} ml-0.5`} onClick={onLukk} onPointerDown={stopp} aria-label={t("Lukk", "Close")}>
        ✕
      </button>
    </div>
  )
}

function SkrivebordIkon({
  p,
  sprak,
  valgt,
  varsel = 0,
  velg,
  apne,
  forvarsel,
}: {
  p: Program
  sprak: Sprak
  valgt: boolean
  varsel?: number
  velg: () => void
  apne: () => void
  forvarsel: () => void
}) {
  return (
    <button
      type="button"
      className="os-ikon group flex w-[88px] flex-col items-center gap-1.5 p-1 text-center"
      data-valgt={valgt}
      onClick={(e) => {
        velg()
        // Touch has no double click, so one tap opens.
        if ((e.nativeEvent as PointerEvent).pointerType === "touch") apne()
      }}
      onDoubleClick={apne}
      onKeyDown={(e) => e.key === "Enter" && apne()}
      onPointerEnter={forvarsel}
      onFocus={forvarsel}
    >
      <span className="os-ikon-bilde relative transition duration-150 group-hover:-translate-y-0.5 group-hover:-rotate-3">
        <ProgramIkon p={p} storrelse={40} />
        {varsel > 0 ? (
          <span
            className="absolute -top-1 -right-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-black/80 bg-rose-500 px-1 font-mono text-[10px] leading-none font-bold text-white shadow-[1px_1px_0_#0009]"
            aria-label={sprak === "en" ? `${varsel} unread` : `${varsel} uleste`}
          >
            {varsel > 9 ? "9+" : varsel}
          </span>
        ) : null}
      </span>
      <span className="os-ikon-tekst px-0.5 text-[12px] leading-tight text-white">{programNavn(p, sprak)}</span>
    </button>
  )
}

/** A folder window: a grid of programs and a status line at the bottom. */
function Mappe({
  programmer,
  sprak,
  apne,
  forvarsel,
  children,
}: {
  programmer: Program[]
  sprak: Sprak
  apne: (mal: string) => void
  forvarsel: (mal: string) => void
  /** Left side of the status line. */
  children: React.ReactNode
}) {
  const t = useT()
  return (
    <div className="flex h-full flex-col bg-[var(--os-flate)] p-1.5 text-[12px] text-black">
      <div className="os-inn min-h-0 flex-1 overflow-y-auto p-3">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {programmer.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => apne(p.mal)}
              onPointerEnter={() => forvarsel(p.mal)}
              className="group flex flex-col items-center gap-1.5 rounded-[2px] p-2 text-center hover:bg-[var(--os-tittel)] hover:text-white focus:bg-[var(--os-tittel)] focus:text-white focus:outline-none"
            >
              <ProgramIkon p={p} storrelse={36} />
              <span className="text-[11px] leading-tight">{programNavn(p, sprak)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 px-1 text-[11px] text-neutral-700">
        <span className="min-w-0">{children}</span>
        <span className="shrink-0">{t("Klikk for å spille", "Click to play")}</span>
      </div>
    </div>
  )
}

const status: Record<string, [string, string]> = {
  vunnet: ["✓", "bg-[#2f9e5b] text-white"],
  ferdig: ["✓", "bg-[#2f9e5b] text-white"],
  tapt: ["✕", "bg-[#c2414b] text-white"],
  pagar: ["…", "bg-[#f0c64a] text-black"],
}

/** Desktop gadget with today's games, their status and the time left until new ones. */
function DagensSpill({ apne, forvarsel }: { apne: (mal: string) => void; forvarsel: (mal: string) => void }) {
  const sprak = useSprak()
  const t = useT()
  const resultater = useAlleResultater()
  const dato = useIDag()
  const nedtelling = useNedtelling(sprak)
  const spill = dagligeProgrammer
  const ferdige = spill.filter((p) => {
    const r = resultater[p.spill!]?.[dato]
    return r && r.status !== "pagar"
  }).length
  return (
    <aside className="os-ut os-apne w-60 p-[3px]" aria-label={t("Dagens spill", "Today's games")}>
      <div className="os-tittellinje flex h-6 items-center gap-1.5 px-1.5 text-[12px] font-bold" data-aktiv="true">
        <Ikon navn="spillmappe" storrelse={16} />
        {t("I dag", "Today")}
        <span className="ml-auto font-normal opacity-80">
          {ferdige}/{spill.length}
        </span>
      </div>
      <ul className="os-inn mt-[3px] divide-y divide-neutral-200">
        {spill.map((p) => {
          const r = resultater[p.spill!]?.[dato]
          const [merke, stil] = r ? status[r.status] : [t("Ny", "New"), "bg-[var(--os-tittel)] text-white"]
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => apne(p.mal)}
                onPointerEnter={() => forvarsel(p.mal)}
                className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-[12px] hover:bg-[var(--os-tittel)] hover:text-white"
              >
                <ProgramIkon p={p} storrelse={20} />
                <span className="flex-1">{programNavn(p, sprak)}</span>
                {r?.etikett && r.status !== "pagar" ? <span className="text-[10px] opacity-70">{oversettEtikett(r.etikett, sprak)}</span> : null}
                <span className={`min-w-6 px-1 text-center text-[10px] font-bold ${stil}`}>{merke}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="px-1.5 pt-1.5 pb-0.5 text-[11px] text-neutral-700" suppressHydrationWarning>
        {nedtelling ? <>{t("Nye om", "New in")} {nedtelling}</> : " "}
      </p>
    </aside>
  )
}

/** Slow pixel clouds drifting across the dusk. Pure decoration. */
function Skyer() {
  const skyer = [
    { top: "14%", varighet: 140, forsinkelse: -20, skala: 1 },
    { top: "31%", varighet: 190, forsinkelse: -120, skala: 0.7 },
    { top: "52%", varighet: 160, forsinkelse: -70, skala: 1.3 },
  ]
  return (
    <div aria-hidden="true" className="os-skyer pointer-events-none absolute inset-0 overflow-hidden opacity-25">
      {skyer.map((s, i) => (
        <div
          key={i}
          className="os-sky absolute left-0"
          style={{ top: s.top, animationDuration: `${s.varighet}s`, animationDelay: `${s.forsinkelse}s` }}
        >
          <div style={{ transform: `scale(${s.skala})` }}>
            <div className="ml-6 h-3 w-10 bg-white" />
            <div className="ml-2 h-3 w-20 bg-white" />
            <div className="h-3 w-28 bg-white" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Falling pixel snow: one tiny box whose shadows are the flakes, each twice (one screen apart) so the loop is seamless. */
function snoSkygger(antall: number, fro: number) {
  let x = fro
  const tall = () => {
    x = (x * 9301 + 49297) % 233280
    return x / 233280
  }
  const ut: string[] = []
  for (let i = 0; i < antall; i++) {
    const vx = (tall() * 100).toFixed(1)
    const vy = tall() * 100
    ut.push(`${vx}vw ${vy.toFixed(1)}vh #fff`, `${vx}vw ${(vy - 100).toFixed(1)}vh #fff`)
  }
  return ut.join(",")
}

// Kept sparse on purpose: a calm, light snowfall rather than a blizzard.
const SNO_NAER = snoSkygger(22, 7)
const SNO_FJERN = snoSkygger(28, 31)

/** Three stepped tiers of a pixel pine: [from y, to y, half width at the top, half width at the bottom]. */
const GRAN_LAG = [
  [0, 10, 1, 5],
  [8, 20, 3, 8],
  [17, 32, 5, 11],
] as const

const GRAN_RADER = Array.from({ length: 16 }, (_, i) => {
  const y = i * 2
  let halv = 0
  for (const [fra, til, topp, bunn] of GRAN_LAG) {
    if (y >= fra && y < til) halv = Math.max(halv, Math.round(topp + ((bunn - topp) * (y - fra)) / (til - fra - 2)))
  }
  return { y, halv }
})

/** A stepped pixel pine with snow on the tips of its branches. */
function Gran({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 38" className={className} shapeRendering="crispEdges" aria-hidden="true">
      <rect x="10" y="31" width="4" height="7" fill="#4a2e1f" />
      {GRAN_RADER.map(({ y, halv }) => (
        <g key={y}>
          <rect x={12 - halv} y={y} width={halv * 2} height="2" fill="#2a7a58" />
          <rect x="12" y={y} width={halv} height="2" fill="#1f5e45" />
        </g>
      ))}
      <rect x="11" y="0" width="2" height="1" fill="#f1f6fb" />
      {GRAN_LAG.map(([, til]) => {
        const halv = GRAN_RADER.find((r) => r.y === til - 2)?.halv ?? 0
        return (
          <g key={til} fill="#f1f6fb">
            <rect x={12 - halv} y={til - 2} width="3" height="1" />
            <rect x={12 + halv - 3} y={til - 2} width="3" height="1" />
          </g>
        )
      })}
    </svg>
  )
}

/** December only (see settJul): snow, northern lights or snow night, pines, and sometimes a string of lights. */
function Jul() {
  return (
    <div aria-hidden="true" className="jul-lag pointer-events-none absolute inset-0 overflow-hidden">
      <div className="jul-nordlys" />
      <div className="jul-sno" style={{ boxShadow: SNO_FJERN }} data-lag="fjern" />
      <div className="jul-sno" style={{ boxShadow: SNO_NAER }} />
      <div className="absolute inset-x-0" style={{ bottom: OPPGAVELINJE + 10 }}>
        <Gran className="absolute bottom-0 left-[3%] h-24" />
        <Gran className="absolute bottom-0 left-[9%] h-16" />
        <Gran className="absolute bottom-0 left-[58%] h-20 max-sm:hidden" />
        <Gran className="absolute right-[18%] bottom-0 h-32" />
        <Gran className="absolute right-[11%] bottom-0 h-20" />
        <Gran className="absolute right-[3%] bottom-0 h-28" />
      </div>
      <svg
        className="absolute inset-x-0 h-12 w-full"
        style={{ bottom: OPPGAVELINJE }}
        viewBox="0 0 360 34"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
      >
        <path fill="#eef4fb" d="M0 18h30v-4h40v-6h50v6h40v4h50v-8h60v4h40v-6h50v28H0z" />
        <path fill="#cfe0f0" d="M0 26h60v-2h80v2h90v-4h70v4h60v8H0z" />
      </svg>
      <div className="jul-lysslynge" />
    </div>
  )
}

// ---- desktop ----

export function Skrivebord() {
  const sprak = useSprak()
  const t = useT()
  const router = useRouter()
  const liten = useLiten()
  const klokke = useKlokke()
  const feiringsuke = useFeiringsuke()
  const [vinduer, setVinduer] = useState<Vindu[]>([])
  const [valgt, setValgt] = useState<string | null>(null)
  const [start, setStart] = useState(false)
  const [autoVinnerLukket, setAutoVinnerLukket] = useState(false)
  const [vinnereApen, setVinnereApen] = useState(false)
  const flate = useRef<HTMLDivElement>(null)
  const nesteZ = useRef(1)

  const synlige = vinduer.filter((v) => !v.min)
  const aktivMal = synlige.length ? synlige.reduce((a, b) => (b.z > a.z ? b : a)).mal : null

  const fokuser = useCallback((mal: string) => {
    const z = nesteZ.current++
    setVinduer((vs) => vs.map((v) => (v.mal === mal ? { ...v, z, min: false } : v)))
  }, [])

  const lukk = useCallback((mal: string) => setVinduer((vs) => vs.filter((v) => v.mal !== mal)), [])

  const apne = useCallback((mal: string) => {
    setStart(false)
    if (mal.startsWith("http") || mal.startsWith("mailto:")) {
      window.open(mal, mal.startsWith("mailto:") ? "_self" : "_blank", "noopener")
      return
    }
    if (mal.startsWith("/")) {
      // Games get the whole screen. Chess (/sjakk and /sjakk-for-1) is static pages outside the Next router.
      if (mal.startsWith("/sjakk")) window.location.assign(mal)
      else router.push(innenforAppen(mal))
      return
    }
    const z = nesteZ.current++
    setVinduer((vs) => {
      if (vs.some((v) => v.mal === mal)) return vs.map((v) => (v.mal === mal ? { ...v, z, min: false } : v))
      const p = finnProgram(mal)
      const rom = flate.current?.getBoundingClientRect() ?? { width: 1280, height: 800 }
      const b = Math.min(p?.b ?? 900, rom.width - 16)
      const h = Math.min(p?.h ?? 700, rom.height - 16)
      const n = vs.filter((v) => !v.min).length
      const x = Math.max(8, Math.min((rom.width - b) / 2 + (n - 1) * 26, rom.width - b - 8))
      const y = Math.max(8, Math.min((rom.height - h) / 3 + n * 26, rom.height - h - 8))
      return [...vs, { mal, x, y, b, h, z, min: false, maks: false }]
    })
  }, [router])

  // Warms up the page behind an icon before it is opened (production only; a no-op for chess).
  const forvarsel = useCallback(
    (mal: string) => {
      if (mal.startsWith("/") && !mal.startsWith("/sjakk")) router.prefetch(innenforAppen(mal))
    },
    [router],
  )

  // December decorations (the inline script already ran on a full page load; this covers client navigation).
  useEffect(() => settJul(), [])

  // A figure made on this device before profiles stored figures reaches the profile (once per session).
  useEffect(() => synkLagretFigurEnGang(), [])

  // The server's clock, so a daily game can be opened straight from the CDN (dagsspill-adresse.ts), which also means
  // without Proxy setting the sign-in hint: a player from before the hint gets it once here.
  useEffect(() => {
    stillKlokke()
    sjekkInnloggetHintEnGang()
  }, [])

  // The daily games are not all prefetched up front: each prefetch runs Proxy (a function call), and most visits open
  // one game or none. Hovering or focusing an icon still warms its page (`forvarsel`).

  const endre = (mal: string, endring: Partial<Vindu>) =>
    setVinduer((vs) => vs.map((v) => (v.mal === mal ? { ...v, ...endring } : v)))

  const dra = (mal: string, modus: "flytt" | "storrelse") => (e: React.PointerEvent) => {
    if (e.button !== 0) return
    fokuser(mal)
    const v = vinduer.find((x) => x.mal === mal)
    if (!v || v.maks || liten) return
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    const fra = { px: e.clientX, py: e.clientY, x: v.x, y: v.y, b: v.b, h: v.h }
    const rom = flate.current!.getBoundingClientRect()
    const flytt = (m: PointerEvent) => {
      const dx = m.clientX - fra.px
      const dy = m.clientY - fra.py
      if (modus === "flytt") {
        endre(mal, {
          x: Math.max(-fra.b + 80, Math.min(fra.x + dx, rom.width - 80)),
          y: Math.max(0, Math.min(fra.y + dy, rom.height - 28)),
        })
      } else {
        endre(mal, { b: Math.max(280, fra.b + dx), h: Math.max(160, fra.h + dy) })
      }
    }
    const slipp = () => {
      el.removeEventListener("pointermove", flytt)
      el.removeEventListener("pointerup", slipp)
      el.removeEventListener("pointercancel", slipp)
    }
    el.addEventListener("pointermove", flytt)
    el.addEventListener("pointerup", slipp)
    el.addEventListener("pointercancel", slipp)
  }

  useEffect(() => {
    if (!start) return
    const ved = (e: KeyboardEvent) => e.key === "Escape" && setStart(false)
    window.addEventListener("keydown", ved)
    return () => window.removeEventListener("keydown", ved)
  }, [start])

  const tittelOgIkon = (mal: string): [string, React.ReactNode] => {
    const p = finnProgram(mal)
    return [p ? programNavn(p, sprak) : mal, p ? <ProgramIkon p={p} storrelse={16} /> : <Ikon navn="nett" storrelse={16} />]
  }

  const innhold = (v: Vindu) => {
    if (v.mal === "om") return <OmThodh lukk={() => lukk(v.mal)} />
    if (v.mal === "installer") return <InstallerApp lukk={() => lukk(v.mal)} />
    if (v.mal === "youtube") return <YouTubeHilsen lukk={() => lukk(v.mal)} />
    if (v.mal === "flere-spill") {
      return (
        <Mappe programmer={flereSpillProgrammer} sprak={sprak} apne={apne} forvarsel={forvarsel}>
          {flereSpillProgrammer.length} {t("spill i arkivet", "archived games")}
        </Mappe>
      )
    }
    if (v.mal === "yt-videoer") {
      return (
        <Mappe programmer={ytVideoProgrammer} sprak={sprak} apne={apne} forvarsel={forvarsel}>
          {t("Spill fra videoene på ", "Games from the videos on ")}
          <a href={YOUTUBE_KANAL} target="_blank" rel="noopener" className="text-[#000080] underline">
            {t("thodh på YouTube", "thodh on YouTube")}
          </a>
        </Mappe>
      )
    }
    return <Papirkurv apneFlereSpill={() => apne("flere-spill")} />
  }

  const ikon = (p: Program) => (
    <SkrivebordIkon
      key={p.id}
      p={p}
      sprak={sprak}
      valgt={valgt === p.id}
      velg={() => setValgt(p.id)}
      apne={() => apne(p.mal)}
      forvarsel={() => forvarsel(p.mal)}
    />
  )

  return (
    <div className="os os-skrivebord fixed inset-0 overflow-hidden text-black select-none">
      <h1 className="sr-only">{t("thodh.com – spill og apper", "thodh.com — games and apps")}</h1>
      <Skyer />
      <Jul />
      <p
        aria-hidden="true"
        className="os-merke pointer-events-none absolute right-[-0.04em] bottom-[30px] text-[clamp(6rem,22vw,20rem)] leading-none font-black"
      >
        thodh
      </p>

      <div
        ref={flate}
        className="absolute inset-x-0 top-0"
        style={{ bottom: OPPGAVELINJE }}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            setValgt(null)
            setStart(false)
          }
        }}
      >
        <nav
          aria-label={t("Programmer", "Programs")}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setValgt(null)
              setStart(false)
            }
          }}
          className="os-ikonflate absolute inset-0 flex flex-col gap-3 p-2 max-sm:overflow-y-auto max-sm:pb-32 sm:pointer-events-none sm:flex-row sm:gap-1"
        >
          {grupper.map(([tittelNo, tittelEn, liste]) => (
            <div key={tittelNo} className="pointer-events-auto flex flex-col">
              <p className="mb-0.5 px-2 text-[10px] tracking-[0.2em] text-white/70 uppercase">{t(tittelNo, tittelEn)}</p>
              <div className={`grid grid-cols-4 gap-y-1 ${liste.length > 6 ? "sm:grid-cols-2" : "sm:grid-cols-1"}`}>{liste.map(ikon)}</div>
            </div>
          ))}
        </nav>

        <div className="pointer-events-auto absolute right-2 bottom-2">{ikon(systemProgrammer[0])}</div>
        <div className="pointer-events-auto absolute right-[100px] bottom-1.5">
          <VinnerPall apne={() => setVinnereApen(true)} />
        </div>

        {!liten ? (
          <div className="os-gadgeter pointer-events-auto absolute top-2.5 right-3 z-20 flex flex-col items-end gap-2">
            <DagensSpill apne={apne} forvarsel={forvarsel} />
          </div>
        ) : null}

        {vinduer.map((v) => {
          const [tittel, tIkon] = tittelOgIkon(v.mal)
          const aktiv = v.mal === aktivMal
          const fylt = v.maks || liten
          return (
            <section
              key={v.mal}
              role="dialog"
              aria-label={tittel}
              hidden={v.min}
              onPointerDown={() => !aktiv && fokuser(v.mal)}
              className="os-ut os-apne absolute flex flex-col p-[3px]"
              style={fylt ? { inset: 0, zIndex: 10 + v.z } : { left: v.x, top: v.y, width: v.b, height: v.h, zIndex: 10 + v.z }}
            >
              <Tittellinje
                tittel={tittel}
                ikon={tIkon}
                aktiv={aktiv}
                liten={liten}
                maks={v.maks}
                onDra={dra(v.mal, "flytt")}
                onMin={() => endre(v.mal, { min: true })}
                onMaks={() => endre(v.mal, { maks: !v.maks })}
                onLukk={() => lukk(v.mal)}
              />
              <div className="relative mt-[3px] min-h-0 flex-1 overflow-auto bg-[var(--os-flate)] select-text">{innhold(v)}</div>
              {!fylt ? (
                <span
                  aria-hidden="true"
                  onPointerDown={dra(v.mal, "storrelse")}
                  className="absolute right-0.5 bottom-0.5 h-3.5 w-3.5 cursor-nwse-resize touch-none bg-[linear-gradient(135deg,transparent_45%,#7d7d76_45%,#7d7d76_55%,transparent_55%,transparent_70%,#7d7d76_70%,#7d7d76_80%,transparent_80%)]"
                />
              ) : null}
            </section>
          )
        })}
      </div>

      {start ? (
        <div className="os-ut os-apne absolute bottom-[38px] left-0.5 z-[10000] flex max-h-[calc(100dvh-56px)] w-64 p-[3px]" role="menu">
          <div className="flex w-7 shrink-0 items-end justify-center bg-gradient-to-t from-[var(--os-tittel)] to-[var(--os-tittel-2)] pb-2">
            <span className="rotate-180 text-[15px] font-bold tracking-wide text-white [writing-mode:vertical-rl]">
              thodh<span className="font-normal">98</span>
            </span>
          </div>
          <div className="flex-1 overflow-y-auto py-1">
            {[...grupper, ["", "", systemProgrammer.filter((p) => p.id !== "papirkurv")] as const].map(([tittelNo, tittelEn, liste], i) => (
              <div key={i} className={i ? "mt-1 border-t border-[var(--os-skygge)] pt-1 shadow-[inset_0_1px_#fff]" : ""}>
                {tittelNo ? <p className="px-2 pt-0.5 text-[10px] tracking-widest text-neutral-600 uppercase">{t(tittelNo, tittelEn)}</p> : null}
                {liste.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitem"
                    onClick={() => apne(p.mal)}
                    className="flex w-full items-center gap-2.5 px-2 py-1 text-left text-[12px] hover:bg-[var(--os-tittel)] hover:text-white focus:bg-[var(--os-tittel)] focus:text-white focus:outline-none"
                  >
                    <ProgramIkon p={p} storrelse={20} />
                    <span>{programNavn(p, sprak)}</span>
                    {p.mal.startsWith("http") ? <span className="ml-auto text-[10px] opacity-60">↗</span> : null}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {feiringsuke && !autoVinnerLukket ? <Manedsvinner onLukk={() => setAutoVinnerLukket(true)} /> : null}
      {vinnereApen ? <Manedsvinner apen onLukk={() => setVinnereApen(false)} /> : null}
      <AppTips visMeg={() => apne("installer")} bunn={OPPGAVELINJE} />

      <footer className="os-ut absolute inset-x-0 bottom-0 z-[9999] flex items-center gap-1 px-1" style={{ height: OPPGAVELINJE }}>
        <button
          type="button"
          className="os-knapp flex h-[30px] shrink-0 items-center gap-1.5 px-2 text-[12px] font-bold"
          aria-pressed={start}
          aria-haspopup="menu"
          onClick={() => setStart((s) => !s)}
        >
          <span className="grid h-4 w-4 grid-cols-2 gap-px" aria-hidden="true">
            <span className="bg-[#d9607a]" />
            <span className="bg-[#f0c64a]" />
            <span className="bg-[#000080]" />
            <span className="bg-[#2f9e5b]" />
          </span>
          Start
        </button>
        <div className="flex min-w-0 flex-1 gap-1 overflow-hidden">
          {vinduer.map((v) => {
            const [tittel, tIkon] = tittelOgIkon(v.mal)
            const aktiv = v.mal === aktivMal
            return (
              <button
                key={v.mal}
                type="button"
                aria-pressed={aktiv}
                onClick={() => (aktiv ? endre(v.mal, { min: true }) : fokuser(v.mal))}
                className={`os-knapp flex h-[30px] w-40 min-w-0 shrink items-center gap-1.5 px-2 text-left text-[12px] ${aktiv ? "font-bold" : ""}`}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center">{tIkon}</span>
                <span className="truncate">{tittel}</span>
              </button>
            )
          })}
        </div>
        {/* The tray doubles as the site footer: language toggle, contact, and the clock, always reachable. */}
        <SprakKnapp variant="os" className="shrink-0" />
        <div className="os-inn flex h-[30px] shrink-0 items-center gap-3 px-2.5 text-[11px]" style={{ background: "transparent" }}>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="flex items-center gap-1 text-neutral-800 hover:underline"
            title={CONTACT_EMAIL}
          >
            <Ikon navn="brev" storrelse={14} />
            <span className="max-sm:sr-only">{t("Kontakt", "Contact")}</span>
          </a>
          <span className="tabular-nums" title={t("Lær → Bygg → Del", "Learn → Build → Share")} suppressHydrationWarning>
            {klokke}
          </span>
        </div>
      </footer>
    </div>
  )
}
