// "Bygg repertoaret": one question at a time, the biggest reply first, so nobody has to understand the slots to get started.
// Each question has its own address, so going back works, and a question can be opened on its own from a gap on the repertoire page.
import { Chess } from '../vendor/chess.mjs';
import { TRENER, esc } from './trener.mjs';
import { flertall, forsteSetning, fyllKursLenker, helTrekk, kursPlass, miniBrett, sanTekst, skarphet, trenerBoble } from './ui.mjs';
import { STARTFORSLAG, alternativer, byggAdresse, byggSteg, dekningTekst, erValgt, fordel, forsteSteg, hullTekst, nabostSteg, oktAdresse, omtrentProsent, repertoarAdresse, settValgt, svarAndel, svarDekning, veiInnTrekk, velgApning } from './repertoar.mjs';
import { lagKort, nyePerDag } from './kort.mjs';
import { t } from '../sprak.mjs';

const VISTE = 3;
const FARGE_NAVN = t({ w: 'SOM HVIT', b: 'SOM SVART' }, { w: 'AS WHITE', b: 'AS BLACK' });
const adresse = (slot, bareHull) => `#/repertoar/bygg/${slot.id}${bareHull ? '/hull' : ''}`;

let helListe = null;
let kvittering = '';
// Black straight from its tab stands on its own; Black after White is the second half of one walk.
let etterHvit = false;

const kortMinne = new WeakMap();
export function kortFor(apning) {
  if (!kortMinne.has(apning)) kortMinne.set(apning, lagKort([apning]));
  return kortMinne.get(apning);
}

function omfang(apning, tempo) {
  const antall = kortFor(apning).length;
  const dager = Math.ceil(antall / tempo);
  return t(`${flertall(antall, 'kort', 'kort')} å lære, ${dager > 1 ? `rundt ${dager} dager` : 'én dag'}`, `${flertall(antall, 'card', 'cards')} to learn, ${dager > 1 ? `around ${dager} days` : 'one day'}`);
}

function fenEtter(sans) {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.fen();
}

function valgKort(apning, fremgang) {
  const valgt = erValgt(fremgang, apning.id);
  const vei = veiInnTrekk(apning);
  const merke = valgt ? `<span class="ap-alt-merke valgt">${t('Valgt', 'Chosen')}</span>` : STARTFORSLAG.includes(apning.id) ? `<span class="ap-alt-merke">${t(`${TRENER.navn}s forslag`, `${TRENER.navn}'s pick`)}</span>` : '';
  return `<li class="ap-alt">
    <button type="button" class="ap-alt-knapp" aria-pressed="${valgt}" data-ta="${apning.id}">
      ${miniBrett(fenEtter(vei), apning.farge)}
      <span class="ap-alt-tekst">
        <span class="ap-alt-navn"><b>${esc(apning.navn)}</b>${merke}</span>
        <span class="ap-veiinn">${esc(sanTekst(vei))}</span>
        <span class="ap-alt-setning">${esc(forsteSetning(apning.kort))}</span>
        <span class="ap-merker"><span class="ap-skarp">${t('Skarphet', 'Sharpness')} ${skarphet(apning)}</span><span>${esc(omfang(apning, nyePerDag(fremgang)))}</span></span>
      </span>
    </button>
    <a class="ap-apne" href="#/a/${apning.id}/om" aria-label="${t('Les om', 'Read about')} ${esc(apning.navn)}">${t('Les om', 'Read more')}</a>
    ${kursPlass(apning.id)}
  </li>`;
}

function dekningLinje(slots, fremgang, farge) {
  const dekning = svarDekning(slots, fremgang, farge);
  if (!dekning.valgte) return '';
  return `<p class="ap-bygg-dekning"><span class="ap-spor"><span style="width:${Math.round(dekning.prosent / 5) * 5}%"></span></span>${esc(dekningTekst(dekning, farge))}</p>`;
}

function etterSiste(farge) { return `#/repertoar/bygg/${farge === 'w' ? 'hvit-klar' : 'ferdig'}`; }

