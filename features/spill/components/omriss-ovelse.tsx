"use client"

import { useEffect, useRef, useState } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { land, landNavn, omrader, territorier, type Omrade as Land } from "../lib/geografi"
import { landEtterId } from "../lib/geografi-svar"
import { lyder } from "../lib/lyd"
import type { OvelsesUtvalg } from "../lib/server/omriss"
import { LandVelger } from "./land-gjetting"
import { navnFor, TerritoriumMerke, tilhorerNavn } from "./omriss"
import { Knapp, Kort, sekundarKnapp } from "./spill-ramme"

// Omriss practice: outlines in rapid fire for 60 seconds. One guess each – right or wrong, the next
// shape comes straight away (a wrong answer shows the right one for a moment). The player picks the
// states only or the territories too; each choice keeps its own record.

const RUNDE_MS = 60_000
const FASIT_MS = 1700
type Form = { id: string; form: string }
type Svar = { id: string; riktig: boolean }

const UTVALG: { id: OvelsesUtvalg; navn: string; en: string; antall: number }[] = [
  { id: "land", navn: "Land", en: "Countries", antall: land.length },
  { id: "alle", navn: "Med territorier", en: "With territories", antall: omrader.length },
]
// Records from before the choice came from a pool with territories, so they stay with "alle".
const rekordNokkel = (u: OvelsesUtvalg) => (u === "alle" ? "omriss:ovelse:rekord" : "omriss:ovelse:rekord:land")
const UTVALG_NOKKEL = "omriss:ovelse:utvalg"
const territorieIder = territorier.map((t) => t.id)

function les(nokkel: string) {
  try {
    return localStorage.getItem(nokkel)
  } catch {
    return null
  }
}
function lagre(nokkel: string, verdi: string) {
  try {
    localStorage.setItem(nokkel, verdi)
  } catch {}
}
const lesRekord = (u: OvelsesUtvalg) => Number(les(rekordNokkel(u))) || 0

