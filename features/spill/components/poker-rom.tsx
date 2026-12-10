"use client"

import { BookUser, Check, ChevronsUp, Coins, Copy, Crown, Equal, Eye, EyeOff, Lock, LogIn, Play, Receipt, RotateCcw, Send, Sparkles, Users, X } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { figurFarge, lagreFigur, lesLagretFigur, STANDARD_FIGUR, tilfeldigFigur, type Figur as FigurValg } from "../lib/duell/figur"
import { erHeltall, erNyere, erObjekt, erTekst, iRekkefolge, lesTilstede, NAVN_MAKS, rensNavn, type Tilstede } from "../lib/duell/rom"
import { ROLIG_MS, svarForsinkelse, velgVert } from "../lib/duell/tilkobling"
import { lyder } from "../lib/lyd"
import { erBidrag, lagBidrag, lesGateUtstedt, lesHandInnhold, lesPassInnhold, TIDSLAS_MS } from "../lib/poker/bidrag"
import { vurderHand } from "../lib/poker/kort"
import {
  aktiveIHand,
  apneNesteGate,
  autoHandling,
  BLIND_VALG,
  erGateFerdig,
  fullforShowdown,
  handlingsGrenser,
  lesPokerStatus,
  nesteGateEtter,
  POKER_MAKS,
  POKER_MIN,
  bordetErAvgjort,
  handlingEtikett,
  kanKjopeInn,
  rebuySpiller,
  regnskap,
  STANDARD_INNSTILLINGER,
  START_STACK_VALG,
  startNyHand,
  startPokerStatus,
  startShowdown,
  statusMelding,
  synkSpillere,
  TID_VALG,
  turNokkel,
  utforHandling,
  visNavn,
  type AvslortHand,
  type PokerSpiller,
  type PokerStatus,
  type SpillerHandling,
} from "../lib/poker/spill"
import { useVertSynlighet } from "../lib/venne-bord"
import { useSanntidskanal } from "./duell/bruk-sanntidskanal"
import { FigurVelger, Tilkoblingsmerke } from "./duell/duell-ui"
import { PokerFigur } from "./poker-figur"
import { SpilleKort } from "./poker-kort"
import { PokerRegler } from "./poker-regler"
import type { Stemning } from "./stegern-bane"
import "./stegern-bane.css"
import "./poker.css"

const NAVN_NOKKEL = "stegern:duell:navn"
const REAKSJONER = ["👏", "👀", "🔥", "😅", "🃏"] as const
/** A seat (secret, id, when it came) is kept this long on the device, so a closed tab gets its seat back. */
const SETE_GYLDIG_MS = 12 * 3600_000

type LokalIdentitet = { hemmelighet: string; id: string; inn: number }
type MineKort = { handToken: string; kort: [number, number]; bevis: string }
type AvsloringPakke = { runde: number; id: string; kort: [number, number]; bevis: string }
type Gate = "flop" | "turn" | "river"
type Opplasing = { n: number; g: Gate; id: string; sig: string }
type Bidrag = { n: number; c: string }

/** What each client tells the table through presence: the duel fields, plus its bidrag, unlock and seat pass. */
type PokerTilstede = Tilstede & { bidrag: Bidrag | null; las: Opplasing | null; pass: string | null }

const GATER: readonly Gate[] = ["flop", "turn", "river"]

function lesPokerTilstede(x: unknown): PokerTilstede | null {
  const t = lesTilstede(x)
  if (!t || !erObjekt(x)) return null
  const b = x.bidrag
  const l = x.las
  return {
    ...t,
    bidrag: erObjekt(b) && erHeltall(b.n, 1, 100_000) && erBidrag(b.c) ? { n: b.n, c: b.c } : null,
    las:
      erObjekt(l) && erHeltall(l.n, 1, 100_000) && GATER.includes(l.g as Gate) && l.id === t.id && erTekst(l.sig, 80)
        ? { n: l.n, g: l.g as Gate, id: t.id, sig: l.sig }
        : null,
    pass: erTekst(x.pass, 800) && x.pass ? x.pass : null,
  }
}

async function sha256Hex16(tekst: string): Promise<string> {
  const bytes = new TextEncoder().encode(tekst)
  const buf = await crypto.subtle.digest("SHA-256", bytes)
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16)
}

function lesIdentitet(lager: Storage, nokkel: string): LokalIdentitet | null {
  try {
    const ra = JSON.parse(lager.getItem(nokkel) ?? "null") as LokalIdentitet | null
    if (ra && typeof ra.hemmelighet === "string" && ra.hemmelighet.length >= 16 && typeof ra.id === "string" && typeof ra.inn === "number") return ra
  } catch {}
  return null
}

/** Holds a Web Lock on the seat for as long as this tab lives, so two tabs never share one seat. */
function provLaas(navn: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.locks) return Promise.resolve(true)
  return new Promise((resolve) => {
    navigator.locks
      .request(navn, { ifAvailable: true }, (laas) => {
        if (!laas) {
          resolve(false)
          return
        }
        resolve(true)
        return new Promise<void>(() => {})
      })
      .catch(() => resolve(true))
  })
}

const identiteter = new Map<string, Promise<LokalIdentitet>>()

/**
 * This tab's seat at the table: kept in session storage (a reload keeps it) and on the device (a tab the phone
 * closed gets the same seat, chips and host role back when the link is opened again), unless another open tab has it.
 */
function hentEllerLagIdentitet(kode: string): Promise<LokalIdentitet> {
  const funnet = identiteter.get(kode)
  if (funnet) return funnet
  const lovet = (async () => {
    const nokkel = `poker:sete:${kode}`
    const lagre = (id: LokalIdentitet) => {
      try {
        sessionStorage.setItem(nokkel, JSON.stringify(id))
        localStorage.setItem(nokkel, JSON.stringify(id))
      } catch {}
    }
    const kandidater: LokalIdentitet[] = []
    try {
      const fraFane = lesIdentitet(sessionStorage, nokkel)
      if (fraFane) kandidater.push(fraFane)
      const fraEnhet = lesIdentitet(localStorage, nokkel)
      if (fraEnhet && fraEnhet.id !== fraFane?.id && Date.now() - fraEnhet.inn < SETE_GYLDIG_MS) kandidater.push(fraEnhet)
    } catch {}
    for (const k of kandidater) {
      if (await provLaas(`poker-sete:${kode}:${k.id}`)) {
        lagre(k)
        return k
      }
    }
    const tilfeldige = new Uint8Array(24)
    crypto.getRandomValues(tilfeldige)
    const hemmelighet = Array.from(tilfeldige, (b) => b.toString(16).padStart(2, "0")).join("")
    const ny: LokalIdentitet = { hemmelighet, id: await sha256Hex16(hemmelighet), inn: Date.now() }
    await provLaas(`poker-sete:${kode}:${ny.id}`)
    lagre(ny)
    return ny
  })()
  identiteter.set(kode, lovet)
  return lovet
}

/** The table as this tab last saw it, so a reloaded tab (the host's too) starts from where the game was. */
function lesLagretStatus(kode: string): PokerStatus | null {
  try {
    const ra = JSON.parse(sessionStorage.getItem(`poker:status:${kode}`) ?? "null") as { status?: unknown; lagret?: number } | null
    if (!ra || typeof ra.lagret !== "number" || Date.now() - ra.lagret > SETE_GYLDIG_MS) return null
    return lesPokerStatus(ra.status)
  } catch {
    return null
  }
}

