// Rank titles, win lines, hype lines, practical "Slik mogger du mer" tips, and playful over-the-top roasts ("disser")
// for Moggern. Selection is 100% deterministic from a duel seed so both players see the exact same lines.
//
// Copy rules (owner-approved): over-the-top jokes and joke surgery are fine, behind the "Alt er tull" gate.
// Never: slurs, race/ethnicity/skin colour, sexual content, weight. Roasts target the score, the camera angle,
// the lighting or something absurd — never cruelty about fixed features.

import type { LysStatus } from "./lys"
import {
  formaterMoggernPoeng,
  MOG_UTTRYKK,
  svakesteDelpoeng,
  type DelpoengId,
  type DelpoengKart,
  type KvalitetStats,
  type MogUttrykkId,
} from "./poeng"

export type RangTittel = {
  id: string
  tittel: string
  tittelEn: string
  minPoeng: number
  maksPoeng: number
  linje: string
  linjeEn: string
  /** Tailwind accent badge classes for the reveal card. */
  farge: string
}

/**
 * Exact 8 rank titles mapped from total 0–10 score (rounded to 1 decimal).
 * 0–2,9: Bjeffern · 3–3,9: Chopped · 4–4,9: Venstredude · 5–5,9: Normie ·
 * 6–6,9: Mid-mogger · 7–7,9: Aura-farmer · 8–8,9: Sheeshern · 9+: Gigamogger
 */
export const RANG_TITLER: readonly RangTittel[] = [
  {
    id: "gigamogger",
    tittel: "Gigamogger",
    tittelEn: "Gigamogger",
    minPoeng: 9.0,
    maksPoeng: 10.0,
    linje: "Kameraet knelte og ba om autograf. Ren statistisk anomali — det er over for alle andre.",
    linjeEn: "The webcam knelt and asked for an autograph. Statistically this shouldn't exist. It's over for everyone else.",
    farge: "bg-lime-400 text-[#18191b]",
  },
  {
    id: "sheeshern",
    tittel: "Sheeshern",
    tittelEn: "Certified Mogger",
    minPoeng: 8.0,
    maksPoeng: 8.9,
    linje: "Sheesh. Linsa måtte blunke to ganger for å sjekke om det var filter.",
    linjeEn: "Sheesh. The lens blinked twice to check for a filter. Lowkey unfair to the group chat.",
    farge: "bg-emerald-400 text-[#18191b]",
  },
  {
    id: "aura-farmer",
    tittel: "Aura-farmer",
    tittelEn: "Aura Farmer",
    minPoeng: 7.0,
    maksPoeng: 7.9,
    linje: "Høster aura uten å prøve engang. Solid kjeve-til-lys-forhold.",
    linjeEn: "Farming aura without even trying. The harvest is plentiful, fr fr.",
    farge: "bg-cyan-400 text-[#18191b]",
  },
  {
    id: "mid-mogger",
    tittel: "Mid-mogger",
    tittelEn: "Mid-Mogger",
    minPoeng: 6.0,
    maksPoeng: 6.9,
    linje: "Over snittet i vennegjengen, men ikke si opp dagjobben helt ennå.",
    linjeEn: "Above average in the group chat. Don't quit your day job just yet.",
    farge: "bg-sky-400 text-[#18191b]",
  },
  {
    id: "normie",
    tittel: "Normie",
    tittelEn: "Normie",
    minPoeng: 5.0,
    maksPoeng: 5.9,
    linje: "Trygg, klassisk og akkurat midt på treet. Du er én god lampe unna storhet.",
    linjeEn: "Perfectly, aggressively average. You're one good lamp away from greatness.",
    farge: "bg-amber-300 text-[#18191b]",
  },
  {
    id: "venstredude",
    tittel: "Venstredude",
    tittelEn: "Sub-5 NPC",
    minPoeng: 4.0,
    maksPoeng: 4.9,
    linje: "Litt skjev vinkel eller litt sliten tirsdag? Vi skylder på webkameraet.",
    linjeEn: "Spawned in, said “nice weather today” and stood very still. We're blaming the webcam.",
    farge: "bg-orange-400 text-[#18191b]",
  },
  {
    id: "chopped",
    tittel: "Chopped",
    tittelEn: "Chopped",
    minPoeng: 3.0,
    maksPoeng: 3.9,
    linje: "Huff da. Kalkulatoren trenger et øyeblikk for seg selv etter denne runden.",
    linjeEn: "Oof. The calculator needs a moment alone after that one.",
    farge: "bg-rose-400 text-[#18191b]",
  },
  {
    id: "bjeffern",
    tittel: "Bjeffern",
    tittelEn: "Cooked Beyond Repair",
    minPoeng: 0.0,
    maksPoeng: 2.9,
    linje: "Voff. Enten gjorde du grimase med vilje, eller så er kameraet montert i gulvet.",
    linjeEn: "Woof. Either that grimace was on purpose or your camera is mounted on the floor.",
    farge: "bg-red-500 text-white",
  },
] as const

