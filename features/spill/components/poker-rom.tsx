"use client"

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js"
import { Check, Coins, Copy, Crown, Eye, EyeOff, Play, Receipt, RotateCcw, Sparkles, Users } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { lagreFigur, lesLagretFigur, STANDARD_FIGUR, tilfeldigFigur, type Figur as FigurValg } from "../lib/duell/figur"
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

/** Desktop seat coordinates (percentages around the oval felt) for 1..7 opponents clockwise from left. */
function motstanderPlasser(antall: number): { x: number; y: number }[] {
  switch (antall) {
    case 1:
      return [{ x: 50, y: 8 }]
    case 2:
      return [
        { x: 24, y: 12 },
        { x: 76, y: 12 },
      ]
    case 3:
      return [
        { x: 12, y: 46 },
        { x: 50, y: 8 },
        { x: 88, y: 46 },
      ]
    case 4:
      return [
        { x: 11, y: 50 },
        { x: 28, y: 9 },
        { x: 72, y: 9 },
        { x: 89, y: 50 },
      ]
    case 5:
      return [
        { x: 10, y: 56 },
        { x: 20, y: 14 },
        { x: 50, y: 7 },
        { x: 80, y: 14 },
        { x: 90, y: 56 },
      ]
    case 6:
      return [
        { x: 10, y: 58 },
        { x: 14, y: 20 },
        { x: 37, y: 7 },
        { x: 63, y: 7 },
        { x: 86, y: 20 },
        { x: 90, y: 58 },
      ]
    default:
      return [
        { x: 9, y: 62 },
        { x: 10, y: 27 },
        { x: 28, y: 8 },
        { x: 50, y: 6 },
        { x: 72, y: 8 },
        { x: 90, y: 27 },
        { x: 91, y: 62 },
      ]
  }
}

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
  const handlingerRef = useRef<HTMLDivElement | null>(null)
  // A new turn starts from the minimum, and the buttons scroll into view if they are below the screen (laptops).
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

  const renderSete = (spiller: PokerSpiller, origIdx: number, kompakt = false) => {
    const erTur = status.turIdx === origIdx && status.fase !== "lobby" && status.fase !== "oppgjor"
    const vinner = vinnerKart.get(spiller.id)
    const avslort = avslortKart.get(spiller.id)
    const roller = seteRoller(status, origIdx)
    const reaksjon = reaksjoner[spiller.id] && reaksjoner[spiller.id].utloper > naMs ? reaksjoner[spiller.id].tekst : null
    const stemning: Stemning = vinner ? "glad" : spiller.foldet || spiller.stack === 0 ? "lei" : "vanlig"
    const visSkjulte = spiller.iHand && !spiller.foldet && status.fase !== "lobby" && !avslort

    return (
      <div
        className={`relative flex flex-col items-center rounded-2xl border px-2.5 py-2 backdrop-blur-sm transition ${
          vinner
            ? "border-amber-400/80 bg-amber-500/15 shadow-[0_0_24px_rgba(251,191,36,0.28)]"
            : erTur
              ? "border-amber-300/80 bg-[#1a2220]/95 shadow-[0_0_20px_rgba(251,191,36,0.22)]"
              : spiller.foldet
                ? "border-white/[0.06] bg-[#141716]/75 opacity-60"
                : "border-white/10 bg-[#171c1b]/90"
        } ${kompakt ? "min-w-[110px]" : "w-[138px] sm:w-[152px]"}`}
      >
        {reaksjon ? (
          <span className="pointer-events-none absolute -top-5 right-1 rounded-full border border-white/15 bg-neutral-900 px-2 py-0.5 text-sm shadow-lg">
            {reaksjon}
          </span>
        ) : null}

        <div className="flex w-full items-center gap-1.5">
          <div className="relative h-11 w-10 shrink-0">
            <PokerFigur figur={spiller.figur} sete={origIdx} stemning={stemning} sover={spiller.foldet} className="h-11 w-10" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <p className="truncate text-xs font-semibold text-neutral-100">{spiller.navn}</p>
              {roller.map((r) => (
                <span
                  key={r}
                  className={`shrink-0 rounded-full px-1.5 py-0.2 font-mono text-[9px] font-bold ${
                    r === "D" ? "bg-amber-400 text-neutral-950" : "bg-white/10 text-neutral-300"
                  }`}
                >
                  {r}
                </span>
              ))}
            </div>
            <p className="mt-0.5 flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-amber-300">
              <Coins className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
              {spiller.stack.toLocaleString("nb-NO")}
            </p>
          </div>
        </div>

        {/* Opponent cards (face-down during hand, face-up on showdown/reveal) */}
        {avslort ? (
          <div className="mt-1.5 flex items-center gap-1">
            <SpilleKort kort={avslort.kort[0]} storrelse="sm" fremhev={vinnerKortSett.has(avslort.kort[0])} dempet={vinnerKortSett.size > 0 && !vinnerKortSett.has(avslort.kort[0])} />
            <SpilleKort kort={avslort.kort[1]} storrelse="sm" fremhev={vinnerKortSett.has(avslort.kort[1])} dempet={vinnerKortSett.size > 0 && !vinnerKortSett.has(avslort.kort[1])} />
          </div>
        ) : visSkjulte ? (
          <div className="mt-1.5 flex items-center gap-1">
            <SpilleKort skjult storrelse="xs" />
            <SpilleKort skjult storrelse="xs" />
          </div>
        ) : null}

        {/* Action / bet / winner pill */}
        {vinner ? (
          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-bold text-neutral-950">
            +{vinner.gevinst.toLocaleString("nb-NO")}
          </span>
        ) : spiller.sisteHandling ? (
          <span
            className={`mt-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
              spiller.allIn
                ? "bg-rose-500/25 text-rose-200"
                : spiller.foldet
                  ? "bg-white/[0.06] text-neutral-400"
                  : "bg-emerald-500/20 text-emerald-200"
            }`}
          >
            {spiller.sisteHandling}
          </span>
        ) : null}

        {erTur && turIgjenSek !== null ? (
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-amber-400 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.round((turIgjenSek / Math.max(1, status.innstillinger.tidSek)) * 100))}%` }}
            />
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 pb-10">
      {/* Compact top bar: room code, blinds, ledger button */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#1b1f1e] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-400">Bord</span>
            <span className="font-mono text-base font-bold tracking-[0.18em] text-amber-300">{kode}</span>
          </div>
          <button
            type="button"
            onClick={kopierLenke}
            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-medium text-neutral-200 transition hover:border-white/25 hover:text-white"
          >
            {kopiert ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {kopiert ? "Kopiert!" : "Inviter"}
          </button>
          <span className="hidden font-mono text-[11px] text-neutral-400 sm:inline">
            Blinds {status.innstillinger.litenBlind}/{status.innstillinger.litenBlind * 2}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-neutral-400">
            <Users className="h-3.5 w-3.5" />
            {ordnetTilstede.length}/{POKER_MAKS}
          </span>
          <button
            type="button"
            onClick={() => setVisRegnskap((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 text-xs font-medium text-neutral-200 transition hover:border-amber-400/40 hover:text-white"
          >
            <Receipt className="h-3.5 w-3.5 text-amber-300" />
            <span>Regnskap</span>
          </button>
        </div>
      </div>

      {feil ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">{feil}</p>
      ) : null}

      {/* Ledger modal / expandable panel ("Kveldens regnskap") */}
      {visRegnskap ? (
        <section className="rounded-2xl border border-amber-400/25 bg-[#1b1f1e] p-4 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-neutral-100">Kveldens regnskap</h2>
              <p className="text-[11px] text-neutral-400">Netto sjetonger etter startstack og rebuy. Maks én rebuy per spiller. Ingen betaling i appen.</p>
            </div>
            <button
              type="button"
              onClick={() => setVisRegnskap(false)}
              className="rounded-full px-2.5 py-1 text-xs text-neutral-400 hover:bg-white/[0.06] hover:text-white"
            >
              Lukk
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-500">
                  <th className="py-2 pr-3">Spiller</th>
                  <th className="px-2 py-2 text-right">Stack</th>
                  <th className="px-2 py-2 text-right">Innkjøp</th>
                  <th className="py-2 pl-2 text-right">Netto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {regnskapRader.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-medium text-neutral-100">
                      {r.navn}
                      {r.id === meg ? <span className="ml-1 text-neutral-400">(deg)</span> : null}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-neutral-200">{r.stack.toLocaleString("nb-NO")}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-neutral-400">{r.innkjop.toLocaleString("nb-NO")}</td>
                    <td
                      className={`py-2 pl-2 text-right font-mono font-semibold tabular-nums ${
                        r.netto > 0 ? "text-emerald-400" : r.netto < 0 ? "text-rose-400" : "text-neutral-300"
                      }`}
                    >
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
        <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="rounded-3xl border border-white/[0.08] bg-[#1b1f1e] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-neutral-50">Rundt bordet</h2>
              <span className="font-mono text-xs text-neutral-400">
                {tilkobling === "kobler" ? "Kobler til …" : `${status.spillere.length} / ${POKER_MAKS} spillere`}
              </span>
            </div>

            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {status.spillere.map((s, idx) => (
                <li
                  key={s.id}
                  className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2 ${
                    s.id === meg ? "border-emerald-400/40 bg-emerald-500/10" : "border-white/[0.07] bg-white/[0.03]"
                  }`}
                >
                  <PokerFigur figur={s.figur} sete={idx} className="h-11 w-10 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">
                      {s.navn}
                      {s.id === meg ? <span className="text-neutral-400"> (deg)</span> : null}
                    </p>
                    <p className="font-mono text-[11px] text-amber-300">{s.stack.toLocaleString("nb-NO")} sjetonger</p>
                  </div>
                  {vert?.id === s.id ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                      <Crown className="h-3 w-3" />
                      Vert
                    </span>
                  ) : null}
                </li>
              ))}
              {status.spillere.length < POKER_MIN ? (
                <li className="flex items-center justify-center rounded-2xl border border-dashed border-white/15 px-3 py-4 text-xs text-neutral-400 sm:col-span-2">
                  Send bordkoden <span className="mx-1 font-mono font-bold text-amber-300">{kode}</span> eller invitasjonslenken til en venn for å starte.
                </li>
              ) : null}
            </ul>

            {/* Table settings */}
            <div className="mt-5 grid gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">Startstack</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {START_STACK_VALG.map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={!erVert}
                      onClick={() => oppdaterInnstillinger({ startStack: v })}
                      className={`rounded-full px-2.5 py-1 font-mono text-[11px] transition ${
                        status.innstillinger.startStack === v
                          ? "bg-emerald-500 font-semibold text-neutral-950"
                          : "bg-white/[0.05] text-neutral-300 hover:bg-white/10 disabled:opacity-60"
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">Blinds</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {BLIND_VALG.map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={!erVert}
                      onClick={() => oppdaterInnstillinger({ litenBlind: v })}
                      className={`rounded-full px-2.5 py-1 font-mono text-[11px] transition ${
                        status.innstillinger.litenBlind === v
                          ? "bg-emerald-500 font-semibold text-neutral-950"
                          : "bg-white/[0.05] text-neutral-300 hover:bg-white/10 disabled:opacity-60"
                      }`}
                    >
                      {v}/{v * 2}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">Betenkningstid</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {TID_VALG.map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={!erVert}
                      onClick={() => oppdaterInnstillinger({ tidSek: v })}
                      className={`rounded-full px-2.5 py-1 font-mono text-[11px] transition ${
                        status.innstillinger.tidSek === v
                          ? "bg-emerald-500 font-semibold text-neutral-950"
                          : "bg-white/[0.05] text-neutral-300 hover:bg-white/10 disabled:opacity-60"
                      }`}
                    >
                      {v === 0 ? "Av" : `${v} s`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-neutral-400">
                {erVert
                  ? status.spillere.length < POKER_MIN
                    ? "Venter på minst én spiller til …"
                    : "Klar til å dele ut første hånd!"
                  : `Venter på at ${vert?.navn || "verten"} starter bordet …`}
              </p>
              {erVert ? (
                <button
                  type="button"
                  disabled={opptatt || status.spillere.length < POKER_MIN}
                  onClick={() => void startHandSomVert()}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-emerald-500 px-6 text-sm font-semibold text-neutral-950 shadow-lg transition hover:bg-emerald-400 disabled:opacity-40"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Start bordet</span>
                </button>
              ) : null}
            </div>
          </section>

          {/* Character & name customizer */}
          <section className="rounded-3xl border border-white/[0.08] bg-[#1b1f1e] p-5">
            <h2 className="text-sm font-semibold text-neutral-100">Din spiller ved bordet</h2>
            <div className="mt-3">
              <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400" htmlFor="poker-navn">
                Navn
              </label>
              <input
                id="poker-navn"
                value={navn}
                onChange={(e) => settNavnOgLagre(e.target.value)}
                maxLength={NAVN_MAKS}
                placeholder="Ditt navn"
                className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#121514] px-3 text-sm text-white outline-none focus:border-emerald-400"
              />
            </div>
            <div className="mt-4">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-400">Piksel-karakter</p>
              <FigurVelger figur={figur} settFigur={settFigurOgLagre} />
            </div>
          </section>
        </div>
      ) : (
        /* ---- ACTIVE POKER TABLE ---- */
        <div className="flex flex-col gap-3">
          {/* Mobile opponent row (< md) */}
          <div className="flex flex-wrap items-stretch justify-center gap-2 md:hidden">
            {motstandere.map(({ spiller, origIdx }) => (
              <div key={spiller.id}>{renderSete(spiller, origIdx, true)}</div>
            ))}
          </div>

          {/* Oval felt table */}
          <div className="relative mx-auto w-full max-w-4xl md:px-14 md:py-16">
            {/* Desktop positioned opponents around the rail */}
            <div className="pointer-events-none hidden md:block">
              {motstandere.map(({ spiller, origIdx }, k) => {
                const pos = posisjoner[k] ?? { x: 50, y: 10 }
                return (
                  <div
                    key={spiller.id}
                    className="pointer-events-auto absolute z-10 -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  >
                    {renderSete(spiller, origIdx)}
                  </div>
                )
              })}
            </div>

            {/* Emerald felt oval */}
            <div className="relative flex min-h-[250px] flex-col items-center justify-center rounded-[44px] border-[10px] border-[#261c15] bg-[radial-gradient(ellipse_at_center,#14533e_0%,#0c382a_62%,#07251c_100%)] px-4 py-7 shadow-[inset_0_0_50px_rgba(0,0,0,0.55),0_18px_40px_rgba(0,0,0,0.45)] ring-1 ring-amber-300/20 sm:min-h-[310px] sm:rounded-[140px]">
              {/* Inner stitched gold felt line */}
              <div className="pointer-events-none absolute inset-3 rounded-[34px] border border-amber-200/15 sm:inset-4 sm:rounded-[126px]" />

              {/* Pot pill */}
              <div className="relative z-[1] flex items-center gap-2 rounded-full border border-amber-300/30 bg-black/45 px-4 py-1.5 shadow-inner">
                <Coins className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-[0.14em] text-amber-200/80">Pott</span>
                <span className="font-mono text-base font-bold tabular-nums text-amber-300">{status.pott.toLocaleString("nb-NO")}</span>
              </div>

              {/* 5 Community Card Slots */}
              <div className="relative z-[1] mt-4 flex items-center justify-center gap-1.5 sm:gap-2.5">
                {Array.from({ length: 5 }, (_, i) => {
                  const c = status.bord[i]
                  if (c === undefined) {
                    return (
                      <div
                        key={`tom-${i}`}
                        className="h-[74px] w-[52px] rounded-xl border border-dashed border-white/15 bg-black/15 sm:h-[86px] sm:w-[60px]"
                      />
                    )
                  }
                  const erVinnerKort = vinnerKortSett.has(c)
                  return (
                    <SpilleKort
                      key={c}
                      kort={c}
                      storrelse="md"
                      fremhev={erVinnerKort}
                      dempet={vinnerKortSett.size > 0 && !erVinnerKort}
                    />
                  )
                })}
              </div>

              {/* Table status headline */}
              <p className="relative z-[1] mt-4 max-w-md text-center text-xs font-medium text-emerald-100/90 sm:text-sm">
                {status.melding || `Hånd #${status.runde}`}
              </p>

              {/* Next hand / showdown controls on the felt */}
              {status.fase === "oppgjor" ? (
                <div className="relative z-[1] mt-3 flex flex-wrap items-center justify-center gap-2">
                  {kanViseKort ? (
                    <button
                      type="button"
                      onClick={sendVisKort}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-3.5 text-xs font-medium text-white transition hover:border-amber-300/60"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      <span>Vis kortene</span>
                    </button>
                  ) : null}
                  {kanRebuy ? (
                    <button
                      type="button"
                      onClick={sendRebuy}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-400 px-4 text-xs font-semibold text-neutral-950 transition hover:bg-amber-300"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Rebuy (+{status.innstillinger.startStack.toLocaleString("nb-NO")})</span>
                    </button>
                  ) : null}
                  {bordetErAvgjort(status) ? (
                    <span className="rounded-full bg-amber-400/20 px-3 py-1.5 text-xs font-semibold text-amber-100">
                      🏆 {status.spillere.find((s) => s.stack > 0)?.navn} vant bordet!
                    </span>
                  ) : erVert ? (
                    <button
                      type="button"
                      disabled={opptatt || medSjetongerAntall < POKER_MIN}
                      onClick={() => void startHandSomVert()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-400 px-5 text-xs font-semibold text-neutral-950 shadow transition hover:bg-emerald-300 disabled:opacity-40"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Neste hånd</span>
                    </button>
                  ) : (
                    <span className="rounded-full bg-black/35 px-3 py-1.5 text-[11px] text-emerald-100/75">
                      Venter på neste hånd …
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {/* ---- MY SEAT + HOLE CARDS + BETTING CONTROLS ---- */}
          {megSpiller ? (
            <section
              className={`rounded-3xl border p-4 transition ${
                erMinTur
                  ? "border-amber-400/75 bg-gradient-to-b from-amber-500/[0.12] to-[#191d1c] shadow-[0_0_28px_rgba(251,191,36,0.14)]"
                  : "border-white/[0.08] bg-[#191d1c]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                {/* My pixel character, name, stack & badges */}
                <div className="flex items-center gap-3">
                  <div className="relative h-14 w-12 shrink-0">
                    <PokerFigur
                      figur={megSpiller.figur}
                      sete={Math.max(0, megIdx)}
                      stemning={vinnerKart.has(megSpiller.id) ? "glad" : megSpiller.foldet ? "lei" : "vanlig"}
                      sover={megSpiller.foldet}
                      className="h-14 w-12"
                    />
                    {meg && reaksjoner[meg] && reaksjoner[meg].utloper > naMs ? (
                      <span className="pointer-events-none absolute -top-3 -right-2 rounded-full border border-white/15 bg-neutral-900 px-1.5 py-0.5 text-sm shadow">
                        {reaksjoner[meg].tekst}
                      </span>
                    ) : null}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-white">{megSpiller.navn}</span>
                      {seteRoller(status, megIdx).map((r) => (
                        <span
                          key={r}
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            r === "D" ? "bg-amber-400 text-neutral-950" : "bg-white/10 text-neutral-300"
                          }`}
                        >
                          {r}
                        </span>
                      ))}
                      {erMinTur ? (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                            turIgjenSek !== null && turIgjenSek <= 10 ? "bg-rose-500/25 text-rose-200" : "bg-amber-400/20 text-amber-200"
                          }`}
                        >
                          Din tur{turIgjenSek !== null ? ` · ${turIgjenSek} s` : ""}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums text-amber-300">
                      <Coins className="h-3.5 w-3.5" />
                      {megSpiller.stack.toLocaleString("nb-NO")}
                      {megSpiller.gateInnsats > 0 ? (
                        <span className="font-normal text-neutral-400">(inne: {megSpiller.gateInnsats})</span>
                      ) : null}
                    </p>
                    {minHandNavn ? <p className="mt-0.5 text-xs font-medium text-emerald-300">{minHandNavn}</p> : null}
                  </div>
                </div>

                {/* My 2 hole cards + optional privacy "Hold for å kikke" */}
                <div className="flex items-center gap-3">
                  {harEgneKort && mineKort ? (
                    <div
                      onPointerDown={() => skjulKortModus && setKikker(true)}
                      onPointerUp={() => setKikker(false)}
                      onPointerLeave={() => setKikker(false)}
                      className="flex cursor-pointer select-none items-center gap-1.5"
                    >
                      <SpilleKort
                        kort={mineKort.kort[0]}
                        skjult={skjulKortModus && !kikker}
                        storrelse="lg"
                        fremhev={vinnerKortSett.has(mineKort.kort[0])}
                        dempet={megSpiller.foldet}
                      />
                      <SpilleKort
                        kort={mineKort.kort[1]}
                        skjult={skjulKortModus && !kikker}
                        storrelse="lg"
                        fremhev={vinnerKortSett.has(mineKort.kort[1])}
                        dempet={megSpiller.foldet}
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-neutral-500">
                      {megSpiller.stack === 0 ? kanRebuy ? "Tom for sjetonger – ta en rebuy etter hånden (én per spiller)" : "Tom for sjetonger – du er ute. Følg resten av bordet." : "Venter på neste hånd …"}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setSkjulKortModus((v) => !v)}
                    title={skjulKortModus ? "Vis kortene hele tiden" : "Skjul kortene til du holder på dem (fint i samme stue)"}
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
                      skjulKortModus
                        ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                        : "border-white/10 bg-white/[0.04] text-neutral-400 hover:text-white"
                    }`}
                    aria-label={skjulKortModus ? "Vis kortene automatisk" : "Hold for å kikke på kortene"}
                  >
                    {skjulKortModus ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Action buttons when it's our turn */}
              {erMinTur && grenser ? (
                <div
                  ref={handlingerRef}
                  className="sticky bottom-0 z-20 -mx-2 mt-4 flex flex-col gap-3 rounded-2xl border-t border-white/[0.08] bg-[#141210]/95 px-2 pt-4 pb-3 backdrop-blur"
                >
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => sendHandling({ type: "fold" })}
                      className="flex h-16 flex-col items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/20 px-2 text-rose-100 transition hover:bg-rose-500/30"
                    >
                      <span className="text-lg leading-tight font-bold">Fold</span>
                      <span className="text-[11px] leading-tight opacity-75">kast kortene</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => sendHandling(grenser.kanPass ? { type: "check" } : { type: "call" })}
                      className="flex h-16 flex-col items-center justify-center rounded-2xl border border-emerald-400/45 bg-emerald-500/25 px-2 text-emerald-50 transition hover:bg-emerald-500/35"
                    >
                      <span className="text-lg leading-tight font-bold">{grenser.kanPass ? "Check" : `Call ${grenser.aSyne.toLocaleString("nb-NO")}`}</span>
                      <span className="text-[11px] leading-tight opacity-75">{grenser.kanPass ? "stå over" : "følg innsatsen"}</span>
                    </button>

                    {grenser.kanHoyne ? (
                      <button
                        type="button"
                        onClick={() => sendHandling({ type: "raise", til: effektivHoyn })}
                        className="flex h-16 flex-col items-center justify-center rounded-2xl bg-amber-400 px-2 text-[#1a1306] shadow transition hover:bg-amber-300"
                      >
                        <span className="text-lg leading-tight font-bold">
                          {effektivHoyn === grenser.maksTil
                            ? `All-in ${effektivHoyn.toLocaleString("nb-NO")}`
                            : `${status.hoyesteInnsats === 0 ? "Bet" : "Raise"} ${effektivHoyn.toLocaleString("nb-NO")}`}
                        </span>
                        <span className="text-[11px] leading-tight opacity-75">{status.hoyesteInnsats === 0 ? "by først" : "øk innsatsen"}</span>
                      </button>
                    ) : (
                      <div className="flex h-16 items-center justify-center rounded-2xl border border-white/10 px-2 text-center text-xs text-neutral-500">Kan ikke raise</div>
                    )}
                  </div>

                  {/* Bet sizing: type an amount, step with − / +, quick sizes, or drag */}
                  {grenser.kanHoyne && grenser.minHøyTil < grenser.maksTil ? (
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 text-xs font-semibold text-neutral-400">{status.hoyesteInnsats === 0 ? "Bet" : "Raise til"}</span>
                        <button
                          type="button"
                          onClick={() => velgHoyn(effektivHoyn - hoynSteg)}
                          disabled={effektivHoyn <= grenser.minHøyTil}
                          aria-label="Mindre"
                          className="h-11 w-11 shrink-0 rounded-xl border border-white/15 bg-white/[0.06] text-xl font-bold text-white transition hover:bg-white/15 disabled:opacity-30"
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
                          className="h-11 min-w-0 flex-1 rounded-xl border border-amber-400/40 bg-black/40 px-3 text-center font-mono text-lg font-bold text-amber-200 tabular-nums outline-none focus:border-amber-300"
                        />
                        <button
                          type="button"
                          onClick={() => velgHoyn(effektivHoyn + hoynSteg)}
                          disabled={effektivHoyn >= grenser.maksTil}
                          aria-label="Mer"
                          className="h-11 w-11 shrink-0 rounded-xl border border-white/15 bg-white/[0.06] text-xl font-bold text-white transition hover:bg-white/15 disabled:opacity-30"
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
                            className={`h-9 rounded-xl border px-2 text-xs font-semibold transition ${
                              effektivHoyn === k.verdi
                                ? "border-amber-400/60 bg-amber-400/20 text-amber-200"
                                : "border-white/10 bg-white/[0.04] text-neutral-300 hover:border-white/25"
                            }`}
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
                        className="h-8 w-full cursor-pointer accent-amber-400"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Quick table emotes */}
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-500">Bordet</span>
                <div className="flex items-center gap-1">
                  {REAKSJONER.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => sendReaksjon(r)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.06] bg-white/[0.03] text-sm transition hover:scale-110 hover:border-white/20"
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
