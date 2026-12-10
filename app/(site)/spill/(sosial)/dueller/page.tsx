import type { Metadata } from "next"
import { SpillDueller } from "@/features/spill/components/spill-dueller"
import { supabaseConfig } from "@/lib/supabase/config"

export const metadata: Metadata = {
  title: "Dueller · thodh.com",
  description: "Utfordre venner i Moggern, 6/7-Stegern, Gjetteløs og Sjakk for 2 — med romkode eller direkte invitasjon.",
  robots: { index: false },
}

export default function Page() {
  const { url, key } = supabaseConfig()
  return <SpillDueller supabaseUrl={url} supabaseNokkel={key} />
}
