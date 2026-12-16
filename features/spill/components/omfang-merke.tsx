import { Globe, MapPin, User } from "lucide-react"
import type { Sprak } from "@/lib/sprak"
import { omfangTekst, type Omfang } from "../lib/gjettelos"

const IKON = { verden: Globe, norge: MapPin, person: User } as const

/** Says whose number the question is about (the world, Norway, one person), on the few questions that need it. */
export function OmfangMerke({ omfang, sprak, className = "" }: { omfang?: Omfang; sprak: Sprak; className?: string }) {
  if (!omfang) return null
  const Ikon = IKON[omfang]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] leading-none font-medium ${className}`}>
      <Ikon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {omfangTekst(omfang, sprak)}
    </span>
  )
}
