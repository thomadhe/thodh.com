import { en, enAv, liste, objekt, signert, tekst } from "@/lib/sjekk"
import { kanSpilles } from "@/features/spill/lib/dag"
import { fullforServerSpill, oktKonflikt, spillTrekk } from "@/features/spill/lib/server/okt-lagring"
import { dagensTilkoblinger } from "@/features/spill/lib/server/tilkoblinger"

const LIV = 4
const foresporsel = enAv(
  objekt({ type: en("gjett"), dato: tekst(), ider: liste(tekst(4), 4, 4), okt: signert }),
  objekt({ type: en("fasit"), dato: tekst(), okt: signert }),
)

// Groups stay on the server; the page only gets the 16 countries.
export async function POST(request: Request) {
  const data: unknown = await request.json().catch(() => null)
  if (!foresporsel(data) || !kanSpilles(data.dato)) return Response.json({ melding: "Ugyldig forespørsel." }, { status: 400 })
  const { grupper } = dagensTilkoblinger(data.dato)

  if (data.type === "fasit") {
    const trekket = await spillTrekk(request, "tilkoblinger", data.dato, data.okt, (o) => ({
      svar: null,
      neste: o.data.ferdig ? undefined : { forsok: o.forsok, hint: 0, fasitHentet: true },
    }))
    if (trekket.konflikt) return oktKonflikt()
    const { nyOkt } = trekket
    return Response.json({ grupper, ...(nyOkt ? { okt: nyOkt } : {}) })
  }

  const valgt = new Set(data.ider)
  const gruppe = grupper.findIndex((g) => g.ider.every((id) => valgt.has(id)))
  const trekket = await spillTrekk(request, "tilkoblinger", data.dato, data.okt, (o) => {
    const funnet = new Set<number>(Array.isArray(o.data.funnet) ? o.data.funnet.filter((n): n is number => typeof n === "number") : [])
    let feil = typeof o.data.feil === "number" ? o.data.feil : 0
    if (gruppe >= 0) funnet.add(gruppe)
    else feil++
    const vunnet = funnet.size === 4
    const ferdig = vunnet || feil >= LIV
    return {
      svar: { forsok: o.forsok + 1, funnet: funnet.size, feil, vunnet, ferdig },
      neste: { forsok: o.forsok + 1, hint: 0, data: { funnet: [...funnet], feil, ...(ferdig ? { ferdig: true } : {}) } },
    }
  })
  if (trekket.konflikt) return oktKonflikt()
  const { okt, nyOkt, svar } = trekket
  const { forsok, funnet, feil, vunnet, ferdig } = svar
  let bevis: unknown = undefined
  if (ferdig && !okt.data.ferdig) {
    ;({ bevis } = await fullforServerSpill(okt, {
      spillId: "tilkoblinger",
      dato: data.dato,
      status: vunnet ? "vunnet" : "tapt",
      etikett: vunnet ? `${feil} feil` : `${funnet}/4`,
      poeng: vunnet ? Math.max(0, LIV - feil) : 0,
      forsok,
      hint: 0,
      medTid: vunnet,
      detaljer: { feil },
    }))
  }

  if (gruppe >= 0) return Response.json({ gruppe, ...grupper[gruppe], okt: nyOkt, ...(bevis ? { bevis } : {}) })
  // "One away": three of the four belong together.
  const enUnna = grupper.some((g) => g.ider.filter((id) => valgt.has(id)).length === 3)
  return Response.json({ gruppe: -1, enUnna, okt: nyOkt, ...(bevis ? { bevis } : {}) })
}
