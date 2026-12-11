import { en, enAv, heltall, objekt, signert, tekst, type Sjekk } from "@/lib/sjekk"
import { erGyldigKode } from "@/features/spill/lib/duell/rom"
import { ANTALL, formaterPoeng, MAKS_SUM, summer } from "@/features/spill/lib/gjettelos"
import {
  erGjettelosDuellSporsmal,
  gjettelosDuellFasit,
  gjettelosDuellSporsmal,
  gjettelosDuellStempel,
  kanSpillesGjettelos,
  vurder,
} from "@/features/spill/lib/server/gjettelos"
import { fullforServerSpill, oktKonflikt, spillTrekk } from "@/features/spill/lib/server/okt-lagring"

const gjett: Sjekk<number> = (x): x is number => typeof x === "number" && x > 0 && x <= 1e30

const foresporsel = objekt({ dato: tekst(), nr: heltall(0, ANTALL - 1), gjett, okt: signert })

const rom = { kode: erGyldigKode, runde: heltall(0, 999) }
// `nr` is a question of an earlier day, or with dato "bank" an index in the duel bank.
const sporsmal = { ...rom, i: heltall(0, ANTALL - 1), dato: tekst(10), nr: heltall(0, 9999) }
const duell = enAv(
  // The questions for one round of a duel, from earlier days only, without their answers.
  objekt({ type: en("duell"), ...rom }),
  // A player's guess: stamped and signed with the time, but the answer stays here.
  objekt({ type: en("duell-gjett"), ...sporsmal, id: tekst(40, 1), gjett }),
  // The answer, signed, asked for by the host once the question has closed.
  objekt({ type: en("duell-fasit"), ...sporsmal }),
)

// Errors carry `meldingEn` next to `melding`, for the reader's language. The pages can also translate the Norwegian
// one themselves (feilmelding in lib/gjettelos.ts).

function lesPoengKart(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {}
  const ut: Record<string, number> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "number" && Number.isFinite(val)) ut[k] = val
  }
  return ut
}

// The page only has the questions. The answer and its source come back here once the player has guessed.
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null)
  if (body && typeof body === "object" && "type" in body) return duellSvar(body)
  if (!foresporsel(body) || !kanSpillesGjettelos(body.dato)) return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  const { dato, nr, gjett: g, okt: klientOkt } = body
  const res = vurder(dato, nr, g)

  const trekket = await spillTrekk(request, "gjettelos", dato, klientOkt, (o) => {
    const s = lesPoengKart(o.data.s)
    if (s[String(nr)] === undefined) s[String(nr)] = res.poeng
    const alle = Array.from({ length: ANTALL }, (_, i) => s[String(i)] !== undefined).every(Boolean)
    return { svar: alle ? s : null, neste: { forsok: Object.keys(s).length, hint: 0, data: { s, ...(alle ? { ferdig: true } : {}) } } }
  })
  if (trekket.konflikt) return oktKonflikt()
  const { okt, nyOkt, svar: ferdigPoeng } = trekket
  if (ferdigPoeng && !okt.data.ferdig) {
    const poeng = summer(Array.from({ length: ANTALL }, (_, i) => ferdigPoeng[String(i)]))
    const { bevis } = await fullforServerSpill(okt, {
      spillId: "gjettelos",
      dato,
      status: "ferdig",
      etikett: `${formaterPoeng(poeng)}/${MAKS_SUM}`,
      poeng,
      forsok: ANTALL,
      hint: 0,
      medTid: false,
    })
    return Response.json({ ...res, okt: nyOkt, ...(bevis ? { bevis } : {}) })
  }
  return Response.json({ ...res, okt: nyOkt })
}

function duellSvar(data: unknown) {
  if (!duell(data)) return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  if (data.type === "duell") {
    const liste = gjettelosDuellSporsmal(data.kode, data.runde)
    if (!liste.length) return Response.json({ melding: "Duellen trenger minst én tidligere dag å hente spørsmål fra.", meldingEn: "The duel needs at least one earlier day to take questions from." }, { status: 409 })
    return Response.json({ sporsmal: liste, na: Date.now() })
  }
  if (!erGjettelosDuellSporsmal(data.dato, data.nr)) return Response.json({ melding: "Spørsmålet hører ikke til en duell.", meldingEn: "That question isn't part of a duel." }, { status: 400 })
  if (data.type === "duell-gjett") return Response.json({ dom: gjettelosDuellStempel(data), na: Date.now() })
  return Response.json({ dom: gjettelosDuellFasit(data), na: Date.now() })
}
