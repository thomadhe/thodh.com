import { en, enAv, heltall, objekt, signert, tekst } from "@/lib/sjekk"
import { kanSpilles } from "@/features/spill/lib/dag"
import { MAKS_POENG, rundePoeng } from "@/features/spill/lib/heksagon"
import { nivaaFor } from "@/features/spill/lib/heksagon-celler"
import { dagensFasit, heleFasit, STEDER_PER_DAG, vurderGjetning } from "@/features/spill/lib/server/heksagonal-jakt"
import { fullforServerSpill, oktKonflikt, spillTrekk } from "@/features/spill/lib/server/okt-lagring"

const foresporsel = enAv(
  objekt({
    type: en("gjett"),
    dato: tekst(),
    nr: heltall(0, STEDER_PER_DAG - 1),
    // An H3 index of one of the game's levels.
    celle: (c: unknown): c is string => tekst(20)(c) && nivaaFor(c) !== null,
    forsok: heltall(1, 3),
    okt: signert,
  }),
  objekt({ type: en("fasit"), dato: tekst(), okt: signert }),
)

function lesTallKart(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {}
  const ut: Record<string, number> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "number" && Number.isFinite(val)) ut[k] = val
  }
  return ut
}

// Places stay on the server; a guess gets its feedback and about how many hexes away it is, and the answer once it
// is found or the third guess is spent.
export async function POST(request: Request) {
  const data: unknown = await request.json().catch(() => null)
  if (!foresporsel(data) || !kanSpilles(data.dato)) return Response.json({ melding: "Ugyldig forespørsel." }, { status: 400 })

  if (data.type === "fasit") {
    const trekket = await spillTrekk(request, "heksagonal-jakt", data.dato, data.okt, (o) => ({
      svar: null,
      neste: o.data.ferdig ? undefined : { forsok: o.forsok, hint: 0, fasitHentet: true },
    }))
    if (trekket.konflikt) return oktKonflikt()
    const { nyOkt } = trekket
    return Response.json({ steder: heleFasit(data.dato), ...(nyOkt ? { okt: nyOkt } : {}) })
  }

  const { utfall, unna } = vurderGjetning(data.dato, data.nr, data.celle)
  const key = String(data.nr)
  const avslutt = utfall === "funnet" || data.forsok === 3
  const trekket2 = await spillTrekk(request, "heksagonal-jakt", data.dato, data.okt, (o) => {
    const p = lesTallKart(o.data.p)
    const g = lesTallKart(o.data.g)
    const rundeForsok = Math.min(3, Math.max(data.forsok, (g[key] ?? 0) + 1))
    g[key] = rundeForsok
    if ((utfall === "funnet" || rundeForsok >= 3) && p[key] === undefined) p[key] = rundePoeng(utfall, nivaaFor(data.celle) ?? 0, rundeForsok - 1)
    const alleFerdig = Array.from({ length: STEDER_PER_DAG }, (_, i) => p[String(i)] !== undefined).every(Boolean)
    return {
      svar: { p, totalForsok: o.forsok + 1, alleFerdig },
      neste: { forsok: o.forsok + 1, hint: 0, data: { p, g, ...(alleFerdig ? { ferdig: true } : {}) } },
    }
  })
  if (trekket2.konflikt) return oktKonflikt()
  const { okt, nyOkt, svar } = trekket2

  let bevis: unknown = undefined
  if (svar.alleFerdig && !okt.data.ferdig) {
    let sum = 0
    for (let i = 0; i < STEDER_PER_DAG; i++) sum += svar.p[String(i)] ?? 0
    ;({ bevis } = await fullforServerSpill(okt, {
      spillId: "heksagonal-jakt",
      dato: data.dato,
      status: "ferdig",
      etikett: `${sum}/${STEDER_PER_DAG * MAKS_POENG}`,
      poeng: sum,
      forsok: svar.totalForsok,
      hint: 0,
      medTid: false,
    }))
  }

  const kropp = avslutt ? { utfall, unna, fasit: dagensFasit(data.dato, data.nr) } : { utfall, unna }
  return Response.json({ ...kropp, okt: nyOkt, ...(bevis ? { bevis } : {}) })
}
