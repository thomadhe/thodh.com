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
    <fieldset className="mt-5 min-w-0 border border-[#808080] px-3 pt-0.5 pb-3 shadow-[1px_1px_#fff,inset_1px_1px_#fff]">
      <legend className="relative -top-[3px] px-1 text-[12px] leading-none font-bold text-black">{t("Visningsnavn i spill", "Game display name")}</legend>
      <p className="mt-0.5 text-[12px] leading-snug text-[#444]">
        {t(
          "Dette navnet vises på ledertavler og i vennelister på thodh.com/spill. E-postadressen din vises aldri til andre.",
          "This name appears on leaderboards and friend lists on thodh.com/spill. Your email address is never shown to others.",
        )}
      </p>
      <div className="mt-2.5">
        {laster ? (
          <div className="os-felt h-[30px] animate-pulse" />
        ) : (
          <VisningsnavnSkjema profil={profil} onLagret={setProfil} tema="os" />
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Link href="/spill/historikk" className="os-knapp inline-flex h-[26px] items-center px-2.5 text-[12px] text-black">
          {t("Historikk", "History")}
        </Link>
        <Link href="/spill/ledertavle" className="os-knapp inline-flex h-[26px] items-center px-2.5 text-[12px] text-black">
          {t("Ledertavle", "Leaderboard")}
        </Link>
        <Link href="/spill/venner" className="os-knapp inline-flex h-[26px] items-center px-2.5 text-[12px] text-black">
          {t("Venner", "Friends")}
        </Link>
        <Link href="/spill/dueller" className="os-knapp inline-flex h-[26px] items-center px-2.5 text-[12px] text-black">
          {t("Dueller", "Duels")}
        </Link>
      </div>
    </fieldset>
  )
}
