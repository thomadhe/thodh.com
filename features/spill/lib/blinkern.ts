// Blinkern: a press-your-luck board. A light hops around 18 tiles and the player stops it.
// The light is not random: every spin follows one of a few fixed routes from its first tile, like the board
// Michael Larson learned in 1984. Whoever spots the routes can time the stop onto the two gold tiles, which
// always pay the most and give a spin back. Pure logic only, so it can be tested without a browser.

export const KOLONNER = 6
export const RADER = 5
/** Tiles around the edge of a 6 × 5 grid. */
export const RUTER = 2 * KOLONNER + 2 * RADER - 4
export const START_SNURR = 3
export const MAKS_KONK = 3
/** The show runs out of airtime after this many spins, so a cracked pattern can't run forever. */
export const MAKS_SNURR = 40
/** Time between two hops of the light. */
export const HOPP_MS = 300
/** The light rests on its first tile for a moment before it starts hopping, so the route can be read. */
export const STARTPAUSE_MS = 650
/** The YouTube video about Michael Larson that the game comes from. */
export const LARSON_VIDEO = "https://youtu.be/qQwlvFG0SAI"

/** Michael Larson's winnings in dollars, the yardstick for a big run. */
export const LARSON = 110_237

/** The tiles that always show the top prize and an extra spin. */
export const GULLRUTER = [2, 11] as const

/**
 * The five routes. Each starts on its own tile, loops after 16 hops and passes each gold tile once.
 * The tile the light starts on gives the route away, and the hop count from there gives the timing.
 */
export const RUTER_LYS: readonly (readonly number[])[] = [
  [0, 7, 14, 5, 9, 2, 16, 10, 4, 13, 1, 8, 11, 17, 6, 15],
  [6, 13, 3, 17, 11, 0, 9, 15, 4, 12, 7, 2, 14, 5, 10, 16],
  [9, 1, 12, 6, 16, 3, 10, 2, 15, 7, 13, 0, 11, 4, 17, 8],
  [15, 4, 10, 1, 7, 11, 5, 13, 17, 2, 8, 14, 0, 12, 3, 16],
  [3, 14, 8, 0, 11, 16, 6, 12, 1, 9, 2, 17, 5, 10, 13, 7],
]

export type Felt = { type: "kr"; kr: number } | { type: "kr+snurr"; kr: number } | { type: "konk" }

/** Three faces per tile; the faces cycle while the light hops. */
export type Brett = Felt[][]

const KR = [100, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000]
const KR_SNURR = [500, 750, 1000]
const GULL_KR = [3000, 4000, 5000]
const KONK_PER_LAG = 4
const SNURR_PER_LAG = 3
const FASER = 3

export function erGull(rute: number) {
  return (GULLRUTER as readonly number[]).includes(rute)
}

/** Grid cell (0-based row and column) for a tile, clockwise from the top-left corner. */
export function plass(rute: number): { rad: number; kol: number } {
  if (rute < KOLONNER) return { rad: 0, kol: rute }
  const hoyre = rute - KOLONNER
  if (hoyre < RADER - 2) return { rad: hoyre + 1, kol: KOLONNER - 1 }
  const bunn = hoyre - (RADER - 2)
  if (bunn < KOLONNER) return { rad: RADER - 1, kol: KOLONNER - 1 - bunn }
  const venstre = bunn - KOLONNER
  return { rad: RADER - 2 - venstre, kol: 0 }
}

function stokk<T>(liste: T[], rng: () => number) {
  const ut = [...liste]
  for (let i = ut.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[ut[i], ut[j]] = [ut[j], ut[i]]
  }
  return ut
}

const velg = <T>(liste: readonly T[], rng: () => number) => liste[Math.floor(rng() * liste.length)]

/** A new board for one spin: each face layer has four busts and three spin tiles spread over the plain tiles. */
export function lagBrett(rng: () => number = Math.random): Brett {
  const vanlige = Array.from({ length: RUTER }, (_, i) => i).filter((i) => !erGull(i))
  const brett: Brett = Array.from({ length: RUTER }, () => [])
  for (let lag = 0; lag < FASER; lag++) {
    const rekkefolge = stokk(vanlige, rng)
    rekkefolge.forEach((rute, n) => {
      const felt: Felt =
        n < KONK_PER_LAG
          ? { type: "konk" }
          : n < KONK_PER_LAG + SNURR_PER_LAG
            ? { type: "kr+snurr", kr: velg(KR_SNURR, rng) }
            : { type: "kr", kr: velg(KR, rng) }
      brett[rute].push(felt)
    })
    for (const rute of GULLRUTER) brett[rute].push({ type: "kr+snurr", kr: velg(GULL_KR, rng) })
  }
  // The gold tiles keep one prize for the whole spin, so they never flicker.
  for (const rute of GULLRUTER) brett[rute] = brett[rute].map(() => brett[rute][0])
  return brett
}

/** What a tile shows after `hopp` hops. Faces change every second hop, out of step from tile to tile. */
export function feltPa(brett: Brett, rute: number, hopp: number): Felt {
  const faser = brett[rute]
  return faser[(Math.floor(hopp / 2) + rute) % faser.length]
}

/** The tile the light is on after `hopp` hops of a route. */
export function lysPa(rute: number, hopp: number) {
  const vei = RUTER_LYS[rute]
  return vei[hopp % vei.length]
}

export type Slutt = "tatt" | "ute" | "tom" | "tak"

export type Stand = {
  pott: number
  snurr: number
  konk: number
  /** Times the gold tiles were hit this game. */
  gull: number
  /** Spins used. */
  brukt: number
  slutt: Slutt | null
}

export const nyStand = (): Stand => ({ pott: 0, snurr: START_SNURR, konk: 0, gull: 0, brukt: 0, slutt: null })

/** The game after the light stops on `felt` (tile `rute`). */
export function land(stand: Stand, felt: Felt, rute: number): Stand {
  if (stand.slutt || stand.snurr <= 0) return stand
  const neste: Stand = { ...stand, snurr: stand.snurr - 1, brukt: stand.brukt + 1 }
  if (felt.type === "konk") {
    neste.pott = 0
    neste.konk += 1
    if (neste.konk >= MAKS_KONK) return { ...neste, slutt: "ute" }
  } else {
    neste.pott += felt.kr
    if (felt.type === "kr+snurr") neste.snurr += 1
    if (erGull(rute)) neste.gull += 1
  }
  if (neste.snurr <= 0) neste.slutt = "tom"
  else if (neste.brukt >= MAKS_SNURR) neste.slutt = "tak"
  return neste
}

/** Spins the player can still take: the ones earned, but never past the airtime cap. */
export function snurrIgjen(stand: Stand) {
  return Math.max(0, Math.min(stand.snurr, MAKS_SNURR - stand.brukt))
}

/** Stop and keep the pot. */
export function taPotten(stand: Stand): Stand {
  return stand.slutt ? stand : { ...stand, slutt: "tatt" }
}

/** What the player walks away with. */
export function gevinst(stand: Stand) {
  return stand.slutt === "ute" ? 0 : stand.pott
}
