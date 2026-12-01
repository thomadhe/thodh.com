// Pure Texas Hold'em card model and exact 5–7 card hand evaluator.
// Card encoding: 0..51 where rank = c % 13 (0=2 .. 8=10, 9=J, 10=Q, 11=K, 12=A)
// and suit = Math.floor(c / 13) (0=♠, 1=♥, 2=♦, 3=♣).

export type KortFarge = 0 | 1 | 2 | 3

export const RANG_TEGN = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const
export const FARGE_SYMBOL = ["♠", "♥", "♦", "♣"] as const

const RANG_NAVN_ENTALL = [
  "to",
  "tre",
  "fire",
  "fem",
  "seks",
  "sju",
  "åtte",
  "ni",
  "ti",
  "knekt",
  "dame",
  "konge",
  "ess",
] as const

const RANG_NAVN_FLERTALL = [
  "toere",
  "treere",
  "firere",
  "femmere",
  "seksere",
  "sjuere",
  "åttere",
  "niere",
  "tiere",
  "knekter",
  "damer",
  "konger",
  "ess",
] as const

const RANK_NAME = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"] as const

const RANK_PLURAL = ["twos", "threes", "fours", "fives", "sixes", "sevens", "eights", "nines", "tens", "jacks", "queens", "kings", "aces"] as const

export const kortRang = (c: number) => c % 13
export const kortFarge = (c: number) => Math.floor(c / 13) as KortFarge
export const erRoddFarge = (c: number) => {
  const f = kortFarge(c)
  return f === 1 || f === 2
}
export const erGyldigKort = (c: unknown): c is number => typeof c === "number" && Number.isInteger(c) && c >= 0 && c < 52
export const formaterKort = (c: number) => `${RANG_TEGN[kortRang(c)]}${FARGE_SYMBOL[kortFarge(c)]}`

export type HandKategori = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export type HandVurdering = {
  /** 0 = High card .. 8 = Straight/Royal flush. */
  kategori: HandKategori
  /** Comparable integer score; higher always wins. */
  verdi: number
  /** The exact 5 cards forming the best hand, sorted most significant first. */
  besteFem: number[]
  /** Human-readable Norwegian hand description. */
  navn: string
  /** The same description in English. */
  navnEn: string
}

const P1 = 16
const P2 = 256
const P3 = 4096
const P4 = 65536
const P5 = 1048576

function pakk(kategori: HandKategori, r0: number, r1 = 0, r2 = 0, r3 = 0, r4 = 0) {
  return kategori * P5 + r0 * P4 + r1 * P3 + r2 * P2 + r3 * P1 + r4
}

function navnForFem(kategori: HandKategori, r: number[]): string {
  switch (kategori) {
    case 8:
      return r[0] === 12 ? "Royal flush!" : `Straight flush til ${RANG_NAVN_ENTALL[r[0]]}`
    case 7:
      return `Fire like, ${RANG_NAVN_FLERTALL[r[0]]}`
    case 6:
      return `Fullt hus, ${RANG_NAVN_FLERTALL[r[0]]} over ${RANG_NAVN_FLERTALL[r[1]]}`
    case 5:
      return `Flush, ${RANG_NAVN_ENTALL[r[0]]} høy`
    case 4:
      return `Straight til ${RANG_NAVN_ENTALL[r[0]]}`
    case 3:
      return `Tre like, ${RANG_NAVN_FLERTALL[r[0]]}`
    case 2:
      return `To par, ${RANG_NAVN_FLERTALL[r[0]]} og ${RANG_NAVN_FLERTALL[r[1]]}`
    case 1:
      return `Par i ${RANG_NAVN_FLERTALL[r[0]]}`
    default:
      return `Høyt kort, ${RANG_NAVN_ENTALL[r[0]]}`
  }
}

function nameForFive(kategori: HandKategori, r: number[]): string {
  switch (kategori) {
    case 8:
      return r[0] === 12 ? "Royal flush!" : `Straight flush, ${RANK_NAME[r[0]]} high`
    case 7:
      return `Four of a kind, ${RANK_PLURAL[r[0]]}`
    case 6:
      return `Full house, ${RANK_PLURAL[r[0]]} full of ${RANK_PLURAL[r[1]]}`
    case 5:
      return `Flush, ${RANK_NAME[r[0]]} high`
    case 4:
      return `Straight, ${RANK_NAME[r[0]]} high`
    case 3:
      return `Three of a kind, ${RANK_PLURAL[r[0]]}`
    case 2:
      return `Two pair, ${RANK_PLURAL[r[0]]} and ${RANK_PLURAL[r[1]]}`
    case 1:
      return `Pair of ${RANK_PLURAL[r[0]]}`
    default:
      return `High card, ${RANK_NAME[r[0]]}`
  }
}

