// Turns the reserve names (data/stegern-reserve/) into keys for the shards: one entry per key and kind of thing. Runs when
// the shards are built (stegern-skar-bygg.ts), and in tests and scripts with the whole bank (stegern-logikk.ts), never on
// the server.

import artist from "../../data/stegern-reserve/artist.json"
import barnebokforfatter from "../../data/stegern-reserve/barnebokforfatter.json"
import basketballspiller from "../../data/stegern-reserve/basketballspiller.json"
import begivenhet from "../../data/stegern-reserve/begivenhet.json"
import bilmodell from "../../data/stegern-reserve/bilmodell.json"
import biolog from "../../data/stegern-reserve/biolog.json"
import bokser from "../../data/stegern-reserve/bokser.json"
import bukt from "../../data/stegern-reserve/bukt.json"
import by from "../../data/stegern-reserve/by.json"
import countryartist from "../../data/stegern-reserve/countryartist.json"
import dyr from "../../data/stegern-reserve/dyr.json"
import elektroniskArtist from "../../data/stegern-reserve/elektronisk-artist.json"
import elv from "../../data/stegern-reserve/elv.json"
import eplesort from "../../data/stegern-reserve/eplesort.json"
import etternavn from "../../data/stegern-reserve/etternavn.json"
import fantasyForfatter from "../../data/stegern-reserve/fantasy-forfatter.json"
import filmkomponist from "../../data/stegern-reserve/filmkomponist.json"
import filmselskap from "../../data/stegern-reserve/filmselskap.json"
import fjell from "../../data/stegern-reserve/fjell.json"
import fjellkjede from "../../data/stegern-reserve/fjellkjede.json"
import flyplass from "../../data/stegern-reserve/flyplass.json"
import flyselskap from "../../data/stegern-reserve/flyselskap.json"
import flytype from "../../data/stegern-reserve/flytype.json"
import forfatter from "../../data/stegern-reserve/forfatter.json"
import fornoyelsespark from "../../data/stegern-reserve/fornoyelsespark.json"
import foss from "../../data/stegern-reserve/foss.json"
import fotballklubb from "../../data/stegern-reserve/fotballklubb.json"
import fotballtrener from "../../data/stegern-reserve/fotballtrener.json"
import friidrettsutover from "../../data/stegern-reserve/friidrettsutover.json"
import fysiker from "../../data/stegern-reserve/fysiker.json"
import gate from "../../data/stegern-reserve/gate.json"
import golfspiller from "../../data/stegern-reserve/golfspiller.json"
import grotte from "../../data/stegern-reserve/grotte.json"
import idrettsutover from "../../data/stegern-reserve/idrettsutover.json"
import innsjo from "../../data/stegern-reserve/innsjo.json"
import ishockeyspiller from "../../data/stegern-reserve/ishockeyspiller.json"
import jazzmusiker from "../../data/stegern-reserve/jazzmusiker.json"
import kanal from "../../data/stegern-reserve/kanal.json"
import kirke from "../../data/stegern-reserve/kirke.json"
import kjemiker from "../../data/stegern-reserve/kjemiker.json"
import kunstner from "../../data/stegern-reserve/kunstner.json"
import magasin from "../../data/stegern-reserve/magasin.json"
import matematiker from "../../data/stegern-reserve/matematiker.json"
import motorsykkelmerke from "../../data/stegern-reserve/motorsykkelmerke.json"
import museum from "../../data/stegern-reserve/museum.json"
import musiker from "../../data/stegern-reserve/musiker.json"
import musikkfestival from "../../data/stegern-reserve/musikkfestival.json"
import mytologi from "../../data/stegern-reserve/mytologi.json"
import navn from "../../data/stegern-reserve/navn.json"
import norskDal from "../../data/stegern-reserve/norsk-dal.json"
import norskFotballspiller from "../../data/stegern-reserve/norsk-fotballspiller.json"
import norskHandballspiller from "../../data/stegern-reserve/norsk-handballspiller.json"
import norskSelskap from "../../data/stegern-reserve/norsk-selskap.json"
import norskSted from "../../data/stegern-reserve/norsk-sted.json"
import oy from "../../data/stegern-reserve/oy.json"
import oygruppe from "../../data/stegern-reserve/oygruppe.json"
import park from "../../data/stegern-reserve/park.json"
import person from "../../data/stegern-reserve/person.json"
import plass from "../../data/stegern-reserve/plass.json"
import polfarer from "../../data/stegern-reserve/polfarer.json"
import rapper from "../../data/stegern-reserve/rapper.json"
import romfartoy from "../../data/stegern-reserve/romfartoy.json"
import selskap from "../../data/stegern-reserve/selskap.json"
import severdighet from "../../data/stegern-reserve/severdighet.json"
import skip from "../../data/stegern-reserve/skip.json"
import skyskraper from "../../data/stegern-reserve/skyskraper.json"
import slott from "../../data/stegern-reserve/slott.json"
import stadion from "../../data/stegern-reserve/stadion.json"
import stedIsland from "../../data/stegern-reserve/sted-island.json"
import sund from "../../data/stegern-reserve/sund.json"
import svenskArtist from "../../data/stegern-reserve/svensk-artist.json"
import svommer from "../../data/stegern-reserve/svommer.json"
import sykkelritt from "../../data/stegern-reserve/sykkelritt.json"
import syklist from "../../data/stegern-reserve/syklist.json"
import tegneserieskaper from "../../data/stegern-reserve/tegneserieskaper.json"
import tennisspiller from "../../data/stegern-reserve/tennisspiller.json"
import universitet from "../../data/stegern-reserve/universitet.json"
import utenlandskFotballspiller from "../../data/stegern-reserve/utenlandsk-fotballspiller.json"
import verdenssted from "../../data/stegern-reserve/verdenssted.json"
import vokalgruppe from "../../data/stegern-reserve/vokalgruppe.json"
import { omrader } from "../geografi"
import { byggKjente, engelskFor, kanoniser, noklerFor, normaliser, type Bank, type ReservePost } from "./stegern-motor"
import { SLAG, stedsform, type Slag } from "./stegern-slag"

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
  barnebokforfatter,
  bokser,
  countryartist,
  dyr,
  "elektronisk-artist": elektroniskArtist,
  elv,
  eplesort,
  "fantasy-forfatter": fantasyForfatter,
  filmkomponist,
  filmselskap,
  fjellkjede,
  flyselskap,
  flytype,
  fornoyelsespark,
  foss,
  fotballklubb,
  friidrettsutover,
  golfspiller,
  innsjo,
  jazzmusiker,
  kanal,
  magasin,
  motorsykkelmerke,
  museum,
  musikkfestival,
  "norsk-handballspiller": norskHandballspiller,
  oygruppe,
  rapper,
  romfartoy,
  severdighet,
  skip,
  slott,
  sykkelritt,
  syklist,
  tennisspiller,
  "utenlandsk-fotballspiller": utenlandskFotballspiller,
  oy,
  sund,
  bukt,
  fjell,
  plass,
  gate,
  skyskraper,
  kirke,
  park,
  universitet,
  grotte,
  fysiker,
  kjemiker,
  matematiker,
  biolog,
  polfarer,
  tegneserieskaper,
  svommer,
  basketballspiller,
  ishockeyspiller,
  fotballtrener,
  vokalgruppe,
  "sted-island": stedIsland,
  by,
  artist,
  musiker,
  kunstner,
  forfatter,
  idrettsutover,
  person,
  verdenssted,
  selskap,
  begivenhet,
  mytologi,
  navn,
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
      for (const sprak of ["no", "en"] as const) for (const k of noklerFor(s, sprak).keys()) paLista.add(k)
      for (const n of [s.nei, engelskFor(s)?.nei].flatMap((x) => (x ?? "").split(","))) if (normaliser(n)) paLista.add(normaliser(n))
    }

    // Every key's best owner: a name of its own before a short form or a town, then the best known.
    const eier = new Map<string, { i: number; rang: number }>()
    const { krav } = slag
    const data = krav ? DATA[slag.data ?? slag.id].filter((r) => delt(r[5] ?? "").some((m) => krav.includes(m))) : DATA[slag.data ?? slag.id]
    const ting = data.map(([egentlig, en, kjenthet, andre, steder], i) => {
      // An animal on S is shown by its name on S.
      const vis = slag.bareNorsk ? ([egentlig, ...delt(andre)].find((n) => !slag.ikkeNavn?.test(n)) ?? "") : egentlig
      const lov = (n: string, k: string) => k.length >= (slag.minst ?? 3) && !(hverdagsord(k) && kjenthet < slag.hverdagsord) && !slag.ikkeNavn?.test(n) && !(slag.ikkeLand && landnavn.has(k) && !paLista.has(k))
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
      if (!vis || slag.ikke?.includes(vis)) return null
      const navn = [vis, slag.bareNorsk ? "" : en, ...delt(andre)].filter(Boolean)
      // A one-word nickname that is an everyday word, or that the bank has for something else, is too loose ("tribune" for
      // a stadium, "Discovery" for a firm).
      const egne = merk(navn, EGET, (n, k) => n === vis || n === en || /\s/.test(n) || paLista.has(k) || !((iBanken(k) && !slag.kallenavn) || hverdagsord(k)))
      const korte = merk((slag.etternavn ? [vis, en].filter(Boolean) : navn).flatMap((n) => slag.kort?.(n) ?? []), kjenthet * FORSPRANG, (_, k) =>
        paLista.has(k) || slag.trygg?.test(k) || !(slag.kortBareReserve || (slag.etternavn && kjenthet < slag.nivaa.snedig)) || !(iBanken(k) || hverdagsord(k)))
      // A town for its airport ("Roma" for Fiumicino). Never a country (Monaco by Nice).
      const byer = merk(delt(steder), kjenthet, (_, k) => !landnavn.has(k))
      return { vis, en, egne, korte: [...korte, ...byer], nivaa: nivaaFor(slag, kjenthet, [...egne, ...byer].some(iBanken)) }
    })
    // Other spellings of a place the lists have.
    const former = new Map<string, string[]>()
    if (slag.stedsnavn) for (const k of paLista) former.set(stedsform(k), [...(former.get(stedsform(k)) ?? []), k])
    const poster = ting.map((t, i): ReservePost | null => {
      if (!t) return null
      const sammeSted = slag.stedsnavn ? t.egne.flatMap((k) => former.get(stedsform(k)) ?? []) : []
      const lista = [...new Set([...t.egne, ...t.korte.filter((k) => eier.get(k)?.i === i), ...sammeSted])].filter((k) => paLista.has(k))
      // Its own name before a nickname: Stevenage is on the list before "The Boro", which is also Middlesbrough's.
      const eget = normaliser(t.vis).slice(0, 5)
      lista.sort((a, b) => Number(b.startsWith(eget)) - Number(a.startsWith(eget)))
      return [nr, t.vis, t.nivaa, lista.join(" "), t.en]
    })
    // What every one of these prompts has word for word is never looked up here (see `finnTreff`).
    const lister = sporsmal.map((s) => noklerFor(s, "no"))
    for (const [k, { i }] of eier) {
      if (lister.every((l) => l.has(k))) continue
      const l = ut.get(k)
      if (l) l.push(poster[i]!)
      else ut.set(k, [poster[i]!])
    }
  })
  return ut
}
