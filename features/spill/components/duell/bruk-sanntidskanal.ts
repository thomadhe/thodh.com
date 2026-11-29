"use client"

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js"
import { useCallback, useEffect, useRef, useState } from "react"
import { tilkoblingsVisning, VAKT_INTERVALL_MS, vaktSjekk, vedSynlig, type Tilkobling } from "../../lib/duell/tilkobling"

// A Supabase Realtime channel (presence + broadcast) that stays up on phones: after a spell in the background, when
// the network comes back, or when the channel errors, times out or closes, it is built again from scratch on a fresh
// socket, and every (re)join calls `vedTilkoblet` so the client tracks its presence again and asks the room where the
// game is. Shared by poker and the duel rooms.

export type Kanalvalg = {
  /** The channel topic, e.g. `poker-bord:BCDF`. */
  navn: string
  /** This client's presence key; null while it is not known yet (then nothing connects). */
  nokkel: string | null
  supabaseUrl: string
  supabaseNokkel: string
  /** Registers the broadcast and presence handlers on a new channel (called again for every rebuilt channel). */
  oppsett: (kanal: RealtimeChannel) => void
  /** After every join, and when the tab comes back quickly: track presence and say hello. */
  vedTilkoblet: (kanal: RealtimeChannel) => void
}

type Intern = {
  lukket: boolean
  klient: SupabaseClient | null
  kanal: RealtimeChannel | null
  abonnert: boolean
  harVaertKlar: boolean
  ikkeAbonnertSiden: number
  byggetKl: number
  forsok: number
  skjultKl: number | null
  generasjon: number
}

export function useSanntidskanal(valg: Kanalvalg) {
  const { navn, nokkel, supabaseUrl, supabaseNokkel } = valg
  const valgRef = useRef(valg)
  useEffect(() => {
    valgRef.current = valg
  })

  const kanalRef = useRef<RealtimeChannel | null>(null)
  const [tilkobling, setTilkobling] = useState<Tilkobling>("kobler")
  /** When the channel was last joined (epoch ms); null until the first join. */
  const [tilkobletSiden, setTilkobletSiden] = useState<number | null>(null)
  const byggRef = useRef<() => void>(() => {})

  useEffect(() => {
    if (!nokkel) return
    const t: Intern = {
      lukket: false,
      klient: null,
      kanal: null,
      abonnert: false,
      harVaertKlar: false,
      ikkeAbonnertSiden: Date.now(),
      byggetKl: 0,
      forsok: 0,
      skjultKl: typeof document !== "undefined" && document.hidden ? Date.now() : null,
      generasjon: 0,
    }

    const visning = () => setTilkobling(tilkoblingsVisning(Date.now(), t.abonnert, t.harVaertKlar, t.ikkeAbonnertSiden))

    const rivGammel = () => {
      const gammel = t.klient
      t.klient = null
      t.kanal = null
      kanalRef.current = null
      // Leave politely if the socket still works; a dead one is simply dropped.
      if (gammel) void gammel.removeAllChannels().catch(() => undefined)
    }

    const bygg = async () => {
      if (t.lukket) return
      const generasjon = ++t.generasjon
      t.byggetKl = Date.now()
      if (t.abonnert) {
        t.abonnert = false
        t.ikkeAbonnertSiden = Date.now()
      }
      rivGammel()
      visning()
      const { createClient } = await import("@supabase/supabase-js")
      if (t.lukket || generasjon !== t.generasjon) return
      const klient = createClient(supabaseUrl, supabaseNokkel, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: `sanntid-${navn}-${generasjon}` },
        realtime: { heartbeatIntervalMs: 15_000 },
      })
      const kanal = klient.channel(navn, { config: { broadcast: { self: false }, presence: { key: nokkel } } })
      t.klient = klient
      t.kanal = kanal
      kanalRef.current = kanal
      valgRef.current.oppsett(kanal)
      kanal.subscribe((st) => {
        if (t.lukket || t.kanal !== kanal) return
        if (st === "SUBSCRIBED") {
          t.abonnert = true
          t.harVaertKlar = true
          t.forsok = 0
          setTilkobletSiden(Date.now())
          visning()
          valgRef.current.vedTilkoblet(kanal)
        } else {
          // CHANNEL_ERROR, TIMED_OUT or CLOSED: the watchdog builds it again after a short back-off.
          if (t.abonnert) t.ikkeAbonnertSiden = Date.now()
          t.abonnert = false
          visning()
        }
      })
    }
    byggRef.current = () => {
      t.forsok = 0
      void bygg()
    }

    const frisk = () => {
      if (t.kanal && t.abonnert) valgRef.current.vedTilkoblet(t.kanal)
    }

    const vedSynlighet = () => {
      if (document.hidden) {
        t.skjultKl = Date.now()
        return
      }
      const skjultMs = t.skjultKl === null ? 0 : Date.now() - t.skjultKl
      t.skjultKl = null
      if (!t.abonnert || vedSynlig(skjultMs) === "bygg") void bygg()
      else frisk()
    }
    const vedOnline = () => void bygg()
    const vedPageshow = (e: PageTransitionEvent) => {
      if (e.persisted) void bygg()
    }

    const vakt = window.setInterval(() => {
      if (document.hidden) return
      visning()
      if (vaktSjekk(Date.now(), t.abonnert, Math.max(t.ikkeAbonnertSiden, t.byggetKl), t.forsok) === "bygg") {
        t.forsok++
        void bygg()
      }
    }, VAKT_INTERVALL_MS)

    document.addEventListener("visibilitychange", vedSynlighet)
    window.addEventListener("online", vedOnline)
    window.addEventListener("pageshow", vedPageshow)
    void bygg()

    return () => {
      t.lukket = true
      window.clearInterval(vakt)
      document.removeEventListener("visibilitychange", vedSynlighet)
      window.removeEventListener("online", vedOnline)
      window.removeEventListener("pageshow", vedPageshow)
      rivGammel()
    }
  }, [navn, nokkel, supabaseUrl, supabaseNokkel])

  const send = useCallback((hendelse: string, payload: Record<string, unknown>) => {
    void kanalRef.current?.send({ type: "broadcast", event: hendelse, payload })
  }, [])

  /** Builds the channel again now (the "try again" button). */
  const kobleTilIgjen = useCallback(() => byggRef.current(), [])

  return { kanalRef, tilkobling, tilkobletSiden, send, kobleTilIgjen }
}
