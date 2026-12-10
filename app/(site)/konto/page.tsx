import type { Viewport } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { AccountActions } from "@/components/account-actions";
import { OsSide } from "@/components/os-side";
import { Tekst } from "@/components/sprak-knapp";
import { KontoSpillProfil } from "@/features/spill/components/konto-spill-profil";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kontoen din" };
export const viewport: Viewport = { themeColor: "#14134a" };
export default async function AccountPage() {
  const client = await createClient();
  // Proxy has just refreshed the session; the claims are checked locally (no round trip to Supabase Auth).
  const { data } = await client.auth.getClaims();
  const user = data?.claims?.sub ? { email: data.claims.email } : null;
  if (!user) redirect("/logg-inn?neste=/konto");
  return (
    <OsSide bred>
      <section className="os-ut os-apne w-full p-[3px]" aria-labelledby="konto-tittel">
        <div className="os-tittellinje flex h-7 items-center gap-1.5 pr-1 pl-2 text-[12px] font-bold" data-aktiv="true">
          <span aria-hidden="true">👤</span>
          <h1 id="konto-tittel" className="flex-1 truncate"><Tekst no="Kontoen din" en="Your account" /></h1>
          <Link href="/" className="os-knapp flex h-[18px] w-5 items-center justify-center p-0 text-[11px] leading-none font-bold text-black">
            {/* Visually hidden label instead of aria-label, so it can follow the reader's language. */}
            <span aria-hidden="true">✕</span>
            <span className="sr-only"><Tekst no="Lukk" en="Close" /></span>
          </Link>
        </div>
        <div className="px-3 pt-3 pb-3 text-[12px] text-black sm:px-4">
          <p className="font-bold break-all">{user.email}</p>
          <p className="mt-1.5 leading-snug text-[#444]">
            <Tekst
              no="Spillresultatene dine tilhører bare deg og følger kontoen."
              en="Your game results belong only to you and follow your account."
            />
          </p>
          <KontoSpillProfil />
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <Link href="/" className="os-knapp inline-flex h-[30px] items-center px-3 font-bold text-black">
              <Tekst no="Til dagens spill" en="To today's games" />
            </Link>
          </div>
          <div className="mt-3 flex justify-end border-t border-[#808080] pt-3 shadow-[inset_0_1px_#fff]">
            <AccountActions />
          </div>
        </div>
      </section>
    </OsSide>
  );
}
