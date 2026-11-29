"use client"

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js"
import { Check, ChevronsUp, Coins, Copy, Crown, Equal, Eye, EyeOff, Play, Receipt, RotateCcw, Sparkles, Users, X } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { figurFarge, lagreFigur, lesLagretFigur, STANDARD_FIGUR, tilfeldigFigur, type Figur as FigurValg } from "../lib/duell/figur"
import { iRekkefolge, lesTilstede, NAVN_MAKS, rensNavn, vertAv, type Tilstede } from "../lib/duell/rom"
import { lyder } from "../lib/lyd"
import { vurderHand } from "../lib/poker/kort"
import {
  aktiveIHand,
  apneNesteGate,
  BLIND_VALG,
  erGateFerdig,
  fullforShowdown,
  handlingsGrenser,
  lesPokerStatus,
  nesteGateEtter,
  POKER_MAKS,
  POKER_MIN,
  bordetErAvgjort,
  kanKjopeInn,
  rebuySpiller,
  regnskap,
  STANDARD_INNSTILLINGER,
  START_STACK_VALG,
  startNyHand,
  startPokerStatus,
  startShowdown,
  synkSpillere,
  TID_VALG,
  utforHandling,
  type AvslortHand,
  type PokerSpiller,
  type PokerStatus,
  type SpillerHandling,
} from "../lib/poker/spill"
import { FigurVelger } from "./duell/duell-ui"
import { PokerFigur } from "./poker-figur"
import { SpilleKort } from "./poker-kort"
import type { Stemning } from "./stegern-bane"
import "./stegern-bane.css"
import "./poker.css"

const NAVN_NOKKEL = "stegern:duell:navn"
const REAKSJONER = ["👏", "👀", "🔥", "😅", "🃏"] as const

type LokalIdentitet = { hemmelighet: string; id: string; inn: number }
type MineKort = { handToken: string; kort: [number, number]; bevis: string }
type AvsloringPakke = { runde: number; id: string; kort: [number, number]; bevis: string }

async function sha256Hex16(tekst: string): Promise<string> {
  const bytes = new TextEncoder().encode(tekst)
  const buf = await crypto.subtle.digest("SHA-256", bytes)
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16)
}

async function hentEllerLagIdentitet(kode: string): Promise<LokalIdentitet> {
  const nokkel = `poker:sete:${kode}`
  try {
    const ra = JSON.parse(sessionStorage.getItem(nokkel) ?? "null") as LokalIdentitet | null
    if (ra && typeof ra.hemmelighet === "string" && ra.hemmelighet.length >= 16 && typeof ra.id === "string" && typeof ra.inn === "number") {
      return ra
    }
  } catch {}
  const tilfeldige = new Uint8Array(24)
  crypto.getRandomValues(tilfeldige)
  const hemmelighet = Array.from(tilfeldige, (b) => b.toString(16).padStart(2, "0")).join("")
  const id = await sha256Hex16(hemmelighet)
  const ny: LokalIdentitet = { hemmelighet, id, inn: Date.now() }
  try {
    sessionStorage.setItem(nokkel, JSON.stringify(ny))
  } catch {}
  return ny
}

function lesLagretNavn(fallback: string) {
  try {
    return rensNavn(localStorage.getItem(NAVN_NOKKEL) ?? "") || rensNavn(fallback)
  } catch {
    return rensNavn(fallback)
  }
}

function forsteFigur(): FigurValg {
  const lagret = lesLagretFigur()
  if (lagret) return lagret
  const ny = { ...STANDARD_FIGUR, kropp: tilfeldigFigur().kropp }
  lagreFigur(ny)
  return ny
}

async function pokerApi<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/spill/api/poker", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => null)) as (T & { melding?: string }) | null
  if (!res.ok || !data) throw new Error(data?.melding ?? "Noe gikk galt med pokerbordet.")
  return data
}

/**
 * Seat centres (percent of the 440 px table box) for 1..7 opponents, clockwise from the bottom left. I sit at the
 * bottom, in my own panel. The rail's top edge is at about 14 % and its sides at 8 % and 92 %, so the seats sit on it.
 */
function motstanderPlasser(antall: number): { x: number; y: number }[] {
  switch (antall) {
    case 1:
      return [{ x: 50, y: 14 }]
    case 2:
      return [
        { x: 30, y: 14 },
        { x: 70, y: 14 },
      ]
    case 3:
      return [
        { x: 8, y: 54 },
        { x: 50, y: 14 },
        { x: 92, y: 54 },
      ]
    case 4:
      return [
        { x: 8, y: 56 },
        { x: 30, y: 14 },
        { x: 70, y: 14 },
        { x: 92, y: 56 },
      ]
    case 5:
      return [
        { x: 8, y: 62 },
        { x: 23, y: 14 },
        { x: 50, y: 14 },
        { x: 77, y: 14 },
        { x: 92, y: 62 },
      ]
    case 6:
      return [
        { x: 8, y: 72 },
        { x: 8, y: 40 },
        { x: 36, y: 14 },
        { x: 64, y: 14 },
        { x: 92, y: 40 },
        { x: 92, y: 72 },
      ]
    default:
      return [
        { x: 8, y: 74 },
        { x: 8, y: 42 },
        { x: 26, y: 14 },
        { x: 50, y: 14 },
        { x: 74, y: 14 },
        { x: 92, y: 42 },
        { x: 92, y: 74 },
      ]
  }
}

/**
 * A rounded rectangle with staircase corners, as a clip-path: each corner is a quarter circle of radius `r` cut into
 * `p`-pixel steps, so the table reads as pixel art at any width.
 */
function trapp(r: number, p: number): string {
  const n = Math.max(1, Math.round(r / p))
  const steg = r / n
  const inn = (k: number) => {
    const dy = r - (k + 0.5) * steg
    return Math.round((r - Math.sqrt(Math.max(0, r * r - dy * dy))) / steg) * steg
  }
  const px = (v: number) => `${Number(v.toFixed(2))}px`
  const fra = (v: number) => `calc(100% - ${px(v)})`
  const punkter: string[] = []
  for (let k = n - 1; k >= 0; k--) punkter.push(`${px(inn(k))} ${px((k + 1) * steg)}`, `${px(inn(k))} ${px(k * steg)}`)
  for (let k = 0; k < n; k++) punkter.push(`${fra(inn(k))} ${px(k * steg)}`, `${fra(inn(k))} ${px((k + 1) * steg)}`)
  for (let k = n - 1; k >= 0; k--) punkter.push(`${fra(inn(k))} ${fra((k + 1) * steg)}`, `${fra(inn(k))} ${fra(k * steg)}`)
  for (let k = 0; k < n; k++) punkter.push(`${px(inn(k))} ${fra(k * steg)}`, `${px(inn(k))} ${fra((k + 1) * steg)}`)
  return `polygon(${punkter.join(", ")})`
}

/** The table's layers from the outside in: cyan frame, navy rail, gold line, felt. Corner radius 60 px on phones, 150 px wider. */
const BORD_LAG = [
  { inn: 0, klasse: "bg-[#38e8ff]" },
  { inn: 3, klasse: "poker-skinne" },
  { inn: 14, klasse: "bg-[#facc15]/70" },
  { inn: 16, klasse: "poker-filt" },
].map(({ inn, klasse }) => ({
  klasse,
  stil: { inset: inn, "--trapp-liten": trapp(60 - inn, 5), "--trapp-stor": trapp(150 - inn, 6) } as CSSProperties,
}))

function seteRoller(status: PokerStatus, idx: number): string[] {
  const merker: string[] = []
  if (status.fase === "lobby" || status.spillere.length < 2) return merker
  const aktive = status.spillere.filter((s) => s.iHand)
  if (idx === status.dealerIdx) merker.push("D")
  if (aktive.length >= 2) {
    const n = status.spillere.length
    const neste = (fra: number) => {
      for (let k = 1; k <= n; k++) {
        const j = (fra + k) % n
        if (status.spillere[j].iHand) return j
      }
      return -1
    }
    const sbIdx = aktive.length === 2 ? status.dealerIdx : neste(status.dealerIdx)
    const bbIdx = neste(sbIdx)
    if (idx === sbIdx) merker.push("SB")
    if (idx === bbIdx) merker.push("BB")
  }
  return merker
}

