// What the home page says, worked out from the data the trainer and the puzzles save. Pure: nothing here touches the page.
import { Chess } from '../sjakk/vendor/chess.mjs';
import { kortStatus, medFarge } from '../sjakk/apninger/kort.mjs';
import { klareKort, nesteStegHtml } from '../sjakk/apninger/kort-okt.mjs';
import { byggAdresse, repertoarAdresse } from '../sjakk/apninger/repertoar.mjs';
import { FARGE, flertall, miniBrett } from '../sjakk/apninger/ui.mjs';
import { kursStatus } from '../sjakk/apninger/kurs.mjs';
import { esc } from '../sjakk/apninger/trener.mjs';
import { visRating } from '../sjakk/oppgaver/glicko.mjs';
import { PLASSERING, resultatTekst } from '../sjakk/oppgaver/lagring.mjs';
import { dagRekke, dagensOppgave, lesRad, nivaFor } from '../sjakk/oppgaver/utvalg.mjs';
import { t as tekst } from '../sjakk/sprak.mjs';

export const APNINGER = '/sjakk-for-1/apninger';
export const OPPGAVER = '/sjakk-for-1/oppgaver';

// The trainer's addresses are hashes on its own page. From here they need the page as well.
export const tilTreneren = html => html.replaceAll('href="#/', `href="${APNINGER}#/`);

const stor = tekst => tekst[0].toUpperCase() + tekst.slice(1);

const rad = ({ adresse, merke = '', tittel, tekst, verdi = '', spor = null, klasse = '' }) => `<a class="en-rad ${klasse}" href="${adresse}">${merke}<span class="en-rad-tekst"><b>${tittel}</b><span>${tekst}</span>${spor === null ? '' : `<span class="ap-spor"><span style="width:${spor}%"></span></span>`}</span>${verdi ? `<span class="en-verdi">${verdi}</span>` : ''}<span class="en-pil" aria-hidden="true">›</span></a>`;

function fargeRad(ui, farge) {
  const merke = `<span class="ap-fane-merke ${farge}" aria-hidden="true"></span>`;
  const valgte = medFarge(ui.valgte(), farge);
  if (!valgte.length) return rad({ adresse: `${APNINGER}${byggAdresse(farge)}`, klasse: 'en-under', merke, tittel: FARGE[farge], tekst: tekst('Ikke satt opp ennå', 'Not set up yet'), verdi: tekst('Sett opp', 'Set up') });
  const { totalt, klare, laert } = kortStatus(medFarge(ui.kort(), farge), ui.fremgang(), klareKort(ui, farge));
  return rad({ adresse: `${APNINGER}${repertoarAdresse(farge)}`, klasse: 'en-under', merke, tittel: FARGE[farge], tekst: tekst(`${flertall(valgte.length, 'åpning', 'åpninger')} · ${laert} av ${flertall(totalt, 'kort', 'kort')} lært`, `${flertall(valgte.length, 'opening', 'openings')} · ${laert} of ${flertall(totalt, 'card', 'cards')} learnt`), verdi: klare ? tekst(`${klare} klare`, `${klare} ready`) : '', spor: totalt ? Math.round(laert / totalt * 100) : 0 });
}

// antall is how many openings the library holds, once it is known.
export function apningerHtml(ui, { venter = false, antall = null } = {}) {
  const harValgt = ui.valgte().length > 0;
  return [
    rad({ adresse: `${APNINGER}${repertoarAdresse(null)}`, tittel: tekst('Mitt repertoar', 'My repertoire'), tekst: tekst('Det du selv har valgt å spille', 'What you have chosen to play') }),
    ...(venter ? [`<p class="en-henter" role="status">${tekst('Henter repertoaret …', 'Loading your repertoire …')}</p>`] : ['w', 'b'].map(farge => fargeRad(ui, farge))),
    rad({ adresse: `${APNINGER}${byggAdresse(null)}`, tittel: tekst('Bygg repertoaret', 'Build your repertoire'), tekst: harValgt ? tekst('Ta spørsmålene på nytt', 'Take the questions again') : tekst('Noen korte spørsmål, ett om gangen', 'A few short questions, one at a time') }),
    rad({ adresse: `${APNINGER}#/`, tittel: tekst('Alle åpninger', 'All openings'), tekst: antall ? tekst(`Bla i alle ${antall}`, `Browse all ${antall}`) : tekst('Bla i hele biblioteket', 'Browse the whole library') }),
  ].join('');
}

// The chosen openings' walkthroughs, the ones not finished first. liste is [{ apning, kurs }]; nothing to show gives ''.
export function gjennomgangerHtml(liste, fremgang) {
  const rader = liste.map(({ apning, kurs }) => ({ apning, kurs, status: kursStatus(kurs, fremgang) }))
    .sort((a, b) => Number(a.status.ferdig) - Number(b.status.ferdig));
  return rader.map(({ apning, kurs, status }) => rad({
    adresse: `${APNINGER}#/a/${apning.id}/gjennomgang`,
    merke: `<span class="en-spill${status.ferdig ? ' sett' : ''}" aria-hidden="true"></span>`,
    tittel: esc(apning.navn),
    tekst: `${FARGE[apning.farge]} · ${status.ferdig ? tekst('sett hele, se den igjen når du vil', 'all seen, watch it again any time') : status.sett ? tekst(`${status.sett} av ${flertall(status.antall, 'kapittel', 'kapitler')} sett`, `${status.sett} of ${flertall(status.antall, 'chapter', 'chapters')} seen`) : tekst(`${flertall(status.antall, 'kapittel', 'kapitler')}, ideene og planene først`, `${flertall(status.antall, 'chapter', 'chapters')}, the ideas and plans first`)}`,
    verdi: status.ferdig ? tekst('✓ Sett', '✓ Seen') : status.startet ? tekst('Fortsett', 'Continue') : `${kurs.minutter} min`,
    spor: status.sett && !status.ferdig ? Math.round(status.sett / status.antall * 100) : null,
  })).join('');
}

