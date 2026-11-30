"use client";
import { useEffect, useState } from "react";
import { signOut } from "@/lib/auth/client";
import { useT } from "@/lib/sprak";

export function AccountActions() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const reload = () => window.location.reload();
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("thodh-account") : null;
    if (channel) channel.onmessage = reload;
    const pageShow = (event: PageTransitionEvent) => { if (event.persisted) reload(); };
    window.addEventListener("pageshow", pageShow);
    return () => { channel?.close(); window.removeEventListener("pageshow", pageShow); };
  }, []);
  return (
    <div>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await signOut();
          } catch {
            setError(t("Kunne ikke logge ut. Prøv igjen.", "Could not sign out. Please try again."));
            setBusy(false);
          }
        }}
        className="os-knapp h-[28px] px-3 text-[12px] text-black disabled:text-[#808080]"
      >
        {busy ? t("Logger ut…", "Signing out…") : t("Logg ut av thodh.com", "Sign out of thodh.com")}
      </button>
      {error && <p role="alert" className="mt-2 text-[12px] text-[#9f1239]">{error}</p>}
    </div>
  );
}
