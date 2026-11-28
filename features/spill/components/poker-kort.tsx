"use client"

import { erRoddFarge, FARGE_SYMBOL, kortFarge, kortRang, RANG_TEGN } from "../lib/poker/kort"

type KortStorrelse = "xs" | "sm" | "md" | "lg"

const STORRELSE: Record<KortStorrelse, { ramme: string; rang: string; mini: string; midt: string }> = {
  xs: { ramme: "h-10 w-7 rounded-md", rang: "text-[11px] leading-none", mini: "text-[9px] leading-none", midt: "text-base leading-none" },
  sm: { ramme: "h-14 w-10 rounded-lg", rang: "text-xs leading-none", mini: "text-[10px] leading-none", midt: "text-xl leading-none" },
  md: { ramme: "h-[74px] w-[52px] rounded-xl sm:h-[86px] sm:w-[60px]", rang: "text-xs sm:text-sm leading-none", mini: "text-[11px] leading-none", midt: "text-[26px] sm:text-[32px] leading-none" },
  lg: { ramme: "h-[84px] w-[60px] rounded-xl sm:h-[98px] sm:w-[70px]", rang: "text-sm sm:text-base leading-none", mini: "text-xs leading-none", midt: "text-[30px] sm:text-[38px] leading-none" },
}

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
      <div
        className={`relative shrink-0 overflow-hidden border border-amber-200/30 bg-[#123328] shadow-[0_3px_10px_rgba(0,0,0,0.45)] ${s.ramme} ${dempet ? "opacity-45" : ""} ${className}`}
        aria-label="Skjult kort"
      >
        <div
          className="absolute inset-[3px] rounded-[inherit] border border-amber-300/25 opacity-90"
          style={{
            backgroundImage:
              "repeating-linear-gradient(45deg, rgba(251,191,36,0.16) 0 2px, transparent 2px 6px), repeating-linear-gradient(-45deg, rgba(251,191,36,0.12) 0 2px, transparent 2px 6px)",
          }}
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-[10px] text-amber-200/60">♦</span>
        </div>
      </div>
    )
  }

  const rodd = erRoddFarge(kort)
  const rang = RANG_TEGN[kortRang(kort)]
  const symbol = FARGE_SYMBOL[kortFarge(kort)]
  const fargeKlasse = rodd ? "text-[#dc2626]" : "text-[#0f172a]"

  return (
    <div
      className={`relative flex shrink-0 select-none flex-col justify-between border bg-[#fbfbf9] p-1 sm:p-1.5 shadow-[0_4px_12px_rgba(0,0,0,0.45)] transition ${s.ramme} ${
        fremhev
          ? "border-amber-400 ring-2 ring-amber-400/90 -translate-y-1 shadow-[0_6px_18px_rgba(251,191,36,0.35)]"
          : "border-black/15"
      } ${dempet ? "opacity-55" : ""} ${className}`}
      aria-label={`${rang}${symbol}`}
    >
      <div className={`flex flex-col items-start font-bold tracking-tight ${fargeKlasse}`}>
        <span className={s.rang}>{rang}</span>
        <span className={s.mini}>{symbol}</span>
      </div>
      <div className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center font-extrabold tracking-tighter ${fargeKlasse}`}>
        <span className={s.midt}>{rang}</span>
        <span className={`${s.mini} -mt-0.5`}>{symbol}</span>
      </div>
      <div className={`flex rotate-180 flex-col items-start font-bold tracking-tight opacity-85 ${fargeKlasse}`}>
        <span className={s.mini}>{symbol}</span>
      </div>
    </div>
  )
}
