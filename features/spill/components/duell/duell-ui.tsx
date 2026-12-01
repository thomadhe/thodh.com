"use client"

import { Check, ChevronLeft, ChevronRight, Copy, Crown, Shuffle } from "lucide-react"
import { useState, type ReactNode } from "react"
import { blaFigur, FIGUR_VALG, FIGUR_VALG_EN, figurFarge, tilfeldigFigur, type Figur as FigurValg } from "../../lib/duell/figur"
import { MAKS_SPILLERE, MIN_SPILLERE, NAVN_MAKS, type Deltaker, type Tilstede } from "../../lib/duell/rom"
import { useT } from "@/lib/sprak"
import { lyder } from "../../lib/lyd"
import { Figur, type Stemning } from "../stegern-bane"

// The pixel pieces every duel room shares: the room code with its invite link, the lobby with the figure editor,
// who has answered, and the podium. They use the px-* look from stegern-bane.css.

/** The room code, big, with the invite link. Set in Silkscreen, whose C and O (and B and 8) never look alike. */
export function Romlinje({ kode, lenke, kompakt, delTekst }: { kode: string; lenke: string; kompakt: boolean; delTekst: string }) {
  const t = useT()
  const [kopiert, setKopiert] = useState(false)
  const del = async () => {
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: t("Duell", "Duel"), text: delTekst, url: lenke })
        return
      }
      await navigator.clipboard.writeText(lenke)
      setKopiert(true)
      setTimeout(() => setKopiert(false), 1800)
    } catch {}
  }
  return (
    <section className={`px-panel flex items-center justify-between gap-3 ${kompakt ? "px-3 py-2" : "p-3.5"}`}>
      <div className="min-w-0">
        <p className="px-etikett">{t("Romkode", "Room code")}</p>
        <p className={`px-neon font-[family-name:var(--font-etikett)] leading-none tracking-[0.16em] ${kompakt ? "mt-1 text-[22px]" : "mt-1.5 text-[32px]"}`}>{kode}</p>
      </div>
      <button type="button" onClick={del} className="px-knapp px-knapp-cyan px-knapp-liten">
        {kopiert ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {kopiert ? t("Kopiert!", "Copied!") : t("Kopier lenke", "Copy link")}
      </button>
    </section>
  )
}

