"use client"

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { kanVaereInnlogget } from "@/lib/innlogget-hint"
import { useSanntidskanal } from "../components/duell/bruk-sanntidskanal"
import type { DuellModus, VennOppforing } from "./sosial"
import { sendUtfordringPing } from "./utfordring-varsel"
import { lesVenneBord, vertKanal, type VenneBord, type VertSpill } from "./venne-bord-data"

export { venneBordLenke, venneBordTekst, type VenneBord } from "./venne-bord-data"

// "Thomas sitter ved et pokerbord · Bli med": a logged-in host announces the table or duel room they host through
// Realtime presence on their own channel, `spill-vert:<user id>`. Their friends (who know that id from the friend
// list) listen on it from /spill/dueller and can join with one tap; an invite adds the friend's id to the list and
// nudges them through the existing challenge ping. Nothing is stored in the database: when the host closes the tab,
// the presence is gone. Anyone who knows the host's user id could listen too; a friends-only poker table still
// refuses them a seat.

type MinProfil = { userId: string; visningsnavn: string | null }

/**
 * For the host: while `aktiv`, tells the host's friends where they are. Also gives the friend list (for "Inviter
 * venn") and `inviter`. Does nothing for a guest (the friend API answers 401).
 */
export function useVertSynlighet(valg: {
  aktiv: boolean
  spillId: VertSpill
  kode: string
  modus?: DuellModus
  antall: number
  bareVenner?: boolean
  navn?: string
  supabaseUrl: string
  supabaseNokkel: string
}) {
  const { aktiv, spillId, kode, modus = "runder", antall, bareVenner = false, navn, supabaseUrl, supabaseNokkel } = valg
  const [profil, setProfil] = useState<MinProfil | null>(null)
  const [venner, setVenner] = useState<VennOppforing[]>([])
  const [innlogget, setInnlogget] = useState<boolean | null>(null)
  const [inviterte, setInviterte] = useState<string[]>([])
  const hentet = useRef(false)

  const hentVenner = useCallback(async () => {
    if (!kanVaereInnlogget()) {
      setInnlogget(false)
      return
    }
    try {
      const svar = await fetch("/spill/api/venner", { cache: "no-store" })
      if (svar.status === 401) {
        setInnlogget(false)
        return
      }
      if (!svar.ok) return
      const d = (await svar.json()) as { profil?: MinProfil; venner?: VennOppforing[] }
      setInnlogget(true)
      if (d.profil?.userId) setProfil(d.profil)
      setVenner(d.venner ?? [])
    } catch {}
  }, [])

  useEffect(() => {
    if (!aktiv || hentet.current) return
    hentet.current = true
    void hentVenner()
  }, [aktiv, hentVenner])

  const melding = useMemo(
    () => ({ spillId, kode, modus, antall, bareVenner, navn: (profil?.visningsnavn || navn || "").slice(0, 24), inviterte }),
    [spillId, kode, modus, antall, bareVenner, profil?.visningsnavn, navn, inviterte],
  )
  const meldingRef = useRef(melding)
  useEffect(() => {
    meldingRef.current = melding
  })

  const { kanalRef, tilkobling } = useSanntidskanal({
    navn: profil ? vertKanal(profil.userId) : "spill-vert:ingen",
    nokkel: aktiv && profil ? "vert" : null,
    supabaseUrl,
    supabaseNokkel,
    oppsett: () => {},
    vedTilkoblet: (ch) => void ch.track(meldingRef.current),
  })

  useEffect(() => {
    if (tilkobling === "klar") void kanalRef.current?.track(melding)
  }, [melding, tilkobling, kanalRef])

  const inviter = useCallback(
    (vennId: string) => {
      setInviterte((l) => (l.includes(vennId) ? l : [...l, vennId].slice(-40)))
      void sendUtfordringPing(supabaseUrl, supabaseNokkel, vennId)
    },
    [supabaseUrl, supabaseNokkel],
  )

  return { innlogget, profil, venner, inviterte, inviter, hentVenner }
}

/** For a friend: the tables and duel rooms the given friends host right now, live. */
export function useVennersBord(venner: Pick<VennOppforing, "brukerId">[], supabaseUrl: string, supabaseNokkel: string) {
  const ider = useMemo(() => [...new Set(venner.map((v) => v.brukerId))].sort().join(","), [venner])
  const [bord, setBord] = useState<Record<string, VenneBord | null>>({})
  const [generasjon, setGenerasjon] = useState(0)

  // A tab back from the background, or the network back: listen again on fresh channels.
  useEffect(() => {
    let skjultKl: number | null = null
    const synlig = () => {
      if (document.hidden) skjultKl = Date.now()
      else if (skjultKl !== null && Date.now() - skjultKl > 8000) setGenerasjon((g) => g + 1)
    }
    const online = () => setGenerasjon((g) => g + 1)
    document.addEventListener("visibilitychange", synlig)
    window.addEventListener("online", online)
    return () => {
      document.removeEventListener("visibilitychange", synlig)
      window.removeEventListener("online", online)
    }
  }, [])

  useEffect(() => {
    if (!ider || !supabaseUrl || !supabaseNokkel) return
    let aktiv = true
    let klient: SupabaseClient | null = null
    const kanaler: RealtimeChannel[] = []
    void import("@supabase/supabase-js").then(({ createClient }) => {
      if (!aktiv) return
      klient = createClient(supabaseUrl, supabaseNokkel, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: `venne-bord-${generasjon}` },
      })
      for (const id of ider.split(",")) {
        const ch = klient.channel(vertKanal(id), { config: { presence: { key: `lytter-${crypto.randomUUID().slice(0, 8)}` } } })
        ch.on("presence", { event: "sync" }, () => {
          const metas = ch.presenceState()["vert"]
          const b = metas?.length ? lesVenneBord(id, metas[metas.length - 1]) : null
          setBord((g) => ({ ...g, [id]: b }))
        })
        ch.subscribe()
        kanaler.push(ch)
      }
    })
    return () => {
      aktiv = false
      if (klient) void klient.removeAllChannels().catch(() => undefined)
    }
  }, [ider, supabaseUrl, supabaseNokkel, generasjon])

  return useMemo(() => {
    const gyldige = new Set(ider.split(","))
    return Object.values(bord).filter((b): b is VenneBord => b !== null && gyldige.has(b.brukerId))
  }, [bord, ider])
}
