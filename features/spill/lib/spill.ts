/** Daily games: one puzzle per day, with calendar and stored results. */
export type SpillId = "mer-eller-mindre" | "anelseslos" | "stavebien" | "sanglos" | "omriss" | "canvas" | "soket" | "emovi" | "rusle" | "tilkoblinger" | "havet" | "heksagonal-jakt" | "67-stegern" | "gjettelos" | "millionaern"
/** Core daily games featured on the front page and top of /spill; the rest live in the "Flere spill" folder. */
export const HOVED_SPILL_IDER = [
  "mer-eller-mindre",
  "anelseslos",
  "omriss",
  "67-stegern",
  "gjettelos",
] as const satisfies readonly SpillId[]

export function erHovedSpill(id: SpillId): boolean {
  return (HOVED_SPILL_IDER as readonly string[]).includes(id)
}

/** Free-play quizzes without a daily puzzle. */
export type QuizId = "verdens-land" | "hovedsteder"
/** Standalone multiplayer duels without a daily puzzle. */
export type DuellSpillId = "moggern" | "poker"
/** Free-play games tied to the YouTube videos: no daily puzzle, no leaderboard, only a personal record on the device. */
export type VideoSpillId = "blinkern"
/** Every game with its own page under /spill. */
export type AlleSpillId = SpillId | QuizId | DuellSpillId | VideoSpillId

export type Spill<Id extends string = SpillId> = {
  id: Id
  navn: string
  href: string
  kort: string
  regel: string
  en: {
    navn: string
    kort: string
    regel: string
  }
  ikon: string
  /**
   * Tailwind classes for the game's accent tile, at least 4.5:1. .spill-mork flips the neutral scale and some tints
   * (emerald-700/800, amber-200, rose-700 …), so use text-blekk for dark text and hex values for those shades.
   */
  farge: string
  /** First day with a puzzle, for games that came after the shared START_DATO. */
  start?: string
}