function visSporsmal(ui, slots, slot, bareHull) {
  const fremgang = ui.fremgang();
  const steg = byggSteg(slots).filter(s => s.farge === slot.farge);
  const nummer = steg.indexOf(slot) + 1;
  const liste = alternativer(slot, fremgang);
  const vis = helListe === slot.id ? liste : liste.slice(0, VISTE);
  const harValg = slot.apninger.some(apning => erValgt(fremgang, apning.id));
  const andel = svarAndel(slot);
  const sporsmal = slot.sporsmal ?? (slot.linjer.length ? t(`Hva vil du spille når motstanderen svarer ${slot.mot}?`, `What do you want to play when your opponent answers ${slot.mot}?`) : t('Vil du ha med noe mer?', 'Want to add anything else?'));
  const foran = nummer > 1 ? '' : slot.farge === 'w' ? t('<p>Som hvit åpner du med 1.e4. Nå velger vi hva du spiller mot hvert svar, det vanligste først.</p>', '<p>As White you open 1.e4. Now we pick what you play against each reply, the most common first.</p>') : t('<p>Som svart velger vi svaret ditt på det hvit åpner med, det vanligste først.</p>', '<p>As Black we pick your answer to what White opens with, the most common first.</p>');
  const hvorOfte = andel ? t(`<p>Det møter du i ${esc(omtrentProsent(andel))} av partiene ${slot.farge === 'w' ? 'mot 1.e4' : 'som svart'}. Tallet er et grovt anslag.</p>`, `<p>You meet this in ${esc(omtrentProsent(andel))} of your games ${slot.farge === 'w' ? 'with 1.e4' : 'as Black'}. The number is a rough estimate.</p>`) : '';
  const merkelapp = liste.length === 1 ? t('<p>Her har jeg ett forslag. Ta det, eller hopp over.</p>', '<p>I have one suggestion here. Take it, or skip.</p>') : '';
  const forrige = nabostSteg(slots, fremgang, slot.id, -1, { bareHull });
  const tilbake = forrige ? adresse(forrige, bareHull) : slot.farge === 'b' && etterHvit ? '#/repertoar/bygg/hvit-klar' : repertoarAdresse(slot.farge);
  const videre = () => { const neste = nabostSteg(slots, ui.fremgang(), slot.id, 1, { bareHull }); return neste ? adresse(neste, bareHull) : etterSiste(slot.farge); };
  ui.main.innerHTML = `
    <header class="ap-okt-topp ap-bygg-topp"><a href="${repertoarAdresse(slot.farge)}">${t('← Ferdig for nå', '← Done for now')}</a><span class="ap-okt-teller">${slot.farge === 'w' ? t('Hvit', 'White') : t('Svart', 'Black')} · ${nummer} ${t('av', 'of')} ${steg.length}</span><span class="ap-spor"><span style="width:${Math.round(nummer / steg.length * 100)}%"></span></span></header>
    ${kvittering ? `<p class="ap-bygg-kvittering" role="status">${esc(kvittering)}</p>` : ''}
    <section class="ap-hero ap-bygg-hero">${trenerBoble(`<p class="eyebrow">${t('BYGG REPERTOARET', 'BUILD YOUR REPERTOIRE')} · ${FARGE_NAVN[slot.farge]}</p><h1>${helTrekk(esc(sporsmal))}</h1>${foran}${hvorOfte}${merkelapp}`, { live: false })}</section>
    <ul class="ap-alternativer">${vis.map(apning => valgKort(apning, fremgang)).join('')}</ul>
    ${vis.length < liste.length ? `<button type="button" class="ap-lenke ap-bygg-flere" data-alle>${t(`Vis alle ${liste.length} åpningene her`, `Show all ${liste.length} openings here`)}</button>` : ''}
    <div class="ap-bygg-knapper"><a class="button secondary" href="${tilbake}">${t('◀ Tilbake', '◀ Back')}</a><button type="button" class="button secondary" data-hopp>${harValg ? t('Behold og gå videre ▶', 'Keep and go on ▶') : t('Hopp over ▶', 'Skip ▶')}</button></div>
    ${harValg ? `<p class="ap-bygg-fjern"><button type="button" class="ap-lenke" data-fjern>${t('Fjern valget her', 'Remove the choice here')}</button></p>` : ''}
    ${dekningLinje(slots, fremgang, slot.farge)}`;
  kvittering = '';
  fyllKursLenker(ui.main, ui);

  ui.main.querySelector('[data-alle]')?.addEventListener('click', () => { helListe = slot.id; visSporsmal(ui, slots, slot, bareHull); ui.main.querySelector('.ap-alternativer button')?.focus({ preventScroll: true }); });
  ui.main.querySelector('[data-hopp]').addEventListener('click', () => { location.hash = videre(); });
  ui.main.querySelector('[data-fjern]')?.addEventListener('click', () => {
    for (const apning of slot.apninger) if (erValgt(ui.fremgang(), apning.id)) settValgt(ui.fremgang(), apning.id, false);
    ui.lagre();
    visSporsmal(ui, slots, slot, bareHull);
  });
  ui.main.querySelectorAll('[data-ta]').forEach(knapp => knapp.addEventListener('click', () => {
    const apning = slot.apninger.find(a => a.id === knapp.dataset.ta);
    const naa = ui.fremgang();
    if (!erValgt(naa, apning.id)) {
      const byttet = velgApning(naa, apning, slot);
      ui.lagre();
      kvittering = byttet.length ? t(`${apning.navn} er med, i stedet for ${byttet.map(a => a.navn).join(' og ')}.`, `${apning.navn} is in, instead of ${byttet.map(a => a.navn).join(' and ')}.`) : t(`${apning.navn} er med.`, `${apning.navn} is in.`);
    }
    helListe = null;
    location.hash = videre();
  }));
}

