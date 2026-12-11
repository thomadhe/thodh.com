import { en, enAv, objekt, signert, tekst, valgfri } from "@/lib/sjekk"
import { kanSpilles } from "@/features/spill/lib/dag"
import { erSangKategori, SANG_KATEGORIER, TRINN } from "@/features/spill/lib/sanglos"
import { fullforServerSpill, oktKonflikt, spillTrekk, type SamletOkt } from "@/features/spill/lib/server/okt-lagring"
import { dagensSang, finnSang, slaOpp, sokKatalog, vurderGjett } from "@/features/spill/lib/server/sanglos"

const foresporsel = enAv(
  objekt({ type: en("sok"), q: tekst(60, 2) }),
  objekt({ type: en("lyd"), dato: tekst(), kategori: tekst(), okt: signert }),
  objekt({
    type: en("gjett"),
    dato: tekst(),
    kategori: tekst(),
    sangId: tekst(200),
    // Songs from the catalogue search are judged by title and artist.
    tittel: valgfri(tekst(300)),
    artist: valgfri(tekst(300)),
    okt: signert,
  }),
  objekt({ type: en("fasit"), dato: tekst(), kategori: tekst(), okt: signert }),
)

type KatTilstand = { f: number; s?: "v" | "t"; fh?: boolean }

function lesKat(data: Record<string, unknown>): Record<string, KatTilstand> {
  const raa = data.kat
  if (!raa || typeof raa !== "object" || Array.isArray(raa)) return {}
  const ut: Record<string, KatTilstand> = {}
  for (const [k, v] of Object.entries(raa as Record<string, unknown>)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const o = v as Record<string, unknown>
      ut[k] = {
        f: typeof o.f === "number" ? o.f : 0,
        s: o.s === "v" || o.s === "t" ? o.s : undefined,
        fh: o.fh === true ? true : undefined,
      }
    }
  }
  return ut
}

const ferdigeKategorier = (kat: Record<string, KatTilstand>) => SANG_KATEGORIER.every(({ id }) => kat[id]?.s === "v" || kat[id]?.s === "t")

/** Saves the day's result once the last category is decided by this move. */
async function fullfor(okt: SamletOkt, dato: string, kat: Record<string, KatTilstand>, forsok: number) {
  if (!ferdigeKategorier(kat) || okt.data.ferdig) return undefined
  const klart = SANG_KATEGORIER.filter(({ id }) => kat[id]?.s === "v").length
  const n = SANG_KATEGORIER.length
  const { bevis } = await fullforServerSpill(okt, {
    spillId: "sanglos",
    dato,
    status: klart === n ? "vunnet" : klart > 0 ? "ferdig" : "tapt",
    etikett: `${klart}/${n}`,
    poeng: klart,
    forsok,
    hint: 0,
    medTid: false,
  })
  return bevis
}

export async function POST(request: Request) {
  const data: unknown = await request.json().catch(() => null)
  if (!foresporsel(data)) return Response.json({ melding: "Ugyldig forespørsel.", meldingEn: "Invalid request." }, { status: 400 })
  if (data.type === "sok") {
    const treff = await sokKatalog(data.q).catch(() => [])
    return Response.json({ treff })
  }
  if (!kanSpilles(data.dato) || !erSangKategori(data.kategori)) {
    return Response.json({ melding: "Ugyldig dag eller kategori.", meldingEn: "Invalid day or category." }, { status: 400 })
  }
  const sang = dagensSang(data.dato, data.kategori)

  switch (data.type) {
    case "lyd": {
      // Only the opaque preview URL is returned, never the title.
      const oppslag = await slaOpp(sang.trackId).catch(() => null)
      if (!oppslag) return Response.json({ melding: "Fant ikke lydklippet akkurat nå. Prøv igjen senere.", meldingEn: "Couldn't find the clip right now. Try again later." }, { status: 502 })
      return Response.json({ lyd: oppslag.lyd })
    }
    case "gjett": {
      const kjent = finnSang(data.sangId)
      const tittel = kjent?.title ?? data.tittel
      const artist = kjent?.artist ?? data.artist
      if (!tittel || !artist) return Response.json({ melding: "Ukjent sang.", meldingEn: "Unknown song." }, { status: 400 })
      const dom = kjent?.id === sang.id ? { riktig: true, sammeArtist: false } : vurderGjett(sang, tittel, artist)
      const trekket = await spillTrekk(request, "sanglos", data.dato, data.okt, (o) => {
        const kat = lesKat(o.data)
        const rad = kat[data.kategori] ?? { f: 0 }
        const f = Math.min(TRINN.length, rad.f + 1)
        let s = rad.s
        if (!s) {
          if (dom.riktig && !rad.fh) s = "v"
          else if (f >= TRINN.length) s = "t"
        }
        kat[data.kategori] = { f, ...(s ? { s } : {}), ...(rad.fh ? { fh: true } : {}) }
        const forsok = o.forsok + 1
        return { svar: { kat, forsok }, neste: { forsok, hint: 0, data: { kat, ...(ferdigeKategorier(kat) ? { ferdig: true } : {}) } } }
      })
      if (trekket.konflikt) return oktKonflikt()
      const { okt, nyOkt, svar } = trekket
      const bevis = await fullfor(okt, data.dato, svar.kat, svar.forsok)
      return Response.json({ ...dom, okt: nyOkt, ...(bevis ? { bevis } : {}) })
    }
    case "fasit": {
      const trekket2 = await spillTrekk(request, "sanglos", data.dato, data.okt, (o) => {
        const kat = lesKat(o.data)
        const rad = kat[data.kategori] ?? { f: 0 }
        if (rad.s !== "v") kat[data.kategori] = { f: rad.f, s: "t", fh: true }
        return { svar: kat, neste: { forsok: o.forsok, hint: 0, data: { kat, ...(ferdigeKategorier(kat) ? { ferdig: true } : {}) } } }
      })
      if (trekket2.konflikt) return oktKonflikt()
      const { okt, nyOkt, svar: kat } = trekket2
      const bevis = await fullfor(okt, data.dato, kat, okt.forsok)
      const oppslag = await slaOpp(sang.trackId).catch(() => null)
      return Response.json({
        id: sang.id,
        tittel: sang.title,
        artist: sang.artist,
        aar: sang.year,
        bilde: oppslag?.bilde,
        lenke: oppslag?.lenke,
        okt: nyOkt,
        ...(bevis ? { bevis } : {}),
      })
    }
  }
}
