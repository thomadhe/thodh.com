import { en, enAv, objekt, signert, tekst, valgfri } from "@/lib/sjekk"
import { kanSpilles } from "@/features/spill/lib/dag"
import { fullforServerSpill, oktKonflikt, spillTrekk } from "@/features/spill/lib/server/okt-lagring"
import { dagensSok, soketVersjon } from "@/features/spill/lib/server/soket"
import { normaliserSok, SOKET_FORSOK, vurderOrd } from "@/features/spill/lib/soket"

// Which puzzle is played: English has its own search and answer. Missing means Norwegian (older clients).
const sprak = valgfri(en("no", "en"))

const foresporsel = enAv(
  objekt({ type: en("gjett"), dato: tekst(), ord: tekst(20), sprak, okt: signert }),
  objekt({ type: en("fasit"), dato: tekst(), sprak, okt: signert }),
)

export async function POST(request: Request) {
  const data: unknown = await request.json().catch(() => null)
  if (!foresporsel(data) || !kanSpilles(data.dato)) return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  const sok = soketVersjon(dagensSok(data.dato), data.sprak)

  if (data.type === "fasit") {
    const trekket = await spillTrekk(request, "soket", data.dato, data.okt, (o) => ({
      svar: null,
      neste: o.data.ferdig ? undefined : { forsok: o.forsok, hint: 0, fasitHentet: true },
    }))
    if (trekket.konflikt) return oktKonflikt()
    const { nyOkt } = trekket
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
  const trekket2 = await spillTrekk(request, "soket", data.dato, data.okt, (o) => {
    const forsok = o.forsok + 1
    const ferdig = vunnet || forsok >= SOKET_FORSOK
    return { svar: forsok, neste: { forsok, hint: 0, data: ferdig ? { ...o.data, ferdig: true } : o.data } }
  })
  if (trekket2.konflikt) return oktKonflikt()
  const { okt, nyOkt, svar: forsok } = trekket2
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