export const spill: Spill[] = [
  {
    id: "mer-eller-mindre",
    navn: "Mer eller Mindre",
    href: "/spill/mer-eller-mindre",
    kort: "Hva er størst?",
    regel: "Velg den som har mest. Fem kategorier, fem runder.",
    en: {
      navn: "More or Less",
      kort: "Which one is bigger?",
      regel: "Pick the higher one. Five categories, five rounds.",
    },
    ikon: "⇅",
    farge: "bg-[#047857] text-white",
  },
  {
    id: "anelseslos",
    navn: "Anelsesløs",
    href: "/spill/anelseslos",
    kort: "Finn det hemmelige ordet.",
    regel: "Gjett engelske ord. Tallet viser hvor nær du er – 1 er riktig.",
    en: {
      navn: "Clueless",
      kort: "Find the secret word.",
      regel: "Guess English words. The number shows how close you are — 1 is the answer.",
    },
    ikon: "?",
    farge: "bg-amber-500 text-blekk",
  },
  {
    id: "stavebien",
    navn: "Stavebien",
    href: "/spill/stavebien",
    kort: "Hør ordet. Stav det.",
    regel: "Fem engelske ord, fra lett til vanskelig. Tre liv.",
    en: {
      navn: "Spelling Bee",
      kort: "Hear the word. Spell it.",
      regel: "Five English words, from easy to hard. Three lives.",
    },
    ikon: "Aa",
    farge: "bg-yellow-300 text-blekk",
  },
  {
    id: "sanglos",
    navn: "Sangløs",
    href: "/spill/sanglos",
    kort: "Kjenner du låta på 0,13 sekunder?",
    regel: "Gjett låta. Hver feil gir deg litt mer av den.",
    en: {
      navn: "Songless",
      kort: "Name the song in 0.13 seconds?",
      regel: "Guess the track. Each miss unlocks a bit more of it.",
    },
    ikon: "♪",
    farge: "bg-violet-600 text-white",
  },
  {
    id: "omriss",
    navn: "Omriss",
    href: "/spill/omriss",
    kort: "Hvilket land er dette?",
    regel: "Gjett landet ut fra formen. Seks forsøk, med avstand og retning som hint.",
    en: {
      navn: "Outline",
      kort: "Which country is this?",
      regel: "Guess the country from its silhouette. Six tries, with distance and direction hints.",
    },
    ikon: "◆",
    farge: "bg-sky-500 text-blekk",
  },
  {
    id: "canvas",
    navn: "Canvas",
    href: "/spill/canvas",
    kort: "Hvilket flagg skjuler seg bak rutene?",
    regel: "Gjett landet bak flagget. Første gjetning er i blinde, og for hvert feil svar åpner flere ruter seg. Seks forsøk.",
    en: {
      navn: "Canvas",
      kort: "Which flag hides behind the tiles?",
      regel: "Guess the country behind the flag. Your first guess is blind, and each miss reveals more tiles. Six tries.",
    },
    ikon: "▦",
    farge: "bg-rose-600 text-white",
  },
  {
    id: "soket",
    navn: "Søket",
    href: "/spill/soket",
    kort: "Hva søker folk egentlig etter?",
    regel: "Gjett ordet som fullfører søket. Grønt og gult som i Wordle, seks forsøk.",
    en: {
      navn: "The Search",
      kort: "What are people actually searching for?",
      regel: "Guess the word that completes the search query. Green and yellow like Wordle, six tries.",
    },
    ikon: "⌕",
    farge: "bg-blue-500 text-blekk",
  },
  {
    id: "emovi",
    navn: "Emovi",
    href: "/spill/emovi",
    kort: "Fem emojier, én film.",
    regel: "Gjett filmen. Tre liv: feil svar og hint koster ett liv hver.",
    en: {
      navn: "Emovi",
      kort: "Five emojis, one movie.",
      regel: "Guess the movie. Three lives: wrong guesses and hints cost one life each.",
    },
    ikon: "🎬",
    farge: "bg-orange-400 text-blekk",
  },
  {
    id: "rusle",
    navn: "Rusle",
    href: "/spill/rusle",
    kort: "Fra ett land til et annet, over landegrensene.",
    regel: "Nevn landene imellom. Jo nærmere korteste vei, jo bedre.",
    en: {
      navn: "Wander",
      kort: "Travel from one country to another across land borders.",
      regel: "Name the countries in between. Closer to the shortest path scores higher.",
    },
    ikon: "↝",
    farge: "bg-teal-500 text-blekk",
  },
  {
    id: "tilkoblinger",
    navn: "Tilkoblinger",
    href: "/spill/tilkoblinger",
    kort: "Seksten ruter, fire grupper.",
    regel: "Finn fire grupper på fire: ett land vist på fire måter, eller fire land med noe til felles. Fire feil, og det er over.",
    en: {
      navn: "Connections",
      kort: "Sixteen tiles, four groups.",
      regel: "Find four groups of four: one country shown four ways, or four countries with something in common. Four mistakes and it's over.",
    },
    ikon: "▤",
    farge: "bg-fuchsia-600 text-white",
  },
  {
    id: "havet",
    navn: "Havet",
    href: "/spill/havet",
    kort: "Ni land, ni kategorier. Hvor passer de best?",
    regel: "Plasser hvert land i en kategori. Hver kategori brukes én gang, og du kan ikke angre.",
    en: {
      navn: "The Ocean",
      kort: "Nine countries, nine categories. Where do they fit best?",
      regel: "Assign each country to a category. Every category is used once, with no undo.",
    },
    ikon: "≋",
    farge: "bg-blue-600 text-white",
  },
  {
    id: "heksagonal-jakt",
    navn: "Heksagonal Jakt",
    href: "/spill/heksagonal-jakt",
    kort: "Finn stedene på kartet.",
    regel: "Trykk på sekskanten der stedet ligger. Varmt eller kaldt forteller hvor nær du er.",
    en: {
      navn: "Hex Hunt",
      kort: "Find the places on the map.",
      regel: "Tap the hexagon where the place is located. Hot or cold tells you how close you are.",
    },
    ikon: "⬢",
    farge: "bg-orange-500 text-blekk",
  },
  {
    id: "67-stegern",
    navn: "6/7-Stegern",
    href: "/spill/67-stegern",
    kort: "Sjeldne svar, lange hopp.",
    regel: "Nevn noe som passer. Jo sjeldnere svaret er, jo lengre hopper Stegern. Husker du svaret ditt når spørsmål 6 spør, får du en finale.",
    en: {
      navn: "6/7-Stegern",
      kort: "Rare answers, long leaps.",
      regel: "Name something that fits. The rarer the answer, the further Stegern leaps. Remember your answer for question 6 to reach the finale.",
    },
    ikon: "67",
    farge: "bg-[#2b2d31] text-lime-400",
    start: "2026-11-02",
  },
  {
    id: "gjettelos",
    navn: "Gjetteløs",
    href: "/spill/gjettelos",
    kort: "Hvor mange? Hvor høy? Hvilket år?",
    regel: "Fem tallspørsmål. Gjett så nær du kan: riktig gir 100 poeng, dobbelt eller halvparten 69,8, og 10× bom 31,4.",
    en: {
      navn: "Guessless",
      kort: "How many? How tall? What year?",
      regel: "Five number questions. Guess as close as you can: exact gives 100 points, double or half gives 69.8, and 10× off gives 31.4.",
    },
    ikon: "≈",
    farge: "bg-indigo-400 text-blekk",
    start: "2026-11-16",
  },
  {
    id: "millionaern",
    navn: "Millionærn",
    href: "/spill/millionaern",
    kort: "Femten spørsmål opp til millionen.",
    regel: "Femten spørsmål, fra lett til svært vanskelig, med fire svar å velge mellom. Ett feil svar, og runden er over. Den som kommer lengst, vinner dagen.",
    en: {
      navn: "Millionaire",
      kort: "Fifteen questions up to the million.",
      regel: "Fifteen questions, from easy to very hard, with four answers to pick from. One wrong answer and the run is over. Whoever climbs furthest wins the day.",
    },
    ikon: "kr",
    farge: "bg-amber-300 text-blekk",
    start: "2026-12-06",
  },
]

