import type { Viewport } from "next"
import { Skrivebord } from "@/components/skrivebord/skrivebord"
import { JUL_SKRIPT } from "@/features/spill/lib/jul"

// The top of the dusk sky, so the phone's status bar blends into the desktop.
export const viewport: Viewport = { themeColor: "#14134a" }

export default function Home() {
  return (
    <>
      {/* December decorations are chosen before the first paint. */}
      <script dangerouslySetInnerHTML={{ __html: JUL_SKRIPT }} />
      <Skrivebord />
    </>
  )
}
