// Pure Texas Hold'em table state machine: seats, blinds (including heads-up), betting rounds,
// minimum raises, side pots, split pots, rebuys, and session ledger ("Kveldens regnskap").
// Kept free of React and network so every rule can be exhaustively unit tested.

import { lesFigur, STANDARD_FIGUR, type Figur } from "../duell/figur"
import { erHeltall, erObjekt, erTekst, NAVN_MAKS, type GrunnStatus } from "../duell/rom"
import { erGyldigKort, vurderHand, type HandKategori } from "./kort"

export const POKER_MIN = 2
export const POKER_MAKS = 8

export const START_STACK_VALG = [500, 1000, 2000, 5000] as const
export const BLIND_VALG = [5, 10, 25, 50] as const
export const TID_VALG = [0, 30, 60, 90] as const

export type PokerInnstillinger = {
  startStack: number
  litenBlind: number
  /** Seconds per turn; 0 disables the turn timer. */
  tidSek: number
  /** Only the owner's friends (logged in, with a seat pass) may sit at the table. */
  bareVenner: boolean
}

export const STANDARD_INNSTILLINGER: PokerInnstillinger = {
  startStack: 1000,
  litenBlind: 10,
  tidSek: 60,
  bareVenner: false,
}

/** How long a seated player may be gone from the room on their turn before the host checks or folds for them. */
export const BORTE_MS = 15_000

export type PokerFase = "lobby" | "preflop" | "flop" | "turn" | "river" | "showdown" | "oppgjor"

export type SpillerHandlingType = "fold" | "check" | "call" | "raise"

export type SpillerHandling =
  | { type: "fold" }
  | { type: "check" }
  | { type: "call" }
  | { type: "raise"; til: number }

export type PokerSpiller = {
  id: string
  navn: string
  figur: Figur
  /** Current chip stack. */
  stack: number
  /** Total chips bought in across start + rebuys (for "Kveldens regnskap"). */
  innkjop: number
  /** Chips put into the current betting street. */
  gateInnsats: number
  /** Total chips put into the current hand across all streets (used for side pots). */
  handInnsats: number
  /** Whether this player is dealt into the current hand (false for mid-hand joiners or busted players). */
  iHand: boolean
  foldet: boolean
  allIn: boolean
  /** Whether this player has had a chance to act since the last full bet/raise on this street. */
  handlet: boolean
  /** Short badge of last action in this street ("Check", "Call 40", "Raise 120", "All-in", "Fold"). */
  sisteHandling: string
}

export type AvslortHand = {
  id: string
  kort: [number, number]
  navn?: string
  verdi?: number
  kategori?: HandKategori
  besteFem?: number[]
}

export type VinnerUtbetaling = {
  id: string
  gevinst: number
  handNavn: string
  /** The hand's name in English (left out by tables from before English was added). */
  handNavnEn?: string
  besteFem?: number[]
}

export type PokerStatus = GrunnStatus & {
  /** Monotonic hand counter (0 in lobby, 1 for first hand, ...). */
  runde: number
  /** Version within the hand, incremented on every state change. */
  v: number
  fase: PokerFase
  innstillinger: PokerInnstillinger
  spillere: PokerSpiller[]
  /** Index into `spillere` of the current dealer button. */
  dealerIdx: number
  /** Index into `spillere` whose turn it is (-1 when no player is acting). */
  turIdx: number
  /** Server-signed token for the current hand's deck (holds salt + seated ids, zero cards). */
  handToken: string
  /** Server-signed token for the current board (flop/turn/river). */
  gateToken: string
  /** Community cards currently face-up on the felt (0, 3, 4 or 5). */
  bord: number[]
  /** Total chips in the pot across all streets of the current hand. */
  pott: number
  /** Highest bet on the current street. */
  hoyesteInnsats: number
  /** Minimum raise increment on the current street (starts at big blind). */
  minHoyning: number
  /** Server epoch ms when the current player's turn expires (null if timer disabled or no turn). */
  turFrist: number | null
  /** Players who have revealed their cards (at showdown or voluntary flex after uncontested win). */
  avslorte: AvslortHand[]
  /** Winners and payouts for the finished hand (populated in `oppgjor`). */
  vinnere: VinnerUtbetaling[]
  /** Short status headline shown in the centre of the table. */
  melding: string
  /**
   * The same headline in English. The host writes both, since every player picks their own language; empty from a
   * table that predates it, and the Norwegian one is shown then.
   */
  meldingEn: string
  /** The friends-only table's owner: an opaque server reference and a display name (null until a logged-in host sets it). */
  eier: { ref: string; navn: string } | null
}