// Today's puzzle and rating as saved. Before the placement is done, the level is not known yet.
export function oppgaveOversikt(t, dato) {
  const dagens = t.dagens[dato] ?? null;
  return {
    plassering: !dagens && t.antall < PLASSERING,
    igjen: PLASSERING - t.antall,
    niva: dagens?.niva ?? nivaFor(t.spiller.rating),
    lost: dagens?.status === 'løst',
    status: dagens ? stor(resultatTekst(dagens)) : tekst('Ikke prøvd ennå', 'Not tried yet'),
    rekke: dagRekke(t.dagens, dato),
    rating: t.antall ? visRating(t.spiller) : null,
    antall: t.antall,
    losteAntall: t.losteAntall,
    rekord: t.lynlop.beste,
  };
}

// The same puzzle the puzzle page will show, whether it has been started or not.
export function finnDagens(t, dato, rader) {
  const lagret = t.dagens[dato];
  const treff = lagret && rader.find(r => r[0] === lagret.id);
  return treff ? lesRad(treff) : dagensOppgave(dato, lagret?.niva ?? nivaFor(t.spiller.rating), rader);
}

// A puzzle starts with the opponent's move, so the player's position is the one after it.
export function oppgaveStilling(oppgave) {
  const chess = new Chess(oppgave.fen);
  const [trekk] = oppgave.moves;
  chess.move({ from: trekk.slice(0, 2), to: trekk.slice(2, 4), promotion: trekk[4] });
  return { fen: chess.fen(), farge: chess.turn() };
}

function dagensHtml(o, stilling) {
  const brett = o.plassering ? miniBrett(new Chess().fen()) : stilling ? miniBrett(stilling.fen, stilling.farge) : '<span class="en-tomt-brett"></span>';
  const linjer = o.plassering
    ? tekst(`<span>Først finner vi nivået ditt.</span><span>${flertall(o.igjen, 'oppgave', 'oppgaver')} til, så er den klar.</span>`, `<span>First we find your level.</span><span>${flertall(o.igjen, 'more puzzle', 'more puzzles')}, then it's ready.</span>`)
    : `<span>${tekst('Nivå', 'Level')} ${o.niva - 100}–${o.niva + 100}</span>${stilling ? `<span>${tekst(`${FARGE[stilling.farge]} i trekket`, `${FARGE[stilling.farge]} to move`)}</span>` : ''}<span class="${o.lost ? 'en-lost' : ''}">${o.status}</span>${o.rekke ? `<span>🔥 ${tekst(`${flertall(o.rekke, 'dag', 'dager')} på rad`, `${flertall(o.rekke, 'day', 'days')} in a row`)}</span>` : ''}`;
  return `<a class="en-dagens" href="${OPPGAVER}#dagens"><span class="en-brett">${brett}</span><span class="en-rad-tekst"><b>${tekst('Dagens oppgave', 'Daily puzzle')}</b>${linjer}</span><span class="en-pil" aria-hidden="true">›</span></a>`;
}

export function oppgaverHtml(o, stilling = null) {
  return [
    dagensHtml(o, stilling),
    rad({ adresse: `${OPPGAVER}#rangert`, tittel: tekst('Rangert', 'Rated'), tekst: o.antall ? tekst(`${o.losteAntall} av ${o.antall} løst`, `${o.losteAntall} of ${o.antall} solved`) : tekst('Oppgaver som følger nivået ditt', 'Puzzles that follow your level'), verdi: o.rating ?? '' }),
    rad({ adresse: `${OPPGAVER}#lynlop`, tittel: tekst('Lynløp', 'Lightning Run'), tekst: tekst('Tre minutter, og tre feil er nok', 'Three minutes, and three mistakes ends it'), verdi: o.rekord ? tekst(`Rekord ${o.rekord}`, `Record ${o.rekord}`) : '' }),
  ].join('');
}

// The one thing to do next is the trainer's own box, so the two can never disagree.
export const nesteHtml = ui => tilTreneren(nesteStegHtml(ui));

export const venterHtml = tekst('<section class="ap-neste" aria-label="Neste steg"><div class="ap-neste-tekst"><p class="eyebrow">NESTE STEG</p><h2>Dagens økt</h2><p role="status">Henter kortene dine …</p></div></section>', '<section class="ap-neste" aria-label="Next step"><div class="ap-neste-tekst"><p class="eyebrow">NEXT STEP</p><h2>Today\'s session</h2><p role="status">Loading your cards …</p></div></section>');
export const feilHtml = tekst(`<section class="ap-neste" aria-label="Neste steg"><div class="ap-neste-tekst"><p class="eyebrow">NESTE STEG</p><h2>Dagens økt</h2><p>Klarte ikke å hente kortene her. De ligger trygt i åpningene.</p></div><div class="ap-neste-knapper"><a class="button primary" href="${APNINGER}">Til åpningene ▶</a></div></section>`, `<section class="ap-neste" aria-label="Next step"><div class="ap-neste-tekst"><p class="eyebrow">NEXT STEP</p><h2>Today's session</h2><p>Couldn't load your cards here. They're safe in the openings.</p></div><div class="ap-neste-knapper"><a class="button primary" href="${APNINGER}">To the openings ▶</a></div></section>`);
