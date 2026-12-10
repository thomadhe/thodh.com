import { z } from "zod"
import { kanSpilles } from "@/features/spill/lib/dag"
import { hintTekst } from "@/features/spill/lib/emovi"
import { dagensFilm, erRiktigFilm, plakat } from "@/features/spill/lib/server/emovi"
import { fullforServerSpill, spillTrekk, type NesteOkt, type SamletOkt } from "@/features/spill/lib/server/okt-lagring"

const LIV = 3
const oktSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()

const foresporsel = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gjett"), dato: z.string(), tittel: z.string().max(200), aar: z.number().int(), okt: oktSkjema }),
  z.object({ type: z.literal("hint"), dato: z.string(), nr: z.number().int().min(1).max(3), okt: oktSkjema }),
  z.object({ type: z.literal("fasit"), dato: z.string(), okt: oktSkjema }),
])
type Foresporsel = z.infer<typeof foresporsel>

type Utfall = { neste?: NesteOkt; ferdig?: { status: "vunnet" | "tapt"; etikett: string; poeng: number; forsok: number; hint: number; medTid: boolean } }

/** The state after a move and, when the move ends the game, its result. Depends on the session alone (see spillTrekk). */
function utfall(data: Foresporsel, film: ReturnType<typeof dagensFilm>, okt: SamletOkt): Utfall {
  const feilFor = typeof okt.data.feil === "number" ? okt.data.feil : 0
  const hintNrFor = typeof okt.data.hintNr === "number" ? okt.data.hintNr : 0
  const ferdigFor = Boolean(okt.data.ferdig)
  switch (data.type) {
    case "gjett": {
      const forsok = okt.forsok + 1
      if (erRiktigFilm(film, data.tittel, data.aar)) {
        const tapt = Math.min(LIV - 1, Math.max(hintNrFor, feilFor))
        const viaHint = Math.max(0, tapt - feilFor)
        return {
          neste: { forsok, hint: viaHint, data: { ...okt.data, feil: feilFor, hintNr: hintNrFor, ferdig: true } },
          ...(ferdigFor ? {} : { ferdig: { status: "vunnet", etikett: `${tapt + 1}/${LIV}`, poeng: Math.max(1, LIV - tapt), forsok, hint: viaHint, medTid: true } }),
        }
      }
      const feil = feilFor + 1
      return { neste: { forsok, hint: Math.max(0, hintNrFor - feil), data: { ...okt.data, feil, hintNr: hintNrFor } } }
    }
    case "hint": {
      const hintNr = Math.max(hintNrFor, data.nr)
      const viaHint = Math.max(0, hintNr - feilFor)
      const tapt = hintNr >= LIV
      return {
        neste: { forsok: okt.forsok, hint: viaHint, data: { ...okt.data, feil: feilFor, hintNr, ...(tapt ? { ferdig: true } : {}) } },
        ...(tapt && !ferdigFor ? { ferdig: { status: "tapt", etikett: `X/${LIV}`, poeng: 0, forsok: okt.forsok, hint: viaHint, medTid: false } } : {}),
      }
    }
    case "fasit": {
      if (ferdigFor) return {}
      const viaHint = Math.max(0, hintNrFor - feilFor)
      return {
        neste: { forsok: okt.forsok, hint: viaHint, fasitHentet: true, data: { ...okt.data, ferdig: true } },
        ferdig: { status: "tapt", etikett: `X/${LIV}`, poeng: 0, forsok: okt.forsok, hint: viaHint, medTid: false },
      }
    }
  }
}

export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success || !kanSpilles(tolket.data.dato)) return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  const data = tolket.data
  const film = dagensFilm(data.dato)
  const { okt, nyOkt, svar } = await spillTrekk(request, "emovi", data.dato, data.okt, (o) => {
    const u = utfall(data, film, o)
    return { svar: u.ferdig, neste: u.neste }
  })
  const { bevis } = svar ? await fullforServerSpill(okt, { spillId: "emovi", dato: data.dato, ...svar }) : { bevis: undefined }
  const signert = { ...(nyOkt ? { okt: nyOkt } : {}), ...(bevis ? { bevis } : {}) }

  switch (data.type) {
    case "gjett": {
      const riktig = erRiktigFilm(film, data.tittel, data.aar)
      return Response.json(riktig ? { riktig, plakat: plakat(film.id), ...signert } : { riktig, ...signert })
    }
    case "hint":
      // Norwegian text; the client translates it (hintPaEngelsk) when the reader uses English.
      return Response.json({ tekst: hintTekst(film, data.nr), ...signert })
    case "fasit":
      return Response.json({ tittel: film.tittel, aar: film.aar, plakat: plakat(film.id), ...signert })
  }
}