export function startPokerStatus(innstillinger: PokerInnstillinger = STANDARD_INNSTILLINGER): PokerStatus {
  return {
    runde: 0,
    v: 0,
    fase: "lobby",
    innstillinger,
    spillere: [],
    dealerIdx: 0,
    turIdx: -1,
    handToken: "",
    gateToken: "",
    bord: [],
    pott: 0,
    hoyesteInnsats: 0,
    minHoyning: innstillinger.litenBlind * 2,
    turFrist: null,
    avslorte: [],
    vinnere: [],
    melding: "",
    meldingEn: "",
    eier: null,
  }
}

/** Next index in `spillere` matching `pred`, wrapping clockwise after `fraIdx`. */
function nesteIndeks(spillere: PokerSpiller[], fraIdx: number, pred: (s: PokerSpiller) => boolean): number {
  const n = spillere.length
  if (n === 0) return -1
  for (let steg = 1; steg <= n; steg++) {
    const i = (fraIdx + steg + n) % n
    if (pred(spillere[i])) return i
  }
  return -1
}

export function aktiveIHand(spillere: PokerSpiller[]) {
  return spillere.filter((s) => s.iHand && !s.foldet)
}

export function kanHandleIHand(spillere: PokerSpiller[]) {
  return spillere.filter((s) => s.iHand && !s.foldet && !s.allIn)
}

/** Syncs the lobby/seated player roster with currently present players while preserving stacks & buy-ins. */
export function synkSpillere(
  status: PokerStatus,
  tilstede: { id: string; navn: string; figur: Figur }[],
  /** Who may sit (friends-only tables); in the lobby, seated players who may not are taken off. */
  tillatt: (id: string) => boolean = () => true,
): PokerStatus {
  const eksisterende = new Map(status.spillere.map((s) => [s.id, s]))
  const nyeSpillere: PokerSpiller[] = []

  // Keep already-seated players first (even if momentarily reconnecting mid-hand)
  for (const s of status.spillere) {
    const oppdatert = tilstede.find((t) => t.id === s.id)
    if (status.fase === "lobby" && !tillatt(s.id)) continue
    if (oppdatert) {
      nyeSpillere.push({ ...s, navn: oppdatert.navn || s.navn, figur: oppdatert.figur })
    } else if (status.fase !== "lobby") {
      // Keep seated during active session so ledger & stacks stay intact
      nyeSpillere.push(s)
    }
  }

  // Append newly arrived players up to POKER_MAKS
  for (const t of tilstede) {
    if (eksisterende.has(t.id) || nyeSpillere.length >= POKER_MAKS || !tillatt(t.id)) continue
    nyeSpillere.push({
      id: t.id,
      navn: t.navn || `Spiller ${nyeSpillere.length + 1}`,
      figur: t.figur,
      stack: status.innstillinger.startStack,
      innkjop: status.innstillinger.startStack,
      gateInnsats: 0,
      handInnsats: 0,
      iHand: false,
      foldet: false,
      allIn: false,
      handlet: false,
      sisteHandling: "",
    })
  }

  return { ...status, v: status.v + 1, spillere: nyeSpillere }
}

/** Buy-ins allowed per player for the whole table: the start stack plus one rebuy. */
export const MAKS_INNKJOP = 2

/** Whether a busted player may buy in again. */
export function kanKjopeInn(status: PokerStatus, s: Pick<PokerSpiller, "stack" | "innkjop">) {
  return s.stack === 0 && s.innkjop < MAKS_INNKJOP * status.innstillinger.startStack
}

/** Gives a busted player a fresh buy-in between hands, if they have buy-ins left. */
export function rebuySpiller(status: PokerStatus, spillerId: string): PokerStatus {
  if (status.fase !== "lobby" && status.fase !== "oppgjor") return status
  const belop = status.innstillinger.startStack
  const spillere = status.spillere.map((s) => {
    if (s.id !== spillerId) return s
    if (!kanKjopeInn(status, s)) return s
    return { ...s, stack: belop, innkjop: s.innkjop + belop, sisteHandling: `Rebuy +${belop}` }
  })
  return { ...status, v: status.v + 1, spillere }
}

