import "server-only"
import type { Sprak } from "@/lib/sprak"
import { leggTilDager } from "../dag"
import { STEGERN_START } from "../stegern"
import { kilde } from "./stegern-lastere"
import * as M from "./stegern-motor"
import { EKSTRA, latBank } from "./stegern-skar"

// The answer lists stay on the server; pages and routes reach them through here. Only the parts of the bank a request
// needs are loaded (see stegern-skar.ts), so anything that reads the bank is async.
const bank = latBank(kilde)
M.brukBank(bank)

export {
  finaleBillett,
  harFinaleBillett,
  harKvittering,
  kanSpillesStegern,
  kvittering,
  lesSprak,
  normaliser,
  sjetteNr,
  stegernSum,
} from "./stegern-motor"

/** The keys a text is first looked up by (see `kjor`). */
function nokler(tekst: string) {
  return [M.normaliser(tekst), M.kanoniser(tekst), M.raaNokkel(tekst)]
}

/**
 * Runs `f` once the day of `dato`, the open-data extras of its prompt `nr` and the shards of `nokler` are loaded, and
 * then whatever else it turns out to need. Loading the likely parts at once spares `kjor` a run per part.
 */
async function med<T>(dato: string, nr: number | null, nokler: string[], f: () => T): Promise<T> {
  const i = M.dagIndeks(dato)
  await bank.forbered([], [i])
  const s = nr === null ? null : await M.kjor(() => (nr === 6 ? bank.dag(i).finale : bank.dag(i).sporsmal[nr]))
  await bank.forbered(s ? [EKSTRA + s.tekst, ...nokler] : nokler)
  return M.kjor(f)
}

export const erRepris = M.erRepris
/** The week's days are loaded first, then every prompt's extras at once (one by one they would each wait). */
export async function bankVersjon(dato: string) {
  const dager = Array.from({ length: M.VERSJON_DAGER }, (_, i) => leggTilDager(dato, -i))
    .filter((d) => d >= STEGERN_START)
    .map(M.dagIndeks)
  await bank.forbered([], dager)
  const sporsmal = await M.kjor(() => dager.flatMap((i) => [...bank.dag(i).sporsmal, bank.dag(i).finale]))
  await bank.forbered(sporsmal.map((s) => EKSTRA + s.tekst))
  return M.kjor(() => M.bankVersjon(dato))
}
export const dagensSporsmal = (dato: string) => med(dato, null, [], () => M.dagensSporsmal(dato))
export const dagensSporsmalEn = (dato: string) => med(dato, null, [], () => M.dagensSporsmalEn(dato))
export const finaleTekst = (dato: string) => med(dato, null, [], () => M.finaleTekst(dato))
export const finaleTekstEn = (dato: string) => med(dato, null, [], () => M.finaleTekstEn(dato))
export const vurderSvar = (dato: string, nr: number, tekst: string, sprak?: Sprak) => med(dato, nr, nokler(tekst), () => M.vurderSvar(dato, nr, tekst, sprak))
// Most suggestions need no bank-wide list at all (see `forslagForOppgave`), so no keys are loaded ahead.
export const forslagFor = (dato: string, nr: number, tekst: string, sprak?: Sprak) => med(dato, nr, [], () => M.forslagFor(dato, nr, tekst, sprak))
export async function erIkkeOrd(tekst: string) {
  await bank.forbered(tekst.split(/[^\p{L}\p{N}]+/u).map(M.normaliser))
  return M.kjor(() => M.erIkkeOrd(tekst))
}
export const erGjentatt = (dato: string, tidligere: string, svar: string, sprak?: Sprak) =>
  med(dato, M.sjetteNr(dato) - 1, [...nokler(tidligere), ...nokler(svar)], () => M.erGjentatt(dato, tidligere, svar, sprak))
export const rettHopp = (dato: string, dm: Readonly<Record<string, number>>, svar: readonly M.LagretSvar[], sprak?: Sprak) =>
  med(dato, null, svar.flatMap((s) => nokler(s.svar)), () => M.rettHopp(dato, dm, svar, sprak))
export const rettAvviste = (dato: string, dm: Readonly<Record<string, number>>, avvist: Readonly<Record<string, readonly string[]>>, sprak?: Sprak) =>
  med(dato, null, Object.values(avvist).flat().flatMap(nokler), () => M.rettAvviste(dato, dm, avvist, sprak))
export const duellSporsmal = (kode: string, runde: number, antall?: number) => M.kjor(() => M.duellSporsmal(kode, runde, undefined, antall))
export const erDuellSporsmal = (dato: string, nr: number) => M.erDuellSporsmal(dato, nr)
export async function stegernDuellDom(p: Parameters<typeof M.stegernDuellDom>[0]) {
  const na = Date.now()
  const dom = () => M.stegernDuellDom(p, na)
  if (p.dato !== M.BANK) return med(p.dato, p.nr, nokler(p.svar), dom)
  await bank.forbered(nokler(p.svar))
  return M.kjor(dom)
}
