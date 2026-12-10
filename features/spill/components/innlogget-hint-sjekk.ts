import { INNLOGGET_HINT, innloggetHintValg, kanVaereInnlogget } from "@/lib/innlogget-hint"

// The readable sign-in hint (lib/innlogget-hint.ts) decides whether results are uploaded and the account is asked at
// all. It was introduced on 10.12.2026 and is set at login and by Proxy. A session from before that only got it once
// Proxy saw a request, and in-app navigation to the daily games no longer goes through Proxy. So a browser that has
// played here before but has no hint asks the account once whether it is signed in, and sets the hint if it is.
// New browsers (no saved games) and browsers that already asked skip it: no request for ordinary guests.

const SJEKKET = "thodh-inn-sjekket"

function harSpiltHer() {
  for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i)?.startsWith("spill:")) return true
  return false
}

export function sjekkInnloggetHintEnGang() {
  try {
    if (kanVaereInnlogget() || localStorage.getItem(SJEKKET) || !harSpiltHer()) return
  } catch {
    return
  }
  void fetch("/spill/api/profil", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { innlogget?: boolean } | null) => {
      if (!d) return
      try {
        localStorage.setItem(SJEKKET, "1")
      } catch {
        // Asked again next time.
      }
      if (!d.innlogget) return
      const sikker = location.protocol === "https:" ? "; secure" : ""
      document.cookie = `${INNLOGGET_HINT}=1; path=/; max-age=${innloggetHintValg.maxAge}; samesite=lax${sikker}`
    })
    .catch(() => undefined)
}