/** The figure editor: a big preview, and each option stepped through with arrows. */
export function FigurVelger({ figur, settFigur }: { figur: FigurValg; settFigur: (f: FigurValg) => void }) {
  const t = useT()
  const bla = (felt: keyof FigurValg, steg: number) => {
    lyder.velg()
    settFigur(blaFigur(figur, felt, steg))
  }
  return (
    <div className="flex items-stretch gap-3">
      <div className="flex w-[84px] shrink-0 flex-col items-center justify-between gap-2">
        <div className="flex h-[96px] w-full items-end justify-center border-b-[3px] border-[#1d2757] bg-[radial-gradient(closest-side,rgb(56_232_255/0.18),transparent)]">
          <Figur figur={figur} stemning="glad" className="h-[90px]" />
        </div>
        <button
          type="button"
          className="px-knapp px-knapp-mork px-knapp-liten w-full"
          onClick={() => {
            lyder.velg()
            settFigur(tilfeldigFigur())
          }}
          aria-label={t("Tilfeldig figur", "Random figure")}
        >
          <Shuffle className="h-4 w-4" />
        </button>
      </div>
      <ul className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1">
        {FIGUR_VALG.map((v) => {
          const navn = t(v.navn, FIGUR_VALG_EN[v.felt].navn)
          return (
            <li key={v.felt} className="flex items-center gap-1">
              <span className="px-etikett w-[50px] shrink-0">{navn}</span>
              <button type="button" className="px-knapp px-knapp-mork px-knapp-liten !min-h-[32px] !px-1.5" onClick={() => bla(v.felt, -1)} aria-label={t(`Forrige ${navn.toLowerCase()}`, `Previous ${navn.toLowerCase()}`)}>
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="flex min-w-0 flex-1 items-center justify-center gap-1.5 truncate text-center text-[14px] font-medium text-white">
                {v.felt === "kropp" ? <span className="h-2.5 w-2.5 shrink-0" style={{ background: figurFarge(figur) }} aria-hidden="true" /> : null}
                <span className="min-w-0 truncate">{t(v.valg[figur[v.felt]], FIGUR_VALG_EN[v.felt].valg[figur[v.felt]])}</span>
              </span>
              <button type="button" className="px-knapp px-knapp-mork px-knapp-liten !min-h-[32px] !px-1.5" onClick={() => bla(v.felt, 1)} aria-label={t(`Neste ${navn.toLowerCase()}`, `Next ${navn.toLowerCase()}`)}>
                <ChevronRight className="h-4 w-4" />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function Lobby({
  iRommet,
  meg,
  vertId,
  runde,
  navn,
  settNavn,
  figur,
  settFigur,
  klar,
  settKlar,
  antallKlare,
  kanStarte,
  starter,
  start,
  melding,
  info,
  innstillinger,
}: {
  iRommet: Tilstede[]
  meg: string | null
  vertId: string | null
  runde: number
  navn: string
  settNavn: (n: string) => void
  figur: FigurValg
  settFigur: (f: FigurValg) => void
  klar: boolean
  settKlar: (k: boolean) => void
  antallKlare: number
  kanStarte: boolean
  starter: boolean
  start: () => void
  melding: string | null
  /** The game's rules in a sentence or two, under the buttons. */
  info: ReactNode
  /** Room settings: shown to everyone, changeable by the host. */
  innstillinger?: ReactNode
}) {
  const t = useT()
  const erVert = meg === vertId
  const plasser = Math.max(MAKS_SPILLERE, iRommet.length)
  return (
    <section className="px-panel px-hopp-inn p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="px-skrift text-[22px] leading-none font-bold text-white">{t("Spillere", "Players")}</h2>
        <p className={`px-etikett ${antallKlare >= MIN_SPILLERE ? "text-[#a3e635]" : ""}`}>
          {t("Klar", "Ready")} {antallKlare}/{Math.min(iRommet.length, MAKS_SPILLERE)}
        </p>
      </div>
      <ul className="mt-3 grid gap-1.5">
        {Array.from({ length: plasser }, (_, i) => {
          const d = iRommet[i]
          if (!d)
            return (
              <li key={`ledig-${i}`} className="flex h-[30px] items-center gap-3 border-2 border-dashed border-[#1d2757] px-3">
                <span className="text-[13px] text-[#8d9cd4]">{t("Ledig plass", "Open seat")}</span>
              </li>
            )
          const deg = d.id === meg
          const tilskuer = i >= MAKS_SPILLERE
          const erKlar = d.id === vertId || (d.klar && d.runde === runde)
          const f = deg ? figur : d.figur
          return (
            <li key={d.id} className={`px-panel px-panel-dempet flex h-[46px] items-center gap-2.5 pr-2 pl-1 ${deg ? "bg-[#14205a]" : ""}`}>
              <Figur figur={f} farge={i} sover={!erKlar} className="h-10 w-[33px] shrink-0" />
              <span className="h-3 w-3 shrink-0" style={{ background: figurFarge(f) }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-white">
                {d.navn || `${t("Spiller", "Player")} ${i + 1}`}
                {deg ? <span className="text-[#a5b4e8]"> {t("(deg)", "(you)")}</span> : null}
              </span>
              {d.id === vertId ? (
                <span className="px-merke bg-[#facc15]">
                  <Crown className="h-3 w-3" />
                  {t("Vert", "Host")}
                </span>
              ) : tilskuer ? (
                <span className="px-merke bg-[#263370] text-[#c7d2fe]">{t("Ser på", "Watching")}</span>
              ) : (
                <span className={`px-merke ${erKlar ? "bg-[#a3e635]" : "bg-[#263370] text-[#c7d2fe]"}`}>{erKlar ? t("Klar", "Ready") : t("Venter", "Waiting")}</span>
              )}
            </li>
          )
        })}
      </ul>

      <div className="mt-4 border-t-[3px] border-dotted border-[#1d2757] pt-3">
        <p className="px-etikett mb-2">{t("Din figur", "Your figure")}</p>
        <FigurVelger figur={figur} settFigur={settFigur} />
      </div>

      <div className="mt-4 flex gap-2">
        <input
          value={navn}
          onChange={(e) => settNavn(e.target.value)}
          maxLength={NAVN_MAKS}
          autoComplete="nickname"
          placeholder={t("Ditt navn", "Your name")}
          aria-label={t("Ditt navn", "Your name")}
          className="px-felt h-[46px] min-w-0 flex-1 px-3"
        />
        {erVert ? null : (
          <button
            type="button"
            className={`px-knapp ${klar ? "px-knapp-mork" : ""}`}
            onClick={() => {
              lyder.velg()
              settKlar(!klar)
            }}
            aria-pressed={klar}
          >
            {klar ? t("Ikke klar", "Not ready") : t("Klar ✓", "Ready ✓")}
          </button>
        )}
      </div>
      {innstillinger ? <div className="mt-4 border-t-[3px] border-dotted border-[#1d2757] pt-3">{innstillinger}</div> : null}
      {erVert ? (
        <div className="mt-3 space-y-2">
          <button type="button" className="px-knapp px-knapp-rosa w-full" disabled={!kanStarte || starter} onClick={start}>
            {starter ? t("Starter …", "Starting …") : t("Start duellen ▶", "Start the duel ▶")}
          </button>
          <p className="text-[13px] leading-5 text-[#a5b4e8]">
            {antallKlare >= MIN_SPILLERE
              ? t("De som er klare, er med. De andre ser på og blir med i neste runde.", "Everyone who is ready plays. The rest watch and join next round.")
              : iRommet.length < MIN_SPILLERE
                ? t("Del lenken eller koden. Du kan starte når minst én til er inne og har trykket klar.", "Share the link or the code. You can start once at least one more player is in and ready.")
                : t("Venter på at minst én av de andre trykker klar.", "Waiting for at least one of the others to press ready.")}
          </p>
        </div>
      ) : (
        <p className="mt-3 text-[13px] leading-5 text-[#a5b4e8]">{klar ? t("Venter på at verten starter.", "Waiting for the host to start.") : t("Trykk klar når du er med. Navnet er valgfritt.", "Press ready when you are in. The name is optional.")}</p>
      )}
      {melding ? <p className="mt-2 text-[13px] font-medium text-[#fda4af]">{melding}</p> : null}
      <div className="mt-4 border-t-[3px] border-dotted border-[#1d2757] pt-3 text-[13px] leading-5 text-[#a5b4e8]">{info}</div>
    </section>
  )
}

/** Who has answered the open question, as small chips in their colours. */
export function HarSvart({ deltakere, har, tilstede }: { deltakere: Deltaker[]; har: (id: string) => boolean; tilstede: ReadonlySet<string> }) {
  const t = useT()
  const svarte = deltakere.filter((d) => har(d.id)).length
  return (
    <div className="mt-4 flex items-center justify-between gap-2 border-t-[3px] border-dotted border-[#1d2757] pt-3">
      <ul className="flex min-w-0 flex-wrap gap-1.5">
        {deltakere.map((d) => {
          const h = har(d.id)
          const borte = !tilstede.has(d.id)
          return (
            <li key={d.id} className={`px-merke ${h ? "" : "opacity-45"}`} style={{ background: figurFarge(d.figur) }} title={borte ? t(`${d.navn} er borte`, `${d.navn} is away`) : undefined}>
              {h ? <Check className="h-3 w-3" /> : null}
              <span className="max-w-[72px] truncate normal-case">{d.navn}</span>
            </li>
          )
        })}
      </ul>
      <p className="px-etikett shrink-0">
        {svarte}/{deltakere.length} {t("svar", "answered")}
      </p>
    </div>
  )
}

export type Pallrad = { id: string; navn: string; figur: FigurValg; plass: number; verdi: string }

/** The podium: second, first, third, each figure on a block in its colour, the score under the name. */
export function Pall({ rader, verdiKlasse = "text-[14px] font-semibold" }: { rader: Pallrad[]; verdiKlasse?: string }) {
  const pall = [rader[1], rader[0], rader[2]]
  const hoyde = (plass: number) => [76, 52, 36][plass - 1] ?? 28
  const stemning = (plass: number): Stemning => (plass === 1 ? "glad" : "vanlig")
  return (
    <div className="grid grid-cols-3 items-end gap-2">
      {pall.map((p, i) =>
        p ? (
          <div key={p.id} className="flex min-w-0 flex-col items-center">
            {p.plass === 1 ? <Crown className="px-svev mb-0.5 h-5 w-5 text-[#facc15]" aria-hidden="true" /> : null}
            <Figur figur={p.figur} stemning={stemning(p.plass)} className="h-14 w-[46px]" />
            <p className="mt-1 w-full truncate text-center text-[14px] font-semibold text-white">{p.navn}</p>
            <p className={`${verdiKlasse} tabular-nums text-[#c7d2fe]`}>{p.verdi}</p>
            <div
              className="mt-1 flex w-full items-start justify-center pt-1.5"
              style={{
                height: hoyde(p.plass),
                background: `linear-gradient(180deg, ${figurFarge(p.figur)}, ${figurFarge(p.figur)}99)`,
                boxShadow: "inset 0 3px 0 rgb(255 255 255 / 0.4), inset 0 -4px 0 rgb(0 0 0 / 0.25)",
              }}
            >
              <span className="px-skrift text-[24px] leading-none font-bold text-[#0b1020]">{p.plass}</span>
            </div>
          </div>
        ) : (
          <div key={`tom-${i}`} />
        ),
      )}
    </div>
  )
}

/**
 * A small status pill while a room that was connected reconnects (after a phone slept, the network dropped, …), and
 * a panel with a retry button if it has not come back after a long while. Nothing while connected.
 */
export function Tilkoblingsmerke({ tilkobling, kobleTilIgjen }: { tilkobling: "kobler" | "klar" | "gjenoppretter" | "feil"; kobleTilIgjen?: () => void }) {
  const t = useT()
  if (tilkobling === "gjenoppretter") {
    return (
      <div role="status" aria-live="polite" className="pointer-events-none fixed top-3 left-1/2 z-50 -translate-x-1/2">
        <span className="px-merke px-blink bg-[#facc15] !px-3 !py-1.5 shadow-[0_3px_0_#050817]">{t("Kobler til igjen …", "Reconnecting …")}</span>
      </div>
    )
  }
  if (tilkobling !== "feil") return null
  return (
    <section role="alert" className="px-panel px-panel-rosa flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <p className="text-[17px] font-semibold text-white">{t("Får ikke kontakt med rommet.", "Can’t reach the room.")}</p>
        <p className="mt-1 text-sm text-[#b9c3ea]">{t("Vi prøver igjen av oss selv. Du beholder plassen din.", "We keep trying on our own. You keep your seat.")}</p>
      </div>
      {kobleTilIgjen ? (
        <button type="button" onClick={kobleTilIgjen} className="px-knapp px-knapp-liten">
          {t("Prøv nå", "Try now")}
        </button>
      ) : null}
    </section>
  )
}
