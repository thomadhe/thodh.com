// The "Pokerhender" reference shown in the lobby and on the entry page: every hand from best to worst, with an
// example hand (card codes as in kort.ts) where the first `kjerne` cards make the hand and the rest are kickers.

import type { HandKategori } from "./kort"

export type HandEksempel = { kategori: HandKategori; navn: string; navnEn: string; tekst: string; tekstEn: string; kort: number[]; kjerne: number }

export const POKERHENDER: readonly HandEksempel[] = [
  { kategori: 8, navn: "Royal flush", navnEn: "Royal flush", tekst: "Ess til ti i samme farge.", tekstEn: "Ace down to ten, all the same suit.", kort: [12, 11, 10, 9, 8], kjerne: 5 },
  { kategori: 8, navn: "Straight flush", navnEn: "Straight flush", tekst: "Fem på rad i samme farge.", tekstEn: "Five in a row, all the same suit.", kort: [20, 19, 18, 17, 16], kjerne: 5 },
  { kategori: 7, navn: "Fire like", navnEn: "Four of a kind", tekst: "Fire kort med samme verdi.", tekstEn: "Four cards of the same rank.", kort: [11, 24, 37, 50, 5], kjerne: 4 },
  { kategori: 6, navn: "Fullt hus", navnEn: "Full house", tekst: "Tre like og et par.", tekstEn: "Three of a kind plus a pair.", kort: [10, 23, 36, 41, 2], kjerne: 5 },
  { kategori: 5, navn: "Flush", navnEn: "Flush", tekst: "Fem kort i samme farge.", tekstEn: "Five cards of the same suit.", kort: [38, 35, 32, 30, 26], kjerne: 5 },
  { kategori: 4, navn: "Straight", navnEn: "Straight", tekst: "Fem på rad i blandede farger. Ess kan også være lavt (A-2-3-4-5).", tekstEn: "Five in a row, mixed suits. The ace can play low too (A-2-3-4-5).", kort: [47, 33, 6, 18, 43], kjerne: 5 },
  { kategori: 3, navn: "Tre like", navnEn: "Three of a kind", tekst: "Tre kort med samme verdi.", tekstEn: "Three cards of the same rank.", kort: [5, 18, 31, 50, 0], kjerne: 3 },
  { kategori: 2, navn: "To par", navnEn: "Two pair", tekst: "To forskjellige par.", tekstEn: "Two different pairs.", kort: [9, 35, 16, 42, 12], kjerne: 4 },
  { kategori: 1, navn: "Ett par", navnEn: "One pair", tekst: "To kort med samme verdi.", tekstEn: "Two cards of the same rank.", kort: [21, 8, 37, 43, 14], kjerne: 2 },
  { kategori: 0, navn: "Høyt kort", navnEn: "High card", tekst: "Ingenting av det over: høyeste kort teller.", tekstEn: "None of the above: your highest card plays.", kort: [51, 36, 7, 17, 40], kjerne: 1 },
]

export const POKERREGLER: readonly { tittel: string; tittelEn: string; tekst: string; tekstEn: string }[] = [
  {
    tittel: "Blinds",
    tittelEn: "Blinds",
    tekst: "Før kortene deles ut, legger spilleren til venstre for dealeren liten blind og den neste stor blind (det dobbelte). Med to spillere legger dealeren liten blind.",
    tekstEn: "Before the deal, the player left of the dealer posts the small blind and the next one the big blind (twice as much). Heads-up, the dealer posts the small blind.",
  },
  {
    tittel: "Fire innsatsrunder",
    tittelEn: "Four betting rounds",
    tekst: "Preflop med dine to egne kort, så floppen (tre felles kort), turn (ett til) og river (det siste). De beste fem kortene av dine to og de fem på bordet vinner.",
    tekstEn: "Preflop with your two hole cards, then the flop (three shared cards), the turn (one more) and the river (the last one). The best five cards from your two and the five on the board win.",
  },
  {
    tittel: "Din tur",
    tittelEn: "Your turn",
    tekst: "Check: stå over når ingen har satset. Call: følg innsatsen. Bet eller raise: øk, minst like mye som forrige økning. Fold: kast kortene og stå over resten av hånden.",
    tekstEn: "Check: pass when nobody has bet. Call: match the bet. Bet or raise: put in more, at least as much as the last raise. Fold: toss your cards and sit out the rest of the hand.",
  },
  {
    tittel: "All-in",
    tittelEn: "All-in",
    tekst: "Du kan alltid sette inn alt du har. Du vinner bare det du selv har matchet, og resten havner i en sidepott mellom de andre.",
    tekstEn: "You can always shove everything you have. You only win what you matched yourself, and the rest goes into a side pot between the others.",
  },
  {
    tittel: "Maks én rebuy",
    tittelEn: "One rebuy max",
    tekst: "Går du tom for sjetonger, kan du kjøpe deg inn én gang til med startstacken mellom to hender. Kveldens regnskap viser netto.",
    tekstEn: "Out of chips? You can buy back in once more for the starting stack between hands. The session ledger shows who's up and down.",
  },
]