function valgListe(slots, fremgang, farge) {
  const rader = byggSteg(slots).filter(slot => slot.farge === farge).map(slot => {
    const valgte = slot.apninger.filter(apning => erValgt(fremgang, apning.id));
    return `<li><a href="${adresse(slot)}"><span>${t('Mot', 'Against')} ${esc(slot.mot)}</span><b${valgte.length ? '' : ' class="tom"'}>${valgte.length ? esc(valgte.map(a => a.navn).join(t(' og ', ' and '))) : t('Ikke valgt', 'Not chosen')}</b></a></li>`;
  });
  return `<ul class="ap-bygg-liste">${rader.join('')}</ul>`;
}

function hullLinje(slots, fremgang, farge) {
  const { hull, valgte } = svarDekning(slots, fremgang, farge);
  return hull && valgte ? `<p>${esc(hullTekst(hull))}</p>` : '';
}

function visHvitKlar(ui, slots) {
  const fremgang = ui.fremgang();
  const dekning = svarDekning(slots, fremgang, 'w');
  const tittel = dekning.valgte ? t('Da er hvit på plass', 'White is all set') : t('Du hoppet over hvit', 'You skipped White');
  const svart = forsteSteg(slots, fremgang, 'b');
  ui.main.innerHTML = `
    <section class="ap-hero ap-bygg-hero ap-rep-hero">${trenerBoble(`<p class="eyebrow">${t('BYGG REPERTOARET · SOM HVIT', 'BUILD YOUR REPERTOIRE · AS WHITE')}</p><h1>${tittel}</h1>${dekning.valgte ? `<p>${esc(dekningTekst(dekning, 'w'))}</p>${hullLinje(slots, fremgang, 'w')}` : t('<p>Det er helt greit. Du kan ta svart nå, eller gå tilbake og velge.</p>', '<p>That is totally fine. You can do Black now, or go back and choose.</p>')}`, { live: false })}</section>
    ${valgListe(slots, fremgang, 'w')}
    <div class="ap-bygg-knapper ap-bygg-slutt">${svart ? `<a class="button primary" href="#/repertoar/bygg/svart/videre">${t('Fortsett med svart ▶', 'Go on with Black ▶')}</a>` : ''}${dekning.valgte ? `<a class="button ${svart ? 'secondary' : 'primary'}" href="${oktAdresse('w')}">${t('Stopp her og start dagens økt', "Stop here and start today's session")}</a>` : `<a class="button secondary" href="${repertoarAdresse('w')}">${t('Til repertoaret', 'To your repertoire')}</a>`}</div>`;
}

