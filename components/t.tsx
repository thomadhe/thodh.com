"use client"

import type { ReactNode } from "react"
import { useT } from "@/lib/sprak"

/**
 * Text in the reader's language, for server components (pages) that cannot call useT:
 * `<T no="Tastatur: 1 og 2" en="Keyboard: 1 and 2" />`. Renders Norwegian on the server and in the first paint.
 */
export function T({ no, en }: { no: ReactNode; en: ReactNode }) {
  const t = useT()
  return <>{t(no, en)}</>
}
