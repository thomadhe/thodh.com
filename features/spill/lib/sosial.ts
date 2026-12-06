// Shared types, rules and helpers for game history, daily/monthly leaderboards, friends and duel challenges.
// Pure TypeScript without React, Next or Node imports, so both client components, server routes and tests use it.

import { formaterDato, iDagOslo, leggTilDager, START_DATO } from "./dag"
import { duellSpill, spill, type Spill, type SpillId } from "./spill"

/** UI language. Mirrors `Sprak` in lib/sprak.ts without importing that client module. */
export type SosialSprak = "no" | "en"

export function spillEtterId(id: string): Spill | undefined {
  return spill.find((s) => s.id === id)
}

/** A daily game's name in the reader's language (English names come from `en.navn` in spill.ts). */
export function spillNavn(id: string, sprak: SosialSprak = "no"): string {
  const s = spillEtterId(id) ?? duellSpill.find((d) => d.id === id)
  if (!s) return id
  return sprak === "en" ? s.en.navn : s.navn
}

/** Numbers as the reader expects them: "74,6" in Norwegian, "74.6" in English. */
export function formaterTall(n: number, sprak: SosialSprak = "no", maks = 1): string {
  return n.toLocaleString(sprak === "en" ? "en-GB" : "nb-NO", { minimumFractionDigits: 0, maximumFractionDigits: maks })
}

/** "A og B", "A, B og C" (or "and" in English). */
export function formaterNavneliste(navn: string[], sprak: SosialSprak = "no"): string {
  const og = sprak === "en" ? "and" : "og"
  if (navn.length <= 1) return navn[0] ?? ""
  if (navn.length === 2) return `${navn[0]} ${og} ${navn[1]}`
  return `${navn.slice(0, -1).join(", ")} ${og} ${navn[navn.length - 1]}`
}

/**
 * API error text in the reader's language. Social routes send `meldingEn` next to `melding`, because the server
 * never knows which language the (cached, static) page shows.
 */
export function apiMelding(
  d: { melding?: unknown; meldingEn?: unknown } | null | undefined,
  sprak: SosialSprak,
): string | undefined {
  if (!d) return undefined
  if (sprak === "en" && typeof d.meldingEn === "string" && d.meldingEn) return d.meldingEn
  return typeof d.melding === "string" && d.melding ? d.melding : undefined
}

const ETIKETT_ENHET_EN: Record<string, string> = { svar: "answers", runder: "rounds", sanger: "songs", ord: "words" }

/**
 * Result labels ("12 gjetninger", "Ga opp", "12,3 m") are stored in Norwegian with each result. This shows the known
 * patterns in English; anything else (mostly language-free scores like "3/6") passes through with English numbers.
 */
export function oversettEtikett(etikett: string, sprak: SosialSprak): string {
  if (sprak !== "en" || !etikett) return etikett
  const t = etikett.trim()
  if (t === "Ga opp") return "Gave up"
  let m = t.match(/^(\d+) gjetninger?$/)
  if (m) return `${m[1]} ${m[1] === "1" ? "guess" : "guesses"}`
  m = t.match(/^(\d+) feil$/)
  if (m) return `${m[1]} ${m[1] === "1" ? "mistake" : "mistakes"}`
  m = t.match(/^(\d+\/\d+) (svar|runder|sanger|ord)$/)
  if (m) return `${m[1]} ${ETIKETT_ENHET_EN[m[2]]}`
  // Norwegian numbers: decimal comma and (narrow) space as thousands separator.
  return t.replace(/(\d),(\d)/g, "$1.$2").replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, "$1,")
}

// ---- Display names & friend codes ----

/** Unambiguous characters for 6-character personal friend codes (no vowels, no 0/1). */
export const VENNEKODE_TEGN = "BCDFGHJKLMNPQRSTVWXZ23456789"
export const VENNEKODE_LENGDE = 6
export const VISNINGSNAVN_MIN = 2
export const VISNINGSNAVN_MAKS = 24

/** Server-measured solve times are clamped to 1 s – 4 hours to avoid 0 s or forgotten-tab outliers. */
export const TID_MIN_SEK = 1
export const TID_MAKS_SEK = 14_400