/** The table is decided: one player has all the chips and nobody busted can rebuy. */
export function bordetErAvgjort(status: PokerStatus) {
  const medSjetonger = status.spillere.filter((s) => s.stack > 0).length
  return status.spillere.length >= POKER_MIN && medSjetonger === 1 && !status.spillere.some((s) => kanKjopeInn(status, s))
}

/** Starts a new hand (preflop) with blinds posted and dealer rotated clockwise. */
export function startNyHand(
  status: PokerStatus,
  handToken: string,
  naMs: number,
  /** Who is dealt in (they must have chips); the rest sit this hand out. All with chips when left out. */
  deltakere?: readonly string[],
): PokerStatus {
  const erMed = (s: PokerSpiller) => s.stack > 0 && (!deltakere || deltakere.includes(s.id))
  const medSjetonger = status.spillere.filter(erMed)
  if (medSjetonger.length < POKER_MIN) return status

  const sb = status.innstillinger.litenBlind
  const bb = sb * 2
  const nesteRunde = status.runde + 1

  // Reset per-hand fields
  const spillere: PokerSpiller[] = status.spillere.map((s) => ({
    ...s,
    gateInnsats: 0,
    handInnsats: 0,
    iHand: erMed(s),
    foldet: !erMed(s),
    allIn: false,
    handlet: false,
    sisteHandling: s.stack > 0 && !erMed(s) ? "Sitter over" : "",
  }))

  // Rotate dealer to next eligible player (first hand uses first eligible seat)
  const dealerIdx =
    status.runde === 0
      ? spillere.findIndex((s) => s.iHand)
      : nesteIndeks(spillere, status.dealerIdx, (s) => s.iHand)

  const antallMed = spillere.filter((s) => s.iHand).length
  // Heads-up rule: dealer posts Small Blind and acts first pre-flop!
  const sbIdx = antallMed === 2 ? dealerIdx : nesteIndeks(spillere, dealerIdx, (s) => s.iHand)
  const bbIdx = nesteIndeks(spillere, sbIdx, (s) => s.iHand)

  let pott = 0
  const trekk = (idx: number, belop: number, etikett: string) => {
    const s = spillere[idx]
    const faktisk = Math.min(s.stack, belop)
    s.stack -= faktisk
    s.gateInnsats += faktisk
    s.handInnsats += faktisk
    if (s.stack === 0) s.allIn = true
    s.sisteHandling = s.allIn ? `All-in ${faktisk}` : `${etikett} ${faktisk}`
    pott += faktisk
  }

  trekk(sbIdx, sb, "SB")
  trekk(bbIdx, bb, "BB")

  const hoyesteInnsats = Math.max(spillere[sbIdx].gateInnsats, spillere[bbIdx].gateInnsats)
  const forsteTur = nesteIndeks(spillere, bbIdx, (s) => s.iHand && !s.foldet && !s.allIn)
  const kanSpilleVidere = kanHandleIHand(spillere).length >= 2 || (kanHandleIHand(spillere).length === 1 && spillere[forsteTur]?.gateInnsats < hoyesteInnsats)
  const turIdx = kanSpilleVidere ? forsteTur : -1

  return {
    ...status,
    runde: nesteRunde,
    v: 1,
    fase: "preflop",
    spillere,
    dealerIdx,
    turIdx,
    handToken,
    gateToken: "",
    bord: [],
    pott,
    hoyesteInnsats,
    minHoyning: bb,
    turFrist: turIdx >= 0 && status.innstillinger.tidSek > 0 ? naMs + status.innstillinger.tidSek * 1000 : null,
    avslorte: [],
    vinnere: [],
    melding: `Hånd #${nesteRunde} · Blinds ${sb}/${bb}`,
    meldingEn: `Hand #${nesteRunde} · Blinds ${sb}/${bb}`,
  }
}

/** Legal betting bounds for a player whose turn it is. */
export function handlingsGrenser(status: PokerStatus, spillerId: string) {
  const s = status.spillere[status.turIdx]
  if (!s || s.id !== spillerId) return null
  const aSyne = Math.max(0, status.hoyesteInnsats - s.gateInnsats)
  const kanPass = aSyne === 0
  const maksTil = s.gateInnsats + s.stack
  const minHøyTil = Math.min(maksTil, status.hoyesteInnsats + status.minHoyning)
  // A player who has acted and since only faced an all-in for less than a full raise may call or fold, not re-raise
  // (a full raise sets everyone's `handlet` back to false).
  const kanHoyne = maksTil > status.hoyesteInnsats && !(s.handlet && aSyne > 0)
  return { aSyne: Math.min(aSyne, s.stack), kanPass, minHøyTil, maksTil, kanHoyne }
}

