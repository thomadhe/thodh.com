"use client"

import { useEffect, useState } from "react"
import { erIos, finnNettleser, installasjonsSteg, kjorerSomApp, kortTips, type Nettleser, type StegIkon } from "@/lib/app-installasjon"
import { useT } from "@/lib/sprak"
import { OsKnapp } from "./innhold"

type InstallHendelse = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let lagretHendelse: InstallHendelse | null = null
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault()
    lagretHendelse = e as InstallHendelse
  })
}

const naaNettleser = (): Nettleser =>
  typeof navigator === "undefined" ? "annen" : finnNettleser(navigator.userAgent, navigator.maxTouchPoints)

/** The browser buttons drawn the way iOS draws them, so the step matches what is on screen. */
function StegSymbol({ ikon }: { ikon: StegIkon }) {
  const strek = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-[#b8b8b8] bg-white text-[#007aff] shadow-[0_1px_0_#0001]"
    >
      <svg viewBox="0 0 16 16" width={16} height={16}>
        {ikon === "del" ? (
          <>
            <path d="M8 1.5v8.5M5.2 4.2 8 1.5l2.8 2.7" {...strek} />
            <path d="M5.5 6.5H4v8h8v-8h-1.5" {...strek} />
          </>
        ) : ikon === "mer" ? (
          <>
            <circle cx="3.2" cy="8" r="1.3" fill="currentColor" />
            <circle cx="8" cy="8" r="1.3" fill="currentColor" />
            <circle cx="12.8" cy="8" r="1.3" fill="currentColor" />
          </>
        ) : ikon === "legg-til" ? (
          <>
            <rect x="2" y="2" width="12" height="12" rx="2.6" {...strek} />
            <path d="M8 5v6M5 8h6" {...strek} />
          </>
        ) : ikon === "meny" ? (
          <path d="M2.5 4h11M2.5 8h11M2.5 12h11" {...strek} />
        ) : ikon === "safari" ? (
          <>
            <circle cx="8" cy="8" r="6.2" {...strek} />
            <path d="m10.6 5.4-1.6 3.6-3.6 1.6 1.6-3.6z" fill="currentColor" />
          </>
        ) : (
          <path d="m3.5 8.5 3 3 6-7" {...strek} />
        )}
      </svg>
    </span>
  )
}

/** "Install as app": the browser's own install prompt where there is one, otherwise the steps for this browser. */
export function InstallerApp({ lukk }: { lukk: () => void }) {
  const t = useT()
  const [ferdig, setFerdig] = useState(false)
  const [hendelse] = useState(() => lagretHendelse)
  const [nettleser] = useState(naaNettleser)
  const [installert] = useState(kjorerSomApp)
  const steg = installasjonsSteg(nettleser)

  return (
    <div className="flex min-h-full flex-col gap-3 p-4 text-[12px] text-black">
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
          <ol className="os-inn space-y-2 p-2.5">
            {steg.map((s, i) => (
              <li key={s.no} className="flex items-center gap-2.5">
                <span className="w-3 shrink-0 text-right font-bold tabular-nums text-neutral-600">{i + 1}</span>
                <StegSymbol ikon={s.ikon} />
                <span className="leading-snug">{t(s.no, s.en)}</span>
              </li>
            ))}
          </ol>
        )
      ) : null}
      {!installert && nettleser === "safari-ny" ? (
        <p className="text-[11px] leading-snug text-neutral-600">
          {t(
            "Ser du Del-knappen direkte nederst på skjermen, kan du hoppe over steg 1.",
            "If you can see the Share button at the bottom of the screen, skip step 1.",
          )}
        </p>
      ) : null}
      <div className="mt-auto flex justify-end">
        <OsKnapp onClick={lukk}>OK</OsKnapp>
      </div>
    </div>
  )
}

const TIPS_NOKKEL = "app-tips:vist"

/**
 * A thodh98 tray balloon, once per device, on iPhones and iPads that have not added thodh to the home screen.
 * iOS has no install button for websites, so this is the only nudge. It waits for the monthly winner to close.
 */
export function AppTips({ visMeg, bunn }: { visMeg: () => void; bunn: number }) {
  const t = useT()
  const [tips, setTips] = useState<{ no: string; en: string } | null>(null)

  useEffect(() => {
    const nettleser = naaNettleser()
    const tekst = kortTips(nettleser)
    if (!tekst || !erIos(nettleser) || kjorerSomApp()) return
    try {
      if (localStorage.getItem(TIPS_NOKKEL)) return
    } catch {
      return
    }
    let id = 0
    const prov = () => {
      // Never on top of another popup: wait until the monthly winner is closed.
      if (document.querySelector(".mv-bakgrunn")) {
        id = window.setTimeout(prov, 2000)
        return
      }
      try {
        localStorage.setItem(TIPS_NOKKEL, "1")
      } catch {}
      setTips(tekst)
    }
    id = window.setTimeout(prov, 4000)
    return () => window.clearTimeout(id)
  }, [])

  if (!tips) return null

  return (
    <div
      role="status"
      className="os-apne fixed right-2 z-[9000] w-[min(290px,calc(100vw-16px))] rounded-[7px] border border-black bg-[#ffffe1] px-3 pt-2 pb-2.5 text-[12px] text-black shadow-[2px_2px_0_#0005]"
      style={{ bottom: bunn + 12 }}
    >
      <div className="flex items-start gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny local icon */}
        <img src="/app/ikon-192.png" alt="" width={20} height={20} className="mt-px h-5 w-5 shrink-0 rounded-[5px]" />
        <p className="flex-1 font-bold leading-tight">{t("Legg thodh på hjemskjermen", "Add thodh to your home screen")}</p>
        <button
          type="button"
          onClick={() => setTips(null)}
          aria-label={t("Lukk", "Close")}
          className="os-knapp -mt-0.5 -mr-1 flex h-[18px] w-5 shrink-0 items-center justify-center p-0 text-[11px] leading-none font-bold"
        >
          ✕
        </button>
      </div>
      <p className="mt-1.5 leading-snug">
        {t("Den åpner i fullskjerm som en vanlig app.", "It opens full screen like a normal app.")} {t(tips.no, tips.en)}
      </p>
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          onClick={() => {
            setTips(null)
            visMeg()
          }}
          className="os-knapp h-[24px] px-2.5 text-[12px]"
        >
          {t("Vis meg hvordan", "Show me how")}
        </button>
      </div>
      {/* The tail points down at the tray, and at Safari's ⋯ button just below the page. */}
      <span
        aria-hidden="true"
        className="absolute right-6 -bottom-[7px] h-3 w-3 rotate-45 border-r border-b border-black bg-[#ffffe1]"
      />
    </div>
  )
}
