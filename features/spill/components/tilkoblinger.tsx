"use client"

import { Check } from "lucide-react"
import { useEffect, useState } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { formaterDato, stokk } from "../lib/dag"
import { useDagligTilstand, type Resultat } from "../lib/lagring"
import { lyder } from "../lib/lyd"
import { spillSpor } from "../lib/resultat-klient"
import type { Brikke, Gruppe } from "../lib/server/tilkoblinger"
import { Forstorrelse, ForstorrKnapp } from "./forstorrelse"
import { DelKnapp, Knapp, sekundarKnapp } from "./spill-ramme"

// Tilkoblinger (our GeoConnections): find four groups of four tiles. On land days a group is one
// country shown four ways (flag, outline, capital, a famous sight …); on category days it is four
// countries with something in common. Four hearts; a wrong guess breaks one. Groups are checked on the server.

const LIV = 4
type Funnet = Gruppe & { nr: number }
// v2: tiles instead of countries (Oct 2026); older saves start fresh.
type Tilstand = { v: 2; forsok: string[][]; funnet: Funnet[]; feil: number; fasit?: Gruppe[]; resultat: Resultat }
const tom = (): Tilstand => ({ v: 2, forsok: [], funnet: [], feil: 0, resultat: { status: "pagar" } })

/** Yellow, green, blue, purple – easiest to hardest, like Connections. */
// text-blekk, not neutral-950: the dark game palette would flip that to near-white on the bright group colours.
const FARGE = ["bg-amber-300 text-blekk", "bg-emerald-400 text-blekk", "bg-sky-400 text-blekk", "bg-fuchsia-400 text-blekk"]
const EMOJI = ["🟨", "🟩", "🟦", "🟪"]

const spor = <T,>(body: Record<string, unknown>) => spillSpor<T>("tilkoblinger", "/spill/api/tilkoblinger", body)

/** The server's error messages are Norwegian; these are the ones a player can meet. */
const FEIL_EN: Record<string, string> = { "Ugyldig forespørsel.": "Invalid request.", "Noe gikk galt.": "Something went wrong." }

function GruppeRad({ g }: { g: Funnet }) {
  const t = useT()
  return (
    <div className={`mel-inn rounded-2xl px-4 py-3 text-center ${FARGE[g.nr]}`}>
      {/* Groups saved before English existed have no English fields. */}
      <p className="text-sm font-bold uppercase tracking-wide">{t(g.navn, g.navnEn ?? g.navn)}</p>
      <p className="mt-0.5 text-sm">{t(g.detaljer, g.detaljerEn ?? g.detaljer)}</p>
      {g.kreditt ? (
        <p className="mt-1 text-[10px] opacity-70">
          {t("Foto", "Photo")}:{" "}
          <a href={g.kreditt.kilde} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {g.kreditt.fotograf}
          </a>
          , {g.kreditt.lisens}
        </p>
      ) : null}
    </div>
  )
}

const bildeSrc = (dato: string, b: Brikke) => `/spill/api/tilkoblinger/bilde?dato=${dato}&b=${b.id}`
const SLAGNAVN: Record<Brikke["slag"], string> = { flagg: "Flagg", omriss: "Omriss", foto: "Bilde", tekst: "Tekst" }
const SLAGNAVN_EN: Record<Brikke["slag"], string> = { flagg: "Flag", omriss: "Outline", foto: "Picture", tekst: "Text" }

/** A tile's text and label in the reader's language. */
function brikkeTekst(b: Brikke, en: boolean) {
  return { tekst: en ? (b.tekstEn ?? b.tekst) : b.tekst, etikett: en ? (b.etikettEn ?? b.etikett) : b.etikett }
}

