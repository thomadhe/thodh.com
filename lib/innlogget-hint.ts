// A readable hint that this browser has a sign-in cookie. The real session cookie is httpOnly, so without this the
// page must ask the server (one function call each time) just to learn that a guest is a guest. The hint is not a
// secret and grants nothing: every API route still checks the session itself. Its only use is to let guests skip
// requests that would end in 401 anyway.
//
// Kept in step with the session cookie by Proxy (on every daily game and account page), by login, by the
// sign-in link callback and by logout. Absent means "no session cookie when Proxy last looked".

export const INNLOGGET_HINT = "thodh-inn"

export const innloggetHintValg = {
  path: "/",
  sameSite: "lax" as const,
  httpOnly: false,
  // As long as the session cookie itself may live (Supabase uses 400 days).
  maxAge: 400 * 24 * 60 * 60,
  secure: process.env.NODE_ENV === "production" && process.env.VERCEL === "1",
}

/** In the browser: false only when this browser certainly has no session cookie (a guest). */
export function kanVaereInnlogget(): boolean {
  if (typeof document === "undefined") return true
  try {
    // Only the value the server and the one-off check set. An emptied cookie (logout, or an expired hint the
    // social menu cleared) means a guest.
    return document.cookie.split(";").some((c) => c.trim() === `${INNLOGGET_HINT}=1`)
  } catch {
    return true
  }
}
