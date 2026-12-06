import type { NextConfig } from "next";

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
    ];
  },
  async rewrites() {
    return [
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
