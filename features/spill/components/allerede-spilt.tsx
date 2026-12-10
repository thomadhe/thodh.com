"use client"

import { Trophy } from "lucide-react"
import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import { kanVaereInnlogget } from "@/lib/innlogget-hint"
import { useSprak, useT } from "@/lib/sprak"
import { formaterDato } from "../lib/dag"
import { lesLagret, type Resultat } from "../lib/lagring"
import { oversettEtikett, spillNavn } from "../lib/sosial"
import type { SpillId } from "../lib/spill"

// A day's game is stored only in the browser it was played in, so on another device it looks unplayed. The
// account keeps the first result of each day and refuses any later one, so playing again there counts for nothing
// and only confuses. Signed in, a game this device hasn't finished asks the account first; with a result there,
// the page shows it instead of a fresh game, with a way to play anyway that is plainly marked as not counting.

type Rad = { status: string; etikett: string | null; poeng: number | null }

/** Remembered for the tab a few minutes after the account said "not signed in", so guests skip the request. */
const GJEST = "spill-gjest"
const GJEST_MS = 10 * 60_000
const likevelNokkel = (id: SpillId, dato: string) => `spill-likevel:${id}:${dato}`

function lesFlagg(lager: () => Storage, nokkel: string) {
  try {
    return lager().getItem(nokkel)
  } catch {
    return null
  }
}

function skrivFlagg(lager: () => Storage, nokkel: string, verdi: string) {
  try {
    lager().setItem(nokkel, verdi)
  } catch {
    // Without storage the check simply runs again next time.
  }
}

/** Whether this device has the day finished (then it shows its own result) or the player chose to play anyway. */
function trengerIkkeSjekk(id: SpillId, dato: string) {
  const status = lesLagret<{ resultat?: Resultat }>(id, dato)?.resultat?.status
  if (status && status !== "pagar") return true
  if (lesFlagg(() => localStorage, likevelNokkel(id, dato))) return true
  // A guest (no session cookie in this browser) has no account to ask.
  if (!kanVaereInnlogget()) return true
  const gjest = Number(lesFlagg(() => sessionStorage, GJEST))
  return gjest > 0 && Date.now() - gjest < GJEST_MS
}

type KontoRad = Rad & { spill_id?: string; dato?: string }

// One request covers every game of the day: a player who opens several games in a row asks the account once, not
// once per game. Kept for the tab as long as the guest flag; a result saved elsewhere in between shows on the next.
const resultaterNokkel = (dato: string) => `spill-konto-resultater:${dato}`

async function kontoensResultater(dato: string): Promise<KontoRad[] | null> {
  try {
    const lagret = JSON.parse(lesFlagg(() => sessionStorage, resultaterNokkel(dato)) ?? "null") as { kl: number; rader: KontoRad[] } | null
    if (lagret && Date.now() - lagret.kl < GJEST_MS) return lagret.rader
  } catch {
    // Unreadable: ask again.
  }
  try {
    const r = await fetch(`/spill/api/resultater?${new URLSearchParams({ dato })}`, { cache: "no-store" })
    if (r.status === 401) {
      skrivFlagg(() => sessionStorage, GJEST, String(Date.now()))
      return null
    }
    if (!r.ok) return null
    const rader = ((await r.json().catch(() => null)) as { resultater?: KontoRad[] } | null)?.resultater
    if (!Array.isArray(rader)) return null
    skrivFlagg(() => sessionStorage, resultaterNokkel(dato), JSON.stringify({ kl: Date.now(), rader }))
    return rader
  } catch {
    return null
  }
}

export function AlleredeSpilt({ spillId, dato, children }: { spillId: SpillId; dato: string; children: ReactNode }) {
  const [funnet, setFunnet] = useState<{ nokkel: string; rad: Rad } | null>(null)
  const nokkel = `${spillId}:${dato}`

  useEffect(() => {
    if (trengerIkkeSjekk(spillId, dato)) return
    let aktiv = true
    void kontoensResultater(dato).then((rader) => {
      const rad = rader?.find((x) => x.spill_id === spillId && x.dato === dato)
      // Finished here while the request ran: this device's own result stands.
      if (aktiv && rad && !trengerIkkeSjekk(spillId, dato)) setFunnet({ nokkel: `${spillId}:${dato}`, rad })
    })
    return () => {
      aktiv = false
    }
  }, [spillId, dato])

  if (funnet?.nokkel !== nokkel) return children
  return (
    <AlleredeSpiltKort
      spillId={spillId}
      dato={dato}
      rad={funnet.rad}
      spillLikevel={() => {
        skrivFlagg(() => localStorage, likevelNokkel(spillId, dato), "1")
        setFunnet(null)
      }}
    />
  )
}

function AlleredeSpiltKort({ spillId, dato, rad, spillLikevel }: { spillId: SpillId; dato: string; rad: Rad; spillLikevel: () => void }) {
  const sprak = useSprak()
  const t = useT()
  const status =
    rad.status === "vunnet" ? t("Vunnet", "Won") : rad.status === "tapt" ? t("Tapt", "Lost") : t("Ferdig", "Finished")
  return (
    <div className="mel-inn flex flex-col gap-3">
      <section className="rounded-[28px] border border-white/[0.07] bg-[var(--spill-flate)] px-5 pt-6 pb-6 text-center">
        <p className="text-[13px] font-medium text-neutral-500">
          {spillNavn(spillId, sprak)} · {formaterDato(dato, "kort", sprak)}
        </p>
        <h2 className="mt-3 text-[clamp(1.35rem,5.8vw,1.7rem)] leading-tight font-semibold tracking-[-0.015em] text-neutral-950">
          {t("Du har allerede spilt denne", "You've already played this one")}
        </h2>
        {rad.etikett ? (
          <p className="mt-4 text-[clamp(2rem,10vw,2.8rem)] leading-none font-bold tracking-[-0.03em] tabular-nums text-neutral-950">
            {oversettEtikett(rad.etikett, sprak)}
          </p>
        ) : null}
        <p className="mt-2 text-sm font-medium text-neutral-600">{status}</p>
        <p className="mx-auto mt-4 max-w-sm text-[14px] leading-snug text-neutral-600">
          {t(
            "Resultatet er lagret på kontoen din, trolig fra en annen enhet eller nettleser. Det er det som teller.",
            "The result is saved to your account, probably from another device or browser. That's the one that counts.",
          )}
        </p>
      </section>
      <Link prefetch={false}
        href="/spill/ledertavle"
        className="inline-flex h-14 w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-neutral-950 text-base font-semibold text-[#18191b] shadow-[0_1px_0_rgb(255_255_255/0.4)_inset] transition hover:bg-white active:scale-[0.99]"
      >
        <Trophy className="h-4 w-4" aria-hidden="true" />
        {t("Se ledertavla", "See the leaderboard")}
      </Link>
      <button
        type="button"
        onClick={spillLikevel}
        className="w-full py-2 text-center text-[14px] font-medium text-neutral-500 transition hover:text-neutral-800"
      >
        {t("Spill likevel (teller ikke)", "Play anyway (doesn't count)")}
      </button>
    </div>
  )
}