function lagreStatus(kode: string, status: PokerStatus) {
  try {
    sessionStorage.setItem(`poker:status:${kode}`, JSON.stringify({ status, lagret: Date.now() }))
  } catch {}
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

/** A message in both languages: errors and warnings are kept like this so they follow a language switch. */
type Tekst = { no: string; en: string }

class PokerFeil extends Error {
  constructor(
    melding: string,
    readonly meldingEn: string,
    readonly status: number,
    readonly data: { grunn?: string; ugyldige?: string[] } | null,
  ) {
    super(melding)
  }
}

/** What to show for a failed call: the server's message in both languages, or the browser's own (often a network error). */
function feilTekst(e: unknown): Tekst {
  if (e instanceof PokerFeil) return { no: e.message, en: e.meldingEn }
  const melding = e instanceof Error ? e.message : String(e)
  return { no: melding, en: melding }
}

async function pokerApi<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/spill/api/poker", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => null)) as (T & { melding?: string; meldingEn?: string; grunn?: string; ugyldige?: string[] }) | null
  if (!res.ok || !data) {
    throw new PokerFeil(
      data?.melding ?? "Noe gikk galt med pokerbordet.",
      data?.meldingEn ?? data?.melding ?? "Something went wrong with the poker table.",
      res.status,
      data,
    )
  }
  return data
}

