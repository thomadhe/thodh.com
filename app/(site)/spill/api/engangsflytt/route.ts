// TEMPORARY (18.12.2026): moves Alvis' six results from 17.12 to her other account (Alvisforreal). Signs exactly these
// rows for the new user, and only after the stored signatures for the old user check out. Takes no input. Removed
// again as soon as the rows are moved.
import { signerResultatRad, verifiserResultatRad } from "@/features/spill/lib/server/resultat-signatur"

export const dynamic = "force-dynamic"

const FRA = "c0d2e5e6-102e-41a3-841f-3abb8aa71ff6"
const TIL = "c6220ff6-e7b4-4dfd-a45d-b3be67e59a82"
type Status = "vunnet" | "tapt" | "ferdig"
const RADER: [string, string, Status, number | null, number | null, number, number | null, string][] = [
  ["gjettelos", "2026-12-17", "ferdig", 467.5, 5, 0, null, "VbcpnuU6xTu4cuWO1afuSrn-Sku8Pq9iwjaPKOzL-mA"],
  ["stigen", "2026-12-17", "ferdig", 10, 11, 2, null, "iuMreoaSAbpf5rLjo8rksqS99_EGndkXI19R3WPvcjw"],
  ["anelseslos", "2026-12-17", "vunnet", 63, 63, 0, 272, "sHdG-ymfcttpt2KOJ6iO15HRwD0nGRkEaH9EmLkCCGo"],
  ["mer-eller-mindre", "2026-12-17", "ferdig", 22, 25, 0, null, "RS773tZr_yMjYM4DQEA_kamDjOirs1qGT7faMnOpe1g"],
  ["omriss", "2026-12-17", "vunnet", 6, 1, 0, 1, "Yhr0o6bpyCg2FnJBrYKsegC_bOgtl6UnhEVtYMVxDYM"],
  ["67-stegern", "2026-12-17", "vunnet", 52, 7, 0, null, "BinWLFuxeQn08fo0abyMz7QFl0ZbVr8ODjF02SMtbn0"],
]

export async function GET() {
  const ut = []
  for (const [spillId, dato, status, poeng, forsok, hintAntall, tidSek, gammel] of RADER) {
    const rad = { spillId, dato, status, poeng, forsok, hintAntall, tidSek }
    if (!verifiserResultatRad({ ...rad, userId: FRA }, gammel)) {
      return Response.json({ ok: false, spillId }, { status: 409, headers: { "Cache-Control": "no-store" } })
    }
    ut.push({ spillId, dato, signatur: signerResultatRad({ ...rad, userId: TIL }) })
  }
  return Response.json({ ok: true, rader: ut }, { headers: { "Cache-Control": "no-store" } })
}
