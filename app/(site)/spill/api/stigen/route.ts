import { z } from "zod"
import { etikettFor, HJELPEMIDLER, STEG, statusFor } from "@/features/spill/lib/stigen"
import { brukHjelp, harSporsmal, kanSpillesStigen, lesHjelp, lesValg, ovelseFor, svarPa, tilstandFor } from "@/features/spill/lib/server/stigen"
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
  // A lifeline (50/50 or a second chance) on step `steg`, once each a run.
  z.object({
    type: z.literal("hjelp"),
    dato: z.string(),
    steg: z.number().int().min(0).max(STEG - 1),
    hjelp: z.enum(HJELPEMIDLER),
    okt: oktSkjema,
  }),
  // The practice round after a lost run: the rest of the ladder with its answers, for fun. Nothing is stored.
  z.object({ type: z.literal("ovelse"), dato: z.string(), okt: oktSkjema }),
])

// Errors carry `meldingEn` next to `melding`, for the reader's language.
const ugyldig = () => Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })

// Every reply is the whole run as the server sees it (`tilstand`): answered steps with the right option, and the
// current question without it. The page keeps that, so a reload or a second device simply picks up the same run.
export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success || !kanSpillesStigen(tolket.data.dato)) return ugyldig()
  const data = tolket.data
  const { dato } = data
  if (!harSporsmal(dato)) {
    return Response.json({ melding: "Dagens spørsmål er ikke klare ennå.", meldingEn: "Today's questions aren't ready yet." }, { status: 503 })
  }

  const okt = await lastOkt(request, "stigen", dato, data.okt)
  const tidligere = lesValg(dato, okt.data.v)
  const hjelp = lesHjelp(dato, tidligere, okt.data.h)
  const brukt = Object.keys(hjelp).filter((k) => k !== "bom").length
  if (data.type === "start") return Response.json({ tilstand: tilstandFor(dato, tidligere, hjelp) })

  if (data.type === "ovelse") {
    // Only once this player's run is lost: the result is already saved, and no new session is signed, so nothing
    // answered in practice can reach it or the leaderboard.
    const ovelse = ovelseFor(dato, tidligere)
    if (!ovelse) {
      return Response.json(
        { melding: "Du kan spille videre når runden din er over.", meldingEn: "You can play on once your run is over." },
        { status: 409 },
      )
    }
    return Response.json({ ovelse })
  }

  if (data.type === "hjelp") {
    const ny = brukHjelp(dato, tidligere, hjelp, data.steg, data.hjelp)
    if (!ny) return Response.json({ tilstand: tilstandFor(dato, tidligere, hjelp), utakt: true })
    const nyOkt = await lagreOktTilstand(okt, "stigen", dato, { forsok: tidligere.length, hint: brukt + 1, data: { v: tidligere, h: ny } })
    return Response.json({ tilstand: tilstandFor(dato, tidligere, ny), okt: nyOkt })
  }

  const utfall = svarPa(dato, tidligere, data.steg, data.valg, hjelp)
  // Skipping ahead, answering a step twice or going on after the run ended changes nothing: the page gets the
  // run as it stands and shows that instead.
  if (utfall.type === "utakt") return Response.json({ tilstand: tilstandFor(dato, tidligere, hjelp), utakt: true })
  if (utfall.type === "bom") {
    const nyOkt = await lagreOktTilstand(okt, "stigen", dato, { forsok: tidligere.length, hint: brukt, data: { v: tidligere, h: utfall.hjelp } })
    return Response.json({ tilstand: tilstandFor(dato, tidligere, utfall.hjelp), okt: nyOkt })
  }

  const nyOkt = await lagreOktTilstand(okt, "stigen", dato, {
    forsok: utfall.valg.length,
    hint: brukt,
    data: { v: utfall.valg, h: hjelp, ...(utfall.ferdig ? { ferdig: true } : {}) },
  })
  const tilstand = tilstandFor(dato, utfall.valg, hjelp)
  if (utfall.ferdig && !okt.data.ferdig) {
    // Score games (Gjetteløs, 6/7-Stegern, Mer eller mindre) rank on points alone, with no clock: equal steps share
    // the place. The whole ladder counts as a win.
    const { bevis } = await fullforServerSpill(okt, {
      spillId: "stigen",
      dato,
      status: statusFor(utfall.riktige),
      etikett: etikettFor(utfall.riktige),
      poeng: utfall.riktige,
      forsok: utfall.valg.length,
      // Lifelines are part of the game, not a hint that disqualifies: the count is only kept for history.
      hint: brukt,
      medTid: false,
      detaljer: { trinn: utfall.riktige, hjelp: brukt },
    })
    return Response.json({ tilstand, okt: nyOkt, ...(bevis ? { bevis } : {}) })
  }
  return Response.json({ tilstand, okt: nyOkt })
}
