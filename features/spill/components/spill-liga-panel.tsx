"use client"

import { Check, Crown, Link2, LogOut, Plus, Trophy, UserMinus, X } from "lucide-react"
import { useEffect, useState } from "react"
import { useSprak, useT } from "@/lib/sprak"
import { apiMelding, LIGA_NAVN_MAKS, normaliserVennekode, VENNEKODE_LENGDE, type Liga } from "../lib/sosial"

// League UI for the leaderboard: the invite card, the create/join panel and the strip above a league's table.

const KORT = "rounded-[28px] border border-white/[0.07] bg-[#26282c] p-4 sm:p-5"
const KNAPP_LYS =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-neutral-100 px-4 text-xs font-semibold text-[#18191b] transition hover:bg-white disabled:opacity-50"
const KNAPP_MORK =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-white/15 px-4 text-xs font-medium text-neutral-200 transition hover:bg-white/10 disabled:opacity-50"
const FELT =
  "h-9 min-w-0 flex-1 rounded-full border border-white/10 bg-[#18191b] px-4 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-white/30 focus:outline-none"

type Svar = { ok?: boolean; ligaId?: string; melding?: string; meldingEn?: string }

async function send(metode: "POST" | "DELETE", kropp: unknown): Promise<{ ok: boolean; d: Svar }> {
  try {
    const svar = await fetch("/spill/api/ligaer", {
      method: metode,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(kropp),
    })
    const d = (await svar.json().catch(() => ({}))) as Svar
    return { ok: svar.ok, d }
  } catch {
    return { ok: false, d: {} }
  }
}

export function ligaLenke(kode: string) {
  return `${window.location.origin}/spill/ledertavle?liga=${kode}`
}

/** Shown when the page is opened from an invite link (?liga=CODE). */
export function LigaInvitasjon({
  kode,
  onBlittMed,
  onLukk,
}: {
  kode: string
  onBlittMed: (ligaId: string) => void
  onLukk: () => void
}) {
  const t = useT()
  const sprak = useSprak()
  const [liga, setLiga] = useState<{ id: string; navn: string; antall: number; erMedlem: boolean } | null>(null)
  const [feil, setFeil] = useState<string | null>(null)
  const [opptatt, setOpptatt] = useState(false)

  useEffect(() => {
    let aktiv = true
    void fetch(`/spill/api/ligaer?kode=${encodeURIComponent(kode)}`, { cache: "no-store" })
      .then(async (svar) => {
        const d = (await svar.json().catch(() => ({}))) as { liga?: typeof liga; melding?: string; meldingEn?: string }
        if (!aktiv) return
        if (svar.ok && d.liga) setLiga(d.liga)
        else setFeil(apiMelding(d, sprak) ?? t("Fant ikke ligaen.", "Couldn't find that league."))
      })
      .catch(() => {
        if (aktiv) setFeil(t("Nettverksfeil.", "Network error."))
      })
    return () => {
      aktiv = false
    }
  }, [kode, sprak, t])

  const bliMed = async () => {
    setOpptatt(true)
    const { ok, d } = await send("POST", { handling: "bli-med", kode })
    setOpptatt(false)
    if (ok && d.ligaId) onBlittMed(d.ligaId)
    else setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å bli med.", "Couldn't join."))
  }

  return (
    <section className={`${KORT} flex flex-col gap-3 border-amber-400/25 bg-amber-500/[0.07]`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">
            {t("Invitasjon til liga", "League invite")}
          </p>
          {liga ? (
            <>
              <p className="mt-1 text-lg font-semibold tracking-[-0.01em] [overflow-wrap:anywhere] text-neutral-50">{liga.navn}</p>
              <p className="mt-0.5 text-xs text-neutral-400">
                {liga.antall} {liga.antall === 1 ? t("medlem", "member") : t("medlemmer", "members")} ·{" "}
                {t("alle i ligaen ser den samme ledertavlen", "everyone in the league sees the same leaderboard")}
              </p>
            </>
          ) : feil ? null : (
            <p className="mt-1 text-sm text-neutral-400">{t("Henter ligaen…", "Loading the league…")}</p>
          )}
          {feil ? <p className="mt-1 text-sm text-amber-200">{feil}</p> : null}
        </div>
        <button type="button" onClick={onLukk} className="shrink-0 rounded-full p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white" aria-label={t("Lukk", "Close")}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {liga ? (
        liga.erMedlem ? (
          <button type="button" onClick={() => onBlittMed(liga.id)} className={`${KNAPP_LYS} self-start`}>
            <Trophy className="h-3.5 w-3.5" />
            {t("Du er med – vis ligaen", "You're in – show the league")}
          </button>
        ) : (
          <button type="button" onClick={() => void bliMed()} disabled={opptatt} className={`${KNAPP_LYS} self-start`}>
            <Plus className="h-3.5 w-3.5" />
            {t("Bli med i ligaen", "Join the league")}
          </button>
        )
      ) : null}
    </section>
  )
}

/** Create a league, or join one with a code. */
export function LigaNy({ onFerdig, onAvbryt }: { onFerdig: (ligaId: string) => void; onAvbryt: () => void }) {
  const t = useT()
  const sprak = useSprak()
  const [navn, setNavn] = useState("")
  const [kode, setKode] = useState("")
  const [opptatt, setOpptatt] = useState(false)
  const [feil, setFeil] = useState<string | null>(null)

  const handling = async (kropp: unknown) => {
    setOpptatt(true)
    setFeil(null)
    const { ok, d } = await send("POST", kropp)
    setOpptatt(false)
    if (ok && d.ligaId) onFerdig(d.ligaId)
    else setFeil(apiMelding(d, sprak) ?? t("Noe gikk galt.", "Something went wrong."))
  }

  return (
    <section className={`${KORT} flex flex-col gap-4`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">{t("Ny liga", "New league")}</p>
          <p className="mt-1 text-sm leading-6 text-neutral-300">
            {t(
              "En liga er en fast gjeng som ser nøyaktig samme ledertavle, med samme dags- og månedsvinner. Del koden med dem du vil konkurrere mot.",
              "A league is a fixed group that sees exactly the same leaderboard, with the same daily and monthly champion. Share the code with the people you want to compete against.",
            )}
          </p>
        </div>
        <button type="button" onClick={onAvbryt} className="shrink-0 rounded-full p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white" aria-label={t("Lukk", "Close")}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (navn.trim().length >= 2) void handling({ handling: "opprett", navn })
        }}
      >
        <label htmlFor="liga-navn" className="text-xs font-medium text-neutral-300">
          {t("Opprett en liga", "Create a league")}
        </label>
        <div className="flex gap-2">
          <input
            id="liga-navn"
            value={navn}
            onChange={(e) => setNavn(e.target.value)}
            maxLength={LIGA_NAVN_MAKS}
            placeholder={t("F.eks. Kollektivet", "E.g. The flat")}
            className={FELT}
            autoComplete="off"
          />
          <button type="submit" disabled={opptatt || navn.trim().length < 2} className={KNAPP_LYS}>
            {t("Opprett", "Create")}
          </button>
        </div>
      </form>

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (kode.length === VENNEKODE_LENGDE) void handling({ handling: "bli-med", kode })
        }}
      >
        <label htmlFor="liga-kode" className="text-xs font-medium text-neutral-300">
          {t("Eller bli med med en ligakode", "Or join with a league code")}
        </label>
        <div className="flex gap-2">
          <input
            id="liga-kode"
            value={kode}
            onChange={(e) => setKode(normaliserVennekode(e.target.value).slice(0, VENNEKODE_LENGDE))}
            placeholder="ABC234"
            className={`${FELT} font-mono uppercase tracking-[0.2em]`}
            autoComplete="off"
            autoCapitalize="characters"
          />
          <button type="submit" disabled={opptatt || kode.length !== VENNEKODE_LENGDE} className={KNAPP_MORK}>
            {t("Bli med", "Join")}
          </button>
        </div>
      </form>

      {feil ? <p className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">{feil}</p> : null}
    </section>
  )
}

