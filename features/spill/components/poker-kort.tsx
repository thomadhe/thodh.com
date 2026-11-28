"use client"

import { erRoddFarge, FARGE_SYMBOL, kortFarge, kortRang, RANG_TEGN } from "../lib/poker/kort"

// A playing card in the duels' pixel look: a cream face with a hard dark outline and a pixel drop shadow, the rank
// big in the middle (in JetBrains Mono, so 10, Q and 8 never blur) with the suit under it, and small suit pips in
// the corners on the bigger sizes. Hearts and diamonds are red, spades and clubs near-black. The back is a navy and pink lattice.

type KortStorrelse = "xs" | "sm" | "md" | "lg"

const STORRELSE: Record<KortStorrelse, { ramme: string; hjorne: string; midt: string; symbol: string }> = {
  xs: { ramme: "h-10 w-7", hjorne: "text-[9px]", midt: "text-[15px]", symbol: "text-[10px]" },
  sm: { ramme: "h-14 w-10", hjorne: "text-[10px]", midt: "text-[20px]", symbol: "text-[13px]" },
  md: { ramme: "h-[74px] w-[52px] sm:h-[86px] sm:w-[60px]", hjorne: "text-[11px] sm:text-[12px]", midt: "text-[28px] sm:text-[32px]", symbol: "text-[17px] sm:text-[20px]" },
  lg: { ramme: "h-[84px] w-[60px] sm:h-[98px] sm:w-[70px]", hjorne: "text-[12px] sm:text-[13px]", midt: "text-[32px] sm:text-[38px]", symbol: "text-[19px] sm:text-[23px]" },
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
  const s = STORRELSE[storrelse]

  if (skjult || kort === null || kort === undefined) {
    return (
      <div className={`${RAMME} overflow-hidden bg-[#1a1150] ${s.ramme} ${dempet ? "opacity-45" : ""} ${className}`} role="img" aria-label="Skjult kort">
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

  const rodd = erRoddFarge(kort)
  const rang = RANG_TEGN[kortRang(kort)]
  const symbol = FARGE_SYMBOL[kortFarge(kort)]
  const farge = rodd ? "text-[#d0142c]" : "text-[#0b1020]"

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
          <span className={`absolute top-[2px] left-[4px] leading-none ${s.hjorne} ${farge}`} aria-hidden="true">
            {symbol}
          </span>
          <span className={`absolute right-[4px] bottom-[2px] rotate-180 leading-none ${s.hjorne} ${farge}`} aria-hidden="true">
            {symbol}
          </span>
        </>
      ) : null}
      <span className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center ${farge}`}>
        <span className={`font-[family-name:var(--font-etikett)] leading-none font-bold ${rang === "10" ? "tracking-[-0.1em]" : ""} ${s.midt}`}>{rang}</span>
        <span className={`leading-none ${s.symbol}`}>{symbol}</span>
      </span>
    </div>
  )
}