export function OmrissOvelse() {
  const sprak = useSprak()
  const t = useT()
  const [ko, setKo] = useState<Form[]>([])
  const [status, setStatus] = useState<"klar" | "spiller" | "ferdig">("klar")
  const [svar, setSvar] = useState<Svar[]>([])
  const [slutt, setSlutt] = useState(0)
  const [naa, setNaa] = useState(0)
  const [visFasit, setVisFasit] = useState<Land | null>(null)
  const [rekord, setRekord] = useState(0)
  const [utvalg, setUtvalg] = useState<OvelsesUtvalg | null>(null)
  const henter = useRef<OvelsesUtvalg | null>(null)

  const hent = async (u: OvelsesUtvalg) => {
    if (henter.current === u) return
    henter.current = u
    try {
      const { former } = (await (await fetch(`/spill/api/omriss-ovelse?utvalg=${u}`)).json()) as { former: Form[] }
      // A batch for a choice the player has since left is dropped.
      if (henter.current === u) setKo((k) => [...k, ...former.filter((f) => !k.some((x) => x.id === f.id))])
    } finally {
      if (henter.current === u) henter.current = null
    }
  }

  useEffect(() => {
    // The stored choice once the page is in the browser; its record and shapes follow below.
    const lagret = les(UTVALG_NOKKEL)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUtvalg(lagret === "alle" ? "alle" : "land")
  }, [])

  // Keep a few shapes of the chosen kind ready ahead of the player.
  useEffect(() => {
    if (utvalg && ko.length < 4) void hent(utvalg)
  }, [utvalg, ko.length])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (utvalg) setRekord(lesRekord(utvalg))
  }, [utvalg])

  const velgUtvalg = (u: OvelsesUtvalg) => {
    if (u === utvalg || status === "spiller") return
    lagre(UTVALG_NOKKEL, u)
    henter.current = null
    setKo([])
    setSvar([])
    setStatus("klar")
    setUtvalg(u)
  }

  const riktige = svar.filter((s) => s.riktig).length

  useEffect(() => {
    if (status !== "spiller") return
    const t = setInterval(() => {
      const n = Date.now()
      setNaa(n)
      if (n >= slutt) {
        clearInterval(t)
        setStatus("ferdig")
        setVisFasit(null)
        if (utvalg && riktige > lesRekord(utvalg)) {
          lagre(rekordNokkel(utvalg), String(riktige))
          setRekord(riktige)
        }
      }
    }, 200)
    return () => clearInterval(t)
  }, [status, slutt, riktige, utvalg])

  const start = () => {
    const n = Date.now()
    setSvar([])
    setNaa(n)
    setSlutt(n + RUNDE_MS)
    setVisFasit(null)
    setStatus("spiller")
  }

  const neste = () => setKo((k) => k.slice(1))

  const gjett = (l: Land | null) => {
    const naaForm = ko[0]
    if (status !== "spiller" || !naaForm || visFasit) return
    const riktig = l?.id === naaForm.id
    setSvar((s) => [...s, { id: naaForm.id, riktig }])
    if (riktig) {
      lyder.riktig()
      neste()
    } else {
      lyder.feil()
      // A miss or a skip shows the answer long enough to read and learn it.
      setVisFasit(landEtterId.get(naaForm.id) ?? null)
      setTimeout(() => {
        setVisFasit(null)
        neste()
      }, FASIT_MS)
    }
  }

  const igjen = Math.max(0, Math.ceil((slutt - naa) / 1000))
  const form = ko[0]
  const formOmrade = form ? landEtterId.get(form.id) : undefined

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between px-1">
        <p className="font-[family-name:var(--font-visning)] text-2xl font-extrabold tabular-nums tracking-tight text-neutral-950">
          {riktige} <span className="text-base font-normal text-neutral-400">{t("riktige", "correct")}</span>
        </p>
        <p className={`font-mono text-xl tabular-nums ${status === "spiller" && igjen <= 10 ? "text-rose-500" : "text-neutral-600"}`}>
          {status === "spiller" ? `0:${String(igjen).padStart(2, "0")}` : "1:00"}
        </p>
      </div>

      <Kort className={`relative flex items-center justify-center p-6 transition-colors duration-200 ${visFasit ? "bg-rose-50" : ""}`}>
        {form && status !== "klar" ? (
          <svg key={form.id} viewBox="0 0 200 200" className="mel-inn h-56 w-56 sm:h-64 sm:w-64" role="img" aria-label={t("Omrisset av et land", "Outline of a country")}>
            {/* A thin edge in the same colour keeps the smallest islands of an atoll nation visible. */}
            <path d={form.form} strokeWidth={2} strokeLinejoin="round" className={visFasit ? "fill-rose-400 stroke-rose-400" : "fill-sky-400 stroke-sky-400"} />
          </svg>
        ) : (
          <div className="flex h-56 flex-col items-center justify-center gap-2 text-center sm:h-64">
            <p className="text-lg font-semibold text-neutral-950">
              {status === "ferdig"
                ? t(`${riktige} av ${svar.length}`, `${riktige} of ${svar.length}`)
                : utvalg === "alle"
                  ? t("Så mange land og territorier du klarer på ett minutt", "As many countries and territories as you can in one minute")
                  : t("Så mange land du klarer på ett minutt", "As many countries as you can in one minute")}
            </p>
            {rekord ? <p className="font-mono text-[11px] text-neutral-500">{t("Rekord", "Record")} {rekord}</p> : null}
          </div>
        )}
        {status === "spiller" && formOmrade && !formOmrade.suveren ? <TerritoriumMerke /> : null}
      </Kort>

      {status === "spiller" ? (
        <div className="relative flex flex-col gap-2">
          <LandVelger
            id="ovelse-forslag"
            utelat={utvalg === "land" ? territorieIder : []}
            plassholder={utvalg === "alle" ? t("Hvilket land eller territorium?", "Which country or territory?") : undefined}
            onVelg={(l) => gjett(l)}
            deaktivert={Boolean(visFasit)}
          />
          <div className="flex justify-end">
            <button type="button" onClick={() => gjett(null)} className={sekundarKnapp} disabled={Boolean(visFasit)}>
              {t("Hopp over", "Skip")}
            </button>
          </div>
          {/* After a miss or a skip the answer covers the (locked) input for a moment, leaving the shape in view. */}
          {visFasit ? (
            <div className="mel-inn absolute inset-x-0 top-0 flex h-12 items-center justify-center gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4" role="status">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-rose-600">{t("Det var", "It was")}</span>
              {/* eslint-disable-next-line @next/next/no-img-element -- small flags from flagcdn */}
              <img src={`https://flagcdn.com/w40/${visFasit.flagg}.png`} alt="" className="h-4 w-auto shrink-0 rounded-[2px] shadow-sm" />
              <span className="truncate text-lg font-semibold text-neutral-950">{landNavn(visFasit, sprak)}</span>
              {tilhorerNavn(visFasit, sprak) ? <span className="shrink-0 text-xs text-neutral-500">· {tilhorerNavn(visFasit, sprak)}</span> : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <div role="radiogroup" aria-label={t("Hva du øver på", "What to practise")} className="flex gap-1 rounded-2xl bg-neutral-100 p-1">
            {UTVALG.map((u) => (
              <button
                key={u.id}
                type="button"
                role="radio"
                aria-checked={utvalg === u.id}
                onClick={() => velgUtvalg(u.id)}
                className={`rounded-xl px-3.5 py-1.5 text-sm font-medium transition ${
                  utvalg === u.id ? "bg-[var(--spill-flate)] text-neutral-950 shadow-sm" : "text-neutral-500 hover:text-neutral-900"
                }`}
              >
                {t(u.navn, u.en)} <span className="font-mono text-[11px] text-neutral-400">{u.antall}</span>
              </button>
            ))}
          </div>
          <Knapp onClick={start} disabled={!form}>
            {status === "ferdig" ? t("En runde til", "Again") : "Start"}
          </Knapp>
        </div>
      )}

      {status === "ferdig" && svar.some((s) => !s.riktig) ? (
        <p className="text-center text-sm text-neutral-500">
          {t("Bom", "Missed")}: {svar.filter((s) => !s.riktig).map((s) => navnFor(s.id, sprak)).join(", ")}
        </p>
      ) : null}
    </div>
  )
}