/**
 * What the host does for the player whose turn it is, if anything: check (or fold, facing a bet) when their clock
 * has run out, or when they have been gone from the room for BORTE_MS, so a dropped phone never freezes the table.
 */
export function autoHandling(status: PokerStatus, naMs: number, borteSiden: number | null): SpillerHandling | null {
  if (status.fase !== "preflop" && status.fase !== "flop" && status.fase !== "turn" && status.fase !== "river") return null
  const s = status.spillere[status.turIdx]
  if (!s) return null
  const tidUte = status.turFrist !== null && naMs > status.turFrist + 600
  const borte = borteSiden !== null && naMs - borteSiden >= BORTE_MS
  if (!tidUte && !borte) return null
  return handlingsGrenser(status, s.id)?.kanPass ? { type: "check" } : { type: "fold" }
}

/**
 * What identifies the decision a player is making: the hand, street, seat, the bet to face and the pot. A player's
 * action carries it, so the host never applies a resent action to a later turn.
 */
export function turNokkel(status: Pick<PokerStatus, "runde" | "fase" | "turIdx" | "hoyesteInnsats" | "pott">) {
  return `${status.runde}|${status.fase}|${status.turIdx}|${status.hoyesteInnsats}|${status.pott}`
}

/** True when the current betting street is finished (everyone remaining has acted & matched or is all-in). */
export function erGateFerdig(status: PokerStatus): boolean {
  const aktive = aktiveIHand(status.spillere)
  if (aktive.length <= 1) return true
  if (status.turIdx === -1) return true
  return false
}

