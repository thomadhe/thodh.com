// A flashcard session: drops the player into positions from the repertoire, one card at a time.
import { Chess } from '../vendor/chess.mjs';
import { piler } from './brett.mjs';
import { INTERVALL_DAGER, noterFeil } from './repetisjon.mjs';
import { OVELSE_STORRELSE, dagStart, delerNye, forfallerIMorgen, introSett, klarTekst, kortKo, lagOkt, lagOvelse, medFarge, merkIntro, nesteEkstra, nesteSteg, oktInnhold, oktTekst, ovelseRekke, svarKort, vanskeligst, vistKort } from './kort.mjs';
import { ETIKETT, ROS, esc, feilKommentar, medNummer, norsk, stor } from './trener.mjs';
import { t } from '../sprak.mjs';
import { FARGE, flertall, forsteSetning, kursMeta, sanTekst, startNotasjon, trenerBoble } from './ui.mjs';
import { blandetAdresse, byggAdresse, fargeFra, flereAdresse, motsatt, oktAdresse, repertoarAdresse, veiInnTrekk } from './repertoar.mjs';
import { kortFor } from './bygg.mjs';
import { lagSpor, sporSegmenter, statusTekst } from './spor.mjs';
import { kursTilbys, merkTilbudt } from './kurs.mjs';

const STEG = 300;
const FORSTE_PAUSE = 380;
const HALVTREKK = 4;
const HALVTREKK_IGJEN = 2;
const IKKE_TIMEPLAN = t('Teller ikke på timeplanen.', "Doesn't count toward your schedule.");

// "Ta flere" lasts for the day, or until the page reloads.
let ekstra = { dag: 0, antall: 0 };
const ekstraIDag = naa => (ekstra.dag === dagStart(naa) ? ekstra.antall : 0);

// After a walkthrough, its opening's new cards come first: for the day, or until the page reloads.
let forrang = { dag: 0, apningId: null };
const forrangIDag = naa => (forrang.dag === dagStart(naa) ? forrang.apningId : null);

export function klareKort(ui, farge = null) {
  const naa = Date.now();
  return kortKo(ui.kort(), ui.fremgang(), naa, ekstraIDag(naa), farge, forrangIDag(naa));
}

// "Start kortene" at the end of a walkthrough. The opening must be chosen already, since cards come from the repertoire.
// When the day's new cards are used up, the session takes more, as "Ta flere" would. Returns where to go.
export function startKortFor(ui, apning) {
  const naa = Date.now();
  forrang = { dag: dagStart(naa), apningId: apning.id };
  const egen = kort => kort.kilder.some(kilde => kilde.apning.id === apning.id);
  const ukjente = medFarge(ui.kort(), apning.farge).filter(kort => egen(kort) && !ui.fremgang().kort[kort.id]);
  if (ukjente.length && !klareKort(ui, apning.farge).nyeKort.some(egen)) ekstra = { dag: dagStart(naa), antall: nesteEkstra(ui.kort(), ui.fremgang(), naa, ekstraIDag(naa), apning.farge) };
  return oktAdresse(apning.farge);
}

// The walkthrough to offer before an opening's first new card, if there is one and it was never offered.
function kursTilbud(ui, apning) {
  const kurs = ui.kurs?.kjent(apning.id);
  return kurs && kursTilbys(kurs, ui.fremgang()) ? kurs : null;
}

export function taFlere(ui, farge = null) {
  const naa = Date.now();
  ekstra = { dag: dagStart(naa), antall: nesteEkstra(ui.kort(), ui.fremgang(), naa, ekstraIDag(naa), farge) };
  visKortokt(ui, farge);
}

const fargeNavn = farge => FARGE[farge].toLowerCase();
const fargeMerke = farge => (farge ? ` · ${FARGE[farge].toUpperCase()}` : '');
// Straight into the other colour's session, when it has something ready.
function fargeKnapp(ui, farge, klasse = 'secondary') {
  const antall = klareKort(ui, farge).kort.length;
  return antall ? `<a class="button ${klasse}" href="${oktAdresse(farge)}">${FARGE[farge]}: ${kortTall(antall)}</a>` : '';
}
const kortTall = antall => flertall(antall, t('kort', 'card'), t('kort', 'cards'));
const beggeKnapp = ui => `<a class="button secondary ap-begge" href="${oktAdresse(null)}">${t('Begge', 'Both')}: ${kortTall(klareKort(ui).kort.length)}</a>`;
// New cards wait for the whole repertoire's reviews, which can all be in the other colour.
const pauseTekst = ko => (ko.pause && !ko.kort.length ? t(' Nye kort venter til repetisjonene er tatt igjen.', ' New cards wait until the reviews are caught up.') : '');

// Both colours chosen: the library says what each has ready, and either can be started from here.
function fargeValg(ui) {
  const [hvit, svart] = [klareKort(ui, 'w'), klareKort(ui, 'b')];
  const delt = delerNye(hvit, svart, klareKort(ui)) ? t(' De nye kortene deles mellom fargene.', ' The new cards are shared between the colours.') : '';
  const start = farge => `<a class="button primary" href="${oktAdresse(farge)}">${t(`Start ${fargeNavn(farge)}`, `Start ${FARGE[farge]}`)} ▶</a>`;
  const klare = [[hvit, 'w'], [svart, 'b']].filter(([ko]) => ko.kort.length).map(([, farge]) => start(farge));
  return { tekst: `${klarTekst(hvit.kort.length, svart.kort.length)}.${delt}`, knapper: `${klare.join('')}${klare.length > 1 ? beggeKnapp(ui) : ''}` };
}

