"use client"

import { Play, RotateCw } from "lucide-react"
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useSprak, useT, type Sprak } from "@/lib/sprak"
import {
  erGull,
  feltPa,
  gevinst,
  HOPP_MS,
  lagBrett,
  land,
  LARSON,
  LARSON_VIDEO,
  lysPa,
  MAKS_KONK,
  nyStand,
  plass,
  RUTER,
  RUTER_LYS,
  MAKS_SNURR,
  snurrIgjen,
  START_SNURR,
  STARTPAUSE_MS,
  taPotten,
  type Brett,
  type Felt,
  type Stand,
} from "../lib/blinkern"
import { lyder } from "../lib/lyd"
import { DelKnapp, Knapp, Kort } from "./spill-ramme"

// Blinkern: free play, no daily puzzle and no leaderboard. The light follows a few fixed routes (see lib/blinkern);
// the game never says so outright, but a hint shows up after a few games for those who have not spotted it.

// ---- personal record on this device ----

type Statistikk = { rekord: number; spill: number; gull: number }
const NOKKEL = "thodh:blinkern:v1"
const HENDELSE = "thodh:blinkern"

function lesRa(): string {
  try {
    return localStorage.getItem(NOKKEL) ?? ""
  } catch {
    return ""
  }
}

function tolk(ra: string): Statistikk {
  try {
    const d = JSON.parse(ra) as Partial<Statistikk>
    const tall = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    return { rekord: tall(d.rekord), spill: tall(d.spill), gull: tall(d.gull) }
  } catch {
    return { rekord: 0, spill: 0, gull: 0 }
  }
}

function abonner(varsle: () => void) {
  window.addEventListener(HENDELSE, varsle)
  window.addEventListener("storage", varsle)
  return () => {
    window.removeEventListener(HENDELSE, varsle)
    window.removeEventListener("storage", varsle)
  }
}

/** Records a finished game and says whether it beat the old record. */
function lagreSpill(stand: Stand): boolean {
  const for_ = tolk(lesRa())
  const vunnet = gevinst(stand)
  const ny: Statistikk = { rekord: Math.max(for_.rekord, vunnet), spill: for_.spill + 1, gull: Math.max(for_.gull, stand.gull) }
  try {
    localStorage.setItem(NOKKEL, JSON.stringify(ny))
    window.dispatchEvent(new Event(HENDELSE))
  } catch {
    // Private mode or full storage: the game still works, it just forgets.
  }
  return vunnet > 0 && vunnet > for_.rekord
}

// ---- small helpers ----

const kr = (n: number, sprak: Sprak) => `${new Intl.NumberFormat(sprak === "en" ? "en-US" : "nb-NO").format(n)} kr`
const belop = (n: number, sprak: Sprak) => new Intl.NumberFormat(sprak === "en" ? "en-US" : "nb-NO").format(n)

/** The same quiet board on the server and on first paint, so hydration matches. Real boards come per spin. */
function fastTall() {
  let x = 11
  return () => {
    x = (x * 9301 + 49297) % 233280
    return x / 233280
  }
}

/** Our own bust mark: a cracked coin. */
function KonkMerke({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M13.5 3.2 10 9l4 3.2-3.4 4.6 1.6 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  )
}

function feltTekst(f: Felt, sprak: Sprak) {
  if (f.type === "konk") return sprak === "en" ? "Bust" : "Konk"
  return f.type === "kr+snurr" ? (sprak === "en" ? `${kr(f.kr, sprak)} and a spin` : `${kr(f.kr, sprak)} og ett snurr`) : kr(f.kr, sprak)
}

type Fase = "klar" | "snurrer"
type Melding = { no: string; en: string; tone: "pluss" | "gull" | "konk" | "noytral" }

