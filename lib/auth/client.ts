"use client";

export function announceAccountChange() {
  // The game pages remember "not signed in" for a few minutes to skip a request; a sign-in or out clears it.
  try {
    sessionStorage.removeItem("spill-gjest");
    // Results already sent belong to the previous account; the next one should get them too.
    localStorage.removeItem("spill-synket-v3");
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