// The one button at the top of the library and the repertoire page. It always says what to do next.
// On a tab it speaks for that colour; on the library for the whole repertoire.
export function nesteStegHtml(ui, fane = null) {
  const valgte = ui.valgte();
  const farger = new Set(valgte.map(apning => apning.farge));
  // With one colour chosen, the library's button is that colour's and leads back to its tab.
  const farge = fane ?? (farger.size === 1 ? [...farger][0] : null);
  const antall = medFarge(valgte, farge).length;
  const ko = antall ? klareKort(ui, farge) : null;
  const steg = nesteSteg(antall, ko);
  const merke = fargeMerke(fane);
  const annen = fane && farger.has(motsatt(fane)) ? fargeKnapp(ui, motsatt(fane)) : '';
  const boks = ({ eyebrow, tittel, tekst, knapper }) => `<section class="ap-neste" aria-label="${t('Neste steg', 'Next step')}"><div class="ap-neste-tekst"><p class="eyebrow">${eyebrow}</p><h2>${tittel}</h2><p>${tekst}</p></div><div class="ap-neste-knapper">${knapper}</div></section>`;
  if (steg.type === 'bygg') return boks({ eyebrow: `${t('KOM I GANG', 'GET STARTED')}${merke}`, tittel: fane ? t(`Sett opp ${fargeNavn(fane)}`, `Set up ${FARGE[fane]}`) : t('Bygg repertoaret', 'Build your repertoire'), tekst: t('Noen korte spørsmål, ett om gangen. Så vet jeg hva jeg skal lære deg.', 'A few short questions, one at a time. Then I know what to teach you.'), knapper: `<a class="button primary" href="${byggAdresse(fane)}">${t('Begynn', 'Begin')} ▶</a>` });
  if (steg.type === 'okt' && !farge) return boks({ eyebrow: t('NESTE STEG', 'NEXT STEP'), tittel: t('Dagens økt', "Today's session"), ...fargeValg(ui) });
  if (steg.type === 'okt') return boks({ eyebrow: `${t('NESTE STEG', 'NEXT STEP')}${merke}`, tittel: t('Dagens økt', "Today's session"), tekst: `${esc(oktTekst(steg))}${steg.etterpa ? t(`, så ${steg.etterpa} til etterpå`, `, then ${steg.etterpa} more afterwards`) : ''}`, knapper: `<a class="button primary" href="${oktAdresse(farge)}">${fane ? t(`Start ${fargeNavn(fane)}`, `Start ${FARGE[fane]}`) : 'Start'} ▶</a>${annen ? beggeKnapp(ui) : ''}` });
  const iMorgen = forfallerIMorgen(medFarge(ui.kort(), farge), ui.fremgang());
  const senere = `${iMorgen ? t(`${flertall(iMorgen, 'kort kommer', 'kort kommer')} tilbake i morgen.`, `${flertall(iMorgen, 'card comes', 'cards come')} back tomorrow.`) : t('Ingen kort venter nå.', 'No cards waiting now.')}${pauseTekst(ko)}`;
  if (steg.type === 'flere') return boks({ eyebrow: `${t('NESTE STEG', 'NEXT STEP')}${merke}`, tittel: t('Dagens økt er gjort', "Today's session is done"), tekst: t(`${senere} Har du lyst på mer, står ${ko.pause ? 'flere repetisjoner' : 'nye kort'} klare.`, `${senere} If you want more, ${ko.pause ? 'more reviews are' : 'new cards are'} ready.`), knapper: `<a class="button primary" href="${flereAdresse(farge)}">${flereTekst(ko)} ▶</a><a class="button secondary" href="${blandetAdresse(farge)}">${t('Blandet øving', 'Mixed practice')}</a>${annen}` });
  return boks({ eyebrow: `${t('NESTE STEG', 'NEXT STEP')}${merke}`, tittel: t('Dagens økt er gjort', "Today's session is done"), tekst: t(`${senere} Har du lyst på mer, kan du øve ${fane ? `alt du har som ${fargeNavn(fane)}` : 'hele repertoaret'} fra første trekk.`, `${senere} If you want more, you can practise ${fane ? `everything you have as ${FARGE[fane]}` : 'your whole repertoire'} from move one.`), knapper: `<a class="button primary" href="${blandetAdresse(farge)}">${t('Blandet øving', 'Mixed practice')} ▶</a>${annen}` });
}

// While the reviews are behind, more means more of those and no new cards.
const flereTekst = ko => (ko.pause ? t('Ta flere repetisjoner', 'Do more reviews') : t('Ta flere nye kort', 'Take more new cards'));
const rolig = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const tilfeldig = liste => liste[Math.floor(Math.random() * liste.length)];
const tilbake = farge => `<nav class="ap-tilbake"><a href="${repertoarAdresse(farge)}">${t('← Mitt repertoar', '← My repertoire')}</a></nav>`;

function nesteGang(post) {
  const dager = INTERVALL_DAGER[post.boks];
  if (!dager) return t('Den kommer snart igjen.', "It'll be back soon.");
  return dager === 1 ? t('Neste gang i morgen.', 'Next time tomorrow.') : t(`Neste gang om ${dager} dager.`, `Next time in ${dager} days.`);
}

// What stays on screen after every answer: why the move is played, and the plan at the end of a line.
function forklaringFor(kort, san, { ideErSagt = false, felleErSagt = false, innErSagt = false } = {}) {
  const kilder = kort.kilder.filter(kilde => kilde.san === san);
  const node = kilder.find(kilde => kilde.node)?.node;
  const felle = kilder.find(kilde => kilde.felle)?.felle;
  const inn = kilder.find(kilde => kilde.innledning);
  const deler = [];
  if (inn && !node && !innErSagt) deler.push(`<p><span class="ap-etikett">${ETIKETT.ide()}</span>${t('Dette trekket tar deg inn i', 'This move takes you into')} ${esc(inn.apning.navn)}.</p>`);
  if (node?.entry.ide && !ideErSagt) deler.push(`<p><span class="ap-etikett">${ETIKETT.ide()}</span>${esc(stor(node.entry.ide))}</p>`);
  if (node?.entry.vurdering) deler.push(`<p><span class="ap-etikett ærlig">${ETIKETT.aerlig()}</span>${esc(node.entry.vurdering)}</p>`);
  if (node?.entry.plan && !node.barn.length) deler.push(`<p><span class="ap-etikett plan">${ETIKETT.plan()}</span>${esc(node.entry.plan)}</p>`);
  if (felle && !felleErSagt) {
    deler.push(`<p><span class="ap-etikett fare">${ETIKETT.felle()}</span>${esc(felle.forklaring)}</p>`);
    if (felle.losning.length > 1) deler.push(`<p class="ap-kilde">${t('Hele løsningen', 'The whole solution')}: ${esc(felle.losning.map(m => norsk(m.san)).join(' '))}</p>`);
  }
  return deler.join('');
}

