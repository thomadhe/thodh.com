// The "Pokerhender" reference shown in the lobby and on the entry page: every hand from best to worst, with an
// example hand (card codes as in kort.ts) where the first `kjerne` cards make the hand and the rest are kickers.

import type { HandKategori } from "./kort"

export type HandEksempel = { kategori: HandKategori; navn: string; tekst: string; kort: number[]; kjerne: number }

export const POKERHENDER: readonly HandEksempel[] = [
  { kategori: 8, navn: "Royal flush", tekst: "Ess til ti i samme farge.", kort: [12, 11, 10, 9, 8], kjerne: 5 },
  { kategori: 8, navn: "Straight flush", tekst: "Fem på rad i samme farge.", kort: [20, 19, 18, 17, 16], kjerne: 5 },
  { kategori: 7, navn: "Fire like", tekst: "Fire kort med samme verdi.", kort: [11, 24, 37, 50, 5], kjerne: 4 },
  { kategori: 6, navn: "Fullt hus", tekst: "Tre like og et par.", kort: [10, 23, 36, 41, 2], kjerne: 5 },
  { kategori: 5, navn: "Flush", tekst: "Fem kort i samme farge.", kort: [38, 35, 32, 30, 26], kjerne: 5 },
  { kategori: 4, navn: "Straight", tekst: "Fem på rad i blandede farger. Ess kan også være lavt (A-2-3-4-5).", kort: [47, 33, 6, 18, 43], kjerne: 5 },
  { kategori: 3, navn: "Tre like", tekst: "Tre kort med samme verdi.", kort: [5, 18, 31, 50, 0], kjerne: 3 },
  { kategori: 2, navn: "To par", tekst: "To forskjellige par.", kort: [9, 35, 16, 42, 12], kjerne: 4 },
  { kategori: 1, navn: "Ett par", tekst: "To kort med samme verdi.", kort: [21, 8, 37, 43, 14], kjerne: 2 },
  { kategori: 0, navn: "Høyt kort", tekst: "Ingenting av det over: høyeste kort teller.", kort: [51, 36, 7, 17, 40], kjerne: 1 },
]

export const POKERREGLER: readonly { tittel: string; tekst: string }[] = [
  {
    tittel: "Blinds",
    tekst: "Før kortene deles ut, legger spilleren til venstre for dealeren liten blind og den neste stor blind (det dobbelte). Med to spillere legger dealeren liten blind.",
  },
  {
    tittel: "Fire innsatsrunder",
    tekst: "Preflop med dine to egne kort, så floppen (tre felles kort), turn (ett til) og river (det siste). De beste fem kortene av dine to og de fem på bordet vinner.",
  },
  {
    tittel: "Din tur",
    tekst: "Check: stå over når ingen har satset. Call: følg innsatsen. Bet eller raise: øk, minst like mye som forrige økning. Fold: kast kortene og stå over resten av hånden.",
  },
  { tittel: "All-in", tekst: "Du kan alltid sette inn alt du har. Du vinner bare det du selv har matchet, og resten havner i en sidepott mellom de andre." },
  { tittel: "Maks én rebuy", tekst: "Går du tom for sjetonger, kan du kjøpe deg inn én gang til med startstacken mellom to hender. Kveldens regnskap viser netto." },
]
