import type { Viewport } from "next";
import { AuthForm } from "@/components/auth-form";
import { OsSide } from "@/components/os-side";
import { safeNext } from "@/lib/auth/validation";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export const metadata = { title: "Logg inn" };
export const viewport: Viewport = { themeColor: "#14134a" };
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = safeNext(params.neste);
  const client = await createClient();
  // Proxy has just refreshed the session; a local signature check is enough to know a reader is signed in.
  const { data } = await client.auth.getClaims();
  if (data?.claims?.sub) redirect(next);
  return (
    <OsSide>
      <AuthForm next={next} linkError={!!params.feil} />
    </OsSide>
  );
}
