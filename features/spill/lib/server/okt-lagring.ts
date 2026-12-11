import "server-only"

import { authCookieOptions } from "@/lib/supabase/config"
import { hentInnlogget as hentSesjon, type Innlogget } from "@/lib/supabase/innlogget"
import { klemTidSek, type ServerSpillId } from "../sosial"
import { flettOkt, kanFortsetteFraToken, spiltPaaDagen, type DbOktRad, type FlettetOkt } from "./okt-flett"
import {
  beregnTidSek,
  lesOkt,
  signerBevis,
  signerOkt,
  signerOktRad,
  signerResultatRad,
  type OktPayload,
  type SignertPakke,
} from "./resultat-signatur"

export type { Innlogget }

/** Zero-cost check: skip Supabase Auth roundtrip on public game API calls when no auth cookie is sent. */
function harAuthCookie(request: Request): boolean {
  const cookie = request.headers.get("cookie")
  return Boolean(cookie && cookie.includes(authCookieOptions.name))
}

export async function hentInnlogget(request: Request): Promise<Innlogget | null> {
  return harAuthCookie(request) ? hentSesjon() : null
}

/**
 * What the player's `spill_okter` row looked like when the session was read, which decides how the next state is
 * written (see `skrivRad`): `ingen` (no row, or it could not be read), `teller` (a row with a write counter, `n`) or
 * `uten-teller` (a row from before the counter, or hand-edited).
 */
type RadTilstand = "ingen" | "teller" | "uten-teller"

export type SamletOkt = FlettetOkt & { innlogget: Innlogget | null; rad?: RadTilstand }

/**
 * The reply when a move was not stored because the session changed in between (a second move sent at the same time,
 * or another device). The move is not judged: no answer goes out, and the page sends it again on the stored state.
 */
export function oktKonflikt() {
  return Response.json(
    {
      melding: "Spillet ble endret samtidig et annet sted. Prøv igjen.",
      meldingEn: "The game changed somewhere else at the same time. Try again.",
      konflikt: true,
    },
    { status: 409 },
  )
}

/**
 * Loads both the signed client token and (when logged in) the Postgres `spill_okter` row, merging conservatively.
 * Only the server-signed state in the row is trusted (see `flettOkt`), since players can write their own row.
 */
export async function lastOkt(
  request: Request,
  spillId: ServerSpillId,
  dato: string,
  klientPakke?: unknown,
): Promise<SamletOkt> {
  return lastOktFor(await hentInnlogget(request), lesOkt(klientPakke, spillId, dato), spillId, dato)
}

async function lastOktFor(
  innlogget: Innlogget | null,
  klientOkt: OktPayload | null,
  spillId: ServerSpillId,
  dato: string,
): Promise<SamletOkt> {
  let dbOkt: DbOktRad | null = null
  let rad: RadTilstand = "ingen"
  if (innlogget) {
    try {
      const { data } = await innlogget.supabase
        .from("spill_okter")
        .select("forsok, hint_antall, fasit_hentet, data")
        .eq("user_id", innlogget.user.id)
        .eq("spill_id", spillId)
        .eq("dato", dato)
        .maybeSingle()
      if (data) {
        dbOkt = data as DbOktRad
        const n = (dbOkt.data as { n?: unknown } | null)?.n
        rad = typeof n === "number" ? "teller" : "uten-teller"
      }
    } catch {
      // Migration may not be applied yet: degrade gracefully to signed token only.
    }
  }

  return {
    ...flettOkt(klientOkt, dbOkt, innlogget?.user.id ?? null, spillId, dato),
    innlogget,
    rad,
  }
}

export type NesteOkt = { forsok: number; hint: number; fasitHentet?: boolean; data?: Record<string, unknown> }

