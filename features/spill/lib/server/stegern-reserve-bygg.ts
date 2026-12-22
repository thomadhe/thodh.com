// Turns the reserve names (data/stegern-reserve/) into keys for the shards: one entry per key and kind of thing. Runs when
// the shards are built (stegern-skar-bygg.ts), and in tests and scripts with the whole bank (stegern-logikk.ts), never on
// the server.

import bilmodell from "../../data/stegern-reserve/bilmodell.json"
import etternavn from "../../data/stegern-reserve/etternavn.json"
import flyplass from "../../data/stegern-reserve/flyplass.json"
import norskDal from "../../data/stegern-reserve/norsk-dal.json"
import norskFotballspiller from "../../data/stegern-reserve/norsk-fotballspiller.json"
import norskSelskap from "../../data/stegern-reserve/norsk-selskap.json"
import norskSted from "../../data/stegern-reserve/norsk-sted.json"
import stadion from "../../data/stegern-reserve/stadion.json"
import svenskArtist from "../../data/stegern-reserve/svensk-artist.json"
import { omrader } from "../geografi"
import { byggKjente, engelskFor, kanoniser, normaliser, oppgave, type Bank, type ReservePost } from "./stegern-motor"
import { SLAG, type Slag } from "./stegern-slag"

/** [shown name, English name if another, how many Wikipedias have it, other names, places it serves, tags], "|" between names. */
type Rad = [string, string, number, string, string, string?]
const DATA = {
  flyplass,
  stadion,
  bilmodell,
  "norsk-fotballspiller": norskFotballspiller,
  "svensk-artist": svenskArtist,
  "norsk-selskap": norskSelskap,
  "norsk-dal": norskDal,
  "norsk-sted": norskSted,
  etternavn,
} as unknown as Record<string, Rad[]>

const delt = (s: string) => (s ? s.split("|") : [])
/** The keys a name is found by: as written, with its numbers unified, and without a leading "The". */
const nokler = (n: string) => [n, n.replace(/^the /i, "")].flatMap((x) => [normaliser(x), kanoniser(x)])

/** A name of its own goes before any short form or town, however well known that one is. */
const EGET = 1e6
/** A short form ("Oslo" for Oslo lufthavn) goes before a town another airport only serves, unless that one is this much better known. */
const FORSPRANG = 2.5

/**
 * A reserve name's tier: by how many Wikipedias have the thing (`Slag.nivaa`), and never Unikum when the bank's own
 * hand-written lists mention it (`iBanken`): then it is something people think of.
 */
export function nivaaFor(slag: Slag, kjenthet: number, iBanken: boolean): 3 | 4 | 5 {
  if (kjenthet >= slag.nivaa.snedig) return 3
  return slag.nivaa.sjelden === null || kjenthet >= slag.nivaa.sjelden || iBanken ? 4 : 5
}

/** The reserve by key, one entry per kind of thing. A name two things share goes to the best known one. */
export function byggReserve(bank: Bank): Map<string, ReservePost[]> {
  const prompter = bank.allePrompter!()
  const hvor = [byggKjente("no").hvor, byggKjente("en").hvor]
  const iBanken = (k: string) => hvor.some((h) => h.has(k))
  // Everyday words: what the bank writes in lowercase, and Ordbøkene's headwords.
  const { dager, enDager, duell, enDuell } = bank.helhet!()
  const smaaord = new Set((JSON.stringify([dager, enDager, duell, enDuell]).match(/(?<![\p{L}\p{N}])[a-zæøå]\p{L}*/gu) ?? []).map(normaliser))
  const hverdagsord = (k: string) => smaaord.has(k) || bank.erLemma(k)
  const landnavn = new Set(omrader.flatMap((o) => [o.navn, o.en, ...o.svar]).map(normaliser))

  const ut = new Map<string, ReservePost[]>()
  SLAG.forEach((slag, nr) => {
    if (!slag.reserve) return
    // What the lists of these prompts say themselves, right or wrong, in both languages.
    const paLista = new Set<string>()
    const sporsmal = prompter.filter((x) => slag.passer.test(x.tekst))
    for (const s of sporsmal) {
      for (const sprak of ["no", "en"] as const) for (const k of oppgave(s, sprak).indeks.keys()) paLista.add(k)
      for (const n of [s.nei, engelskFor(s)?.nei].flatMap((x) => (x ?? "").split(","))) if (normaliser(n)) paLista.add(normaliser(n))
    }

    // Every key's best owner: a name of its own before a short form or a town, then the best known.
    const eier = new Map<string, { i: number; rang: number }>()
    const { krav } = slag
    const data = krav ? DATA[slag.data ?? slag.id].filter((r) => delt(r[5] ?? "").some((m) => krav.includes(m))) : DATA[slag.data ?? slag.id]
    const ting = data.map(([vis, en, kjenthet, andre, steder], i) => {
      const lov = (n: string, k: string) => k.length >= (slag.minst ?? 3) && !(hverdagsord(k) && kjenthet < slag.hverdagsord) && !slag.ikkeNavn?.test(n)
      const merk = (navn: string[], rang: number, ok: (n: string, k: string) => boolean = () => true) => {
        const egne = new Set<string>()
        for (const n of navn) for (const k of nokler(n)) if (lov(n, k) && ok(n, k)) egne.add(k)
        for (const k of egne) {
          const e = eier.get(k)
          // The rows come best known first, so an equal rank keeps the earlier one.
          if (!e || rang > e.rang) eier.set(k, { i, rang })
        }
        return [...egne]
      }
      if (slag.ikke?.includes(vis)) return null
      const navn = [vis, en, ...delt(andre)].filter(Boolean)
      // A one-word nickname that is an everyday word, or that the bank has for something else, is too loose ("tribune" for
      // a stadium, "Discovery" for a firm).
      const egne = merk(navn, EGET, (n, k) => n === vis || n === en || /\s/.test(n) || paLista.has(k) || !(iBanken(k) || hverdagsord(k)))
      const korte = merk(navn.flatMap((n) => slag.kort?.(n) ?? []), kjenthet * FORSPRANG, (_, k) => !slag.kortBareReserve || paLista.has(k) || !(iBanken(k) || hverdagsord(k)))
      // A town for its airport ("Roma" for Fiumicino). Never a country (Monaco by Nice).
      const byer = merk(delt(steder), kjenthet, (_, k) => !landnavn.has(k))
      return { vis, en, egne, korte: [...korte, ...byer], nivaa: nivaaFor(slag, kjenthet, [...egne, ...byer].some(iBanken)) }
    })
    const poster = ting.map((t, i): ReservePost | null => {
      if (!t) return null
      const lista = [...t.egne, ...t.korte.filter((k) => eier.get(k)?.i === i)].filter((k) => paLista.has(k))
      return [nr, t.vis, t.nivaa, lista.join(" "), t.en]
    })
    // What every one of these prompts has word for word is never looked up here (see `finnTreff`).
    const lister = sporsmal.map((s) => oppgave(s, "no").indeks)
    for (const [k, { i }] of eier) {
      if (lister.every((l) => l.has(k))) continue
      const l = ut.get(k)
      if (l) l.push(poster[i]!)
      else ut.set(k, [poster[i]!])
    }
  })
  return ut
}
