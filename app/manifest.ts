import type { MetadataRoute } from "next"

// Lets thodh.com be installed from the browser (Android/Chrome/Edge: "Install app"; iPhone: Share → Add to Home Screen).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "thodh.com",
    short_name: "thodh",
    description: "Daglige spill og små apper.",
    lang: "nb",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#14134a",
    theme_color: "#18191b",
    icons: [
      { src: "/app/ikon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/ikon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/ikon-maskerbar-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