/** The signed row and the signed token for the state after a move, both built from the same fields. */
function nesteTilstand(okt: SamletOkt, spillId: ServerSpillId, dato: string, neste: NesteOkt) {
  const fasitHentet = Boolean(okt.fasitHentet || neste.fasitHentet)
  const data = neste.data ?? okt.data
  const userId = okt.innlogget?.user.id
  const n = okt.n + 1
  const felles = {
    sp: spillId,
    d: dato,
    st: okt.startetMs,
    f: neste.forsok,
    h: neste.hint,
    ...(fasitHentet ? { fh: true } : {}),
    ...(okt.diskvalifisert ? { dq: true } : {}),
  }
  return {
    n,
    rad: userId
      ? {
          forsok: neste.forsok,
          hint_antall: neste.hint,
          fasit_hentet: fasitHentet,
          data: signerOktRad({ ...felles, u: userId, n, x: data }),
        }
      : null,
    /** `lagret`: the row now holds this state under counter `n`, so the token may name it. */
    token: (lagret: boolean) =>
      signerOkt({
        ...felles,
        ...(userId ? { u: userId } : {}),
        ...(Object.keys(data).length ? { x: data } : {}),
        ...(lagret ? { n } : {}),
      }),
  }
}

/**
 * Writes the state after a move to the row read for `okt`, but only if the row is still as it was read: a move sent at
 * the same time (or from another device) may have stored its own state in between, and this move was judged without
 * it. A row with a counter is updated only while it still has `okt.n`; with no row, one is inserted only if there is
 * still none; a row without a counter takes the write, and the trigger refuses the second of two that both give it
 * counter 1. Returns whether the row now holds this state.
 */
async function skrivRad(
  okt: SamletOkt,
  innlogget: Innlogget,
  spillId: ServerSpillId,
  dato: string,
  rad: NonNullable<ReturnType<typeof nesteTilstand>["rad"]>,
) {
  const userId = innlogget.user.id
  const tabell = () => innlogget.supabase.from("spill_okter")
  const ny = { user_id: userId, spill_id: spillId, dato, startet_kl: new Date(okt.startetMs).toISOString(), ...rad }
  try {
    if (okt.rad === "teller") {
      const { data, error } = await tabell()
        .update(rad)
        .eq("user_id", userId)
        .eq("spill_id", spillId)
        .eq("dato", dato)
        .eq("data->>n", String(okt.n))
        .select("forsok")
      return !error && data?.length === 1
    }
    if (okt.rad === "uten-teller") {
      const { error } = await tabell().upsert(ny, { onConflict: "user_id,spill_id,dato" })
      return !error
    }
    const { data, error } = await tabell().upsert(ny, { onConflict: "user_id,spill_id,dato", ignoreDuplicates: true }).select("forsok")
    return !error && data?.length === 1
  } catch {
    return false
  }
}

/**
 * Persists updated session progress to `spill_okter` (if logged in) and returns a freshly signed `okt` token. For a
 * logged-in player, null when the state could not be stored (see `skrivRad`): the move must then not be judged, and
 * the route answers with `oktKonflikt()`, since a reply built on state that was never stored could be asked for again.
 */
export async function lagreOktTilstand(
  okt: SamletOkt,
  spillId: ServerSpillId,
  dato: string,
  neste: NesteOkt,
): Promise<SignertPakke | null> {
  const { rad, token } = nesteTilstand(okt, spillId, dato, neste)
  if (!okt.innlogget || !rad) return token(false)
  return (await skrivRad(okt, okt.innlogget, spillId, dato, rad)) ? token(true) : null
}

/** What a move does: the reply, and the session state after it (none when the move changes nothing). */
export type Trekk<T> = { svar: T; neste?: NesteOkt }

/** A stored move (or one that stores nothing), or `konflikt` when its state could not be stored: answer `oktKonflikt()`. */
export type TrekkResultat<T> = { konflikt?: false; okt: SamletOkt; nyOkt?: SignertPakke; svar: T } | { konflikt: true }

/**
 * One move in a session: loads it, asks `trekk` for the reply and the state after the move, stores that and returns
 * the new token. A logged-in player whose token names the row's write counter needs one database round trip instead
 * of two: the row is updated only if it still has that counter, which proves it holds the token's state (see
 * `kanFortsetteFraToken`). A token without a counter inserts the row only if there is none. If nothing was written
 * (older token, another device, edited row, database trouble), or the move writes nothing and so cannot prove the
 * token current, the row is read and merged as usual and `trekk` is asked again. `trekk` must therefore depend on the session alone.
 * That last write is conditional too (see `skrivRad`): when another move got in first, the result is `konflikt`.
 */