/** Applies a player's fold / check / call / raise action and advances turn (or finishes the street/hand). */
export function utforHandling(
  status: PokerStatus,
  spillerId: string,
  handling: SpillerHandling,
  naMs: number,
): PokerStatus {
  if (status.fase !== "preflop" && status.fase !== "flop" && status.fase !== "turn" && status.fase !== "river") {
    return status
  }
  const idx = status.turIdx
  const aktiv = status.spillere[idx]
  if (!aktiv || aktiv.id !== spillerId || aktiv.foldet || aktiv.allIn || !aktiv.iHand) return status

  const spillere = status.spillere.map((s) => ({ ...s }))
  const s = spillere[idx]
  let pott = status.pott
  let hoyesteInnsats = status.hoyesteInnsats
  let minHoyning = status.minHoyning
  let melding = status.melding
  let meldingEn = status.meldingEn

  const aSyne = Math.max(0, hoyesteInnsats - s.gateInnsats)

  if (handling.type === "fold") {
    s.foldet = true
    s.handlet = true
    s.sisteHandling = "Fold"
    melding = `${s.navn} foldet`
    meldingEn = `${engelskNavn(s.navn)} folded`
  } else if (handling.type === "check") {
    if (aSyne > 0) return status
    s.handlet = true
    s.sisteHandling = "Check"
    melding = `${s.navn} checket`
    meldingEn = `${engelskNavn(s.navn)} checked`
  } else if (handling.type === "call") {
    const betaler = Math.min(s.stack, aSyne)
    s.stack -= betaler
    s.gateInnsats += betaler
    s.handInnsats += betaler
    pott += betaler
    if (s.stack === 0) s.allIn = true
    s.handlet = true
    s.sisteHandling = betaler === 0 ? "Check" : s.allIn ? `All-in ${s.gateInnsats}` : `Call ${s.gateInnsats}`
    melding = betaler === 0 ? `${s.navn} checket` : s.allIn ? `${s.navn} gikk all-in!` : `${s.navn} callet ${s.gateInnsats}`
    meldingEn = betaler === 0 ? `${engelskNavn(s.navn)} checked` : s.allIn ? `${engelskNavn(s.navn)} went all-in!` : `${engelskNavn(s.navn)} called ${s.gateInnsats}`
  } else if (handling.type === "raise") {
    // Betting is not reopened for this player: only an all-in for less than a full raise came since they acted.
    if (s.handlet) return status
    const maksTil = s.gateInnsats + s.stack
    const onsket = Math.floor(handling.til)
    if (!Number.isFinite(onsket) || onsket <= hoyesteInnsats) return status
    const faktiskTil = Math.min(maksTil, onsket)
    const erAllIn = faktiskTil === maksTil
    const okning = faktiskTil - hoyesteInnsats
    // Must meet minimum raise unless going all-in for less
    if (!erAllIn && okning < minHoyning) return status
    const leggerInn = faktiskTil - s.gateInnsats
    s.stack -= leggerInn
    s.gateInnsats = faktiskTil
    s.handInnsats += leggerInn
    pott += leggerInn
    if (s.stack === 0) s.allIn = true
    s.handlet = true
    if (okning >= minHoyning) {
      minHoyning = okning
    }
    const varNull = hoyesteInnsats === 0
    hoyesteInnsats = faktiskTil
    // A full raise reopens the betting for everyone else. An all-in for less does not: they still have to match it
    // (their stake is below the new high), but may only call or fold.
    if (okning >= status.minHoyning) {
      for (let i = 0; i < spillere.length; i++) {
        if (i !== idx && spillere[i].iHand && !spillere[i].foldet && !spillere[i].allIn) {
          spillere[i].handlet = false
        }
      }
    }
    s.sisteHandling = s.allIn ? `All-in ${faktiskTil}` : varNull ? `Bet ${faktiskTil}` : `Raise ${faktiskTil}`
    melding = s.allIn
      ? `${s.navn} gikk all-in (${faktiskTil})!`
      : varNull
        ? `${s.navn} bettet ${faktiskTil}`
        : `${s.navn} raiset til ${faktiskTil}`
    meldingEn = s.allIn
      ? `${engelskNavn(s.navn)} went all-in (${faktiskTil})!`
      : varNull
        ? `${engelskNavn(s.navn)} bet ${faktiskTil}`
        : `${engelskNavn(s.navn)} raised to ${faktiskTil}`
  }

  // Check if everyone else folded → immediate uncontested win!
  const gjenstaende = aktiveIHand(spillere)
  if (gjenstaende.length === 1) {
    const vinner = gjenstaende[0]
    vinner.stack += pott
    return {
      ...status,
      v: status.v + 1,
      fase: "oppgjor",
      spillere,
      turIdx: -1,
      pott,
      hoyesteInnsats,
      minHoyning,
      turFrist: null,
      vinnere: [{ id: vinner.id, gevinst: pott, handNavn: "Alle andre foldet", handNavnEn: "Everyone else folded" }],
      melding: `${vinner.navn} vant ${pott} (alle andre foldet)`,
      meldingEn: `${engelskNavn(vinner.navn)} won ${pott} (everyone else folded)`,
    }
  }

  // Find next player who still needs to act on this street
  const nesteTur = nesteIndeks(
    spillere,
    idx,
    (p) => p.iHand && !p.foldet && !p.allIn && (!p.handlet || p.gateInnsats < hoyesteInnsats),
  )

  return {
    ...status,
    v: status.v + 1,
    spillere,
    turIdx: nesteTur,
    pott,
    hoyesteInnsats,
    minHoyning,
    turFrist: nesteTur >= 0 && status.innstillinger.tidSek > 0 ? naMs + status.innstillinger.tidSek * 1000 : null,
    melding,
    meldingEn,
  }
}

/** Opens the next community street (flop / turn / river) once the current betting round is done. */
export function apneNesteGate(
  status: PokerStatus,
  nesteFase: "flop" | "turn" | "river",
  bord: number[],
  gateToken: string,
  naMs: number,
): PokerStatus {
  const spillere = status.spillere.map((s) => ({
    ...s,
    gateInnsats: 0,
    handlet: false,
    sisteHandling: s.foldet ? "Fold" : s.allIn ? "All-in" : "",
  }))
  const kanHandle = kanHandleIHand(spillere)
  // If fewer than 2 players can bet (all-in runout), turIdx stays -1 so the next street flips automatically
  const turIdx = kanHandle.length >= 2 ? nesteIndeks(spillere, status.dealerIdx, (s) => s.iHand && !s.foldet && !s.allIn) : -1
  const faseNavn = nesteFase === "flop" ? "Flop" : nesteFase === "turn" ? "Turn" : "River"
  return {
    ...status,
    v: status.v + 1,
    fase: nesteFase,
    spillere,
    turIdx,
    bord,
    gateToken,
    hoyesteInnsats: 0,
    minHoyning: status.innstillinger.litenBlind * 2,
    turFrist: turIdx >= 0 && status.innstillinger.tidSek > 0 ? naMs + status.innstillinger.tidSek * 1000 : null,
    melding: `${faseNavn} på bordet`,
    meldingEn: `${faseNavn} on the board`,
  }
}

