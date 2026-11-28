import { z } from "zod"
import { erGyldigKode } from "@/features/spill/lib/duell/rom"
import { POKER_MAKS, POKER_MIN } from "@/features/spill/lib/poker/spill"
import { avgjorShowdown, delGate, hentMineKort, opprettHandToken, verifiserAvslortKort } from "@/features/spill/lib/server/poker"

const token = z.string().min(8).max(1200)
const kort = z.number().int().min(0).max(51)
const kortPar = z.tuple([kort, kort])

const foresporsel = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("start-hand"),
    kode: z.string().refine(erGyldigKode),
    handNr: z.number().int().min(1).max(100_000),
    deltakerIds: z.array(z.string().min(6).max(40)).min(POKER_MIN).max(POKER_MAKS),
  }),
  z.object({
    type: z.literal("mine-kort"),
    handToken: token,
    spillerHemmelighet: z.string().min(16).max(128),
  }),
  z.object({
    type: z.literal("gate"),
    handToken: token,
    gate: z.enum(["flop", "turn", "river"]),
    forrigeGateToken: token.optional(),
  }),
  z.object({
    type: z.literal("showdown"),
    handToken: token,
    gateToken: token,
    avslorte: z
      .array(
        z.object({
          id: z.string().min(6).max(40),
          kort: kortPar,
          bevis: z.string().min(10).max(120),
        }),
      )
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
])

export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success) {
    return Response.json({ melding: "Ugyldig pokerforespørsel." }, { status: 400 })
  }
  const data = tolket.data

  if (data.type === "start-hand") {
    try {
      const handToken = opprettHandToken(data.kode, data.handNr, data.deltakerIds)
      return Response.json({ handToken, na: Date.now() })
    } catch {
      return Response.json({ melding: "Kunne ikke starte ny hånd." }, { status: 400 })
    }
  }

  if (data.type === "mine-kort") {
    const res = hentMineKort(data.handToken, data.spillerHemmelighet)
    if (!res) return Response.json({ melding: "Fant ikke setet ditt i denne hånden." }, { status: 403 })
    return Response.json(res)
  }

  if (data.type === "gate") {
    const res = delGate(data.handToken, data.gate, data.forrigeGateToken)
    if (!res) return Response.json({ melding: "Kunne ikke snu neste kort." }, { status: 400 })
    return Response.json({ ...res, na: Date.now() })
  }

  if (data.type === "showdown") {
    const vurderinger = avgjorShowdown(data.handToken, data.gateToken, data.avslorte)
    if (!vurderinger) return Response.json({ melding: "Ugyldig showdown-bevis." }, { status: 403 })
    return Response.json({ vurderinger, na: Date.now() })
  }

  const ok = verifiserAvslortKort(data.handToken, data.id, data.kort, data.bevis)
  if (!ok) return Response.json({ melding: "Ugyldig kortbevis." }, { status: 403 })
  return Response.json({ ok: true })
}
