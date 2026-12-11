// A Supabase stand-in for route tests: tables in memory, with the rules the real database keeps that the game routes
// lean on. `spill_okter` rejects a write whose `data.n` does not rise (trigger `spill_okter_monoton`) and keeps the
// highest `forsok`; both tables have the primary key (user_id, spill_id, dato), so a second insert gives 23505.
// Every call waits a little first, like a network round trip, so calls sent together really overlap.
// scripts/test.mjs points `@/lib/supabase/innlogget` and `@/lib/supabase/server` here, and `server-only` at nothing.

type Rad = Record<string, any>

export const db: Record<string, Rad[]> = { spill_okter: [], spill_resultater: [] }

/** The account the next requests are logged in as (they also need the auth cookie), or null for logged out. */
export const sesjon: { userId: string | null } = { userId: null }

export function tomDb() {
  for (const t of Object.keys(db)) db[t] = []
  sesjon.userId = null
}

const vent = () => new Promise((r) => setTimeout(r, 2 + Math.random() * 10))
const hent = (rad: Rad, k: string) => (k === "data->>n" ? (typeof rad.data?.n === "number" ? String(rad.data.n) : undefined) : rad[k])
const NOKKEL = ["user_id", "spill_id", "dato"]

function oppdaterOkt(gammel: Rad, ny: Rad) {
  const nN = ny.data?.n
  const gN = gammel.data?.n
  if (ny.data && typeof gN === "number" && (typeof nN !== "number" || nN <= gN)) {
    return { message: "spill_okter: eldre øktdata kan ikke erstatte nyere", code: "23514" }
  }
  Object.assign(gammel, ny, { forsok: Math.max(gammel.forsok ?? 0, ny.forsok ?? 0) })
  return null
}

class Bygger {
  filtre: [string, unknown][] = []
  op: "select" | "insert" | "upsert" | "update" = "select"
  rad: Rad | null = null
  valg: { ignoreDuplicates?: boolean } = {}
  medSelect = false
  constructor(public tabell: string) {
    db[tabell] ??= []
  }
  select() {
    if (this.op !== "select") this.medSelect = true
    return this
  }
  eq(k: string, v: unknown) {
    this.filtre.push([k, v])
    return this
  }
  in() {
    return this
  }
  gte() {
    return this
  }
  lte() {
    return this
  }
  order() {
    return this
  }
  limit() {
    return this
  }
  insert(rad: Rad) {
    this.op = "insert"
    this.rad = rad
    return this
  }
  upsert(rad: Rad, valg: { ignoreDuplicates?: boolean } = {}) {
    this.op = "upsert"
    this.rad = rad
    this.valg = valg
    return this
  }
  update(rad: Rad) {
    this.op = "update"
    this.rad = rad
    return this
  }
  private treff() {
    return db[this.tabell].filter((r) => this.filtre.every(([k, v]) => hent(r, k) === v))
  }
  private svar(rader: Rad[]) {
    return { data: this.medSelect ? structuredClone(rader) : null, error: null }
  }
  async kjor(): Promise<{ data: any; error: any }> {
    await vent()
    const t = db[this.tabell]
    if (this.op === "select") return { data: structuredClone(this.treff()), error: null }
    const ny = structuredClone(this.rad!)
    const finnes = t.find((r) => NOKKEL.every((k) => r[k] === ny[k]))
    if (this.op === "insert") {
      if (finnes) return { data: null, error: { code: "23505", message: "duplicate key" } }
      t.push(ny)
      return this.svar([ny])
    }
    if (this.op === "upsert") {
      if (!finnes) {
        t.push(ny)
        return this.svar([ny])
      }
      if (this.valg.ignoreDuplicates) return this.svar([])
      const feil = this.tabell === "spill_okter" ? oppdaterOkt(finnes, ny) : (Object.assign(finnes, ny), null)
      return feil ? { data: null, error: feil } : this.svar([finnes])
    }
    const ut: Rad[] = []
    for (const r of this.treff()) {
      const feil = this.tabell === "spill_okter" ? oppdaterOkt(r, structuredClone(ny)) : (Object.assign(r, structuredClone(ny)), null)
      if (feil) return { data: null, error: feil }
      ut.push(r)
    }
    return this.svar(ut)
  }
  async maybeSingle() {
    const { data, error } = await this.kjor()
    return { data: Array.isArray(data) ? (data[0] ?? null) : data, error }
  }
  then<A, B>(a: (v: { data: any; error: any }) => A, b?: (e: unknown) => B) {
    return this.kjor().then(a, b)
  }
}

const klient = { from: (t: string) => new Bygger(t) }

export async function hentInnlogget() {
  return sesjon.userId ? { supabase: klient as any, user: { id: sesjon.userId, user_metadata: {} } } : null
}

export function anonDb() {
  return klient as any
}

export async function createClient() {
  return {
    ...klient,
    auth: { getClaims: async () => ({ data: sesjon.userId ? { claims: { sub: sesjon.userId, user_metadata: {} } } : null, error: null }) },
  } as any
}

export function createAnonClient() {
  return createClient()
}

/** A POST to a game route, logged in as `sesjon.userId` when set. */
export function post(url: string, body: unknown) {
  return new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(sesjon.userId ? { cookie: "thodh-auth=1" } : {}) },
    body: JSON.stringify(body),
  })
}