/** Transitions from finished river into showdown (waiting for active players to reveal their signed hole cards). */
export function startShowdown(status: PokerStatus): PokerStatus {
  return {
    ...status,
    v: status.v + 1,
    fase: "showdown",
    turIdx: -1,
    turFrist: null,
    melding: "Showdown – kortene snus!",
    meldingEn: "Showdown – cards up!",
  }
}

export type SidePott = { belop: number; berettigede: string[] }

/**
 * Computes main pot and all side pots from total per-player hand contributions (`handInnsats`).
 * Folded players contribute chips to pots they put money into, but are never eligible to win them.
 */
export function beregnPotter(spillere: Pick<PokerSpiller, "id" | "handInnsats" | "foldet" | "iHand">[]): SidePott[] {
  const nivaer = [...new Set(spillere.filter((s) => s.handInnsats > 0).map((s) => s.handInnsats))].sort((a, b) => a - b)
  const potter: SidePott[] = []
  let forrige = 0
  for (const grense of nivaer) {
    const steg = grense - forrige
    let belop = 0
    const berettigede: string[] = []
    for (const s of spillere) {
      if (s.handInnsats >= grense) {
        belop += steg
        if (s.iHand && !s.foldet) berettigede.push(s.id)
      }
    }
    if (belop > 0 && berettigede.length > 0) {
      // Merge consecutive pots with identical eligible players (e.g. folded dead money)
      const siste = potter[potter.length - 1]
      if (siste && siste.berettigede.length === berettigede.length && siste.berettigede.every((id, i) => id === berettigede[i])) {
        siste.belop += belop
      } else {
        potter.push({ belop, berettigede })
      }
    }
    forrige = grense
  }
  return potter
}

/**
 * Settles showdown using server-verified hand evaluations, splitting main & side pots accurately.
 * Odd chips on split pots go clockwise starting left of the dealer button (standard poker rule).
 */
export function fullforShowdown(
  status: PokerStatus,
  vurderinger: (AvslortHand & { verdi: number; navn: string; navnEn?: string; besteFem: number[] })[],
): PokerStatus {
  const etterId = new Map(vurderinger.map((v) => [v.id, v]))
  const spillere = status.spillere.map((s) => ({ ...s }))
  const potter = beregnPotter(spillere)
  const gevinstPerId = new Map<string, number>()

  // Clockwise priority order starting left of the dealer button (for odd chips on split pots)
  const n = spillere.length
  const rekkefolge = Array.from({ length: n }, (_, k) => spillere[(status.dealerIdx + 1 + k) % n].id)

  for (const pott of potter) {
    const medVurdering = pott.berettigede.filter((id) => etterId.has(id))
    if (medVurdering.length === 0) continue
    let maksVerdi = -1
    for (const id of medVurdering) {
      const v = etterId.get(id)!.verdi
      if (v > maksVerdi) maksVerdi = v
    }
    const vinnere = medVurdering
      .filter((id) => etterId.get(id)!.verdi === maksVerdi)
      .sort((a, b) => rekkefolge.indexOf(a) - rekkefolge.indexOf(b))

    const del = Math.floor(pott.belop / vinnere.length)
    let rest = pott.belop - del * vinnere.length
    for (const id of vinnere) {
      const ekstra = rest > 0 ? 1 : 0
      if (rest > 0) rest--
      gevinstPerId.set(id, (gevinstPerId.get(id) ?? 0) + del + ekstra)
    }
  }

  for (const s of spillere) {
    const g = gevinstPerId.get(s.id) ?? 0
    if (g > 0) s.stack += g
  }

  const vinnere: VinnerUtbetaling[] = [...gevinstPerId.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, gevinst]) => {
      const v = etterId.get(id)!
      return { id, gevinst, handNavn: v.navn, handNavnEn: engelskHandNavn(v), besteFem: v.besteFem }
    })

  const hoved = vinnere[0]
  const hovedNavn = spillere.find((s) => s.id === hoved?.id)?.navn ?? "Vinner"
  const melding =
    vinnere.length > 1
      ? `Delt pott! ${vinnere.map((v) => spillere.find((s) => s.id === v.id)?.navn ?? "").join(" & ")}`
      : hoved
        ? `${hovedNavn} vant ${hoved.gevinst} · ${hoved.handNavn}`
        : "Hånden er over"
  const navnListe = vinnere.map((v) => engelskNavn(spillere.find((s) => s.id === v.id)?.navn ?? "")).join(" & ")
  const meldingEn =
    vinnere.length > 1
      ? `Split pot! ${navnListe}`
      : hoved
        ? `${engelskNavn(spillere.find((s) => s.id === hoved.id)?.navn ?? "Winner")} won ${hoved.gevinst} · ${hoved.handNavnEn ?? hoved.handNavn}`
        : "Hand over"

  return {
    ...status,
    v: status.v + 1,
    fase: "oppgjor",
    spillere,
    turIdx: -1,
    turFrist: null,
    avslorte: vurderinger,
    vinnere,
    melding,
    meldingEn,
  }
}

