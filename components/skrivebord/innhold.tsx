"use client"

import { useState } from "react"
import { CONTACT_EMAIL, shippedProjects } from "@/lib/projects"
import { useT } from "@/lib/sprak"
import { Ikon } from "./ikoner"

function OsKnapp({ children, onClick, href }: { children: React.ReactNode; onClick?: () => void; href?: string }) {
  const stil = "os-knapp inline-flex min-h-[26px] min-w-[76px] items-center justify-center gap-2 px-3 text-[12px] text-black"
  if (href) {
    return (
      <a href={href} className={stil}>
        {children}
      </a>
    )
  }
  return (
    <button type="button" onClick={onClick} className={stil}>
      {children}
    </button>
  )
}

/** "About" dialog: the personal bit lives here instead of on the desktop. */
export function OmThodh({ lukk }: { lukk: () => void }) {
  const t = useT()
  return (
    <div className="flex h-full flex-col gap-4 p-4 text-[12px] text-black">
      <div className="flex gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center bg-gradient-to-b from-[var(--os-tittel)] to-[var(--os-tittel-2)] text-2xl font-black text-white shadow-[inset_-2px_-2px_#0006,inset_2px_2px_#fff6]">
          t
        </div>
        <div className="space-y-1.5">
          <p className="text-[15px] font-bold">thodh.com 98</p>
          <p>{t("Student. Boler. Vibekoder.", "Student. Lifter. Vibecoder.")}</p>
          <p className="text-neutral-700">
            {t(
              "Når en app ligger bak en betalingsvegg, eller jeg savner noe jeg trenger – hvorfor ikke bare lage det?",
              "When an app is behind a paywall, or I'm missing something I need — why not just build it?",
            )}
          </p>
        </div>
      </div>
      <div className="os-inn space-y-1 p-2.5 text-neutral-700">
        <p>{t("Installerte programmer", "Installed programs")}: {shippedProjects.length}</p>
        <p>{t("Lisensiert til: deg, gratis, for alltid.", "Licensed to: you, free, forever.")}</p>
        <p>{t("Lær → Bygg → Del", "Learn → Build → Share")}</p>
      </div>
      <div className="mt-auto flex justify-end gap-2">
        <OsKnapp href={`mailto:${CONTACT_EMAIL}`}>{t("Kontakt…", "Contact…")}</OsKnapp>
        <OsKnapp onClick={lukk}>OK</OsKnapp>
      </div>
    </div>
  )
}

export function Papirkurv() {
  const t = useT()
  return (
    <div className="flex h-full items-center gap-4 p-5 text-[12px] text-black">
      <Ikon navn="papirkurv" storrelse={40} className="shrink-0" />
      <p>
        {t(
          "Papirkurven er tom. Alle dårlige ideer ble shippet likevel.",
          "The Recycle Bin is empty. All bad ideas were shipped anyway.",
        )}
      </p>
    </div>
  )
}

type InstallHendelse = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let lagretHendelse: InstallHendelse | null = null
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault()
    lagretHendelse = e as InstallHendelse
  })
}

/** "Install as app": the browser's own install prompt where there is one, otherwise the steps for this phone. */
export function InstallerApp({ lukk }: { lukk: () => void }) {
  const t = useT()
  const [ferdig, setFerdig] = useState(false)
  const [hendelse] = useState(() => lagretHendelse)
  const enhet = useState(() => {
    if (typeof navigator === "undefined") return "annen"
    const ua = navigator.userAgent
    if (/iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)) return "ios"
    if (/Android/.test(ua)) return "android"
    return "annen"
  })[0]
  const installert = typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches

  const steg =
    enhet === "ios"
      ? [
          t("Åpne thodh.com i Safari.", "Open thodh.com in Safari."),
          t("Trykk på Del-knappen (firkanten med pil opp).", "Tap the Share button (the square with an arrow)."),
          t("Velg «Legg til på Hjem-skjerm».", "Choose “Add to Home Screen”."),
        ]
      : enhet === "android"
        ? [
            t("Åpne menyen ⋮ øverst til høyre i Chrome.", "Open the ⋮ menu at the top right in Chrome."),
            t("Velg «Installer app» eller «Legg til på startskjermen».", "Choose “Install app” or “Add to Home screen”."),
          ]
        : [
            t("I Chrome eller Edge: klikk installer-ikonet til høyre i adressefeltet.", "In Chrome or Edge: click the install icon at the right of the address bar."),
            t("På mobil: bruk «Legg til på Hjem-skjerm» i nettleserens meny.", "On a phone: use “Add to Home Screen” in the browser menu."),
          ]

  return (
    <div className="flex h-full flex-col gap-3 p-4 text-[12px] text-black">
      <div className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny local icon */}
        <img src="/app/ikon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-[10px]" />
        <p className="leading-snug">
          {installert
            ? t("Du bruker allerede thodh som app. 🎉", "You're already using thodh as an app. 🎉")
            : t(
                "Legg thodh på hjemskjermen. Den åpner i fullskjerm som en vanlig app, uten App Store eller Google Play.",
                "Put thodh on your home screen. It opens full screen like a normal app, no App Store or Google Play needed.",
              )}
        </p>
      </div>
      {!installert ? (
        hendelse && !ferdig ? (
          <OsKnapp
            onClick={async () => {
              await hendelse.prompt()
              await hendelse.userChoice.catch(() => undefined)
              lagretHendelse = null
              setFerdig(true)
            }}
          >
            {t("Installer thodh", "Install thodh")}
          </OsKnapp>
        ) : (
          <ol className="os-inn list-decimal space-y-1 py-2.5 pr-2.5 pl-7">
            {steg.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        )
      ) : null}
      <div className="mt-auto flex justify-end">
        <OsKnapp onClick={lukk}>OK</OsKnapp>
      </div>
    </div>
  )
}
