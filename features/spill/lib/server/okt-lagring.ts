import "server-only"

import type { SupabaseClient, User } from "@supabase/supabase-js"
import { authCookieOptions } from "@/lib/supabase/config"
import { createClient } from "@/lib/supabase/server"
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

export type Innlogget = { supabase: SupabaseClient; user: Pick<User, "id" | "email" | "user_metadata"> }

/** Zero-cost check: skip Supabase Auth roundtrip on public game API calls when no auth cookie is sent. */
export function harAuthCookie(request: Request): boolean {
  const cookie = request.headers.get("cookie")
  return Boolean(cookie && cookie.includes(authCookieOptions.name))
}

export async function hentInnlogget(request: Request): Promise<Innlogget | null> {
  if (!harAuthCookie(request)) return null
  try {
    const supabase = await createClient()
    // getClaims checks the token's signature locally against the project's public key (cached), so a logged-in move
    // no longer waits on a separate round trip to Supabase Auth. Postgres checks the same token on every query.
    const { data, error } = await supabase.auth.getClaims()
    const claims = data?.claims
    const id = claims?.sub
    if (error || !claims || !id) return null
    return { supabase, user: { id, email: claims.email, user_metadata: claims.user_metadata ?? {} } }
  } catch {
    return null
  }
}

export type ServerOktRad = DbOktRad

export type SamletOkt = FlettetOkt & {
  innlogget: Innlogget | null
  harDbOkt: boolean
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
  let dbOkt: ServerOktRad | null = null
  if (innlogget) {
    try {
      const { data } = await innlogget.supabase
        .from("spill_okter")
        .select("forsok, hint_antall, fasit_hentet, data")
        .eq("user_id", innlogget.user.id)
        .eq("spill_id", spillId)
        .eq("dato", dato)
        .maybeSingle()
      if (data) dbOkt = data as ServerOktRad
    } catch {
      // Migration may not be applied yet: degrade gracefully to signed token only.
    }
  }

  return {
    ...flettOkt(klientOkt, dbOkt, innlogget?.user.id ?? null, spillId, dato),
    innlogget,
    harDbOkt: Boolean(dbOkt),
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

/** Persists updated session progress to `spill_okter` (if logged in) and returns a freshly signed `okt` token. */
export async function lagreOktTilstand(
  okt: SamletOkt,
  spillId: ServerSpillId,
  dato: string,
  neste: NesteOkt,
): Promise<SignertPakke> {
  const { rad, token } = nesteTilstand(okt, spillId, dato, neste)
  const userId = okt.innlogget?.user.id
  let lagret = false
  if (okt.innlogget && userId && rad) {
    try {
      const { error } = await okt.innlogget.supabase.from("spill_okter").upsert(
        { user_id: userId, spill_id: spillId, dato, startet_kl: new Date(okt.startetMs).toISOString(), ...rad },
        { onConflict: "user_id,spill_id,dato" },
      )
      lagret = !error
    } catch {
      // Ignore DB errors so the game never breaks if migration is pending.
    }
  }
  return token(lagret)
}

/**
 * One move in a session: loads it, asks `neste` for the state after the move, stores that and returns the new token.
 * Same result as `lastOkt` followed by `lagreOktTilstand`, but a logged-in player whose token names the row's write
 * counter needs one database round trip instead of two: the row is updated only if it still has that counter, which
 * proves it holds the token's state (see `kanFortsetteFraToken`). If nothing was updated (older token, another
 * device, edited row, database trouble) the row is read and merged as usual, and `neste` is asked again.
 */
export async function oppdaterOkt(
  request: Request,
  spillId: ServerSpillId,
  dato: string,
  klientPakke: unknown,
  neste: (okt: SamletOkt) => NesteOkt,
): Promise<{ okt: SamletOkt; nyOkt: SignertPakke }> {
  const klientOkt = lesOkt(klientPakke, spillId, dato)
  const innlogget = await hentInnlogget(request)
  const userId = innlogget?.user.id ?? null

  if (innlogget && userId && kanFortsetteFraToken(klientOkt, userId)) {
    const okt: SamletOkt = {
      ...flettOkt(klientOkt, null, userId, spillId, dato),
      n: klientOkt.n,
      innlogget,
      harDbOkt: true,
    }
    const { rad, token } = nesteTilstand(okt, spillId, dato, neste(okt))
    try {
      const { data: oppdatert, error } = await innlogget.supabase
        .from("spill_okter")
        .update(rad!)
        .eq("user_id", userId)
        .eq("spill_id", spillId)
        .eq("dato", dato)
        .eq("data->>n", String(klientOkt.n))
        .select("forsok")
      if (!error && oppdatert?.length === 1) return { okt, nyOkt: token(true) }
    } catch {
      // Fall through to the full read and merge.
    }
  }

  const okt = await lastOktFor(innlogget, klientOkt, spillId, dato)
  return { okt, nyOkt: await lagreOktTilstand(okt, spillId, dato, neste(okt)) }
}

export type FerdigResultatInput = {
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
