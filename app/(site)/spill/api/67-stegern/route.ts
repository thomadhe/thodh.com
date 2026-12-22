import { z } from "zod"
import { erGyldigKode } from "@/features/spill/lib/duell/rom"
import { fullforServerSpill, lagreOktTilstand, lastOkt, oktKonflikt, rettServerResultat } from "@/features/spill/lib/server/okt-lagring"
import {
  duellSporsmal,
  erDuellSporsmal,
  erGjentatt,
  erIkkeOrd,
  finaleBillett,
  finaleTekst,
  finaleTekstEn,
  forslagFor,
  harFinaleBillett,
  harKvittering,
  kanSpillesStegern,
  kvittering,
  lesSprak,
  normaliser,
  rettAvviste,
  rettHopp,
  sjetteNr,
  stegernDuellDom,
  stegernSum,
  vurderSvar,
} from "@/features/spill/lib/server/stegern"
import { GJENTA_DM, hoppDm, MAKS_BOM, MAKS_HUSKET, meter, NORMALE } from "@/features/spill/lib/stegern"

const tekst = z.string().max(80)
const signatur = z.string().max(100)
const oktSkjema = z.object({ j: z.string().max(16_000), s: z.string().max(160) }).optional()
// The language the game is played in, which answers are shown in (both languages count). "en" is English; missing
// or anything else Norwegian.
const sprakSkjema = z.unknown().optional()

const foresporsel = z.discriminatedUnion("type", [
  // nr 0–4 are the normal prompts and 6 the final, which needs the ticket question 6 handed out.
  z.object({
    type: z.literal("svar"),
    dato: z.string(),
    nr: z.union([z.number().int().min(0).max(4), z.literal(6)]),
    svar: tekst,
    billett: signatur.optional(),
    sprak: sprakSkjema,
    // Sent when the clock ran out: then even a text that is no word counts, as there is no time to try again.
    tidUte: z.boolean().optional(),
    okt: oktSkjema,
  }),
  // Read-only live spelling suggestions ("Mente du …?") for normal prompts and the unlocked final.
  z.object({
    type: z.literal("forslag"),
    dato: z.string(),
    nr: z.union([z.number().int().min(0).max(4), z.literal(6)]),
    tekst,
    billett: signatur.optional(),
    sprak: sprakSkjema,
  }),
  z.object({ type: z.literal("sjette"), dato: z.string(), okt: oktSkjema }),
  // Saved answers, each with its receipt, judged again after the lists were fixed (see `rettHopp`).
  z.object({
    type: z.literal("rettelse"),
    dato: z.string(),
    svar: z.array(z.object({ nr: z.number().int().min(0).max(NORMALE - 1), svar: tekst, kvittering: signatur })).max(NORMALE),
    // The answer in the final as the page saved it, only used for days played before the session kept it (HUSKER_FRA).
    finale: tekst.optional(),
    sprak: sprakSkjema,
    okt: oktSkjema,
  }),
  // `kvittering` is the receipt `svar` gave for the earlier answer, so the player cannot claim another one.
  z.object({ type: z.literal("gjenta"), dato: z.string(), tidligere: tekst, kvittering: signatur, svar: tekst, sprak: sprakSkjema, okt: oktSkjema }),
  // The prompts for one round of a duel, drawn from earlier days only (see duellSporsmal).
  // Startpistolen asks for more (`antall`), since a prompt changes after every bang.
  z.object({ type: z.literal("duell"), kode: z.string().refine(erGyldigKode), runde: z.number().int().min(0).max(999), antall: z.number().int().min(1).max(30).optional() }),
  // One player's answer in a duel: judged here and signed, with the time, so the others can trust it (lib/duell/signatur.ts).
  z.object({
    type: z.literal("duell-svar"),
    kode: z.string().refine(erGyldigKode),
    runde: z.number().int().min(0).max(999),
    // The question in the round; in Startpistolen the prompt's running number, which keeps growing.
    i: z.number().int().min(0).max(100_000),
    // A prompt of an earlier day, or with dato "bank" an index in the duel bank.
    dato: z.string().max(10),
    nr: z.number().int().min(0).max(9999),
    id: z.string().min(1).max(40),
    svar: tekst,
    sprak: sprakSkjema,
  }),
])

function lesKart<T>(v: unknown, er: (x: unknown) => x is T): Record<string, T> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {}
  const ut: Record<string, T> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (er(val)) ut[k] = val
  }
  return ut
}
const erTall = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x)
const erTekst = (x: unknown): x is string => typeof x === "string"
const erTekster = (x: unknown): x is string[] => Array.isArray(x) && x.every(erTekst)

