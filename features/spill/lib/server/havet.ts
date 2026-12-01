import "server-only"

import { stokk } from "../dag"
import { land } from "../geografi"
import { egenskaper } from "../geografi-egenskaper"
import { erJaNei, KATEGORIER } from "../havet-kategorier"

// Havet (our GeoZee): nine countries arrive one at a time and each goes into one of nine categories
// worth 0–100 points. The best possible total is found with an exact assignment over all orders.

export type HavetKategori = { id: string; navn: string; regel: string; navnEn: string; regelEn: string; ikon: string }
export type HavetOppgave = { land: string[]; kategorier: HavetKategori[]; poeng: number[][]; maks: number }

/** Best total over all ways of giving each country its own category (bitmask DP, 9 × 2⁹ states). */
function beste(poeng: number[][]) {
  const n = poeng.length
  const dp = new Array<number>(1 << n).fill(-1)
  dp[0] = 0
  for (let maske = 0; maske < 1 << n; maske++) {
    if (dp[maske] < 0) continue
    let i = 0
    for (let m = maske; m; m &= m - 1) i++
    if (i >= n) continue
    for (let k = 0; k < n; k++) {
      if (maske & (1 << k)) continue
      const ny = maske | (1 << k)
      dp[ny] = Math.max(dp[ny], dp[maske] + poeng[i][k])
    }
  }
  return dp[(1 << n) - 1]
}

/** Can every country get its own category worth at least `min` points? (Perfect matching, same DP.) */
function kanFordeles(poeng: number[][], min: number) {
  const n = poeng.length
  const nadd = new Uint8Array(1 << n)
  nadd[0] = 1
  for (let maske = 0; maske < 1 << n; maske++) {
    if (!nadd[maske]) continue
    let i = 0
    for (let m = maske; m; m &= m - 1) i++
    if (i >= n) continue
    for (let k = 0; k < n; k++) if (!(maske & (1 << k)) && poeng[i][k] >= min) nadd[maske | (1 << k)] = 1
  }
  return nadd[(1 << n) - 1] === 1
}

const kjent = land.filter((l) => l.befolkning >= 1_500_000 && egenskaper[l.id])

/** A placement counts as fitting from this many points. */
const PASSER = 40

/** Today's nine countries, nine categories and the score table. */
export function dagensHavet(dato: string): HavetOppgave {
  for (let forsok = 0; ; forsok++) {
    const binare = stokk(KATEGORIER.filter(erJaNei), `havet:${dato}:${forsok}:b`).slice(0, 4)
    const tall = stokk(KATEGORIER.filter((k) => !erJaNei(k)), `havet:${dato}:${forsok}:t`).slice(0, 5)
    const kategorier = stokk([...binare, ...tall], `havet:${dato}:${forsok}:rekke`)
    const valgte = stokk(kjent, `havet:${dato}:${forsok}:land`).slice(0, 9)
    const poeng = valgte.map((l) => kategorier.map((k) => k.poeng(l)))
    // There must be a way to give every country a category it fits, so a full board without a zero
    // (indeed with at least 40 points each) is always possible. Falls back to "no zeros" if that's rare.
    if (!kanFordeles(poeng, forsok < 300 ? PASSER : 1) && forsok < 600) continue
    return {
      land: valgte.map((l) => l.id),
      kategorier: kategorier.map(({ id, navn, regel, navnEn, regelEn, ikon }) => ({ id, navn, regel, navnEn, regelEn, ikon })),
      poeng,
      maks: beste(poeng),
    }
  }
}
