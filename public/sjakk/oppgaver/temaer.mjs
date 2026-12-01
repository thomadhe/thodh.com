// Lichess theme tags kept in the data, with Norwegian names for the theme picker.
import { t } from '../sprak.mjs';

export const TEMAER = {
  mateIn1: 'Matt i 1',
  mateIn2: 'Matt i 2',
  mateIn3: 'Matt i 3',
  mateIn4: 'Matt i 4',
  mate: 'Alle matter',
  backRankMate: 'Baklinjematt',
  smotheredMate: 'Kvelningsmatt',
  fork: 'Gaffel',
  pin: 'Binding',
  skewer: 'Spidd',
  discoveredAttack: 'Avdekket angrep',
  doubleCheck: 'Dobbeltsjakk',
  sacrifice: 'Offer',
  deflection: 'Avledning',
  attraction: 'Tiltrekning',
  interference: 'Avskjæring',
  clearance: 'Rydding',
  capturingDefender: 'Slå forsvareren',
  hangingPiece: 'Ubeskyttet brikke',
  trappedPiece: 'Fanget brikke',
  intermezzo: 'Mellomtrekk',
  xRayAttack: 'Røntgenangrep',
  quietMove: 'Stille trekk',
  defensiveMove: 'Forsvarstrekk',
  zugzwang: 'Trekktvang',
  kingsideAttack: 'Angrep på kongen',
  exposedKing: 'Utsatt konge',
  advancedPawn: 'Fremskutt bonde',
  promotion: 'Bondeforvandling',
  underPromotion: 'Underforvandling',
  enPassant: 'En passant',
  castling: 'Rokade',
  opening: 'Åpning',
  middlegame: 'Midtspill',
  endgame: 'Sluttspill',
  pawnEndgame: 'Bondesluttspill',
  rookEndgame: 'Tårnsluttspill',
  queenEndgame: 'Dronningsluttspill',
  knightEndgame: 'Springersluttspill',
  bishopEndgame: 'Løpersluttspill',
  oneMove: 'Ett trekk',
  short: 'Kort (2 trekk)',
  long: 'Lang (3 trekk)',
  veryLong: 'Veldig lang (4+ trekk)',
};

// Lichess' own English names.
const TEMAER_EN = {
  mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3', mateIn4: 'Mate in 4', mate: 'All mates',
  backRankMate: 'Back rank mate', smotheredMate: 'Smothered mate', fork: 'Fork', pin: 'Pin', skewer: 'Skewer',
  discoveredAttack: 'Discovered attack', doubleCheck: 'Double check', sacrifice: 'Sacrifice', deflection: 'Deflection',
  attraction: 'Attraction', interference: 'Interference', clearance: 'Clearance', capturingDefender: 'Capture the defender',
  hangingPiece: 'Hanging piece', trappedPiece: 'Trapped piece', intermezzo: 'Intermezzo', xRayAttack: 'X-ray attack',
  quietMove: 'Quiet move', defensiveMove: 'Defensive move', zugzwang: 'Zugzwang', kingsideAttack: 'Kingside attack',
  exposedKing: 'Exposed king', advancedPawn: 'Advanced pawn', promotion: 'Promotion', underPromotion: 'Underpromotion',
  enPassant: 'En passant', castling: 'Castling', opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame',
  pawnEndgame: 'Pawn endgame', rookEndgame: 'Rook endgame', queenEndgame: 'Queen endgame', knightEndgame: 'Knight endgame',
  bishopEndgame: 'Bishop endgame', oneMove: 'One move', short: 'Short (2 moves)', long: 'Long (3 moves)', veryLong: 'Very long (4+ moves)',
};
const GRUPPER_EN = { Matt: 'Mate', Taktikk: 'Tactics', 'Angrep og bønder': 'Attack and pawns', Fase: 'Phase', Lengde: 'Length' };
/** A theme's or a group's name in the site language. */
export const temaNavn = tema => t(TEMAER[tema], TEMAER_EN[tema] ?? TEMAER[tema]);
export const gruppeNavn = navn => t(navn, GRUPPER_EN[navn] ?? navn);

/** The groups shown in the theme picker, in order. */
export const TEMAGRUPPER = [
  ['Matt', ['mate', 'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'backRankMate', 'smotheredMate']],
  ['Taktikk', ['fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'sacrifice', 'deflection', 'attraction', 'interference', 'clearance', 'capturingDefender', 'hangingPiece', 'trappedPiece', 'intermezzo', 'xRayAttack', 'quietMove', 'defensiveMove', 'zugzwang']],
  ['Angrep og bønder', ['kingsideAttack', 'exposedKing', 'advancedPawn', 'promotion', 'underPromotion', 'enPassant', 'castling']],
  ['Fase', ['opening', 'middlegame', 'endgame', 'pawnEndgame', 'rookEndgame', 'queenEndgame', 'knightEndgame', 'bishopEndgame']],
  ['Lengde', ['oneMove', 'short', 'long', 'veryLong']],
];