// What the player is shown before playing a new move: the opponent's last move, then ours and why.
function laerTekst(kort, kilde) {
  const { node, felle, apning, san } = kilde;
  if (felle && !node) return `<p class="ap-sier">${esc(felle.tekst)}</p><p class="ap-sier">${t('Trekket er', 'The move is')} <strong>${esc(norsk(san))}</strong>.</p><p><span class="ap-etikett fare">${ETIKETT.felle()}</span>${esc(felle.forklaring)}</p>`;
  if (!node) return `<p class="ap-sier">${t('Her spiller vi', 'Here we play')} <strong>${esc(norsk(san))}</strong>.</p><p><span class="ap-etikett">${ETIKETT.ide()}</span>${t('Dette trekket tar deg inn i', 'This move takes you into')} ${esc(apning.navn)}.</p>`;
  const motstander = node.forelder?.san ? `<p class="ap-motstander">${esc(medNummer(node.forelder))}: ${esc(node.forelder.entry.hva)}</p>` : '';
  return `${motstander}<p class="ap-sier"><strong>${esc(medNummer(node))}</strong> – ${esc(node.entry.hva)}</p><p><span class="ap-etikett">${ETIKETT.ide()}</span>${esc(stor(node.entry.ide))}</p>`;
}

function feilTekst(kort, spilt) {
  const hoved = kort.kilder.find(kilde => kilde.node) ?? kort.kilder[0];
  const andre = kort.trekk.filter(san => san !== hoved.san);
  const tillegg = andre.length ? t(` ${andre.map(norsk).join(' og ')} er også i repertoaret ditt.`, ` ${andre.map(norsk).join(' and ')} ${andre.length > 1 ? 'are' : 'is'} also in your repertoire.`) : '';
  if (hoved.node) return feilKommentar(spilt, hoved.node) + tillegg;
  return t(`Du spilte ${norsk(spilt)}, men her er ${norsk(hoved.san)} trekket.${tillegg}`, `You played ${norsk(spilt)}, but here the move is ${norsk(hoved.san)}.${tillegg}`);
}

// The screen without a board: nothing chosen, nothing ready, or the session summary.
function tekstSide(ui, innhold, farge = null) {
  ui.brettBort();
  ui.main.innerHTML = `${tilbake(farge)}<section class="ap-hero ap-rep-hero">${trenerBoble(innhold, { live: false })}</section>`;
}

function intetKlart(ui, ko, farge) {
  const iMorgen = forfallerIMorgen(medFarge(ui.kort(), farge), ui.fremgang());
  const annen = farge ? fargeKnapp(ui, motsatt(farge)) : '';
  tekstSide(ui, `<p class="eyebrow">${t('DAGENS ØKT', "TODAY'S SESSION")}${fargeMerke(farge)}</p><h1>${t('Ingen kort akkurat nå', 'No cards right now')}</h1><p>${iMorgen ? t(`Godt jobbet! ${iMorgen} kort kommer tilbake i morgen.`, `Nice work! ${flertall(iMorgen, 'card comes', 'cards come')} back tomorrow.`) : t('Godt jobbet! Nå er du ajour.', "Nice work! You're all caught up.")}${pauseTekst(ko)}</p><div class="ap-tekst-knapper">${ko.flere ? `<button type="button" class="button primary" data-flere>${flereTekst(ko)}</button><a class="button secondary" href="${blandetAdresse(farge)}">${t('Blandet øving', 'Mixed practice')}</a>` : `<a class="button primary" href="${blandetAdresse(farge)}">${t('Blandet øving', 'Mixed practice')}</a><a class="button secondary" href="${repertoarAdresse(farge)}">${t('Til repertoaret', 'To your repertoire')}</a>`}${annen}</div>`, farge);
  ui.main.querySelector('[data-flere]')?.addEventListener('click', () => taFlere(ui, farge));
}

// Both are practice, so they can be pressed as often as the player likes.
function repeterKnapper(ui, okt, valg = {}) {
  const bom = [...okt.bom.values()].map(({ kort }) => kort);
  return { html: `<div class="ap-kontroller ap-rad ap-okt-slutt ap-repeter"><button type="button" class="button secondary" data-repeter>${t('Repeter disse kortene', 'Repeat these cards')}</button>${bom.length ? `<button type="button" class="button secondary" data-repeter-bom>${t('Repeter de jeg bommet på', 'Repeat the ones I missed')}</button>` : ''}</div><p class="ap-ovelse-linje">${IKKE_TIMEPLAN}</p>`, koble() {
    // What was left of a long practice comes after the repeat, so it is not lost.
    const etter = { etter: valg.rest ?? [], hovedTittel: valg.hovedTittel ?? valg.tittel, farge: valg.farge };
    ui.main.querySelector('[data-repeter]').addEventListener('click', () => visOvelse(ui, okt.kortliste, { tittel: t('Repeter kortene', 'Repeat the cards'), ...etter }));
    ui.main.querySelector('[data-repeter-bom]')?.addEventListener('click', () => visOvelse(ui, bom, { tittel: t('Repeter de du bommet på', 'Repeat the ones you missed'), ...etter }));
  } };
}

