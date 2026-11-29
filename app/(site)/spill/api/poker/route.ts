import { z } from "zod"
import { erGyldigKode } from "@/features/spill/lib/duell/rom"
import { POKER_MAKS, POKER_MIN } from "@/features/spill/lib/poker/spill"
import {
  avgjorShowdown,
  delGate,
  eierRefFor,
  hentMineKort,
  lagSetePass,
  lasOppGate,
  opprettHandToken,
  sjekkBord,
  verifiserAvslortKort,
} from "@/features/spill/lib/server/poker"
import { erDatabaseMangel, hentBruker } from "@/features/spill/lib/server/sosial-api"

const token = z.string().min(8).max(2400)
const kort = z.number().int().min(0).max(51)
const kortPar = z.tuple([kort, kort])
const hemmelighet = z.string().min(16).max(128)
const gate = z.enum(["flop", "turn", "river"])
const eierRef = z.string().min(8).max(40)

const foresporsel = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("start-hand"),
    kode: z.string().refine(erGyldigKode),
    handNr: z.number().int().min(1).max(100_000),
    deltakere: z
      .array(z.object({ id: z.string().min(6).max(40), bidrag: z.string().length(32), pass: token.optional() }))
      .min(POKER_MIN)
      .max(POKER_MAKS),
    /** Set for a friends-only table: every player needs a seat pass for this owner. */
    eierRef: eierRef.optional(),
  }),
  z.object({ type: z.literal("mine-kort"), handToken: token, spillerHemmelighet: hemmelighet }),
  z.object({ type: z.literal("las-opp"), handToken: token, spillerHemmelighet: hemmelighet, gate }),
  z.object({
    type: z.literal("gate"),
    handToken: token,
    gate,
    forrigeGateToken: token.optional(),
    opplasinger: z
      .array(z.object({ id: z.string().min(6).max(40), sig: z.string().min(10).max(80) }))
      .max(POKER_MAKS)
      .default([]),
  }),
  z.object({ type: z.literal("sjekk-bord"), handToken: token, gateToken: token }),
  z.object({
    type: z.literal("showdown"),
    handToken: token,
    gateToken: token,
    avslorte: z
      .array(z.object({ id: z.string().min(6).max(40), kort: kortPar, bevis: z.string().min(10).max(120) }))
      .min(1)
      .max(POKER_MAKS),
  }),
  z.object({
    type: z.literal("verifiser-vis"),
    handToken: token,
    id: z.string().min(6).max(40),
    kort: kortPar,
    bevis: z.string().min(10).max(120),
  }),
  z.object({
    type: z.literal("sete"),
    kode: z.string().refine(erGyldigKode),
    spillerHemmelighet: hemmelighet,
    /** The table owner's reference; left out when the caller wants to own a friends-only table. */
    eierRef: eierRef.optional(),
  }),
])

export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success) {
    return Response.json({ melding: "Ugyldig pokerforespørsel." }, { status: 400 })
  }
  const data = tolket.data

  if (data.type === "start-hand") {
    const res = opprettHandToken(data.kode, data.handNr, data.deltakere, { eierRef: data.eierRef })
    if (!res.ok) {
      const melding =
        res.grunn === "pass" ? "Noen ved bordet har ikke gyldig vennepass." : res.grunn === "bidrag" ? "Mangler bidrag fra en spiller." : "Ugyldig antall spillere for ny hånd."
      return Response.json({ melding, grunn: res.grunn, ugyldige: res.ugyldige }, { status: 400 })
    }
    return Response.json({ handToken: res.handToken, na: Date.now() })
  }

  if (data.type === "mine-kort") {
    const res = hentMineKort(data.handToken, data.spillerHemmelighet)
    if (!res.ok) {
      const melding =
        res.grunn === "bidrag"
          ? "Hånden ble delt ut med et bidrag du ikke har laget. Verten kan ha jukset, så du får ikke kort denne hånden."
          : "Fant ikke setet ditt i denne hånden."
      return Response.json({ melding, grunn: res.grunn }, { status: 403 })
    }
    return Response.json({ id: res.id, kort: res.kort, bevis: res.bevis })
  }

  if (data.type === "las-opp") {
    const res = lasOppGate(data.handToken, data.spillerHemmelighet, data.gate)
    if (!res.ok) return Response.json({ melding: "Du sitter ikke i denne hånden." }, { status: 403 })
    return Response.json(res.opplasing)
  }

  if (data.type === "gate") {
    const res = delGate(data.handToken, data.gate, data.forrigeGateToken, data.opplasinger)
    if (!res.ok) {
      return Response.json(
        { melding: res.grunn === "laast" ? "Venter på spillerne før neste kort snus." : "Kunne ikke snu neste kort.", grunn: res.grunn },
        { status: res.grunn === "laast" ? 409 : 400 },
      )
    }
    return Response.json({ bord: res.bord, gateToken: res.gateToken, na: Date.now() })
  }

  if (data.type === "sjekk-bord") {
    const bord = sjekkBord(data.handToken, data.gateToken)
    if (!bord) return Response.json({ melding: "Bordkortene kunne ikke bekreftes." }, { status: 403 })
    return Response.json({ bord })
  }

  if (data.type === "showdown") {
    const vurderinger = avgjorShowdown(data.handToken, data.gateToken, data.avslorte)
    if (!vurderinger) return Response.json({ melding: "Ugyldig showdown-bevis." }, { status: 403 })
    return Response.json({ vurderinger, na: Date.now() })
  }

  if (data.type === "verifiser-vis") {
    const ok = verifiserAvslortKort(data.handToken, data.id, data.kort, data.bevis)
    if (!ok) return Response.json({ melding: "Ugyldig kortbevis." }, { status: 403 })
    return Response.json({ ok: true })
  }

  // "sete": a seat pass for a friends-only table, given only to the owner and the owner's accepted friends.
  const innlogget = await hentBruker()
  if (!innlogget) return Response.json({ melding: "Logg inn for å sitte ved et venne-bord.", grunn: "logg-inn" }, { status: 401 })
  const minRef = eierRefFor(innlogget.user.id)
  const eier = data.eierRef ?? minRef
  if (eier !== minRef) {
    const { data: rader, error } = await innlogget.supabase.rpc("spill_mine_venner")
    if (error) {
      return Response.json(
        { melding: erDatabaseMangel(error) ? "Vennelisten er ikke tilgjengelig ennå." : "Klarte ikke å sjekke vennelisten." },
        { status: 503 },
      )
    }
    const venn = ((rader ?? []) as { bruker_id: string; status: string }[]).some((r) => r.status === "godtatt" && eierRefFor(r.bruker_id) === eier)
    if (!venn) {
      return Response.json({ melding: "Bare venner av verten kan sitte ved dette bordet.", grunn: "ikke-venn" }, { status: 403 })
    }
  }
  return Response.json(
    { pass: lagSetePass(data.kode, data.spillerHemmelighet, innlogget.user.id, eier), eierRef: minRef },
    { headers: { "Cache-Control": "private, no-store" } },
  )
}
