import type { Metadata } from "next"
import { SpillVenner } from "@/features/spill/components/spill-venner"
import { supabaseConfig } from "@/lib/supabase/config"

export const metadata: Metadata = {
  title: "Venner · Daglige spill",
  description: "Legg til venner med vennekode, sammenlign resultater og utfordre til duell.",
  robots: { index: false },
}

export default function Page() {
  const { url, key } = supabaseConfig()
  return <SpillVenner supabaseUrl={url} supabaseNokkel={key} />
}