function oppsummering(ui, okt, farge) {
  const fremgang = ui.fremgang();
  const iMorgen = forfallerIMorgen(medFarge(ui.kort(), farge), fremgang);
  const tunge = vanskeligst(okt);
  const igjen = klareKort(ui, farge);
  // A card alone in a session is only taught, so there can be nothing to judge.
  const testet = okt.vurdert.size;
  const dom = !testet ? t('Da er det lært. Testen kommer litt senere.', "That's learnt. The test comes a little later.") : okt.riktige === testet ? t('Alt satt på første forsøk!', 'Everything right on the first try!') : okt.riktige * 2 >= testet ? t('Godt jobbet. Det som glapp, tar vi igjen snart.', "Nice work. What slipped, we'll catch again soon.") : t('Dette var harde kort, og det er derfor vi øver. De kommer tilbake til de sitter.', "These were hard cards, and that's why we practise. They'll come back until they stick.");
  const flere = igjen.kort.length || igjen.flere;
  const laert = okt.vist.size ? t(`<p>Du lærte ${flertall(okt.vist.size, 'nytt trekk', 'nye trekk')}. De kommer tilbake, så de får satt seg.</p>`, `<p>You learnt ${flertall(okt.vist.size, 'new move', 'new moves')}. They'll come back, so they stick.</p>`) : '';
  const repeter = repeterKnapper(ui, okt, { farge });
  tekstSide(ui, `<p class="eyebrow">${t('DAGENS ØKT', "TODAY'S SESSION")}${fargeMerke(farge)} · ${t('FERDIG', 'DONE')}</p><h1>${esc(dom)}</h1>${laert}`, farge);
  ui.main.insertAdjacentHTML('beforeend', `
    <div class="ap-ovstatus ap-okt-tall"><span><b>${okt.riktige}</b>${t(`av ${testet} riktig`, `of ${testet} right`)}</span><span><b>${okt.hint}</b>${t('med hint', 'with a hint')}</span><span><b>${iMorgen}</b>${t('i morgen', 'tomorrow')}</span></div>
    ${tunge.length ? `<section class="ap-gruppe ap-okt-tunge"><h2>${t('Disse var tyngst', 'These were the toughest')}</h2><ul class="ap-felleliste">${tunge.map(({ kort, antall }, i) => { const kilde = kort.kilder[0]; return `<li><button type="button" class="ap-felle" data-tung="${i}"><span>${esc(kilde.apning.navn)} · ${flertall(antall, t('bom', 'miss'), t('bom', 'misses'))}</span><b>${esc(kilde.linje)}</b><small>${esc(sanTekst(kilde.forTrekk))}</small></button></li>`; }).join('')}</ul></section>` : ''}
    <div class="ap-kontroller ap-rad ap-okt-slutt">${flere ? `<button type="button" class="button primary" data-flere>${igjen.kort.length ? `${t('Fortsett', 'Continue')}: ${esc(oktTekst(oktInnhold(igjen)))}` : t('Ta flere', 'Take more')}</button>` : ''}${farge ? fargeKnapp(ui, motsatt(farge)) : ''}<a class="button ${flere ? 'secondary' : 'primary'}" href="${repertoarAdresse(farge)}">${t('Til repertoaret', 'To your repertoire')}</a></div>
    ${repeter.html}`);
  repeter.koble();
  ui.main.querySelector('[data-flere]')?.addEventListener('click', () => { if (igjen.kort.length) visKortokt(ui, farge); else taFlere(ui, farge); });
  ui.main.querySelectorAll('[data-tung]').forEach(knapp => knapp.addEventListener('click', () => {
    const { kilder } = tunge[Number(knapp.dataset.tung)].kort;
    const kilde = kilder.find(k => k.node) ?? kilder[0];
    if (kilde.node) ui.apneStilling(kilde.apning, kilde.node.forelder);
    else location.hash = `#/a/${kilde.apning.id}/${kilde.felle ? 'feller' : 'laer'}`;
  }));
}

function ovelseFerdig(ui, okt, valg) {
  const { tittel, rest = [], hovedTittel = tittel, farge = null } = valg;
  const repeter = repeterKnapper(ui, okt, valg);
  tekstSide(ui, `<p class="eyebrow">${esc(tittel.toUpperCase())} · ${t('FERDIG', 'DONE')}</p><h1>${okt.bom.size ? t('Da har du øvd. Noen glapp, og det er bare å ta dem igjen.', 'Practice done. A few slipped, so just take them again.') : t('Alt satt!', 'All correct!')}</h1>`, farge);
  ui.main.insertAdjacentHTML('beforeend', `
    <div class="ap-ovstatus ap-okt-tall"><span><b>${okt.riktige}</b>${t('riktig', 'right')}</span><span><b>${okt.hint}</b>${t('med hint', 'with a hint')}</span><span><b>${okt.bom.size}</b>${t('bom', 'missed')}</span></div>
    ${rest.length ? `<div class="ap-kontroller ap-rad ap-okt-slutt"><button type="button" class="button primary" data-videre>${t(`Fortsett med ${flertall(rest.length, 'kort', 'kort')} til`, `Go on with ${flertall(rest.length, 'more card', 'more cards')}`)}</button></div>` : ''}
    ${repeter.html}
    <div class="ap-kontroller ap-rad ap-okt-slutt"><a class="button ${rest.length ? 'secondary' : 'primary'}" href="${repertoarAdresse(farge)}">${t('Til repertoaret', 'To your repertoire')}</a></div>`);
  repeter.koble();
  ui.main.querySelector('[data-videre]')?.addEventListener('click', () => visOvelse(ui, rest, { tittel: hovedTittel, farge }));
}

// Practice: the same screen as a session, but nothing is written to the schedule.
export function visOvelse(ui, kort, valg) {
  const utvalg = kort.slice(0, OVELSE_STORRELSE);
  ui.stopp();
  ui.settTast(null);
  document.title = `${valg.tittel} · ${t('Åpninger', 'Openings')}`;
  kjorOkt(ui, lagOvelse(utvalg, ui.fremgang()), { ...valg, rest: [...kort.slice(OVELSE_STORRELSE), ...(valg.etter ?? [])] });
}

// #/repertoar/trening/<opening, "alle", "hvit" or "svart">/<rekke or stokket>
export function visTrening(ui, hvem, orden) {
  const apning = ui.alle().find(a => a.id === hvem);
  const farge = fargeFra(hvem);
  const kort = apning ? kortFor(apning) : hvem === 'alle' || farge ? medFarge(ui.kort(), farge) : [];
  if (!kort.length) {
    tekstSide(ui, `<p class="eyebrow">${t('ØV PÅ ALLE KORT', 'PRACTISE ALL CARDS')}${fargeMerke(farge)}</p><h1>${t('Ingen kort å øve på ennå', 'No cards to practise yet')}</h1><p>${t('Kortene kommer fra repertoaret ditt, så vi begynner der.', 'The cards come from your repertoire, so we start there.')}</p><a class="button primary" href="${byggAdresse(farge)}">${t('Bygg repertoaret', 'Build your repertoire')}</a>`, farge);
    return;
  }
  visOvelse(ui, ovelseRekke(kort, { stokket: orden === 'stokket' }), { tittel: apning ? t(`Øv på ${apning.navn}`, `Practise ${apning.navn}`) : farge ? t(`Øv på alle kort som ${fargeNavn(farge)}`, `Practise all cards as ${FARGE[farge]}`) : t('Øv på alle kort', 'Practise all cards'), farge: farge ?? apning?.farge ?? null });
}

export function visKortokt(ui, farge = null) {
  ui.stopp();
  ui.settTast(null);
  document.title = `${t('Dagens økt', "Today's session")}${farge ? ` · ${FARGE[farge]}` : ''} · ${t('Åpninger', 'Openings')}`;
  if (!medFarge(ui.valgte(), farge).length) {
    tekstSide(ui, `<p class="eyebrow">${t('DAGENS ØKT', "TODAY'S SESSION")}${fargeMerke(farge)}</p><h1>${t('Velg åpningene dine først', 'Choose your openings first')}</h1><p>${t('Kortene kommer fra repertoaret ditt, så vi begynner der.', 'The cards come from your repertoire, so we start there.')}</p><a class="button primary" href="${byggAdresse(farge)}">${t('Bygg repertoaret', 'Build your repertoire')}</a>`, farge);
    return;
  }
  const ko = klareKort(ui, farge);
  if (!ko.kort.length) { intetKlart(ui, ko, farge); return; }
  // Whether the new cards' openings have a walkthrough is asked for once, before the session starts.
  const ider = [...new Set(ko.nyeKort.flatMap(kort => kort.kilder.map(kilde => kilde.apning.id)))];
  if (ui.kurs && !ui.kurs.alleKjent(ider)) {
    const her = location.hash;
    ui.kurs.sjekk(ider).then(() => { if (location.hash === her) visKortokt(ui, farge); });
    return;
  }
  kjorOkt(ui, lagOkt(ko.klare, Math.random, ko.nyeKort), null, farge);
}