// The end of Black on its own: only Black's answers, and White stays an offer.
function visSvartKlar(ui, slots) {
  const fremgang = ui.fremgang();
  const dekning = svarDekning(slots, fremgang, 'b');
  const hvitTom = !svarDekning(slots, fremgang, 'w').valgte;
  ui.main.innerHTML = `
    <section class="ap-hero ap-bygg-hero ap-rep-hero">${trenerBoble(`<p class="eyebrow">${t('BYGG REPERTOARET · SOM SVART', 'BUILD YOUR REPERTOIRE · AS BLACK')}</p><h1>${dekning.valgte ? t('Da er svart på plass', 'Black is all set') : t('Ingenting er valgt ennå', 'Nothing chosen yet')}</h1>${dekning.valgte ? `<p>${esc(dekningTekst(dekning, 'b'))}</p>${hullLinje(slots, fremgang, 'b')}${t('<p>Nå lærer jeg deg trekkene, litt hver dag. Du kan bytte når du vil.</p>', '<p>Now I teach you the moves, a little every day. You can switch whenever you like.</p>')}` : t('<p>Det går fint. Start på nytt når du er klar, eller se gjennom alt selv.</p>', "<p>That's fine. Start again when you're ready, or look through it all yourself.</p>")}`, { live: false })}</section>
    ${valgListe(slots, fremgang, 'b')}
    <div class="ap-bygg-knapper ap-bygg-slutt">${dekning.valgte ? `<a class="button primary" href="${oktAdresse('b')}">${t('Start dagens økt ▶', "Start today's session ▶")}</a>` : `<a class="button primary" href="${byggAdresse('b')}">${t('Start på nytt', 'Start again')}</a>`}<a class="button secondary" href="${repertoarAdresse('b')}">${t('Til repertoaret', 'To your repertoire')}</a>${hvitTom ? `<a class="button secondary" href="${byggAdresse('w')}">${t('Sett opp hvit også', 'Set up White too')}</a>` : ''}</div>`;
}

function visFerdig(ui, slots) {
  const fremgang = ui.fremgang();
  const hvit = svarDekning(slots, fremgang, 'w');
  const svart = svarDekning(slots, fremgang, 'b');
  const noe = hvit.valgte || svart.valgte;
  const linjer = [[hvit, 'w'], [svart, 'b']].filter(([d]) => d.valgte).map(([d, farge]) => `<p>${esc(dekningTekst(d, farge))}</p>`).join('');
  ui.main.innerHTML = `
    <section class="ap-hero ap-bygg-hero ap-rep-hero">${trenerBoble(`<p class="eyebrow">${t('BYGG REPERTOARET', 'BUILD YOUR REPERTOIRE')}</p><h1>${noe ? t('Da er repertoaret klart', 'Your repertoire is ready') : t('Ingenting er valgt ennå', 'Nothing chosen yet')}</h1>${noe ? `${linjer}${t('<p>Nå lærer jeg deg trekkene, litt hver dag. Du kan bytte når du vil.</p>', '<p>Now I teach you the moves, a little every day. You can switch whenever you like.</p>')}` : t('<p>Det går fint. Start på nytt når du er klar, eller se gjennom alt selv.</p>', "<p>That's fine. Start again when you're ready, or look through it all yourself.</p>")}`, { live: false })}</section>
    <section class="ap-gruppe"><h2>${t('Som hvit', 'As White')}</h2>${valgListe(slots, fremgang, 'w')}</section>
    <section class="ap-gruppe"><h2>${t('Som svart', 'As Black')}</h2>${valgListe(slots, fremgang, 'b')}</section>
    <div class="ap-bygg-knapper ap-bygg-slutt">${noe ? t('<a class="button primary" href="#/repertoar/kort">Start dagens økt ▶</a><a class="button secondary" href="#/repertoar">Til repertoaret</a>', '<a class="button primary" href="#/repertoar/kort">Start today\'s session ▶</a><a class="button secondary" href="#/repertoar">To your repertoire</a>') : t('<a class="button primary" href="#/repertoar/bygg">Start på nytt</a><a class="button secondary" href="#/repertoar">Til repertoaret</a>', '<a class="button primary" href="#/repertoar/bygg">Start again</a><a class="button secondary" href="#/repertoar">To your repertoire</a>')}</div>`;
}

export function visBygg(ui, hvor, modus) {
  ui.brettBort();
  document.title = t('Bygg repertoaret · Åpninger', 'Build your repertoire · Openings');
  const slots = fordel(ui.alle());
  const fremgang = ui.fremgang();
  if (hvor === 'svart' || modus === 'hull') etterHvit = modus === 'videre';
  if (hvor === 'hvit-klar') { visHvitKlar(ui, slots); return; }
  if (hvor === 'ferdig') { if (etterHvit) visFerdig(ui, slots); else visSvartKlar(ui, slots); return; }
  const slot = hvor === 'svart' || !hvor ? forsteSteg(slots, fremgang, hvor === 'svart' ? 'b' : 'w') : slots.find(s => s.id === hvor && s.apninger.length);
  if (!slot) { location.hash = hvor === 'svart' ? '#/repertoar/bygg/ferdig' : repertoarAdresse(null); return; }
  visSporsmal(ui, slots, slot, modus === 'hull');
}
