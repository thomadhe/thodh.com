// Small building blocks shared by the views.
import { Chess } from '../vendor/chess.mjs';
import { trekkNummer } from './modell.mjs';
import { AVATAR, esc, norsk } from './trener.mjs';
import { kursMerke } from './kurs.mjs';
import { t } from '../sprak.mjs';

export const FARGE = t({ w: 'Hvit', b: 'Svart' }, { w: 'White', b: 'Black' });
export const NIVA = t({ lett: 'Lett', middels: 'Middels', vanskelig: 'Krevende' }, { lett: 'Easy', middels: 'Medium', vanskelig: 'Demanding' });
export const flertall = (n, en, flere) => `${n} ${n === 1 ? en : flere}`;

export function startNotasjon(apning) {
  const chess = new Chess();
  return apning.startTrekk.map(san => { const nr = trekkNummer(chess.fen()); const m = chess.move(san); return (m.color === 'w' ? nr : '') + norsk(m.san); }).join(' ');
}
export const stiTekst = noder => noder.map((n, i) => (n.farge === 'w' || i === 0 ? n.nummer : '') + norsk(n.san)).join(' ');
// SAN moves from the initial position as "1.e4 e5 2.Sf3".
export const sanTekst = sans => sans.map((san, i) => (i % 2 ? '' : `${i / 2 + 1}.`) + norsk(san)).join(' ');

export const trenerBoble = (innhold, { stemning = '', live = true } = {}) => `<div class="ap-boble ${stemning}"><span class="ap-avatar">${AVATAR}</span><div class="ap-boble-tekst" ${live ? 'aria-live="polite"' : ''}>${innhold}</div></div>`;
// "2.f4! Hvit ofrer" and "3.Lc4" have stops that end no sentence, so a sentence ends on a word, before a capital.
export const forsteSetning = tekst => tekst.match(/^.+?[a-zæøå)][.!?](?=\s+[A-ZÆØÅ])/s)?.[0] ?? tekst;
// Keeps "1…e5" in one piece at the end of a line.
export const helTrekk = html => html.replace(/\d+[.…]\S+/g, trekk => `<span class="ap-helt">${trekk}</span>`);

const GLYFER = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
// A picture of a position, for the choices. Nothing on it can be pressed.
export function miniBrett(fen, orientering = 'w') {
  const rader = new Chess(fen).board();
  const ruter = (orientering === 'w' ? rader : [...rader].reverse().map(rad => [...rad].reverse())).flat();
  const lys = i => (Math.floor(i / 8) + i) % 2 === 0;
  return `<span class="ap-mini" aria-hidden="true">${ruter.map((brikke, i) => `<i class="${lys(i) ? 'lys' : 'mork'}">${brikke ? `<span class="piece ${brikke.color === 'w' ? 'white' : 'black'}${brikke.type === 'p' ? ' pawn' : ''}">${GLYFER[brikke.type]}</span>` : ''}</i>`).join('')}</span>`;
}

// A link to an opening's walkthrough, where it has one. The page is drawn first, and the links come once it is known.
export const kursLenke = (kurs, fremgang, adresse = '') => `<a class="ap-kurs-lenke" href="${adresse}#/a/${kurs.apning}/gjennomgang"><span class="ap-kurs-ikon" aria-hidden="true"></span><span class="ap-kurs-navn">${t('Se gjennomgangen', 'Watch the walkthrough')}</span><small>${esc(kursMerke(kurs, fremgang))}</small></a>`;
export function fyllKursLenker(rot, ui) {
  const plasser = [...rot.querySelectorAll('[data-kurs-plass]')];
  if (!plasser.length || !ui.kurs) return;
  const fyll = () => {
    for (const plass of plasser) {
      const kurs = ui.kurs.kjent(plass.dataset.kursPlass);
      if (kurs && plass.isConnected && !plass.firstChild) plass.innerHTML = kursLenke(kurs, ui.fremgang());
    }
  };
  fyll();
  const ukjente = plasser.map(plass => plass.dataset.kursPlass).filter(id => ui.kurs.kjent(id) === undefined);
  if (ukjente.length) ui.kurs.sjekk(ukjente).then(fyll);
}
// What a walkthrough holds, as small labels: on its poster and where it is offered.
export function kursMeta(kurs) {
  const sporsmal = kurs.kapitler.reduce((sum, kapittel) => sum + kapittel.steg.filter(steg => steg.sporsmal).length, 0);
  return `<span class="ap-plakat-meta"><span>${flertall(kurs.kapitler.length, t('kapittel', 'chapter'), t('kapitler', 'chapters'))}</span>${sporsmal ? `<span>${flertall(sporsmal, t('spørsmål', 'question'), t('spørsmål', 'questions'))}</span>` : ''}<span>${t('ca.', 'about')} ${kurs.minutter} min</span></span>`;
}
export const kursPlass = id => `<span class="ap-kurs-plass" data-kurs-plass="${id}"></span>`;

export const skarphet = apning => `<span class="ap-skarphet" aria-label="${t('Skarphet', 'Sharpness')} ${apning.skarphet} ${t('av', 'of')} 5">${'<i class="på"></i>'.repeat(apning.skarphet)}${'<i></i>'.repeat(5 - apning.skarphet)}</span>`;
