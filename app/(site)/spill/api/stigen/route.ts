import { en, enAv, heltall, objekt, signert, tekst } from "@/lib/sjekk"
import { etikettFor, HJELPEMIDLER, STEG, statusFor } from "@/features/spill/lib/stigen"
import { brukHjelp, harSporsmal, kanSpillesStigen, lesHjelp, lesValg, ovelseFor, svarPa, tilstandFor } from "@/features/spill/lib/server/stigen"
import { fullforServerSpill, oktKonflikt, spillTrekk, type Trekk } from "@/features/spill/lib/server/okt-lagring"

const foresporsel = enAv(
  // The run so far and the current question: for a new run, a reload, or another device.
  objekt({ type: en("start"), dato: tekst(), okt: signert }),
  // An answer to step `steg` (0-based) with option `valg` (0–3, in the day's order).
  objekt({ type: en("svar"), dato: tekst(), steg: heltall(0, STEG - 1), valg: heltall(0, 3), okt: signert }),
  // A lifeline (50/50 or a second chance) on step `steg`, once each a run.
  objekt({ type: en("hjelp"), dato: tekst(), steg: heltall(0, STEG - 1), hjelp: en(...HJELPEMIDLER), okt: signert }),
  // The practice round after a lost run: the rest of the ladder with its answers, for fun. Nothing is stored.
  objekt({ type: en("ovelse"), dato: tekst(), okt: signert }),
)

type Tilstand = ReturnType<typeof tilstandFor>
type Utfall =
  | { ovelse: ReturnType<typeof ovelseFor> }
  | { tilstand: Tilstand; utakt?: true; ferdig?: { riktige: number; steg: number; hjelp: number } }

// Errors carry `meldingEn` next to `melding`, for the reader's language.
const ugyldig = () => Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })

// Every reply is the whole run as the server sees it (`tilstand`): answered steps with the right option, and the
// current question without it. The page keeps that, so a reload or a second device simply picks up the same run.
export async function POST(request: Request) {
  const data: unknown = await request.json().catch(() => null)
  if (!foresporsel(data) || !kanSpillesStigen(data.dato)) return ugyldig()
  const { dato } = data
  if (!harSporsmal(dato)) {
    return Response.json({ melding: "Dagens spørsmål er ikke klare ennå.", meldingEn: "Today's questions aren't ready yet." }, { status: 503 })
  }

  const trekket = await spillTrekk(request, "stigen", dato, data.okt, (o): Trekk<Utfall> => {
    const tidligere = lesValg(dato, o.data.v)
    const hjelp = lesHjelp(dato, tidligere, o.data.h)
    const brukt = Object.keys(hjelp).filter((k) => k !== "bom").length
    const uendret = { tilstand: tilstandFor(dato, tidligere, hjelp), utakt: true as const }
    switch (data.type) {
      case "start":
        return { svar: { tilstand: tilstandFor(dato, tidligere, hjelp) } }
      case "ovelse":
        // Only once this player's run is lost: the result is already saved, and no new session is signed, so
        // nothing answered in practice can reach it or the leaderboard.
        return { svar: { ovelse: ovelseFor(dato, tidligere) } }
      case "hjelp": {
        const ny = brukHjelp(dato, tidligere, hjelp, data.steg, data.hjelp)
        if (!ny) return { svar: uendret }
        return { svar: { tilstand: tilstandFor(dato, tidligere, ny) }, neste: { forsok: tidligere.length, hint: brukt + 1, data: { v: tidligere, h: ny } } }
      }
      case "svar": {
        const utfall = svarPa(dato, tidligere, data.steg, data.valg, hjelp)
        // Skipping ahead, answering a step twice or going on after the run ended changes nothing: the page gets
        // the run as it stands and shows that instead.
        if (utfall.type === "utakt") return { svar: uendret }
        if (utfall.type === "bom") {
          return { svar: { tilstand: tilstandFor(dato, tidligere, utfall.hjelp) }, neste: { forsok: tidligere.length, hint: brukt, data: { v: tidligere, h: utfall.hjelp } } }
        }
        return {
          svar: { tilstand: tilstandFor(dato, utfall.valg, hjelp), ...(utfall.ferdig ? { ferdig: { riktige: utfall.riktige, steg: utfall.valg.length, hjelp: brukt } } : {}) },
          neste: { forsok: utfall.valg.length, hint: brukt, data: { v: utfall.valg, h: hjelp, ...(utfall.ferdig ? { ferdig: true } : {}) } },
        }
      }
    }
  })
  if (trekket.konflikt) return oktKonflikt()
  const { okt, nyOkt, svar } = trekket

  if ("ovelse" in svar) {
    if (!svar.ovelse) {
      return Response.json(
        { melding: "Du kan spille videre når runden din er over.", meldingEn: "You can play on once your run is over." },
        { status: 409 },
      )
    }
    return Response.json({ ovelse: svar.ovelse })
  }
  const signert = nyOkt ? { okt: nyOkt } : {}
  if (svar.ferdig && !okt.data.ferdig) {
    // Score games (Gjetteløs, 6/7-Stegern, Mer eller mindre) rank on points alone, with no clock: equal steps share
    // the place. The whole ladder counts as a win.
    const { riktige, steg, hjelp } = svar.ferdig
    const { bevis } = await fullforServerSpill(okt, {
      spillId: "stigen",
      dato,
      status: statusFor(riktige),
      etikett: etikettFor(riktige),
      poeng: riktige,
      forsok: steg,
      // Lifelines are part of the game, not a hint that disqualifies: the count is only kept for history.
      hint: hjelp,
      medTid: false,
      detaljer: { trinn: riktige, hjelp },
    })
    return Response.json({ tilstand: svar.tilstand, ...signert, ...(bevis ? { bevis } : {}) })
  }
  return Response.json({ tilstand: svar.tilstand, ...(svar.utakt ? { utakt: true } : {}), ...signert })
}