/** Both languages' names, so the server's verdict carries the English one too. */
function navnBegge(kategori: HandKategori, r: number[]) {
  return { navn: navnForFem(kategori, r), navnEn: nameForFive(kategori, r) }
}

/** Evaluates an exact 5-card hand. */
function vurderFem(fem: number[]): HandVurdering {
  // Sort descending by rank
  const sortert = [...fem].sort((a, b) => kortRang(b) - kortRang(a))
  const ranger = sortert.map(kortRang)
  const flush = sortert.every((c) => kortFarge(c) === kortFarge(sortert[0]))

  // Check straight (including A-2-3-4-5 wheel)
  const unike = new Set(ranger)
  let straightHoy = -1
  if (unike.size === 5) {
    if (ranger[0] - ranger[4] === 4) {
      straightHoy = ranger[0]
    } else if (ranger[0] === 12 && ranger[1] === 3 && ranger[2] === 2 && ranger[3] === 1 && ranger[4] === 0) {
      straightHoy = 3 // 5-high wheel
    }
  }

  if (flush && straightHoy >= 0) {
    const ordnet = straightHoy === 3 ? [...sortert.slice(1), sortert[0]] : sortert
    return {
      kategori: 8,
      verdi: pakk(8, straightHoy),
      besteFem: ordnet,
      ...navnBegge(8, [straightHoy]),
    }
  }

  // Group counts by rank
  const antall = new Map<number, number[]>()
  for (const c of sortert) {
    const r = kortRang(c)
    const l = antall.get(r)
    if (l) l.push(c)
    else antall.set(r, [c])
  }
  const grupper = [...antall.entries()].sort((a, b) => b[1].length - a[1].length || b[0] - a[0])
  const ordnet = grupper.flatMap(([, cs]) => cs)
  const m = grupper.map(([, cs]) => cs.length)
  const gR = grupper.map(([r]) => r)

  if (m[0] === 4) {
    return { kategori: 7, verdi: pakk(7, gR[0], gR[1]), besteFem: ordnet, ...navnBegge(7, gR) }
  }
  if (m[0] === 3 && m[1] === 2) {
    return { kategori: 6, verdi: pakk(6, gR[0], gR[1]), besteFem: ordnet, ...navnBegge(6, gR) }
  }
  if (flush) {
    return { kategori: 5, verdi: pakk(5, ranger[0], ranger[1], ranger[2], ranger[3], ranger[4]), besteFem: sortert, ...navnBegge(5, ranger) }
  }
  if (straightHoy >= 0) {
    const sOrdnet = straightHoy === 3 ? [...sortert.slice(1), sortert[0]] : sortert
    return { kategori: 4, verdi: pakk(4, straightHoy), besteFem: sOrdnet, ...navnBegge(4, [straightHoy]) }
  }
  if (m[0] === 3) {
    return { kategori: 3, verdi: pakk(3, gR[0], gR[1], gR[2]), besteFem: ordnet, ...navnBegge(3, gR) }
  }
  if (m[0] === 2 && m[1] === 2) {
    return { kategori: 2, verdi: pakk(2, gR[0], gR[1], gR[2]), besteFem: ordnet, ...navnBegge(2, gR) }
  }
  if (m[0] === 2) {
    return { kategori: 1, verdi: pakk(1, gR[0], gR[1], gR[2], gR[3]), besteFem: ordnet, ...navnBegge(1, gR) }
  }
  return {
    kategori: 0,
    verdi: pakk(0, ranger[0], ranger[1], ranger[2], ranger[3], ranger[4]),
    besteFem: sortert,
    ...navnBegge(0, ranger),
  }
}

/** Finds the best 5-card Texas Hold'em hand from 5 to 7 cards. */
export function vurderHand(kort: number[]): HandVurdering {
  if (kort.length < 5 || kort.length > 7) throw new Error(`Forventet 5–7 kort, fikk ${kort.length}`)
  if (kort.length === 5) return vurderFem(kort)
  let beste: HandVurdering | null = null
  const n = kort.length
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const v = vurderFem([kort[a], kort[b], kort[c], kort[d], kort[e]])
            if (!beste || v.verdi > beste.verdi) beste = v
          }
        }
      }
    }
  }
  return beste!
}