export async function spillTrekk<T>(
  request: Request,
  spillId: ServerSpillId,
  dato: string,
  klientPakke: unknown,
  trekk: (okt: SamletOkt) => Trekk<T>,
): Promise<TrekkResultat<T>> {
  const klientOkt = lesOkt(klientPakke, spillId, dato)
  const innlogget = await hentInnlogget(request)
  const userId = innlogget?.user.id ?? null

  if (innlogget && userId && kanFortsetteFraToken(klientOkt, userId)) {
    const okt: SamletOkt = {
      ...flettOkt(klientOkt, null, userId, spillId, dato),
      n: klientOkt.n,
      innlogget,
    }
    const t = trekk(okt)
    if (t.neste) {
      const { rad, token } = nesteTilstand(okt, spillId, dato, t.neste)
      try {
        const { data: oppdatert, error } = await innlogget.supabase
          .from("spill_okter")
          .update(rad!)
          .eq("user_id", userId)
          .eq("spill_id", spillId)
          .eq("dato", dato)
          .eq("data->>n", String(klientOkt.n))
          .select("forsok")
        if (!error && oppdatert?.length === 1) return { okt, nyOkt: token(true), svar: t.svar }
      } catch {
        // Fall through to the full read and merge.
      }
    }
  } else if (innlogget && userId && !klientOkt?.n) {
    // A token that names no stored row (the first move of the day, or progress made logged out): most likely there
    // is no row yet, and then reading it would give nothing to merge. So the move is stored as a new row in one
    // round trip; if a row exists after all (another device), the insert does nothing and the row is read as usual.
    const okt: SamletOkt = { ...flettOkt(klientOkt, null, userId, spillId, dato), innlogget }
    const t = trekk(okt)
    if (t.neste) {
      const { rad, token } = nesteTilstand(okt, spillId, dato, t.neste)
      try {
        const { data: satt, error } = await innlogget.supabase
          .from("spill_okter")
          .upsert(
            { user_id: userId, spill_id: spillId, dato, startet_kl: new Date(okt.startetMs).toISOString(), ...rad! },
            { onConflict: "user_id,spill_id,dato", ignoreDuplicates: true },
          )
          .select("forsok")
        if (!error && satt?.length === 1) return { okt, nyOkt: token(true), svar: t.svar }
      } catch {
        // Fall through to the full read and merge.
      }
    }
  }

  const okt = await lastOktFor(innlogget, klientOkt, spillId, dato)
  const t = trekk(okt)
  if (!t.neste) return { okt, svar: t.svar }
  // Stored only if no other move came in between; otherwise the move is turned away unjudged (see `oktKonflikt`).
  const nyOkt = await lagreOktTilstand(okt, spillId, dato, t.neste)
  return nyOkt ? { okt, nyOkt, svar: t.svar } : { konflikt: true }
}

type FerdigResultatInput = {
  spillId: ServerSpillId
  dato: string
  status: "vunnet" | "tapt" | "ferdig"
  etikett: string
  poeng: number | null
  forsok: number | null
  hint: number
  /** Whether elapsed solve time makes sense for this game. */
  medTid?: boolean
  /** Disqualifies the save from leaderboards while still keeping it in personal history. */
  diskvalifisert?: boolean
  detaljer?: Record<string, unknown>
}

/**
 * Finalizes a server-judged daily game:
 * - Returns a signed `bevis` receipt if `fasit` was NOT fetched before finishing. It names the user only when the
 *   whole session was played logged in; a receipt without one is saved later for history only.
 * - If logged in, immediately inserts the immutable verified row into `spill_resultater` (never overwriting an existing day).
 */
