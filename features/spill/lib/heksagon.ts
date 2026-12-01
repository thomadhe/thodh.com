// Rules for Heksagonal jakt (our HexHunt): hex sizes, how the zoom picks one, feedback and points.
// Shared by the page and the server. The H3 grid itself lives in heksagon-celler.ts, so this stays light.

/** Hex sizes, coarse to fine: the index is the H3 resolution. `zoom` is the map zoom where it starts, as in HexHunt.
 * `navn` and `en` are the level's name in Norwegian and English. */
export const NIVAER = [
  { navn: "Vid", en: "Wide", zoom: 0, poeng: 80, km2: 4_250_000 },
  { navn: "Region", en: "Region", zoom: 2.6, poeng: 120, km2: 607_000 },
  { navn: "Fokus", en: "Focus", zoom: 4.2, poeng: 155, km2: 86_800 },
  { navn: "Presis", en: "Precise", zoom: 5.8, poeng: 180, km2: 12_400 },
  { navn: "Ekspert", en: "Expert", zoom: 7.4, poeng: 200, km2: 1_770 },
] as const

export const MAKS_POENG = NIVAER[NIVAER.length - 1].poeng

/** How far past a level's zoom the map must go before the level changes, so it doesn't flicker at the edge. */
const SLINGRING = 0.35

/** The level for a map zoom, moving step by step from the current one; a view of the whole world is always Vid. */
export function nivaaForZoom(zoom: number, forrige: number, helVerden = false) {
  if (helVerden) return 0
  let n = Math.min(Math.max(forrige, 0), NIVAER.length - 1)
  while (n < NIVAER.length - 1 && zoom >= NIVAER[n + 1].zoom + SLINGRING) n++
  while (n > 0 && zoom < NIVAER[n].zoom - SLINGRING) n--
  return n
}

export function avstandKm(a: readonly [number, number], b: readonly [number, number]) {
  const rad = Math.PI / 180
  const dLat = (b[0] - a[0]) * rad
  const dLng = (b[1] - a[1]) * rad
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)))
}

export type Utfall = "funnet" | "het" | "varm" | "lunken" | "kald"

/** `km` in hex sizes (√area) of a level: the measure of the feedback, as in HexHunt. */
const iHekser = (nivaa: number, km: number) => km / Math.sqrt(NIVAER[nivaa].km2)

/** Feedback for a miss `km` from the hex centre. */
export function utfallForAvstand(nivaa: number, km: number): Exclude<Utfall, "funnet"> {
  const forhold = iHekser(nivaa, km)
  return forhold <= 1.5 ? "het" : forhold <= 3 ? "varm" : forhold <= 6 ? "lunken" : "kald"
}

/** About how many hexes away a miss `km` from the hex centre is, in the feedback's measure; within one of the
 * count on the grid. */
export const heksUnna = (nivaa: number, km: number) => Math.max(1, Math.round(iHekser(nivaa, km)))

/** What each feedback means in hexes away, for the legend. Rounding puts 3 and 6 on both sides of a boundary. */
export const UNNA: Record<Exclude<Utfall, "funnet">, string> = { het: "1", varm: "2–3", lunken: "3–6", kald: "6+" }

/** Feedback names in Norwegian and English. */
export const UTFALL_NAVN: Record<Utfall, { no: string; en: string }> = {
  funnet: { no: "Funnet", en: "Found" },
  het: { no: "Het", en: "Hot" },
  varm: { no: "Varm", en: "Warm" },
  lunken: { no: "Lunken", en: "Lukewarm" },
  kald: { no: "Kald", en: "Cold" },
}

/** Share of the level's points kept for the round's last guess. */
const TREFF: Record<Utfall, number> = { funnet: 1, het: 0.6, varm: 0.3, lunken: 0, kald: 0 }
const FORSOK = [1, 0.8, 0.6]

/** Points for a round that ended with `utfall` on guess number `forsok` (0-based) at `nivaa`. */
export function rundePoeng(utfall: Utfall, nivaa: number, forsok: number) {
  const grunn = Math.round(NIVAER[nivaa].poeng * TREFF[utfall])
  return grunn > 0 ? Math.max(1, Math.round(grunn * FORSOK[Math.min(forsok, 2)])) : 0
}