/** The strip above a league's table: code, invite link, members and leaving. */
export function LigaInfo({ liga, onEndret }: { liga: Liga; onEndret: (forlatt: boolean) => void }) {
  const t = useT()
  const sprak = useSprak()
  const [visMedlemmer, setVisMedlemmer] = useState(false)
  const [kopiert, setKopiert] = useState(false)
  const [bekreftForlat, setBekreftForlat] = useState(false)
  const [bekreftFjern, setBekreftFjern] = useState<string | null>(null)
  const [feil, setFeil] = useState<string | null>(null)

  const kopier = async () => {
    try {
      await navigator.clipboard.writeText(ligaLenke(liga.kode))
      setKopiert(true)
      setTimeout(() => setKopiert(false), 1800)
    } catch {
      setFeil(t(`Kopier lenken selv: ${ligaLenke(liga.kode)}`, `Copy the link yourself: ${ligaLenke(liga.kode)}`))
    }
  }

  const forlat = async () => {
    const { ok, d } = await send("DELETE", { ligaId: liga.id })
    if (ok) onEndret(true)
    else setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å forlate ligaen.", "Couldn't leave the league."))
  }

  const fjern = async (brukerId: string) => {
    const { ok, d } = await send("DELETE", { ligaId: liga.id, brukerId })
    setBekreftFjern(null)
    if (ok) onEndret(false)
    else setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å fjerne medlemmet.", "Couldn't remove the member."))
  }

  const antall = liga.medlemmer.length

  return (
    <section className={`${KORT} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-base font-semibold [overflow-wrap:anywhere] text-neutral-50">{liga.navn}</p>
          <p className="mt-0.5 text-xs text-neutral-400">
            <button type="button" onClick={() => setVisMedlemmer((v) => !v)} className="underline decoration-white/25 underline-offset-2 hover:text-neutral-200">
              {antall} {antall === 1 ? t("medlem", "member") : t("medlemmer", "members")}
            </button>{" "}
            · {t("kode", "code")} <span className="font-mono tracking-[0.15em] text-neutral-200">{liga.kode}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void kopier()} className={KNAPP_LYS}>
            {kopiert ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
            {kopiert ? t("Kopiert", "Copied") : t("Kopier invitasjon", "Copy invite")}
          </button>
          {bekreftForlat ? (
            <>
              <button type="button" onClick={() => void forlat()} className={`${KNAPP_MORK} border-rose-400/40 text-rose-200`}>
                {t("Ja, forlat", "Yes, leave")}
              </button>
              <button type="button" onClick={() => setBekreftForlat(false)} className={KNAPP_MORK}>
                {t("Avbryt", "Cancel")}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setBekreftForlat(true)} className={KNAPP_MORK}>
              <LogOut className="h-3.5 w-3.5" />
              {t("Forlat", "Leave")}
            </button>
          )}
        </div>
      </div>

      {bekreftForlat && liga.erEier && antall > 1 ? (
        <p className="text-xs text-neutral-400">
          {t("Du eier ligaen, så den som ble med først, overtar.", "You own the league, so whoever joined first takes over.")}
        </p>
      ) : null}

      {visMedlemmer ? (
        <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#18191b]">
          {liga.medlemmer.map((m) => (
            <li key={m.brukerId} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere] text-neutral-100">
                {m.visningsnavn || <span className="text-neutral-500">{t("Uten navn", "No name")}</span>}
                {m.erEier ? <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-label={t("Eier", "Owner")} /> : null}
                {m.erMeg ? (
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300">{t("Deg", "You")}</span>
                ) : null}
              </span>
              {liga.erEier && !m.erMeg ? (
                bekreftFjern === m.brukerId ? (
                  <span className="flex shrink-0 gap-1.5">
                    <button type="button" onClick={() => void fjern(m.brukerId)} className="rounded-full px-2.5 py-1 text-xs text-rose-200 hover:bg-rose-500/15">
                      {t("Fjern", "Remove")}
                    </button>
                    <button type="button" onClick={() => setBekreftFjern(null)} className="rounded-full px-2.5 py-1 text-xs text-neutral-400 hover:bg-white/10">
                      {t("Avbryt", "Cancel")}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setBekreftFjern(m.brukerId)}
                    className="shrink-0 rounded-full p-1.5 text-neutral-500 hover:bg-white/10 hover:text-neutral-200"
                    aria-label={t(`Fjern ${m.visningsnavn}`, `Remove ${m.visningsnavn}`)}
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                )
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {feil ? <p className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 [overflow-wrap:anywhere]">{feil}</p> : null}
    </section>
  )
}
