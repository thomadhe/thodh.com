"use client"

import { useEffect, useRef } from "react"
import type { Figur as FigurValg } from "../lib/duell/figur"
import { hvile, type Pose } from "./stegern-motor"
import { hvileBevegelse, lagSkjerm, palettFor, rgb, sett, tegnFigur, type Bilde } from "./stegern-piksel"
import { stemningsPose, useDpr, type Stemning } from "./stegern-bane"

const B = 28
const H = 30
const TICK_MS = 115

const SVETTE = rgb("#38bdf8")
const SVETTE_LYS = rgb("#e0f2fe")
const SVETTE_MORK = rgb("#0284c7")
const PUST = rgb("#e2e8f0")
const GRIMASE = rgb("#0b1020")

type TellType = "ingen" | "svette" | "pust" | "sideblikk" | "grimase" | "blunk"

/** Deterministic hash in [0, 1) so each seat gets independent random poker tells completely unrelated to its cards. */
function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

function aktivTell(tid: number, seed: number): { type: TellType; p: number; side: 1 | -1 } {
  const vindu = 6.5 // seconds per tell slot
  const spor = Math.floor(tid / vindu)
  const lokal = tid - spor * vindu
  const r = hash(spor * 17 + seed * 97)
  // Roughly half of all windows stay calm poker-face; the rest fire a short random micro-tell
  if (r < 0.42) return { type: "ingen", p: 0, side: 1 }
  const varighet = 2.0
  const start = 0.8 + hash(spor * 31 + seed * 53) * 3.0
  if (lokal < start || lokal > start + varighet) return { type: "ingen", p: 0, side: 1 }
  const p = (lokal - start) / varighet
  const side: 1 | -1 = hash(spor * 13 + seed * 41) < 0.5 ? 1 : -1
  const typer: TellType[] = ["svette", "pust", "sideblikk", "grimase", "blunk"]
  const idx = Math.min(typer.length - 1, Math.floor(((r - 0.42) / 0.58) * typer.length))
  return { type: typer[idx], p, side }
}

function tegnSvette(b: Bilde, cx: number, cy: number, p: number, side: 1 | -1) {
  // Tiny forehead sweat drop forming and rolling 4 pixels down the temple
  const x = cx + side * 5
  const y = cy - 16 + Math.floor(p * 5)
  const a = p < 0.15 ? p / 0.15 : p > 0.82 ? (1 - p) / 0.18 : 1
  sett(b, x, y, SVETTE_LYS, a)
  sett(b, x, y + 1, SVETTE, a)
  sett(b, x + side, y + 1, SVETTE_MORK, a * 0.85)
  sett(b, x, y + 2, SVETTE_MORK, a)
}

function tegnPust(b: Bilde, cx: number, cy: number, p: number, side: 1 | -1) {
  // Exhale happens in the second half of the tell window: 3 tiny pale pixels drifting out
  if (p < 0.35) return
  const u = (p - 0.35) / 0.65
  const a = (1 - u) * 0.78
  const dx = side * (5 + Math.round(u * 4))
  const dy = -9 - Math.round(u * 2)
  sett(b, cx + dx, cy + dy, PUST, a)
  sett(b, cx + dx + side, cy + dy - 1, PUST, a * 0.8)
  if (u > 0.25) sett(b, cx + dx + side * 2, cy + dy - 1, PUST, a * 0.55)
}

function tegnGrimase(b: Bilde, cx: number, cy: number, p: number) {
  // Subtle wavy/tense grimace mouth over the lower face
  if (p < 0.12 || p > 0.88) return
  sett(b, cx - 2, cy - 9, GRIMASE, 0.85)
  sett(b, cx - 1, cy - 8, GRIMASE, 0.85)
  sett(b, cx, cy - 9, GRIMASE, 0.85)
  sett(b, cx + 1, cy - 8, GRIMASE, 0.85)
}

/**
 * Pixel character seated at the poker table with gentle breathing, natural blinking, and random
 * card-independent tells (forehead sweat drop, exhale puff, side-eye, nervous grimace).
 */
export function PokerFigur({
  figur,
  sete = 0,
  stemning = "vanlig",
  sover = false,
  speil = false,
  className = "",
}: {
  figur?: FigurValg
  sete?: number
  stemning?: Stemning
  sover?: boolean
  speil?: boolean
  className?: string
}) {
  const lerret = useRef<HTMLCanvasElement>(null)
  const dpr = useDpr()
  const nokkel = figur ? `${figur.kropp}.${figur.hode}.${figur.oyne}.${figur.ekstra}` : ""

  useEffect(() => {
    const c = lerret.current
    const skjerm = c ? lagSkjerm(c, B, H, (c.clientHeight || H * 2) / H) : null
    if (!skjerm) return
    const redusert = matchMedia("(prefers-reduced-motion: reduce)").matches
    const bilde = skjerm.bilde
    const valg = nokkel ? (nokkel.split(".").map(Number) as [number, number, number, number]) : null
    const f = valg ? { kropp: valg[0], hode: valg[1], oyne: valg[2], ekstra: valg[3] } : undefined
    const cx = Math.floor(B / 2)
    const cy = H - 3
    let id = 0

    const tegn = () => {
      const tid = performance.now() / 1000
      bilde.d.fill(0)
      const base = redusert ? hvile(0) : hvileBevegelse(hvile(0), tid + sete * 1.13, sover)
      let pose: Pose = redusert ? base : stemningsPose(base, sover ? "vanlig" : stemning, tid)

      const tell = !redusert && !sover && stemning === "vanlig" ? aktivTell(tid, sete + 1) : { type: "ingen" as const, p: 0, side: 1 as const }

      if (tell.type === "svette") {
        pose = { ...pose, stor: 1.16, blikk: { x: tell.side * 0.04, y: 0 }, rot: -tell.side * 2 }
      } else if (tell.type === "pust") {
        const inn = tell.p < 0.35
        pose = {
          ...pose,
          sy: inn ? 1.06 : 0.93,
          sx: inn ? 0.96 : 1.05,
          munn: inn ? 0 : -1,
        }
      } else if (tell.type === "sideblikk") {
        pose = { ...pose, blikk: { x: tell.side * 0.05, y: 0 }, munn: 1, rot: tell.side * 3 }
      } else if (tell.type === "grimase") {
        pose = { ...pose, apne: 0.55, munn: -1, rot: tell.side * 3, sy: 0.96, sx: 1.03 }
      } else if (tell.type === "blunk") {
        const lukk = (tell.p > 0.2 && tell.p < 0.34) || (tell.p > 0.48 && tell.p < 0.62)
        pose = { ...pose, apne: lukk ? 0.1 : 1, stor: lukk ? 1 : 1.2 }
      }

      tegnFigur(bilde, cx, cy, pose, palettFor(f, sete), f, { speil })

      if (tell.type === "svette") tegnSvette(bilde, cx, cy, tell.p, tell.side)
      else if (tell.type === "pust") tegnPust(bilde, cx, cy, tell.p, speil ? -1 : 1)
      else if (tell.type === "grimase") tegnGrimase(bilde, cx, cy, tell.p)

      skjerm.vis()
      if (!redusert) id = window.setTimeout(tegn, document.hidden ? 1000 : TICK_MS)
    }

    tegn()
    return () => window.clearTimeout(id)
  }, [sete, nokkel, stemning, sover, speil, dpr])

  return <canvas ref={lerret} className={`[image-rendering:pixelated] ${className}`} aria-hidden="true" />
}
