import type { Viewport } from "next";
import { AuthForm } from "@/components/auth-form";
import { OsSide } from "@/components/os-side";
import { safeNext } from "@/lib/auth/validation";

export const metadata = { title: "Opprett konto" };
export const viewport: Viewport = { themeColor: "#14134a" };
export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return (
    <OsSide>
      <AuthForm signup next={safeNext(params.neste)} />
    </OsSide>
  );
}