export function lagVennekode(tall: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]) {
  return Array.from({ length: VENNEKODE_LENGDE }, () => VENNEKODE_TEGN[tall() % VENNEKODE_TEGN.length]).join("")
}

export function normaliserVennekode(s: string) {
  return s.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
}

export function erGyldigVennekode(s: unknown): s is string {
  return typeof s === "string" && s.length === VENNEKODE_LENGDE && [...s].every((c) => VENNEKODE_TEGN.includes(c))
}

export function rensVisningsnavn(s: string) {
  return s
    .replace(/\s+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
}

export function validerVisningsnavn(
  s: string,
  sprak: SosialSprak = "no",
): { ok: true; navn: string } | { ok: false; feil: string } {
  const navn = rensVisningsnavn(s)
  const en = sprak === "en"
  if (navn.length < VISNINGSNAVN_MIN) {
    return {
      ok: false,
      feil: en
        ? `Your display name needs at least ${VISNINGSNAVN_MIN} characters.`
        : `Visningsnavnet må ha minst ${VISNINGSNAVN_MIN} tegn.`,
    }
  }
  if (navn.length > VISNINGSNAVN_MAKS) {
    return {
      ok: false,
      feil: en
        ? `Your display name can be at most ${VISNINGSNAVN_MAKS} characters.`
        : `Visningsnavnet kan ha maks ${VISNINGSNAVN_MAKS} tegn.`,
    }
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(navn)) {
    return { ok: false, feil: en ? "Use a display name, not an email address." : "Bruk et visningsnavn, ikke e-postadresse." }
  }
  return { ok: true, navn }
}

// ---- Time, day & month formatting ----

export function klemTidSek(sek: number | null | undefined): number | null {
  if (typeof sek !== "number" || !Number.isFinite(sek) || sek <= 0) return null
  return Math.max(TID_MIN_SEK, Math.min(TID_MAKS_SEK, Math.round(sek)))
}

export function formaterTidSek(sek: number | null | undefined, sprak: SosialSprak = "no"): string {
  if (sek === null || sek === undefined || !Number.isFinite(sek)) return "–"
  const s = Math.max(0, Math.round(sek))
  if (s < 60) return `${s} s`
  const t = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (t > 0) return `${t} ${sprak === "en" ? "h" : "t"} ${String(m).padStart(2, "0")} m`
  return `${m} m ${String(r).padStart(2, "0")} s`
}

export const FORSTE_DATO = START_DATO
export const FORSTE_MANED = START_DATO.slice(0, 7) // "2026-10"

export function gjeldendeManed(iDag = iDagOslo()) {
  return iDag.slice(0, 7)
}

export function erGyldigManed(m: unknown): m is string {
  return typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m >= FORSTE_MANED
}

export function manedGrenser(maned: string): { fra: string; til: string } {
  const [aar, mnd] = maned.split("-").map(Number)
  const sisteDag = new Date(Date.UTC(aar, mnd, 0)).getUTCDate()
  return {
    fra: `${maned}-01`,
    til: `${maned}-${String(sisteDag).padStart(2, "0")}`,
  }
}

export function flyttManed(maned: string, steg: number): string {
  const [aar, mnd] = maned.split("-").map(Number)
  const d = new Date(Date.UTC(aar, mnd - 1 + steg, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

export function formaterManed(maned: string, sprak: SosialSprak = "no"): string {
  const [aar, mnd] = maned.split("-").map(Number)
  const tekst = new Intl.DateTimeFormat(sprak === "en" ? "en-GB" : "nb-NO", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(aar, mnd - 1, 1)),
  )
  return tekst.charAt(0).toUpperCase() + tekst.slice(1)
}

export function formaterTavleDato(dato: string, iDag = iDagOslo(), sprak: SosialSprak = "no"): string {
  const kort = formaterDato(dato, "kort", sprak)
  if (dato === iDag) return `${sprak === "en" ? "Today" : "I dag"} · ${kort}`
  if (dato === leggTilDager(iDag, -1)) return `${sprak === "en" ? "Yesterday" : "I går"} · ${kort}`
  const aar = dato.slice(0, 4)
  return aar === iDag.slice(0, 4) ? kort : `${kort} ${aar}`
}

// ---- Leaderboard games & metrics ----

/** Games with server-side answer judging and server-verified results. */
export const SERVER_SPILL = [
  "anelseslos",
  "67-stegern",
  "gjettelos",
  "omriss",
  "mer-eller-mindre",
  "soket",
  "emovi",
  "tilkoblinger",
  "sanglos",
  "heksagonal-jakt",
  "millionaern",
] as const

export type ServerSpillId = (typeof SERVER_SPILL)[number]

/** Server-verified games with their own leaderboard tab. */
export const TAVLE_SPILL = [
  "anelseslos",
  "67-stegern",
  "gjettelos",
  "omriss",
  "mer-eller-mindre",
  "millionaern",
] as const satisfies readonly ServerSpillId[]
export type TavleSpillId = (typeof TAVLE_SPILL)[number]

/**
 * The five main games whose daily placements add up to Seierherre (overall, daily and monthly champion).
 * Millionærn has its own leaderboard tab but does not count here (yet), so the month it arrived in is scored alike.
 */
export const SEIERHERRE_SPILL = [
  "anelseslos",
  "67-stegern",
  "gjettelos",
  "omriss",
  "mer-eller-mindre",
] as const satisfies readonly TavleSpillId[]
export type SeierherreSpillId = (typeof SEIERHERRE_SPILL)[number]

export function erTavleSpill(id: string): id is TavleSpillId {
  return (TAVLE_SPILL as readonly string[]).includes(id)
}

/** Client-checked games: server-recomputed for personal history, excluded from leaderboards because answers/hints live on the client. */
export const KLIENT_SPILL = ["canvas", "rusle", "stavebien", "havet"] as const
export type KlientSpillId = (typeof KLIENT_SPILL)[number]

export function erServerSpill(id: string): id is ServerSpillId {
  return (SERVER_SPILL as readonly string[]).includes(id)
}

export type TavleMetrikk = "lost" | "tid" | "hint" | "forsok" | "feil" | "poeng"
export type TavleOmfang = "global" | "venner" | "liga"
export type TavlePeriode = "dag" | "maned"
export type TavleValg = "totalt" | TavleSpillId

export type TavleSpillMeta = {
  id: ServerSpillId
  metrikker: readonly TavleMetrikk[]
  standard: TavleMetrikk
  dagMetrikker: readonly TavleMetrikk[]
  dagStandard: TavleMetrikk
  /** "vunnet" counts wins; "fullfort" counts completed days (for score-based games). */
  lostRegel: "vunnet" | "fullfort"
  lostEtikett: string
  lostEtikettEn: string
  poengEnhet?: string
}

export const TAVLE_META: Record<ServerSpillId, TavleSpillMeta> = {
  anelseslos: {
    id: "anelseslos",
    metrikker: ["lost", "tid", "forsok"],
    standard: "lost",
    dagMetrikker: ["tid", "forsok"],
    dagStandard: "tid",
    lostRegel: "vunnet",
    lostEtikett: "Flest løste",
    lostEtikettEn: "Most solved",
  },
  omriss: {
    id: "omriss",
    metrikker: ["lost", "forsok", "tid"],
    standard: "lost",
    dagMetrikker: ["forsok", "tid"],
    dagStandard: "forsok",
    lostRegel: "vunnet",
    lostEtikett: "Flest løste",
    lostEtikettEn: "Most solved",
  },
  "mer-eller-mindre": {
    id: "mer-eller-mindre",
    metrikker: ["lost", "poeng"],
    standard: "lost",
    dagMetrikker: ["poeng"],
    dagStandard: "poeng",
    lostRegel: "fullfort",
    lostEtikett: "Flest dager",
    lostEtikettEn: "Most days",
    poengEnhet: "/25",
  },
  soket: {
    id: "soket",
    metrikker: ["lost", "forsok", "tid"],
    standard: "lost",
    dagMetrikker: ["forsok", "tid"],
    dagStandard: "forsok",
    lostRegel: "vunnet",
    lostEtikett: "Flest løste",
    lostEtikettEn: "Most solved",
  },
  emovi: {
    id: "emovi",
    metrikker: ["lost", "hint", "tid"],
    standard: "lost",
    dagMetrikker: ["hint", "tid"],
    dagStandard: "hint",
    lostRegel: "vunnet",
    lostEtikett: "Flest løste",
    lostEtikettEn: "Most solved",
  },
  tilkoblinger: {
    id: "tilkoblinger",
    metrikker: ["lost", "feil", "tid"],
    standard: "lost",
    dagMetrikker: ["feil", "tid"],
    dagStandard: "feil",
    lostRegel: "vunnet",
    lostEtikett: "Flest løste",
    lostEtikettEn: "Most solved",
  },
  "67-stegern": {
    id: "67-stegern",
    metrikker: ["lost", "poeng"],
    standard: "lost",
    dagMetrikker: ["poeng"],
    dagStandard: "poeng",
    lostRegel: "fullfort",
    lostEtikett: "Flest dager",
    lostEtikettEn: "Most days",
    poengEnhet: "m",
  },
  gjettelos: {
    id: "gjettelos",
    metrikker: ["lost", "poeng"],
    standard: "lost",
    dagMetrikker: ["poeng"],
    dagStandard: "poeng",
    lostRegel: "fullfort",
    lostEtikett: "Flest dager",
    lostEtikettEn: "Most days",
    poengEnhet: "p",
  },
  sanglos: {
    id: "sanglos",
    metrikker: ["lost", "poeng"],
    standard: "lost",
    dagMetrikker: ["poeng"],
    dagStandard: "poeng",
    lostRegel: "vunnet",
    lostEtikett: "Flest 3/3",
    lostEtikettEn: "Most 3/3",
    poengEnhet: "/3",
  },
  "heksagonal-jakt": {
    id: "heksagonal-jakt",
    metrikker: ["lost", "poeng"],
    standard: "lost",
    dagMetrikker: ["poeng"],
    dagStandard: "poeng",
    lostRegel: "fullfort",
    lostEtikett: "Flest dager",
    lostEtikettEn: "Most days",
    poengEnhet: "p",
  },
  // Points are the steps climbed (0–15); the kroner are flavour, shown in the result label.
  millionaern: {
    id: "millionaern",
    metrikker: ["lost", "poeng"],
    standard: "lost",
    dagMetrikker: ["poeng"],
    dagStandard: "poeng",
    lostRegel: "fullfort",
    lostEtikett: "Flest dager",
    lostEtikettEn: "Most days",
    poengEnhet: "/15",
  },
}

export function metrikkEtikett(
  spillId: ServerSpillId,
  m: TavleMetrikk,
  periode: TavlePeriode = "maned",
  sprak: SosialSprak = "no",
): string {
  if (sprak === "en") return metrikkEtikettEn(spillId, m, periode)
  switch (m) {
    case "lost":
      return TAVLE_META[spillId].lostEtikett
    case "tid":
      return "Kortest tid"
    case "hint":
      return "Færrest hint"
    case "forsok":
      return spillId === "anelseslos" ? "Færrest gjetninger" : "Færrest forsøk"
    case "feil":
      return "Færrest feil"
    case "poeng":
      if (spillId === "millionaern") return periode === "dag" ? "Trinn" : "Snitt trinn"
      if (periode === "dag") {
        return spillId === "67-stegern"
          ? "Lengde (m)"
          : spillId === "sanglos" || spillId === "mer-eller-mindre"
            ? "Riktige"
            : "Poeng"
      }
      return spillId === "67-stegern"
        ? "Høyest snitt (m)"
        : spillId === "sanglos" || spillId === "mer-eller-mindre"
          ? "Snitt riktige"
          : "Høyest snitt"
  }
}

function metrikkEtikettEn(spillId: ServerSpillId, m: TavleMetrikk, periode: TavlePeriode): string {
  const riktige = spillId === "sanglos" || spillId === "mer-eller-mindre"
  switch (m) {
    case "lost":
      return TAVLE_META[spillId].lostEtikettEn
    case "tid":
      return "Fastest time"
    case "hint":
      return "Fewest hints"
    case "forsok":
      return spillId === "anelseslos" ? "Fewest guesses" : "Fewest tries"
    case "feil":
      return "Fewest mistakes"
    case "poeng":
      if (spillId === "millionaern") return periode === "dag" ? "Steps" : "Avg. steps"
      if (periode === "dag") return spillId === "67-stegern" ? "Distance (m)" : riktige ? "Correct" : "Points"
      return spillId === "67-stegern" ? "Best average (m)" : riktige ? "Avg. correct" : "Best average"
  }
}

export type SpillResultatRad = {
  spill_id: SpillId
  dato: string
  status: "vunnet" | "tapt" | "ferdig"
  etikett: string
  poeng: number | null
  forsok: number | null
  hint_antall: number
  tid_sek: number | null
  verifisert: boolean
  opprettet_kl: string
}

export type TavleOppforing = {
  plass: number
  brukerId: string
  visningsnavn: string
  erMeg: boolean
  lost: number
  fullfort: number
  snittTidSek: number | null
  snittHint: number | null
  snittForsok: number | null
  snittFeil: number | null
  snittPoeng: number | null
  verdiTekst: string
  /** English twin of `verdiTekst` ("3.5 guesses"). */
  verdiTekstEn?: string
  /** Played that day but didn't solve it: shown at the bottom of the day view, never ranked or given points. */
  ikkeLost?: true
}

export type TotaltOppforing = {
  plass: number
  brukerId: string
  visningsnavn: string
  erMeg: boolean
  poeng: number
  seiere: number
  dagsseiere: number
  spilt: number
}

export type SpillVinnerKort = {
  spillId: ServerSpillId
  vinnere: { brukerId: string; visningsnavn: string; erMeg: boolean }[]
  verdiTekst: string
  verdiTekstEn?: string
  sekundarTekst?: string
  sekundarTekstEn?: string
  deltakere: number
}

export type ProfilInfo = {
  userId: string
  visningsnavn: string | null
  vennekode: string | null
}

/** A league: a fixed group that all see the same leaderboard. Codes use the friend-code alphabet. */
export type LigaMedlem = { brukerId: string; visningsnavn: string; erEier: boolean; erMeg: boolean }
export type Liga = { id: string; navn: string; kode: string; erEier: boolean; medlemmer: LigaMedlem[] }
export const LIGA_NAVN_MIN = 2
export const LIGA_NAVN_MAKS = 32

export type VennOppforing = {
  vennskapId: string
  brukerId: string
  visningsnavn: string
  status: "venter" | "godtatt"
  retning: "sendt" | "mottatt"
  opprettetKl: string
}

// ---- Duel challenges ----

export const DUELL_SPILL = ["67-stegern", "gjettelos", "moggern"] as const
export type DuellSpillId = (typeof DUELL_SPILL)[number]
export type DuellModus = "runder" | "pistol"

export const DUELL_MODUS_VALG: Record<
  DuellSpillId,
  readonly { id: DuellModus; navn: string; kort: string; navnEn: string; kortEn: string }[]
> = {
  "67-stegern": [
    {
      id: "runder",
      navn: "Vanlig duell",
      kort: "5 spørsmål samtidig, lengste hopp vinner",
      navnEn: "Classic duel",
      kortEn: "5 simultaneous rounds, longest leap wins",
    },
    {
      id: "pistol",
      navn: "Startpistolen",
      kort: "Varm potet med skjult lunte og liv",
      navnEn: "Starter Pistol",
      kortEn: "Hot potato with hidden fuse and lives",
    },
  ],
  gjettelos: [
    {
      id: "runder",
      navn: "Vanlig duell",
      kort: "5 tallspørsmål, nærmest fasit vinner",
      navnEn: "Classic duel",
      kortEn: "5 number questions, closest answer wins",
    },
  ],
  moggern: [
    {
      id: "runder",
      navn: "1v1 med kamera",
      kort: "15 s kameraduell med venner, høyeste poengsum mogger",
      navnEn: "1v1 on camera",
      kortEn: "15s camera duel with friends, highest score mogs",
    },
  ],
}

export type DuellUtfordring = {
  id: string
  avsenderId: string
  avsenderNavn: string
  mottakerId: string
  mottakerNavn: string
  spillId: DuellSpillId
  modus: DuellModus
  romkode: string
  status: "venter" | "godtatt" | "avslatt" | "avbrutt"
  opprettetKl: string
  utloperKl: string
}

export function duellRomLenke(spillId: DuellSpillId, romkode: string, modus: DuellModus = "runder") {
  if (spillId === "67-stegern") {
    return modus === "pistol" ? `/spill/67-stegern/duell/${romkode}?modus=pistol` : `/spill/67-stegern/duell/${romkode}`
  }
  if (spillId === "moggern") {
    return `/spill/moggern/${romkode}`
  }
  return `/spill/gjettelos/duell/${romkode}`
}

export function duellSpillKortNavn(spillId: DuellSpillId, sprak: SosialSprak = "no") {
  if (spillId === "67-stegern") return "6/7-Stegern"
  if (spillId === "moggern") return "Moggern"
  return sprak === "en" ? spillNavn("gjettelos", "en") : "Gjetteløs"
}

export function duellSpillNavn(spillId: DuellSpillId, modus: DuellModus, sprak: SosialSprak = "no") {
  const en = sprak === "en"
  if (spillId === "67-stegern") {
    return modus === "pistol" ? `6/7-Stegern · ${en ? "Starter Pistol" : "Startpistolen"}` : "6/7-Stegern"
  }
  if (spillId === "moggern") return en ? "Moggern (camera)" : "Moggern (kamera)"
  return en ? spillNavn("gjettelos", "en") : "Gjetteløs"
}

/** Opaque Realtime wakeup channel name (payload carries only a ping, never private data). */
export const utfordringVarselKanal = (userId: string) => `spill-utfordring-varsel:${userId}`

/** True when the user is already inside the duel room for `romkode`. */
export function erIRom(pathname: string, romkode: string): boolean {
  const ren = pathname.replace(/\/+$/, "").toUpperCase()
  const kode = romkode.trim().toUpperCase()
  return Boolean(kode) && (ren.endsWith(`/${kode}`) || ren.includes(`/${kode}/`))
}

export type UtfordringVarselKort = {
  type: "innkommende" | "godtatt"
  utfordring: DuellUtfordring
}

/**
 * Selects which duel challenges should appear as floating pop-ups right now:
 * - Hidden on `/spill/dueller` (already the full challenge inbox)
 * - Excludes expired pending challenges, dismissed IDs, and rooms the user is already inside
 * - Includes newly accepted outgoing challenges so the challenger gets notified too
 */
export function velgSynligeUtfordringVarsler({
  pathname,
  innkommende,
  utgaende,
  godtatteVarselIder,
  skjulteIder,
  naMs = Date.now(),
  maks = 3,
}: {
  pathname: string
  innkommende: readonly DuellUtfordring[]
  utgaende: readonly DuellUtfordring[]
  godtatteVarselIder: ReadonlySet<string>
  skjulteIder: ReadonlySet<string>
  naMs?: number
  maks?: number
}): { synlige: UtfordringVarselKort[]; skjulteFlere: number } {
  const renSti = pathname.replace(/\/+$/, "")
  if (renSti === "/spill/dueller") return { synlige: [], skjulteFlere: 0 }

  const kort: UtfordringVarselKort[] = []

  for (const u of innkommende) {
    if (u.status !== "venter") continue
    if (new Date(u.utloperKl).getTime() <= naMs) continue
    if (skjulteIder.has(u.id)) continue
    if (erIRom(renSti, u.romkode)) continue
    kort.push({ type: "innkommende", utfordring: u })
  }

  for (const u of utgaende) {
    if (u.status !== "godtatt") continue
    if (!godtatteVarselIder.has(u.id)) continue
    if (skjulteIder.has(`godtatt:${u.id}`)) continue
    if (erIRom(renSti, u.romkode)) continue
    kort.push({ type: "godtatt", utfordring: u })
  }

  kort.sort((a, b) => Date.parse(b.utfordring.opprettetKl) - Date.parse(a.utfordring.opprettetKl))
  return {
    synlige: kort.slice(0, maks),
    skjulteFlere: Math.max(0, kort.length - maks),
  }
}
