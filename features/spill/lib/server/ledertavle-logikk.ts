// Pure leaderboard aggregation, tie-breaking, signature verification and client-game replay helpers.
// Kept free of "server-only" so unit tests can import and verify every rule directly.

import {
  formaterTall,
  formaterTidSek,
  SEIERHERRE_SPILL,
  TAVLE_META,
  type ServerSpillId,
  type SpillVinnerKort,
  type TavleMetrikk,
  type TavleOppforing,
  type TotaltOppforing,
} from "../sosial"
import { verifiserResultatRad } from "./resultat-signatur"

export type RaTavleRad = {
  bruker_id: string
  visningsnavn: string
  dato: string
  status: "vunnet" | "tapt" | "ferdig"
  poeng: number | string | null
  forsok: number | null
  hint_antall: number
  tid_sek: number | null
  signatur: string | null
}

function tilTall(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

function avrund(n: number, desimaler = 1): number {
  const f = 10 ** desimaler
  return Math.round(n * f) / f
}

function formaterDesimal(n: number, maks = 1): string {
  return formaterTall(n, "no", maks)
}

function formaterDesimalEn(n: number, maks = 1): string {
  return formaterTall(n, "en", maks)
}

const flertall = (n: number, en: string, flere: string) => (n === 1 ? en : flere)

function erGyldigRad(spillId: ServerSpillId, r: RaTavleRad, krevSignatur: boolean): boolean {
  if (!krevSignatur) return true
  const poeng = tilTall(r.poeng)
  return verifiserResultatRad(
    {
      userId: r.bruker_id,
      spillId,
      dato: String(r.dato).slice(0, 10),
      status: r.status,
      poeng,
      forsok: r.forsok,
      hintAntall: r.hint_antall,
      tidSek: r.tid_sek,
    },
    r.signatur,
  )
}

/** First day on which time and guesses break each other's ties in places and placement points (see `sekundarMetrikk`). */
export const SKILL_FRA = "2026-12-12"

/** The value that splits a tie on `metrikk`: guesses after time in Anelsesløs, time after tries in Omriss, and the reverse. */
function sekundarMetrikk(spillId: ServerSpillId, metrikk: TavleMetrikk): "snittTidSek" | "snittForsok" | null {
  if (spillId !== "anelseslos" && spillId !== "omriss") return null
  if (metrikk === "tid") return "snittForsok"
  if (metrikk === "forsok") return "snittTidSek"
  return null
}

export function aggregerLedertavle(
  spillId: ServerSpillId,
  rader: RaTavleRad[],
  megId: string | null,
  metrikk: TavleMetrikk,
  krevSignatur: boolean,
  /** Day view: list players who played but didn't solve it (or solved Anelsesløs with a hint) at the bottom, without placement points. */
  visIkkeLost = false,
): TavleOppforing[] {
  const meta = TAVLE_META[spillId]
  const valgtMetrikk: TavleMetrikk = meta.metrikker.includes(metrikk) ? metrikk : meta.standard

  type Samler = {
    brukerId: string
    visningsnavn: string
    lost: number
    fullfort: number
    tidSum: number
    tidAntall: number
    hintSum: number
    hintAntall: number
    forsokSum: number
    forsokAntall: number
    feilSum: number
    feilAntall: number
    poengSum: number
    poengAntall: number
    tapt: number
  }

  const perBruker = new Map<string, Samler>()
  const settDag = new Set<string>()
  const medHint: RaTavleRad[] = []

  for (const r of rader) {
    if (!erGyldigRad(spillId, r, krevSignatur)) continue
    // Using a hint in Anelsesløs takes that day's run out of the ranking. The day view still shows that they played.
    if (spillId === "anelseslos" && r.hint_antall > 0) {
      if (visIkkeLost && valgtMetrikk !== "lost") medHint.push(r)
      continue
    }
    const poeng = tilTall(r.poeng)
    const dagNokkel = `${r.bruker_id}:${String(r.dato).slice(0, 10)}`
    if (settDag.has(dagNokkel)) continue
    settDag.add(dagNokkel)

    let s = perBruker.get(r.bruker_id)
    if (!s) {
      s = {
        brukerId: r.bruker_id,
        visningsnavn: r.visningsnavn,
        lost: 0,
        fullfort: 0,
        tidSum: 0,
        tidAntall: 0,
        hintSum: 0,
        hintAntall: 0,
        forsokSum: 0,
        forsokAntall: 0,
        feilSum: 0,
        feilAntall: 0,
        poengSum: 0,
        poengAntall: 0,
        tapt: 0,
      }
      perBruker.set(r.bruker_id, s)
    }

    const erFullfort = r.status === "vunnet" || r.status === "ferdig"
    const erLost = meta.lostRegel === "vunnet" ? r.status === "vunnet" : erFullfort

    if (erFullfort) s.fullfort++
    if (erLost) s.lost++
    if (r.status === "tapt") s.tapt++

    if (erFullfort && r.tid_sek !== null && r.tid_sek > 0) {
      s.tidSum += r.tid_sek
      s.tidAntall++
    }

    if (r.status === "vunnet") {
      s.hintSum += r.hint_antall
      s.hintAntall++
      if (r.forsok !== null && r.forsok > 0) {
        s.forsokSum += r.forsok
        s.forsokAntall++
        if (spillId === "tilkoblinger") {
          s.feilSum += Math.max(0, r.forsok - 4)
          s.feilAntall++
        }
      }
    }

    if (erFullfort && poeng !== null) {
      s.poengSum += poeng
      s.poengAntall++
    }
  }

  type Kandidat = Omit<TavleOppforing, "plass"> & { sortVerdi: number }

  const kandidater: Kandidat[] = []
  const ikkeLoste: Omit<TavleOppforing, "plass">[] = []
  for (const s of perBruker.values()) {
    const snittTidSek = s.tidAntall > 0 ? avrund(s.tidSum / s.tidAntall, 1) : null
    const snittHint = s.hintAntall > 0 ? avrund(s.hintSum / s.hintAntall, 2) : null
    const snittForsok = s.forsokAntall > 0 ? avrund(s.forsokSum / s.forsokAntall, 1) : null
    const snittFeil = s.feilAntall > 0 ? avrund(s.feilSum / s.feilAntall, 2) : null
    const snittPoeng = s.poengAntall > 0 ? avrund(s.poengSum / s.poengAntall, 1) : null

    const leggTilIkkeLost = () => {
      if (!visIkkeLost || s.tapt === 0 || valgtMetrikk === "lost") return
      ikkeLoste.push({
        brukerId: s.brukerId,
        visningsnavn: s.visningsnavn,
        erMeg: megId !== null && s.brukerId === megId,
        lost: s.lost,
        fullfort: s.fullfort,
        snittTidSek: null,
        snittHint: null,
        snittForsok: null,
        snittFeil: null,
        snittPoeng: null,
        verdiTekst: "Ikke løst",
        verdiTekstEn: "Not solved",
        ikkeLost: true,
      })
    }

    let sortVerdi: number | null = null
    let verdiTekst = ""
    // English twin of verdiTekst; the client picks one, since the server does not know the page language.
    let verdiTekstEn = ""

    switch (valgtMetrikk) {
      case "lost":
        if (s.lost <= 0) continue
        sortVerdi = s.lost
        verdiTekst = meta.lostRegel === "vunnet" ? `${s.lost} løst` : `${s.lost} ${s.lost === 1 ? "dag" : "dager"}`
        verdiTekstEn = meta.lostRegel === "vunnet" ? `${s.lost} solved` : `${s.lost} ${flertall(s.lost, "day", "days")}`
        break
      case "tid":
        if (snittTidSek === null) {
          leggTilIkkeLost()
          continue
        }
        sortVerdi = snittTidSek
        verdiTekst = formaterTidSek(snittTidSek)
        verdiTekstEn = formaterTidSek(snittTidSek, "en")
        break
      case "hint":
        if (snittHint === null) {
          leggTilIkkeLost()
          continue
        }
        sortVerdi = snittHint
        verdiTekst = `${formaterDesimal(snittHint, 2)} hint`
        verdiTekstEn = `${formaterDesimalEn(snittHint, 2)} ${flertall(snittHint, "hint", "hints")}`
        break
      case "forsok":
        if (snittForsok === null) {
          leggTilIkkeLost()
          continue
        }
        sortVerdi = snittForsok
        verdiTekst = `${formaterDesimal(snittForsok, 1)} ${spillId === "anelseslos" ? "gjett" : "forsøk"}`
        verdiTekstEn = `${formaterDesimalEn(snittForsok, 1)} ${
          spillId === "anelseslos" ? flertall(snittForsok, "guess", "guesses") : flertall(snittForsok, "try", "tries")
        }`
        break
      case "feil":
        if (snittFeil === null) {
          leggTilIkkeLost()
          continue
        }
        sortVerdi = snittFeil
        verdiTekst = `${formaterDesimal(snittFeil, 2)} feil`
        verdiTekstEn = `${formaterDesimalEn(snittFeil, 2)} ${flertall(snittFeil, "mistake", "mistakes")}`
        break
      case "poeng":
        if (snittPoeng === null) {
          leggTilIkkeLost()
          continue
        }
        sortVerdi = snittPoeng
        {
          const enhet = meta.poengEnhet ? (meta.poengEnhet.startsWith("/") ? meta.poengEnhet : ` ${meta.poengEnhet}`) : ""
          verdiTekst = `${formaterDesimal(snittPoeng, 1)}${enhet}`
          verdiTekstEn = `${formaterDesimalEn(snittPoeng, 1)}${enhet}`
        }
        break
    }

    kandidater.push({
      brukerId: s.brukerId,
      visningsnavn: s.visningsnavn,
      erMeg: megId !== null && s.brukerId === megId,
      lost: s.lost,
      fullfort: s.fullfort,
      snittTidSek,
      snittHint,
      snittForsok,
      snittFeil,
      snittPoeng,
      verdiTekst,
      verdiTekstEn,
      sortVerdi,
    })
  }

  // Anelsesløs and Omriss: from SKILL_FRA on, the other of time and guesses splits a tie on the chosen one, so only
  // runs equal on both share a place. Boards that reach back before that day keep the old shared places.
  const sekundar = sekundarMetrikk(spillId, valgtMetrikk)
  const forsteDato = rader.reduce<string | null>((min, r) => {
    const d = String(r.dato).slice(0, 10)
    return min === null || d < min ? d : min
  }, null)
  const skill = sekundar !== null && forsteDato !== null && forsteDato >= SKILL_FRA
  const likt = (a: Kandidat, b: Kandidat) => a.sortVerdi === b.sortVerdi && (!skill || a[sekundar!] === b[sekundar!])

  const hoyestBest = valgtMetrikk === "lost" || valgtMetrikk === "poeng"
  kandidater.sort((a, b) => {
    const primar = hoyestBest ? b.sortVerdi - a.sortVerdi : a.sortVerdi - b.sortVerdi
    if (primar !== 0) return primar
    if (skill) {
      const x = a[sekundar!]
      const y = b[sekundar!]
      if (x !== null && y !== null && x !== y) return x - y
    }
    // Secondary tie-breaker: more solved days, then faster time (for Anelsesløs) or fewer hints/time, then fewer guesses, then display name.
    if (b.lost !== a.lost) return b.lost - a.lost
    if (spillId !== "anelseslos" && a.snittHint !== null && b.snittHint !== null && a.snittHint !== b.snittHint) {
      return a.snittHint - b.snittHint
    }
    if (a.snittTidSek !== null && b.snittTidSek !== null && a.snittTidSek !== b.snittTidSek) return a.snittTidSek - b.snittTidSek
    if (a.snittForsok !== null && b.snittForsok !== null && a.snittForsok !== b.snittForsok) return a.snittForsok - b.snittForsok
    return a.visningsnavn.localeCompare(b.visningsnavn, "nb")
  })

  const rangert: TavleOppforing[] = kandidater.map((k, i) => {
    const forste = kandidater.findIndex((x) => likt(x, k))
    const { sortVerdi: _, ...rest } = k
    void _
    return { ...rest, plass: forste >= 0 ? forste + 1 : i + 1 }
  })
  // Unsolved runs share the place after everyone who solved it, and never count as a placement.
  // Solved with a hint comes first, then the unsolved ones (with or without hints).
  for (const r of medHint) {
    const lost = r.status === "vunnet"
    ikkeLoste.push({
      brukerId: r.bruker_id,
      visningsnavn: r.visningsnavn,
      erMeg: megId !== null && r.bruker_id === megId,
      lost: 0,
      fullfort: 0,
      snittTidSek: lost ? r.tid_sek : null,
      snittHint: null,
      snittForsok: lost ? r.forsok : null,
      snittFeil: null,
      snittPoeng: null,
      verdiTekst: lost ? "Løst med hint" : "Ikke løst",
      verdiTekstEn: lost ? "Solved with hints" : "Not solved",
      ...(lost ? { medHint: true as const } : { ikkeLost: true as const }),
    })
  }
  ikkeLoste.sort(
    (a, b) => Number(Boolean(b.medHint)) - Number(Boolean(a.medHint)) || a.visningsnavn.localeCompare(b.visningsnavn, "nb"),
  )
  return [...rangert, ...ikkeLoste.map((r) => ({ ...r, plass: kandidater.length + 1 }))]
}

const PLASS_POENG: Record<number, number> = { 1: 4, 2: 2, 3: 1 }

/**
 * Computes the overall champion ("Seierherre") leaderboard across all server-verified daily games.
 * Placement points per game per day: 1st = 4 p, 2nd = 2 p, 3rd = 1 p, 4th+ = 0 p.
 * Recomputed dynamically from raw rows, so being overtaken drops a player to the lower placement's points.
 * Works identically for a single day ("Dagens seierherre") and a full month ("Månedens seierherre").
 */
export function aggregerSeierherre(
  perSpill: Partial<Record<ServerSpillId, RaTavleRad[]>>,
  megId: string | null,
  krevSignatur: boolean,
  enkeltDag?: string,
): { rader: TotaltOppforing[]; spillVinnere: SpillVinnerKort[] } {
  type TotalSamler = {
    brukerId: string
    visningsnavn: string
    poeng: number
    seiere: number
    dagsseiere: number
    spilt: number
  }
  type DagSamler = { brukerId: string; poeng: number; seiere: number; spilt: number }

  const totalt = new Map<string, TotalSamler>()
  const perDag = new Map<string, Map<string, DagSamler>>()
  const spillVinnere: SpillVinnerKort[] = []

  const hentTotal = (brukerId: string, visningsnavn: string): TotalSamler => {
    let s = totalt.get(brukerId)
    if (!s) {
      s = { brukerId, visningsnavn, poeng: 0, seiere: 0, dagsseiere: 0, spilt: 0 }
      totalt.set(brukerId, s)
    }
    return s
  }

  for (const spillId of SEIERHERRE_SPILL) {
    const rader = perSpill[spillId]
    if (!rader?.length) continue

    const etterDato = new Map<string, RaTavleRad[]>()
    for (const r of rader) {
      if (!erGyldigRad(spillId, r, krevSignatur)) continue
      if (spillId === "anelseslos" && r.hint_antall > 0) continue
      const dato = String(r.dato).slice(0, 10)
      if (enkeltDag && dato !== enkeltDag) continue
      const liste = etterDato.get(dato)
      if (liste) liste.push(r)
      else etterDato.set(dato, [r])
    }

    const dagMetrikk = TAVLE_META[spillId].dagStandard

    for (const [dato, dagsRader] of etterDato) {
      const rangert = aggregerLedertavle(spillId, dagsRader, megId, dagMetrikk, false)
      if (!rangert.length) continue

      let dagKart = perDag.get(dato)
      if (!dagKart) {
        dagKart = new Map<string, DagSamler>()
        perDag.set(dato, dagKart)
      }

      for (const rad of rangert) {
        const delta = PLASS_POENG[rad.plass] ?? 0
        const vant = rad.plass === 1 ? 1 : 0

        const ts = hentTotal(rad.brukerId, rad.visningsnavn)
        ts.poeng += delta
        ts.seiere += vant
        ts.spilt += 1

        let ds = dagKart.get(rad.brukerId)
        if (!ds) {
          ds = { brukerId: rad.brukerId, poeng: 0, seiere: 0, spilt: 0 }
          dagKart.set(rad.brukerId, ds)
        }
        ds.poeng += delta
        ds.seiere += vant
        ds.spilt += 1
      }

      if (enkeltDag && dato === enkeltDag) {
        const forstePlass = rangert.filter((r) => r.plass === 1)
        const v0 = forstePlass[0]
        const visGjett = spillId === "anelseslos" && v0.snittForsok !== null && forstePlass.length === 1
        const sekundarTekst = visGjett ? `${formaterDesimal(v0.snittForsok!, 1)} gjett` : undefined
        const sekundarTekstEn = visGjett
          ? `${formaterDesimalEn(v0.snittForsok!, 1)} ${flertall(v0.snittForsok!, "guess", "guesses")}`
          : undefined
        spillVinnere.push({
          spillId,
          vinnere: forstePlass.map((r) => ({ brukerId: r.brukerId, visningsnavn: r.visningsnavn, erMeg: r.erMeg })),
          verdiTekst: v0.verdiTekst,
          ...(v0.verdiTekstEn ? { verdiTekstEn: v0.verdiTekstEn } : {}),
          ...(sekundarTekst ? { sekundarTekst } : {}),
          ...(sekundarTekstEn ? { sekundarTekstEn } : {}),
          deltakere: rangert.length,
        })
      }
    }
  }

  // Crown each day's overall winner(s).
  for (const dagKart of perDag.values()) {
    const spillere = [...dagKart.values()]
    if (!spillere.length) continue
    spillere.sort((a, b) => b.poeng - a.poeng || b.seiere - a.seiere || b.spilt - a.spilt)
    const topp = spillere[0]
    for (const d of spillere) {
      if (d.poeng === topp.poeng && d.seiere === topp.seiere && d.spilt === topp.spilt) {
        const ts = totalt.get(d.brukerId)
        if (ts) ts.dagsseiere += 1
      } else {
        break
      }
    }
  }

  const liste = [...totalt.values()].sort(
    (a, b) => b.poeng - a.poeng || b.seiere - a.seiere || b.spilt - a.spilt || a.visningsnavn.localeCompare(b.visningsnavn, "nb"),
  )

  const ut: TotaltOppforing[] = liste.map((k, i) => {
    const forste = liste.findIndex((x) => x.poeng === k.poeng && x.seiere === k.seiere && x.spilt === k.spilt)
    return {
      plass: forste >= 0 ? forste + 1 : i + 1,
      brukerId: k.brukerId,
      visningsnavn: k.visningsnavn,
      erMeg: megId !== null && k.brukerId === megId,
      poeng: k.poeng,
      seiere: k.seiere,
      dagsseiere: k.dagsseiere,
      spilt: k.spilt,
    }
  })

  return { rader: ut, spillVinnere }
}
