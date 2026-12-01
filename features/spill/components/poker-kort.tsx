"use client"

import { useT } from "@/lib/sprak"
import { FARGE_SYMBOL, kortFarge, kortRang, RANG_TEGN } from "../lib/poker/kort"

// A playing card in the duels' pixel look: a cream face with a hard dark outline and a pixel drop shadow, the rank
// big in the middle (in JetBrains Mono, so 10, Q and 8 never blur) with the suit under it, and small suit pips in
// the corners on the bigger sizes. The suits are drawn (SVG), big, rather than font glyphs: in the pixel fonts ♣ and ♠,
// and ♥ and ♦, looked alike. Hearts and diamonds red, spades and clubs black. The back is a navy and pink lattice.

type KortStorrelse = "xs" | "sm" | "md" | "lg"

const STORRELSE: Record<KortStorrelse, { ramme: string; hjorne: string; midt: string; symbol: string }> = {
  xs: { ramme: "h-10 w-7", hjorne: "h-[9px] w-[9px]", midt: "text-[13px]", symbol: "h-[16px] w-[16px]" },
  sm: { ramme: "h-14 w-10", hjorne: "h-[11px] w-[11px]", midt: "text-[17px]", symbol: "h-[22px] w-[22px]" },
  md: { ramme: "h-[74px] w-[52px] sm:h-[86px] sm:w-[60px]", hjorne: "h-[14px] w-[14px] sm:h-[16px] sm:w-[16px]", midt: "text-[24px] sm:text-[28px]", symbol: "h-[28px] w-[28px] sm:h-[33px] sm:w-[33px]" },
  lg: { ramme: "h-[84px] w-[60px] sm:h-[98px] sm:w-[70px]", hjorne: "h-[15px] w-[15px] sm:h-[18px] sm:w-[18px]", midt: "text-[27px] sm:text-[32px]", symbol: "h-[33px] w-[33px] sm:h-[38px] sm:w-[38px]" },
}

/** Ink per suit (♠ ♥ ♦ ♣): black, red, red, black. */
const FARGE_BLEKK = ["text-[#0b1020]", "text-[#d0142c]", "text-[#d0142c]", "text-[#0b1020]"] as const

/** A suit drawn as SVG, in the current text colour. */
export function FargeSymbol({ farge, className = "" }: { farge: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="currentColor" aria-hidden="true">
      {farge === 0 ? (
        <path d="M12 1.5C9.2 5.6 3.5 8.6 3.5 13.6c0 2.7 2.1 4.7 4.7 4.7 1.4 0 2.6-.6 3.3-1.5-.2 2-1 3.6-2.8 5.2h6.6c-1.8-1.6-2.6-3.2-2.8-5.2.7.9 1.9 1.5 3.3 1.5 2.6 0 4.7-2 4.7-4.7 0-5-5.7-8-8.5-12.1z" />
      ) : farge === 1 ? (
        <path d="M12 21.5S3 15.8 3 9.4C3 6.2 5.4 3.8 8.4 3.8c1.6 0 2.9.8 3.6 2 .7-1.2 2-2 3.6-2 3 0 5.4 2.4 5.4 5.6 0 6.4-9 12.1-9 12.1z" />
      ) : farge === 2 ? (
        <path d="M12 1.5l8 10.5-8 10.5-8-10.5z" />
      ) : (
        <>
          <circle cx="12" cy="7" r="4.6" />
          <circle cx="6.6" cy="13.6" r="4.6" />
          <circle cx="17.4" cy="13.6" r="4.6" />
          <path d="M10.6 12.5h2.8l1.6 9.5H9z" />
        </>
      )}
    </svg>
  )
}

const RAMME = "relative shrink-0 select-none rounded-[3px] border-2 border-[#070a17] shadow-[0_3px_0_#050817]"

export function SpilleKort({
  kort,
  skjult = false,
  storrelse = "md",
  fremhev = false,
  dempet = false,
  className = "",
}: {
  kort?: number | null
  skjult?: boolean
  storrelse?: KortStorrelse
  fremhev?: boolean
  dempet?: boolean
  className?: string
}) {
  const t = useT()
  const s = STORRELSE[storrelse]

  if (skjult || kort === null || kort === undefined) {
    return (
      <div className={`${RAMME} overflow-hidden bg-[#1a1150] ${s.ramme} ${dempet ? "opacity-45" : ""} ${className}`} role="img" aria-label={t("Skjult kort", "Face-down card")}>
        <div
          className="absolute inset-[3px] border border-[#ff4fd8]/45"
          style={{
            backgroundImage:
              "repeating-linear-gradient(45deg, rgb(255 79 216 / 0.38) 0 2px, transparent 2px 6px), repeating-linear-gradient(-45deg, rgb(56 232 255 / 0.28) 0 2px, transparent 2px 6px)",
          }}
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="bg-[#1a1150] px-0.5 text-[10px] leading-none text-[#facc15]">♠</span>
        </div>
      </div>
    )
  }

  const fargeNr = kortFarge(kort)
  const rang = RANG_TEGN[kortRang(kort)]
  const symbol = FARGE_SYMBOL[fargeNr]
  const farge = FARGE_BLEKK[fargeNr]

  return (
    <div
      className={`${RAMME} bg-[linear-gradient(180deg,#fffdf6,#f3efe1)] transition-transform duration-200 ${s.ramme} ${
        fremhev ? "-translate-y-1 outline-[3px] outline-offset-1 outline-[#facc15] outline-solid shadow-[0_3px_0_#050817,0_0_16px_rgb(250_204_21/0.6)]" : ""
      } ${dempet ? "opacity-55 saturate-50" : ""} ${className}`}
      role="img"
      aria-label={`${rang}${symbol}`}
    >
      {storrelse === "md" || storrelse === "lg" ? (
        <>
          <FargeSymbol farge={fargeNr} className={`absolute top-[3px] left-[3px] ${s.hjorne} ${farge}`} />
          <FargeSymbol farge={fargeNr} className={`absolute right-[3px] bottom-[3px] rotate-180 ${s.hjorne} ${farge}`} />
        </>
      ) : null}
      <span className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center ${farge}`}>
        <span className={`font-[family-name:var(--font-etikett)] leading-none font-bold ${rang === "10" ? "tracking-[-0.1em]" : ""} ${s.midt}`}>{rang}</span>
        <FargeSymbol farge={fargeNr} className={`mt-[1px] ${s.symbol}`} />
      </span>
    </div>
  )
}
