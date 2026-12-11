import { en, heltall, objekt, signert, tekst } from "@/lib/sjekk"
import { kanSpilles } from "@/features/spill/lib/dag"
import { dagensRunder, KATEGORIER_PER_DAG, RUNDER_PER_KATEGORI } from "@/features/spill/lib/mer-eller-mindre-runder"
import { fullforServerSpill, oktKonflikt, spillTrekk } from "@/features/spill/lib/server/okt-lagring"

const TOTALT = KATEGORIER_PER_DAG * RUNDER_PER_KATEGORI
const foresporsel = objekt({ dato: tekst(), nr: heltall(0, TOTALT - 1), valg: en(0, 1), okt: signert })

function lesSvarKart(v: unknown): Record<string, 0 | 1> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {}
  const ut: Record<string, 0 | 1> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (val === 0 || val === 1) ut[k] = val
  }
  return ut
}

export async function POST(request: Request) {
  const kropp: unknown = await request.json().catch(() => null)
  if (!foresporsel(kropp) || !kanSpilles(kropp.dato)) {
    return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  }
  const { dato, nr, valg, okt: klientOkt } = kropp
  const runder = dagensRunder(dato).flatMap((k) => k.runder)
  const runde = runder[nr]
  if (!runde) {
    return Response.json({ melding: "Ugyldig runde.", meldingEn: "Invalid round." }, { status: 400 })
  }

  const trekket = await spillTrekk(request, "mer-eller-mindre", dato, klientOkt, (o) => {
    const s = lesSvarKart(o.data.s)
    if (s[String(nr)] === undefined) s[String(nr)] = valg
    const alle = runder.every((_, i) => s[String(i)] !== undefined)
    return { svar: s, neste: { forsok: Object.keys(s).length, hint: 0, data: { s, ...(alle ? { ferdig: true } : {}) } } }
  })
  if (trekket.konflikt) return oktKonflikt()
  const { okt, nyOkt, svar: s } = trekket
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
