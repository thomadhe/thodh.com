import type { Viewport } from "next";
import { AuthForm } from "@/components/auth-form";
import { OsSide } from "@/components/os-side";

export const metadata = { title: "Opprett konto" };
export const viewport: Viewport = { themeColor: "#14134a" };
// Static: the form reads ?neste= in the browser, and /api/auth checks it (safeNext) before anyone is sent there.
export default function RegisterPage() {
  return (
    <OsSide>
      <AuthForm signup />
    </OsSide>
  );
}
