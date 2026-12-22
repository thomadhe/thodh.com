// 6/7-stegern's engine (./stegern-motor.ts) with the whole bank in memory, for the tests and scripts. Pages and
// routes use ./stegern.ts, which loads only the parts a request needs.

import { createHash } from "node:crypto"
import { stegernDager, stegernDagerFiler } from "../../data/stegern"
import ekstraSvarData from "../../data/stegern/ekstra-svar.json"
import { enStegernDagerFiler } from "../../data/stegern/en"
import type { EnSp } from "../../data/stegern/en-typer"
import ordbankBoyingData from "../../data/stegern/ordbank-boying.json"
import { stegernDuellBank, stegernDuellFiler } from "../../data/stegern-duell"
import { enStegernDuellFiler } from "../../data/stegern-duell/en"
import type { StegernSporsmal } from "../../data/stegern/typer"
import { brukBank, type Bank, type EkstraSvar, type ReservePost } from "./stegern-motor"
import { byggReserve } from "./stegern-reserve-bygg"

export * from "./stegern-motor"

const EKSTRA_SVAR = ekstraSvarData as Record<string, EkstraSvar>
const ORDBANK_BOYING = ordbankBoyingData as Record<string, string | string[]>

let engelskKart: WeakMap<StegernSporsmal, EnSp> | null = null
function engelsk(s: StegernSporsmal) {
  if (!engelskKart) {
    engelskKart = new WeakMap()
    for (const [f, fil] of stegernDagerFiler.entries()) {
      for (const [i, d] of fil.entries()) {
        const e = enStegernDagerFiler[f]?.[i]
        if (!e) continue
        d.sporsmal.forEach((q, j) => e.sporsmal?.[j] && engelskKart!.set(q, e.sporsmal[j]))
        if (e.finale) engelskKart.set(d.finale, e.finale)
      }
    }
    for (const [f, fil] of stegernDuellFiler.entries()) {
      for (const [i, q] of fil.entries()) {
        const e = enStegernDuellFiler[f]?.[i]
        if (e) engelskKart.set(q, e)
      }
    }
  }
  return engelskKart.get(s)
}

let lemmaer: Set<string> | null = null
function erLemma(t: string) {
  if (!lemmaer) {
    lemmaer = new Set()
    for (const g of Object.values(ORDBANK_BOYING)) for (const x of typeof g === "string" ? [g] : g) lemmaer.add(x)
  }
  return lemmaer.has(t)
}

let ordbankAvtrykk: string | null = null
let reserveKart: Map<string, ReservePost[]> | null = null
/** The whole reserve by key, built the first time it is asked. */
export const reserve = () => (reserveKart ??= byggReserve(helBank))
let reserveAvtrykk: string | null = null

export const helBank: Bank = {
  antallDager: stegernDager.length,
  dag: (i) => stegernDager[i],
  antallDuell: stegernDuellBank.length,
  duell: (i) => stegernDuellBank[i],
  engelsk,
  ekstra: (tekst) => (Object.hasOwn(EKSTRA_SVAR, tekst) ? EKSTRA_SVAR[tekst] : undefined),
  boying: (t) => (Object.hasOwn(ORDBANK_BOYING, t) ? ORDBANK_BOYING[t] : undefined),
  erLemma,
  ordbankAvtrykk: () => (ordbankAvtrykk ??= createHash("sha256").update(JSON.stringify(ordbankBoyingData)).digest("base64url")),
  reserve: (k) => reserve().get(k),
  reserveAvtrykk: () => (reserveAvtrykk ??= createHash("sha256").update(JSON.stringify([...reserve()])).digest("base64url").slice(0, 16)),
  allePrompter: () => [...stegernDager.flatMap((d) => [...d.sporsmal, d.finale]), ...stegernDuellBank],
  helhet: () => ({ dager: stegernDager, enDager: enStegernDagerFiler, duell: stegernDuellBank, enDuell: enStegernDuellFiler, ekstra: ekstraSvarData }),
}

brukBank(helBank)
