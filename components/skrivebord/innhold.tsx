"use client"

import { CONTACT_EMAIL } from "@/lib/projects"
import { useT } from "@/lib/sprak"
import { Ikon } from "./ikoner"

export function OsKnapp({ children, onClick, href }: { children: React.ReactNode; onClick?: () => void; href?: string }) {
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
      <div className="os-inn p-2.5 text-neutral-700">
        <p>
          {t("Vil du ta kontakt? Send en mail til", "Want to get in touch? Send an email to")}{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="break-all text-[#000080] underline">
            {CONTACT_EMAIL}
          </a>
        </p>
        <p className="mt-1.5">
          {t("Alle lenkene mine (YouTube, Instagram, X og mer):", "All my links (YouTube, Instagram, X and more):")}{" "}
          <a href={LINKTREE} target="_blank" rel="noopener" className="break-all text-[#000080] underline">
            linktr.ee/thodhyt
          </a>
        </p>
      </div>
      <div className="mt-auto flex justify-end gap-2">
        <OsKnapp href={`mailto:${CONTACT_EMAIL}`}>{t("Kontakt…", "Contact…")}</OsKnapp>
        <OsKnapp onClick={lukk}>OK</OsKnapp>
      </div>
    </div>
  )
}

export const YOUTUBE_KANAL = "https://www.youtube.com/@thodhyt"
/** Thomas' link page with every channel and profile. */
export const LINKTREE = "https://linktr.ee/thodhyt"

/** The YouTube channel: a short hello from Thomas and a subscribe button (opens YouTube's subscribe prompt). */
export function YouTubeHilsen({ lukk }: { lukk: () => void }) {
  const t = useT()
  return (
    <div className="flex h-full flex-col gap-4 p-4 text-[12px] text-black">
      <div className="flex gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- small local image */}
        <img src="/logos/thodh-youtube.png" alt="" width={64} height={64} className="h-16 w-16 shrink-0 rounded-full" />
        <div className="space-y-1.5">
          <p className="text-[15px] font-bold">{t("thodh på YouTube", "thodh on YouTube")}</p>
          <p>
            {t(
              "Sjekk gjerne ut thodh på YouTube og trykk abonner. Det ville betydd mye! Jeg lover spennende videoer <3",
              "Check out thodh on YouTube and hit subscribe. It would mean a lot! I promise exciting videos <3",
            )}
          </p>
          <p className="text-neutral-700">
            {t("Ny video hver uke, på engelsk.", "A new video every week.")}
          </p>
        </div>
      </div>
      <div className="mt-auto flex justify-end gap-2">
        <a
          href={LINKTREE}
          target="_blank"
          rel="noopener"
          className="os-knapp inline-flex min-h-[26px] min-w-[76px] items-center justify-center gap-2 px-3 text-[12px] text-black"
        >
          {t("Alle lenker…", "All links…")}
        </a>
        <a
          href={`${YOUTUBE_KANAL}?sub_confirmation=1`}
          target="_blank"
          rel="noopener"
          className="os-knapp inline-flex min-h-[26px] min-w-[76px] items-center justify-center gap-2 px-3 text-[12px] font-bold text-black"
        >
          {t("Abonner…", "Subscribe…")}
        </a>
        <OsKnapp onClick={lukk}>OK</OsKnapp>
      </div>
    </div>
  )
}

export function Papirkurv({ apneFlereSpill }: { apneFlereSpill: () => void }) {
  const t = useT()
  return (
    <div className="flex h-full items-center gap-4 p-5 text-[12px] text-black">
      <Ikon navn="papirkurv" storrelse={40} className="shrink-0" />
      <p className="leading-snug">
        {t("Papirkurven er tom. Alle ideene ble shippet likevel, og nå ligger de i ", "The Recycle Bin is empty. Every idea got shipped anyway, and now they live in ")}
        <button type="button" onClick={apneFlereSpill} className="text-[#000080] underline">
          {t("Flere spill", "More games")}
        </button>
        .
      </p>
    </div>
  )
}