function kjorOkt(ui, okt, ovelse = null, farge = ovelse?.farge ?? null) {
  const { brett, evalbar, panel, linje } = ui.brettside(`<header class="ap-okt-topp"><a href="${repertoarAdresse(farge)}">${t('← Avslutt', '← Quit')}</a><span class="ap-okt-teller" id="ap-okt-teller"></span><div id="ap-okt-spor"></div>${ovelse ? `<p class="ap-ovelse-linje">${IKKE_TIMEPLAN}</p>` : ''}</header>`);
  const teller = ui.main.querySelector('#ap-okt-teller');
  let aktiv = null;
  // Set while the player looks back at another card: { plass, kort, kilde }.
  let tilbakeSer = null;
  let enter = null;
  const spor = lagSpor(ui.main.querySelector('#ap-okt-spor'), { naarValgt: velgSegment });

  const hovedKilde = kort => kort.kilder.find(k => k.node) ?? kort.kilder.find(k => !k.godtatt) ?? kort.kilder[0];
  const aktivPlass = () => okt.kortliste.findIndex(k => k.id === aktiv?.kort.id);
  const tegnSpor = () => spor.tegn(sporSegmenter(okt, aktiv?.kort.id), tilbakeSer?.plass ?? aktivPlass());

  ui.settTast(event => {
    if (event.target.closest?.('.ap-brett, input, select, textarea')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); spor.flytt(event.key === 'ArrowLeft' ? -1 : 1); }
    if (event.key === 'Home') { event.preventDefault(); spor.gaaTil(0); }
    if ((event.key === 'End' || event.key === 'Escape') && tilbakeSer) { event.preventDefault(); tilAktiv(); }
    if (event.key === 'Enter' && enter && !event.target.closest?.('a, button:not(.square)')) { event.preventDefault(); enter(); }
  });

  function stillingFor(kilde) {
    const chess = new Chess();
    let sist = null;
    for (const san of kilde.forTrekk) { const m = chess.move(san); sist = { from: m.from, to: m.to }; }
    return { fen: chess.fen(), sist };
  }
  const visPilerFor = kort => [...new Map(kort.kilder.filter(k => !k.godtatt).map(k => [k.san, { fra: k.fra, til: k.til, type: 'hint' }])).values()];

  // Plays the last half-moves in, so the player arrives in the position and is not just shown it.
  function spillInn(kort, kilde, naarFerdig) {
    const chess = new Chess();
    const fener = [chess.fen()];
    const trekk = kilde.forTrekk.map(san => { const m = chess.move(san); fener.push(chess.fen()); return m; });
    const sist = i => (i ? { from: trekk[i - 1].from, to: trekk[i - 1].to } : null);
    const siste = trekk.length;
    let i = rolig() ? siste : Math.max(0, siste - (okt.vurdert.has(kort.id) ? HALVTREKK_IGJEN : HALVTREKK));
    brett.sett({ fen: fener[i], orientering: kort.farge, sist: sist(i), laast: i < siste });
    if (i === siste) { naarFerdig(sist(i)); return; }
    const steg = () => {
      i += 1;
      brett.sett({ fen: fener[i], sist: sist(i), laast: i < siste, gli: true });
      if (i < siste) ui.etter(STEG, steg);
      else naarFerdig(sist(i));
    };
    ui.etter(FORSTE_PAUSE, steg);
  }

  function visSporsmal() {
    const { kort, kilde, igjen, fersk } = aktiv;
    // A trap's name can be the answer ("Rokade mot …Sxe4"), so it waits until the card is answered.
    const eyebrow = `${esc(kilde.apning.navn.toUpperCase())} · ${kilde.felle ? ETIKETT.felle() : esc(kilde.linje)}`;
    const sporsmal = kilde.felle && !kilde.node ? esc(kilde.felle.tekst) : igjen ? t('Denne tar vi en gang til. Hva spiller du?', "Let's take this one again. What do you play?") : fersk ? t('Husker du denne? Hva spiller du her?', 'Remember this one? What do you play here?') : t('Hva spiller du her?', 'What do you play here?');
    panel.innerHTML = `${trenerBoble(`<p class="eyebrow">${eyebrow}</p><p class="ap-sier">${sporsmal}</p>`)}<div class="ap-kontroller ap-rad"><button type="button" class="button secondary" data-hint ${aktiv.klar && !aktiv.hint ? '' : 'disabled'}>${aktiv.hint ? t('Brikken er merket', 'The piece is marked') : 'Hint'}</button></div>`;
    panel.querySelector('[data-hint]').addEventListener('click', () => {
      aktiv.hint = true;
      brett.sett({ sist: aktiv.sist, merket: kort.kilder.map(k => k.fra) });
      ui.respons(t('Brikken er merket.', 'The piece is marked.'));
      visSporsmal();
    });
  }

  const visPiler = () => visPilerFor(aktiv.kort);
  const visFra = () => visPiler().map(pil => pil.fra);

  // A new card: the arrow shows the move, the coach says why, and the player plays it.
  function visLaering() {
    const { kort, kilde, klar } = aktiv;
    const eyebrow = `${t('NYTT TREKK', 'NEW MOVE')} · ${esc(kilde.apning.navn.toUpperCase())} · ${esc(kilde.linje)}`;
    panel.innerHTML = trenerBoble(`<p class="eyebrow">${eyebrow}</p>${laerTekst(kort, kilde)}<p class="ap-gjor">${klar ? t('Din tur: spill trekket på brettet, der pilen viser.', 'Your turn: play the move on the board, where the arrow points.') : t('Se på stillingen først.', 'Look at the position first.')}</p>`);
  }

  function laertTrekk(trekk) {
    const { kort, kilde, sist } = aktiv;
    if (!kort.trekk.includes(trekk.san)) {
      brett.rist();
      brett.sett({ sist, piler: visPiler(), merket: visFra() });
      ui.respons(t(`Følg den rosa pilen: ${norsk(kilde.san)}.`, `Follow the pink arrow: ${norsk(kilde.san)}.`), 'feil');
      return;
    }
    vistKort(okt, kort, ui.fremgang());
    if (!okt.ovelse) ui.lagre();
    ui.settTrekk(null);
    spillPaBrettet(trekk, kort, kilde);
    const ros = tilfeldig(t(['Sånn ja!', 'Akkurat sånn.', 'Fint!'], ["That's it!", 'Just like that.', 'Nice!']));
    svarRespons(`${ros} ${norsk(trekk.san)}`, 'bra');
    evalbar.hold(false);
    fremover(`<p class="eyebrow">${esc(kilde.apning.navn.toUpperCase())} · ${esc(kilde.linje)}</p><p class="ap-sier"><strong>${ros}</strong> ${t(`Nå har du spilt ${esc(norsk(trekk.san))} selv.`, `Now you've played ${esc(norsk(trekk.san))} yourself.`)}</p>${forklaringFor(kort, trekk.san, { ideErSagt: true, felleErSagt: true, innErSagt: true })}${okt.ovelse ? '' : `<p class="ap-kilde">${t('Om litt spør jeg deg om den igjen.', "In a bit I'll ask you about it again.")}</p>`}`, 'bra');
  }

  function spillPaBrettet(trekk, kort, kilde) {
    const treff = kort.kilder.find(k => k.san === trekk.san && k.node) ?? kort.kilder.find(k => k.san === trekk.san);
    const etter = new Chess(brett.chess.fen());
    etter.move(trekk.san);
    const bilde = { fen: etter.fen(), orientering: kort.farge, sist: { from: trekk.from, to: trekk.to }, laast: true, piler: piler(treff.node?.entry.piler) };
    brett.sett({ ...bilde, gli: true });
    if (aktiv?.kort === kort) aktiv.bilde = bilde;
    linje.textContent = sanTekst([...kilde.forTrekk, trekk.san]);
    linje.scrollLeft = linje.scrollWidth;
    return treff;
  }

  const svarRespons = (...respons) => { aktiv.respons = respons; ui.respons(...respons); };

  // The answer stays on screen until the player moves on.
  function fremover(tekst, stemning) {
    aktiv.svart = { tekst, stemning, linje: linje.textContent };
    tegnSpor();
    const siste = okt.ko.length === 1;
    panel.innerHTML = `${trenerBoble(tekst, { stemning })}<div class="ap-kontroller ap-okt-neste"><button type="button" class="button primary" data-neste>${siste ? t('Se oppsummering ▶', 'See summary ▶') : t('Neste ▶', 'Next ▶')}</button></div>`;
    const knapp = panel.querySelector('[data-neste]');
    const neste = () => { const tastatur = knapp.matches(':focus-visible'); okt.ko.shift(); okt.gjort += 1; visKort(tastatur); };
    knapp.addEventListener('click', neste);
    // A keyboard player moves on with the button; everyone else has Enter anyway, without a focus ring.
    if (ui.main.querySelector('.ap-brett :focus-visible')) knapp.focus({ preventScroll: true });
    enter = neste;
  }

  function velgSegment(plass) {
    if (!aktiv) return;
    if (okt.kortliste[plass] === aktiv.kort) { if (tilbakeSer) tilAktiv(); return; }
    visTilbake(plass);
  }

  // Looking back: the position, the move and the explanation. Nothing here touches the schedule.
  function visTilbake(plass) {
    const kort = okt.kortliste[plass];
    const kilde = hovedKilde(kort);
    const { fen, sist } = stillingFor(kilde);
    tilbakeSer = { plass, kort, kilde };
    ui.stopp();
    ui.settTrekk(null);
    ui.respons();
    enter = null;
    ui.brukOppslag(kilde.apning);
    // The board first, so the bar never shows the number of the position we left.
    brett.sett({ fen, orientering: kort.farge, sist, laast: true, piler: visPilerFor(kort) });
    evalbar.hold(false);
    linje.textContent = sanTekst(kilde.forTrekk);
    linje.scrollLeft = linje.scrollWidth;
    teller.textContent = t(`Ser på kort ${plass + 1}`, `Looking at card ${plass + 1}`);
    const status = okt.resultat.get(kort.id);
    const etikett = status === 'vist' ? '' : `<p class="ap-kilde">${t('Første svar', 'First answer')}: ${statusTekst(status)}.</p>`;
    panel.innerHTML = `${trenerBoble(`<p class="eyebrow">${t('TILBAKE', 'LOOKING BACK')} · ${esc(kilde.apning.navn.toUpperCase())} · ${esc(kilde.linje)}</p>${laerTekst(kort, kilde)}${forklaringFor(kort, kilde.san, { ideErSagt: true, felleErSagt: true, innErSagt: true })}${etikett}`, { live: false })}<div class="ap-kontroller ap-rad"><button type="button" class="button secondary" data-prov>${t('Prøv igjen', 'Try again')}</button><button type="button" class="button primary" data-her>${t('Til kortet du er på ▶', 'To your current card ▶')}</button></div>`;
    panel.querySelector('[data-prov]').addEventListener('click', () => provIgjen(plass));
    panel.querySelector('[data-her]').addEventListener('click', tilAktiv);
    tegnSpor();
  }

  // The move once more, as practice: no box moves and no mistake is noted.
  function provIgjen(plass, melding = '') {
    const { kort, kilde } = tilbakeSer;
    const { fen, sist } = stillingFor(kilde);
    evalbar.hold(true);
    brett.sett({ fen, orientering: kort.farge, sist, laast: false, piler: melding ? visPilerFor(kort) : [] });
    ui.respons(melding ? t(`Her vil vi spille ${norsk(kilde.san)}.`, `Here we want ${norsk(kilde.san)}.`) : '', melding ? 'feil' : '');
    panel.innerHTML = `${trenerBoble(`<p class="eyebrow">${t('PRØV IGJEN', 'TRY AGAIN')} · ${esc(kilde.apning.navn.toUpperCase())}</p><p class="ap-sier">${melding ? esc(melding) : t('Hva spiller du her?', 'What do you play here?')}</p><p class="ap-kilde">${IKKE_TIMEPLAN}</p>`, { stemning: melding ? 'feil' : '' })}<div class="ap-kontroller ap-rad"><button type="button" class="button secondary" data-tilbake-kort>${t('Se forklaringen', 'See the explanation')}</button><button type="button" class="button primary" data-her>${t('Til kortet du er på ▶', 'To your current card ▶')}</button></div>`;
    panel.querySelector('[data-tilbake-kort]').addEventListener('click', () => visTilbake(plass));
    panel.querySelector('[data-her]').addEventListener('click', tilAktiv);
    ui.settTrekk(trekk => {
      if (!kort.trekk.includes(trekk.san)) { brett.rist(); provIgjen(plass, t(`Du spilte ${norsk(trekk.san)}. Følg den rosa pilen.`, `You played ${norsk(trekk.san)}. Follow the pink arrow.`)); return; }
      ui.settTrekk(null);
      const etter = new Chess(fen);
      etter.move(trekk.san);
      brett.sett({ fen: etter.fen(), orientering: kort.farge, sist: { from: trekk.from, to: trekk.to }, laast: true, gli: true });
      evalbar.hold(false);
      ui.respons(`${tilfeldig(ROS)} ${norsk(trekk.san)}`, 'bra');
      panel.innerHTML = `${trenerBoble(`<p class="ap-sier"><strong>${tilfeldig(ROS)}</strong> ${esc(norsk(trekk.san))}.</p><p class="ap-kilde">${IKKE_TIMEPLAN}</p>`, { stemning: 'bra' })}<div class="ap-kontroller ap-rad"><button type="button" class="button secondary" data-prov>${t('Prøv igjen', 'Try again')}</button><button type="button" class="button primary" data-her>${t('Til kortet du er på ▶', 'To your current card ▶')}</button></div>`;
      panel.querySelector('[data-prov]').addEventListener('click', () => provIgjen(plass));
      panel.querySelector('[data-her]').addEventListener('click', tilAktiv);
    });
  }

  // Back to where the session stands: an answered card as it was left, and a waiting one ready for its move.
  function tilAktiv() {
    tilbakeSer = null;
    ui.respons();
    ui.settTrekk(null);
    const { kort, kilde, svart, bilde } = aktiv;
    ui.brukOppslag(kilde.apning);
    settTeller();
    if (svart) {
      brett.sett(bilde);
      evalbar.hold(false);
      linje.textContent = svart.linje;
      linje.scrollLeft = linje.scrollWidth;
      ui.respons(...aktiv.respons);
      fremover(svart.tekst, svart.stemning);
      return;
    }
    const { fen, sist } = stillingFor(kilde);
    evalbar.hold(true);
    brett.sett({ fen, orientering: kort.farge, sist, laast: false });
    linje.textContent = sanTekst(kilde.forTrekk);
    linje.scrollLeft = linje.scrollWidth;
    framme(sist, false);
    tegnSpor();
  }

  function settTeller() {
    const { laer, igjen, fersk } = aktiv;
    const merke = okt.ovelse ? t('Øving', 'Practice') : laer ? t('Nytt trekk', 'New move') : igjen ? t('En gang til', 'Once more') : fersk ? t('Husker du?', 'Remember?') : t('Repetisjon', 'Review');
    teller.textContent = `${farge ? `${FARGE[farge]} · ` : ''}${merke} · ${okt.gjort + 1} ${t('av', 'of')} ${okt.gjort + okt.ko.length}`;
  }

  function framme(sist, tastatur) {
    const { kilde, laer } = aktiv;
    aktiv.klar = true;
    aktiv.sist = sist;
    if (laer) {
      ui.settTrekk(laertTrekk);
      brett.sett({ sist, piler: visPiler(), merket: visFra() });
      ui.respons(t(`Spill ${norsk(kilde.san)}: følg den rosa pilen.`, `Play ${norsk(kilde.san)}: follow the pink arrow.`));
      visLaering();
    } else {
      ui.settTrekk(svar);
      if (aktiv.hint) brett.sett({ sist, merket: aktiv.kort.kilder.map(k => k.fra) });
      visSporsmal();
    }
    if (tastatur) ui.main.querySelector('.ap-brett [tabindex="0"]')?.focus({ preventScroll: true });
  }

  // Once per opening, the first time a session teaches from it.
  function visIntro(apning, videre) {
    const forstegang = !Object.keys(ui.fremgang().kort).length;
    merkIntro(ui.fremgang(), apning.id);
    ui.lagre();
    ui.brukOppslag(apning);
    ui.settTrekk(null);
    ui.respons();
    evalbar.hold(true);
    brett.sett({ fen: apning.startFen, orientering: apning.farge, laast: true });
    linje.textContent = sanTekst(veiInnTrekk(apning));
    linje.scrollLeft = 0;
    teller.textContent = t('Kort fortalt', 'In short');
    ui.main.classList.add('ap-kun-tekst');
    aktiv = null;
    const slik = forstegang ? `<p class="ap-kilde">${t('Slik gjør vi det: Jeg viser deg trekkene ett og ett, og du spiller dem selv. Etter noen kort spør jeg deg om dem igjen.', "Here's how it works: I show you the moves one at a time, and you play them yourself. After a few cards I ask you about them again.")}</p>` : '';
    panel.innerHTML = `${trenerBoble(`<p class="eyebrow">${t('KORT FORTALT', 'IN SHORT')} · ${esc(apning.navn.toUpperCase())}</p><p class="ap-sier">${esc(forsteSetning(apning.intro.karakter))}</p><p><span class="ap-etikett plan">${t('Planen', 'The plan')}</span>${esc(apning.planer[0])}</p>${apning.startTrekk.length ? `<p class="ap-kilde">${t('Vi starter etter', 'We start after')} ${esc(startNotasjon(apning))}.</p>` : ''}${slik}`)}<div class="ap-kontroller ap-okt-neste"><button type="button" class="button primary" data-videre>${t('Vis meg trekkene ▶', 'Show me the moves ▶')}</button><a class="ap-mer" href="#/a/${apning.id}/om">${t('Les mer om', 'Read more about')} ${esc(apning.navn)}</a></div>`;
    const ferdig = () => { ui.main.classList.remove('ap-kun-tekst'); videre(); };
    panel.querySelector('[data-videre]').addEventListener('click', ferdig);
    enter = ferdig;
  }

  // Once per opening, before its first new card: the walkthrough is there if the player wants it first. Never a wall.
  function visKursTilbud(apning, kurs, videre) {
    merkTilbudt(ui.fremgang(), apning.id);
    ui.lagre();
    ui.brukOppslag(apning);
    ui.settTrekk(null);
    ui.respons();
    evalbar.hold(true);
    brett.sett({ fen: apning.startFen, orientering: apning.farge, laast: true });
    linje.textContent = sanTekst(veiInnTrekk(apning));
    linje.scrollLeft = 0;
    teller.textContent = t('Før vi begynner', 'Before we start');
    ui.main.classList.add('ap-kun-tekst');
    aktiv = null;
    const se = `#/a/${apning.id}/gjennomgang`;
    panel.innerHTML = `${trenerBoble(t(`<p class="eyebrow">GJENNOMGANG · ${esc(apning.navn.toUpperCase())}</p><p class="ap-sier">Før jeg lærer deg trekkene: Jeg har en gjennomgang av ${esc(apning.navn)}, omtrent ${flertall(kurs.minutter, 'minutt', 'minutter')}.</p><p>Der viser jeg ideene og planene på brettet, så trekkene gir mening. Vil du se den først? Kortene venter.</p>${kursMeta(kurs)}`, `<p class="eyebrow">WALKTHROUGH · ${esc(apning.navn.toUpperCase())}</p><p class="ap-sier">Before I teach you the moves: I have a walkthrough of ${esc(apning.navn)}, about ${flertall(kurs.minutter, 'minute', 'minutes')}.</p><p>In it I show the ideas and plans on the board, so the moves make sense. Want to watch it first? The cards will wait.</p>${kursMeta(kurs)}`))}<div class="ap-kontroller ap-okt-neste"><a class="button primary" href="${se}">${t('Se gjennomgangen ▶', 'Watch the walkthrough ▶')}</a><button type="button" class="button secondary" data-videre>${t('Nei takk, ta kortene', 'No thanks, go to the cards')}</button></div>`;
    // The board shows what is offered: the walkthrough's poster. The button beside it is the one a keyboard and a screen reader meet.
    brett.ramme.insertAdjacentHTML('beforeend', `<a class="ap-plakat ap-tilbud-plakat" href="${se}" tabindex="-1" aria-hidden="true"><span class="ap-plakat-knapp"><svg viewBox="0 0 24 24" width="20" height="20" focusable="false"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg></span><span class="ap-plakat-tekst">${t('Gjennomgang', 'Walkthrough')}</span></a>`);
    const ferdig = () => { ui.main.classList.remove('ap-kun-tekst'); brett.ramme.querySelector('.ap-tilbud-plakat')?.remove(); videre(); };
    panel.querySelector('[data-videre]').addEventListener('click', ferdig);
    enter = () => { location.hash = se; };
  }

  function visKort(tastatur = false) {
    const kort = okt.ko[0];
    enter = null;
    tilbakeSer = null;
    if (!kort) {
      ui.settTast(null);
      if (okt.ovelse) ovelseFerdig(ui, okt, ovelse); else oppsummering(ui, okt, farge);
      return;
    }
    const kilde = hovedKilde(kort);
    // Taught on another device since the session began: then this is its test.
    if (!okt.ovelse && ui.fremgang().kort[kort.id]) okt.laer.delete(kort.id);
    const laer = okt.laer.has(kort.id);
    const tilbud = laer && !okt.ovelse ? kursTilbud(ui, kilde.apning) : null;
    if (tilbud) { visKursTilbud(kilde.apning, tilbud, () => visKort(tastatur)); return; }
    if (laer && !okt.ovelse && !introSett(ui.fremgang(), kilde.apning.id)) { visIntro(kilde.apning, () => visKort(tastatur)); return; }
    aktiv = { kort, kilde, laer, igjen: okt.vurdert.has(kort.id), fersk: okt.vist.has(kort.id), hint: false, klar: false, sist: null, svart: null, bilde: null };
    ui.brukOppslag(kilde.apning);
    evalbar.hold(true);
    ui.settTrekk(null);
    ui.respons();
    settTeller();
    tegnSpor();
    linje.textContent = sanTekst(kilde.forTrekk);
    linje.scrollLeft = linje.scrollWidth;
    if (laer) visLaering(); else visSporsmal();
    spillInn(kort, kilde, sist => framme(sist, tastatur));
  }

  function svar(trekk) {
    const { kort, kilde, sist, hint, igjen } = aktiv;
    const fremgang = ui.fremgang();
    const riktig = kort.trekk.includes(trekk.san);
    const post = svarKort(okt, kort, riktig ? (hint ? 'hint' : 'riktig') : 'feil', fremgang);
    if (!riktig && !igjen && kilde.node && !okt.ovelse) noterFeil(fremgang, kilde.apning.id, kilde.sti, trekk.san);
    if (!okt.ovelse) ui.lagre();
    ui.settTrekk(null);
    let tekst;
    if (riktig) {
      const treff = spillPaBrettet(trekk, kort, kilde);
      const ros = hint ? t('Riktig, med litt hjelp.', 'Right, with a little help.') : tilfeldig(ROS);
      const hva = treff.node ? ` ${esc(medNummer(treff.node))} – ${esc(treff.node.entry.hva)}` : ` ${esc(norsk(trekk.san))}.`;
      tekst = `<p class="ap-sier"><strong>${ros}</strong>${hva}</p>${forklaringFor(kort, trekk.san)}`;
      svarRespons(`${ros} ${norsk(trekk.san)}`, 'bra');
    } else {
      brett.rist();
      aktiv.bilde = { fen: brett.chess.fen(), orientering: kort.farge, sist, laast: true, piler: [{ fra: trekk.from, til: trekk.to, type: 'fare' }, ...kort.kilder.map(k => ({ fra: k.fra, til: k.til, type: 'hint' }))] };
      brett.sett(aktiv.bilde);
      const vanlig = kilde.node?.entry.vanligeFeil?.[trekk.san];
      tekst = `<p class="ap-sier">${esc(feilTekst(kort, trekk.san))}</p>${forklaringFor(kort, kilde.san, { ideErSagt: !vanlig })}`;
      svarRespons(t(`Her vil vi spille ${norsk(kilde.san)}.`, `Here we want ${norsk(kilde.san)}.`), 'feil');
    }
    evalbar.hold(false);
    const hvaNa = !riktig ? t('Den kommer tilbake om litt.', "It'll be back in a bit.") : post ? (hint ? t(`Den blir stående der den var. ${nesteGang(post)}`, `It stays where it was. ${nesteGang(post)}`) : nesteGang(post)) : t('Nå satt den.', 'Now it stuck.');
    fremover(`<p class="eyebrow">${esc(kilde.apning.navn.toUpperCase())} · ${esc(kilde.linje)}</p>${tekst}<p class="ap-kilde">${hvaNa}</p>`, riktig ? 'bra' : 'feil');
  }

  visKort();
}
