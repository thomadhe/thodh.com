import "server-only"

import { iDagOslo } from "@/features/spill/lib/dag"
import { KLOKKESLINGRING_MS, lesDagSegment } from "@/features/spill/lib/ruting"
import { dagForSide } from "@/features/spill/lib/server/side"
import type { SpillId } from "@/features/spill/lib/spill"

/**
 * The date for a per-date game page. In-app navigation reaches these pages without Proxy (through /spill/d/, see
 * next.config.ts), so anyone can ask for a day that has not come yet. That must not be answered with a 404: a 404
 * here is cached like the page, and would stay in place of the real puzzle once the day comes. A thrown error is
 * never cached, and shows nothing of the day. Invalid days and days before the game started stay a (harmless) 404.
 */
export function dagForSpillside(id: SpillId, segment: string) {
  const dag = lesDagSegment(segment)
  if (dag && dag.dato > iDagOslo(new Date(Date.now() + KLOKKESLINGRING_MS))) throw new Error("Denne dagen er ikke kommet ennå.")
  return dagForSide(id, segment)
}
