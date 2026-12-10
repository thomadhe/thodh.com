import { z } from "zod"
import { kanSpilles } from "@/features/spill/lib/dag"
import { avstand, landEtterId, naerhet, retning } from "@/features/spill/lib/geografi-svar"
import { fullforServerSpill, spillTrekk, type Trekk } from "@/features/spill/lib/server/okt-lagring"
import { dagensOmriss } from "@/features/spill/lib/server/omriss"

const FORSOK = 6
const oktSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()

const foresporsel = z.object({
  dato: z.string(),
  gjett: z.string().min(1).max(16),
  okt: oktSkjema,
})

type Utfall = { type: "ferdig" } | { type: "gjentatt" } | { type: "trekk"; forsok: number; ferdig: boolean }

function lesGjetninger(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === "string" && landEtterId.has(x)).slice(0, FORSOK)
}

export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success || !kanSpilles(tolket.data.dato)) {
    return Response.json({ melding: "Ugyldig forespørsel." }, { status: 400 })
  }
  const { dato, gjett, okt: klientOkt } = tolket.data
  const gjettLand = landEtterId.get(gjett)
  if (!gjettLand) {
    return Response.json({ melding: "Ukjent land." }, { status: 400 })
  }

  const { id: fasitId } = dagensOmriss(dato)
  const fasit = landEtterId.get(fasitId)!
  const riktig = gjett === fasit.id
  const km = riktig ? 0 : avstand(gjettLand, fasit)
  const avstandKm = Math.round(km)
  const retningDeg = riktig ? 0 : Math.round(retning(gjettLand, fasit))
  const naerhetPct = riktig ? 100 : naerhet(km)

  const { okt, nyOkt, svar } = await spillTrekk(request, "omriss", dato, klientOkt, (o): Trekk<Utfall> => {
    if (o.data.ferdig) return { svar: { type: "ferdig" } }
    const tidligere = lesGjetninger(o.data.g)
    if (tidligere.includes(gjett)) return { svar: { type: "gjentatt" } }
    const gjetninger = [...tidligere, gjett]
    const forsok = gjetninger.length
    const ferdig = riktig || forsok >= FORSOK
    return {
      svar: { type: "trekk", forsok, ferdig },
      neste: { forsok, hint: 0, data: { g: gjetninger, ...(ferdig ? { ferdig: true } : {}) } },
    }
  })
  if (svar.type === "ferdig") return Response.json({ melding: "Dagens runde er allerede ferdig.", fasitId }, { status: 409 })
  if (svar.type === "gjentatt") return Response.json({ melding: `Du har allerede gjettet ${gjettLand.navn}.` }, { status: 400 })
  const { forsok, ferdig } = svar

  // A finished session was turned away above, so this move ended it.
  if (ferdig) {
    const { bevis } = await fullforServerSpill(okt, {
      spillId: "omriss",
      dato,
      status: riktig ? "vunnet" : "tapt",
      etikett: riktig ? `${forsok}/${FORSOK}` : `X/${FORSOK}`,
      poeng: riktig ? FORSOK + 1 - forsok : 0,
      forsok,
      hint: 0,
      medTid: riktig,
    })
    return Response.json({
      id: gjett,
      riktig,
      avstandKm,
      retningDeg,
      naerhetPct,
      fasitId: fasit.id,
      okt: nyOkt,
      ...(bevis ? { bevis } : {}),
    })
  }

  return Response.json({
    id: gjett,
    riktig,
    avstandKm,
    retningDeg,
    naerhetPct,
    okt: nyOkt,
  })
}
