import { ellerNull, en, enAv, heltall, liste, objekt, signert, tekst } from "@/lib/sjekk"
import { kanSpilles } from "@/features/spill/lib/dag"
import { fasit, gjett, hint } from "@/features/spill/lib/server/anelseslos"
import { fullforServerSpill, oktKonflikt, spillTrekk } from "@/features/spill/lib/server/okt-lagring"

const foresporsel = enAv(
  objekt({ type: en("gjett"), dato: tekst(), ord: tekst(40), okt: signert }),
  objekt({ type: en("hint"), dato: tekst(), beste: ellerNull(heltall(1)), gjettet: liste(tekst(40), 2000), okt: signert }),
  objekt({ type: en("fasit"), dato: tekst(), okt: signert }),
)

// The words already tried (guesses and hints), as the server read them: "cats" is "cat". Kept in the session as one
// string, so a guess of a form of an earlier word is not counted again, just as the page shows it. Capped so the
// signed token stays small; past the cap, a repeat of a word not kept is counted, as before.
const MAKS_ORD_TEGN = 8000

function lesOrd(v: unknown): string[] {
  return typeof v === "string" && v ? v.split(" ") : []
}

function medOrd(v: unknown, ord: string) {
  const s = typeof v === "string" ? v : ""
  if (s.length + ord.length + 1 > MAKS_ORD_TEGN) return s
  return s ? `${s} ${ord}` : ord
}

export async function POST(request: Request) {
  const data: unknown = await request.json().catch(() => null)
  if (!foresporsel(data)) return Response.json({ melding: "Ugyldig forespørsel." }, { status: 400 })
  if (!kanSpilles(data.dato)) return Response.json({ melding: "Den dagen kan ikke spilles ennå." }, { status: 400 })

  // A guess is judged before the session is loaded: a typo or unknown word costs no database round trip.
  const vurdert = data.type === "gjett" ? gjett(data.dato, data.ord) : null
  if (vurdert && !vurdert.ok) return Response.json(vurdert)

  switch (data.type) {
    case "gjett": {
      const res = vurdert!
      if (!res.ok) return Response.json(res)
      const vunnet = res.avstand === 1
      // One database round trip for a logged-in guess whose token matches the stored row; see `spillTrekk`.
      const trekket = await spillTrekk(request, "anelseslos", data.dato, data.okt, (o) => {
        // A form of a word already tried counts as nothing new: no guess is counted and the session is unchanged.
        if (lesOrd(o.data.o).includes(res.ord)) return { svar: true }
        return {
          svar: false,
          neste: { forsok: o.forsok + 1, hint: o.hint, data: { ...o.data, o: medOrd(o.data.o, res.ord), ...(vunnet ? { vunnet: true } : {}) } },
        }
      })
      if (trekket.konflikt) return oktKonflikt()
      const { okt, nyOkt, svar: gjentatt } = trekket
      if (gjentatt) return Response.json({ ...res, gjentatt: true })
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
          // A run with hints is signed too, with its hint count: the leaderboard shows it unranked, without points.
          medTid: true,
        })
        // The answer and its closest words go with the win, so the page needs no second request to show them.
        return Response.json({ ...res, fasit: fasit(data.dato), okt: nyOkt, ...(bevis ? { bevis } : {}) })
      }
      return Response.json({ ...res, okt: nyOkt })
    }
    case "hint": {
      const h = hint(data.dato, data.beste, data.gjettet)
      if (!h) return Response.json({ melding: "Du er så nær at det ikke finnes flere hint." }, { status: 409 })
      const trekket2 = await spillTrekk(request, "anelseslos", data.dato, data.okt, (o) => ({
        svar: null,
        neste: { forsok: o.forsok, hint: o.hint + 1, data: { ...o.data, o: medOrd(o.data.o, h.ord) } },
      }))
      if (trekket2.konflikt) return oktKonflikt()
      const { nyOkt } = trekket2
      return Response.json({ ...h, okt: nyOkt })
    }
    case "fasit": {
      // Only requested after the player wins or gives up; the client never receives it otherwise.
      const trekket3 = await spillTrekk(request, "anelseslos", data.dato, data.okt, (o) => ({
        svar: null,
        neste: o.data.vunnet ? undefined : { forsok: o.forsok, hint: o.hint, fasitHentet: true, data: { ...o.data, tapt: true } },
      }))
      if (trekket3.konflikt) return oktKonflikt()
      const { okt, nyOkt } = trekket3
      if (!nyOkt) return Response.json(fasit(data.dato))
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
  }
}
