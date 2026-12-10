"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { announceAccountChange } from "@/lib/auth/client";
import { useT } from "@/lib/sprak";

const ingenEndring = () => () => {};
const nesteFraAdressen = () => new URLSearchParams(window.location.search).get("neste") ?? "/";

/**
 * `next` comes checked from a server-rendered page. Without it (the static sign-up page) the form takes ?neste= as it
 * is: /api/auth runs it through safeNext before anyone is sent there, and the sign-in page checks it again.
 */
export function AuthForm({ signup = false, next: gitt, linkError = false }: { signup?: boolean; next?: string; linkError?: boolean }) {
  const t = useT();
  const fraAdressen = useSyncExternalStore(ingenEndring, nesteFraAdressen, () => "/");
  const next = gitt ?? fraAdressen;
  const [magic, setMagic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showLinkError, setShowLinkError] = useState(linkError);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true); setError(""); setShowLinkError(false); setMessage("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: signup ? "signup" : magic ? "magic" : "login", email: fields.get("email"), ...(magic ? {} : { password: fields.get("password") }), next }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t("Prøv igjen om litt.", "Please try again in a moment."));
      if (data.signedIn) {
        announceAccountChange();
        window.location.assign(data.next);
      } else { setMessage(data.message); }
    } catch (error) { setError(error instanceof Error ? error.message : t("Kunne ikke koble til. Prøv igjen.", "Could not connect. Please try again.")); }
    finally { setBusy(false); }
  }

  const displayedError =
    error ||
    (showLinkError
      ? t(
          "Lenken er utløpt eller åpnet i en annen nettleser. Be om en ny lenke her.",
          "This link has expired or was opened in another browser. Request a new link here.",
        )
      : "");

  const inputClass = "os-felt mt-1 block w-full px-2 py-1.5 text-[14px] text-black outline-none";
  const tittel = signup
    ? t("Opprett konto", "Create account")
    : magic
      ? t("Få en innloggingslenke", "Get a sign-in link")
      : t("Logg på thodh", "Sign in to thodh");
  return (
    <section className="os-ut os-apne w-full p-[3px]" aria-labelledby="auth-tittel">
      <div className="os-tittellinje flex h-7 items-center gap-1.5 pr-1 pl-2 text-[12px] font-bold" data-aktiv="true">
        <span aria-hidden="true">{signup ? "📝" : "🔑"}</span>
        <h1 id="auth-tittel" className="flex-1 truncate">{tittel}</h1>
        <Link href="/" aria-label={t("Lukk", "Close")} className="os-knapp flex h-[18px] w-5 items-center justify-center p-0 text-[11px] leading-none font-bold text-black">
          ✕
        </Link>
      </div>
      <div className="px-3 pt-3 pb-2.5 text-[12px] text-black sm:px-4">
        <div className="flex gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny local icon */}
          <img src="/app/ikon-192.png" alt="" width={36} height={36} className="mt-0.5 h-9 w-9 shrink-0 rounded-[7px]" />
          <p className="leading-snug text-[#333]">
            {t(
              "Én konto for alle spillene på thodh. Spillresultatene dine er private og følger kontoen.",
              "One account for every game on thodh. Your game results stay private and follow your account.",
            )}
          </p>
        </div>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block">{t("E-post:", "Email:")}<input className={inputClass} name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          {!magic && (
            <label className="block">
              {t("Passord:", "Password:")}
              <input className={inputClass} name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 8 : 1} maxLength={1024} />
              {signup && (
                <span className="mt-1 block text-[11px] text-[#555]">
                  {t("Minst 8 tegn.", "At least 8 characters.")}
                </span>
              )}
            </label>
          )}
          {displayedError && (
            <p role="alert" className="os-inn flex gap-2 bg-white p-2 text-[#9f1239]">
              <span aria-hidden="true">⚠️</span>
              {displayedError}
            </p>
          )}
          {message && (
            <p role="status" className="os-inn flex gap-2 bg-white p-2 text-[#14532d]">
              <span aria-hidden="true">✉️</span>
              <span>{message} {t("Åpne lenken i denne nettleseren.", "Open the link in this browser.")}</span>
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {!signup ? (
              <button type="button" onClick={() => { setMagic(!magic); setMessage(""); setError(""); setShowLinkError(false); }} className="text-left text-[12px] text-[#000080] underline">
                {magic ? t("Bruk passord i stedet", "Use password instead") : t("Glemt passord?", "Forgot password?")}
              </button>
            ) : <span />}
            <span className="ml-auto flex gap-1.5">
              <Link href="/" className="os-knapp inline-flex h-[28px] min-w-[76px] items-center justify-center px-3 text-[12px] text-black">
                {t("Avbryt", "Cancel")}
              </Link>
              <button disabled={busy} className="os-knapp h-[28px] min-w-[76px] px-3 text-[12px] font-bold text-black disabled:text-[#808080]">
                {busy
                  ? t("Vent…", "Wait…")
                  : signup
                    ? t("Opprett", "Create")
                    : magic
                      ? t("Send lenke", "Send link")
                      : "OK"}
              </button>
            </span>
          </div>
        </form>
        <p className="mt-4 border-t border-[#808080] pt-2.5 shadow-[inset_0_1px_#fff]">
          {signup ? t("Har du allerede konto? ", "Already have an account? ") : t("Første gang her? ", "New here? ")}
          <Link prefetch={false} href={`${signup ? "/logg-inn" : "/registrer"}?neste=${encodeURIComponent(next)}`} className="font-bold text-[#000080] underline">
            {signup ? t("Logg inn", "Sign in") : t("Opprett konto", "Create account")}
          </Link>
        </p>
      </div>
    </section>
  );
}
