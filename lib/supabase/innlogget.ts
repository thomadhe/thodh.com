import "server-only";
import { createPublicKey, verify, type JsonWebKey, type KeyObject } from "node:crypto";
import { PostgrestClient } from "@supabase/postgrest-js";
import { cookies } from "next/headers";
import { authCookieOptions, hasAuthCookie, supabaseConfig } from "./config";

// The session check for API routes and pages, without loading supabase-js (about 150 ms of module evaluation on a
// cold start, with Auth, Realtime and Storage the routes never use). It does what `createClient().auth.getClaims()`
// does for a valid session: read the @supabase/ssr cookie, check the access token's ES256 signature against the
// project's JWKS (cached for ten minutes, as auth-js does) and its expiry. Anything else (a session within 90 s of
// expiry that needs a refresh, another algorithm, a broken cookie) goes through supabase-js exactly as before, which
// also writes the refreshed cookies. PostgREST checks the same token again on every query.

export type Db = PostgrestClient;
export type Bruker = { id: string; email?: string; user_metadata: Record<string, unknown> };
export type Innlogget = { supabase: Db; user: Bruker };

/** auth-js refreshes a session this close to expiry; leave those to it. */
const UTLOPSMARGIN_MS = 90_000;
const JWKS_TTL_MS = 10 * 60_000;

const ingenLagring: typeof fetch = (input, init) => fetch(input, { ...init, cache: "no-store" });

function db(token: string): Db {
  const { url, key } = supabaseConfig();
  return new PostgrestClient(`${url}/rest/v1`, {
    headers: { apikey: key, Authorization: `Bearer ${token}` },
    fetch: ingenLagring,
  });
}

/** A database client with no session: only what the public may read. */
export function anonDb(): Db {
  return db(supabaseConfig().key);
}

let jwks: { nokler: Map<string, KeyObject>; hentet: number } | null = null;

async function nokkel(kid: string): Promise<KeyObject | null> {
  const fersk = jwks && Date.now() - jwks.hentet < JWKS_TTL_MS;
  if (fersk && jwks!.nokler.has(kid)) return jwks!.nokler.get(kid)!;
  const svar = await ingenLagring(`${supabaseConfig().url}/auth/v1/.well-known/jwks.json`);
  if (!svar.ok) return null;
  const { keys } = (await svar.json()) as { keys?: (JsonWebKey & { kid?: string; alg?: string })[] };
  const nokler = new Map<string, KeyObject>();
  for (const k of keys ?? []) if (k.kid && k.alg === "ES256") nokler.set(k.kid, createPublicKey({ key: k, format: "jwk" }));
  jwks = { nokler, hentet: Date.now() };
  return nokler.get(kid) ?? null;
}

function lesSesjon(liste: readonly { name: string; value: string }[]): { access_token?: unknown; expires_at?: unknown } | null {
  const navn = authCookieOptions.name;
  let verdi = liste.find((c) => c.name === navn)?.value;
  if (!verdi) {
    const biter: string[] = [];
    for (let i = 0; ; i++) {
      const bit = liste.find((c) => c.name === `${navn}.${i}`)?.value;
      if (!bit) break;
      biter.push(bit);
    }
    verdi = biter.join("");
  }
  if (!verdi) return null;
  const json = verdi.startsWith("base64-") ? Buffer.from(verdi.slice(7), "base64url").toString("utf8") : verdi;
  const sesjon = JSON.parse(json) as unknown;
  return sesjon && typeof sesjon === "object" ? (sesjon as { access_token?: unknown; expires_at?: unknown }) : null;
}

/** The signed-in user from a valid session, null for a forged one, undefined when supabase-js has to decide. */
async function raskSjekk(liste: readonly { name: string; value: string }[]): Promise<Innlogget | null | undefined> {
  const sesjon = lesSesjon(liste);
  const token = sesjon?.access_token;
  if (typeof token !== "string" || typeof sesjon?.expires_at !== "number") return undefined;
  if (sesjon.expires_at * 1000 - Date.now() < UTLOPSMARGIN_MS) return undefined;
  const [hode, last, sig] = token.split(".");
  if (!hode || !last || !sig) return undefined;
  const h = JSON.parse(Buffer.from(hode, "base64url").toString("utf8")) as { alg?: unknown; kid?: unknown };
  if (h.alg !== "ES256" || typeof h.kid !== "string") return undefined;
  const claims = JSON.parse(Buffer.from(last, "base64url").toString("utf8")) as Record<string, unknown>;
  if (typeof claims.exp !== "number" || claims.exp <= Math.floor(Date.now() / 1000)) return undefined;
  const k = await nokkel(h.kid);
  if (!k) return undefined;
  const gyldig = verify("sha256", Buffer.from(`${hode}.${last}`), { key: k, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
  // A bad signature is rejected here, as supabase-js would.
  if (!gyldig) return null;
  if (typeof claims.sub !== "string" || !claims.sub) return undefined;
  const meta = claims.user_metadata;
  return {
    supabase: db(token),
    user: {
      id: claims.sub,
      email: typeof claims.email === "string" ? claims.email : undefined,
      user_metadata: meta && typeof meta === "object" ? (meta as Record<string, unknown>) : {},
    },
  };
}

/** The signed-in user and a database client acting as them, or null for guests and invalid sessions. */
export async function hentInnlogget(): Promise<Innlogget | null> {
  try {
    const store = await cookies();
    const liste = store.getAll();
    if (!hasAuthCookie(liste)) return null;
    const rask = await raskSjekk(liste).catch(() => undefined);
    if (rask !== undefined) return rask;
    const { createClient } = await import("./server");
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    const id = claims?.sub;
    if (error || !claims || !id) return null;
    // supabase-js's `from`/`rpc` behave like PostgrestClient's (they delegate to one).
    return { supabase: supabase as unknown as Db, user: { id, email: claims.email, user_metadata: claims.user_metadata ?? {} } };
  } catch {
    return null;
  }
}
