"use client"

import { ArrowLeft, Check, Copy, History, LogIn, Swords, Trophy, User, Users } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import { SprakKnapp } from "@/components/sprak-knapp"
import { INNLOGGET_HINT, kanVaereInnlogget } from "@/lib/innlogget-hint"
import { useSprak, useT } from "@/lib/sprak"
import { hentDelt } from "../lib/delt-henting"
import { synkLokaleResultater } from "../lib/resultat-klient"
import { apiMelding, VISNINGSNAVN_MAKS, VISNINGSNAVN_MIN, type ProfilInfo } from "../lib/sosial"
import { useUtfordringerSynk } from "../lib/utfordring-varsel"
import { spillskrift, visningsskrift } from "./skrift"
import { useVisningsnavnSynk, VISNINGSNAVN_HENDELSE, VisningsnavnPille } from "./visningsnavn-pille"

type AktivFane = "historikk" | "ledertavle" | "venner" | "dueller"

const FANER: {
  id: AktivFane
  navn: string
  navnEn: string
  Ikon: typeof Trophy
  tittel: string
  tittelEn: string
  undertittel: string
  undertittelEn: string
}[] = [
  {
    id: "historikk",
    navn: "Historikk",
    navnEn: "History",
    Ikon: History,
    tittel: "Din spillhistorikk",
    tittelEn: "Your game history",
    undertittel: "Alle dagene du har løst – gjetninger, tider og hint samlet på ett sted.",
    undertittelEn: "Every day you've solved — guesses, times and hints in one place.",
  },
  {
    id: "ledertavle",
    navn: "Ledertavle",
    navnEn: "Leaderboard",
    Ikon: Trophy,
    tittel: "Ledertavle",
    tittelEn: "Leaderboard",
    undertittel: "Dagens seierherre og topplister per dag og måned – globalt, blant venner og i ligaer.",
    undertittelEn: "Today's champion and top lists by day and month — globally, among friends and in leagues.",
  },
  {
    id: "venner",
    navn: "Venner",
    navnEn: "Friends",
    Ikon: Users,
    tittel: "Venner",
    tittelEn: "Friends",
    undertittel: "Legg til venner med vennekode eller invitasjonslenke, og utfordre dem til duell.",
    undertittelEn: "Add friends with a friend code or invite link, and challenge them to a duel.",
  },
  {
    id: "dueller",
    navn: "Dueller",
    navnEn: "Duels",
    Ikon: Swords,
    tittel: "Dueller",
    tittelEn: "Duels",
    undertittel: "Velg spill, åpne et rom med 4-bokstavers kode, eller utfordre en venn på ett klikk.",
    undertittelEn: "Pick a game, open a room with a 4-letter code, or challenge a friend in one click.",
  },
]

/** Fired by the friends page when its list of incoming requests changes, so the menu badge follows without a refetch. */
export const VENNEFORESPORSLER_HENDELSE = "spill:venneforesporsler"

// The social pages are static (served from the CDN with no function call), so whether the reader is signed in is
// decided in the browser: first from the sign-in hint cookie, then by the menu's first request, which turns a stale
// hint (an expired session) into the guest view. Until hydration the static HTML shows a skeleton in its place, and
// the pages mount only once it is known, so they can read it as a plain boolean.
const InnloggetKontekst = createContext(false)

export function useSosialInnlogget() {
  return useContext(InnloggetKontekst)
}

const ingenEndring = () => () => {}

/** A query parameter of the page's address. The pages mount only in the browser (see above), so it is there. */
export function useStartParameter(navn: string) {
  return useSyncExternalStore(ingenEndring, () => new URLSearchParams(window.location.search).get(navn) ?? undefined, () => undefined)
}

function SosialSkjelett() {
  return <div aria-busy="true" className="mx-auto h-48 w-full max-w-lg animate-pulse rounded-[28px] bg-[#26282c]" />
}