const vent = (ms: number) => new Promise((r) => window.setTimeout(r, ms))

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
  const [tilstede, setTilstede] = useState<PokerTilstede[]>([])
  const [status, setStatus] = useState<PokerStatus>(() => startPokerStatus(STANDARD_INNSTILLINGER))
  const [navn, setNavn] = useState(() => lesLagretNavn(bruker?.visningsnavn ?? ""))
  const [figur, setFigur] = useState<FigurValg>(() => forsteFigur())
  const [mineKort, setMineKort] = useState<MineKort | null>(null)
  const [skjulKortModus, setSkjulKortModus] = useState(false)
  const [kikker, setKikker] = useState(false)
  const [visRegnskap, setVisRegnskap] = useState(false)
  const [kopiert, setKopiert] = useState(false)
  const [hoynTil, setHoynTil] = useState(0)
  const sprak = useSprak()
  const t = useT()
  const en = sprak === "en"
  /** Numbers as each language writes them (1 234 / 1,234). */
  const tall = (n: number) => n.toLocaleString(en ? "en-GB" : "nb-NO")
  const [feil, setFeil] = useState<Tekst | null>(null)
  /** A warning that something did not add up (the host may be cheating). */
  const [varsel, setVarsel] = useState<Tekst | null>(null)
  const [opptatt, setOpptatt] = useState(false)
  const [reaksjoner, setReaksjoner] = useState<Record<string, { tekst: string; utloper: number }>>({})
  const [naMs, setNaMs] = useState(() => Date.now())
  const [mittBidrag, setMittBidrag] = useState<Bidrag | null>(null)
  const [minOpplasing, setMinOpplasing] = useState<Opplasing | null>(null)
  /** My seat pass, for which owner ("eget" = I own the table), or why I did not get one. */
  const [pass, setPass] = useState<{ for: string; pass: string | null; feil: string | null; minRef: string | null } | null>(null)
  const [gateForsok, setGateForsok] = useState(0)

  const statusRef = useRef(status)
  const identitetRef = useRef(identitet)
  const mineKortRef = useRef(mineKort)
  const hostOpptattRef = useRef(false)
  const showdownSamletRef = useRef<{ runde: number; kart: Map<string, AvsloringPakke> }>({ runde: 0, kart: new Map() })
  const showdownStartetRef = useRef(0)
  const tilstedeRef = useRef<Map<string, PokerTilstede>>(new Map())
  const mittBidragRef = useRef(mittBidrag)
  /** When each seated player was first seen missing from the room (the host checks or folds for them in time). */
  const borteSidenRef = useRef<Map<string, number>>(new Map())

  // This tab's seat, and the table as it last saw it (after a reload)
  useEffect(() => {
    let aktiv = true
    void hentEllerLagIdentitet(kode).then((id) => {
      if (!aktiv) return
      const lagret = lesLagretStatus(kode)
      if (lagret && (lagret.runde > 0 || lagret.v > 0)) {
        statusRef.current = lagret
        setStatus(lagret)
      }
      setIdentitet(id)
    })
    return () => {
      aktiv = false
    }
  }, [kode])

  const meg = identitet?.id ?? null
  const ordnetTilstede = useMemo(() => iRekkefolge(tilstede), [tilstede])
  const seteIder = useMemo(() => new Set(status.spillere.map((s) => s.id)), [status.spillere])
  // Host: the oldest of those who know the newest hand, preferring seated players.
  const vert = useMemo(() => velgVert(tilstede, (t) => seteIder.has(t.id)), [tilstede, seteIder])
  const erVert = Boolean(meg && vert && vert.id === meg)
  const [styrer, setStyrer] = useState(false)
  /** The host drives the game only after a short calm, so it has heard the room's latest state first. */
  const styrerNa = erVert && styrer
  const erVertRef = useRef(styrerNa)

  useEffect(() => {
    statusRef.current = status
    identitetRef.current = identitet
    mineKortRef.current = mineKort
    erVertRef.current = styrerNa
    mittBidragRef.current = mittBidrag
    tilstedeRef.current = new Map(tilstede.map((t) => [t.id, t]))
  }, [status, identitet, mineKort, styrerNa, mittBidrag, tilstede])

  useEffect(() => {
    if (identitet && (status.runde > 0 || status.v > 0)) lagreStatus(kode, status)
  }, [kode, identitet, status])

  // ---- the table on Realtime: rejoined automatically after sleep, network loss or a dropped channel ----
  const presensRef = useRef<Record<string, unknown> | null>(null)
  const hendelserRef = useRef<Record<string, (payload: unknown) => void>>({})
  const { kanalRef, tilkobling, tilkobletSiden, kobleTilIgjen } = useSanntidskanal({
    navn: `poker-bord:${kode}`,
    nokkel: identitet?.id ?? null,
    supabaseUrl,
    supabaseNokkel,
    oppsett: (ch) => {
      ch.on("presence", { event: "sync" }, () => {
        const liste = Object.values(ch.presenceState())
          .map((metas) => lesPokerTilstede(metas[metas.length - 1]))
          .filter((t): t is PokerTilstede => t !== null)
        setTilstede(liste)
      })
      for (const hendelse of ["status", "sporr", "handling", "rebuy", "vis-kort", "reaksjon"]) {
        ch.on("broadcast", { event: hendelse }, ({ payload }) => hendelserRef.current[hendelse]?.(payload))
      }
    },
    vedTilkoblet: (ch) => {
      // Every (re)join: be seen again straight away, then ask the room where the game is.
      if (presensRef.current) void ch.track(presensRef.current)
      void ch.send({ type: "broadcast", event: "sporr", payload: {} })
    },
  })

  useEffect(() => {
    if (!erVert || tilkobling !== "klar") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hand the table back at once
      setStyrer(false)
      return
    }
    const id = window.setTimeout(() => setStyrer(true), ROLIG_MS)
    return () => window.clearTimeout(id)
  }, [erVert, tilkobling, tilkobletSiden])

  const sendHendelse = useCallback(
    (hendelse: string, payload: Record<string, unknown>) => {
      void kanalRef.current?.send({ type: "broadcast", event: hendelse, payload })
    },
    [kanalRef],
  )

  const oppdaterOgKringkast = useCallback(
    (ny: PokerStatus) => {
      statusRef.current = ny
      setStatus(ny)
      sendHendelse("status", ny as unknown as Record<string, unknown>)
    },
    [sendHendelse],
  )

  // My bidrag for the next hand, published only between hands (see lib/poker/bidrag.ts)
  const mellomHender = status.fase === "lobby" || status.fase === "oppgjor"
  useEffect(() => {
    if (!identitet || !mellomHender || mittBidrag?.n === status.runde + 1) return
    let aktiv = true
    const n = status.runde + 1
    void lagBidrag(kode, n, identitet.hemmelighet).then((c) => {
      if (aktiv) setMittBidrag({ n, c })
    })
    return () => {
      aktiv = false
    }
  }, [identitet, kode, mellomHender, status.runde, mittBidrag])

  // My seat pass: for a friends-only table's owner, or for myself (which also tells me my owner reference)
  const eierRef = status.innstillinger.bareVenner && status.eier ? status.eier.ref : null
  const passNokkel = eierRef ?? "eget"
  useEffect(() => {
    if (!bruker || !identitet || pass?.for === passNokkel) return
    let aktiv = true
    pokerApi<{ pass: string; eierRef: string }>({ type: "sete", kode, spillerHemmelighet: identitet.hemmelighet, eierRef: eierRef ?? undefined })
      .then((r) => {
        if (aktiv) setPass({ for: passNokkel, pass: r.pass, feil: null, minRef: r.eierRef })
      })
      .catch((e: unknown) => {
        if (!aktiv) return
        const grunn = e instanceof PokerFeil ? (e.data?.grunn ?? "feil") : "feil"
        setPass((g) => ({ for: passNokkel, pass: null, feil: grunn, minRef: g?.minRef ?? null }))
      })
    return () => {
      aktiv = false
    }
  }, [bruker, identitet, kode, eierRef, passNokkel, pass?.for])
  const minEierRef = pass?.minRef ?? null
  const gyldigPass = pass && pass.for === passNokkel ? pass.pass : null

  /** Whether a player may sit at this table: anyone, or at a friends-only table a player with a pass for its owner. */
  const harPass = useCallback(
    (id: string) => {
      const s = statusRef.current
      if (!s.innstillinger.bareVenner || !s.eier) return true
      const t = tilstedeRef.current.get(id)
      const p = lesPassInnhold(id === identitetRef.current?.id ? (gyldigPass ?? t?.pass) : t?.pass)
      return Boolean(p && p.kode === kode && p.id === id && p.eier === s.eier.ref)
    },
    [kode, gyldigPass],
  )

  // What I tell the table
  useEffect(() => {
    if (!identitet) return
    const p = {
      id: identitet.id,
      navn: rensNavn(navn),
      inn: identitet.inn,
      klar: true,
      runde: status.runde,
      figur,
      bidrag: mellomHender && mittBidrag?.n === status.runde + 1 ? mittBidrag : null,
      las: minOpplasing?.n === status.runde ? minOpplasing : null,
      pass: gyldigPass,
    }
    presensRef.current = p
    if (tilkobling !== "klar") return
    const id = window.setTimeout(() => void kanalRef.current?.track(p), 120)
    return () => window.clearTimeout(id)
  }, [identitet, tilkobling, navn, figur, status.runde, mellomHender, mittBidrag, minOpplasing, gyldigPass, kanalRef])

  /** A player's bidrag for hand `n`, as the room has it. */
  const bidragFor = useCallback((id: string, n: number) => {
    if (id === identitetRef.current?.id) return mittBidragRef.current?.n === n ? mittBidragRef.current.c : null
    const b = tilstedeRef.current.get(id)?.bidrag
    return b?.n === n ? b.c : null
  }, [])

  // Host helper: start a new hand on the server and broadcast
  const startHandSomVert = useCallback(async () => {
    if (!erVertRef.current || hostOpptattRef.current) return
    hostOpptattRef.current = true
    setOpptatt(true)
    setFeil(null)
    try {
      const nesteNr = statusRef.current.runde + 1
      const utelatt = new Set<string>()
      for (let forsok = 0; forsok < 2; forsok++) {
        // Everyone at the table with chips, once their bidrag is in (a few seconds at most); the rest sit out.
        const frist = Date.now() + 2500
        let kandidater: PokerSpiller[] = []
        for (;;) {
          const s = statusRef.current
          kandidater = s.spillere.filter((p) => p.stack > 0 && !utelatt.has(p.id) && (p.id === identitetRef.current?.id || tilstedeRef.current.has(p.id)) && harPass(p.id))
          if (kandidater.every((p) => bidragFor(p.id, nesteNr)) || Date.now() > frist) break
          await vent(200)
        }
        const deltakere = kandidater.filter((p) => bidragFor(p.id, nesteNr))
        if (deltakere.length < POKER_MIN) {
          setFeil({
            no: "Minst to spillere med sjetonger må være ved bordet for å dele ut.",
            en: "You need at least two players with chips at the table to deal.",
          })
          return
        }
        const s = statusRef.current
        const eier = s.innstillinger.bareVenner && s.eier ? s.eier.ref : undefined
        try {
          const { handToken, na } = await pokerApi<{ handToken: string; na: number }>({
            type: "start-hand",
            kode,
            handNr: nesteNr,
            eierRef: eier,
            deltakere: deltakere.map((p) => ({
              id: p.id,
              bidrag: bidragFor(p.id, nesteNr),
              pass: eier ? (p.id === identitetRef.current?.id ? gyldigPass : tilstedeRef.current.get(p.id)?.pass) ?? undefined : undefined,
            })),
          })
          if (!erVertRef.current || statusRef.current.runde + 1 !== nesteNr) return
          showdownSamletRef.current = { runde: nesteNr, kart: new Map() }
          oppdaterOgKringkast(startNyHand(statusRef.current, handToken, na, deltakere.map((p) => p.id)))
          lyder.velg()
          return
        } catch (e) {
          // Someone whose pass or bidrag the server did not accept sits this hand out; try once more without them.
          const ugyldige = e instanceof PokerFeil ? (e.data?.ugyldige ?? []) : []
          if (!ugyldige.length || forsok > 0) throw e
          for (const id of ugyldige) utelatt.add(id)
        }
      }
    } catch (e) {
      setFeil(feilTekst(e))
    } finally {
      hostOpptattRef.current = false
      setOpptatt(false)
    }
  }, [kode, oppdaterOgKringkast, bidragFor, harPass, gyldigPass])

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
      setFeil(feilTekst(e))
    } finally {
      hostOpptattRef.current = false
    }
  }, [oppdaterOgKringkast])

  // The table's broadcast messages (read through a ref, so a rebuilt channel always reaches the latest handlers)
  useEffect(() => {
    hendelserRef.current = {
      status: (payload) => {
        const ny = lesPokerStatus(payload)
        if (!ny) return
        const g = statusRef.current
        if (erNyere(ny, g)) {
          statusRef.current = ny
          setStatus(ny)
          if (ny.fase === "oppgjor" && g.fase !== "oppgjor") lyder.seier()
          else if (ny.bord.length > g.bord.length) lyder.velg()
        }
      },
      // Someone came in or back: everyone who knows the game answers (a little apart), not just the host, so a
      // returning host with an old or empty table hears where the game really is.
      sporr: () => {
        const s = statusRef.current
        if (s.v > 0 || s.runde > 0) window.setTimeout(() => sendHendelse("status", statusRef.current as unknown as Record<string, unknown>), svarForsinkelse())
      },
      handling: (payload) => {
        if (!erVertRef.current || !erObjekt(payload)) return
        const p = payload as { spillerId?: string; runde?: number; handling?: SpillerHandling; nokkel?: string }
        const s = statusRef.current
        if (!p.spillerId || p.runde !== s.runde || !p.handling) return
        if (typeof p.nokkel === "string" && p.nokkel !== turNokkel(s)) return
        const ny = utforHandling(s, p.spillerId, p.handling, Date.now())
        if (ny !== s) {
          oppdaterOgKringkast(ny)
          lyder.velg()
        }
      },
      rebuy: (payload) => {
        if (!erVertRef.current || !erObjekt(payload)) return
        const p = payload as { spillerId?: string }
        if (!p.spillerId) return
        const ny = rebuySpiller(statusRef.current, p.spillerId)
        if (ny !== statusRef.current) oppdaterOgKringkast(ny)
      },
      "vis-kort": (payload) => {
        if (!erVertRef.current || !erObjekt(payload)) return
        const p = payload as AvsloringPakke
        const s = statusRef.current
        if (p.runde !== s.runde || !p.id || !Array.isArray(p.kort) || p.kort.length !== 2 || typeof p.bevis !== "string") return
        if (s.fase === "showdown") {
          if (showdownSamletRef.current.runde !== s.runde) showdownSamletRef.current = { runde: s.runde, kart: new Map() }
          showdownSamletRef.current.kart.set(p.id, p)
          if (aktiveIHand(s.spillere).every((a) => showdownSamletRef.current.kart.has(a.id))) void fullforShowdownSomVert()
        } else if (s.fase === "oppgjor" && !s.avslorte.some((a) => a.id === p.id)) {
          // Voluntary bluff reveal after uncontested win: verify with server before adding to table
          void pokerApi<{ ok: boolean }>({ type: "verifiser-vis", handToken: s.handToken, id: p.id, kort: p.kort, bevis: p.bevis })
            .then(() => {
              const gj = statusRef.current
              if (gj.runde !== p.runde || gj.avslorte.some((a) => a.id === p.id)) return
              oppdaterOgKringkast({ ...gj, v: gj.v + 1, avslorte: [...gj.avslorte, { id: p.id, kort: p.kort }] })
            })
            .catch(() => {})
        }
      },
      reaksjon: (payload) => {
        if (!erObjekt(payload)) return
        const p = payload as { id?: string; tekst?: string }
        if (typeof p.id !== "string" || typeof p.tekst !== "string" || p.tekst.length > 8) return
        setReaksjoner((g) => ({ ...g, [p.id!]: { tekst: p.tekst!, utloper: Date.now() + 2600 } }))
      },
    }
  })

  // Host syncs presence list into seated players whenever players join or update their name/figure
  useEffect(() => {
    if (!styrerNa || ordnetTilstede.length === 0) return
    const s = statusRef.current
    const neste = synkSpillere(
      s,
      ordnetTilstede.map((t) => ({ id: t.id, navn: t.navn, figur: t.figur })),
      harPass,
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
  }, [styrerNa, ordnetTilstede, oppdaterOgKringkast, harPass, status.innstillinger.bareVenner, status.eier])

  // A logged-in host makes a new table friends-only (it can be switched off in the lobby)
  useEffect(() => {
    if (!styrerNa || !bruker || !minEierRef || status.fase !== "lobby" || status.eier) return
    const s = statusRef.current
    oppdaterOgKringkast({
      ...s,
      v: s.v + 1,
      eier: { ref: minEierRef, navn: rensNavn(bruker.visningsnavn) || "Verten" },
      innstillinger: { ...s.innstillinger, bareVenner: true },
    })
  }, [styrerNa, bruker, minEierRef, status.fase, status.eier, oppdaterOgKringkast])

  // Seated players gone from the room: noted, so the host can act for them on their turn
  useEffect(() => {
    const borte = borteSidenRef.current
    const na = Date.now()
    for (const s of status.spillere) {
      if (tilstede.some((t) => t.id === s.id)) borte.delete(s.id)
      else if (!borte.has(s.id)) borte.set(s.id, na)
    }
  }, [tilstede, status.spillere])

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
      .catch((e: unknown) => {
        if (!avbrutt && e instanceof PokerFeil && e.data?.grunn === "bidrag") setVarsel(feilTekst(e))
      })
    return () => {
      avbrutt = true
    }
  }, [identitet, status.handToken, erMegIHand])

  // When a betting round is over, everyone dealt in unlocks the next street (two unlocks are needed to reveal it)
  const handInnhold = useMemo(() => lesHandInnhold(status.handToken), [status.handToken])
  const iSpill = status.fase === "preflop" || status.fase === "flop" || status.fase === "turn" || status.fase === "river"
  const venterPaGate = iSpill && Boolean(status.handToken) && erGateFerdig(status) ? nesteGateEtter(status.fase) : null
  useEffect(() => {
    if (!identitet || !venterPaGate || venterPaGate === "showdown" || !handInnhold?.deltakere.includes(identitet.id)) return
    if (minOpplasing?.n === status.runde && minOpplasing.g === venterPaGate) return
    let aktiv = true
    const gate = venterPaGate
    const runde = status.runde
    void pokerApi<{ id: string; sig: string }>({ type: "las-opp", handToken: status.handToken, spillerHemmelighet: identitet.hemmelighet, gate })
      .then((r) => {
        if (aktiv) setMinOpplasing({ n: runde, g: gate, id: r.id, sig: r.sig })
      })
      .catch(() => {})
    return () => {
      aktiv = false
    }
  }, [identitet, venterPaGate, handInnhold, status.runde, status.handToken, minOpplasing])

  // Host automatically advances street (Flop -> Turn -> River -> Showdown) when betting round finishes
  useEffect(() => {
    if (!styrerNa || !venterPaGate) return
    const neste = venterPaGate
    const opplasinger = new Map<string, { id: string; sig: string }>()
    for (const t of tilstede) if (t.las?.n === status.runde && t.las.g === neste) opplasinger.set(t.id, { id: t.id, sig: t.las.sig })
    if (minOpplasing?.n === status.runde && minOpplasing.g === neste) opplasinger.set(minOpplasing.id, { id: minOpplasing.id, sig: minOpplasing.sig })
    // Not enough unlocks yet: wait for them (presence brings them), or for the time lock if players dropped out.
    const fra = neste === "flop" ? handInnhold?.utstedt : lesGateUtstedt(status.gateToken)
    const tidslasOm = fra ? Math.max(3000, fra + TIDSLAS_MS + 2000 - Date.now()) : 10_000
    const ventMs = neste === "showdown" || opplasinger.size >= 2 ? 680 : tidslasOm

    const runde = status.runde
    const fase = status.fase
    const timer = window.setTimeout(async () => {
      if (!erVertRef.current || hostOpptattRef.current) return
      const s = statusRef.current
      if (s.runde !== runde || s.fase !== fase || !erGateFerdig(s)) return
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
          opplasinger: [...opplasinger.values()],
        })
        if (statusRef.current.runde === s.runde && statusRef.current.fase === s.fase) {
          oppdaterOgKringkast(apneNesteGate(statusRef.current, neste, res.bord, res.gateToken, res.na))
          lyder.velg()
        }
      } catch (e) {
        if (e instanceof PokerFeil && e.data?.grunn === "laast") window.setTimeout(() => setGateForsok((n) => n + 1), 5000)
        else setFeil(feilTekst(e))
      } finally {
        hostOpptattRef.current = false
      }
    }, ventMs)
    return () => window.clearTimeout(timer)
  }, [styrerNa, venterPaGate, status.runde, status.fase, status.gateToken, handInnhold, tilstede, minOpplasing, gateForsok, oppdaterOgKringkast])

  // Everyone but the host checks the board against the server, so a host cannot show a board that is not real
  useEffect(() => {
    if (styrerNa || !status.handToken || !status.gateToken || status.bord.length < 3) return
    let aktiv = true
    const vist = status.bord
    void pokerApi<{ bord: number[] }>({ type: "sjekk-bord", handToken: status.handToken, gateToken: status.gateToken })
      .then((r) => {
        if (aktiv && (r.bord.length !== vist.length || r.bord.some((c, i) => c !== vist[i]))) setVarsel({ no: "Bordkortene du ser, stemmer ikke med serveren.", en: "The board you see doesn't match the server's." })
      })
      .catch((e: unknown) => {
        if (aktiv && e instanceof PokerFeil && e.status === 403) setVarsel({ no: "Bordkortene kunne ikke bekreftes av serveren.", en: "The server couldn't verify the board cards." })
      })
    return () => {
      aktiv = false
    }
  }, [styrerNa, status.handToken, status.gateToken, status.bord])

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
    // A host who took over mid-showdown asks again: resend now and then until the hand is settled.
    const igjen = window.setInterval(sendAvsloring, 4000)
    return () => {
      window.clearTimeout(retry)
      window.clearInterval(igjen)
    }
  }, [status.fase, status.runde, status.handToken, status.spillere, meg, mineKort, sendHendelse, fullforShowdownSomVert])

  // Fallback on showdown if a player disconnected mid-showdown (settle with available proofs after 6s)
  useEffect(() => {
    if (!styrerNa || status.fase !== "showdown") return
    const timer = window.setInterval(() => {
      if (statusRef.current.fase === "showdown" && statusRef.current.runde === status.runde) {
        void fullforShowdownSomVert()
      }
    }, 6000)
    return () => window.clearInterval(timer)
  }, [styrerNa, status.fase, status.runde, fullforShowdownSomVert])

  // Clock tick for turn countdown & expiring reaction bubbles + host auto-check/fold (clock out, or player gone)
  useEffect(() => {
    const id = window.setInterval(() => {
      const na = Date.now()
      setNaMs(na)
      if (erVertRef.current) {
        const s = statusRef.current
        const spiller = s.spillere[s.turIdx]
        const auto = spiller ? autoHandling(s, na, borteSidenRef.current.get(spiller.id) ?? null) : null
        if (spiller && auto) {
          const ny = utforHandling(s, spiller.id, auto, na)
          if (ny !== s) oppdaterOgKringkast(ny)
        }
      }
    }, 400)
    return () => window.clearInterval(id)
  }, [oppdaterOgKringkast])

  // Friends can see the table and join in one tap while a logged-in host hosts it
  const vertSynlighet = useVertSynlighet({
    aktiv: Boolean(bruker) && erVert && tilkobling === "klar",
    spillId: "poker",
    kode,
    antall: status.spillere.length || 1,
    bareVenner: status.innstillinger.bareVenner,
    navn: bruker?.visningsnavn,
    supabaseUrl,
    supabaseNokkel,
  })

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
        return
      }
      // Sent to the host, and sent again if nothing happened (the host may be reconnecting); the turn key makes sure
      // a late copy is never applied to a later decision.
      const s = statusRef.current
      const payload = { spillerId: meg, runde: s.runde, handling, nokkel: turNokkel(s) }
      const forsok = (n: number) => {
        sendHendelse("handling", payload)
        window.setTimeout(() => {
          const g = statusRef.current
          if (n < 3 && turNokkel(g) === payload.nokkel && handlingsGrenser(g, meg)) forsok(n + 1)
        }, 2500)
      }
      forsok(0)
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

  const settBareVenner = (pa: boolean) => {
    if (!styrerNa || status.fase !== "lobby" || (pa && !minEierRef)) return
    oppdaterOgKringkast({
      ...status,
      v: status.v + 1,
      eier: pa && minEierRef ? { ref: minEierRef, navn: rensNavn(bruker?.visningsnavn ?? navn) || "Verten" } : status.eier,
      innstillinger: { ...status.innstillinger, bareVenner: pa },
    })
  }

  const oppdaterInnstillinger = (del: Partial<PokerStatus["innstillinger"]>) => {
    if (!styrerNa || status.fase !== "lobby") return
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
      const v = vurderHand([...mineKort.kort, ...status.bord])
      return en ? v.navnEn : v.navn
    } catch {
      return null
    }
  }, [mineKort, status.handToken, status.bord, megSpiller, en])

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
        title={r === "D" ? "Dealer" : r === "SB" ? t("Liten blind", "Small blind") : t("Stor blind", "Big blind")}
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
            <p className="truncate text-[13px] leading-tight font-semibold text-white" title={visNavn(spiller.navn, en)}>
              {visNavn(spiller.navn, en)}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5">
              <p className="px-tall flex items-center gap-1 text-[13px] font-bold whitespace-nowrap text-[#facc15]">
                <Coins className="h-3 w-3 shrink-0" aria-hidden="true" />
                {tall(spiller.stack)}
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
            +{tall(vinner.gevinst)}
          </span>
        ) : spiller.sisteHandling ? (
          <span
            className={`px-merke absolute -bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap shadow-[0_2px_0_#050817] ${
              spiller.allIn ? "bg-[#ff6b7f]" : spiller.foldet ? "bg-[#263370] text-[#c7d2fe]" : "bg-[#a3e635]"
            }`}
          >
            {handlingEtikett(spiller.sisteHandling, en)}
          </span>
        ) : null}
      </div>
    )
  }

  const venneBord = status.innstillinger.bareVenner && !!status.eier
  // The owner's stand-in name ("Verten", for a host without one) reads "the host" in English.
  const eierNavn = en ? (status.eier?.navn && status.eier.navn !== "Verten" ? status.eier.navn : "the host") : status.eier?.navn || "verten"
  const megSittende = Boolean(meg && seteIder.has(meg))
  /** Why I cannot sit at this friends-only table (null when I can, or already do). */
  const utestengt: "logg-inn" | "ikke-venn" | "feil" | "sjekker" | null =
    !venneBord || megSittende || !identitet || erVert
      ? null
      : !bruker
        ? "logg-inn"
        : pass?.for === passNokkel && pass.feil
          ? pass.feil === "ikke-venn"
            ? "ikke-venn"
            : pass.feil === "logg-inn"
              ? "logg-inn"
              : "feil"
          : gyldigPass
            ? null
            : "sjekker"

  const valgKnapp = (valgt: boolean) =>
    `px-knapp px-knapp-liten !min-h-[32px] !px-2.5 px-tall !text-[13px] normal-case disabled:cursor-default ${valgt ? "disabled:[filter:none]" : "px-knapp-mork"}`

  const vinnerAvBordet = bordetErAvgjort(status) ? status.spillere.find((s) => s.stack > 0) : null

  return (
    <div className="flex flex-col gap-3 pb-10">
      {/* Top bar: room code with the invite link, blinds, players and the ledger. */}
      <div className="px-panel flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          <div className="flex items-baseline gap-2">
            <span className="px-etikett">{t("Bord", "Table")}</span>
            <span className="px-neon px-neon-liten font-[family-name:var(--font-etikett)] text-[22px] leading-none tracking-[0.16em]">{kode}</span>
          </div>
          <button type="button" onClick={kopierLenke} className="px-knapp px-knapp-cyan px-knapp-liten !min-h-[32px]">
            {kopiert ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {kopiert ? t("Kopiert!", "Copied!") : t("Inviter", "Invite")}
          </button>
          <span className="px-etikett">
            Blinds <span className="px-tall text-[13px] text-white">{status.innstillinger.litenBlind}/{status.innstillinger.litenBlind * 2}</span>
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="px-etikett inline-flex items-center gap-1" title={t("Ved bordet", "At the table")}>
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
            {t("Regnskap", "Ledger")}
          </button>
        </div>
      </div>

      <Tilkoblingsmerke tilkobling={tilkobling} kobleTilIgjen={kobleTilIgjen} />

      {varsel ? (
        <div role="alert" className="px-panel px-panel-rosa flex items-start justify-between gap-3 px-3.5 py-2.5">
          <p className="text-[14px] font-medium text-[#fecdd3]">⚠ {t(varsel.no, varsel.en)}</p>
          <button type="button" onClick={() => setVarsel(null)} className="shrink-0 text-[#fecdd3] hover:text-white" aria-label={t("Lukk varselet", "Dismiss warning")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {utestengt ? (
        <section className="px-panel px-panel-gull px-hopp-inn flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#facc15]" aria-hidden="true" />
            <div>
              <p className="px-skrift text-[18px] leading-tight font-bold text-white">{t("Venne-bord", "Friends-only table")}</p>
              <p className="mt-1 text-[14px] leading-5 text-[#c7d2fe]">
                {utestengt === "logg-inn"
                  ? t(`Bare ${eierNavn} og vennene til ${eierNavn} kan sitte her. Logg inn for å ta plass.`, `Only ${eierNavn} and their friends can sit here. Log in to take a seat.`)
                  : utestengt === "ikke-venn"
                    ? t(
                        `Bare venner av ${eierNavn} kan sitte ved dette bordet. Be ${eierNavn} legge deg til som venn, så kan du bli med.`,
                        `Only friends of ${eierNavn} can sit at this table. Ask ${eierNavn} to add you as a friend and you're in.`,
                      )
                    : utestengt === "feil"
                      ? t("Fikk ikke sjekket vennepasset ditt. Prøv å laste siden på nytt.", "Couldn't check your friend pass. Try reloading the page.")
                      : t("Sjekker at du er venn med verten …", "Checking that you're friends with the host …")}
                {status.fase !== "lobby" ? t(" Du kan se på imens.", " You can watch in the meantime.") : ""}
              </p>
            </div>
          </div>
          {utestengt === "logg-inn" ? (
            <Link prefetch={false} href={`/logg-inn?neste=${encodeURIComponent(`/spill/poker/${kode}`)}`} className="px-knapp px-knapp-gul px-knapp-liten">
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {t("Logg inn", "Log in")}
            </Link>
          ) : utestengt === "ikke-venn" ? (
            <Link prefetch={false} href="/spill/venner" className="px-knapp px-knapp-mork px-knapp-liten">
              <BookUser className="h-4 w-4" aria-hidden="true" />
              {t("Venner", "Friends")}
            </Link>
          ) : null}
        </section>
      ) : null}

      {feil ? <p className="px-panel px-panel-rosa px-3.5 py-2.5 text-[14px] font-medium text-[#fecdd3]">{t(feil.no, feil.en)}</p> : null}

      {/* The evening's ledger ("Kveldens regnskap") */}
      {visRegnskap ? (
        <section className="px-panel px-panel-gull px-hopp-inn p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="px-skrift text-[20px] leading-tight font-bold text-white">{t("Kveldens regnskap", "Tonight's ledger")}</h2>
              <p className="mt-1 text-[13px] leading-5 text-[#a5b4e8]">
                {t(
                  "Netto sjetonger etter startstack og rebuy. Maks én rebuy per spiller. Ingen betaling i appen.",
                  "Net chips after the starting stack and rebuys. One rebuy per player, max. No payments in the app.",
                )}
              </p>
            </div>
            <button type="button" onClick={() => setVisRegnskap(false)} className="px-knapp px-knapp-mork px-knapp-liten shrink-0">
              {t("Lukk", "Close")}
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b-[3px] border-dotted border-[#1d2757]">
                  <th className="px-etikett py-2 pr-3">{t("Spiller", "Player")}</th>
                  <th className="px-etikett px-2 py-2 text-right">Stack</th>
                  <th className="px-etikett px-2 py-2 text-right">{t("Innkjøp", "Buy-in")}</th>
                  <th className="px-etikett py-2 pl-2 text-right">{t("Netto", "Net")}</th>
                </tr>
              </thead>
              <tbody>
                {regnskapRader.map((r) => (
                  <tr key={r.id} className={`border-b border-[#1d2757] ${r.id === meg ? "bg-[#14205a]" : ""}`}>
                    <td className="py-2 pr-3 pl-1 font-semibold text-white">
                      {visNavn(r.navn, en)}
                      {r.id === meg ? <span className="font-normal text-[#a5b4e8]">{t(" (deg)", " (you)")}</span> : null}
                    </td>
                    <td className="px-tall px-2 py-2 text-right text-white">{tall(r.stack)}</td>
                    <td className="px-tall px-2 py-2 text-right text-[#a5b4e8]">{tall(r.innkjop)}</td>
                    <td className={`px-tall py-2 pr-1 pl-2 text-right font-bold ${r.netto > 0 ? "text-[#a3e635]" : r.netto < 0 ? "text-[#ff8a9a]" : "text-[#c7d2fe]"}`}>
                      {r.netto > 0 ? `+${tall(r.netto)}` : tall(r.netto)}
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
                    <span className="max-w-[64px] truncate bg-[#050a1f]/70 px-1 text-[11px] font-semibold text-white">{visNavn(s.navn, en)}</span>
                  </div>
                ))
              )}
            </div>
            <div className="flex items-center justify-between gap-2 px-3 py-1.5">
              <p className="px-etikett px-blink text-[#ffd0f4]">{tilkobling === "kobler" ? t("Kobler til …", "Connecting …") : t("Venter på spillere", "Waiting for players")}</p>
              <p className="px-etikett">
                <span className="px-tall text-white">
                  {status.spillere.length}/{POKER_MAKS}
                </span>{" "}
                {t("ved bordet", "at the table")}
              </p>
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            <section className="px-panel px-hopp-inn p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="px-skrift text-[22px] leading-none font-bold text-white">{t("Rundt bordet", "Around the table")}</h2>
                <p className="px-etikett">
                  {t("Startstack", "Starting stack")} {tall(status.innstillinger.startStack)}
                </p>
              </div>

              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {Array.from({ length: Math.max(POKER_MAKS, status.spillere.length) }, (_, idx) => {
                  const s = status.spillere[idx]
                  if (!s)
                    return (
                      <li key={`ledig-${idx}`} className={`flex h-[34px] items-center border-2 border-dashed border-[#1d2757] px-3 sm:h-[48px] ${idx >= 4 ? "max-sm:hidden" : ""}`}>
                        <span className="text-[13px] text-[#8d9cd4]">{t("Ledig plass", "Open seat")}</span>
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
                          {visNavn(s.navn, en)}
                          {deg ? <span className="font-normal text-[#a5b4e8]">{t(" (deg)", " (you)")}</span> : null}
                        </p>
                        <p className="px-tall text-[12px] text-[#facc15]">
                          {tall(s.stack)} {t("sjetonger", "chips")}
                        </p>
                      </div>
                      {vert?.id === s.id ? (
                        <span className="px-merke shrink-0 bg-[#facc15]">
                          <Crown className="h-3 w-3" />
                          {t("Vert", "Host")}
                        </span>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              {status.spillere.length < POKER_MIN ? (
                <p className="mt-3 text-[14px] leading-6 text-[#c7d2fe]">
                  {t("Send bordkoden ", "Send the table code ")}
                  <span className="px-tall font-bold tracking-[0.12em] text-[#facc15]">{kode}</span>
                  {t(" eller invitasjonslenken til en venn for å starte.", " or the invite link to a friend to get started.")}
                </p>
              ) : null}

              {/* Table settings: everyone sees them, the host changes them. */}
              <div className="mt-4 grid gap-3 border-t-[3px] border-dotted border-[#1d2757] pt-3 sm:grid-cols-3">
                <div>
                  <p className="px-etikett">{t("Startstack", "Starting stack")}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {START_STACK_VALG.map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!styrerNa}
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
                        disabled={!styrerNa}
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
                  <p className="px-etikett">{t("Betenkningstid", "Time to act")}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {TID_VALG.map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!styrerNa}
                        aria-pressed={status.innstillinger.tidSek === v}
                        onClick={() => oppdaterInnstillinger({ tidSek: v })}
                        className={valgKnapp(status.innstillinger.tidSek === v)}
                      >
                        {v === 0 ? t("Av", "Off") : `${v} s`}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-3">
                  <p className="px-etikett">{t("Hvem kan sitte", "Who can sit")}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <button
                      type="button"
                      disabled={!styrerNa || !minEierRef}
                      aria-pressed={venneBord}
                      onClick={() => settBareVenner(true)}
                      className={valgKnapp(venneBord)}
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("Bare venner", "Friends only")}
                    </button>
                    <button type="button" disabled={!styrerNa} aria-pressed={!venneBord} onClick={() => settBareVenner(false)} className={valgKnapp(!venneBord)}>
                      {t("Alle med koden", "Anyone with the code")}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-5 text-[#a5b4e8]">
                    {venneBord
                      ? t(`Bare ${eierNavn} og vennene til ${eierNavn} får plass, og de må være logget inn.`, `Only ${eierNavn} and their friends get a seat, and they need to be logged in.`)
                      : erVert && !bruker
                        ? t("Logg inn for å gjøre bordet til et venne-bord.", "Log in to make this a friends-only table.")
                        : t("Alle som har koden eller lenken, får plass.", "Anyone with the code or link gets a seat.")}
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-2">
                {erVert ? (
                  <button
                    type="button"
                    disabled={opptatt || !styrerNa || status.spillere.length < POKER_MIN}
                    onClick={() => void startHandSomVert()}
                    className="px-knapp px-knapp-rosa w-full"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    {t("Start bordet", "Start the table")}
                  </button>
                ) : null}
                <p className="text-[13px] leading-5 text-[#a5b4e8]">
                  {erVert
                    ? status.spillere.length < POKER_MIN
                      ? t("Venter på minst én spiller til …", "Waiting for at least one more player …")
                      : t("Klar til å dele ut første hånd!", "Ready to deal the first hand!")
                    : t(`Venter på at ${vert?.navn || "verten"} starter bordet …`, `Waiting for ${vert?.navn ? visNavn(vert.navn, true) : "the host"} to start the table …`)}
                </p>
              </div>
            </section>

            <div className="flex flex-col gap-4">
            {/* Name and figure */}
            <section className="px-panel px-hopp-inn p-4">
              <h2 className="px-skrift text-[20px] leading-none font-bold text-white">{t("Din spiller ved bordet", "Your player")}</h2>
              <label className="px-etikett mt-4 block" htmlFor="poker-navn">
                {t("Navn", "Name")}
              </label>
              <input
                id="poker-navn"
                value={navn}
                onChange={(e) => settNavnOgLagre(e.target.value)}
                maxLength={NAVN_MAKS}
                autoComplete="nickname"
                placeholder={t("Ditt navn", "Your name")}
                className="px-felt mt-1.5 h-[46px] w-full px-3"
              />
              <div className="mt-4 border-t-[3px] border-dotted border-[#1d2757] pt-3">
                <p className="px-etikett mb-2">{t("Pikselfigur", "Pixel character")}</p>
                <FigurVelger figur={figur} settFigur={settFigurOgLagre} />
              </div>
            </section>

            {/* Invite friends: they see the table on Dueller and can join in one tap */}
            {erVert && bruker && vertSynlighet.innlogget ? (
              <section className="px-panel px-hopp-inn p-4">
                <h2 className="px-skrift text-[20px] leading-none font-bold text-white">{t("Inviter venn", "Invite a friend")}</h2>
                <p className="mt-1.5 text-[13px] leading-5 text-[#a5b4e8]">
                  {t("Vennene dine ser bordet under Dueller og kan bli med på ett trykk.", "Your friends see the table under Duels and can join in one tap.")}
                </p>
                {vertSynlighet.venner.length === 0 ? (
                  <p className="mt-3 text-[14px] text-[#c7d2fe]">
                    {t("Ingen venner ennå.", "No friends yet.")}{" "}
                    <Link prefetch={false} href="/spill/venner" className="font-semibold text-[#38e8ff] underline-offset-2 hover:underline">
                      {t("Legg til venner", "Add friends")}
                    </Link>
                  </p>
                ) : (
                  <ul className="mt-3 flex flex-col gap-1.5">
                    {vertSynlighet.venner.map((v) => {
                      const invitert = vertSynlighet.inviterte.includes(v.brukerId)
                      return (
                        <li key={v.brukerId} className="flex items-center justify-between gap-2 border-2 border-[#1d2757] py-1 pr-1 pl-2.5">
                          <span className="min-w-0 truncate text-[15px] font-semibold text-white">{v.visningsnavn}</span>
                          <button
                            type="button"
                            disabled={invitert}
                            onClick={() => {
                              lyder.velg()
                              vertSynlighet.inviter(v.brukerId)
                            }}
                            className={`px-knapp px-knapp-liten !min-h-[34px] shrink-0 ${invitert ? "px-knapp-mork disabled:[filter:none]" : "px-knapp-cyan"}`}
                          >
                            {invitert ? <Check className="h-4 w-4" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                            {invitert ? t("Invitert", "Invited") : t("Inviter", "Invite")}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            ) : null}
            </div>
          </div>

          <PokerRegler />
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
                    <span className="px-etikett !text-[#fde68a]">{t("Pott", "Pot")}</span>
                    <span className="px-tall text-[20px] leading-none font-bold text-[#facc15]">{tall(status.pott)}</span>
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
                    {statusMelding(status, en) || t(`Hånd #${status.runde}`, `Hand #${status.runde}`)}
                  </p>

                  {status.fase === "oppgjor" ? (
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                      {kanViseKort ? (
                        <button type="button" onClick={sendVisKort} className="px-knapp px-knapp-mork px-knapp-liten">
                          <Sparkles className="h-4 w-4 text-[#facc15]" aria-hidden="true" />
                          {t("Vis kortene", "Show cards")}
                        </button>
                      ) : null}
                      {kanRebuy ? (
                        <button type="button" onClick={sendRebuy} className="px-knapp px-knapp-gul px-knapp-liten">
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          Rebuy (+{tall(status.innstillinger.startStack)})
                        </button>
                      ) : null}
                      {vinnerAvBordet ? (
                        <span className="px-merke px-hopp-inn bg-[#facc15] !px-3.5 !py-2 !text-[17px] normal-case shadow-[0_0_18px_rgb(250_204_21/0.55)]">
                          🏆 {t(`${vinnerAvBordet.navn} vant bordet!`, `${visNavn(vinnerAvBordet.navn, true)} wins the table!`)}
                        </span>
                      ) : erVert ? (
                        <button
                          type="button"
                          disabled={opptatt || !styrerNa || medSjetongerAntall < POKER_MIN}
                          onClick={() => void startHandSomVert()}
                          className="px-knapp px-knapp-liten"
                        >
                          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                          {t("Neste hånd", "Next hand")}
                        </button>
                      ) : (
                        <span className="px-etikett px-blink bg-[#04150d]/55 px-2 py-1 !text-[#d1fae5]">{t("Venter på neste hånd …", "Waiting for the next hand …")}</span>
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
                      <span className="truncate text-[16px] font-semibold text-white">{visNavn(megSpiller.navn, en)}</span>
                      {rolleMerker(megIdx)}
                      {erMinTur ? (
                        <span className={`px-merke ${snart ? "bg-[#ff4d5e] text-[#1f0509]" : "bg-[#facc15]"}`} aria-live="polite">
                          {t("Din tur", "Your turn")}
                          {turIgjenSek !== null ? ` · ${turIgjenSek} s` : ""}
                        </span>
                      ) : null}
                    </div>
                    <p className="px-tall mt-0.5 flex items-center gap-1.5 text-[16px] font-bold text-[#facc15]">
                      <Coins className="h-4 w-4" aria-hidden="true" />
                      {tall(megSpiller.stack)}
                      {megSpiller.gateInnsats > 0 ? (
                        <span className="text-[13px] font-normal text-[#a5b4e8]">
                          ({t("inne", "in")}: {megSpiller.gateInnsats})
                        </span>
                      ) : null}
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
                      {skjulKortModus ? <p className="mt-1 text-[11px] text-[#a5b4e8]">{t("Hold inne for å kikke", "Hold to peek")}</p> : null}
                    </div>
                  ) : (
                    <span className="max-w-[220px] text-[13px] leading-5 text-[#a5b4e8]">
                      {megSpiller.stack === 0
                        ? kanRebuy
                          ? t("Tom for sjetonger – ta en rebuy etter hånden (én per spiller)", "Out of chips – take a rebuy after the hand (one per player)")
                          : t("Tom for sjetonger – du er ute. Følg resten av bordet.", "Out of chips – you're out. Follow the rest of the table.")
                        : t("Venter på neste hånd …", "Waiting for the next hand …")}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setSkjulKortModus((v) => !v)}
                    title={
                      skjulKortModus
                        ? t("Vis kortene hele tiden", "Always show your cards")
                        : t("Skjul kortene til du holder på dem (fint i samme stue)", "Hide your cards until you hold them (handy in the same room)")
                    }
                    aria-pressed={skjulKortModus}
                    className={`px-knapp px-knapp-liten !px-2 ${skjulKortModus ? "px-knapp-gul" : "px-knapp-mork"}`}
                    aria-label={skjulKortModus ? t("Vis kortene automatisk", "Show cards automatically") : t("Hold for å kikke på kortene", "Hold to peek at your cards")}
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
                        <div className="flex shrink-0 gap-1" aria-label={t("Kortene dine", "Your cards")}>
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
                        {t("kast kortene", "toss your cards")}
                        <span className="max-md:hidden"> · F</span>
                      </span>
                    </button>

                    <button type="button" onClick={() => sendHandling(grenser.kanPass ? { type: "check" } : { type: "call" })} className="px-knapp poker-handling poker-call">
                      <span className="poker-handling-navn">
                        {grenser.kanPass ? <Check className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" /> : <Equal className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" />}
                        {grenser.kanPass ? "Check" : `Call ${tall(grenser.aSyne)}`}
                      </span>
                      <span className="poker-handling-hint">
                        {grenser.kanPass ? t("stå over", "pass for now") : t("følg innsatsen", "match the bet")}
                        <span className="max-md:hidden"> · C</span>
                      </span>
                    </button>

                    {grenser.kanHoyne ? (
                      <button type="button" onClick={() => sendHandling({ type: "raise", til: effektivHoyn })} className="px-knapp poker-handling poker-raise">
                        <span className="poker-handling-navn">
                          <ChevronsUp className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" />
                          {effektivHoyn === grenser.maksTil
                            ? `All-in ${tall(effektivHoyn)}`
                            : `${status.hoyesteInnsats === 0 ? "Bet" : "Raise"} ${tall(effektivHoyn)}`}
                        </span>
                        <span className="poker-handling-hint">{status.hoyesteInnsats === 0 ? t("by først", "open the betting") : t("øk innsatsen", "up the stakes")}</span>
                      </button>
                    ) : (
                      <div className="flex min-h-[76px] items-center justify-center border-2 border-dashed border-[#263370] px-2 text-center text-[13px] text-[#a5b4e8]">{t("Kan ikke raise", "Can't raise")}</div>
                    )}
                  </div>

                  {/* Bet sizing: type an amount, step with − / +, quick sizes, or drag. */}
                  {grenser.kanHoyne && grenser.minHøyTil < grenser.maksTil ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-etikett w-[58px] shrink-0">{status.hoyesteInnsats === 0 ? "Bet" : t("Raise til", "Raise to")}</span>
                        <button
                          type="button"
                          onClick={() => velgHoyn(effektivHoyn - hoynSteg)}
                          disabled={effektivHoyn <= grenser.minHøyTil}
                          aria-label={t("Mindre", "Less")}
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
                          aria-label={t("Beløp", "Amount")}
                          className="px-felt poker-tall-felt h-11 min-w-0 flex-1 px-2 text-center font-[family-name:var(--font-etikett)] !text-[20px] !font-bold text-[#facc15] tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => velgHoyn(effektivHoyn + hoynSteg)}
                          disabled={effektivHoyn >= grenser.maksTil}
                          aria-label={t("Mer", "More")}
                          className="px-knapp px-knapp-mork h-11 w-11 shrink-0 !p-0 text-[22px]"
                        >
                          +
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[
                          { navn: "Min", verdi: grenser.minHøyTil },
                          { navn: t("½ pott", "½ pot"), verdi: Math.max(grenser.minHøyTil, Math.min(grenser.maksTil, status.hoyesteInnsats + Math.round(status.pott / 2))) },
                          { navn: t("Pott", "Pot"), verdi: Math.max(grenser.minHøyTil, Math.min(grenser.maksTil, status.hoyesteInnsats + status.pott)) },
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
                        aria-label={t("Velg innsats", "Choose your bet")}
                        className="poker-glider"
                        style={{ "--fyll": `${((effektivHoyn - grenser.minHøyTil) / Math.max(1, grenser.maksTil - grenser.minHøyTil)) * 100}%` } as CSSProperties}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Quick table emotes */}
              <div className="mt-3 flex items-center justify-between gap-2 border-t-[3px] border-dotted border-[#1d2757] pt-2.5">
                <span className="px-etikett">{t("Reaksjoner", "Reactions")}</span>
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
