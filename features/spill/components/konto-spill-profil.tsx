"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useT } from "@/lib/sprak"
import type { ProfilInfo } from "../lib/sosial"
import { VisningsnavnSkjema } from "./spill-sosial-ramme"

/** Display-name & friend-code section embedded on /konto (light theme). */
export function KontoSpillProfil() {
  const t = useT()
  const [profil, setProfil] = useState<ProfilInfo | null>(null)
  const [laster, setLaster] = useState(true)

  useEffect(() => {
    let aktiv = true
    void fetch("/spill/api/profil", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { profil?: ProfilInfo | null } | null) => {
        if (aktiv && d?.profil) setProfil(d.profil)
      })
      .catch(() => undefined)
      .finally(() => {
        if (aktiv) setLaster(false)
      })
    return () => {
      aktiv = false
    }
  }, [])

  return (
    <section className="os-inn mt-3 bg-white p-3 sm:p-4">
      <h2 className="text-[13px] font-bold text-black">{t("Visningsnavn i spill", "Game display name")}</h2>
      <p className="mt-1 text-[12px] leading-snug text-[#444]">
        {t(
          "Dette navnet vises på ledertavler og i vennelister på thodh.com/spill. E-postadressen din vises aldri til andre.",
          "This name appears on leaderboards and friend lists on thodh.com/spill. Your email address is never shown to others.",
        )}
      </p>
      <div className="mt-4">
        {laster ? (
          <div className="h-10 animate-pulse rounded-xl bg-neutral-100" />
        ) : (
          <VisningsnavnSkjema profil={profil} onLagret={setProfil} tema="lys" />
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-neutral-200 pt-2.5 text-[12px] text-[#000080] underline">
        <Link href="/spill/historikk" className="hover:text-neutral-950 hover:underline">
          {t("Historikk →", "History →")}
        </Link>
        <Link href="/spill/ledertavle" className="hover:text-neutral-950 hover:underline">
          {t("Ledertavle →", "Leaderboard →")}
        </Link>
        <Link href="/spill/venner" className="hover:text-neutral-950 hover:underline">
          {t("Venner →", "Friends →")}
        </Link>
        <Link href="/spill/dueller" className="hover:text-neutral-950 hover:underline">
          {t("Dueller →", "Duels →")}
        </Link>
      </div>
    </section>
  )
}