/** The English hand name from the server's verdict, or worked out from its best five cards if it has none. */
function engelskHandNavn(v: { navn: string; navnEn?: string; besteFem: number[] }) {
  if (typeof v.navnEn === "string" && v.navnEn) return v.navnEn
  try {
    return vurderHand(v.besteFem).navnEn
  } catch {
    return v.navn
  }
}

/** A name in English: a nameless player gets "Spiller 2" from the host, which reads "Player 2" in English. */
export function engelskNavn(navn: string) {
  const m = /^Spiller (\d)$/.exec(navn)
  return m ? `Player ${m[1]}` : navn
}

/** A player's name in the reader's language (only the host's stand-in names differ). */
export function visNavn(navn: string, en: boolean) {
  return en ? engelskNavn(navn) : navn
}

/** The badges `sisteHandling` holds are poker English already, all but sitting out. */
export function handlingEtikett(sisteHandling: string, en: boolean) {
  return en && sisteHandling === "Sitter over" ? "Sitting out" : sisteHandling
}

/** The table's headline in the reader's language (a table from before English was added has only Norwegian). */
export function statusMelding(status: Pick<PokerStatus, "melding" | "meldingEn">, en: boolean) {
  return en && status.meldingEn ? status.meldingEn : status.melding
}

/** Next street after the current betting round finishes, or "showdown" after river. */
export function nesteGateEtter(fase: PokerFase): "flop" | "turn" | "river" | "showdown" | null {
  if (fase === "preflop") return "flop"
  if (fase === "flop") return "turn"
  if (fase === "turn") return "river"
  if (fase === "river") return "showdown"
  return null
}

/** Ledger rows for "Kveldens regnskap" (net chips relative to total buy-ins). */
export function regnskap(spillere: PokerSpiller[]) {
  return [...spillere]
    .map((s) => ({
      id: s.id,
      navn: s.navn,
      figur: s.figur,
      stack: s.stack,
      innkjop: s.innkjop,
      netto: s.stack - s.innkjop,
    }))
    .sort((a, b) => b.netto - a.netto || b.stack - a.stack)
}

// ---- Safe deserialization of status broadcast over Realtime ----

const FASER = new Set<PokerFase>(["lobby", "preflop", "flop", "turn", "river", "showdown", "oppgjor"])