/** From this day on every session keeps what was typed (`av`). Before it, the page's own copy of a missed final counts. */
const HUSKER_FRA = "2026-12-23"

/** Words turned away before they were kept, as the player told the owner: day, user id, prompt. Judged like any other. */
const FORTALT: Record<string, Record<string, Record<string, string[]>>> = {
  "2026-12-21": { "64c961b0-a5af-462a-b164-b384a86e685a": { "6": ["Jan Mayen"] } },
  "2026-12-22": { "64c961b0-a5af-462a-b164-b384a86e685a": { "4": ["Telefonica", "Orange"] } },
}

/** The player's texts on each prompt (`av` in the session), with `svar` added to those on `nr`. The one that counted always fits. */
function husk(av: Record<string, string[]>, nr: number, svar: string, teller = false) {
  const s = svar.trim()
  const for_ = av[String(nr)] ?? []
  if (!s || (!teller && for_.length >= MAKS_HUSKET) || for_.some((x) => normaliser(x) === normaliser(s))) return av
  return { ...av, [String(nr)]: [...for_, s] }
}

// Error messages go out in both languages; the client shows `meldingEn` to English players.
const feil = (melding: string, meldingEn: string, status: number) => Response.json({ melding, meldingEn }, { status })

// Answers are judged here so the page never carries the lists. Question 6 names its earlier question only
// when it comes up, and the final's prompt is only told once it is unlocked.
export async function POST(request: Request) {
  const tolket = foresporsel.safeParse(await request.json().catch(() => null))
  if (!tolket.success) return feil("Ugyldig forespørsel.", "Invalid request.", 400)
  const data = tolket.data
  if (data.type === "duell") {
    const sporsmal = await duellSporsmal(data.kode, data.runde, data.antall)
    if (!sporsmal.length) return feil("Duellen trenger minst én tidligere dag å hente spørsmål fra.", "The duel needs at least one earlier day to take prompts from.", 409)
    return Response.json({ sporsmal, na: Date.now() })
  }
  if (data.type === "duell-svar") {
    if (!erDuellSporsmal(data.dato, data.nr)) return feil("Spørsmålet hører ikke til en duell.", "That prompt isn't part of a duel.", 400)
    const { dom, vurdering: v } = await stegernDuellDom({ ...data, sprak: lesSprak(data.sprak) })
    return Response.json({
      dom,
      vanligste: v.vanligste,
      sjeldneste: v.sjeldneste,
      antall: v.antall,
      vanligsteEn: v.vanligsteEn,
      sjeldnesteEn: v.sjeldnesteEn,
      antallEn: v.antallEn,
      na: Date.now(),
    })
  }
  if (!kanSpillesStegern(data.dato)) return feil("Ugyldig forespørsel.", "Invalid request.", 400)
  if (data.type === "forslag") {
    if (data.nr === 6 && !harFinaleBillett(data.dato, data.billett)) return Response.json({ forslag: [] })
    // Only the names of the language played, so "Mente du" never offers the other language's words.
    return Response.json({ forslag: await forslagFor(data.dato, data.nr, data.tekst, lesSprak(data.sprak)) })
  }
  const okt = await lastOkt(request, "67-stegern", data.dato, data.okt)
  const dm = lesKart(okt.data.dm, erTall)
  // The first answer to each normal prompt, normalised. Only that answer has a receipt, and only it can be judged
  // again by a correction: a later answer to the same prompt (which the reply's lists could have suggested) never counts.
  const t = lesKart(okt.data.t, erTekst)
  const erForsteSvar = (nr: number, svar: string) => t[String(nr)] === normaliser(svar)
  // What was typed on each prompt, turned away or counted, so a correction of the lists can give the points back.
  const av = lesKart(okt.data.av, erTekster)

  if (data.type === "svar") {
    // A miss sent before the clock ran out, on a question not yet answered, is turned away to be tried again: no word
    // at all (a slip of the keyboard) for free, a real word that is no answer too, while the clock runs on the
    // page. Only MAKS_BOM words per question, counted here; the next one counts. Nothing about the lists goes back.
    // `null` when the answer counts as sent (a blank field is a skip, and counts).
    const provIgjen = async (nivaa: number) => {
      const nr = String(data.nr)
      if (nivaa !== 0 || data.tidUte || !data.svar.trim() || dm[nr] !== undefined) return null
      const medAv = husk(av, data.nr, data.svar)
      if (await erIkkeOrd(data.svar)) {
        // Names the dictionaries don't know ("Trollfjord") end up here too when a list lacks them, so they are kept
        // as well. If that can't be stored, the player simply tries again.
        const nyOkt = medAv === av ? null : await lagreOktTilstand(okt, "67-stegern", data.dato, { forsok: okt.forsok, hint: 0, data: { ...okt.data, av: medAv } })
        return Response.json({ ikkeOrd: true, ...(nyOkt ? { okt: nyOkt } : {}) })
      }
      const bom = lesKart(okt.data.b, erTall)
      const n = (bom[nr] ?? 0) + 1
      if (n > MAKS_BOM) return null
      const nyOkt = await lagreOktTilstand(okt, "67-stegern", data.dato, { forsok: okt.forsok, hint: 0, data: { ...okt.data, av: medAv, b: { ...bom, [nr]: n } } })
      if (!nyOkt) return oktKonflikt()
      return Response.json({ bom: true, igjen: MAKS_BOM - n, okt: nyOkt })
    }
    if (data.nr === 6) {
      if (!harFinaleBillett(data.dato, data.billett)) return feil("Finalen er ikke låst opp.", "The final isn't unlocked.", 403)
      const res = await vurderSvar(data.dato, 6, data.svar, lesSprak(data.sprak))
      const igjen = await provIgjen(res.nivaa)
      if (igjen) return igjen
      const forste = dm["6"] === undefined
      if (forste) dm["6"] = hoppDm(res.nivaa, true)
      const harAlleFem = Array.from({ length: NORMALE }, (_, i) => dm[String(i)] !== undefined).every(Boolean)
      const ferdig = harAlleFem && okt.data.gjenta === true
      const nyOkt = await lagreOktTilstand(okt, "67-stegern", data.dato, {
        forsok: Math.max(okt.forsok, 7),
        hint: 0,
        data: { ...okt.data, dm, ...(forste ? { av: husk(av, 6, data.svar, true) } : {}), ...(ferdig ? { ferdig: true } : {}) },
      })
      if (!nyOkt) return oktKonflikt()
      if (ferdig && !okt.data.ferdig) {
        let sum = GJENTA_DM + dm["6"]
        for (let i = 0; i < NORMALE; i++) sum += dm[String(i)]
        const { bevis } = await fullforServerSpill(okt, {
          spillId: "67-stegern",
          dato: data.dato,
          status: "vunnet",
          etikett: meter(sum),
          poeng: sum / 10,
          forsok: 7,
          hint: 0,
          medTid: false,
        })
        return Response.json({ ...res, okt: nyOkt, ...(bevis ? { bevis } : {}) })
      }
      return Response.json({ ...res, okt: nyOkt })
    }
    const res = await vurderSvar(data.dato, data.nr, data.svar, lesSprak(data.sprak))
    const igjen = await provIgjen(res.nivaa)
    if (igjen) return igjen
    // After the fifth answer, question 6 comes next: which earlier question it asks about goes along, saving a call.
    const sjette = data.nr === NORMALE - 1 ? { sjette: sjetteNr(data.dato) } : {}
    if (dm[String(data.nr)] !== undefined) {
      // Answered already (a retry, or another tab): nothing changes, and only the first answer gets its receipt back.
      return Response.json({ ...res, ...(erForsteSvar(data.nr, data.svar) ? { kvittering: kvittering(data.dato, data.nr, data.svar) } : {}), ...sjette })
    }
    dm[String(data.nr)] = hoppDm(res.nivaa)
    t[String(data.nr)] = normaliser(data.svar)
    const nyOkt = await lagreOktTilstand(okt, "67-stegern", data.dato, {
      forsok: Object.keys(dm).length,
      hint: 0,
      data: { ...okt.data, dm, t, av: husk(av, data.nr, data.svar, true) },
    })
    if (!nyOkt) return oktKonflikt()
    return Response.json({ ...res, kvittering: kvittering(data.dato, data.nr, data.svar), okt: nyOkt, ...sjette })
  }

  if (data.type === "sjette") return Response.json({ n: sjetteNr(data.dato) })

  if (data.type === "rettelse") {
    // Only the first answer to a prompt, judged again; a receipt for any other text is turned away. Sessions from before
    // the first answers were kept (11.12.2026) have no `t`: their receipt alone decides, as it did then, so a day
    // played before that still gets its points when the lists are corrected.
    const utenForste = okt.data.t === undefined
    const svar = data.svar.filter((s) => utenForste || erForsteSvar(s.nr, s.svar))
    const { dm: rettetDm, endret } = await rettHopp(data.dato, dm, svar, lesSprak(data.sprak))
    // Then everything typed on the prompt, also what was turned away, and also on the final.
    // A final missed before they were kept (21.12.2026, when the list of ships was short) has only the page's word for it.
    const gammelFinale: Record<string, string[]> = data.finale && data.dato < HUSKER_FRA && !av["6"] && dm["6"] === hoppDm(0, true) ? { "6": [data.finale] } : {}
    const fortalt = FORTALT[data.dato]?.[okt.innlogget?.user.id ?? ""]
    const { dm: nyDm, endret: avviste } = await rettAvviste(data.dato, rettetDm, { ...av, ...gammelFinale, ...fortalt }, lesSprak(data.sprak))
    if (!endret.length && !avviste.length) return Response.json({ endret })
    const nyOkt = await lagreOktTilstand(okt, "67-stegern", data.dato, { forsok: okt.forsok, hint: 0, data: { ...okt.data, dm: nyDm } })
    if (!nyOkt) return oktKonflikt()
    let bevis: unknown = undefined
    if (okt.data.ferdig) {
      // A finished day gets its new length; the saved row (and a receipt not yet uploaded) is corrected to match.
      const gjenta = okt.data.gjenta === true
      const sum = stegernSum(nyDm, gjenta)
      ;({ bevis } = await rettServerResultat(okt, {
        spillId: "67-stegern",
        dato: data.dato,
        status: gjenta ? "vunnet" : "ferdig",
        etikett: meter(sum),
        poeng: sum / 10,
        forsok: gjenta ? 7 : 6,
        hint: 0,
      }))
    }
    return Response.json({
      endret: [
        ...endret
          .filter((e) => !avviste.some((a) => a.nr === e.nr))
          .map((e) => ({ nr: e.nr, ...e.vurdering, kvittering: kvittering(data.dato, e.nr, svar.find((s) => s.nr === e.nr)!.svar) })),
        ...avviste.map((e) => ({ nr: e.nr, ...e.vurdering })),
      ],
      okt: nyOkt,
      ...(bevis ? { bevis } : {}),
    })
  }

  const nr = sjetteNr(data.dato) - 1
  // Sessions from before the first answers were kept have no `t`; their receipt alone decides.
  if (!harKvittering(data.dato, nr, data.tidligere, data.kvittering) || (t[String(nr)] !== undefined && !erForsteSvar(nr, data.tidligere))) {
    return feil(
      `Fant ikke svaret ditt på spørsmål ${nr + 1}. Svaret mangler kvittering fra serveren.`,
      `Couldn't find your answer to question ${nr + 1}. It has no receipt from the server.`,
      403,
    )
  }
  const riktig = await erGjentatt(data.dato, data.tidligere, data.svar, lesSprak(data.sprak))
  const gjenta = typeof okt.data.gjenta === "boolean" ? okt.data.gjenta : riktig
  const harAlleFem = Array.from({ length: NORMALE }, (_, i) => dm[String(i)] !== undefined).every(Boolean)
  const avsluttetUtenFinale = harAlleFem && !gjenta
  const nyOkt = await lagreOktTilstand(okt, "67-stegern", data.dato, {
    forsok: Math.max(okt.forsok, 6),
    hint: 0,
    data: { ...okt.data, dm, gjenta, ...(avsluttetUtenFinale ? { ferdig: true } : {}) },
  })
  if (!nyOkt) return oktKonflikt()
  let bevis: unknown = undefined
  if (avsluttetUtenFinale && !okt.data.ferdig) {
    let sum = hoppDm(0)
    for (let i = 0; i < NORMALE; i++) sum += dm[String(i)]
    ;({ bevis } = await fullforServerSpill(okt, {
      spillId: "67-stegern",
      dato: data.dato,
      status: "ferdig",
      etikett: meter(sum),
      poeng: sum / 10,
      forsok: 6,
      hint: 0,
      medTid: false,
    }))
  }
  // The reply follows what was stored: only the first answer to question 6 counts, so a second try (another tab, or
  // a call by hand) after a miss gets no ticket to the final.
  return Response.json(
    gjenta
      ? { riktig: gjenta, finale: await finaleTekst(data.dato), finaleEn: await finaleTekstEn(data.dato), billett: finaleBillett(data.dato), okt: nyOkt }
      : { riktig: gjenta, okt: nyOkt, ...(bevis ? { bevis } : {}) },
  )
}
