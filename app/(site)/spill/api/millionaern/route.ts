import { z } from "zod"
import { etikettFor, STEG, statusFor } from "@/features/spill/lib/millionaern"
import { harSporsmal, kanSpillesMillionaern, lesValg, svarPa, tilstandFor } from "@/features/spill/lib/server/millionaern"
import { fullforServerSpill, lagreOktTilstand, lastOkt } from "@/features/spill/lib/server/okt-lagring"

const oktSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()

const foresporsel = z.discriminatedUnion("type", [
  // The run so far and the current question: for a new run, a reload, or another device.
  z.object({ type: z.literal("start"), dato: z.string(), okt: oktSkjema }),
  // An answer to step `steg` (0-based) with option `valg` (0–3, in the day's order).
  z.object({
    type: z.literal("svar"),
    dato: z.string(),
    steg: z.number().int().min(0).max(STEG - 1),
    valg: z.number().int().min(0).max(3),
    okt: oktSkjema,
  }),
])

// Errors carry `meldingEn` next to `melding`, for the reader's language.
const ugyldig = () => Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })

// Every reply is the whole run as the server sees it (`tilstand`): answered steps with the right option, and the
// current question without it. The page keeps that, so a reload or a second device simply picks up the same run.
export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success || !kanSpillesMillionaern(tolket.data.dato)) return ugyldig()
  const data = tolket.data
  const { dato } = data
  if (!harSporsmal(dato)) {
    return Response.json({ melding: "Dagens spørsmål er ikke klare ennå.", meldingEn: "Today's questions aren't ready yet." }, { status: 503 })
  }

  const okt = await lastOkt(request, "millionaern", dato, data.okt)
  const tidligere = lesValg(dato, okt.data.v)
  if (data.type === "start") return Response.json({ tilstand: tilstandFor(dato, tidligere) })

  const utfall = svarPa(dato, tidligere, data.steg, data.valg)
  // Skipping ahead, answering a step twice or going on after the run ended changes nothing: the page gets the
  // run as it stands and shows that instead.
  if (utfall.type === "utakt") return Response.json({ tilstand: tilstandFor(dato, tidligere), utakt: true })

  const nyOkt = await lagreOktTilstand(okt, "millionaern", dato, {
    forsok: utfall.valg.length,
    hint: 0,
    data: { v: utfall.valg, ...(utfall.ferdig ? { ferdig: true } : {}) },
  })
  const tilstand = tilstandFor(dato, utfall.valg)
  if (utfall.ferdig && !okt.data.ferdig) {
    // Score games (Gjetteløs, 6/7-Stegern, Mer eller mindre) rank on points alone, with no clock: equal steps share
    // the place. The whole ladder counts as a win.
    const { bevis } = await fullforServerSpill(okt, {
      spillId: "millionaern",
      dato,
      status: statusFor(utfall.riktige),
      etikett: etikettFor(utfall.riktige),
      poeng: utfall.riktige,
      forsok: utfall.valg.length,
      hint: 0,
      medTid: false,
      detaljer: { trinn: utfall.riktige },
    })
    return Response.json({ tilstand, okt: nyOkt, ...(bevis ? { bevis } : {}) })
  }
  return Response.json({ tilstand, okt: nyOkt })
}
