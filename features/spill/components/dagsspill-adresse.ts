// Where in-app navigation sends a player who opens a daily game.
//
// The public address (/spill/<game>, ?dato=…) goes through Proxy, which picks the day by the server's clock: one
// function call per visit. Inside the app the browser can pick the day itself and ask for the per-date page through
// /spill/d/<game>/<day> instead, which Proxy does not match (next.config.ts rewrites it), so the page comes straight
// from the CDN. It only does so when it is sure of the day: the clock is the server's, read once per tab from the
// Date header of a static file, and never in the minutes around midnight. Otherwise, the public address as before.
// The pages themselves refuse a day that has not come (app/(site)/spill/dag-for-side.ts), however it is asked for.

import { erGyldigDato, iDagOslo } from "../lib/dag"
import { dagSegment, forsteDag, lesDagSegment } from "../lib/ruting"
import type { SpillId } from "../lib/spill"
import utenProxy from "./dagsspill-uten-proxy.json"

// Games whose per-date page guards itself against days to come (next.config.ts rewrites exactly these). 6/7-Stegern's
// page does not yet, so it keeps Proxy. A game missing here simply keeps its public address.
const DAGSSPILL_UTEN_PROXY = new Set<string>(utenProxy)

const ALIAS = "/spill/d/"
const KLOKKE_NOKKEL = "thodh-serverklokke"
/** How far from midnight the day counts as certain; covers the Date header's whole seconds and a slow round trip. */
const MARGIN_MS = 3 * 60_000

/** Server time minus this browser's time, in ms. undefined: not asked yet; null: asked, no answer (yet). */
let forskyvning: number | null | undefined
const lyttere = new Set<() => void>()

function settForskyvning(verdi: number) {
  forskyvning = verdi
  for (const varsle of lyttere) varsle()
}

/** For useSyncExternalStore: links built from dagsspillAdresse render again once the clock is known. */
export function abonnerKlokke(varsle: () => void) {
  lyttere.add(varsle)
  return () => {
    lyttere.delete(varsle)
  }
}

export function klokkeKjent() {
  return typeof forskyvning === "number"
}

/** Learns the server's clock once per tab, from a static file the CDN serves (no function call). */
export function stillKlokke() {
  if (typeof window === "undefined" || forskyvning !== undefined) return
  try {
    const lagret = sessionStorage.getItem(KLOKKE_NOKKEL)
    if (lagret !== null && Number.isFinite(Number(lagret))) {
      settForskyvning(Number(lagret))
      return
    }
  } catch {
    // No storage: ask the server below.
  }
  forskyvning = null
  const sendt = Date.now()
  void fetch("/manifest.webmanifest", { method: "HEAD", cache: "no-store" })
    .then((svar) => {
      const servertid = Date.parse(svar.headers.get("date") ?? "")
      if (!svar.ok || Number.isNaN(servertid)) return
      // The header is in whole seconds and was written somewhere in the round trip: take the middle of both.
      const verdi = Math.round(servertid + 500 - (sendt + Date.now()) / 2)
      settForskyvning(verdi)
      try {
        sessionStorage.setItem(KLOKKE_NOKKEL, String(verdi))
      } catch {
        // Asked again in the next tab.
      }
    })
    .catch(() => undefined)
}

/** Address of a daily game's day (today without `dato`), for in-app navigation. */
export function dagsspillAdresse(id: SpillId, dato?: string) {
  const offentlig = dato ? `/spill/${id}?dato=${dato}` : `/spill/${id}`
  if (!DAGSSPILL_UTEN_PROXY.has(id) || typeof forskyvning !== "number") return offentlig
  const na = Date.now() + forskyvning
  const iDag = iDagOslo(new Date(na))
  if (iDagOslo(new Date(na - MARGIN_MS)) !== iDag || iDagOslo(new Date(na + MARGIN_MS)) !== iDag) return offentlig
  const dag = dato ?? iDag
  if (!erGyldigDato(dag) || dag > iDag || dag < forsteDag(id)) return offentlig
  return `${ALIAS}${id}/${dagSegment({ dato: dag, iDag: dag === iDag })}`
}

/** For a page reached through /spill/d/: its public address, to show in the address bar (and to share or reload). */
export function offentligAdresse(sti: string) {
  if (!sti.startsWith(ALIAS)) return null
  const [id, segment] = sti.slice(ALIAS.length).split("/")
  const dag = segment ? lesDagSegment(segment) : null
  if (!id || !dag) return null
  return dag.iDag ? `/spill/${id}` : `/spill/${id}?dato=${dag.dato}`
}
