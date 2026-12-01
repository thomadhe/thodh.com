// What Chess for two shows, in the site language. The game state keeps its Norwegian texts (the online game server
// writes them too), so English is made from them here, when they are shown.
import { colorName, pieceNames } from './game-logic.mjs';
import { erEngelsk, t } from './sprak.mjs';

const BRIKKER_EN = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const FARGE_NO = { Hvit: 'w', Svart: 'b' };
const BRIKKE_NO = Object.fromEntries(Object.entries(pieceNames).map(([type, navn]) => [navn, type]));

export const fargeNavn = color => t(colorName(color), color === 'w' ? 'White' : 'Black');
export const brikkeNavn = type => t(pieceNames[type], BRIKKER_EN[type]);

const fargeEn = navn => (FARGE_NO[navn] === 'b' ? 'Black' : FARGE_NO[navn] === 'w' ? 'White' : navn);
const brikkeEn = navn => BRIKKER_EN[BRIKKE_NO[navn]] ?? navn;
const artikkel = ord => (/^[aeiou]/.test(ord) ? 'an' : 'a');

const GRUNNER = { 'ved å slå kongen': 'by capturing the king', 'på tid': 'on time', 'ved at motspilleren ga opp': 'by resignation' };
const UAVGJORT = {
  'Partiet endte uavgjort.': 'The game ended in a draw.',
  'Ingen lovlige trekk, og kongen er ikke i sjakk.': 'No legal moves, and the king is not in check.',
  'Det er for få brikker igjen til at noen kan vinne.': 'Too few pieces are left for anyone to win.',
  'Samme stilling har oppstått tre ganger.': 'The same position has come up three times.',
  '50 trekk fra hver spiller uten bondetrekk eller en slått brikke.': '50 moves each without a pawn move or a capture.',
};
const TITLER = {
  'Sterkt spilt!': 'Well played!',
  Massasjetid: 'Massage time',
  'Ta av ett plagg! 😈': 'Take off one piece of clothing! 😈',
  'Ingen gevinst 🎰': 'No win 🎰',
  Titsforbrytelse: 'Tit-out',
  Tissforbrytelse: 'Tinkle-out',
  Uavgjort: 'Draw',
};

// "Gjør 5 burpees." The exercise names are already English.
const ovelse = tekst => tekst.replace(/^Gjør (\d+) (\w+)\.$/, (_, antall, navn) => `Do ${antall} ${navn === 'pushups' ? 'push-ups' : navn}.`);

function beskrivelseEn(tekst) {
  if (UAVGJORT[tekst]) return UAVGJORT[tekst];
  let treff = tekst.match(/^(Hvit|Svart) vant(?: (.+?))?!( Tid for massasje\.)?$/);
  if (treff) return `${fargeEn(treff[1])} won${treff[2] ? ` ${GRUNNER[treff[2]] ?? treff[2]}` : ''}!${treff[3] ? ' Time for a massage.' : ''}`;
  treff = tekst.match(/^(Hvit|Svart) mistet (?:en|et) (\S+)\.( Klar for en liten treningspause\?)?$/);
  if (treff) { const brikke = brikkeEn(treff[2]); return `${fargeEn(treff[1])} lost ${artikkel(brikke)} ${brikke}.${treff[3] ? ' Ready for a quick workout break?' : ''}`; }
  treff = tekst.match(/^(Hvit|Svart) fikk (.+), men ingen av dem kan flytte\. Turen går videre\.$/);
  if (treff) return `${fargeEn(treff[1])} got ${treff[2].split(', ').map(brikkeEn).join(', ')}, but none of them can move. The turn passes.`;
  treff = tekst.match(/^(Hvit|Svart) brukte opp partitiden\.$/);
  if (treff) return `${fargeEn(treff[1])} ran out of game time.`;
  if (tekst === 'Special kiss for å fortsette 😉') return 'A special kiss to carry on 😉';
  treff = tekst.match(/^(Gjør \d+ \w+\.) Trykk Fortsett når du er klar\.$/);
  if (treff) return `${ovelse(treff[1])} Press Continue when you're ready.`;
  return tekst;
}

/** A notice or result's title and description in the site language. */
export function varselTekst(varsel) {
  if (!varsel) return { title: '', description: '' };
  if (!erEngelsk()) return { title: varsel.title ?? '', description: varsel.description ?? '' };
  const tittel = varsel.title ?? '';
  return { title: TITLER[tittel] ?? ovelse(tittel), description: beskrivelseEn(varsel.description ?? '') };
}

// Errors from this page, session.mjs, the relay and the game server. One not listed here is shown as it came.
const FEIL = {
  'Kunne ikke nå nettspillet. Prøv igjen om litt.': 'Could not reach online play. Try again in a moment.',
  'Kunne ikke nå nettspillet.': 'Could not reach online play.',
  'Velg en spillvariant.': 'Choose a game variant.',
  'Tider må være 0 eller minst 0,1 sekund, opptil én uke.': 'Times must be 0 or at least 0.1 seconds, up to one week.',
  'Antall repetisjoner må være et heltall fra 0 til 1000.': 'Reps must be a whole number from 0 to 1000.',
  'Velg minst én øvelse med mer enn 0 repetisjoner.': 'Pick at least one exercise with more than 0 reps.',
  'Velg en av dine brikker.': 'Pick one of your pieces.',
  'Trekket er ikke lovlig.': 'That move is not legal.',
  'Du har ingen spillerplass i dette partiet.': 'You have no seat in this game.',
  'Beskjeden må bekreftes av spilleren den gjelder.': 'The message must be confirmed by the player it is for.',
  'Vent til partiet er klart for neste trekk.': 'Wait until the game is ready for the next move.',
  'Det er ikke din tur.': "It's not your turn.",
  'Ukjent handling.': 'Unknown action.',
  'Fant ikke partiet.': 'Game not found.',
  'Forespørselen må komme fra spillets egen side.': "The request must come from the game's own page.",
  'Nettspill er ikke tilgjengelig akkurat nå.': 'Online play is not available right now.',
  'Bruk JSON.': 'Use JSON.',
  'Forespørselen er for stor.': 'The request is too large.',
  'Ugyldig forespørsel.': 'Invalid request.',
  'Spillserveren svarer ikke akkurat nå. Prøv igjen om litt.': 'The game server is not answering right now. Try again in a moment.',
  'Mistet forbindelsen til spillserveren. Prøv igjen om litt.': 'Lost the connection to the game server. Try again in a moment.',
};

export function feilTekst(melding) {
  if (!erEngelsk() || !melding) return melding;
  if (FEIL[melding]) return FEIL[melding];
  const hjul = melding.match(/^Hjulene ga ikke (\S+) denne turen\.$/);
  return hjul ? `The reels didn't give you a ${brikkeEn(hjul[1])} this turn.` : melding;
}
