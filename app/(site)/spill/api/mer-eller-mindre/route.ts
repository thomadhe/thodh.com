import { z } from "zod"
import { kanSpilles } from "@/features/spill/lib/dag"
import { dagensMerEllerMindre, KATEGORIER_PER_DAG, RUNDER_PER_KATEGORI } from "@/features/spill/lib/mer-eller-mindre"
import { fullforServerSpill, spillTrekk } from "@/features/spill/lib/server/okt-lagring"

const TOTALT = KATEGORIER_PER_DAG * RUNDER_PER_KATEGORI
const oktSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()

const foresporsel = z.object({
  dato: z.string(),
  nr: z.number().int().min(0).max(TOTALT - 1),
  valg: z.union([z.literal(0), z.literal(1)]),
  okt: oktSkjema,
})

function lesSvarKart(v: unknown): Record<string, 0 | 1> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {}
  const ut: Record<string, 0 | 1> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (val === 0 || val === 1) ut[k] = val
  }
  return ut
}

export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success || !kanSpilles(tolket.data.dato)) {
    return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  }
  const { dato, nr, valg, okt: klientOkt } = tolket.data
  const runder = dagensMerEllerMindre(dato).flatMap((k) => k.runder)
  const runde = runder[nr]
  if (!runde) {
    return Response.json({ melding: "Ugyldig runde.", meldingEn: "Invalid round." }, { status: 400 })
  }

  const { okt, nyOkt, svar: s } = await spillTrekk(request, "mer-eller-mindre", dato, klientOkt, (o) => {
    const s = lesSvarKart(o.data.s)
    if (s[String(nr)] === undefined) s[String(nr)] = valg
    const alle = runder.every((_, i) => s[String(i)] !== undefined)
    return { svar: s, neste: { forsok: Object.keys(s).length, hint: 0, data: { s, ...(alle ? { ferdig: true } : {}) } } }
  })
  const alle = runder.every((_, i) => s[String(i)] !== undefined)

  if (alle && !okt.data.ferdig) {
    const poeng = runder.filter((r, i) => s[String(i)] === r.fasit).length
    const { bevis } = await fullforServerSpill(okt, {
      spillId: "mer-eller-mindre",
      dato,
      status: "ferdig",
      etikett: `${poeng}/${runder.length}`,
      poeng,
      forsok: runder.length,
      hint: 0,
      medTid: false,
      detaljer: { totalt: runder.length },
    })
    return Response.json({
      fasit: runde.fasit,
      verdi: runde.b.value,
      okt: nyOkt,
      ...(bevis ? { bevis } : {}),
    })
  }

  return Response.json({
    fasit: runde.fasit,
    verdi: runde.b.value,
    okt: nyOkt,
  })
}
