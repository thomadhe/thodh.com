import { z } from "zod"
import { kanSpilles } from "@/features/spill/lib/dag"
import { fasit, gjett, hint } from "@/features/spill/lib/server/anelseslos"
import { fullforServerSpill, lagreOktTilstand, lastOkt, oppdaterOkt } from "@/features/spill/lib/server/okt-lagring"

const oktSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()

const foresporsel = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gjett"), dato: z.string(), ord: z.string().max(40), okt: oktSkjema }),
  z.object({
    type: z.literal("hint"),
    dato: z.string(),
    beste: z.number().int().positive().nullable(),
    gjettet: z.array(z.string().max(40)).max(2000),
    okt: oktSkjema,
  }),
  z.object({ type: z.literal("fasit"), dato: z.string(), okt: oktSkjema }),
])

export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success) return Response.json({ melding: "Ugyldig forespørsel." }, { status: 400 })
  const data = tolket.data
  if (!kanSpilles(data.dato)) return Response.json({ melding: "Den dagen kan ikke spilles ennå." }, { status: 400 })

  // A guess is judged before the session is loaded: a typo or unknown word costs no database round trip.
  const vurdert = data.type === "gjett" ? gjett(data.dato, data.ord) : null
  if (vurdert && !vurdert.ok) return Response.json(vurdert)

  switch (data.type) {
    case "gjett": {
      const res = vurdert!
      if (!res.ok) return Response.json(res)
      const vunnet = res.avstand === 1
      // One database round trip for a logged-in guess whose token matches the stored row; see `oppdaterOkt`.
      const { okt, nyOkt } = await oppdaterOkt(request, "anelseslos", data.dato, data.okt, (o) => ({
        forsok: o.forsok + 1,
        hint: o.hint,
        data: vunnet ? { ...o.data, vunnet: true } : o.data,
      }))
      const forsok = okt.forsok + 1
      if (vunnet && !okt.data.vunnet) {
        const { bevis } = await fullforServerSpill(okt, {
          spillId: "anelseslos",
          dato: data.dato,
          status: "vunnet",
          etikett: `${forsok} gjetninger`,
          poeng: forsok,
          forsok,
          hint: okt.hint,
          medTid: true,
          diskvalifisert: okt.hint > 0,
        })
        // The answer and its closest words go with the win, so the page needs no second request to show them.
        return Response.json({ ...res, fasit: fasit(data.dato), okt: nyOkt, ...(bevis ? { bevis } : {}) })
      }
      return Response.json({ ...res, okt: nyOkt })
    }
    case "hint": {
      const h = hint(data.dato, data.beste, data.gjettet)
      if (!h) return Response.json({ melding: "Du er så nær at det ikke finnes flere hint." }, { status: 409 })
      const { nyOkt } = await oppdaterOkt(request, "anelseslos", data.dato, data.okt, (o) => ({
        forsok: o.forsok,
        hint: o.hint + 1,
      }))
      return Response.json({ ...h, okt: nyOkt })
    }
    case "fasit": {
      // Only requested after the player wins or gives up; the client never receives it otherwise.
      const okt = await lastOkt(request, "anelseslos", data.dato, data.okt)
      if (!okt.data.vunnet) {
        const nyOkt = await lagreOktTilstand(okt, "anelseslos", data.dato, {
          forsok: okt.forsok,
          hint: okt.hint,
          fasitHentet: true,
          data: { ...okt.data, tapt: true },
        })
        const { bevis } = await fullforServerSpill(okt, {
          spillId: "anelseslos",
          dato: data.dato,
          status: "tapt",
          etikett: "Ga opp",
          poeng: null,
          forsok: okt.forsok,
          hint: okt.hint,
          medTid: false,
        })
        return Response.json({ ...fasit(data.dato), okt: nyOkt, ...(bevis ? { bevis } : {}) })
      }
      return Response.json(fasit(data.dato))
    }
  }
}
