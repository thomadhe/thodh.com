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

/** Every message a player may see goes out in both languages; the client shows the one the player reads. */
function feil(melding: string, meldingEn: string, status: number, ekstra: Record<string, unknown> = {}) {
  return Response.json({ melding, meldingEn, ...ekstra }, { status })
}

export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success) {
    return feil("Ugyldig pokerforespørsel.", "Invalid poker request.", 400)
  }
  const data = tolket.data

  if (data.type === "start-hand") {
    const res = opprettHandToken(data.kode, data.handNr, data.deltakere, { eierRef: data.eierRef })
    if (!res.ok) {
      const [melding, meldingEn] =
        res.grunn === "pass"
          ? ["Noen ved bordet har ikke gyldig vennepass.", "Someone at the table doesn't have a valid friend pass."]
          : res.grunn === "bidrag"
            ? ["Mangler bidrag fra en spiller.", "Missing a deck contribution from a player."]
            : ["Ugyldig antall spillere for ny hånd.", "Wrong number of players for a new hand."]
      return feil(melding, meldingEn, 400, { grunn: res.grunn, ugyldige: res.ugyldige })
    }
    return Response.json({ handToken: res.handToken, na: Date.now() })
  }

  if (data.type === "mine-kort") {
    const res = hentMineKort(data.handToken, data.spillerHemmelighet)
    if (!res.ok) {
      const [melding, meldingEn] =
        res.grunn === "bidrag"
          ? [
              "Hånden ble delt ut med et bidrag du ikke har laget. Verten kan ha jukset, så du får ikke kort denne hånden.",
              "This hand was dealt with a deck contribution you didn't make. The host may be cheating, so you get no cards this hand.",
            ]
          : ["Fant ikke setet ditt i denne hånden.", "Couldn't find your seat in this hand."]
      return feil(melding, meldingEn, 403, { grunn: res.grunn })
    }
    return Response.json({ id: res.id, kort: res.kort, bevis: res.bevis })
  }

  if (data.type === "las-opp") {
    const res = lasOppGate(data.handToken, data.spillerHemmelighet, data.gate)
    if (!res.ok) return feil("Du sitter ikke i denne hånden.", "You're not in this hand.", 403)
    return Response.json(res.opplasing)
  }

  if (data.type === "gate") {
    const res = delGate(data.handToken, data.gate, data.forrigeGateToken, data.opplasinger)
    if (!res.ok) {
      return res.grunn === "laast"
        ? feil("Venter på spillerne før neste kort snus.", "Waiting for the players before the next card is turned.", 409, { grunn: res.grunn })
        : feil("Kunne ikke snu neste kort.", "Couldn't turn the next card.", 400, { grunn: res.grunn })
    }
    return Response.json({ bord: res.bord, gateToken: res.gateToken, na: Date.now() })
  }

  if (data.type === "sjekk-bord") {
    const bord = sjekkBord(data.handToken, data.gateToken)
    if (!bord) return feil("Bordkortene kunne ikke bekreftes.", "The board cards couldn't be verified.", 403)
    return Response.json({ bord })
  }

  if (data.type === "showdown") {
    const vurderinger = avgjorShowdown(data.handToken, data.gateToken, data.avslorte)
    if (!vurderinger) return feil("Ugyldig showdown-bevis.", "Invalid showdown proof.", 403)
    return Response.json({ vurderinger, na: Date.now() })
  }

  if (data.type === "verifiser-vis") {
    const ok = verifiserAvslortKort(data.handToken, data.id, data.kort, data.bevis)
    if (!ok) return feil("Ugyldig kortbevis.", "Invalid card proof.", 403)
    return Response.json({ ok: true })
  }

  // "sete": a seat pass for a friends-only table, given only to the owner and the owner's accepted friends.
  const innlogget = await hentBruker()
  if (!innlogget) return feil("Logg inn for å sitte ved et venne-bord.", "Log in to sit at a friends-only table.", 401, { grunn: "logg-inn" })
  const minRef = eierRefFor(innlogget.user.id)
  const eier = data.eierRef ?? minRef
  if (eier !== minRef) {
    const { data: rader, error } = await innlogget.supabase.rpc("spill_mine_venner")
    if (error) {
      return erDatabaseMangel(error)
        ? feil("Vennelisten er ikke tilgjengelig ennå.", "The friends list isn't available yet.", 503)
        : feil("Klarte ikke å sjekke vennelisten.", "Couldn't check the friends list.", 503)
    }
    const venn = ((rader ?? []) as { bruker_id: string; status: string }[]).some((r) => r.status === "godtatt" && eierRefFor(r.bruker_id) === eier)
    if (!venn) {
      return feil("Bare venner av verten kan sitte ved dette bordet.", "Only the host's friends can sit at this table.", 403, { grunn: "ikke-venn" })
    }
  }
  return Response.json(
    { pass: lagSetePass(data.kode, data.spillerHemmelighet, innlogget.user.id, eier), eierRef: minRef },
    { headers: { "Cache-Control": "private, no-store" } },
  )
}
