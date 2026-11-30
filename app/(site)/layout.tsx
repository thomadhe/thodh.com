import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SprakSynk } from "@/components/sprak-knapp";
import "./globals.css";

// Only Latin is preloaded; the other subsets stay in the CSS and are fetched when a page needs them.
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://thodh.com"),
  title: {
    default: "Thomas — thodh.com",
    template: "%s — thodh.com",
  },
  description:
    "Student. Boler. Vibekoder.",
  // Installed on an iPhone home screen it opens full screen, named "thodh".
  appleWebApp: { capable: true, title: "thodh", statusBarStyle: "black" },
};

// Matches the dark game pages; the desktop and the sign-in pages set their own dusk colour.
export const viewport: Viewport = { themeColor: "#18191b" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="nb"
      // The December script on the front page sets data-jul before React hydrates.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background font-sans text-foreground">
        <SprakSynk />
        {children}
        {/* Cookie-free visitor counts (Vercel Web Analytics), to see how many play each day. */}
        <Analytics />
      </body>
    </html>
  );
}
