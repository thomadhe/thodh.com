import type { ReactNode } from "react"
import { SpillSosialSkall } from "@/features/spill/components/spill-sosial-ramme"

// The four social pages are static: who is reading, and their data, are settled in the browser. The shell (title,
// tabs and badges) stays mounted while the reader moves between them.
export default function Layout({ children }: { children: ReactNode }) {
  return <SpillSosialSkall>{children}</SpillSosialSkall>
}