export function Blinkern() {
  const sprak = useSprak()
  const t = useT()
  const ra = useSyncExternalStore(abonner, lesRa, () => "")
  const stat = useMemo(() => tolk(ra), [ra])

  const [stand, setStand] = useState<Stand>(nyStand)
  const [fase, setFase] = useState<Fase>("klar")
  const [runde, setRunde] = useState<{ brett: Brett; vei: number }>(() => ({ brett: lagBrett(fastTall()), vei: 0 }))
  const [hopp, setHopp] = useState(0)
  const [landet, setLandet] = useState<{ rute: number; nr: number } | null>(null)
  const [melding, setMelding] = useState<Melding | null>(null)
  const [nyRekord, setNyRekord] = useState(false)

  const faseRef = useRef<Fase>("klar")
  const hoppRef = useRef(0)
  // A tap on Stop must not fall through to the button that replaces it.
  const laastTil = useRef(0)

  // The light: rests on its first tile, then hops at a steady beat until Stop.
  useEffect(() => {
    if (fase !== "snurrer") return
    let intervall: number | undefined
    const start = window.setTimeout(() => {
      intervall = window.setInterval(() => {
        hoppRef.current += 1
        setHopp(hoppRef.current)
        lyder.tikk(0.2)
      }, HOPP_MS)
    }, STARTPAUSE_MS)
    return () => {
      window.clearTimeout(start)
      window.clearInterval(intervall)
    }
  }, [fase])

  const snurr = () => {
    if (stand.slutt || faseRef.current === "snurrer" || performance.now() < laastTil.current) return
    let vei = Math.floor(Math.random() * RUTER_LYS.length)
    // Never the same route twice in a row, so a new spin always looks new.
    if (vei === runde.vei && landet) vei = (vei + 1 + Math.floor(Math.random() * (RUTER_LYS.length - 1))) % RUTER_LYS.length
    hoppRef.current = 0
    faseRef.current = "snurrer"
    setRunde({ brett: lagBrett(), vei })
    setHopp(0)
    setLandet(null)
    setMelding(null)
    setFase("snurrer")
    lyder.velg()
  }

  const avslutt = (ny: Stand) => {
    setNyRekord(lagreSpill(ny))
  }

  const stopp = () => {
    if (faseRef.current !== "snurrer") return
    faseRef.current = "klar"
    laastTil.current = performance.now() + 450
    const h = hoppRef.current
    const rute = lysPa(runde.vei, h)
    const felt = feltPa(runde.brett, rute, h)
    const ny = land(stand, felt, rute)
    setStand(ny)
    setFase("klar")
    setLandet({ rute, nr: ny.brukt })

    if (felt.type === "konk") {
      lyder.feil()
      setMelding(
        ny.slutt === "ute"
          ? { no: "Konk for tredje gang. Du er ute.", en: "Third bust. You're out.", tone: "konk" }
          : { no: "Konk! Potten er tom.", en: "Bust! The pot is empty.", tone: "konk" },
      )
    } else if (erGull(rute)) {
      lyder.seier()
      const tredje = ny.gull === 3
      setMelding({
        no: tredje ? `Gull igjen! +${kr(felt.kr, "no")}. Ser du noe?` : `Gull! +${kr(felt.kr, "no")} og ett snurr til.`,
        en: tredje ? `Gold again! +${kr(felt.kr, "en")}. Spotting something?` : `Gold! +${kr(felt.kr, "en")} and another spin.`,
        tone: "gull",
      })
    } else {
      lyder.riktig()
      setMelding(
        felt.type === "kr+snurr"
          ? { no: `+${kr(felt.kr, "no")} og ett snurr til.`, en: `+${kr(felt.kr, "en")} and another spin.`, tone: "pluss" }
          : { no: `+${kr(felt.kr, "no")}`, en: `+${kr(felt.kr, "en")}`, tone: "pluss" },
      )
    }
    if (stand.pott < LARSON && ny.pott >= LARSON && !ny.slutt) {
      setMelding({
        no: `Forbi Larson! Han vant ${belop(LARSON, "no")} dollar.`,
        en: `Past Larson! He won $${belop(LARSON, "en")}.`,
        tone: "gull",
      })
    }
    if (ny.slutt) avslutt(ny)
  }

  const ta = () => {
    if (faseRef.current === "snurrer" || stand.slutt || performance.now() < laastTil.current) return
    const ny = taPotten(stand)
    setStand(ny)
    lyder.seier()
    avslutt(ny)
  }

  const igjen = () => {
    if (performance.now() < laastTil.current) return
    faseRef.current = "klar"
    setStand(nyStand())
    setLandet(null)
    setMelding(null)
    setNyRekord(false)
    setFase("klar")
  }

  // Space or Enter stops the light from anywhere on the page.
  const tast = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== " " && e.key !== "Enter") return
    if (faseRef.current !== "snurrer") return
    e.preventDefault()
    stopp()
  })
  useEffect(() => {
    window.addEventListener("keydown", tast)
    return () => window.removeEventListener("keydown", tast)
  }, [])

  const lys = fase === "snurrer" ? lysPa(runde.vei, hopp) : (landet?.rute ?? null)
  const ferdig = stand.slutt !== null
  const vunnet = gevinst(stand)
  const hintNiva = stat.gull >= 3 ? 0 : stat.spill >= 5 ? 2 : stat.spill >= 2 ? 1 : 0

  const delTekst = [
    `${t("Blinkern", "Blinker")} · ${kr(vunnet, sprak)} · ${stand.brukt} ${t("snurr", stand.brukt === 1 ? "spin" : "spins")}`,
    stand.gull > 0 ? "✦".repeat(Math.min(stand.gull, 12)) : null,
    "thodh.com/spill/blinkern",
  ]
    .filter(Boolean)
    .join("\n")

  return (
    <div className="flex flex-col gap-4">
      {/* The board: 18 tiles round the edge of a 6 × 5 grid, the pot in the middle. */}
      <div className="grid aspect-[6/5] w-full grid-cols-6 grid-rows-5 gap-1 sm:gap-1.5" role="group" aria-label={t("Brettet", "The board")}>
        {Array.from({ length: RUTER }, (_, r) => {
          const { rad, kol } = plass(r)
          const felt = feltPa(runde.brett, r, hopp)
          return (
            <Rute
              key={r}
              felt={felt}
              gull={erGull(r)}
              lys={lys === r}
              landet={landet?.rute === r ? landet.nr : null}
              rad={rad}
              kol={kol}
              sprak={sprak}
            />
          )
        })}

        <div
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-black/5 bg-[var(--spill-flate)] px-2 text-center sm:gap-1.5"
          style={{ gridColumn: "2 / 6", gridRow: "2 / 5" }}
        >
          <p className="font-mono text-[10px] tracking-[0.22em] text-neutral-500 uppercase">{ferdig ? t("Du tok med deg", "You walk away with") : t("Potten", "The pot")}</p>
          <p className="text-[26px] leading-none font-semibold tracking-tight tabular-nums text-neutral-950 sm:text-4xl">{kr(ferdig ? vunnet : stand.pott, sprak)}</p>
          <div className="flex items-center gap-3 font-mono text-[11px] text-neutral-600">
            <span className="inline-flex items-center gap-1" title={t("Snurr igjen", "Spins left")}>
              <RotateCw className="h-3 w-3" aria-hidden="true" />
              <span className="sr-only">{t("Snurr igjen:", "Spins left:")}</span>
              {snurrIgjen(stand)}
            </span>
            <span className="inline-flex items-center gap-0.5" aria-label={t(`${stand.konk} av ${MAKS_KONK} konk`, `${stand.konk} of ${MAKS_KONK} busts`)}>
              {Array.from({ length: MAKS_KONK }, (_, i) => (
                <KonkMerke key={i} className={`h-3.5 w-3.5 ${i < stand.konk ? "text-rose-400" : "text-neutral-300"}`} />
              ))}
            </span>
          </div>
          <p role="status" className="min-h-[2lh] text-[11px] leading-tight sm:text-[13px]">
            <span
              key={landet?.nr ?? "tom"}
              className={`mel-inn block ${
              melding?.tone === "konk"
                ? "text-rose-300"
                : melding?.tone === "gull"
                  ? "font-semibold text-amber-300"
                  : melding?.tone === "pluss"
                    ? "text-emerald-300"
                    : "text-neutral-500"
            }`}
          >
            {melding
              ? t(melding.no, melding.en)
              : fase === "snurrer"
                ? t("Trykk Stopp!", "Press Stop!")
                : stand.brukt === 0
                  ? t(`Stopp lyset på en god rute. ${START_SNURR} snurr.`, `Stop the light on a good tile. ${START_SNURR} spins.`)
                  : ""}
            </span>
          </p>
        </div>
      </div>

      {/* Controls. Each phase has its own key, so a tap on Stop never lands on the next button. */}
      {ferdig ? (
        <Kort key="ferdig" className="mel-inn flex flex-col items-center gap-3 px-5 py-5 text-center">
          <p className="text-sm text-neutral-700">
            {stand.slutt === "ute"
              ? t("Tre konk, og potten gikk tapt.", "Three busts, and the pot is gone.")
              : stand.slutt === "tom"
                ? t("Snurrene er brukt opp. Potten er din.", "Out of spins. The pot is yours.")
                : stand.slutt === "tak"
                  ? t(`Sendetiden er ute etter ${MAKS_SNURR} snurr. Potten er din.`, `The show is out of airtime after ${MAKS_SNURR} spins. The pot is yours.`)
                : t("Du tok potten og gikk.", "You took the pot and walked.")}
            {stand.gull > 0 ? <> {t(`Gullruter: ${stand.gull}.`, `Gold tiles: ${stand.gull}.`)}</> : null}
          </p>
          {nyRekord ? <p className="mel-pop font-mono text-xs tracking-[0.2em] text-amber-300 uppercase">{t("Ny rekord!", "New record!")}</p> : null}
          {vunnet >= LARSON ? (
            <p className="text-sm text-amber-300">
              {t(`Mer enn Larson, som vant ${belop(LARSON, "no")} dollar i 1984.`, `More than Larson, who won $${belop(LARSON, "en")} in 1984.`)}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-center gap-2">
            <Knapp onClick={igjen}>{t("Spill igjen", "Play again")}</Knapp>
            <DelKnapp tekst={delTekst} />
          </div>
        </Kort>
      ) : fase === "snurrer" ? (
        <button
          key="stopp"
          type="button"
          onPointerDown={(e) => {
            if (e.button === 0) stopp()
          }}
          onClick={stopp}
          className="h-16 w-full touch-manipulation rounded-full bg-pink-400 text-xl font-extrabold tracking-wide text-blekk shadow-[0_6px_0_#9d174d] select-none motion-safe:transition motion-safe:active:translate-y-1 active:shadow-[0_2px_0_#9d174d]"
        >
          {t("Stopp!", "Stop!")}
        </button>
      ) : stand.brukt === 0 ? (
        <Knapp key="start" onClick={snurr} className="h-14 w-full text-base">
          {t("Snurr", "Spin")}
        </Knapp>
      ) : (
        <div key="valg" className="grid grid-cols-2 gap-2">
          <Knapp onClick={snurr} className="h-14 text-base">
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            {t(`Snurr igjen (${snurrIgjen(stand)})`, `Spin again (${snurrIgjen(stand)})`)}
          </Knapp>
          <Knapp variant="sekundar" onClick={ta} disabled={stand.pott === 0} className="h-14 px-3 text-base">
            {t("Ta potten", "Take the pot")}
          </Knapp>
        </div>
      )}

      {fase === "klar" && !ferdig && hintNiva > 0 ? (
        <p className="mel-inn text-center font-mono text-[11px] leading-relaxed text-neutral-500">
          {hintNiva === 2
            ? t("Se hvor lyset starter, og tell hoppene.", "Watch where the light starts, and count the hops.")
            : t("Lyset er ikke så tilfeldig som det ser ut.", "The light is not as random as it looks.")}
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-neutral-200 pt-3 text-xs text-neutral-500">
        <span className="tabular-nums" suppressHydrationWarning>
          {stat.spill > 0
            ? t(`Rekord ${kr(stat.rekord, "no")} · ${stat.spill} spill`, `Record ${kr(stat.rekord, "en")} · ${stat.spill} ${stat.spill === 1 ? "game" : "games"}`)
            : t("Kronene er på liksom.", "The kroner are pretend.")}
        </span>
        <a href={LARSON_VIDEO} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 font-medium text-neutral-800 hover:underline">
          <Play className="h-3.5 w-3.5 fill-current text-rose-500" aria-hidden="true" />
          {t("Se historien bak", "See the story behind it")}
        </a>
      </div>
    </div>
  )
}

function Rute({
  felt,
  gull,
  lys,
  landet,
  rad,
  kol,
  sprak,
}: {
  felt: Felt
  gull: boolean
  lys: boolean
  /** Spin number when the light stopped here, to restart the landing bounce. */
  landet: number | null
  rad: number
  kol: number
  sprak: Sprak
}) {
  const konk = felt.type === "konk"
  const grunn = gull
    ? "border-[#fde68a99] bg-amber-300 text-blekk"
    : konk
      ? "border-rose-900/60 bg-[#2a1418] text-rose-300"
      : "border-black/5 bg-[var(--spill-flate)] text-neutral-900"
  const tent = lys ? "z-10 ring-[3px] ring-pink-400 shadow-[0_0_18px_rgb(244_114_182/0.75)] motion-safe:scale-[1.06]" : ""
  return (
    <div
      role="img"
      aria-label={`${gull ? (sprak === "en" ? "Gold: " : "Gull: ") : ""}${feltTekst(felt, sprak)}${lys ? (sprak === "en" ? " (lit)" : " (tent)") : ""}`}
      className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border sm:rounded-xl ${grunn} ${tent} ${
        landet !== null ? "mel-landet" : ""
      } motion-safe:transition-[transform,box-shadow] motion-safe:duration-75`}
      key={landet ?? "rute"}
      style={{ gridRow: rad + 1, gridColumn: kol + 1 }}
    >
      {lys && !gull ? <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] bg-pink-400/25" /> : null}
      {konk ? (
        <>
          <KonkMerke className="h-5 w-5 sm:h-7 sm:w-7" />
          <span className="font-mono text-[8px] font-bold tracking-wider uppercase sm:text-[10px]">{sprak === "en" ? "Bust" : "Konk"}</span>
        </>
      ) : (
        <>
          {gull ? (
            <span aria-hidden="true" className="absolute top-0.5 left-1 text-[9px] leading-none sm:text-[11px]">
              ✦
            </span>
          ) : null}
          <span className="font-mono text-[11px] leading-none font-bold tracking-tight tabular-nums sm:text-[15px]">{belop(felt.kr, sprak)}</span>
          {felt.type === "kr+snurr" ? (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-1 font-mono text-[8px] leading-[13px] font-bold sm:text-[10px] sm:leading-4 ${
                gull ? "bg-blekk text-[#fde68a]" : "bg-teal-400 text-blekk"
              }`}
            >
              +1
              <RotateCw className="h-2 w-2 sm:h-2.5 sm:w-2.5" aria-hidden="true" />
            </span>
          ) : (
            <span className="font-mono text-[8px] leading-none text-neutral-500 sm:text-[10px]">kr</span>
          )}
        </>
      )}
    </div>
  )
}
