"use client"

import { ArrowRight, Lock, ShieldCheck, Trophy, User, Users } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { erGyldigKode, lagKode, normaliserKode, rensNavn } from "../lib/duell/rom"
import { lyder } from "../lib/lyd"
import { lesDagensBeste, type DagensBeste } from "../lib/moggern/duell-kort"
import { formaterMoggernPoeng } from "../lib/moggern/poeng"
import { rangForPoeng } from "../lib/moggern/tekster"
import { METIKETT, MFLATE, MKNAPP, MKNAPP_SEKUNDAR, SlikRegnesDet, TullSkjerm, useHarGodkjentTull } from "./moggern-forklaring"
import { useVisningsnavnSynk, VisningsnavnPille } from "./visningsnavn-pille"

export type MoggernBruker = {
  id: string
  visningsnavn: string
}

export function MoggernInngang({ bruker }: { bruker: MoggernBruker | null }) {
  const sprak = useSprak()
  const t = useT()
  const router = useRouter()
  const { godkjent, lastet } = useHarGodkjentTull()
  const [lokalGodkjent, setLokalGodkjent] = useState(false)
  const [kode, setKode] = useState("")
  const [feil, setFeil] = useState(false)
  const [navn, setNavn] = useState(bruker?.visningsnavn ?? "")
  const [dagensBeste, setDagensBeste] = useState<DagensBeste | null>(null)
  useVisningsnavnSynk(setNavn)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDagensBeste(lesDagensBeste())
    if (!bruker) {
      try {
        const lagret = rensNavn(localStorage.getItem("stegern:duell:navn") ?? "")
        if (lagret) setNavn(lagret)
      } catch {}
    }
  }, [bruker])

  const harGodkjent = godkjent || lokalGodkjent

  if (!lastet) {
    return <div className="mx-auto w-full max-w-xl py-12 text-center text-xs text-neutral-500">{t("Laster Moggern …", "Loading Moggern …")}</div>
  }

  if (!harGodkjent) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <TullSkjerm onGodkjenn={() => setLokalGodkjent(true)} />
      </div>
    )
  }

  const dagensRang = dagensBeste ? rangForPoeng(dagensBeste.poeng, sprak) : null

  const steg = [
    { tittel: t("Lag rom", "Make a room"), tekst: t("Kun med kode", "Code only") },
    { tittel: t("Send lenka", "Send the link"), tekst: t("Til én venn", "To one friend") },
    { tittel: t("Se i linsa", "Stare down the lens"), tekst: t("15 s måling", "15 s scan") },
  ]

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <section className={`${MFLATE} mog-spot mel-inn relative overflow-hidden p-5 sm:p-8`}>
        <div className="flex items-center justify-between gap-3">
          <p className={`${METIKETT} inline-flex items-center gap-2`}>
            <span className="mog-blink h-1.5 w-1.5 rounded-full bg-[#bef264]" aria-hidden="true" />
            {t("1v1 kameraduell", "1v1 camera duel")}
          </p>
          <VisningsnavnPille
            navn={navn}
            onEndret={setNavn}
            kunLokal={!bruker}
            plassering="under-hoyre"
            ikon={
              bruker ? (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
              ) : (
                <User className="h-3.5 w-3.5 shrink-0 text-white/60" aria-hidden="true" />
              )
            }
          />
        </div>

        <h2 className="mog-visning mt-5 text-[2.35rem] leading-[0.98] font-semibold tracking-[-0.055em] text-white sm:text-[3.4rem]">
          {t("Klar for å ", "Ready to ")}
          <span className="mog-glod-tekst">{t("mogge", "mog")}</span>?
        </h2>
        <p className="mt-3 max-w-md text-[15px] leading-6 text-[#c3c3c8] sm:text-base">
          {t(
            "Én venn, to kameraer, 15 sekunder. Høyeste poengsum tar tittelen — og retten til å si det høyt.",
            "One friend, two cameras, 15 seconds. Highest score takes the crown, plus bragging rights in the group chat.",
          )}
        </p>

        <ol className="mt-6 grid grid-cols-3 gap-2">
          {steg.map((s, i) => (
            <li key={s.tittel} className="min-w-0 rounded-[18px] border border-white/[0.07] bg-[#17181b]/70 px-3 py-3">
              <span className="mog-steg mog-visning flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold">
                {i + 1}
              </span>
              <p className="mt-2 text-[13px] leading-4 font-semibold text-white sm:text-sm">{s.tittel}</p>
              <p className="mt-0.5 text-[11px] leading-4 text-[#a5a5ac] sm:text-xs">{s.tekst}</p>
            </li>
          ))}
        </ol>

        <button
          type="button"
          onClick={() => {
            lyder.velg()
            router.push(`/spill/moggern/${lagKode()}`)
          }}
          className={`${MKNAPP} mt-6 h-14 w-full text-base`}
        >
          <Users className="h-5 w-5" aria-hidden="true" />
          {t("Lag privat rom", "Create private room")}
        </button>

        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const k = normaliserKode(kode)
            if (!erGyldigKode(k)) {
              setFeil(true)
              return
            }
            lyder.velg()
            router.push(`/spill/moggern/${k}`)
          }}
        >
          <label htmlFor="moggern-kode" className="shrink-0 pl-1 text-[13px] text-[#a5a5ac]">
            {t("Har du kode?", "Got a code?")}
          </label>
          <input
            id="moggern-kode"
            value={kode}
            onChange={(e) => {
              setKode(e.target.value.toUpperCase().slice(0, 4))
              setFeil(false)
            }}
            maxLength={4}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="BCDF"
            aria-invalid={feil}
            aria-describedby={feil ? "moggern-kode-feil" : undefined}
            className="mog-visning h-12 w-full min-w-0 flex-1 rounded-full sm:max-w-56 border border-white/[0.14] bg-[#141517] px-3 text-center text-base font-semibold tracking-[0.3em] text-white uppercase outline-none placeholder:text-white/25 focus:border-[#bef264]/70 aria-invalid:border-rose-400/70"
          />
          <button type="submit" className={`${MKNAPP_SEKUNDAR} shrink-0 px-5`}>
            {t("Bli med", "Join")}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        {feil ? (
          <p id="moggern-kode-feil" className="mt-2 pl-1 text-xs text-rose-300">
            {t("Romkoden er 4 konsonanter (ingen vokaler, f.eks. BCDF).", "Room codes are 4 consonants (no vowels, e.g. BCDF).")}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/[0.07] pt-4 text-xs text-[#a5a5ac]">
          {dagensBeste && dagensRang ? (
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="h-3.5 w-3.5 text-[#bef264]" aria-hidden="true" />
              {t("Dagens beste:", "Today’s best:")}
              <strong className="font-semibold text-white tabular-nums">{formaterMoggernPoeng(dagensBeste.poeng, sprak)}</strong>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${dagensRang.farge}`}>{dagensRang.tittel}</span>
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-[#bef264]" aria-hidden="true" />
            {t("Video peer-to-peer · ingenting lagres", "Peer-to-peer video · nothing stored")}
          </span>
          {bruker ? (
            <span className="ml-auto flex items-center gap-1">
              <Link prefetch={false} href="/spill/venner" className="rounded-full px-2.5 py-1 font-medium text-white/85 transition hover:bg-white/[0.06]">
                {t("Venner", "Friends")}
              </Link>
              <Link prefetch={false} href="/spill/dueller" className="rounded-full px-2.5 py-1 font-medium text-white/85 transition hover:bg-white/[0.06]">
                {t("Dueller →", "Duels →")}
              </Link>
            </span>
          ) : null}
        </div>
      </section>

      <SlikRegnesDet />
    </div>
  )
}