/** Returns the rank title for a 0–10 total score. */
export function rangForPoeng(poeng: number, sprak: "no" | "en" = "no"): RangTittel {
  const avrundet = Math.round(Math.max(0, Math.min(10, poeng)) * 10) / 10
  let treff: RangTittel = RANG_TITLER[RANG_TITLER.length - 1]
  for (const r of RANG_TITLER) {
    if (avrundet >= r.minPoeng) {
      treff = r
      break
    }
  }
  return sprak === "en" ? { ...treff, tittel: treff.tittelEn, linje: treff.linjeEn } : treff
}

/** Deterministic FNV-1a 32-bit hash for seeded tips & roast picks. */
export function hashFro(tekst: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < tekst.length; i++) {
    h ^= tekst.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function velgMedFro<T>(liste: readonly T[], fro: string): T {
  return liste[hashFro(fro) % liste.length]
}

// ---- Win lines ----

type VinnerMal = (v: string, t: string, d: string) => string
type UavgjortMal = (a: string, b: string, p: string) => string

/** The first template in each list is the classic line, used when no seed is given. */
const VINNER_LINJER: Record<"no" | "en", { total: VinnerMal[]; knepen: VinnerMal[]; vanlig: VinnerMal[]; uavgjort: UavgjortMal[] }> = {
  no: {
    total: [
      (v, t, d) => `${v} total-mogget ${t} med ${d} poeng.`,
      (v, t, d) => `${v} sendte ${t} rett i skyggeriket med ${d} poeng.`,
      (v, t, d) => `${v} kokte ${t} med ${d} poeng. Det er over.`,
      (v, t, d) => `Åsted: ${v} mogget ${t} med ${d} poeng. Ring noen.`,
    ],
    knepen: [
      (v, t, d) => `${v} snek seg forbi og mogget ${t} med ${d} poeng.`,
      (v, t, d) => `${v} vant med en neseborbredde: ${d} poeng.`,
      (v, t, d) => `${v} slo ${t} med ${d} poeng. ${t} krever ny opptelling.`,
    ],
    vanlig: [
      (v, t, d) => `${v} mogget ${t} med ${d} poeng.`,
      (v, t, d) => `${v} out-aura-et ${t} med ${d} poeng.`,
      (v, t, d) => `${v} mogget ${t} med ${d} poeng. Omkamp eller cope?`,
    ],
    uavgjort: [
      (a, b, p) => `Uavgjort! ${a} og ${b} landet på eksakt ${p} poeng.`,
      (a, b, p) => `Uavgjort på ${p}! ${a} og ${b} har samme aura, bare forskjellige fjes.`,
      (a, b, p) => `Uavgjort! ${a} og ${b} speilmogget hverandre til ${p} poeng.`,
    ],
  },
  en: {
    total: [
      (v, t, d) => `${v} brutally mogged ${t} by ${d} points.`,
      (v, t, d) => `${v} sent ${t} to the shadow realm by ${d} points.`,
      (v, t, d) => `${v} cooked ${t} by ${d} points. It's over.`,
      (v, t, d) => `Crime scene: ${v} mogged ${t} by ${d} points. Somebody call ${t}'s mom.`,
    ],
    knepen: [
      (v, t, d) => `${v} barely edged out ${t} by ${d} points.`,
      (v, t, d) => `${v} mogged ${t} by a nostril: ${d} points.`,
      (v, t, d) => `${v} won by ${d}. ${t} is demanding a recount.`,
    ],
    vanlig: [
      (v, t, d) => `${v} mogged ${t} by ${d} points.`,
      (v, t, d) => `${v} out-aura'd ${t} by ${d} points.`,
      (v, t, d) => `${v} mogged ${t} by ${d} points. Rematch or cope?`,
    ],
    uavgjort: [
      (a, b, p) => `Tie! ${a} and ${b} both landed on exactly ${p} points.`,
      (a, b, p) => `Dead heat at ${p}. ${a} and ${b}: same aura, different faces.`,
      (a, b, p) => `Tie! ${a} and ${b} mirror-mogged each other to ${p} points.`,
    ],
  },
}

/**
 * Win line shown prominently on the result screen, e.g. "Ola mogget Kari med 1,4 poeng".
 * With a shared duel seed (`fro`), both players get the same variant; without it the classic line is used.
 */
export function vinnerLinje(
  spillerA: { navn: string; poeng: number },
  spillerB: { navn: string; poeng: number },
  sprak: "no" | "en" = "no",
  fro?: string,
): string {
  const maler = VINNER_LINJER[sprak === "en" ? "en" : "no"]
  const velg = <T,>(liste: readonly T[], del: string): T => (fro ? velgMedFro(liste, `${fro}:vinner:${del}`) : liste[0])
  const diff = Math.round(Math.abs(spillerA.poeng - spillerB.poeng) * 10) / 10
  if (diff < 0.1) {
    return velg(maler.uavgjort, "uavgjort")(spillerA.navn, spillerB.navn, formaterMoggernPoeng(spillerA.poeng, sprak))
  }
  const [vinner, taper] = spillerA.poeng > spillerB.poeng ? [spillerA, spillerB] : [spillerB, spillerA]
  const diffTekst = formaterMoggernPoeng(diff, sprak)
  const liste = diff >= 2.5 ? maler.total : diff <= 0.3 ? maler.knepen : maler.vanlig
  return velg(liste, diff >= 2.5 ? "total" : diff <= 0.3 ? "knepen" : "vanlig")(vinner.navn, taper.navn, diffTekst)
}

// ---- Hype lines during the countdown and the scan ----

export const HYPE_LINJER: Record<"nedtelling" | "maling", { no: readonly string[]; en: readonly string[] }> = {
  nedtelling: {
    no: [
      "Lås inn. Se rett i linsa.",
      "Hake frem. Ikke glis.",
      "Null smil nå. Dette er seriøst tull.",
      "Mewing-modus: på.",
      "Pust ut. Finn din indre gigachad.",
      "Øynene i linsa, ikke på motstanderen.",
    ],
    en: [
      "Lock in. Eyes on the lens.",
      "Chin forward. Phone face off.",
      "No smiling. This is serious business.",
      "Mewing mode: on.",
      "Deep breath. Channel your inner gigachad.",
      "Eyes on the lens, not on your opponent.",
    ],
  },
  maling: {
    no: [
      "Måler — hold blikket!",
      "Aura høstes …",
      "Ikke blunk. Ikke glis. Ikke knekk.",
      "Kalkulatoren koker …",
      "Hold det. Mogging pågår.",
      "Stå i det. Kjeven ser deg.",
    ],
    en: [
      "Scanning — hold the stare!",
      "Harvesting aura …",
      "Don't blink. Don't grin. Don't fold.",
      "The calculator is cooking …",
      "Hold it. Mog in progress.",
      "Stay locked in, fr fr.",
    ],
  },
}

/** Seeded hype line, so both players in the same round read the same one. */
export function hypeLinje(fase: "nedtelling" | "maling", fro: string, sprak: "no" | "en" = "no"): string {
  return velgMedFro(HYPE_LINJER[fase][sprak === "en" ? "en" : "no"], `${fro}:hype:${fase}`)
}

// ---- Practical tips ("Slik mogger du mer" / "How to mog harder") ----

const PRAKTISKE_TIPS_PER_DELPOENG: Record<DelpoengId, readonly string[]> = {
  symmetri: [
    "Plasser lyset rett forfra (vindu eller lampe bak skjermen) — sidelys får ansiktet til å se skjevere ut for kameraet.",
    "Rett opp skuldre og nakke så hodet ikke lener litt mot den ene siden.",
    "Et avslappet, nøytralt uttrykk eller et lite, jevnt smil gir mye jevnere måling enn å heve ett øyenbryn.",
  ],
  oyevinkel: [
    "Løft kameraet opp i øyehøyde eller ørlite over — kamera nedenfra får øyevinkelen til å falle.",
    "Slapp av i pannen og se rett inn i linsa, ikke ned på skjermen.",
    "God søvn, nok vann og ryddige øyenbryn gjør mer for blikket enn man tror.",
  ],
  kjevelinje: [
    "Skyv haka ørlite frem og litt ned mot linsa — klassisk fotograf-triks som definerer kjevelinja med én gang.",
    "Hold kjeven avslappet med tennene lett sammen og rett rygg.",
    "En frisyre eller skjeggtrim som rammer inn kjeven (skarpe linjer under kjevekanten) løfter profilen tydelig.",
  ],
  midtansikt: [
    "Trekk kameraet litt lenger unna (armlengde) — vidvinkel helt nært strekker midten av ansiktet.",
    "Sett kameraet i øyehøyde så vinkelen ikke forlenger eller komprimerer midtansiktet.",
    "Nok vann og søvn demper trøtte øyne og gir friskere kontrast i midtansiktet.",
  ],
  ansiktstredjedeler: [
    "Hold kameraet rett foran deg i øyehøyde — ser du ned i laptopen blir pannen kunstig stor i bildet.",
    "Prøv hvordan håret rammer inn pannen — riktig sveis balanserer tredjedelene lynraskt.",
    "Fyll passe mye av bildet og sitt rolig slik at hele ansiktet fra panne til hake måles rent.",
  ],
  oyeavstand: [
    "Se rett inn i selve kameralinsa under hele målingen i stedet for å titte på motstanderen nederst på skjermen.",
    "Unngå å sitte for nært webkameraet — vidvinkel forskyver øyeavstanden mot kinnene.",
    "Hold hodet helt frontalt uten å vri deg til siden mens nedtellingen går.",
  ],
  harmoni: [
    "Kombiner rett holdning, frontlys og kamera i øyehøyde — det løfter alle delpoengene samtidig.",
    "Hold et avslappet uttrykk og sitt rolig gjennom de 15 sekundene så målingen blir stabil.",
    "En enkel hudpleierutine, vann og nok søvn gir friskere ansikt og bedre dagsform på kamera.",
  ],
}

const PRAKTISKE_TIPS_PER_DELPOENG_EN: Record<DelpoengId, readonly string[]> = {
  symmetri: [
    "Light from the front (window or lamp behind the screen). Side light makes the calculator think you're two different people.",
    "Square your shoulders and neck. A head tilt reads as asymmetry, not as a vibe.",
    "Keep a relaxed, neutral face. One raised eyebrow is a power move, but the symmetry score hates it.",
  ],
  oyevinkel: [
    "Raise the camera to eye level or just above. Low laptop angle = sad-puppy canthal tilt.",
    "Relax your forehead and look into the lens, not at the screen. Hunter eyes need a target.",
    "Sleep, water and tidy brows do more for your gaze than any filter. Boring, but true.",
  ],
  kjevelinje: [
    "Chin slightly forward and down toward the lens. Portrait photographers swear by it, and it works.",
    "Teeth lightly together, tongue on the roof of your mouth, back straight. Yes, that's mewing. No, we won't make it weird.",
    "A haircut or beard line that frames the jaw is free jawline. Ask your barber, not the algorithm.",
  ],
  midtansikt: [
    "Back up to arm's length. A wide-angle webcam up close stretches the midface like a fish-eye selfie.",
    "Put the camera at eye height so the angle doesn't stretch or squash your midface.",
    "Sleep and water cut puffiness. Your midface will thank you in 4K.",
  ],
  ansiktstredjedeler: [
    "Keep the camera straight ahead at eye level. Looking down into a laptop inflates the forehead in frame.",
    "Play with how your hair frames your forehead. The right cut rebalances the thirds instantly.",
    "Fit your whole head in frame and sit still, so forehead-to-chin reads cleanly.",
  ],
  oyeavstand: [
    "Look into the actual lens during the scan, not at your opponent's tile. We know it's tempting.",
    "Don't lean into a wide-angle webcam. Up close it warps eye spacing like a funhouse mirror.",
    "Keep your head level and centered for the whole countdown. No side-eye.",
  ],
  harmoni: [
    "Straight posture + front light + eye-level camera lifts every sub-score at once. The holy trinity.",
    "Hold a calm, steady face for all 15 seconds. Main-character energy, minimum movement.",
    "Basic skincare, water and actual sleep beat every webcam trick. Looksmaxxing, but make it boring.",
  ],
}

const LIVSSTIL_TIPS: readonly string[] = [
  "Hverdagstips: 7–8 timer søvn og et ekstra glass vann gjør overraskende mye for dagsformen foran kamera.",
  "Hverdagstips: Enkel hudpleie (rens + fuktighetskrem) og ryddige bryn/skjeggkant gir umiddelbart skarpere uttrykk.",
  "Hverdagstips: En klipp eller skjeggform som rammer inn kjeven slår alle kameratriks.",
]

const LIVSSTIL_TIPS_EN: readonly string[] = [
  "Daily tip: 7–8 hours of sleep and an extra glass of water. Lowkey the most underrated looksmax there is.",
  "Daily tip: cleanser + moisturizer and tidy brows or beard edges. Ten minutes, instant upgrade.",
  "Daily tip: a haircut that frames the jaw beats every camera hack. Your barber is your strongest ally.",
]

const KVALITET_TIPS = {
  overeksponert: "Skru ned lyset litt eller flytt deg bort fra sterkt motlys/direkte lampe så bildet ikke blir utvasket.",
  undereksponert: "Slå på en lampe foran deg eller snu deg mot et vindu — kameraet trenger frontlys for å måle riktig.",
  forLangtUnna: "Fyll mer av bildet neste gang — sitt omtrent én armlengde fra kameraet.",
  forNaerme: "Sitt litt lenger unna kameraet (armlengde) så vidvinkelen ikke forvrenger proporsjonene.",
  ustabil: "Hold hodet helt rolig og se rett i linsa gjennom alle 15 sekundene for jevnere måling.",
} as const

const KVALITET_TIPS_EN = {
  overeksponert: "Dial the brightness down or move away from harsh backlight. Right now the image is more flashbang than face.",
  undereksponert: "Turn on a lamp in front of you or face a window. The camera can't measure what it can't see.",
  forLangtUnna: "Fill more of the frame: sit about one arm's length away. Right now you're giving “guy in the background”.",
  forNaerme: "Sit a bit further back (arm's length) so the wide-angle lens doesn't warp your proportions.",
  ustabil: "Keep your head still and look into the lens for all 15 seconds. Less bobblehead, more statue.",
} as const

// ---- Expression verdict summary ----

export type UttrykkDom = {
  id: MogUttrykkId
  navn: string
  tekst: string
  positiv: boolean
}

const UTTRYKK_DOM_TEKSTER: Record<MogUttrykkId, { sterk: string; middels: string }> = {
  "the-rock": {
    sterk: "Kjørte «The Rock»-brynet gjennom nesten hele runden.",
    middels: "Dro fram et stødig «The Rock»-bryn underveis.",
  },
  jegeroyne: {
    sterk: "Holdt Jegerøyne store deler av runden — iskald fokus.",
    middels: "Fikk inn gode Jegerøyne-sekunder underveis.",
  },
  "innsugde-kinn": {
    sterk: "Full Blue Steel med innsugde kinn hele veien.",
    middels: "Lirket inn litt Blue Steel-kinn for ekstra poeng.",
  },
  mewing: {
    sterk: "Mewet hardt og disiplinert gjennom hele målingen.",
    middels: "Holdt kjeven stram med solid mewing-innsats.",
  },
  smiler: {
    sterk: "Klarte ikke la være å glise — kostet dyrebare mog-poeng!",
    middels: "Snek inn et smil underveis som trakk ned litt.",
  },
  "oppblaste-kinn": {
    sterk: "Kjørte ballongkinn store deler av runden.",
    middels: "Blåste opp kinnene underveis og myket opp kjevelinja.",
  },
  "munn-puster": {
    sterk: "Hadde åpen munn gjennom store deler av runden — anti-mewing!",
    middels: "Slapp kjeven litt åpen underveis, noe som kostet poeng.",
  },
  grimase: {
    sterk: "Leverte ren grimase-sabotasje gjennom nesten hele runden.",
    middels: "Rynket nesa eller dro en grimase som dro snittet ned.",
  },
  bytteoyne: {
    sterk: "Kjørte kuleøyne og panikk-aura store deler av runden.",
    middels: "Sperret opp øynene litt for mye underveis.",
  },
  "sur-geip": {
    sterk: "Holdt sur geip gjennom store deler av målingen.",
    middels: "Dro på seg en liten sur geip som kostet poeng.",
  },
}

const UTTRYKK_DOM_TEKSTER_EN: Record<MogUttrykkId, { sterk: string; middels: string }> = {
  "the-rock": {
    sterk: "Held the People's Eyebrow for basically the whole round. The Rock would be proud.",
    middels: "Flashed a solid People's Eyebrow mid-round.",
  },
  jegeroyne: {
    sterk: "Locked in hunter eyes for most of the round. Ice-cold, borderline illegal.",
    middels: "Squeezed in a few seconds of hunter eyes.",
  },
  "innsugde-kinn": {
    sterk: "Full Blue Steel cheek-suck from start to finish. Zoolander felt that.",
    middels: "Snuck in a little Blue Steel for extra points.",
  },
  mewing: {
    sterk: "Mewed with monk-like discipline the whole way through. Tongue posture: elite.",
    middels: "Kept the jaw tight with a respectable mewing effort.",
  },
  smiler: {
    sterk: "Couldn't stop grinning. Happiness is great, but it costs mog points!",
    middels: "A smile slipped out mid-round. Cute. Costly.",
  },
  "oppblaste-kinn": {
    sterk: "Ran full blowfish cheeks for most of the round. Bold strategy.",
    middels: "Puffed the cheeks mid-round and softened the jawline.",
  },
  "munn-puster": {
    sterk: "Mouth open for half the round. The most anti-mewing performance on record.",
    middels: "Let the jaw drop open a bit and lost points.",
  },
  grimase: {
    sterk: "Pure grimace self-sabotage for almost the entire round. Respectfully: why?",
    middels: "A scrunch or grimace snuck in and dragged the average down.",
  },
  bytteoyne: {
    sterk: "Deer-in-headlights eyes for most of the round. Prey aura detected.",
    middels: "Eyes went a little too wide mid-round.",
  },
  "sur-geip": {
    sterk: "Held a heavy frown for most of the scan. Grumpy-cat energy.",
    middels: "Slipped into a frown that cost a few tenths.",
  },
}

/**
 * Summarizes the dominant facial expression held during a 15 s round (or null if the player stayed mostly neutral).
 * Picks the expression with the biggest weighted impact among those held above 0.18 trimmed-mean strength.
 */
export function uttrykkDom(
  uttrykkSnitt?: Partial<Record<MogUttrykkId, number>> | null,
  sprak: "no" | "en" = "no",
): UttrykkDom | null {
  if (!uttrykkSnitt) return null
  let best: { info: (typeof MOG_UTTRYKK)[number]; styrke: number; effekt: number } | null = null
  for (const u of MOG_UTTRYKK) {
    const styrke = uttrykkSnitt[u.id] ?? 0
    if (styrke < 0.18) continue
    const effekt = Math.abs(styrke * u.maks)
    if (!best || effekt > best.effekt) {
      best = { info: u, styrke, effekt }
    }
  }
  if (!best) return null
  const tabell = sprak === "en" ? UTTRYKK_DOM_TEKSTER_EN : UTTRYKK_DOM_TEKSTER
  const t = tabell[best.info.id]
  return {
    id: best.info.id,
    navn: sprak === "en" ? best.info.navnEn : best.info.navn,
    tekst: best.styrke >= 0.48 ? t.sterk : t.middels,
    positiv: best.info.maks > 0,
  }
}

// ---- Over-the-top playful roasts ("disser") ----
// Lighting roasts fire only from the grayscale exposure check and are about the image, never the person's skin.

export const LYS_DISSER: Record<Exclude<LysStatus, "ok">, readonly string[]> = {
  overeksponert: [
    "Kameraet ser bare lys og en vag anelse av et menneske. Skru ned lampa ett hakk.",
    "Overeksponert til tusen — du lyser som en mobilskjerm på 100 % i mørket. Demp lampa litt?",
    "Så utvasket bilde at kameraet trodde det filmet en lyspære. Trekk for gardina før neste runde.",
    "Du skinner så sterkt på kamera at man trenger solbriller for å duellere mot deg. Demp lyset ett hakk.",
    "Det lyset der er rein flashbang. Snu deg litt bort fra vinduet før neste runde!",
  ],
  undereksponert: [
    "Strømprisene kan umulig være så høye at du ikke har råd til én skrivebordslampe?",
    "Du sitter så mørkt at du ser ut som en opplåsbar karakter man ikke har råd til ennå.",
    "Batman ringte og spurte om han kan få tilbake hula si. Slå på taklampa før neste runde!",
  ],
}

export const LYS_DISSER_EN: Record<Exclude<LysStatus, "ok">, readonly string[]> = {
  overeksponert: [
    "Overexposed to the moon. You're glowing like a phone at 100% brightness at 3 AM.",
    "So washed out the webcam thought it was filming a lightbulb. Close the blinds a bit!",
    "That lighting is a literal flashbang. Turn away from the window before the rematch.",
    "Your opponent needs sunglasses just to duel you. Dial the lamp back one notch.",
    "The camera saw pure light and the vague outline of a person. Heaven called; it wants its glow back.",
    "Main-character lighting, except the main character is the sun. Dim it a little.",
  ],
  undereksponert: [
    "Electricity can't be THAT expensive. Treat yourself to one desk lamp.",
    "Sitting so deep in the dark you look like a locked character nobody has unlocked yet.",
    "Batman called. He wants his cave back. Flip a light on before the next round!",
    "Lowkey horror-movie lighting. The calculator got scared and left.",
    "Giving “anonymous witness in a true-crime doc”. Front light, please.",
    "The webcam is measuring pure vibes and a faint outline. Lamp. Now.",
  ],
}

export const DELPOENG_DISSER: Record<DelpoengId, readonly string[]> = {
  oyevinkel: [
    "Negativ øyevinkel? Kanthoplastikk i Tyrkia, 2-for-1.",
    "Øynene peker nedover som mandag morgen i november. Prøv høyere kamera før du bestiller fly til Istanbul.",
    "Øyevinkelen skriker «trenger dobbel espresso». Løft linsa litt — eller kjøp en rull med teip.",
    "Øyekrokene henger så tungt at tyngdekraften burde betale husleie. Løft kameraet opp i øyehøyde!",
    "Øyevinkelen sa god natt midt på dagen. Kamera i øyehøyde og litt skarpere blikk neste runde!",
  ],
  kjevelinje: [
    "Kjevelinje: bestill kjeveoperasjon. Eller tygg tyggis i fire timer om dagen.",
    "Kjeven tok egenmelding i dag. På tide med mewing-maraton på YouTube klokka 03:00.",
    "Haka gikk i dekning bak halsen. Strekk den frem neste runde — eller invester i industri-tyggegummi.",
    "Kjevelinja var så myk at kameraet trodde du var en fersk hvetebolle. Skyv haka ørlite frem!",
    "Halsen og haka har slått seg sammen til én kommune. Rett ryggen og løft kameraet litt opp!",
    "Kjeven møtte ikke opp på jobb i dag. Én pakke Extra om dagen og haka litt frem neste runde!",
    "Ingen skarpe kanter funnet — super trygt for småbarn, men dårlig for moggen. Stram til!",
    "Kjevelinja bufrer fortsatt. Hake frem, tunga opp og prøv igjen!",
  ],
  symmetri: [
    "Picasso ringte — karakteren fra maleriet hans har rømt.",
    "Symmetrien har to forskjellige postnumre. Slå på lyset forfra før kalkulatoren blir sjøsyk.",
    "Ansiktet ditt ser ut som det ble satt sammen uten IKEA-bruksanvisning. Rett opp hodet og lyset!",
    "Venstre og høyre halvdel jobber i forskjellige tidssoner. Rett opp hodet og skru på frontlys!",
    "Speilbildet ditt tok en kreativ frihet. Sitt rett foran linsa med jevnt lys neste runde!",
  ],
  midtansikt: [
    "Lang vei fra øyne til overleppe — enten er det kameraet helt oppi nesa, eller så må vi ringe en arkitekt.",
    "Fra øyne til overleppe må man nesten betale bompenger underveis. Gå ett skritt bakover fra linsa!",
    "Vidvinkelen dro midtansiktet ditt inn i neste uke. Én armlengde fra kameraet redder deg!",
    "Midtansiktet søkte om egen bussrute. Litt mer avstand til kameraet gjør underverker!",
  ],
  ansiktstredjedeler: [
    "Panne, nese og hake krangler om kvadratmeterne. Ny sveis eller høyere kamera anbefales umiddelbart.",
    "Ansiktstredjedelene gikk ikke opp i 3-gangen. Pannelugg-sesongen starter i morgen.",
    "Én tredjedel forsynte seg dobbelt på buffeten og lot de to andre sulte. Løft kameraet opp!",
    "Tredjedelene ser ut som når noen deler en kake i mørket. Sitt rett foran linsa neste runde!",
    "Panna og haka fikk aldri samme budsjett. Hold kameraet i øyehøyde så blir fordelinga mye jevnere!",
    "Laptop-på-fanget-vinkel oppdaget. Tredjedelene har sendt inn en klage.",
  ],
  oyeavstand: [
    "Øynene dine har enten langdistanseforhold eller deler én liten hybel. Sitt litt lenger fra linsa!",
    "Den øyeavstanden … bruk solbriller du.",
  ],
  harmoni: [
    "Leonardo da Vinci prøvde å tegne deg og endte opp med abstrakt kunst. Frontlys hjelper!",
    "Det gyldne snitt så på kalkulatoren og ba om sykemelding. Rett lys og rolig blikk neste runde!",
    "Alle delene er fine hver for seg — de bare glemte å bli enige om felles gruppeprosjekt.",
    "Geometrien kjører jazzimprovisasjon i dag. Prøv nøytralt blikk i øyehøyde på omkampen!",
  ],
}

export const DELPOENG_DISSER_EN: Record<DelpoengId, readonly string[]> = {
  oyevinkel: [
    "Negative canthal tilt? Two-for-one flights to Turkey incoming. (Or just raise the webcam.)",
    "Eyes sloping like a Monday morning in November. Raise the camera before booking Istanbul.",
    "That eye tilt screams “needs a double espresso”. Lift the lens to eye level.",
    "Gravity is charging rent on those eye corners. Camera up, lock in.",
    "Hunter eyes? More like hunted eyes. Camera at eye level and run it back.",
    "The canthal tilt clocked out early today. Prop the laptop on some books, king.",
    "Your eyes said “it's over”. A taller camera says “we're so back”.",
  ],
  kjevelinje: [
    "Jawline status: called in sick. Time for a 3 AM YouTube mewing marathon.",
    "Chin went into witness protection behind the neck. Push it slightly forward next round!",
    "Jawline so soft the webcam flagged it as a fresh brioche bun. Sit up and lock in.",
    "Zero sharp edges detected. Completely toddler-safe, terrible for the mog.",
    "Your neck and chin just merged into one municipality. Raise the camera a notch!",
    "The jawline is still buffering. Chin forward, tongue up, try again.",
    "Jaw surgery consult booked for Tuesday. Or, you know, chew gum and sit up straight.",
    "Mewing streak: 0 days. The calculator noticed.",
  ],
  symmetri: [
    "Picasso called — one of his portraits walked out of the museum.",
    "Your left and right sides live in different zip codes. Front lighting, please!",
    "Assembled without reading the IKEA manual. Level your head and light from the front.",
    "Left side and right side are running on different time zones. Straighten up!",
    "Your mirror image took some creative liberties. Center up in even light next round.",
    "One side lit, the other side in witness protection. Fix the lamp, fix the symmetry.",
    "Head tilt detected. Cute in a selfie, fatal in a mog battle.",
  ],
  midtansikt: [
    "Long road from eyes to upper lip. Either the webcam is glued to your nose or we need an architect.",
    "You practically need a toll pass to get from eyes to upper lip. Step back from the lens!",
    "That wide-angle lens stretched your midface into next week. Back up one arm's length.",
    "Your midface just applied for its own bus route. A little more camera distance works wonders.",
    "Fish-eye lens moment. You're too close, bestie. Scoot back.",
    "The webcam is so close it can read your thoughts. Arm's length, please.",
  ],
  ansiktstredjedeler: [
    "Forehead, nose and chin are fighting over square footage. Raise the camera immediately.",
    "One third went back for seconds at the buffet and left the other two starving.",
    "Those thirds look like a birthday cake sliced in the dark. Eye-level camera next round!",
    "The thirds didn't divide by three today. Bangs season starts tomorrow.",
    "Laptop-on-lap angle detected. The thirds have filed a formal complaint.",
  ],
  oyeavstand: [
    "Your eyes are either in a long-distance relationship or sharing a studio apartment. Back up from the lens!",
    "The wide-angle lens did something to your eye spacing. Honestly? Sunglasses. Instant aura.",
    "Eye spacing reading: inconclusive. The webcam is blaming itself, and so are we.",
  ],
  harmoni: [
    "Leonardo da Vinci tried sketching you and accidentally invented abstract art. Front light helps!",
    "The golden ratio looked at the calculator and called in sick. Eye-level camera next round.",
    "Every feature is solid solo. They just forgot to coordinate the group project.",
    "Your facial geometry is playing free-form jazz today. Calm, neutral face on the rematch.",
    "The vibes are there. The math is not. Classic.",
    "Harmony score: a group chat with no admin. Everyone's talking, nobody's agreeing.",
  ],
}

export const COOKED_DISSER: readonly string[] = [
  "Du er cooked … kom deg på seminar med Datingcoach Norge.",
  "Noen må jo dra ned snittet for resten av oss.",
  "Det her kvalifiserer nesten til egenmelding.",
  "Bare lukk kameraet og lat som denne runden aldri skjedde.",
]

export const COOKED_DISSER_EN: readonly string[] = [
  "You are officially cooked. Time to sign up for a looksmaxxing bootcamp.",
  "Hey, someone has to keep the bell curve humble for the rest of us.",
  "That score practically qualifies for a paid sick day.",
  "Close the webcam and pretend this round never happened.",
  "It's so over. (One rematch and it's so back. That's how this works.)",
  "Not you getting mogged on your own Wi-Fi.",
  "The calculator didn't roast you. It just quietly logged off.",
  "Chopped, screwed and the aura is on airplane mode. Rematch?",
]

export type TipsOgDiss = {
  /** 2–3 practical, constructive tips based on capture quality and weakest sub-scores. */
  tips: string[]
  /** One clearly absurd, playful roast line. */
  diss: string
  /** Whether the roast came from the lighting check (only exposure, never skin colour). */
  dissFraLys: boolean
}

/**
 * Deterministically picks 2–3 practical tips and 1 over-the-top roast line for a duel result.
 * Lighting roasts are triggered ONLY by overexposed/underexposed grayscale luminance, never by skin colour.
 */
export function lagTipsOgDiss(input: {
  delpoeng: DelpoengKart
  lysStatus: LysStatus
  kvalitet?: Partial<KvalitetStats>
  /** Final 0–10 score — triggers general "cooked" roasts when very low (< 4.5). */
  total?: number
  /** Points lost by in a 1v1 duel (> 0 when the opponent won). */
  moggetMed?: number
  fro: string
  sprak?: "no" | "en"
}): TipsOgDiss {
  const { delpoeng, lysStatus, kvalitet, total, moggetMed, fro, sprak = "no" } = input
  const en = sprak === "en"
  const kvalTips = en ? KVALITET_TIPS_EN : KVALITET_TIPS
  const delTips = en ? PRAKTISKE_TIPS_PER_DELPOENG_EN : PRAKTISKE_TIPS_PER_DELPOENG
  const livTips = en ? LIVSSTIL_TIPS_EN : LIVSSTIL_TIPS
  const lysDisser = en ? LYS_DISSER_EN : LYS_DISSER
  const cookedDisser = en ? COOKED_DISSER_EN : COOKED_DISSER
  const delDisser = en ? DELPOENG_DISSER_EN : DELPOENG_DISSER

  const svakeste = svakesteDelpoeng(delpoeng)
  const tips: string[] = []

  const leggTil = (t: string) => {
    if (!tips.includes(t)) tips.push(t)
  }

  // 1. Capture quality / lighting tip first if relevant.
  if (lysStatus === "overeksponert") {
    leggTil(kvalTips.overeksponert)
  } else if (lysStatus === "undereksponert") {
    leggTil(kvalTips.undereksponert)
  } else if (kvalitet?.snittIpdAndel !== undefined && kvalitet.snittIpdAndel > 0 && kvalitet.snittIpdAndel < 0.14) {
    leggTil(kvalTips.forLangtUnna)
  } else if (kvalitet?.snittIpdAndel !== undefined && kvalitet.snittIpdAndel > 0.38) {
    leggTil(kvalTips.forNaerme)
  } else if (kvalitet?.stabilitet !== undefined && kvalitet.stabilitet > 0.55) {
    leggTil(kvalTips.ustabil)
  }

  // 2. Practical tips for the weakest sub-scores.
  for (let i = 0; i < svakeste.length && tips.length < 3; i++) {
    const id = svakeste[i]
    const kandidat = velgMedFro(delTips[id], `${fro}:tips:${id}:${i}`)
    leggTil(kandidat)
  }

  // 3. Ensure at least one light lifestyle tip if we still have room (up to 3 tips total).
  if (tips.length < 3) {
    leggTil(velgMedFro(livTips, `${fro}:livsstil`))
  }

  // Roast selection: lighting roast takes precedence when exposure is genuinely blown out or dark.
  if (lysStatus === "overeksponert" || lysStatus === "undereksponert") {
    return {
      tips: tips.slice(0, 3),
      diss: velgMedFro(lysDisser[lysStatus], `${fro}:lys:${lysStatus}`),
      dissFraLys: true,
    }
  }

  // Hard-mogged (lost by >= 1.5 pts) or low total (< 4.5): deliver a general "cooked" roast.
  const hardtMogget = moggetMed !== undefined && moggetMed >= 1.5
  const lavScore = total !== undefined && total < 4.5
  if (hardtMogget || lavScore) {
    return {
      tips: tips.slice(0, 3),
      diss: velgMedFro(cookedDisser, `${fro}:cooked`),
      dissFraLys: false,
    }
  }

  // Prefer more intuitive categories over facial thirds and eye spacing unless they are clearly far weaker.
  const hovedKandidater = svakeste.filter((id) => id !== "ansiktstredjedeler" && id !== "oyeavstand")
  let dissKategori = svakeste[0]
  const beholdSpesial =
    (dissKategori === "ansiktstredjedeler" || dissKategori === "oyeavstand") &&
    (!hovedKandidater[0] || delpoeng[hovedKandidater[0]] - delpoeng[dissKategori] >= (dissKategori === "oyeavstand" ? 2.2 : 1.8))

  if (!beholdSpesial && hovedKandidater.length > 0) {
    const forste = hovedKandidater[0]
    const andre = hovedKandidater[1]
    // Rotate deterministically between the two weakest categories across rematches when they are close (<= 0.8 pts).
    if (andre && delpoeng[andre] - delpoeng[forste] <= 0.8) {
      dissKategori = velgMedFro([forste, andre], `${fro}:kategori`)
    } else {
      dissKategori = forste
    }
  }

  return {
    tips: tips.slice(0, 3),
    diss: velgMedFro(delDisser[dissKategori], `${fro}:diss:${dissKategori}`),
    dissFraLys: false,
  }
}

export const ANSVARSFRASKRIVELSE_PAAMINNELSE =
  "Husk: Alt her er tull — ingen vitenskap, ingen opptak, og tallene sier null om verdien din."

export const ANSVARSFRASKRIVELSE_PAAMINNELSE_EN =
  "Reminder: this is all a joke. Zero science, zero recordings, and these numbers say nothing about your worth. Touch grass, then rematch."
