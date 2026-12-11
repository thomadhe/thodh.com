import { objekt, signert, tekst } from "@/lib/sjekk"
import { kanSpilles } from "@/features/spill/lib/dag"
import { avstand, landEtterId, naerhet, retning } from "@/features/spill/lib/geografi-svar"
import { fullforServerSpill, oktKonflikt, spillTrekk, type Trekk } from "@/features/spill/lib/server/okt-lagring"
import { dagensOmriss } from "@/features/spill/lib/server/omriss"

const FORSOK = 6
const foresporsel = objekt({ dato: tekst(), gjett: tekst(16, 1), okt: signert })

type Utfall = { type: "ferdig" } | { type: "gjentatt" } | { type: "trekk"; forsok: number; ferdig: boolean }

function lesGjetninger(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === "string" && landEtterId.has(x)).slice(0, FORSOK)
}

export async function POST(request: Request) {
  const kropp: unknown = await request.json().catch(() => null)
  if (!foresporsel(kropp) || !kanSpilles(kropp.dato)) {
    return Response.json({ melding: "Ugyldig forespørsel." }, { status: 400 })
  }
  const { dato, gjett, okt: klientOkt } = kropp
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

  const trekket = await spillTrekk(request, "omriss", dato, klientOkt, (o): Trekk<Utfall> => {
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
  if (trekket.konflikt) return oktKonflikt()
  const { okt, nyOkt, svar } = trekket
  // The day's round is over for this session (another device, or "Play anyway"): the guess is judged for practice,
  // with the answer the player has already seen, and nothing is stored or counted.
  if (svar.type === "ferdig") {
    return Response.json({ id: gjett, riktig, avstandKm, retningDeg, naerhetPct, fasitId: fasit.id, ovelse: true })
  }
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
      // The server's count, which a page that played only part of the round (two devices) goes by.
      forsok,
      ferdig: true,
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
    forsok,
    ferdig: false,
    okt: nyOkt,
  })
}
