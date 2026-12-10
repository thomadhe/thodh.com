import type { NextConfig } from "next";
// JSON, so plain Node (tests/sjakk-for-1.test.mjs) can load this file too.
import dagsspillUtenProxy from "./features/spill/components/dagsspill-uten-proxy.json" with { type: "json" };

const nextConfig: NextConfig = {
  // Sjakk for 1 shows the sections from public/sjakk under its own addresses. Their files stay where they are, so
  // imports, data, the Stockfish worker and /sjakk/api/apninger are the same at both. A hash survives the redirect.
  async redirects() {
    return [
      { source: "/sjakk/oppgaver", destination: "/sjakk-for-1/oppgaver", permanent: true },
      { source: "/sjakk/apninger", destination: "/sjakk-for-1/apninger", permanent: true },
      // Otsjoba (the language app) is gone; old links and bookmarks land on the desktop.
      { source: "/otsjoba", destination: "/", permanent: true },
      { source: "/otsjoba/:path*", destination: "/", permanent: true },
      // Stigen was called Millionærn on its launch day.
      { source: "/spill/millionaern", destination: "/spill/stigen", permanent: true },
      { source: "/spill/millionaern/:path*", destination: "/spill/stigen", permanent: true },
      // A browser without the sign-in hint (lib/innlogget-hint.ts) has no session to show: straight to sign-in, without
      // Proxy and a render. A session from before the hint passes through /logg-inn, whose Proxy sets the hint and
      // whose page sends it back here.
      {
        source: "/konto",
        missing: [{ type: "cookie", key: "thodh-inn" }],
        destination: "/logg-inn?neste=/konto",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      // In-app navigation to a daily game asks for its per-date page here, past Proxy's matcher, so the page comes
      // straight from the CDN with no function call. The browser picks the day by the server's clock
      // (features/spill/components/dagsspill-adresse.ts); the page refuses days that have not come (dag-for-side.ts).
      // Only day-shaped segments: anything else would render (and be cached) once per made-up address.
      {
        source: `/spill/d/:spill(${dagsspillUtenProxy.join("|")})/:dag(i-dag-[0-9]{4}-[01][0-9]-[0-3][0-9]|[0-9]{4}-[01][0-9]-[0-3][0-9])`,
        destination: "/spill/:spill/:dag",
      },
      { source: "/sjakk", destination: "/sjakk/index.html" },
      { source: "/sjakk-for-1", destination: "/sjakk-for-1/index.html" },
      { source: "/sjakk-for-1/oppgaver", destination: "/sjakk/oppgaver/index.html" },
      { source: "/sjakk-for-1/apninger", destination: "/sjakk/apninger/index.html" },
    ];
  },
  async headers() {
    // One policy for every page. App Router soft navigation (<Link> from / or /spill to /spill/moggern) keeps the
    // first document's Permissions-Policy, so an empty site-wide camera allowlist would silently block getUserMedia in Moggern.
    // camera=(self) lets only thodh.com itself ask (never third-party iframes). The microphone is likewise limited to
    // thodh.com itself: Moggern's optional voice chat needs it, so microphone=() would break that.
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self)" },
          // Only thodh.com may frame its pages (clickjacking); the site's own iframes keep working.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // Anelsesløs reads its word vectors from disk at runtime.
  outputFileTracingIncludes: {
    "/spill/api/anelseslos": ["./features/spill/data/anelseslos/**/*"],
  },
};

export default nextConfig;
