import { z } from "zod"
import { kanSpilles } from "@/features/spill/lib/dag"
import { fullforServerSpill, spillTrekk } from "@/features/spill/lib/server/okt-lagring"
import { dagensSok, soketVersjon } from "@/features/spill/lib/server/soket"
import { normaliserSok, SOKET_FORSOK, vurderOrd } from "@/features/spill/lib/soket"

const oktSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()
// Which puzzle is played: English has its own search and answer. Missing means Norwegian (older clients).
const sprakSkjema = z.enum(["no", "en"]).optional()

const foresporsel = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gjett"), dato: z.string(), ord: z.string().max(20), sprak: sprakSkjema, okt: oktSkjema }),
  z.object({ type: z.literal("fasit"), dato: z.string(), sprak: sprakSkjema, okt: oktSkjema }),
])

export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success || !kanSpilles(tolket.data.dato)) return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  const data = tolket.data
  const sok = soketVersjon(dagensSok(data.dato), data.sprak)

  if (data.type === "fasit") {
    const { nyOkt } = await spillTrekk(request, "soket", data.dato, data.okt, (o) => ({
      svar: null,
      neste: o.data.ferdig ? undefined : { forsok: o.forsok, hint: 0, fasitHentet: true },
    }))
    return Response.json({ svar: sok.svar, ...(nyOkt ? { okt: nyOkt } : {}) })
  }

  // A word of the wrong length is turned away before the session is loaded.
  const ord = normaliserSok(data.ord)
  if (!/^[a-zæøå]+$/.test(ord) || [...ord].length !== [...sok.svar].length) {
    const n = [...sok.svar].length
    return Response.json({ melding: `Ordet har ${n} bokstaver.`, meldingEn: `The word has ${n} letters.` }, { status: 400 })
  }
  const farger = vurderOrd(sok.svar, ord)
  const vunnet = farger.every((f) => f === "riktig")
  const { okt, nyOkt, svar: forsok } = await spillTrekk(request, "soket", data.dato, data.okt, (o) => {
    const forsok = o.forsok + 1
    const ferdig = vunnet || forsok >= SOKET_FORSOK
    return { svar: forsok, neste: { forsok, hint: 0, data: ferdig ? { ...o.data, ferdig: true } : o.data } }
  })
  if ((vunnet || forsok >= SOKET_FORSOK) && !okt.data.ferdig) {
    const { bevis } = await fullforServerSpill(okt, {
      spillId: "soket",
      dato: data.dato,
      status: vunnet ? "vunnet" : "tapt",
      etikett: vunnet ? `${forsok}/${SOKET_FORSOK}` : `X/${SOKET_FORSOK}`,
      poeng: vunnet ? SOKET_FORSOK + 1 - forsok : 0,
      forsok,
      hint: 0,
      medTid: vunnet,
    })
    return Response.json({ farger, okt: nyOkt, ...(bevis ? { bevis } : {}) })
  }
  return Response.json({ farger, okt: nyOkt })
}
