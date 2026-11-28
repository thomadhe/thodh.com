import { z } from "zod"
import { kanSpilles } from "@/features/spill/lib/dag"
import { avstand, landEtterId, naerhet, retning } from "@/features/spill/lib/geografi-svar"
import { fullforServerSpill, lagreOktTilstand, lastOkt } from "@/features/spill/lib/server/okt-lagring"
import { dagensOmriss } from "@/features/spill/lib/server/omriss"

const FORSOK = 6
const oktSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()

const foresporsel = z.object({
  dato: z.string(),
  gjett: z.string().min(1).max(16),
  okt: oktSkjema,
})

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
  const okt = await lastOkt(request, "omriss", dato, klientOkt)
  const tidligere = lesGjetninger(okt.data.g)

  if (okt.data.ferdig) {
    return Response.json({ melding: "Dagens runde er allerede ferdig.", fasitId }, { status: 409 })
  }
  if (tidligere.includes(gjett)) {
    return Response.json({ melding: `Du har allerede gjettet ${gjettLand.navn}.` }, { status: 400 })
  }

  const riktig = gjett === fasit.id
  const km = riktig ? 0 : avstand(gjettLand, fasit)
  const avstandKm = Math.round(km)
  const retningDeg = riktig ? 0 : Math.round(retning(gjettLand, fasit))
  const naerhetPct = riktig ? 100 : naerhet(km)

  const gjetninger = [...tidligere, gjett]
  const forsok = gjetninger.length
  const vunnet = riktig
  const ferdig = vunnet || forsok >= FORSOK

  const nyOkt = await lagreOktTilstand(okt, "omriss", dato, {
    forsok,
    hint: 0,
    data: { g: gjetninger, ...(ferdig ? { ferdig: true } : {}) },
  })

  if (ferdig && !okt.data.ferdig) {
    const { bevis } = await fullforServerSpill(okt, {
      spillId: "omriss",
      dato,
      status: vunnet ? "vunnet" : "tapt",
      etikett: vunnet ? `${forsok}/${FORSOK}` : `X/${FORSOK}`,
      poeng: vunnet ? FORSOK + 1 - forsok : 0,
      forsok,
      hint: 0,
      medTid: vunnet,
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
