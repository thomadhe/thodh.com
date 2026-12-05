import { z } from "zod";
import { duellSpill, quizer, spill, videoSpill } from "@/features/spill/lib/spill";

export const authInput = z.object({
  action: z.enum(["login", "signup", "magic"]),
  email: z.string().trim().email().max(254).transform((s) => s.toLowerCase()),
  password: z.string().max(1024).optional(),
  next: z.string().optional(),
}).strict();

/** Where a visitor lands after signing in when no (valid) destination was asked for. */
export const STANDARD_NESTE = "/";

// The game pages under /spill/<id>: every daily game, quiz, duel game and video game, plus the social pages.
const spillSider = new Set<string>([
  ...spill.map((s) => s.id),
  ...quizer.map((s) => s.id),
  ...duellSpill.map((s) => s.id),
  ...videoSpill.map((s) => s.id),
  "historikk",
  "ledertavle",
  "venner",
  "dueller",
]);
const dagligeSpill = new Set<string>(spill.map((s) => s.id));
// Up to two plain segments after the game id, such as /spill/gjettelos/duell/<kode> or /spill/poker/<kode>.
const spillSti = /^\/spill\/([a-z0-9-]{1,40})((?:\/[A-Za-z0-9-]{1,40}){0,2})$/;
// Moggern rooms keep their stricter shape: exactly four consonants and nothing after them.
const moggernRom = /^\/[BCDFGHJKLMNPQRSTVWXZ]{4}$/;
const venneInvitasjon = /^\?kode=[BCDFGHJKLMNPQRSTVWXZ23456789]{6}$/;
const ligaInvitasjon = /^\?liga=[BCDFGHJKLMNPQRSTVWXZ23456789]{6}$/;
const datoValg = /^\?dato=\d{4}-\d{2}-\d{2}$/;
// Sjakk for 2 and Sjakk for 1 with their sections (/sjakk/apninger is the old address, still in links; it redirects).
const sjakkSti = /^\/sjakk(?:-for-1)?(?:\/[a-z0-9-]{1,40}){0,2}$/;

function gyldigSpillSti(sti: string, sok: string): boolean {
  const treff = spillSti.exec(sti);
  if (!treff || !spillSider.has(treff[1])) return false;
  const [, id, rest] = treff;
  if (id === "moggern" && rest && !moggernRom.test(rest)) return false;
  if (!sok) return true;
  if (id === "venner" && !rest) return venneInvitasjon.test(sok);
  if (id === "ledertavle" && !rest) return ligaInvitasjon.test(sok);
  return dagligeSpill.has(id) && !rest && datoValg.test(sok);
}

/**
 * The page to go to after signing in. Only known pages on this site are allowed, so the value can never become an
 * open redirect (no other hosts, no protocol-relative "//", no backslashes or encoded characters).
 */
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || value.length > 200) return STANDARD_NESTE;
  const q = value.indexOf("?");
  const sti = q === -1 ? value : value.slice(0, q);
  const sok = q === -1 ? "" : value.slice(q);
  if (sti === "/" && !sok) return value;
  if (sti === "/konto" && !sok) return value;
  if (sti === "/spill" && !sok) return value;
  if (sjakkSti.test(sti) && !sok) return value;
  if (gyldigSpillSti(sti, sok)) return value;
  return STANDARD_NESTE;
}

export function sameOrigin(request: Request): boolean {
  return request.headers.get("origin") === new URL(request.url).origin;
}

export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new Error("content-type");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty-body");
  let total = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); throw new Error("too-large"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function authError(code?: string): string {
  if (code === "invalid_credentials") return "Feil e-post eller passord.";
  if (code === "email_not_confirmed") return "Bekreft e-posten din først. Sjekk innboksen og søppelpost.";
  if (code === "user_already_exists") return "Det finnes allerede en konto med denne e-posten. Logg inn med den i stedet.";
  if (code?.includes("rate_limit")) return "For mange forsøk akkurat nå. Vent litt og prøv igjen.";
  if (code === "weak_password") return "Velg et sterkere passord med minst 8 tegn.";
  return "Kunne ikke fullføre innloggingen. Prøv igjen, eller be om en innloggingslenke.";
}