export const quizer: Spill<QuizId>[] = [
  {
    id: "verdens-land",
    navn: "Verdens Land",
    href: "/spill/verdens-land",
    kort: "Hvor mange av verdens 197 land klarer du?",
    regel: "Skriv land. 15 minutter.",
    en: {
      navn: "World Countries",
      kort: "How many of the world's 197 countries can you name?",
      regel: "Type countries. 15 minutes.",
    },
    ikon: "◍",
    farge: "bg-cyan-400 text-blekk",
  },
  {
    id: "hovedsteder",
    navn: "Hovedsteder",
    href: "/spill/hovedsteder",
    kort: "Hovedstaden i alle verdens land.",
    regel: "Skriv hovedsteder. 15 minutter.",
    en: {
      navn: "Capitals",
      kort: "The capital of every country in the world.",
      regel: "Type capitals. 15 minutes.",
    },
    ikon: "★",
    farge: "bg-fuchsia-400 text-blekk",
  },
]

export const duellSpill: Spill<DuellSpillId>[] = [
  {
    id: "moggern",
    navn: "Moggern",
    href: "/spill/moggern",
    kort: "1v1 kameraduell med venner.",
    regel: "Gå inn i et privat rom med én venn, slå på kameraet og hold blikket i 15 sekunder. Alt er tull, video går direkte mellom nettleserne og ingenting lagres.",
    en: {
      navn: "Moggern",
      kort: "1v1 camera duel with friends.",
      regel: "Join a private room with a friend, turn on your camera, and hold eye contact for 15 seconds. It's all for laughs — video goes directly between browsers and nothing is stored.",
    },
    ikon: "◈",
    farge: "bg-lime-400 text-blekk",
  },
  {
    id: "poker",
    navn: "Poker",
    href: "/spill/poker",
    kort: "Texas Hold'em rundt et privat bord med venner.",
    regel: "2–8 spillere med egne pikselkarakterer, sjetonger og kveldens regnskap. Ingen ekte penger, ingen kameraer — bare ren, rask poker.",
    en: {
      navn: "Poker",
      kort: "Texas Hold'em around a private table with friends.",
      regel: "2–8 players with custom pixel characters, play chips, and a session ledger. No real money, no cameras — just clean, fast poker.",
    },
    ikon: "♠",
    farge: "bg-[#065f46] text-[#fde68a]",
  },
]

export const videoSpill: Spill<VideoSpillId>[] = [
  {
    id: "blinkern",
    navn: "Blinkern",
    href: "/spill/blinkern",
    kort: "Stopp lyset. Ta potten, eller press lykken.",
    regel: "Trykk Stopp når lyset står på en god rute. Du har tre snurr, og noen ruter gir flere. Konk tømmer potten, og tre konk er slutt. Etter 40 snurr er sendetiden ute. Etter hvert snurr velger du: snurr igjen eller ta med deg potten.",
    en: {
      navn: "Blinker",
      kort: "Stop the light. Take the pot, or push your luck.",
      regel: "Press Stop while the light is on a good tile. You get three spins, and some tiles give more. Bust empties the pot, and three busts end the game. After 40 spins the show is out of airtime. After each spin you choose: spin again or walk away with the pot.",
    },
    ikon: "✦",
    farge: "bg-pink-400 text-blekk",
  },
]

export function finnSpill(id: AlleSpillId): Spill<AlleSpillId> {
  return [...spill, ...quizer, ...duellSpill, ...videoSpill].find((s) => s.id === id)!
}

export function spillTekst(s: Spill<AlleSpillId>, sprak: "no" | "en") {
  return sprak === "en" ? s.en : { navn: s.navn, kort: s.kort, regel: s.regel }
}
