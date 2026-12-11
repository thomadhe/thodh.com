"use client";

/**
 * Forgets the daily games' session tokens issued to a signed-in account (`spill-okt:*` with `u`). Another account
 * signing in on this browser would otherwise carry them into its own session, which then no longer counts. The same
 * account loses nothing: its stored session row holds the same state, and the server reads it when no token is sent.
 * Tokens from play while signed out stay, so a game begun before signing in goes on as before.
 */
export function forgetAccountGameSessions(storage: Pick<Storage, "length" | "key" | "getItem" | "removeItem">) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith("spill-okt:")) keys.push(key);
  }
  for (const key of keys) {
    try {
      const token = JSON.parse(storage.getItem(key) ?? "null") as { j?: unknown } | null;
      const payload = typeof token?.j === "string" ? (JSON.parse(token.j) as { u?: unknown }) : null;
      if (payload && typeof payload.u === "string") storage.removeItem(key);
    } catch {
      storage.removeItem(key);
    }
  }
}

export function announceAccountChange() {
  // The game pages remember "not signed in" for a few minutes to skip a request; a sign-in or out clears it.
  try {
    sessionStorage.removeItem("spill-gjest");
    // Results played while signed out go to the next account that signs in, so this browser's results are sent
    // again; those it already saved to an account carry that account (`spill-eier-v1`), and the server skips them.
    localStorage.removeItem("spill-synket-v3");
    forgetAccountGameSessions(localStorage);
  } catch {
    // Storage unavailable: nothing was remembered.
  }
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel("thodh-account");
    channel.postMessage("changed");
    channel.close();
  }
}

export async function signOut() {
  const response = await fetch("/auth/logg-ut", { method: "POST" });
  if (!response.ok) throw new Error("Kunne ikke logge ut. Prøv igjen.");
  announceAccountChange();
  window.location.replace("/logg-inn");
}