function Rute({ b, dato, aktiv, onVelg, onForstorr }: { b: Brikke; dato: string; aktiv: boolean; onVelg: () => void; onForstorr: () => void }) {
  const en = useSprak() === "en"
  const { tekst, etikett } = brikkeTekst(b, en)
  const slagnavn = (en ? SLAGNAVN_EN : SLAGNAVN)[b.slag]
  const src = bildeSrc(dato, b)
  const foto = b.slag === "foto"
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onVelg}
        aria-pressed={aktiv}
        aria-label={tekst ?? slagnavn}
        className={`relative flex h-24 w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl px-1 py-2 text-center leading-tight transition active:scale-95 sm:h-28 ${
          aktiv ? (foto ? "ring-4 ring-neutral-900" : "bg-neutral-900 text-neutral-50") : "bg-neutral-100 text-neutral-950 hover:bg-neutral-200"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- tile pictures come from our own proxy route */}
        {b.slag === "foto" ? <img src={src} alt="" className={`absolute inset-0 h-full w-full object-cover transition ${aktiv ? "scale-105 brightness-75" : ""}`} /> : null}
        {b.slag === "flagg" ? (
          // eslint-disable-next-line @next/next/no-img-element -- flag via our proxy route
          <img src={src} alt="" className={`w-auto rounded-[2px] shadow-sm ${tekst ? "h-4" : "max-h-12 max-w-[85%] sm:max-h-14"}`} />
        ) : null}
        {b.slag === "omriss" ? (
          // eslint-disable-next-line @next/next/no-img-element -- outline via our proxy route
          <img src={src} alt="" className={tekst ? "h-8 w-8" : "h-16 w-16 sm:h-20 sm:w-20"} />
        ) : null}
        {etikett ? <span className="font-mono text-[9px] uppercase tracking-wider opacity-60">{etikett}</span> : null}
        {tekst ? (
          <span className={`hyphens-auto break-words font-semibold ${b.slag === "tekst" ? "text-[13px]" : "text-[12px]"}`} lang={en ? "en" : "nb"}>
            {tekst}
          </span>
        ) : null}
        {aktiv && b.slag !== "tekst" ? (
          <span className="absolute top-1.5 right-1.5 grid h-5 w-5 place-items-center rounded-full bg-neutral-900 text-neutral-50 shadow">
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
        ) : null}
      </button>
      {b.slag !== "tekst" ? (
        <ForstorrKnapp onClick={onForstorr} etikett={`${en ? "Enlarge" : "Forstørr"} ${slagnavn.toLowerCase()}`} className="absolute top-0.5 left-0.5" />
      ) : null}
    </div>
  )
}

export function Tilkoblinger({ dato, slag, brikker }: { dato: string; slag: "land" | "kategori"; brikker: Brikke[] }) {
  const { verdi, lastet, oppdater } = useDagligTilstand<Tilstand>("tilkoblinger", dato, tom)
  const sprak = useSprak()
  const en = sprak === "en"
  const t = useT()
  const [valgt, setValgt] = useState<string[]>([])
  const [orden, setOrden] = useState(brikker)
  const [melding, setMelding] = useState<string | null>(null)
  const [opptatt, setOpptatt] = useState(false)
  const [knust, setKnust] = useState<number | null>(null)
  // The tile shown large.
  const [zoom, setZoom] = useState<Brikke | null>(null)
  const ferdig = verdi.resultat.status !== "pagar"

  const trengerFasit = lastet && ferdig && !verdi.fasit
  useEffect(() => {
    if (!trengerFasit) return
    spor<{ grupper: Gruppe[] }>({ type: "fasit", dato })
      .then((f) => oppdater((t) => ({ ...t, fasit: f.grupper })))
      .catch(() => undefined)
  }, [trengerFasit, dato, oppdater])

  const iGrupper = new Set(verdi.funnet.flatMap((g) => g.ider))
  const igjen = orden.filter((b) => !iGrupper.has(b.id))

  const velg = (id: string) => {
    if (ferdig || opptatt) return
    setMelding(null)
    setValgt((v) => (v.includes(id) ? v.filter((x) => x !== id) : v.length < 4 ? [...v, id] : v))
  }

  const send = async () => {
    if (valgt.length !== 4 || opptatt || ferdig) return
    const nokkel = [...valgt].sort().join(",")
    if (verdi.forsok.some((f) => [...f].sort().join(",") === nokkel)) {
      setMelding(t("Den har du allerede prøvd.", "You've already tried that one."))
      return
    }
    setOpptatt(true)
    try {
      const svar = await spor<{ gruppe: number; enUnna?: boolean } & Partial<Gruppe>>({ type: "gjett", dato, ider: valgt })
      if (svar.gruppe >= 0) {
        const { gruppe, ...g } = svar
        const funnet = { ...(g as Gruppe), nr: gruppe }
        const alle = verdi.funnet.length + 1 === 4
        oppdater((t) => ({
          ...t,
          forsok: [...t.forsok, valgt],
          funnet: [...t.funnet, funnet],
          resultat: alle ? { status: "vunnet", etikett: `${t.feil} feil`, poeng: LIV - t.feil } : t.resultat,
        }))
        if (alle) lyder.seier()
        else lyder.riktig()
        setValgt([])
      } else {
        const feil = verdi.feil + 1
        setKnust(feil - 1)
        setTimeout(() => setKnust(null), 700)
        lyder.feil()
        setMelding(svar.enUnna ? t("Én unna!", "One away!") : null)
        oppdater((t) => ({
          ...t,
          forsok: [...t.forsok, valgt],
          feil,
          resultat: feil >= LIV ? { status: "tapt", etikett: `${t.funnet.length}/4`, poeng: 0 } : t.resultat,
        }))
      }
    } catch (e) {
      const m = (e as Error).message
      setMelding(t(m, FEIL_EN[m] ?? m))
    } finally {
      setOpptatt(false)
    }
  }

  if (!lastet) return <div key="laster" className="h-96 animate-pulse rounded-3xl bg-white/5" />

  // At the end, groups not found are shown too, in difficulty order.
  const visteGrupper: Funnet[] = [
    ...verdi.funnet,
    ...(verdi.fasit ?? [])
      .map((g, nr) => ({ ...g, nr }))
      .filter((g) => !verdi.funnet.some((f) => f.nr === g.nr)),
  ]
  const gruppeAv = (id: string) => verdi.fasit?.findIndex((g) => g.ider.includes(id)) ?? -1
  const delTekst = [
    `${t("Tilkoblinger", "Connections")} · ${formaterDato(dato, "kort", sprak)}`,
    ...verdi.forsok.map((f) => f.map((id) => EMOJI[gruppeAv(id)] ?? "⬜").join("")),
    "thodh.com/spill/tilkoblinger",
  ].join("\n")

  return (
    <div className="flex flex-col gap-3">
      <p className="text-center text-sm text-neutral-500">
        {slag === "land"
          ? t("Fire land, vist på fire måter hver. Finn hvilke som hører sammen.", "Four countries, each shown four ways. Find which belong together.")
          : t("Finn fire grupper med fire land som har noe til felles.", "Find four groups of four countries that have something in common.")}
      </p>

      <div className="flex flex-col gap-2">
        {visteGrupper.map((g) => (
          <GruppeRad key={g.nr} g={g} />
        ))}
      </div>

      {!ferdig ? (
        <div className="grid grid-cols-4 gap-2">
          {igjen.map((b) => (
            <Rute key={b.id} b={b} dato={dato} aktiv={valgt.includes(b.id)} onVelg={() => velg(b.id)} onForstorr={() => setZoom(b)} />
          ))}
        </div>
      ) : null}

      <Forstorrelse apen={zoom !== null} onLukk={() => setZoom(null)} etikett={zoom ? (en ? SLAGNAVN_EN : SLAGNAVN)[zoom.slag] : t("Bilde", "Picture")}>
        {zoom ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- tile pictures come from our own proxy route */}
            <img
              src={bildeSrc(dato, zoom)}
              alt=""
              className={`max-h-[60vh] w-full object-contain ${zoom.slag === "foto" ? "rounded-2xl" : "drop-shadow-lg"} ${zoom.slag === "omriss" ? "max-w-80" : ""}`}
            />
            {(() => {
              const { tekst, etikett } = brikkeTekst(zoom, en)
              return etikett || tekst ? (
                <p className="text-center">
                  {etikett ? <span className="block font-mono text-[11px] uppercase tracking-wider text-neutral-500">{etikett}</span> : null}
                  {tekst ? <span className="text-xl font-semibold text-neutral-950">{tekst}</span> : null}
                </p>
              ) : null
            })()}
          </>
        ) : null}
      </Forstorrelse>

      <div className="flex items-center justify-center gap-2 py-1" aria-label={t(`${LIV - verdi.feil} liv igjen`, `${LIV - verdi.feil} lives left`)}>
        {Array.from({ length: LIV }, (_, i) => {
          const borte = i >= LIV - verdi.feil
          return (
            <span
              key={i}
              aria-hidden="true"
              className={`text-xl transition-all duration-500 ${knust === LIV - 1 - i ? "til-knus" : ""} ${borte ? "opacity-30 grayscale" : ""}`}
            >
              {borte ? "💔" : "❤️"}
            </span>
          )
        })}
      </div>

      {melding ? (
        <p className="text-center font-mono text-[11px] text-neutral-500" role="status">
          {melding}
        </p>
      ) : null}

      {ferdig ? (
        <div className="mt-2 flex flex-col items-center gap-2">
          <p className="text-lg font-semibold text-neutral-950">{verdi.resultat.status === "vunnet"
              ? verdi.feil
                ? t(`Klart med ${verdi.feil} feil`, `Solved with ${verdi.feil} ${verdi.feil === 1 ? "mistake" : "mistakes"}`)
                : t("Feilfritt! 🎉", "Flawless! 🎉")
              : t("Ikke denne gangen", "Not this time")}</p>
          <DelKnapp tekst={delTekst} />
        </div>
      ) : (
        <div className="flex justify-center gap-2">
          <button type="button" onClick={() => setOrden((o) => stokk(o, `${Math.random()}`))} className={sekundarKnapp}>
            {t("Stokk", "Shuffle")}
          </button>
          <button type="button" onClick={() => setValgt([])} disabled={!valgt.length} className={sekundarKnapp}>
            {t("Fjern valg", "Deselect")}
          </button>
          <Knapp onClick={() => void send()} disabled={valgt.length !== 4 || opptatt} className="h-9 px-4">
            {t("Send", "Submit")}
          </Knapp>
        </div>
      )}
    </div>
  )
}