/** Shared shell for /spill/historikk, /spill/ledertavle, /spill/venner and /spill/dueller (their layout). */
export function SpillSosialSkall({ children }: { children: ReactNode }) {
  const t = useT()
  const sti = usePathname()
  const fane = FANER.find((f) => sti === `/spill/${f.id}`) ?? FANER[0]
  const hint = useSyncExternalStore(ingenEndring, kanVaereInnlogget, () => null)
  const [avvist, setAvvist] = useState(false)
  const innlogget = hint === null ? null : hint && !avvist

  return (
    <div
      className={`${visningsskrift.variable} ${spillskrift.className} min-h-dvh bg-[#18191b] bg-[radial-gradient(rgb(255_255_255/0.035)_1px,transparent_1px)] bg-[length:22px_22px] text-neutral-100`}
    >
      <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col px-4 sm:px-8">
        <header className="flex h-16 items-center justify-between gap-2 sm:h-20">
          <Link
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-neutral-400 transition hover:bg-white/[0.06] hover:text-white"
            aria-label={t("Til skrivebordet", "Back to the desktop")}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t("Skrivebordet", "Desktop")}</span>
          </Link>
          <div className="flex items-center gap-2">
            <SprakKnapp variant="mork" />
          </div>
        </header>
        <main className="flex flex-1 flex-col gap-7 pt-2 pb-16">
          <div className="text-center">
            <h1 className="text-[2.1rem] leading-[1.05] font-semibold tracking-[-0.035em] text-neutral-50 sm:text-[2.9rem]">
              {t(fane.tittel, fane.tittelEn)}
            </h1>
            <p className="mx-auto mt-2.5 max-w-md text-[15px] leading-6 text-neutral-400">{t(fane.undertittel, fane.undertittelEn)}</p>
          </div>
          <SpillSosialNav aktiv={fane.id} innlogget={innlogget} avvis={() => setAvvist(true)} />
          {innlogget === null ? (
            <SosialSkjelett />
          ) : (
            // Keyed, so a page that started as signed in starts over as a guest when the hint turns out stale.
            <InnloggetKontekst.Provider key={String(innlogget)} value={innlogget}>
              {children}
            </InnloggetKontekst.Provider>
          )}
        </main>
      </div>
    </div>
  )
}

/**
 * The tab bar with live friend-request and challenge badges. It lives in the layout, so it loads its badges once
 * while the reader moves between the tabs; later changes arrive as events from the pages and from Realtime.
 */