export async function fullforServerSpill(
  okt: SamletOkt,
  input: FerdigResultatInput,
): Promise<{ bevis?: SignertPakke; lagret: boolean }> {
  const tidSek = input.medTid ? beregnTidSek(okt.startetMs) : null
  // Disqualify from leaderboards if `fasit` was requested beforehand, the game rule disqualified the run (e.g. hints),
  // or the session was begun logged out / its stored state was tampered with. Earlier days played later from the
  // calendar go to history only.
  const verifisert =
    !input.diskvalifisert &&
    !okt.diskvalifisert &&
    !(okt.fasitHentet && input.status !== "tapt") &&
    spiltPaaDagen(input.dato, okt.startetMs)
  const bevis = verifisert
    ? signerBevis({
        sp: input.spillId,
        d: input.dato,
        status: input.status,
        etikett: input.etikett,
        poeng: input.poeng,
        forsok: input.forsok,
        hint: input.hint,
        tidSek,
        ...(okt.innlogget ? { u: okt.innlogget.user.id } : {}),
      })
    : undefined

  let lagret = false
  if (okt.innlogget) {
    try {
      const signatur = verifisert
        ? signerResultatRad({
            userId: okt.innlogget.user.id,
            spillId: input.spillId,
            dato: input.dato,
            status: input.status,
            poeng: input.poeng,
            forsok: input.forsok,
            hintAntall: input.hint,
            tidSek,
          })
        : null
      const { error } = await okt.innlogget.supabase.from("spill_resultater").insert({
        user_id: okt.innlogget.user.id,
        spill_id: input.spillId,
        dato: input.dato,
        status: input.status,
        etikett: input.etikett.slice(0, 60),
        poeng: input.poeng,
        forsok: input.forsok,
        hint_antall: input.hint,
        tid_sek: klemTidSek(tidSek),
        verifisert,
        signatur,
        detaljer: input.detaljer ?? {},
      })
      lagret = !error || error.code === "23505"
    } catch {
      // Migration pending or transient error: client still holds signed `bevis` for later sync.
    }
  }
  return { bevis, lagret }
}

/**
 * Corrects a finished server-judged result after its answer lists were fixed (6/7-Stegern judging saved answers
 * again). Points only go up. A logged-in player's saved row gets the new score with a fresh server signature, kept
 * verified only if it was before; players can update their own row, but without a signature from here the
 * leaderboards ignore it. Returns a re-signed `bevis` like `fullforServerSpill`, for a result not yet uploaded.
 */
export async function rettServerResultat(
  okt: SamletOkt,
  input: Omit<FerdigResultatInput, "medTid" | "detaljer">,
): Promise<{ bevis?: SignertPakke; rettet: boolean }> {
  const verifisert =
    !input.diskvalifisert && !okt.diskvalifisert && !(okt.fasitHentet && input.status !== "tapt") && spiltPaaDagen(input.dato, okt.startetMs)
  const bevis = verifisert
    ? signerBevis({
        sp: input.spillId,
        d: input.dato,
        status: input.status,
        etikett: input.etikett,
        poeng: input.poeng,
        forsok: input.forsok,
        hint: input.hint,
        tidSek: null,
        ...(okt.innlogget ? { u: okt.innlogget.user.id } : {}),
      })
    : undefined

  let rettet = false
  if (okt.innlogget && input.poeng !== null) {
    const userId = okt.innlogget.user.id
    try {
      const { data: rad } = await okt.innlogget.supabase
        .from("spill_resultater")
        .select("poeng, forsok, hint_antall, tid_sek, verifisert")
        .eq("user_id", userId)
        .eq("spill_id", input.spillId)
        .eq("dato", input.dato)
        .maybeSingle()
      const r = rad as { poeng: number | string | null; forsok: number | null; hint_antall: number; tid_sek: number | null; verifisert: boolean } | null
      if (r && (r.poeng === null || Number(r.poeng) < input.poeng)) {
        const signatur = r.verifisert
          ? signerResultatRad({
              userId,
              spillId: input.spillId,
              dato: input.dato,
              status: input.status,
              poeng: input.poeng,
              forsok: r.forsok,
              hintAntall: r.hint_antall,
              tidSek: r.tid_sek,
            })
          : null
        const { error } = await okt.innlogget.supabase
          .from("spill_resultater")
          .update({ status: input.status, etikett: input.etikett.slice(0, 60), poeng: input.poeng, signatur })
          .eq("user_id", userId)
          .eq("spill_id", input.spillId)
          .eq("dato", input.dato)
        rettet = !error
      }
    } catch {
      // Without the update grant (migration pending) the saved row keeps its score; the game still shows the fix.
    }
  }
  return { bevis, rettet }
}