export function PokerRom({
  kode,
  bruker,
  supabaseUrl,
  supabaseNokkel,
}: {
  kode: string
  bruker: { id: string; visningsnavn: string } | null
  supabaseUrl: string
  supabaseNokkel: string
}) {
  const [identitet, setIdentitet] = useState<LokalIdentitet | null>(null)
  const [tilstede, setTilstede] = useState<Tilstede[]>([])
  const [tilkobling, setTilkobling] = useState<"kobler" | "klar" | "feil">("kobler")
  const [status, setStatus] = useState<PokerStatus>(() => startPokerStatus(STANDARD_INNSTILLINGER))
  const [navn, setNavn] = useState(() => lesLagretNavn(bruker?.visningsnavn ?? ""))
  const [figur, setFigur] = useState<FigurValg>(() => forsteFigur())
  const [mineKort, setMineKort] = useState<MineKort | null>(null)
  const [skjulKortModus, setSkjulKortModus] = useState(false)
  const [kikker, setKikker] = useState(false)
  const [visRegnskap, setVisRegnskap] = useState(false)
  const [kopiert, setKopiert] = useState(false)
  const [hoynTil, setHoynTil] = useState(0)
  const [feil, setFeil] = useState<string | null>(null)
  const [opptatt, setOpptatt] = useState(false)
  const [reaksjoner, setReaksjoner] = useState<Record<string, { tekst: string; utloper: number }>>({})
  const [naMs, setNaMs] = useState(() => Date.now())

  const kanalRef = useRef<RealtimeChannel | null>(null)
  const statusRef = useRef(status)
  const identitetRef = useRef(identitet)
  const mineKortRef = useRef(mineKort)
  const hostOpptattRef = useRef(false)
  const showdownSamletRef = useRef<{ runde: number; kart: Map<string, AvsloringPakke> }>({ runde: 0, kart: new Map() })
  const showdownStartetRef = useRef(0)

  // Create or load per-tab secret & derived seat ID
  useEffect(() => {
    let aktiv = true
    void hentEllerLagIdentitet(kode).then((id) => {
      if (aktiv) setIdentitet(id)
    })
    return () => {
      aktiv = false
    }
  }, [kode])

  const meg = identitet?.id ?? null
  const ordnetTilstede = useMemo(() => iRekkefolge(tilstede), [tilstede])
  const vert = useMemo(() => vertAv(ordnetTilstede), [ordnetTilstede])
  const erVert = Boolean(meg && vert && vert.id === meg)
  const erVertRef = useRef(erVert)

  useEffect(() => {
    statusRef.current = status
    identitetRef.current = identitet
    mineKortRef.current = mineKort
    erVertRef.current = erVert
  }, [status, identitet, mineKort, erVert])

  const sendHendelse = useCallback((hendelse: string, payload: Record<string, unknown>) => {
    void kanalRef.current?.send({ type: "broadcast", event: hendelse, payload })
  }, [])

  const oppdaterOgKringkast = useCallback(
    (ny: PokerStatus) => {
      statusRef.current = ny
      setStatus(ny)
      sendHendelse("status", ny as unknown as Record<string, unknown>)
    },
    [sendHendelse],
  )

  // Host helper: start a new hand on the server and broadcast
  const startHandSomVert = useCallback(
    async (baseStatus?: PokerStatus) => {
      if (!erVertRef.current || hostOpptattRef.current) return
      const s = baseStatus ?? statusRef.current
      const medSjetonger = s.spillere.filter((p) => p.stack > 0)
      if (medSjetonger.length < POKER_MIN) {
        setFeil("Minst to spillere med sjetonger trengs for å dele ut.")
        return
      }
      hostOpptattRef.current = true
      setOpptatt(true)
      setFeil(null)
      try {
        const nesteNr = s.runde + 1
        const { handToken, na } = await pokerApi<{ handToken: string; na: number }>({
          type: "start-hand",
          kode,
          handNr: nesteNr,
          deltakerIds: medSjetonger.map((p) => p.id),
        })
        showdownSamletRef.current = { runde: nesteNr, kart: new Map() }
        const ny = startNyHand(s, handToken, na)
        oppdaterOgKringkast(ny)
        lyder.velg()
      } catch (e) {
        setFeil((e as Error).message)
      } finally {
        hostOpptattRef.current = false
        setOpptatt(false)
      }
    },
    [kode, oppdaterOgKringkast],
  )

  // Host helper: verify & settle showdown once all remaining players revealed their cards
  const fullforShowdownSomVert = useCallback(async () => {
    if (!erVertRef.current || hostOpptattRef.current) return
    const s = statusRef.current
    if (s.fase !== "showdown" || !s.handToken || !s.gateToken) return
    const pakker = [...showdownSamletRef.current.kart.values()].filter((p) => p.runde === s.runde)
    if (pakker.length === 0) return
    hostOpptattRef.current = true
    try {
      const { vurderinger } = await pokerApi<{ vurderinger: (AvslortHand & { verdi: number; navn: string; besteFem: number[] })[] }>({
        type: "showdown",
        handToken: s.handToken,
        gateToken: s.gateToken,
        avslorte: pakker.map((p) => ({ id: p.id, kort: p.kort, bevis: p.bevis })),
      })
      if (statusRef.current.runde === s.runde && statusRef.current.fase === "showdown") {
        oppdaterOgKringkast(fullforShowdown(statusRef.current, vurderinger))
        lyder.seier()
      }
    } catch (e) {
      setFeil((e as Error).message)
    } finally {
      hostOpptattRef.current = false
    }
  }, [oppdaterOgKringkast])

  // Subscribe to Supabase Realtime channel
  useEffect(() => {
    if (!identitet) return
    let lukket = false
    let supabase: SupabaseClient | null = null
    let ch: RealtimeChannel | null = null

    void (async () => {
      const { createClient } = await import("@supabase/supabase-js")
      if (lukket) return
      supabase = createClient(supabaseUrl, supabaseNokkel, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
      ch = supabase.channel(`poker-bord:${kode}`, {
        config: { broadcast: { self: false }, presence: { key: identitet.id } },
      })
      kanalRef.current = ch

      ch.on("presence", { event: "sync" }, () => {
        if (!ch) return
        const liste = Object.values(ch.presenceState())
          .map((metas) => lesTilstede(metas[0]))
          .filter((t): t is Tilstede => t !== null)
        setTilstede(liste)
      })

      ch.on("broadcast", { event: "status" }, ({ payload }) => {
        const ny = lesPokerStatus(payload)
        if (!ny) return
        const g = statusRef.current
        if (ny.runde > g.runde || (ny.runde === g.runde && ny.v > g.v)) {
          statusRef.current = ny
          setStatus(ny)
          if (ny.fase === "oppgjor" && g.fase !== "oppgjor") lyder.seier()
          else if (ny.bord.length > g.bord.length) lyder.velg()
        }
      })

      ch.on("broadcast", { event: "sporr" }, () => {
        if (erVertRef.current) {
          void ch?.send({ type: "broadcast", event: "status", payload: statusRef.current })
        }
      })

      ch.on("broadcast", { event: "handling" }, ({ payload }) => {
        if (!erVertRef.current || !payload || typeof payload !== "object") return
        const p = payload as { spillerId?: string; runde?: number; handling?: SpillerHandling }
        if (!p.spillerId || p.runde !== statusRef.current.runde || !p.handling) return
        const ny = utforHandling(statusRef.current, p.spillerId, p.handling, Date.now())
        if (ny !== statusRef.current) {
          oppdaterOgKringkast(ny)
          lyder.velg()
        }
      })

      ch.on("broadcast", { event: "rebuy" }, ({ payload }) => {
        if (!erVertRef.current || !payload || typeof payload !== "object") return
        const p = payload as { spillerId?: string }
        if (!p.spillerId) return
        const ny = rebuySpiller(statusRef.current, p.spillerId)
        if (ny !== statusRef.current) oppdaterOgKringkast(ny)
      })

      ch.on("broadcast", { event: "vis-kort" }, ({ payload }) => {
        if (!erVertRef.current || !payload || typeof payload !== "object") return
        const p = payload as AvsloringPakke
        const s = statusRef.current
        if (!p || p.runde !== s.runde || !p.id || !Array.isArray(p.kort) || p.kort.length !== 2 || typeof p.bevis !== "string") return

        if (s.fase === "showdown") {
          if (showdownSamletRef.current.runde !== s.runde) {
            showdownSamletRef.current = { runde: s.runde, kart: new Map() }
          }
          showdownSamletRef.current.kart.set(p.id, p)
          const aktive = aktiveIHand(s.spillere)
          if (aktive.every((a) => showdownSamletRef.current.kart.has(a.id))) {
            void fullforShowdownSomVert()
          }
        } else if (s.fase === "oppgjor" && !s.avslorte.some((a) => a.id === p.id)) {
          // Voluntary bluff reveal after uncontested win: verify with server before adding to table
          void pokerApi<{ ok: boolean }>({
            type: "verifiser-vis",
            handToken: s.handToken,
            id: p.id,
            kort: p.kort,
            bevis: p.bevis,
          })
            .then(() => {
              const gj = statusRef.current
              if (gj.runde !== p.runde || gj.avslorte.some((a) => a.id === p.id)) return
              oppdaterOgKringkast({
                ...gj,
                v: gj.v + 1,
                avslorte: [...gj.avslorte, { id: p.id, kort: p.kort }],
              })
            })
            .catch(() => {})
        }
      })

      ch.on("broadcast", { event: "reaksjon" }, ({ payload }) => {
        if (!payload || typeof payload !== "object") return
        const p = payload as { id?: string; tekst?: string }
        if (typeof p.id !== "string" || typeof p.tekst !== "string" || p.tekst.length > 8) return
        setReaksjoner((g) => ({ ...g, [p.id!]: { tekst: p.tekst!, utloper: Date.now() + 2600 } }))
      })

      ch.subscribe((st) => {
        if (lukket) return
        if (st === "SUBSCRIBED") {
          setTilkobling("klar")
          void ch?.track({
            id: identitet.id,
            navn: rensNavn(navn),
            inn: identitet.inn,
            klar: true,
            runde: 0,
            figur,
          })
          void ch?.send({ type: "broadcast", event: "sporr", payload: { id: identitet.id } })
        } else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT") {
          setTilkobling("feil")
        }
      })
    })()

    return () => {
      lukket = true
      kanalRef.current = null
      if (ch && supabase) void supabase.removeChannel(ch)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- channel lifecycle is bound to room & identity
  }, [identitet, kode, supabaseUrl, supabaseNokkel])

  // Keep presence updated when name or figure changes
  useEffect(() => {
    if (!identitet || tilkobling !== "klar" || !kanalRef.current) return
    void kanalRef.current.track({
      id: identitet.id,
      navn: rensNavn(navn),
      inn: identitet.inn,
      klar: true,
      runde: status.runde,
      figur,
    })
  }, [identitet, tilkobling, navn, figur, status.runde])

  // Host syncs presence list into seated players whenever players join or update their name/figure
  useEffect(() => {
    if (!erVert || tilkobling !== "klar" || ordnetTilstede.length === 0) return
    const s = statusRef.current
    const neste = synkSpillere(
      s,
      ordnetTilstede.map((t) => ({ id: t.id, navn: t.navn, figur: t.figur })),
    )
    const endret =
      neste.spillere.length !== s.spillere.length ||
      neste.spillere.some(
        (p, i) =>
          p.id !== s.spillere[i]?.id ||
          p.navn !== s.spillere[i]?.navn ||
          p.figur.kropp !== s.spillere[i]?.figur.kropp ||
          p.figur.hode !== s.spillere[i]?.figur.hode ||
          p.figur.oyne !== s.spillere[i]?.figur.oyne ||
          p.figur.ekstra !== s.spillere[i]?.figur.ekstra,
      )
    if (endret) oppdaterOgKringkast(neste)
  }, [erVert, tilkobling, ordnetTilstede, oppdaterOgKringkast])

  // Fetch our own private 2 hole cards whenever a new handToken arrives
  const erMegIHand = Boolean(meg && status.spillere.some((s) => s.id === meg && s.iHand))
  useEffect(() => {
    if (!identitet || !status.handToken || !erMegIHand) return
    if (mineKortRef.current?.handToken === status.handToken) return
    let avbrutt = false
    void pokerApi<{ id: string; kort: [number, number]; bevis: string }>({
      type: "mine-kort",
      handToken: status.handToken,
      spillerHemmelighet: identitet.hemmelighet,
    })
      .then((res) => {
        if (!avbrutt) setMineKort({ handToken: status.handToken, kort: res.kort, bevis: res.bevis })
      })
      .catch(() => {})
    return () => {
      avbrutt = true
    }
  }, [identitet, status.handToken, erMegIHand])

  // Host automatically advances street (Flop -> Turn -> River -> Showdown) when betting round finishes
  useEffect(() => {
    if (!erVert || !status.handToken) return
    if (status.fase !== "preflop" && status.fase !== "flop" && status.fase !== "turn" && status.fase !== "river") return
    if (!erGateFerdig(status)) return
    const neste = nesteGateEtter(status.fase)
    if (!neste) return

    const timer = window.setTimeout(async () => {
      if (!erVertRef.current || hostOpptattRef.current) return
      const s = statusRef.current
      if (s.runde !== status.runde || s.fase !== status.fase || !erGateFerdig(s)) return
      if (neste === "showdown") {
        showdownStartetRef.current = Date.now()
        oppdaterOgKringkast(startShowdown(s))
        return
      }
      hostOpptattRef.current = true
      try {
        const res = await pokerApi<{ bord: number[]; gateToken: string; na: number }>({
          type: "gate",
          handToken: s.handToken,
          gate: neste,
          forrigeGateToken: s.gateToken || undefined,
        })
        if (statusRef.current.runde === s.runde && statusRef.current.fase === s.fase) {
          oppdaterOgKringkast(apneNesteGate(statusRef.current, neste, res.bord, res.gateToken, res.na))
          lyder.velg()
        }
      } catch (e) {
        setFeil((e as Error).message)
      } finally {
        hostOpptattRef.current = false
      }
    }, 680)
    return () => window.clearTimeout(timer)
  }, [erVert, status, oppdaterOgKringkast])

  // On showdown: every remaining active player reveals their server-signed hole cards
  useEffect(() => {
    if (status.fase !== "showdown" || !meg || !mineKort || mineKort.handToken !== status.handToken) return
    const megSpiller = status.spillere.find((s) => s.id === meg)
    if (!megSpiller || !megSpiller.iHand || megSpiller.foldet) return

    const pakke: AvsloringPakke = { runde: status.runde, id: meg, kort: mineKort.kort, bevis: mineKort.bevis }
    const sendAvsloring = () => {
      if (erVertRef.current) {
        if (showdownSamletRef.current.runde !== status.runde) {
          showdownSamletRef.current = { runde: status.runde, kart: new Map() }
        }
        showdownSamletRef.current.kart.set(meg, pakke)
        const aktive = aktiveIHand(statusRef.current.spillere)
        if (aktive.every((a) => showdownSamletRef.current.kart.has(a.id))) {
          void fullforShowdownSomVert()
        }
      } else {
        sendHendelse("vis-kort", pakke as unknown as Record<string, unknown>)
      }
    }
    sendAvsloring()
    const retry = window.setTimeout(sendAvsloring, 1500)
    return () => window.clearTimeout(retry)
  }, [status.fase, status.runde, status.handToken, status.spillere, meg, mineKort, sendHendelse, fullforShowdownSomVert])

  // Fallback on showdown if a player disconnected mid-showdown (settle with available proofs after 6s)
  useEffect(() => {
    if (!erVert || status.fase !== "showdown") return
    const timer = window.setTimeout(() => {
      if (statusRef.current.fase === "showdown" && statusRef.current.runde === status.runde) {
        void fullforShowdownSomVert()
      }
    }, 6000)
    return () => window.clearTimeout(timer)
  }, [erVert, status.fase, status.runde, fullforShowdownSomVert])

  // Clock tick for turn countdown & expiring reaction bubbles + host timeout auto-check/fold
  useEffect(() => {
    const id = window.setInterval(() => {
      const na = Date.now()
      setNaMs(na)
      if (erVertRef.current) {
        const s = statusRef.current
        if (s.turFrist && s.turIdx >= 0 && na > s.turFrist + 600) {
          const spiller = s.spillere[s.turIdx]
          if (spiller) {
            const g = handlingsGrenser(s, spiller.id)
            const auto: SpillerHandling = g?.kanPass ? { type: "check" } : { type: "fold" }
            const ny = utforHandling(s, spiller.id, auto, na)
            if (ny !== s) oppdaterOgKringkast(ny)
          }
        }
      }
    }, 400)
    return () => window.clearInterval(id)
  }, [oppdaterOgKringkast])

  // Derived bounds for my turn
  const grenser = useMemo(() => (meg ? handlingsGrenser(status, meg) : null), [status, meg])
  const erMinTur = Boolean(grenser)

  // Keep raise slider inside legal bounds whenever it becomes our turn or bet changes
  const effektivHoyn = grenser ? Math.min(grenser.maksTil, Math.max(grenser.minHøyTil, hoynTil || grenser.minHøyTil)) : 0
  /** − / + move by one big blind. */
  const hoynSteg = Math.max(1, status.innstillinger.litenBlind * 2)
  const [hoynUtkast, setHoynUtkast] = useState<string | null>(null)
  const velgHoyn = useCallback((n: number) => {
    setHoynUtkast(null)
    setHoynTil(Math.round(n))
  }, [])
  const handlingerRef = useRef<HTMLElement | null>(null)
  // A new turn starts from the minimum, and my seat (cards and buttons) scrolls into view if it is off screen.
  useEffect(() => {
    if (!erMinTur) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHoynTil(0)
    setHoynUtkast(null)
    const id = window.setTimeout(() => handlingerRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60)
    return () => window.clearTimeout(id)
  }, [erMinTur, status.fase])

  const sendHandling = useCallback(
    (handling: SpillerHandling) => {
      if (!meg) return
      lyder.velg()
      if (erVertRef.current) {
        const ny = utforHandling(statusRef.current, meg, handling, Date.now())
        if (ny !== statusRef.current) oppdaterOgKringkast(ny)
      } else {
        sendHendelse("handling", { spillerId: meg, runde: statusRef.current.runde, handling })
      }
    },
    [meg, oppdaterOgKringkast, sendHendelse],
  )

  const sendRebuy = useCallback(() => {
    if (!meg) return
    lyder.velg()
    if (erVertRef.current) {
      const ny = rebuySpiller(statusRef.current, meg)
      if (ny !== statusRef.current) oppdaterOgKringkast(ny)
    } else {
      sendHendelse("rebuy", { spillerId: meg })
    }
  }, [meg, oppdaterOgKringkast, sendHendelse])

  const sendVisKort = useCallback(() => {
    if (!meg || !mineKort || mineKort.handToken !== status.handToken) return
    const pakke: AvsloringPakke = { runde: status.runde, id: meg, kort: mineKort.kort, bevis: mineKort.bevis }
    if (erVertRef.current) {
      if (statusRef.current.avslorte.some((a) => a.id === meg)) return
      oppdaterOgKringkast({
        ...statusRef.current,
        v: statusRef.current.v + 1,
        avslorte: [...statusRef.current.avslorte, { id: meg, kort: mineKort.kort }],
      })
    } else {
      sendHendelse("vis-kort", pakke as unknown as Record<string, unknown>)
    }
  }, [meg, mineKort, status.handToken, status.runde, oppdaterOgKringkast, sendHendelse])

  const sendReaksjon = (tekst: string) => {
    if (!meg) return
    setReaksjoner((g) => ({ ...g, [meg]: { tekst, utloper: Date.now() + 2600 } }))
    sendHendelse("reaksjon", { id: meg, tekst })
  }

  // Keyboard shortcuts on desktop when it's your turn (F = fold, C = check/call)
  useEffect(() => {
    if (!erMinTur || !grenser) return
    const ved = (e: KeyboardEvent) => {
      if (e.repeat || (e.target as HTMLElement | null)?.closest("input, button, textarea")) return
      const k = e.key.toLowerCase()
      if (k === "f") sendHandling({ type: "fold" })
      else if (k === "c") sendHandling(grenser.kanPass ? { type: "check" } : { type: "call" })
    }
    window.addEventListener("keydown", ved)
    return () => window.removeEventListener("keydown", ved)
  }, [erMinTur, grenser, sendHandling])

  const settNavnOgLagre = (n: string) => {
    setNavn(n)
    try {
      localStorage.setItem(NAVN_NOKKEL, n)
    } catch {}
  }

  const settFigurOgLagre = (f: FigurValg) => {
    setFigur(f)
    lagreFigur(f)
  }

  const oppdaterInnstillinger = (del: Partial<PokerStatus["innstillinger"]>) => {
    if (!erVert || status.fase !== "lobby") return
    const nesteInn = { ...status.innstillinger, ...del }
    const spillere = status.spillere.map((s) => ({ ...s, stack: nesteInn.startStack, innkjop: nesteInn.startStack }))
    oppdaterOgKringkast({
      ...status,
      v: status.v + 1,
      innstillinger: nesteInn,
      minHoyning: nesteInn.litenBlind * 2,
      spillere,
    })
  }

  const kopierLenke = async () => {
    const lenke = `${window.location.origin}/spill/poker/${kode}`
    try {
      await navigator.clipboard.writeText(lenke)
      setKopiert(true)
      window.setTimeout(() => setKopiert(false), 1800)
    } catch {}
  }

  // Current seat order rotated so I sit at the bottom
  const megIdx = meg ? status.spillere.findIndex((s) => s.id === meg) : -1
  const megSpiller = megIdx >= 0 ? status.spillere[megIdx] : null
  const motstandere = useMemo(() => {
    const n = status.spillere.length
    if (n === 0) return []
    const start = megIdx >= 0 ? (megIdx + 1) % n : 0
    const ut: { spiller: PokerSpiller; origIdx: number }[] = []
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n
      if (i === megIdx) continue
      ut.push({ spiller: status.spillere[i], origIdx: i })
    }
    return ut
  }, [status.spillere, megIdx])

  const vinnerKortSett = useMemo(() => {
    const s = new Set<number>()
    for (const v of status.vinnere) {
      for (const c of v.besteFem ?? []) s.add(c)
    }
    return s
  }, [status.vinnere])

  const avslortKart = useMemo(() => new Map(status.avslorte.map((a) => [a.id, a])), [status.avslorte])
  const vinnerKart = useMemo(() => new Map(status.vinnere.map((v) => [v.id, v])), [status.vinnere])

  // Helpful live made-hand label for the player's own cards once the flop is out
  const minHandNavn = useMemo(() => {
    if (!mineKort || mineKort.handToken !== status.handToken || status.bord.length < 3 || !megSpiller?.iHand || megSpiller.foldet) return null
    try {
      return vurderHand([...mineKort.kort, ...status.bord]).navn
    } catch {
      return null
    }
  }, [mineKort, status.handToken, status.bord, megSpiller])

  const turIgjenSek = status.turFrist ? Math.max(0, Math.ceil((status.turFrist - naMs) / 1000)) : null
  const harEgneKort = Boolean(mineKort && mineKort.handToken === status.handToken && megSpiller?.iHand)
  const kanViseKort =
    status.fase === "oppgjor" &&
    harEgneKort &&
    meg &&
    !avslortKart.has(meg) &&
    status.vinnere.some((v) => v.id === meg)
  const kanRebuy = (status.fase === "oppgjor" || status.fase === "lobby") && !!megSpiller && kanKjopeInn(status, megSpiller)
  const medSjetongerAntall = status.spillere.filter((s) => s.stack > 0).length
  const regnskapRader = useMemo(() => regnskap(status.spillere), [status.spillere])
  const posisjoner = useMemo(() => motstanderPlasser(motstandere.length), [motstandere.length])

  const tidSek = status.innstillinger.tidSek
  const snart = turIgjenSek !== null && turIgjenSek <= 10

  const rolleMerker = (idx: number) =>
    seteRoller(status, idx).map((r) => (
      <span
        key={r}
        className={`px-merke shrink-0 !px-1 !py-px !text-[10px] ${r === "D" ? "bg-white text-[#0b1020]" : "bg-[#263370] text-[#c7d2fe]"}`}
        title={r === "D" ? "Dealer" : r === "SB" ? "Liten blind" : "Stor blind"}
      >
        {r}
      </span>
    ))

  const renderSete = (spiller: PokerSpiller, origIdx: number, kompakt = false) => {
    const erTur = status.turIdx === origIdx && status.fase !== "lobby" && status.fase !== "oppgjor"
    const vinner = vinnerKart.get(spiller.id)
    const avslort = avslortKart.get(spiller.id)
    const reaksjon = reaksjoner[spiller.id] && reaksjoner[spiller.id].utloper > naMs ? reaksjoner[spiller.id].tekst : null
    const stemning: Stemning = vinner ? "glad" : spiller.foldet || spiller.stack === 0 ? "lei" : "vanlig"
    const visSkjulte = spiller.iHand && !spiller.foldet && status.fase !== "lobby" && !avslort

    return (
      <div
        className={`px-panel relative flex flex-col items-center px-1.5 pt-1.5 ${spiller.sisteHandling || vinner ? "pb-3.5" : "pb-2"} ${
          vinner ? "px-panel-gull bg-[#2a2410]" : erTur ? "px-panel-gull" : "px-panel-dempet"
        } ${spiller.foldet && !vinner ? "opacity-60" : ""} ${kompakt ? "w-[calc((100%-12px)/3)] max-w-[150px] min-w-[100px]" : "w-[148px]"}`}
      >
        {reaksjon ? (
          <span className="px-hopp-inn pointer-events-none absolute -top-4 right-0 z-10 border-2 border-[#070a17] bg-white px-1.5 py-0.5 text-[15px] leading-none shadow-[0_2px_0_#050817]">
            {reaksjon}
          </span>
        ) : null}

        <div className="flex w-full items-center gap-1">
          <PokerFigur figur={spiller.figur} sete={origIdx} stemning={stemning} sover={spiller.foldet} className="h-11 w-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] leading-tight font-semibold text-white" title={spiller.navn}>
              {spiller.navn}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5">
              <p className="px-tall flex items-center gap-1 text-[13px] font-bold whitespace-nowrap text-[#facc15]">
                <Coins className="h-3 w-3 shrink-0" aria-hidden="true" />
                {spiller.stack.toLocaleString("nb-NO")}
              </p>
              {rolleMerker(origIdx)}
            </div>
          </div>
        </div>

        {avslort ? (
          <div className="mt-1.5 flex items-center gap-1">
            <SpilleKort kort={avslort.kort[0]} storrelse="sm" fremhev={vinnerKortSett.has(avslort.kort[0])} dempet={vinnerKortSett.size > 0 && !vinnerKortSett.has(avslort.kort[0])} />
            <SpilleKort kort={avslort.kort[1]} storrelse="sm" fremhev={vinnerKortSett.has(avslort.kort[1])} dempet={vinnerKortSett.size > 0 && !vinnerKortSett.has(avslort.kort[1])} />
          </div>
        ) : visSkjulte ? (
          <div className="mt-1 flex items-center gap-1">
            <SpilleKort skjult storrelse="xs" />
            <SpilleKort skjult storrelse="xs" />
          </div>
        ) : null}

        {erTur && turIgjenSek !== null && tidSek > 0 ? (
          <div className="poker-klokke mt-1.5 w-full" style={{ "--blokker": 10 } as CSSProperties} data-snart={snart ? "" : undefined} aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} data-pa={i < Math.ceil((turIgjenSek / tidSek) * 10) ? "" : undefined} />
            ))}
          </div>
        ) : null}

        {vinner ? (
          <span className="px-merke absolute -bottom-2.5 left-1/2 -translate-x-1/2 bg-[#facc15] whitespace-nowrap shadow-[0_2px_0_#050817]">
            +{vinner.gevinst.toLocaleString("nb-NO")}
          </span>
        ) : spiller.sisteHandling ? (
          <span
            className={`px-merke absolute -bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap shadow-[0_2px_0_#050817] ${
              spiller.allIn ? "bg-[#ff6b7f]" : spiller.foldet ? "bg-[#263370] text-[#c7d2fe]" : "bg-[#a3e635]"
            }`}
          >
            {spiller.sisteHandling}
          </span>
        ) : null}
      </div>
    )
  }

  const valgKnapp = (valgt: boolean) =>
    `px-knapp px-knapp-liten !min-h-[32px] !px-2.5 px-tall !text-[13px] normal-case disabled:cursor-default ${valgt ? "disabled:[filter:none]" : "px-knapp-mork"}`

  const vinnerAvBordet = bordetErAvgjort(status) ? status.spillere.find((s) => s.stack > 0) : null

  return (
    <div className="flex flex-col gap-3 pb-10">
      {/* Top bar: room code with the invite link, blinds, players and the ledger. */}
      <div className="px-panel flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          <div className="flex items-baseline gap-2">
            <span className="px-etikett">Bord</span>
            <span className="px-neon px-neon-liten font-[family-name:var(--font-etikett)] text-[22px] leading-none tracking-[0.16em]">{kode}</span>
          </div>
          <button type="button" onClick={kopierLenke} className="px-knapp px-knapp-cyan px-knapp-liten !min-h-[32px]">
            {kopiert ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {kopiert ? "Kopiert!" : "Inviter"}
          </button>
          <span className="px-etikett">
            Blinds <span className="px-tall text-[13px] text-white">{status.innstillinger.litenBlind}/{status.innstillinger.litenBlind * 2}</span>
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="px-etikett inline-flex items-center gap-1" title="Ved bordet">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="px-tall text-[13px] text-white">
              {ordnetTilstede.length}/{POKER_MAKS}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setVisRegnskap((v) => !v)}
            aria-expanded={visRegnskap}
            className={`px-knapp px-knapp-liten !min-h-[32px] ${visRegnskap ? "px-knapp-gul" : "px-knapp-mork"}`}
          >
            <Receipt className={`h-4 w-4 ${visRegnskap ? "" : "text-[#facc15]"}`} aria-hidden="true" />
            Regnskap
          </button>
        </div>
      </div>

      {tilkobling === "feil" ? (
        <section className="px-panel px-panel-rosa p-3.5">
          <p className="text-[16px] font-semibold text-white">Fikk ikke kontakt med bordet.</p>
          <p className="mt-1 text-[14px] text-[#b9c3ea]">Sjekk nettet og last siden på nytt.</p>
        </section>
      ) : null}

      {feil ? <p className="px-panel px-panel-rosa px-3.5 py-2.5 text-[14px] font-medium text-[#fecdd3]">{feil}</p> : null}

      {/* The evening's ledger ("Kveldens regnskap") */}
      {visRegnskap ? (
        <section className="px-panel px-panel-gull px-hopp-inn p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="px-skrift text-[20px] leading-tight font-bold text-white">Kveldens regnskap</h2>
              <p className="mt-1 text-[13px] leading-5 text-[#a5b4e8]">Netto sjetonger etter startstack og rebuy. Maks én rebuy per spiller. Ingen betaling i appen.</p>
            </div>
            <button type="button" onClick={() => setVisRegnskap(false)} className="px-knapp px-knapp-mork px-knapp-liten shrink-0">
              Lukk
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b-[3px] border-dotted border-[#1d2757]">
                  <th className="px-etikett py-2 pr-3">Spiller</th>
                  <th className="px-etikett px-2 py-2 text-right">Stack</th>
                  <th className="px-etikett px-2 py-2 text-right">Innkjøp</th>
                  <th className="px-etikett py-2 pl-2 text-right">Netto</th>
                </tr>
              </thead>
              <tbody>
                {regnskapRader.map((r) => (
                  <tr key={r.id} className={`border-b border-[#1d2757] ${r.id === meg ? "bg-[#14205a]" : ""}`}>
                    <td className="py-2 pr-3 pl-1 font-semibold text-white">
                      {r.navn}
                      {r.id === meg ? <span className="font-normal text-[#a5b4e8]"> (deg)</span> : null}
                    </td>
                    <td className="px-tall px-2 py-2 text-right text-white">{r.stack.toLocaleString("nb-NO")}</td>
                    <td className="px-tall px-2 py-2 text-right text-[#a5b4e8]">{r.innkjop.toLocaleString("nb-NO")}</td>
                    <td className={`px-tall py-2 pr-1 pl-2 text-right font-bold ${r.netto > 0 ? "text-[#a3e635]" : r.netto < 0 ? "text-[#ff8a9a]" : "text-[#c7d2fe]"}`}>
                      {r.netto > 0 ? `+${r.netto.toLocaleString("nb-NO")}` : r.netto.toLocaleString("nb-NO")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* ---- LOBBY ---- */}
      {status.fase === "lobby" ? (
        <>
          {/* The stage: everyone at the table so far, on a strip of felt. */}
          <div className="px-panel overflow-hidden">
            <div className="poker-filt relative flex min-h-[104px] items-end justify-center gap-1 overflow-hidden border-b-[3px] border-[#facc15]/60 px-3 pt-4 pb-2 sm:gap-3">
              {status.spillere.length === 0 ? (
                <PokerFigur figur={figur} sete={0} className="h-16 w-14 opacity-80" />
              ) : (
                status.spillere.map((s, idx) => (
                  <div key={s.id} className="flex min-w-0 flex-col items-center">
                    <PokerFigur figur={s.id === meg ? figur : s.figur} sete={idx} stemning="glad" className="h-14 w-12 sm:h-16 sm:w-14" />
                    <span className="max-w-[64px] truncate bg-[#050a1f]/70 px-1 text-[11px] font-semibold text-white">{s.navn}</span>
                  </div>
                ))
              )}
            </div>
            <div className="flex items-center justify-between gap-2 px-3 py-1.5">
              <p className="px-etikett px-blink text-[#ffd0f4]">{tilkobling === "kobler" ? "Kobler til …" : "Venter på spillere"}</p>
              <p className="px-etikett">
                <span className="px-tall text-white">
                  {status.spillere.length}/{POKER_MAKS}
                </span>{" "}
                ved bordet
              </p>
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            <section className="px-panel px-hopp-inn p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="px-skrift text-[22px] leading-none font-bold text-white">Rundt bordet</h2>
                <p className="px-etikett">Startstack {status.innstillinger.startStack.toLocaleString("nb-NO")}</p>
              </div>

              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {Array.from({ length: Math.max(POKER_MAKS, status.spillere.length) }, (_, idx) => {
                  const s = status.spillere[idx]
                  if (!s)
                    return (
                      <li key={`ledig-${idx}`} className={`flex h-[34px] items-center border-2 border-dashed border-[#1d2757] px-3 sm:h-[48px] ${idx >= 4 ? "max-sm:hidden" : ""}`}>
                        <span className="text-[13px] text-[#8d9cd4]">Ledig plass</span>
                      </li>
                    )
                  const deg = s.id === meg
                  const f = deg ? figur : s.figur
                  return (
                    <li key={s.id} className={`px-panel px-panel-dempet flex h-[48px] items-center gap-2 pr-2 pl-1 ${deg ? "bg-[#14205a]" : ""}`}>
                      <PokerFigur figur={f} sete={idx} className="h-10 w-9 shrink-0" />
                      <span className="h-2.5 w-2.5 shrink-0" style={{ background: figurFarge(f) }} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] leading-tight font-semibold text-white">
                          {s.navn}
                          {deg ? <span className="font-normal text-[#a5b4e8]"> (deg)</span> : null}
                        </p>
                        <p className="px-tall text-[12px] text-[#facc15]">{s.stack.toLocaleString("nb-NO")} sjetonger</p>
                      </div>
                      {vert?.id === s.id ? (
                        <span className="px-merke shrink-0 bg-[#facc15]">
                          <Crown className="h-3 w-3" />
                          Vert
                        </span>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              {status.spillere.length < POKER_MIN ? (
                <p className="mt-3 text-[14px] leading-6 text-[#c7d2fe]">
                  Send bordkoden <span className="px-tall font-bold tracking-[0.12em] text-[#facc15]">{kode}</span> eller invitasjonslenken til en venn for å starte.
                </p>
              ) : null}

              {/* Table settings: everyone sees them, the host changes them. */}
              <div className="mt-4 grid gap-3 border-t-[3px] border-dotted border-[#1d2757] pt-3 sm:grid-cols-3">
                <div>
                  <p className="px-etikett">Startstack</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {START_STACK_VALG.map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!erVert}
                        aria-pressed={status.innstillinger.startStack === v}
                        onClick={() => oppdaterInnstillinger({ startStack: v })}
                        className={valgKnapp(status.innstillinger.startStack === v)}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="px-etikett">Blinds</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {BLIND_VALG.map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!erVert}
                        aria-pressed={status.innstillinger.litenBlind === v}
                        onClick={() => oppdaterInnstillinger({ litenBlind: v })}
                        className={valgKnapp(status.innstillinger.litenBlind === v)}
                      >
                        {v}/{v * 2}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="px-etikett">Betenkningstid</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {TID_VALG.map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!erVert}
                        aria-pressed={status.innstillinger.tidSek === v}
                        onClick={() => oppdaterInnstillinger({ tidSek: v })}
                        className={valgKnapp(status.innstillinger.tidSek === v)}
                      >
                        {v === 0 ? "Av" : `${v} s`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2">
                {erVert ? (
                  <button
                    type="button"
                    disabled={opptatt || status.spillere.length < POKER_MIN}
                    onClick={() => void startHandSomVert()}
                    className="px-knapp px-knapp-rosa w-full"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    Start bordet
                  </button>
                ) : null}
                <p className="text-[13px] leading-5 text-[#a5b4e8]">
                  {erVert
                    ? status.spillere.length < POKER_MIN
                      ? "Venter på minst én spiller til …"
                      : "Klar til å dele ut første hånd!"
                    : `Venter på at ${vert?.navn || "verten"} starter bordet …`}
                </p>
              </div>
            </section>

            {/* Name and figure */}
            <section className="px-panel px-hopp-inn p-4">
              <h2 className="px-skrift text-[20px] leading-none font-bold text-white">Din spiller ved bordet</h2>
              <label className="px-etikett mt-4 block" htmlFor="poker-navn">
                Navn
              </label>
              <input
                id="poker-navn"
                value={navn}
                onChange={(e) => settNavnOgLagre(e.target.value)}
                maxLength={NAVN_MAKS}
                autoComplete="nickname"
                placeholder="Ditt navn"
                className="px-felt mt-1.5 h-[46px] w-full px-3"
              />
              <div className="mt-4 border-t-[3px] border-dotted border-[#1d2757] pt-3">
                <p className="px-etikett mb-2">Pikselfigur</p>
                <FigurVelger figur={figur} settFigur={settFigurOgLagre} />
              </div>
            </section>
          </div>
        </>
      ) : (
        /* ---- THE TABLE ---- */
        <div className={`flex flex-col gap-3 ${megSpiller ? "xl:grid xl:grid-cols-[minmax(0,1fr)_420px] xl:items-start" : ""}`}>
          <div className="flex min-w-0 flex-col gap-3">
            {/* Phones: the other players in a row above the felt. */}
            <div className="flex flex-wrap items-stretch justify-center gap-1.5 gap-y-3.5 md:hidden">
              {motstandere.map(({ spiller, origIdx }) => (
                <div key={spiller.id} className="contents">
                  {renderSete(spiller, origIdx, true)}
                </div>
              ))}
            </div>

            <div className="relative md:h-[440px]">
              {/* Wider screens: the other players round the rail. */}
              <div className="hidden md:block">
                {motstandere.map(({ spiller, origIdx }, k) => {
                  const pos = posisjoner[k] ?? { x: 50, y: 14 }
                  return (
                    <div key={spiller.id} className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                      {renderSete(spiller, origIdx)}
                    </div>
                  )
                })}
              </div>

              {/* The felt: a stepped pixel stadium, cyan frame, navy rail and a gold line round green baize. */}
              <div className="relative min-h-[270px] [filter:drop-shadow(0_0_14px_rgb(56_232_255/0.22))] md:absolute md:inset-x-[8%] md:top-[60px] md:bottom-[16px] md:min-h-0">
                {BORD_LAG.map((lag) => (
                  <div key={lag.klasse} className={`poker-lag ${lag.klasse}`} style={lag.stil} aria-hidden="true" />
                ))}

                <div className="relative z-[1] flex h-full min-h-[270px] flex-col items-center justify-center px-5 py-6 md:min-h-0 md:px-24 md:pt-16 md:pb-8">
                  <div className="flex items-center gap-2 border-2 border-[#facc15]/70 bg-[#050a1f]/85 px-3 py-1 shadow-[0_3px_0_rgb(0_0_0/0.35)]">
                    <Coins className="h-4 w-4 text-[#facc15]" aria-hidden="true" />
                    <span className="px-etikett !text-[#fde68a]">Pott</span>
                    <span className="px-tall text-[20px] leading-none font-bold text-[#facc15]">{status.pott.toLocaleString("nb-NO")}</span>
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-1.5 sm:gap-2">
                    {Array.from({ length: 5 }, (_, i) => {
                      const c = status.bord[i]
                      if (c === undefined) return <div key={`tom-${i}`} className="poker-spor h-[74px] w-[52px] sm:h-[86px] sm:w-[60px]" />
                      const erVinnerKort = vinnerKortSett.has(c)
                      return <SpilleKort key={c} kort={c} storrelse="md" fremhev={erVinnerKort} dempet={vinnerKortSett.size > 0 && !erVinnerKort} />
                    })}
                  </div>

                  <p className="mt-3 max-w-md bg-[#04150d]/55 px-2.5 py-1 text-center text-[14px] leading-snug font-semibold text-white" aria-live="polite">
                    {status.melding || `Hånd #${status.runde}`}
                  </p>

                  {status.fase === "oppgjor" ? (
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                      {kanViseKort ? (
                        <button type="button" onClick={sendVisKort} className="px-knapp px-knapp-mork px-knapp-liten">
                          <Sparkles className="h-4 w-4 text-[#facc15]" aria-hidden="true" />
                          Vis kortene
                        </button>
                      ) : null}
                      {kanRebuy ? (
                        <button type="button" onClick={sendRebuy} className="px-knapp px-knapp-gul px-knapp-liten">
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          Rebuy (+{status.innstillinger.startStack.toLocaleString("nb-NO")})
                        </button>
                      ) : null}
                      {vinnerAvBordet ? (
                        <span className="px-merke px-hopp-inn bg-[#facc15] !px-3.5 !py-2 !text-[17px] normal-case shadow-[0_0_18px_rgb(250_204_21/0.55)]">
                          🏆 {vinnerAvBordet.navn} vant bordet!
                        </span>
                      ) : erVert ? (
                        <button
                          type="button"
                          disabled={opptatt || medSjetongerAntall < POKER_MIN}
                          onClick={() => void startHandSomVert()}
                          className="px-knapp px-knapp-liten"
                        >
                          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                          Neste hånd
                        </button>
                      ) : (
                        <span className="px-etikett px-blink bg-[#04150d]/55 px-2 py-1 !text-[#d1fae5]">Venter på neste hånd …</span>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* ---- MY SEAT, HOLE CARDS AND BETTING ---- */}
          {megSpiller ? (
            <section ref={handlingerRef} className={`px-panel relative scroll-mb-2 p-3 sm:p-4 ${erMinTur ? "px-panel-gull" : vinnerKart.has(megSpiller.id) ? "px-panel-gull bg-[#2a2410]" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="relative h-14 w-12 shrink-0">
                    <PokerFigur
                      figur={megSpiller.figur}
                      sete={Math.max(0, megIdx)}
                      stemning={vinnerKart.has(megSpiller.id) ? "glad" : megSpiller.foldet ? "lei" : "vanlig"}
                      sover={megSpiller.foldet}
                      className="h-14 w-12"
                    />
                    {meg && reaksjoner[meg] && reaksjoner[meg].utloper > naMs ? (
                      <span className="px-hopp-inn pointer-events-none absolute -top-3 -right-3 border-2 border-[#070a17] bg-white px-1.5 py-0.5 text-[15px] leading-none shadow-[0_2px_0_#050817]">
                        {reaksjoner[meg].tekst}
                      </span>
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[16px] font-semibold text-white">{megSpiller.navn}</span>
                      {rolleMerker(megIdx)}
                      {erMinTur ? (
                        <span className={`px-merke ${snart ? "bg-[#ff4d5e] text-[#1f0509]" : "bg-[#facc15]"}`} aria-live="polite">
                          Din tur{turIgjenSek !== null ? ` · ${turIgjenSek} s` : ""}
                        </span>
                      ) : null}
                    </div>
                    <p className="px-tall mt-0.5 flex items-center gap-1.5 text-[16px] font-bold text-[#facc15]">
                      <Coins className="h-4 w-4" aria-hidden="true" />
                      {megSpiller.stack.toLocaleString("nb-NO")}
                      {megSpiller.gateInnsats > 0 ? <span className="text-[13px] font-normal text-[#a5b4e8]">(inne: {megSpiller.gateInnsats})</span> : null}
                    </p>
                    {minHandNavn ? <p className="mt-0.5 text-[13px] font-semibold text-[#a3e635]">{minHandNavn}</p> : null}
                  </div>
                </div>

                {/* My two hole cards, and the hide toggle for when everyone sits in the same room. */}
                <div className="flex items-center gap-2.5">
                  {harEgneKort && mineKort ? (
                    <div className="flex flex-col items-center">
                      <div
                        onPointerDown={() => skjulKortModus && setKikker(true)}
                        onPointerUp={() => setKikker(false)}
                        onPointerLeave={() => setKikker(false)}
                        className="flex cursor-pointer touch-none items-center gap-1.5 select-none"
                      >
                        <SpilleKort kort={mineKort.kort[0]} skjult={skjulKortModus && !kikker} storrelse="lg" fremhev={vinnerKortSett.has(mineKort.kort[0])} dempet={megSpiller.foldet} />
                        <SpilleKort kort={mineKort.kort[1]} skjult={skjulKortModus && !kikker} storrelse="lg" fremhev={vinnerKortSett.has(mineKort.kort[1])} dempet={megSpiller.foldet} />
                      </div>
                      {skjulKortModus ? <p className="mt-1 text-[11px] text-[#a5b4e8]">Hold inne for å kikke</p> : null}
                    </div>
                  ) : (
                    <span className="max-w-[220px] text-[13px] leading-5 text-[#a5b4e8]">
                      {megSpiller.stack === 0 ? kanRebuy ? "Tom for sjetonger – ta en rebuy etter hånden (én per spiller)" : "Tom for sjetonger – du er ute. Følg resten av bordet." : "Venter på neste hånd …"}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setSkjulKortModus((v) => !v)}
                    title={skjulKortModus ? "Vis kortene hele tiden" : "Skjul kortene til du holder på dem (fint i samme stue)"}
                    aria-pressed={skjulKortModus}
                    className={`px-knapp px-knapp-liten !px-2 ${skjulKortModus ? "px-knapp-gul" : "px-knapp-mork"}`}
                    aria-label={skjulKortModus ? "Vis kortene automatisk" : "Hold for å kikke på kortene"}
                  >
                    {skjulKortModus ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* The actions on my turn: sticky at the bottom of the screen. */}
              {erMinTur && grenser ? (
                <div
                  className="sticky bottom-0 z-20 -mx-3 mt-3 flex flex-col gap-2.5 border-t-[3px] border-[#facc15]/60 bg-[#070b22]/95 px-3 pt-3 pb-3 backdrop-blur sm:-mx-4 sm:px-4"
                >
                  {/* My hole cards, small, so the sticky panel never hides what I hold while I choose. */}
                  {(harEgneKort && mineKort) || (turIgjenSek !== null && tidSek > 0) ? (
                    <div className="flex items-center gap-2.5">
                      {harEgneKort && mineKort ? (
                        <div className="flex shrink-0 gap-1" aria-label="Kortene dine">
                          <SpilleKort kort={mineKort.kort[0]} skjult={skjulKortModus && !kikker} storrelse="sm" />
                          <SpilleKort kort={mineKort.kort[1]} skjult={skjulKortModus && !kikker} storrelse="sm" />
                        </div>
                      ) : null}
                      {turIgjenSek !== null && tidSek > 0 ? (
                        <>
                      <div className="poker-klokke flex-1" style={{ "--blokker": 15 } as CSSProperties} data-snart={snart ? "" : undefined} aria-hidden="true">
                        {Array.from({ length: 15 }, (_, i) => (
                          <span key={i} data-pa={i < Math.ceil((turIgjenSek / tidSek) * 15) ? "" : undefined} />
                        ))}
                      </div>
                      <span className={`px-tall w-9 text-right text-[15px] font-bold ${snart ? "text-[#ff4d5e]" : "text-white"}`}>{turIgjenSek} s</span>
                        </>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-3 gap-2">
                    <button type="button" onClick={() => sendHandling({ type: "fold" })} className="px-knapp poker-handling poker-fold">
                      <span className="poker-handling-navn">
                        <X className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" />
                        Fold
                      </span>
                      <span className="poker-handling-hint">
                        kast kortene<span className="max-md:hidden"> · F</span>
                      </span>
                    </button>

                    <button type="button" onClick={() => sendHandling(grenser.kanPass ? { type: "check" } : { type: "call" })} className="px-knapp poker-handling poker-call">
                      <span className="poker-handling-navn">
                        {grenser.kanPass ? <Check className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" /> : <Equal className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" />}
                        {grenser.kanPass ? "Check" : `Call ${grenser.aSyne.toLocaleString("nb-NO")}`}
                      </span>
                      <span className="poker-handling-hint">
                        {grenser.kanPass ? "stå over" : "følg innsatsen"}
                        <span className="max-md:hidden"> · C</span>
                      </span>
                    </button>

                    {grenser.kanHoyne ? (
                      <button type="button" onClick={() => sendHandling({ type: "raise", til: effektivHoyn })} className="px-knapp poker-handling poker-raise">
                        <span className="poker-handling-navn">
                          <ChevronsUp className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" />
                          {effektivHoyn === grenser.maksTil
                            ? `All-in ${effektivHoyn.toLocaleString("nb-NO")}`
                            : `${status.hoyesteInnsats === 0 ? "Bet" : "Raise"} ${effektivHoyn.toLocaleString("nb-NO")}`}
                        </span>
                        <span className="poker-handling-hint">{status.hoyesteInnsats === 0 ? "by først" : "øk innsatsen"}</span>
                      </button>
                    ) : (
                      <div className="flex min-h-[76px] items-center justify-center border-2 border-dashed border-[#263370] px-2 text-center text-[13px] text-[#a5b4e8]">Kan ikke raise</div>
                    )}
                  </div>

                  {/* Bet sizing: type an amount, step with − / +, quick sizes, or drag. */}
                  {grenser.kanHoyne && grenser.minHøyTil < grenser.maksTil ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-etikett w-[58px] shrink-0">{status.hoyesteInnsats === 0 ? "Bet" : "Raise til"}</span>
                        <button
                          type="button"
                          onClick={() => velgHoyn(effektivHoyn - hoynSteg)}
                          disabled={effektivHoyn <= grenser.minHøyTil}
                          aria-label="Mindre"
                          className="px-knapp px-knapp-mork h-11 w-11 shrink-0 !p-0 text-[22px]"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={grenser.minHøyTil}
                          max={grenser.maksTil}
                          step={hoynSteg}
                          value={hoynUtkast ?? String(effektivHoyn)}
                          onChange={(e) => {
                            setHoynUtkast(e.target.value)
                            const n = Number(e.target.value)
                            if (Number.isFinite(n) && n > 0) setHoynTil(Math.round(n))
                          }}
                          onBlur={() => setHoynUtkast(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault()
                              setHoynUtkast(null)
                              sendHandling({ type: "raise", til: effektivHoyn })
                            }
                          }}
                          aria-label="Beløp"
                          className="px-felt poker-tall-felt h-11 min-w-0 flex-1 px-2 text-center font-[family-name:var(--font-etikett)] !text-[20px] !font-bold text-[#facc15] tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => velgHoyn(effektivHoyn + hoynSteg)}
                          disabled={effektivHoyn >= grenser.maksTil}
                          aria-label="Mer"
                          className="px-knapp px-knapp-mork h-11 w-11 shrink-0 !p-0 text-[22px]"
                        >
                          +
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[
                          { navn: "Min", verdi: grenser.minHøyTil },
                          { navn: "½ pott", verdi: Math.max(grenser.minHøyTil, Math.min(grenser.maksTil, status.hoyesteInnsats + Math.round(status.pott / 2))) },
                          { navn: "Pott", verdi: Math.max(grenser.minHøyTil, Math.min(grenser.maksTil, status.hoyesteInnsats + status.pott)) },
                          { navn: "All-in", verdi: grenser.maksTil },
                        ].map((k) => (
                          <button
                            key={k.navn}
                            type="button"
                            onClick={() => velgHoyn(k.verdi)}
                            aria-pressed={effektivHoyn === k.verdi}
                            className={`px-knapp px-knapp-liten !min-h-[36px] !px-1 ${effektivHoyn === k.verdi ? "px-knapp-gul" : "px-knapp-mork"}`}
                          >
                            {k.navn}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={grenser.minHøyTil}
                        max={grenser.maksTil}
                        step={Math.max(1, status.innstillinger.litenBlind)}
                        value={effektivHoyn}
                        onChange={(e) => velgHoyn(Number(e.target.value))}
                        aria-label="Velg innsats"
                        className="poker-glider"
                        style={{ "--fyll": `${((effektivHoyn - grenser.minHøyTil) / Math.max(1, grenser.maksTil - grenser.minHøyTil)) * 100}%` } as CSSProperties}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Quick table emotes */}
              <div className="mt-3 flex items-center justify-between gap-2 border-t-[3px] border-dotted border-[#1d2757] pt-2.5">
                <span className="px-etikett">Reaksjoner</span>
                <div className="flex items-center gap-1">
                  {REAKSJONER.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => sendReaksjon(r)}
                      className="px-knapp px-knapp-mork px-knapp-liten !min-h-[34px] !px-2 text-[16px]"
                      aria-label={`Send ${r}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  )
}
