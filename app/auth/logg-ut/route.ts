import { cookies } from "next/headers";
import { INNLOGGET_HINT, innloggetHintValg } from "@/lib/innlogget-hint";
import { createClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/auth/validation";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!sameOrigin(request)) return Response.json({ error: "Ugyldig forespørsel." }, { status: 403, headers });
  const supabase = await createClient();
  // Only revoke this session, not the account's sessions on other devices.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return Response.json({ error: "Kunne ikke logge ut. Prøv igjen." }, { status: 503, headers });
  (await cookies()).set(INNLOGGET_HINT, "", { ...innloggetHintValg, maxAge: 0 });
  return Response.json({ ok: true }, { headers });
}