function SpillSosialNav({ aktiv, innlogget, avvis }: { aktiv: AktivFane; innlogget: boolean | null; avvis: () => void }) {
  const t = useT()
  const [ventende, setVentende] = useState(0)
  const [vennerVentende, setVennerVentende] = useState(0)
  const [navn, setNavn] = useState<string | null>(null)
  useVisningsnavnSynk(setNavn)
  useUtfordringerSynk((antall) => setVentende(antall))

  useEffect(() => {
    const lytt = (e: Event) => {
      const antall = (e as CustomEvent<unknown>).detail
      if (typeof antall === "number") setVennerVentende(antall)
    }
    window.addEventListener(VENNEFORESPORSLER_HENDELSE, lytt)
    return () => window.removeEventListener(VENNEFORESPORSLER_HENDELSE, lytt)
  }, [])

  useEffect(() => {
    if (!innlogget) return
    let aktivt = true
    void hentDelt("/spill/api/utfordringer")
      .then(async (r) => {
        if (!aktivt) return
        if (r.status === 401) {
          // The hint outlived the session: forget it, so the next pages skip these requests too.
          document.cookie = `${INNLOGGET_HINT}=; Max-Age=0; path=/`
          avvis()
          return
        }
        void hentDelt("/spill/api/venner")
          .then((p) => (p.ok ? p.json() : null))
          .then((d: { profil?: ProfilInfo | null; foresporslerInn?: unknown[] } | null) => {
            if (!aktivt) return
            if (d?.profil?.visningsnavn) setNavn(d.profil.visningsnavn)
            if (Array.isArray(d?.foresporslerInn)) setVennerVentende(d.foresporslerInn.length)
          })
          .catch(() => undefined)
        if (r.ok) {
          const d = (await r.json().catch(() => null)) as { antallVentende?: number } | null
          if (aktivt && typeof d?.antallVentende === "number") setVentende(d.antallVentende)
        }
        // Upload any finished localStorage results silently once per session when logged in.
        void synkLokaleResultater(false).catch(() => undefined)
      })
      .catch(() => undefined)
    return () => {
      aktivt = false
    }
    // Once per sign-in state: the layout stays mounted across the tabs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [innlogget])

  return (
    <nav aria-label={t("Spillmeny", "Games menu")} className="flex flex-wrap items-center justify-center gap-2">
      {FANER.map(({ id, navn, navnEn, Ikon }) => {
        const valgt = aktiv === id
        const merke = id === "dueller" ? ventende : id === "venner" ? vennerVentende : 0
        const merkeTekst =
          id === "dueller"
            ? t(`${merke} ventende utfordringer`, `${merke} pending challenges`)
            : t(`${merke} ventende venneforespørsler`, `${merke} pending friend requests`)
        return (
          <Link prefetch={false}
            key={id}
            href={`/spill/${id}`}
            aria-current={valgt ? "page" : undefined}
            className={`relative inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
              valgt
                ? "border-transparent bg-[#f4f4f5] text-[#18191b]"
                : "border-white/[0.07] bg-[#26282c] text-neutral-300 hover:border-white/20 hover:text-white"
            }`}
          >
            <Ikon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t(navn, navnEn)}</span>
            {merke > 0 ? (
              <span
                className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white"
                aria-label={merkeTekst}
              >
                {merke > 9 ? "9+" : merke}
              </span>
            ) : null}
          </Link>
        )
      })}
      {innlogget === true ? (
        <>
          <span aria-hidden="true" className="mx-0.5 hidden h-4 w-px bg-white/10 sm:block" />
          <VisningsnavnPille
            navn={navn}
            onEndret={setNavn}
            plassering="under-midt"
            ikon={<User className="h-3.5 w-3.5 shrink-0 text-white/60" aria-hidden="true" />}
          />
          <Link prefetch={false}
            href="/konto"
            className="inline-flex h-8 items-center rounded-full px-2.5 text-xs font-medium text-neutral-400 transition hover:bg-white/[0.06] hover:text-white"
          >
            {t("Konto", "Account")}
          </Link>
        </>
      ) : innlogget === false ? (
        <Link prefetch={false}
          href={`/logg-inn?neste=${encodeURIComponent(`/spill/${aktiv}`)}`}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-[#26282c] px-3.5 text-xs font-medium text-neutral-200 transition hover:border-white/30 hover:text-white"
        >
          <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("Logg inn", "Sign in")}</span>
        </Link>
      ) : null}
    </nav>
  )
}

/** Graceful logged-out prompt for social pages. */
export function LoggInnKort({
  neste,
  tittel,
  tittelEn,
  tekst,
  tekstEn,
}: {
  neste: string
  tittel: string
  tittelEn?: string
  tekst: string
  tekstEn?: string
}) {
  const t = useT()
  const qp = `?neste=${encodeURIComponent(neste)}`
  return (
    <section className="mx-auto w-full max-w-lg rounded-[28px] border border-white/[0.07] bg-[#26282c] p-6 text-center sm:p-8">
      <h2 className="text-xl font-semibold tracking-[-0.02em] text-neutral-50">{t(tittel, tittelEn ?? tittel)}</h2>
      <p className="mt-2 text-sm leading-6 text-neutral-400">{t(tekst, tekstEn ?? tekst)}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        <Link prefetch={false}
          href={`/logg-inn${qp}`}
          className="inline-flex h-11 items-center justify-center rounded-full bg-neutral-100 px-6 text-sm font-semibold text-[#18191b] transition hover:bg-white active:scale-[0.98]"
        >
          {t("Logg inn", "Sign in")}
        </Link>
        <Link prefetch={false}
          href={`/registrer${qp}`}
          className="inline-flex h-11 items-center justify-center rounded-full border border-white/15 px-6 text-sm font-medium text-neutral-200 transition hover:border-white/30 hover:bg-white/[0.06]"
        >
          {t("Lag konto", "Create account")}
        </Link>
      </div>
    </section>
  )
}

/** Reusable display-name editor (and friend-code preview) used on /konto, /spill/venner and /spill/ledertavle. */
export function VisningsnavnSkjema({
  profil,
  onLagret,
  tema = "mork",
  visKode = true,
}: {
  profil: ProfilInfo | null
  onLagret?: (p: ProfilInfo) => void
  tema?: "mork" | "lys" | "os"
  visKode?: boolean
}) {
  const t = useT()
  const sprak = useSprak()
  const [utkast, setUtkast] = useState<string | null>(null)
  const navn = utkast ?? profil?.visningsnavn ?? ""
  const [lagrer, setLagrer] = useState(false)
  const [melding, setMelding] = useState<string | null>(null)
  const [feil, setFeil] = useState<string | null>(null)
  const [kopiert, setKopiert] = useState(false)

  const lagre = async (e: React.FormEvent) => {
    e.preventDefault()
    setLagrer(true)
    setFeil(null)
    setMelding(null)
    try {
      const svar = await fetch("/spill/api/profil", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visningsnavn: navn }),
      })
      const data = (await svar.json().catch(() => ({}))) as { profil?: ProfilInfo; melding?: string; meldingEn?: string }
      if (!svar.ok || !data.profil) {
        setFeil(apiMelding(data, sprak) ?? t("Klarte ikke å lagre visningsnavnet.", "Could not save display name."))
        return
      }
      setUtkast(null)
      setMelding(t("Lagret!", "Saved!"))
      if (data.profil.visningsnavn) {
        window.dispatchEvent(new CustomEvent(VISNINGSNAVN_HENDELSE, { detail: data.profil.visningsnavn }))
      }
      // Mirror display name to duel lobby default if user hasn't set a custom duel name yet.
      try {
        if (data.profil.visningsnavn && !localStorage.getItem("stegern:duell:navn")) {
          localStorage.setItem("stegern:duell:navn", data.profil.visningsnavn)
        }
      } catch {
        // Ignore storage errors.
      }
      onLagret?.(data.profil)
    } catch {
      setFeil(t("Nettverksfeil. Prøv igjen.", "Network error. Please try again."))
    } finally {
      setLagrer(false)
    }
  }

  const kopierKode = async () => {
    if (!profil?.vennekode) return
    try {
      await navigator.clipboard.writeText(profil.vennekode)
      setKopiert(true)
      window.setTimeout(() => setKopiert(false), 1800)
    } catch {
      // Ignore clipboard failure.
    }
  }

  if (tema === "os") {
    // thodh98 controls for the account window.
    return (
      <div className="space-y-2.5 text-[12px] text-black">
        <form onSubmit={lagre} className="flex items-center gap-1.5">
          <input
            value={navn}
            onChange={(e) => {
              setUtkast(e.target.value)
              setMelding(null)
              setFeil(null)
            }}
            minLength={VISNINGSNAVN_MIN}
            maxLength={VISNINGSNAVN_MAKS}
            placeholder={t("Velg et visningsnavn (f.eks. Ola)", "Choose a display name (e.g. Alex)")}
            aria-label={t("Visningsnavn", "Display name")}
            className="os-felt h-[30px] min-w-0 flex-1 px-2 text-[14px] text-black outline-none placeholder:text-[#808080]"
          />
          <button
            type="submit"
            disabled={lagrer || navn.trim().length < VISNINGSNAVN_MIN}
            className="os-knapp h-[30px] shrink-0 px-3 text-[12px] font-bold text-black disabled:text-[#808080]"
          >
            {lagrer ? t("Lagrer…", "Saving…") : profil?.visningsnavn ? t("Oppdater", "Update") : t("Lagre", "Save")}
          </button>
        </form>
        {feil ? <p className="text-[#9f1239]">⚠️ {feil}</p> : null}
        {melding ? <p className="text-[#14532d]">✓ {melding}</p> : null}
        {visKode && profil?.vennekode ? (
          <div className="flex items-center gap-1.5">
            <span className="os-felt flex h-[30px] min-w-0 flex-1 items-center gap-2 px-2">
              <span className="text-[#444]">{t("Vennekode:", "Friend code:")}</span>
              <strong className="font-mono text-[14px] tracking-[0.2em]">{profil.vennekode}</strong>
            </span>
            <button type="button" onClick={kopierKode} className="os-knapp inline-flex h-[30px] shrink-0 items-center gap-1.5 px-3 text-[12px] text-black">
              {kopiert ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {kopiert ? t("Kopiert", "Copied") : t("Kopier", "Copy")}
            </button>
          </div>
        ) : null}
      </div>
    )
  }

  const lys = tema === "lys"
  return (
    <div className="space-y-3">
      <form onSubmit={lagre} className="flex flex-wrap items-center gap-2">
        <input
          value={navn}
          onChange={(e) => {
            setUtkast(e.target.value)
            setMelding(null)
            setFeil(null)
          }}
          minLength={VISNINGSNAVN_MIN}
          maxLength={VISNINGSNAVN_MAKS}
          placeholder={t("Velg et visningsnavn (f.eks. Ola)", "Choose a display name (e.g. Alex)")}
          aria-label={t("Visningsnavn", "Display name")}
          className={`h-10 min-w-0 flex-1 rounded-full border px-4 text-sm outline-none transition ${
            lys
              ? "border-neutral-300 bg-white text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900"
              : "border-white/15 bg-black/25 text-neutral-100 placeholder:text-neutral-500 focus:border-white/40"
          }`}
        />
        <button
          type="submit"
          disabled={lagrer || navn.trim().length < VISNINGSNAVN_MIN}
          className={`inline-flex h-10 items-center justify-center rounded-full px-5 text-sm font-semibold transition disabled:opacity-45 ${
            lys ? "bg-neutral-900 text-white hover:bg-neutral-800" : "bg-neutral-100 text-[#18191b] hover:bg-white"
          }`}
        >
          {lagrer ? t("Lagrer…", "Saving…") : profil?.visningsnavn ? t("Oppdater", "Update") : t("Lagre navn", "Save name")}
        </button>
      </form>
      {feil ? <p className={`text-xs ${lys ? "text-rose-600" : "text-rose-400"}`}>{feil}</p> : null}
      {melding ? <p className={`text-xs ${lys ? "text-emerald-700" : "text-emerald-400"}`}>{melding}</p> : null}
      {visKode && profil?.vennekode ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
            lys ? "border-neutral-200 bg-neutral-50 text-neutral-700" : "border-white/10 bg-black/20 text-neutral-300"
          }`}
        >
          <span>
            {t("Din vennekode:", "Your friend code:")}{" "}
            <strong className={`font-mono text-sm tracking-widest ${lys ? "text-neutral-950" : "text-white"}`}>
              {profil.vennekode}
            </strong>
          </span>
          <button
            type="button"
            onClick={kopierKode}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-medium transition ${
              lys ? "bg-neutral-200 text-neutral-900 hover:bg-neutral-300" : "bg-white/10 text-neutral-100 hover:bg-white/15"
            }`}
          >
            {kopiert ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {kopiert ? t("Kopiert", "Copied") : t("Kopier kode", "Copy code")}
          </button>
        </div>
      ) : null}
    </div>
  )
}
