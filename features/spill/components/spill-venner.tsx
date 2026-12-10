"use client"

import { Check, Link2, Swords, Trash2, UserPlus } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import { useSprak, useT } from "@/lib/sprak"
import {
  apiMelding,
  DUELL_MODUS_VALG,
  DUELL_SPILL,
  duellSpillKortNavn,
  duellSpillNavn,
  normaliserVennekode,
  type DuellModus,
  type DuellSpillId,
  type ProfilInfo,
  type VennOppforing,
} from "../lib/sosial"
import { hentDelt } from "../lib/delt-henting"
import { sendUtfordringPing } from "../lib/utfordring-varsel"
import { LoggInnKort, useSosialInnlogget, useStartParameter, VENNEFORESPORSLER_HENDELSE, VisningsnavnSkjema } from "./spill-sosial-ramme"

export function SpillVenner({ supabaseUrl, supabaseNokkel }: { supabaseUrl: string; supabaseNokkel: string }) {
  const innlogget = useSosialInnlogget()
  const startKode = useStartParameter("kode")
  const router = useRouter()
  const t = useT()
  const sprak = useSprak()
  const [profil, setProfil] = useState<ProfilInfo | null>(null)
  const [venner, setVenner] = useState<VennOppforing[]>([])
  const [inn, setInn] = useState<VennOppforing[]>([])
  const [ut, setUt] = useState<VennOppforing[]>([])
  const [laster, setLaster] = useState(innlogget)
  const [kodeInput, setKodeInput] = useState(startKode ? normaliserVennekode(startKode).slice(0, 6) : "")
  const [sender, setSender] = useState(false)
  const [melding, setMelding] = useState<string | null>(null)
  const [feil, setFeil] = useState<string | null>(null)
  const [kopiertLenke, setKopiertLenke] = useState(false)
  const [utfordreId, setUtfordreId] = useState<string | null>(null)
  const [utfordreSpill, setUtfordreSpill] = useState<DuellSpillId>("67-stegern")
  const [utfordreModus, setUtfordreModus] = useState<DuellModus>("runder")
  const [utfordrerOpptatt, setUtfordrerOpptatt] = useState(false)
  const [bekreftFjern, setBekreftFjern] = useState<string | null>(null)

  const hent = useCallback(async () => {
    if (!innlogget) return
    try {
      const svar = await fetch("/spill/api/venner", { cache: "no-store" })
      const d = (await svar.json().catch(() => ({}))) as {
        profil?: ProfilInfo
        venner?: VennOppforing[]
        foresporslerInn?: VennOppforing[]
        foresporslerUt?: VennOppforing[]
        melding?: string
        meldingEn?: string
      }
      if (!svar.ok) {
        setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å hente vennelisten.", "Couldn't load your friends list."))
        return
      }
      setProfil(d.profil ?? null)
      setVenner(d.venner ?? [])
      setInn(d.foresporslerInn ?? [])
      setUt(d.foresporslerUt ?? [])
      const m = apiMelding(d, sprak)
      if (m) setFeil(m)
    } catch {
      setFeil(t("Nettverksfeil ved henting av venner.", "Network error while loading friends."))
    } finally {
      setLaster(false)
    }
  }, [innlogget, sprak, t])

  useEffect(() => {
    if (!innlogget) return
    let aktiv = true
    void hentDelt("/spill/api/venner")
      .then(async (svar) => {
        const d = (await svar.json().catch(() => ({}))) as {
          profil?: ProfilInfo
          venner?: VennOppforing[]
          foresporslerInn?: VennOppforing[]
          foresporslerUt?: VennOppforing[]
          melding?: string
          meldingEn?: string
        }
        if (!aktiv) return
        if (!svar.ok) {
          setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å hente vennelisten.", "Couldn't load your friends list."))
          return
        }
        setProfil(d.profil ?? null)
        setVenner(d.venner ?? [])
        setInn(d.foresporslerInn ?? [])
        setUt(d.foresporslerUt ?? [])
        const m = apiMelding(d, sprak)
        if (m) setFeil(m)
      })
      .catch(() => {
        if (aktiv) setFeil(t("Nettverksfeil ved henting av venner.", "Network error while loading friends."))
      })
      .finally(() => {
        if (aktiv) setLaster(false)
      })
    return () => {
      aktiv = false
    }
    // Fetch once per sign-in state; a language switch must not reload the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [innlogget])

  useEffect(() => {
    // The menu above stays mounted between the tabs; tell it the badge count instead of having it fetch again.
    if (!laster) window.dispatchEvent(new CustomEvent(VENNEFORESPORSLER_HENDELSE, { detail: inn.length }))
  }, [inn, laster])

  if (!innlogget) {
    const renKode = startKode ? normaliserVennekode(startKode).slice(0, 6) : ""
    const neste = renKode.length === 6 ? `/spill/venner?kode=${renKode}` : "/spill/venner"
    return (
      <LoggInnKort
        neste={neste}
        tittel="Logg inn for å legge til venner"
        tittelEn="Sign in to add friends"
        tekst={
          renKode
            ? `Logg inn for å legge til vennen din med kode ${renKode}, se venne-ledertavlen og utfordre til duell.`
            : "Del vennekoden din for å sammenligne månedens resultater og utfordre hverandre til dueller i 6/7-Stegern, Gjetteløs og Moggern."
        }
        tekstEn={
          renKode
            ? `Sign in to add your friend with code ${renKode}, see the friends leaderboard and challenge them to a duel.`
            : `Share your friend code to compare monthly results and challenge each other to duels in 6/7-Stegern, ${duellSpillKortNavn("gjettelos", "en")} and Moggern.`
        }
      />
    )
  }

  const sendForesporsel = async (e: React.FormEvent) => {
    e.preventDefault()
    setSender(true)
    setFeil(null)
    setMelding(null)
    try {
      const svar = await fetch("/spill/api/venner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kode: kodeInput }),
      })
      const d = (await svar.json().catch(() => ({}))) as { visningsnavn?: string; melding?: string; meldingEn?: string }
      if (!svar.ok) {
        setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å sende venneforespørsel.", "Couldn't send the friend request."))
        return
      }
      setKodeInput("")
      setMelding(
        t(
          `Venneforespørsel sendt til ${d.visningsnavn ?? "spilleren"}!`,
          `Friend request sent to ${d.visningsnavn ?? "the player"}!`,
        ),
      )
      await hent()
    } catch {
      setFeil(t("Nettverksfeil. Prøv igjen.", "Network error. Please try again."))
    } finally {
      setSender(false)
    }
  }

  const godta = async (vennskapId: string) => {
    setFeil(null)
    const svar = await fetch("/spill/api/venner", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vennskapId, handling: "godta" }),
    })
    if (!svar.ok) {
      const d = (await svar.json().catch(() => ({}))) as { melding?: string; meldingEn?: string }
      setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å godta.", "Couldn't accept."))
      return
    }
    await hent()
  }

  const fjern = async (vennskapId: string) => {
    setFeil(null)
    setBekreftFjern(null)
    const svar = await fetch("/spill/api/venner", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vennskapId }),
    })
    if (!svar.ok) {
      const d = (await svar.json().catch(() => ({}))) as { melding?: string; meldingEn?: string }
      setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å fjerne.", "Couldn't remove."))
      return
    }
    await hent()
  }

  const kopierInvitasjonslenke = async () => {
    if (!profil?.vennekode) return
    const lenke = `${window.location.origin}/spill/venner?kode=${profil.vennekode}`
    try {
      await navigator.clipboard.writeText(lenke)
      setKopiertLenke(true)
      window.setTimeout(() => setKopiertLenke(false), 1800)
    } catch {
      // Ignore clipboard failure.
    }
  }

  const sendUtfordring = async (mottakerId: string) => {
    setUtfordrerOpptatt(true)
    setFeil(null)
    try {
      const modus: DuellModus = utfordreSpill === "67-stegern" ? utfordreModus : "runder"
      const svar = await fetch("/spill/api/utfordringer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mottakerId, spillId: utfordreSpill, modus }),
      })
      const d = (await svar.json().catch(() => ({}))) as { lenke?: string; melding?: string; meldingEn?: string }
      if (!svar.ok || !d.lenke) {
        setFeil(apiMelding(d, sprak) ?? t("Klarte ikke å opprette duellen.", "Couldn't create the duel."))
        return
      }
      void sendUtfordringPing(supabaseUrl, supabaseNokkel, mottakerId)
      router.push(d.lenke)
    } catch {
      setFeil(t("Nettverksfeil. Prøv igjen.", "Network error. Please try again."))
    } finally {
      setUtfordrerOpptatt(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Own display name & friend code */}
      <section className="rounded-[28px] border border-white/[0.07] bg-[#26282c] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[1.05rem] font-semibold tracking-[-0.01em] text-neutral-50">{t("Din spillprofil", "Your game profile")}</h2>
            <p className="mt-0.5 text-xs text-neutral-400">
              {t(
                "Visningsnavnet brukes på ledertavler og i vennelister. E-posten din vises aldri.",
                "Your display name appears on leaderboards and friend lists. Your email is never shown.",
              )}
            </p>
          </div>
          {profil?.vennekode ? (
            <button
              type="button"
              onClick={kopierInvitasjonslenke}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-neutral-200 transition hover:bg-white/[0.08]"
            >
              {kopiertLenke ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
              <span>{kopiertLenke ? t("Lenke kopiert!", "Link copied!") : t("Kopier invitasjonslenke", "Copy invite link")}</span>
            </button>
          ) : null}
        </div>
        <div className="mt-4">
          <VisningsnavnSkjema profil={profil} onLagret={(p) => setProfil(p)} />
        </div>
      </section>

      {/* Add friend by code */}
      <section className="rounded-[28px] border border-white/[0.07] bg-[#26282c] p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-[1.05rem] font-semibold tracking-[-0.01em] text-neutral-50">
          <UserPlus className="h-4 w-4 text-neutral-400" />
          {t("Legg til venn", "Add a friend")}
        </h2>
        <p className="mt-1 text-xs text-neutral-400">
          {t("Skriv inn vennekoden på 6 tegn fra en annen spiller.", "Enter another player's 6-character friend code.")}
        </p>
        <form onSubmit={sendForesporsel} className="mt-3 flex flex-wrap gap-2">
          <input
            value={kodeInput}
            onChange={(e) => {
              setKodeInput(normaliserVennekode(e.target.value).slice(0, 6))
              setFeil(null)
              setMelding(null)
            }}
            maxLength={6}
            placeholder={t("F.eks. K7P3MX", "E.g. K7P3MX")}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-label={t("Vennekode", "Friend code")}
            className="h-10 w-44 rounded-full border border-white/15 bg-black/25 px-3.5 font-mono text-sm tracking-widest text-neutral-100 uppercase outline-none placeholder:font-sans placeholder:tracking-normal placeholder:text-neutral-500 focus:border-white/40"
          />
          <button
            type="submit"
            disabled={sender || kodeInput.length < 6 || !profil?.visningsnavn}
            className="inline-flex h-10 items-center justify-center rounded-full bg-neutral-100 px-4 text-sm font-semibold text-[#18191b] transition hover:bg-white disabled:opacity-45"
          >
            {sender ? t("Sender…", "Sending…") : t("Send forespørsel", "Send request")}
          </button>
        </form>
        {!profil?.visningsnavn && !laster ? (
          <p className="mt-2 text-xs text-amber-300">
            {t("Lagre et visningsnavn over før du sender venneforespørsler.", "Save a display name above before sending friend requests.")}
          </p>
        ) : null}
        {feil ? <p className="mt-2 text-xs text-rose-400">{feil}</p> : null}
        {melding ? <p className="mt-2 text-xs text-emerald-400">{melding}</p> : null}
      </section>

      {/* Incoming friend requests */}
      {inn.length > 0 ? (
        <section className="rounded-[28px] border border-amber-500/30 bg-[#26282c] p-5 sm:p-6">
          <h2 className="text-[1.05rem] font-semibold tracking-[-0.01em] text-neutral-50">
            {t("Venneforespørsler", "Friend requests")} ({inn.length})
          </h2>
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {inn.map((f) => (
              <li key={f.vennskapId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <span className="font-medium text-neutral-100">{f.visningsnavn}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void godta(f.vennskapId)}
                    className="inline-flex h-8 items-center rounded-full bg-emerald-500 px-3 text-xs font-semibold text-neutral-950 hover:bg-emerald-400"
                  >
                    {t("Godta", "Accept")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void fjern(f.vennskapId)}
                    className="inline-flex h-8 items-center rounded-full border border-white/15 px-3 text-xs font-medium text-neutral-300 hover:bg-white/10"
                  >
                    {t("Avslå", "Decline")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Friends list */}
      <section className="rounded-[28px] border border-white/[0.07] bg-[#26282c] p-5 sm:p-6">
        <h2 className="text-[1.05rem] font-semibold tracking-[-0.01em] text-neutral-50">
          {t("Venner", "Friends")} ({venner.length})
        </h2>
        {laster ? (
          <p className="mt-4 text-sm text-neutral-400">{t("Henter venner…", "Loading friends…")}</p>
        ) : venner.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-400">
            {t(
              "Ingen venner lagt til ennå. Del vennekoden eller invitasjonslenken din over!",
              "No friends yet. Share your friend code or invite link above!",
            )}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {venner.map((v) => {
              const apen = utfordreId === v.brukerId
              const bekreft = bekreftFjern === v.vennskapId
              return (
                <li key={v.vennskapId} className="py-3.5 first:pt-1 last:pb-1">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-medium text-neutral-100">{v.visningsnavn}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setUtfordreId(apen ? null : v.brukerId)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-neutral-100 px-3 text-xs font-semibold text-[#18191b] transition hover:bg-white"
                      >
                        <Swords className="h-3.5 w-3.5" />
                        <span>{t("Utfordre", "Challenge")}</span>
                      </button>
                      {bekreft ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void fjern(v.vennskapId)}
                            className="inline-flex h-8 items-center rounded-full bg-rose-500 px-2.5 text-xs font-semibold text-white hover:bg-rose-400"
                          >
                            {t("Fjern", "Remove")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBekreftFjern(null)}
                            className="inline-flex h-8 items-center rounded-full border border-white/15 px-2.5 text-xs text-neutral-300 hover:bg-white/10"
                          >
                            {t("Avbryt", "Cancel")}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setBekreftFjern(v.vennskapId)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-neutral-400 transition hover:border-rose-500/40 hover:text-rose-400"
                          aria-label={`${t("Fjern", "Remove")} ${v.visningsnavn}`}
                          title={t("Fjern venn", "Remove friend")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {apen ? (
                    <div className="mt-3 rounded-2xl border border-white/10 bg-[#18191b] p-3.5">
                      <p className="text-xs font-medium text-neutral-300">
                        {t("Velg spill for duell mot", "Pick a game to duel")} {v.visningsnavn}:
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {DUELL_SPILL.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => {
                              setUtfordreSpill(s)
                              if (s !== "67-stegern") setUtfordreModus("runder")
                            }}
                            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                              utfordreSpill === s
                                ? "border-white/30 bg-neutral-100 text-[#18191b]"
                                : "border-white/10 text-neutral-300 hover:bg-white/5"
                            }`}
                          >
                            {duellSpillKortNavn(s, sprak)}
                          </button>
                        ))}
                      </div>
                      {utfordreSpill === "67-stegern" ? (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {DUELL_MODUS_VALG["67-stegern"].map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setUtfordreModus(m.id)}
                              className={`rounded-2xl border px-3 py-1.5 text-left text-xs transition ${
                                utfordreModus === m.id
                                  ? "border-amber-400/50 bg-amber-400/15 text-amber-100"
                                  : "border-white/10 text-neutral-400 hover:bg-white/5"
                              }`}
                            >
                              <span className="font-semibold">{t(m.navn, m.navnEn)}</span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={utfordrerOpptatt}
                          onClick={() => void sendUtfordring(v.brukerId)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-400 px-4 text-xs font-semibold text-neutral-950 transition hover:bg-emerald-300 disabled:opacity-50"
                        >
                          {utfordrerOpptatt
                            ? t("Lager rom…", "Creating room…")
                            : `${t("Send utfordring", "Send challenge")} (${duellSpillNavn(utfordreSpill, utfordreModus, sprak)})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setUtfordreId(null)}
                          className="inline-flex h-9 items-center rounded-full px-3 text-xs text-neutral-400 hover:text-white"
                        >
                          {t("Lukk", "Close")}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Outgoing friend requests */}
      {ut.length > 0 ? (
        <section className="rounded-[28px] border border-white/[0.07] bg-[#26282c] p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-neutral-300">
            {t("Sendte forespørsler", "Sent requests")} ({ut.length})
          </h2>
          <ul className="mt-2 divide-y divide-white/[0.06]">
            {ut.map((f) => (
              <li key={f.vennskapId} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-neutral-300">{f.visningsnavn}</span>
                <button
                  type="button"
                  onClick={() => void fjern(f.vennskapId)}
                  className="text-xs text-neutral-400 underline-offset-4 hover:text-white hover:underline"
                >
                  {t("Trekk tilbake", "Withdraw")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
