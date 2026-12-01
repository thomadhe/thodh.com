// The coach: Norwegian move notation and the texts Tora says.
import { desimal, erEngelsk, t } from '../sprak.mjs';

export const TRENER = { navn: 'Tora', rolle: t('åpningstreneren din', 'your opening coach') };

export const AVATAR = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><circle cx="32" cy="32" r="31" fill="#4b2a3b" stroke="#e8a4bc" stroke-width="2"/><path d="M14 30c0-12 8-20 18-20s18 8 18 20c0 3-1 5-2 7-2-9-7-14-16-14s-14 5-16 14c-1-2-2-4-2-7z" fill="#2b1c2d"/><circle cx="32" cy="10" r="6" fill="#2b1c2d"/><ellipse cx="32" cy="35" rx="13" ry="14" fill="#f2d3c4"/><path d="M19 32c2-8 7-11 13-11s11 3 13 11c-4-4-8-6-13-6s-9 2-13 6z" fill="#2b1c2d"/><circle cx="27" cy="35" r="1.8" fill="#2b1c2d"/><circle cx="37" cy="35" r="1.8" fill="#2b1c2d"/><path d="M27 42c3 3 7 3 10 0" stroke="#b7557c" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="23" cy="40" r="2.5" fill="#e8a4bc" opacity=".5"/><circle cx="41" cy="40" r="2.5" fill="#e8a4bc" opacity=".5"/><path d="M14 64c2-9 9-14 18-14s16 5 18 14z" fill="#b7557c"/><text x="45" y="60" font-size="13" fill="#fff7e9" font-family="Georgia, serif">♞</text></svg>`;

const BRIKKE = { N: 'S', B: 'L', R: 'T', Q: 'D', K: 'K' };
// In English the moves stay as chess.js writes them (Nf3, O-O).
export function norsk(san) {
  if (!san) return '';
  if (erEngelsk()) return san;
  return san.replace(/^O-O-O/, '0-0-0').replace(/^O-O/, '0-0').replace(/^[NBRQK]/, b => BRIKKE[b]).replace(/=([NBRQ])/, (_, b) => `=${BRIKKE[b]}`);
}
export const medNummer = node => `${node.nummer}${norsk(node.san)}`;

// Moves and squares (d4, exd5, Sf3) keep their case at the start of a sentence.
const TREKK_NO = /^([KDTLS]?[a-h]?x?[a-h][1-8]|0-0)/;
const TREKK_EN = /^([KQRBN]?[a-h]?x?[a-h][1-8]|[0O]-[0O])/;
const erTrekk = tekst => (erEngelsk() ? TREKK_EN : TREKK_NO).test(tekst);
export const stor = tekst => (tekst && !erTrekk(tekst) ? tekst[0].toUpperCase() + tekst.slice(1) : tekst ?? '');
const esc = tekst => String(tekst).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export { esc };

export function motorTekst(motor, farge) {
  if (!motor || typeof motor.cp !== 'number') return '';
  const cp = motor.cp;
  const tall = Math.abs(cp) >= 9000 ? (cp > 0 ? t('matt for hvit', 'mate for White') : t('matt for svart', 'mate for Black')) : `${cp > 0 ? '+' : cp < 0 ? '−' : '±'}${desimal(Math.abs(cp) / 100)}`;
  const forDeg = farge === 'w' ? cp : -cp;
  const dom = Math.abs(cp) < 35 ? t('omtrent likt', 'about equal') : forDeg > 0 ? (Math.abs(cp) < 90 ? t('litt bedre for deg', 'a little better for you') : t('klart bedre for deg', 'clearly better for you')) : (Math.abs(cp) < 90 ? t('litt bedre for motstanderen', 'a little better for your opponent') : t('klart bedre for motstanderen', 'clearly better for your opponent'));
  let tekst = t(`Motoren (dybde ${motor.dybde}): ${tall} – ${dom}.`, `Engine (depth ${motor.dybde}): ${tall} – ${dom}.`);
  if (motor.tap >= 60 && motor.best) tekst += t(` Motoren foretrekker ${norsk(motor.best)} (ca. ${desimal(motor.tap / 100)} bonde bedre).`, ` The engine prefers ${norsk(motor.best)} (about ${desimal(motor.tap / 100)} pawns better).`);
  return tekst;
}

// The coach's labels, shared by the views.
export const ETIKETT = { ide: () => t('Idé', 'Idea'), aerlig: () => t('Ærlig talt', 'Honestly'), plan: () => t('Planen videre', 'The plan from here'), felle: () => t('Felle', 'Trap'), omstilling: () => t('Omstilling', 'Transposition') };

// Explanation card for a move in the tree.
export function forklaring(node, farge) {
  const e = node.entry;
  const deler = [`<p class="ap-sier"><strong>${esc(medNummer(node))}</strong> ${esc(e.hva)}</p>`];
  if (e.ide) deler.push(`<p><span class="ap-etikett">${ETIKETT.ide()}</span>${esc(stor(e.ide))}</p>`);
  if (e.pass) deler.push(`<p><span class="ap-etikett fare">${t('Pass på', 'Watch out')}</span>${esc(stor(e.pass))}</p>`);
  if (e.vurdering) deler.push(`<p><span class="ap-etikett ærlig">${ETIKETT.aerlig()}</span>${esc(e.vurdering)}</p>`);
  const motor = motorTekst(e.motor, farge);
  if (motor) deler.push(`<p class="ap-motor">${esc(motor)}</p>`);
  if (e.plan && !node.barn.length) deler.push(`<p><span class="ap-etikett plan">${ETIKETT.plan()}</span>${esc(e.plan)}</p>`);
  return deler.join('');
}

// English keeps White and Black capitalised, as chess writing does.
const forsteLiten = tekst => (/^[A-ZÆØÅ][a-zæøå]/.test(tekst) && !erTrekk(tekst) && !/^(Morphy|Fischer|Kasparov|Carlsen|Marshall|Capablanca|Spassky|Steinitz|Tal)\b/.test(tekst) && !(erEngelsk() && /^(White|Black|English|Italian|Spanish|French|Scandinavian|Sicilian)\b/.test(tekst)) ? tekst[0].toLowerCase() + tekst.slice(1) : tekst);

// "Du spilte …, men her vil vi …, fordi …"
export function feilKommentar(spilt, riktig) {
  const vanlig = riktig.entry.vanligeFeil?.[spilt];
  const deres = `${riktig.nummer}${norsk(spilt)}`;
  if (vanlig) return t(`Du spilte ${deres}. ${vanlig} Her vil vi spille ${norsk(riktig.san)}.`, `You played ${deres}. ${vanlig} Here we want ${norsk(riktig.san)}.`);
  return t(`Du spilte ${deres}, men her vil vi spille ${norsk(riktig.san)}, fordi ${forsteLiten(riktig.entry.ide)}`, `You played ${deres}, but here we want ${norsk(riktig.san)}, because ${forsteLiten(riktig.entry.ide)}`);
}

export const ROS = t(['Riktig!', 'Akkurat.', 'Sånn ja!', 'Helt rett.', 'Nettopp.', 'Godt husket!'], ['Correct!', 'Exactly.', "That's it!", 'Spot on.', 'Precisely.', 'Well remembered!']);
export const hilsen = timer => (timer < 10 ? t('God morgen', 'Good morning') : timer < 18 ? t('Hei', 'Hi') : t('God kveld', 'Good evening'));