export function lesPokerStatus(x: unknown): PokerStatus | null {
  if (!erObjekt(x)) return null
  if (!erHeltall(x.runde, 0, 100_000) || !erHeltall(x.v, 0, 1_000_000)) return null
  if (typeof x.fase !== "string" || !FASER.has(x.fase as PokerFase)) return null
  if (!erObjekt(x.innstillinger)) return null
  const inn = x.innstillinger
  if (!erHeltall(inn.startStack, 100, 100_000) || !erHeltall(inn.litenBlind, 1, 10_000) || !erHeltall(inn.tidSek, 0, 120)) return null
  let eier: PokerStatus["eier"] = null
  if (x.eier !== null && x.eier !== undefined) {
    if (!erObjekt(x.eier) || !erTekst(x.eier.ref, 40) || !x.eier.ref || !erTekst(x.eier.navn, 40)) return null
    eier = { ref: x.eier.ref, navn: x.eier.navn }
  }
  if (!Array.isArray(x.spillere) || x.spillere.length > POKER_MAKS) return null

  const spillere: PokerSpiller[] = []
  for (const s of x.spillere) {
    if (
      !erObjekt(s) ||
      !erTekst(s.id, 40) ||
      !s.id ||
      !erTekst(s.navn, NAVN_MAKS + 4) ||
      !erHeltall(s.stack, 0, 10_000_000) ||
      !erHeltall(s.innkjop, 0, 10_000_000) ||
      !erHeltall(s.gateInnsats, 0, 10_000_000) ||
      !erHeltall(s.handInnsats, 0, 10_000_000) ||
      typeof s.iHand !== "boolean" ||
      typeof s.foldet !== "boolean" ||
      typeof s.allIn !== "boolean" ||
      typeof s.handlet !== "boolean" ||
      !erTekst(s.sisteHandling, 40)
    ) {
      return null
    }
    spillere.push({
      id: s.id,
      navn: s.navn,
      figur: lesFigur(s.figur) ?? STANDARD_FIGUR,
      stack: s.stack,
      innkjop: s.innkjop,
      gateInnsats: s.gateInnsats,
      handInnsats: s.handInnsats,
      iHand: s.iHand,
      foldet: s.foldet,
      allIn: s.allIn,
      handlet: s.handlet,
      sisteHandling: s.sisteHandling,
    })
  }

  if (
    !erHeltall(x.dealerIdx, 0, Math.max(0, spillere.length - 1)) ||
    !erHeltall(x.turIdx, -1, spillere.length - 1) ||
    !erTekst(x.handToken, 2400) ||
    !erTekst(x.gateToken, 2400) ||
    !Array.isArray(x.bord) ||
    x.bord.length > 5 ||
    !x.bord.every(erGyldigKort) ||
    !erHeltall(x.pott, 0, 100_000_000) ||
    !erHeltall(x.hoyesteInnsats, 0, 100_000_000) ||
    !erHeltall(x.minHoyning, 1, 100_000_000) ||
    !(x.turFrist === null || (typeof x.turFrist === "number" && Number.isFinite(x.turFrist))) ||
    !Array.isArray(x.avslorte) ||
    !Array.isArray(x.vinnere) ||
    !erTekst(x.melding, 160) ||
    !(x.meldingEn === undefined || erTekst(x.meldingEn, 160))
  ) {
    return null
  }

  const avslorte: AvslortHand[] = []
  for (const a of x.avslorte) {
    if (!erObjekt(a) || !erTekst(a.id, 40) || !Array.isArray(a.kort) || a.kort.length !== 2 || !a.kort.every(erGyldigKort)) return null
    avslorte.push({
      id: a.id,
      kort: [a.kort[0], a.kort[1]],
      navn: typeof a.navn === "string" ? a.navn.slice(0, 80) : undefined,
      verdi: typeof a.verdi === "number" && Number.isFinite(a.verdi) ? a.verdi : undefined,
      kategori: erHeltall(a.kategori, 0, 8) ? (a.kategori as HandKategori) : undefined,
      besteFem: Array.isArray(a.besteFem) && a.besteFem.every(erGyldigKort) ? a.besteFem : undefined,
    })
  }

  const vinnere: VinnerUtbetaling[] = []
  for (const w of x.vinnere) {
    if (!erObjekt(w) || !erTekst(w.id, 40) || !erHeltall(w.gevinst, 0, 100_000_000) || !erTekst(w.handNavn, 80)) return null
    vinnere.push({
      id: w.id,
      gevinst: w.gevinst,
      handNavn: w.handNavn,
      handNavnEn: erTekst(w.handNavnEn, 80) && w.handNavnEn ? w.handNavnEn : undefined,
      besteFem: Array.isArray(w.besteFem) && w.besteFem.every(erGyldigKort) ? w.besteFem : undefined,
    })
  }

  return {
    runde: x.runde,
    v: x.v,
    fase: x.fase as PokerFase,
    innstillinger: { startStack: inn.startStack, litenBlind: inn.litenBlind, tidSek: inn.tidSek, bareVenner: inn.bareVenner === true && eier !== null },
    spillere,
    dealerIdx: x.dealerIdx,
    turIdx: x.turIdx,
    handToken: x.handToken,
    gateToken: x.gateToken,
    bord: [...x.bord],
    pott: x.pott,
    hoyesteInnsats: x.hoyesteInnsats,
    minHoyning: x.minHoyning,
    turFrist: x.turFrist,
    avslorte,
    vinnere,
    melding: x.melding,
    meldingEn: typeof x.meldingEn === "string" ? x.meldingEn : "",
    eier,
  }
}
