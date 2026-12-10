import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { rutSpill } from "@/features/spill/lib/ruting";
import { INNLOGGET_HINT, innloggetHintValg } from "@/lib/innlogget-hint";
import { authCookieOptions, hasAuthCookie, supabaseConfig } from "@/lib/supabase/config";

/** Keeps the readable sign-in hint (lib/innlogget-hint.ts) in step with the session cookie. Only touches it when it is wrong. */
function settHint(response: NextResponse, harSesjon: boolean, harHint: boolean) {
  if (harSesjon && !harHint) response.cookies.set(INNLOGGET_HINT, "1", innloggetHintValg);
  else if (!harSesjon && harHint) response.cookies.set(INNLOGGET_HINT, "", { ...innloggetHintValg, maxAge: 0 });
  return response;
}

export async function proxy(request: NextRequest) {
  const requestCookies = request.cookies.getAll();
  const harSesjon = hasAuthCookie(requestCookies);
  const harHint = request.cookies.has(INNLOGGET_HINT);

  const spill = rutSpill(request.nextUrl.pathname, request.nextUrl.searchParams.get("dato"));
  if (spill) {
    // Daily games: pick the date here, per request, and serve that day's cached page. No auth and no
    // Cache-Control from Proxy, so the page keeps its own (public, cacheable) headers.
    if (spill.type === "redirect") return settHint(NextResponse.redirect(new URL(spill.sti, request.url)), harSesjon, harHint);
    // Other query parameters (such as the router's _rsc) go along unchanged.
    const url = request.nextUrl.clone();
    url.pathname = spill.sti;
    url.searchParams.delete("dato");
    return settHint(NextResponse.rewrite(url), harSesjon, harHint);
  }

  let response = NextResponse.next({ request });
  if (harSesjon) {
    const { url, key } = supabaseConfig();
    const supabase = createServerClient(url, key, {
      cookieOptions: authCookieOptions,
      cookies: {
        getAll: () => requestCookies,
        setAll(values, headers) {
          values.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          values.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
        },
      },
    });
    // Refreshes an expired session and checks the signature locally, without a round trip to Supabase Auth.
    await supabase.auth.getClaims();
  }
  // Authentication is checked again at each data access, never just in Proxy.
  response.headers.set("Cache-Control", "private, no-store");
  return settHint(response, hasAuthCookie(request.cookies.getAll()), harHint);
}

// Proxy is itself a function call on Vercel, so it runs only where it has a job: the daily games (date rewrite) and
// the server-rendered account pages (session refresh before a Server Component, which cannot write cookies, reads it).
// API routes are left out on purpose: they read the session through lib/supabase/server.ts, and a Route Handler
// writes a refreshed session cookie itself. So are the static social pages (/spill/historikk and its tabs), which
// read the sign-in hint in the browser and do the rest through those API routes.
export const config = {
  matcher: [
    "/konto",
    "/logg-inn",
    "/registrer",
    "/auth/:path*",
    "/api/auth/:path*",
    "/spill/moggern",
    "/spill/moggern/:path*",
    "/spill/api/moggern/ice",
    // The daily games (features/spill/lib/spill.ts; a test keeps the two lists in step), with or without a date segment.
    "/spill/:spill(mer-eller-mindre|anelseslos|stavebien|sanglos|omriss|canvas|soket|emovi|rusle|tilkoblinger|havet|heksagonal-jakt|67-stegern|gjettelos|stigen)/:dag?",
  ],
};
