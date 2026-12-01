import { Chess } from '../vendor/chess.mjs';
import { lesApning, trekkNummer, veiTil } from './modell.mjs';
import { lagBrett, piler } from './brett.mjs';
import { lagEvalbar, lagretOppslag, KREDITT } from './evalbar.mjs';
import { ETIKETT, TRENER, norsk, medNummer, forklaring, feilKommentar, ROS, esc, hilsen } from './trener.mjs';
import { FARGE, NIVA, flertall, skarphet, startNotasjon, stiTekst, trenerBoble } from './ui.mjs';
import * as rep from './repetisjon.mjs';
import { lagSynk } from './synk.mjs';
import { fargeFra, oktAdresse, repertoarAdresse, valgteApninger, velgBlandetLinje } from './repertoar.mjs';
import { lagKort } from './kort.mjs';
import { visRepertoar } from './repertoar-side.mjs';
import { nesteStegHtml, taFlere, visKortokt, visTrening } from './kort-okt.mjs';
import { visBygg } from './bygg.mjs';
import { lagKursLager } from './kurs.mjs';
import { visGjennomgang } from './gjennomgang.mjs';
import { oversettData } from './engelsk.mjs';
import { lastPaNyttVedSprakbytte, t } from '../sprak.mjs';

const DATA = '/sjakk/apninger/data/';
// The open tab belongs to the device, so it stays out of the progress and out of the sync.
const FANE = 'sjakk-apninger-fane';
const main = document.querySelector('#innhold');
const lager = (() => { try { return window.localStorage; } catch { return { getItem: () => null, setItem() {} }; } })();
let manifest = null;
const apninger = new Map();
let fremgang = rep.lesFremgang(lager);
let fargeFilter = 'alle';
let timer = null;
let brett = null;
let evalbar = null;
let tilstand = {};
let tastLytter = null;
let ventende = null;
let oppslag = () => null;
let kortMinne = { nokkel: null, kort: [] };
let kom = '';
let avspiller = null;
// Walkthroughs are fetched when a page needs one. manifest.kurs, when it is there, says which exist.
const kursLager = lagKursLager({ adresse: id => `${DATA}kurs/${id}.json`, apning: id => apninger.get(id), liste: () => manifest?.kurs ?? null });
const stoppAvspiller = () => { avspiller?.avslutt(); avspiller = null; };

function visKonto(status) {
  const felt = document.querySelector('#ap-konto');
  felt.hidden = !status;
  if (status === 'inne') felt.innerHTML = t('Lagret på <a href="/konto">kontoen din</a>.', 'Saved to <a href="/konto">your account</a>.');
  if (status === 'ute') felt.innerHTML = t('Vil du ha repertoaret på alle enhetene dine? <a href="/logg-inn?neste=/sjakk-for-1/apninger">Logg inn</a>.', 'Want your repertoire on all your devices? <a href="/logg-inn?neste=/sjakk-for-1/apninger">Log in</a>.');
}

const erRepertoarside = hash => /^#\/repertoar(\/(hvit|svart))?$/.test(hash);
// Only the overview pages redraw. A board or a summary stays as it is: what came from another device shows on the next screen.
const erOversikt = () => !brett && (['', '#', '#/'].includes(location.hash) || erRepertoarside(location.hash));
const synk = lagSynk({ lager, hent: () => fremgang, status: visKonto, sett(ny) { fremgang = ny; rep.lagreFremgang(lager, fremgang); if (erOversikt()) rute(); } });
// synk: false keeps a small change (where a walkthrough stands) on the device until the next real save.
const lagre = ({ synk: send = true } = {}) => { rep.lagreFremgang(lager, fremgang); if (send) synk.endret(); };
const tilfeldig = liste => liste[Math.floor(Math.random() * liste.length)];
const stopp = () => { clearTimeout(timer); timer = null; };
const fjernEvalbar = () => { evalbar?.avslutt(); evalbar = null; };

const oppslagMinne = new WeakMap();
function oppslagFor(apning) {
  if (!oppslagMinne.has(apning)) oppslagMinne.set(apning, lagretOppslag(apning.noder));
  return oppslagMinne.get(apning);
}

// Board, evaluation bar and panel. Everything with a board uses this, so the layout stays the same.
function lagBrettside(topp) {
  main.innerHTML = `${topp}<div class="ap-oppsett"><section class="ap-brettsone" aria-label="Brett"><div id="ap-brett"></div><div id="ap-avspiller" class="ap-avspiller" hidden></div><div id="ap-eval"></div><p id="ap-respons" class="ap-respons" aria-hidden="true" hidden></p><p id="ap-linje" class="ap-linje"></p></section><aside id="ap-panel" class="ap-panel"></aside></div><p class="ap-fotnote">${KREDITT}</p>`;
  fjernEvalbar();
  evalbar = lagEvalbar(main.querySelector('#ap-eval'), { lager });
  brett = lagBrett(main.querySelector('#ap-brett'), { naarTrekk: trekk => tilstand.naarTrekk?.(trekk), naarStilling: (fen, orientering) => evalbar.settStilling(fen, { orientering, lagret: oppslag(fen) }) });
}

const alleApninger = () => [...apninger.values()];
const valgte = () => valgteApninger(fremgang, alleApninger());
function repertoarKort() {
  const utvalg = valgte();
  const nokkel = utvalg.map(apning => apning.id).join();
  if (nokkel !== kortMinne.nokkel) kortMinne = { nokkel, kort: lagKort(utvalg) };
  return kortMinne.kort;
}

// What the repertoire page and the flashcards need from the app, so they can live in their own files.
const ui = {
  main,
  lager,
  kurs: kursLager,
  alle: alleApninger,
  valgte,
  kort: repertoarKort,
  fremgang: () => fremgang,
  lagre,
  lagretFane() { try { return lager.getItem(FANE); } catch { return null; } },
  huskFane(farge) { try { lager.setItem(FANE, farge); } catch { /* A full or blocked store costs the memory, not the page. */ } },
  stopp,
  etter(ms, gjor) { stopp(); timer = setTimeout(gjor, ms); },
  settTast(lytter) { tastLytter = lytter; },
  settTrekk(lytter) { tilstand.naarTrekk = lytter; },
  brettside(topp) { tilstand = {}; lagBrettside(topp); return { brett, evalbar, panel: panel(), linje: linjeFelt() }; },
  brettBort() { brett = null; fjernEvalbar(); },
  brukOppslag(apning) { oppslag = oppslagFor(apning); },
  respons,
  apneStilling(apning, node) { gaaTil(`#/a/${apning.id}/laer`, () => visLaer(apning, node)); },
};

async function last() {
  const svar = await fetch(`${DATA}manifest.json`);
  manifest = await oversettData(await svar.json(), 'manifest');
  // One file that does not answer costs that opening, not the whole trainer.
  const filer = await Promise.all(manifest.apninger.map(id => fetch(`${DATA}${id}.json`).then(r => (r.ok ? r.json() : null)).then(data => oversettData(data, id)).catch(() => null)));
  for (const data of filer.filter(Boolean)) {
    const { apning, feil } = lesApning(data);
    if (feil.length) console.warn(`Åpningen ${data.id} har feil:`, feil);
    if (apning) apninger.set(apning.id, apning);
  }
}

// ---------- Library ----------
function visBibliotek() {
  stopp();
  brett = null;
  fjernEvalbar();
  document.title = t('Åpninger · Sjakk for én', 'Openings · Chess for one');
  const naa = Date.now();
  let forfalt = 0, laert = 0, totalt = 0;
  for (const apning of apninger.values()) { const s = rep.statusFor(apning, fremgang, naa); forfalt += s.forfaller; laert += s.laert; totalt += s.totalt; }
  const vansker = rep.vansker(fremgang).map(v => { const apning = apninger.get(v.apningId); const node = apning?.noder.get(v.sti); const riktig = node?.barn[0]; return riktig ? `<li><a href="#/a/${apning.id}/ov">${esc(apning.navn)}: ${esc(medNummer(riktig))}</a> <span>(${flertall(v.antall, t('bom', 'miss'), t('bom', 'misses'))})</span></li>` : ''; }).join('');
  const harRepertoar = valgte().length > 0;
  const intro = t(laert === 0
    ? (harRepertoar ? `${hilsen(new Date().getHours())} igjen! Knappen under viser hva som står for tur. Vil du heller bla, ligger alle åpningene her.` : `${hilsen(new Date().getHours())}! Jeg er ${TRENER.navn}, ${TRENER.rolle}. Vi velger hva du vil spille, så lærer jeg deg det ett trekk om gangen. Vil du heller bla, ligger alle åpningene her.`)
    : `${hilsen(new Date().getHours())} igjen! Du har lært ${flertall(laert, 'linje', 'linjer')} av ${totalt}. ${forfalt ? `${flertall(forfalt, 'linje venter', 'linjer venter')} på repetisjon i åpningene.` : 'Ingen linjer venter på repetisjon akkurat nå.'}`, laert === 0
    ? (harRepertoar ? `${hilsen(new Date().getHours())} again! The button below shows what's up next. If you'd rather browse, all the openings are here.` : `${hilsen(new Date().getHours())}! I'm ${TRENER.navn}, ${TRENER.rolle}. We pick what you want to play, and I teach it to you one move at a time. If you'd rather browse, all the openings are here.`)
    : `${hilsen(new Date().getHours())} again! You've learnt ${flertall(laert, 'line', 'lines')} of ${totalt}. ${forfalt ? `${flertall(forfalt, 'line is', 'lines are')} waiting for review in the openings.` : 'No lines are waiting for review right now.'}`);
  const grupper = manifest.grupper.filter(g => fargeFilter === 'alle' || g.farge === fargeFilter);
  main.innerHTML = `
    <section class="ap-hero">${trenerBoble(`<p class="eyebrow">${TRENER.navn.toUpperCase()} · ${t('ÅPNINGSTRENER', 'OPENING COACH')}</p><h1>${t('Åpninger med angrepslyst', 'Openings with an appetite for attack')}</h1><p>${esc(intro)}</p>${vansker ? `<p class="ap-vansker-tittel">${t('Dette sliter du mest med:', 'What you struggle with most:')}</p><ul class="ap-vansker">${vansker}</ul>` : ''}`, { live: false })}</section>
    ${nesteStegHtml(ui)}
    ${harRepertoar ? `<p class="ap-til-repertoar"><a href="#/repertoar">${t('Mitt repertoar', 'My repertoire')}</a> · ${[['w', FARGE.w], ['b', FARGE.b]].map(([farge, navn]) => `<a href="${repertoarAdresse(farge)}">${navn}</a>: ${valgte().filter(apning => apning.farge === farge).length}`).join(' · ')}</p>` : ''}
    <div class="ap-filter" role="group" aria-label="${t('Velg farge', 'Choose colour')}">${[['alle', t('Alle', 'All')], ['w', t('Som hvit', 'As White')], ['b', t('Som svart', 'As Black')]].map(([v, navn]) => `<button type="button" data-farge="${v}" aria-pressed="${fargeFilter === v}">${navn}</button>`).join('')}</div>
    ${grupper.map(g => `<section class="ap-gruppe" aria-labelledby="g-${g.id}"><h2 id="g-${g.id}">${esc(g.navn)}</h2><p class="ap-gruppe-tekst">${esc(g.tekst)}</p><div class="ap-kortliste">${g.apninger.map(id => apninger.get(id)).filter(Boolean).map(kort).join('')}</div></section>`).join('')}
    <p class="ap-fotnote">${t(`Alle linjer er spilt gjennom og sjekket med sjakkmotoren Stockfish. Gambiter er ofte litt tvilsomme objektivt – ${TRENER.navn} sier fra om det, trekk for trekk.`, `Every line has been played through and checked with the Stockfish chess engine. Gambits are often a little dubious objectively – ${TRENER.navn} tells you so, move by move.`)}</p>`;
  main.querySelectorAll('[data-farge]').forEach(knapp => knapp.addEventListener('click', () => { fargeFilter = knapp.dataset.farge; visBibliotek(); main.querySelector(`[data-farge="${fargeFilter}"]`)?.focus(); }));
}

function kort(apning) {
  const s = rep.statusFor(apning, fremgang);
  const andel = s.totalt ? Math.round(s.laert / s.totalt * 100) : 0;
  return `<a class="ap-kort" href="#/a/${apning.id}/laer">
    <span class="ap-kort-topp"><span class="ap-farge ${apning.farge}">${FARGE[apning.farge]}</span><span class="ap-eco">${esc(apning.eco ?? '')}</span></span>
    <h3>${esc(apning.navn)}</h3>
    <p>${esc(apning.kort)}</p>
    <span class="ap-merker"><span>${NIVA[apning.niva]}</span><span>${esc(apning.karakter)}</span>${skarphet(apning)}</span>
    <span class="ap-fremdrift"><span class="ap-spor"><span style="width:${andel}%"></span></span><span>${s.laert}/${s.totalt} ${t('linjer lært', 'lines learnt')}${s.forfaller ? ` · <b>${s.forfaller} ${t('til repetisjon', 'to review')}</b>` : ''}</span></span>
  </a>`;
}

// ---------- Opening view ----------
function fanerHtml(apning, kurs) {
  const faner = [...(kurs ? [['gjennomgang', t('Gjennomgang', 'Walkthrough')]] : []), ['om', t('Om åpningen', 'About')], ['laer', t('Lær', 'Learn')], ['ov', t('Øv', 'Practise')], ['feller', `${t('Feller', 'Traps')}${apning.feller.length ? ` (${apning.feller.length})` : ''}`]];
  return `${faner.map(([f, navn]) => `<a href="#/a/${apning.id}/${f}" data-fane="${f}">${navn}</a>`).join('')}<a href="#/repertoar/trening/${apning.id}/rekke">${t('Alle kort', 'All cards')}</a>`;
}
function merkFane(fane) {
  main.querySelectorAll('[data-fane]').forEach(a => { if (a.dataset.fane === fane) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  // On a phone the tabs are one row that scrolls sideways, and the open tab should be in it.
  const nav = main.querySelector('.ap-faner');
  const aktiv = nav?.querySelector('[aria-current="page"]');
  if (!aktiv || nav.scrollWidth <= nav.clientWidth) return;
  // No further than it takes, so the first tabs stay in sight when they can.
  const a = aktiv.getBoundingClientRect(), n = nav.getBoundingClientRect();
  if (a.left < n.left + 16) nav.scrollLeft += a.left - n.left - 16;
  else if (a.right > n.right - 40) nav.scrollLeft += a.right - n.right + 40;
}

function visApning(id, fane) {
  stopp();
  stoppAvspiller();
  const apning = apninger.get(id);
  if (!apning) { location.hash = '#/'; return; }
  const kurs = kursLager.kjent(id);
  // Not known yet: the page waits for the answer, which is quick, before it shows the walkthrough or leaves it out.
  if (fane === 'gjennomgang' && !kurs) {
    if (kurs === null) { history.replaceState(null, '', `#/a/${id}/laer`); visApning(id, 'laer'); return; }
    const her = location.hash;
    kursLager.hent(id).then(() => { if (location.hash === her) visApning(id, fane); });
    return;
  }
  document.title = `${fane === 'gjennomgang' ? t('Gjennomgang', 'Walkthrough') : apning.navn} · ${fane === 'gjennomgang' ? apning.navn : t('Åpninger', 'Openings')}`;
  const nyVisning = tilstand.apningId !== id || !main.querySelector('.ap-oppsett');
  if (nyVisning) {
    oppslag = oppslagFor(apning);
    lagBrettside(`
      <nav class="ap-tilbake"><a href="#/">${t('← Alle åpninger', '← All openings')}</a></nav>
      <header class="ap-apning-topp"><p class="eyebrow">${FARGE[apning.farge].toUpperCase()}${apning.eco ? ` · ${esc(apning.eco)}` : ''}</p><h1>${esc(apning.navn)}</h1><p class="ap-startlinje">${apning.startTrekk.length ? `${t('Starter etter', 'Starts after')} ${esc(startNotasjon(apning))}` : t('Fra utgangsstillingen', 'From the starting position')}</p></header>
      <nav class="ap-faner" aria-label="${t('Del av åpningen', 'Part of the opening')}">${fanerHtml(apning, kurs)}</nav>`);
    if (kurs === undefined) kursLager.hent(id).then(funnet => {
      const nav = main.querySelector('.ap-faner');
      if (!funnet || tilstand.apningId !== id || !nav) return;
      nav.innerHTML = fanerHtml(apning, funnet);
      merkFane(tilstand.fane);
      // The page about the opening points to the walkthrough first, once it is known to be there.
      if (tilstand.fane === 'om') visOm(apning);
    });
  }
  evalbar.hold(false);
  merkFane(fane);
  tilstand = { apningId: id, fane, apning };
  const etter = ventende;
  ventende = null;
  if (etter) etter();
  else if (fane === 'om') visOm(apning);
  else if (fane === 'ov') startOv(apning);
  else if (fane === 'feller') visFeller(apning);
  else if (fane === 'gjennomgang') visKurs(apning, kurs);
  else visLaer(apning, apning.rot);
}

function visKurs(apning, kurs) {
  respons();
  tilstand.naarTrekk = null;
  avspiller = visGjennomgang(ui, { apning, kurs, brett, evalbar, panel: panel(), linje: linjeFelt(), avspiller: main.querySelector('#ap-avspiller'), kom });
}

// Switch tab and then show a specific view (hashchange fires after microtasks, so the view waits for it).
function gaaTil(hash, vis) {
  if (location.hash === hash) { vis(); return; }
  ventende = vis;
  location.hash = hash;
}

// Keep keyboard focus on the equivalent control when the panel re-renders.
const FOKUSNOKLER = ['data-nav', 'data-barn', 'data-ov', 'data-f', 'data-s', 'data-felle', 'data-gaa', 'data-side'];
function fokusNokkel() {
  const el = document.activeElement;
  if (!el || !panel()?.contains(el)) return null;
  const attr = FOKUSNOKLER.find(a => el.hasAttribute(a));
  return attr ? `[${attr}="${el.getAttribute(attr)}"]` : 'button';
}
function gjenopprettFokus(nokkel) {
  if (nokkel) (panel().querySelector(nokkel) ?? panel().querySelector('button:not([disabled])'))?.focus({ preventScroll: true });
}

const panel = () => main.querySelector('#ap-panel');
const linjeFelt = () => main.querySelector('#ap-linje');
// On narrow screens the panel sits below the board, so a one-line echo of the coach's answer is shown right under it.
function respons(tekst = '', stemning = '') {
  const el = main.querySelector('#ap-respons');
  if (!el) return;
  el.textContent = tekst;
  el.className = `ap-respons ${stemning}`;
  el.hidden = !tekst;
}

function settLinje(apning, noder, aktiv, klikk) {
  const start = apning.startTrekk.length ? `<span class="ap-start">${esc(startNotasjon(apning))}</span> ` : '';
  linjeFelt().innerHTML = start + noder.map((n, i) => `<button type="button" class="ap-trekk${n === aktiv ? ' aktiv' : ''}" data-i="${i}">${esc((n.farge === 'w' || i === 0 ? n.nummer : '') + norsk(n.san))}</button>`).join(' ');
  if (klikk) linjeFelt().querySelectorAll('[data-i]').forEach(k => k.addEventListener('click', () => klikk(noder[Number(k.dataset.i)])));
  else linjeFelt().querySelectorAll('[data-i]').forEach(k => { k.disabled = true; });
  linjeFelt().scrollLeft = linjeFelt().scrollWidth;
}

function visOm(apning) {
  respons();
  brett.sett({ fen: apning.startFen, orientering: apning.farge, laast: true });
  settLinje(apning, [], null);
  const i = apning.intro;
  const tilbake = kom.startsWith('#/repertoar/bygg') ? t('Tilbake til spørsmålet', 'Back to the question') : kom.startsWith('#/repertoar/kort') ? t('Tilbake til dagens økt', "Back to today's session") : '';
  panel().innerHTML = `
    ${tilbake ? `<a class="button secondary ap-bred" href="${kom}">← ${tilbake}</a>` : ''}
    ${trenerBoble(`<p>${esc(i.karakter)}</p>`, { live: false })}
    <section class="ap-seksjon"><h2>${t('Historien', 'The story')}</h2><p>${esc(i.historie)}</p></section>
    <section class="ap-seksjon"><h2>${t('Passer for deg som …', 'Suits you if you …')}</h2><p>${esc(i.passer)}</p></section>
    <section class="ap-seksjon"><h2>${t('Typiske planer', 'Typical plans')}</h2><ul>${apning.planer.map(p => `<li>${esc(p)}</li>`).join('')}</ul></section>
    <section class="ap-seksjon"><h2>${t('Modellideer', 'Model ideas')}</h2><ul>${apning.modellideer.map(p => `<li>${esc(p)}</li>`).join('')}</ul></section>
    ${apning.sidelinjer.length ? `<section class="ap-seksjon"><h2>${t('Sidelinjer og beslektede ideer', 'Sidelines and related ideas')}</h2>${apning.sidelinjer.map((s, n) => `<div class="ap-sidelinje"><h3>${esc(s.navn)}</h3><p class="ap-notasjon">${esc(startNotasjon(apning))} ${esc(stiFraTrekk(apning, s.trekk))}</p><p>${esc(s.tekst)}</p>${s.kilde ? `<p class="ap-kilde">${t('Kilde', 'Source')}: ${esc(s.kilde)}</p>` : ''}<button type="button" class="button secondary" data-side="${n}">${t('Spill gjennom', 'Play through')}</button></div>`).join('')}</section>` : ''}
    <section class="ap-seksjon"><h2>${t('I tall', 'In numbers')}</h2><p>${t(`${flertall(apning.linjer.length, 'linje', 'linjer')} å øve på, ${apning.stillinger} ulike stillinger og ${flertall(apning.feller.length, 'felle', 'feller')}.`, `${flertall(apning.linjer.length, 'line', 'lines')} to practise, ${apning.stillinger} different positions and ${flertall(apning.feller.length, 'trap', 'traps')}.`)}</p></section>
    <section class="ap-seksjon"><h2>${t('Øv på alle kort', 'Practise all cards')}</h2><p>${t('Så ofte du vil. Teller ikke på timeplanen.', "As often as you like. Doesn't count toward your schedule.")}</p><div class="ap-kontroller ap-rad"><a class="button secondary" href="#/repertoar/trening/${apning.id}/rekke">${t('I rekkefølge', 'In order')}</a><a class="button secondary" href="#/repertoar/trening/${apning.id}/stokket">${t('Stokket', 'Shuffled')}</a></div></section>
    ${kursLager.kjent(apning.id) ? `<a class="button primary ap-bred" href="#/a/${apning.id}/gjennomgang">${t('Se gjennomgangen ▶', 'Watch the walkthrough ▶')}</a><a class="button secondary ap-bred" href="#/a/${apning.id}/laer">${t('Start å lære', 'Start learning')}</a>` : `<a class="button primary ap-bred" href="#/a/${apning.id}/laer">${t('Start å lære', 'Start learning')}</a>`}`;
  panel().querySelectorAll('[data-side]').forEach(k => k.addEventListener('click', () => { gaaTil(`#/a/${apning.id}/laer`, () => visSidelinje(apning, apning.sidelinjer[Number(k.dataset.side)], 0)); }));
}

function stiFraTrekk(apning, trekk) {
  const chess = new Chess(apning.startFen);
  return trekk.map((m, i) => { const nr = trekkNummer(chess.fen()); chess.move(m.san); return (m.color === 'w' || i === 0 ? nr : '') + norsk(m.san); }).join(' ');
}

// ---------- Learn ----------
function visLaer(apning, node, melding = '') {
  const fokus = fokusNokkel();
  stopp();
  tilstand.fane = 'laer';
  respons();
  const neste = node.barn;
  const vaarTur = neste.length === 1 && neste[0].rep;
  const plan = [...piler(node.entry?.piler), ...piler(node.entry?.fare, 'fare')];
  if (vaarTur) plan.push({ fra: neste[0].fra, til: neste[0].til, type: 'hint' });
  brett.sett({ fen: node.fen, orientering: apning.farge, sist: node.san ? { from: node.fra, to: node.til } : null, piler: plan, merket: node.entry?.felt ?? [], laast: !neste.length });
  const vei = veiTil(node);
  settLinje(apning, vei, node, n => visLaer(apning, n));
  tilstand.naarTrekk = trekk => {
    const treff = neste.find(b => b.san === trekk.san);
    if (treff) visLaer(apning, treff);
    else { brett.rist(); visLaer(apning, node, t(`${norsk(trekk.san)} er ikke med i repertoaret her. ${vaarTur ? `Vi spiller ${medNummer(neste[0])} – prøv det, eller trykk Neste.` : 'Velg et av motstanderens svar under.'}`, `${norsk(trekk.san)} isn't in the repertoire here. ${vaarTur ? `We play ${medNummer(neste[0])} – try it, or press Next.` : "Pick one of your opponent's replies below."}`)); }
  };
  let tekst;
  if (!node.san) tekst = `<p class="ap-sier">${esc(apning.intro.karakter)}</p><p>${apning.startTrekk.length ? `${t('Vi starter etter', 'We start after')} ${esc(startNotasjon(apning))}. ` : ''}${t('Grønne piler viser planer, oransje viser trusler, og den rosa pilen er neste trekk i repertoaret. Du kan også spille trekket selv på brettet.', 'Green arrows show plans, orange ones show threats, and the pink arrow is the next move in the repertoire. You can also play the move yourself on the board.')}</p>`;
  else tekst = forklaring(node, apning.farge);
  if (node.overgang) tekst += `<p class="ap-overgang"><span class="ap-etikett plan">${ETIKETT.omstilling()}</span>${t(`Samme stilling oppstår etter ${esc(stiTekst(veiTil(node.overgang)))}. Vi fortsetter derfra.`, `The same position arises after ${esc(stiTekst(veiTil(node.overgang)))}. We go on from there.`)}</p>`;
  if (melding) tekst = `<p class="ap-varsel" role="alert">${esc(melding)}</p>` + tekst;
  const valg = !neste.length
    ? (node.overgang ? `<button type="button" class="button primary" data-gaa="overgang">${t('Gå til', 'Go to')} ${esc(medNummer(node.overgang))} ▶</button>` : `<p class="ap-slutt">${t('Slutten av denne linjen.', 'The end of this line.')}</p><a class="button primary" href="#/a/${apning.id}/ov">${t('Øv på åpningen', 'Practise the opening')}</a>`)
    : vaarTur
      ? `<button type="button" class="button primary ap-neste" data-barn="0">${t('Neste', 'Next')}: ${esc(medNummer(neste[0]))} ▶</button>`
      : `<p class="ap-valg-tittel">${neste.length > 1 ? t('Motstanderen kan svare:', 'Your opponent can reply:') : t('Motstanderen svarer:', 'Your opponent replies:')}</p><div class="ap-valg">${[...neste].map((b, i) => ({ b, i })).sort((x, y) => (y.b.entry.vekt ?? 1) - (x.b.entry.vekt ?? 1)).map(({ b, i }, plass) => `<button type="button" class="button ${plass === 0 ? 'primary' : 'secondary'}" data-barn="${i}"><b>${esc(medNummer(b))}</b>${b.entry.navn ? ` · ${esc(b.entry.navn)}` : ''}${plass === 0 && neste.length > 1 ? ` <small>${t('vanligst', 'most common')}</small>` : ''}</button>`).join('')}</div>`;
  panel().innerHTML = `${trenerBoble(tekst)}<div class="ap-kontroller">${valg}</div><div class="ap-navigasjon"><button type="button" class="button secondary" data-nav="start" ${node.san ? '' : 'disabled'} aria-label="${t('Til start', 'To the start')}">⏮</button><button type="button" class="button secondary" data-nav="tilbake" ${node.san ? '' : 'disabled'}>${t('◀ Tilbake', '◀ Back')}</button><button type="button" class="button secondary" data-nav="frem" ${neste.length ? '' : 'disabled'}>${t('Frem ▶', 'Forward ▶')}</button></div><p class="ap-tips">${t('Tips: piltastene ← → blar når brettet ikke har fokus.', "Tip: the arrow keys ← → step through when the board doesn't have focus.")}</p>`;
  gjenopprettFokus(fokus);
  const frem = () => { if (!neste.length) return; const mest = [...neste].sort((x, y) => (y.entry.vekt ?? 1) - (x.entry.vekt ?? 1))[0]; visLaer(apning, mest); };
  panel().querySelectorAll('[data-barn]').forEach(k => k.addEventListener('click', () => visLaer(apning, neste[Number(k.dataset.barn)])));
  panel().querySelector('[data-gaa]')?.addEventListener('click', () => visLaer(apning, node.overgang));
  panel().querySelector('[data-nav="start"]').addEventListener('click', () => visLaer(apning, apning.rot));
  panel().querySelector('[data-nav="tilbake"]').addEventListener('click', () => visLaer(apning, node.forelder ?? apning.rot));
  panel().querySelector('[data-nav="frem"]').addEventListener('click', frem);
  tastLytter = event => {
    if (event.target.closest?.('.ap-brett, input, select, textarea')) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); frem(); }
    if (event.key === 'ArrowLeft' && node.san) { event.preventDefault(); visLaer(apning, node.forelder); }
  };
}

function visSidelinje(apning, linje, i) {
  const fokus = fokusNokkel();
  stopp();
  tilstand.fane = 'laer';
  respons();
  const chess = new Chess(apning.startFen);
  for (const m of linje.trekk.slice(0, i)) chess.move(m.san);
  const sist = linje.trekk[i - 1];
  brett.sett({ fen: chess.fen(), orientering: apning.farge, sist: sist ? { from: sist.from, to: sist.to } : null, laast: true });
  linjeFelt().textContent = `${startNotasjon(apning)} ${stiFraTrekk(apning, linje.trekk.slice(0, i))}`;
  linjeFelt().scrollLeft = linjeFelt().scrollWidth;
  tilstand.naarTrekk = null;
  panel().innerHTML = `${trenerBoble(`<p class="eyebrow">${t('SIDELINJE', 'SIDELINE')}</p><p class="ap-sier"><strong>${esc(linje.navn)}</strong></p><p>${esc(linje.tekst)}</p>${linje.kilde ? `<p class="ap-kilde">${t('Kilde', 'Source')}: ${esc(linje.kilde)}</p>` : ''}<p>${t(`Trekk ${i} av ${linje.trekk.length}.`, `Move ${i} of ${linje.trekk.length}.`)}</p>`)}<div class="ap-navigasjon to"><button type="button" class="button secondary" data-s="-1" ${i ? '' : 'disabled'}>${t('◀ Tilbake', '◀ Back')}</button><button type="button" class="button secondary" data-s="1" ${i < linje.trekk.length ? '' : 'disabled'}>${t('Frem ▶', 'Forward ▶')}</button></div><a class="button secondary ap-bred" href="#/a/${apning.id}/om">${t('Tilbake til åpningen', 'Back to the opening')}</a>`;
  panel().querySelectorAll('[data-s]').forEach(k => k.addEventListener('click', () => visSidelinje(apning, linje, i + Number(k.dataset.s))));
  gjenopprettFokus(fokus);
  tastLytter = event => {
    if (event.target.closest?.('.ap-brett, input, select, textarea')) return;
    if (event.key === 'ArrowRight' && i < linje.trekk.length) visSidelinje(apning, linje, i + 1);
    if (event.key === 'ArrowLeft' && i) visSidelinje(apning, linje, i - 1);
  };
}

// ---------- Practice ----------
function startOv(apning, forrigeId = null) {
  stopp();
  const { linje, grunn } = rep.velgLinje(apning, fremgang, Date.now(), forrigeId);
  tilstand = { ...tilstand, fane: 'ov', ov: { linje, grunn, i: 0, feil: 0, forsok: 0, vist: false, melding: null, stemning: '' } };
  spillOv(apning);
}

function ovStatus(apning) {
  const s = rep.statusFor(apning, fremgang);
  return ovstatusHtml(s);
}
const ovstatusHtml = s => `<div class="ap-ovstatus"><span><b>${s.laert}</b>/${s.totalt} ${t('lært', 'learnt')}</span><span><b>${s.forfaller}</b> ${t('til repetisjon', 'to review')}</span><span><b>${s.nye}</b> ${t('nye', 'new')}</span></div>`;

function spillOv(apning) {
  const fokus = fokusNokkel();
  const ov = tilstand.ov;
  const { linje, blandet } = ov;
  const noder = ov.noder ?? linje.noder;
  const forrige = ov.i ? noder[ov.i - 1] : ov.rot ?? apning.rot;
  const neste = noder[ov.i];
  const ferdig = !neste;
  // In the mixed drill a name before the opponent's reply would give the reply away.
  const linjeNavn = !blandet ? linje.navn : ferdig ? `${apning.navn} · ${linje.navn}` : ov.i >= apning.startTrekk.length ? apning.navn : t('Blandet øving', 'Mixed practice');
  const videre = () => (blandet ? startBlandet(blandet.farge, blandet.nokkel) : startOv(apning, linje.id));
  if (blandet) oppslag = oppslagFor(apning);
  const ekstraPiler = ov.feilPil ? [ov.feilPil] : [];
  if (ov.vist && neste) ekstraPiler.push({ fra: neste.fra, til: neste.til, type: 'hint' });
  brett.sett({ fen: forrige.fen, orientering: apning.farge, sist: forrige.san ? { from: forrige.fra, to: forrige.til } : null, piler: ekstraPiler, laast: ferdig || !neste.rep });
  settLinje(blandet ? { startTrekk: [] } : apning, noder.slice(0, ov.i), forrige, null);
  const grunn = t({ repetisjon: 'Repetisjon', ny: 'Ny linje', ekstra: 'Ekstrarunde' }, { repetisjon: 'Review', ny: 'New line', ekstra: 'Extra round' })[ov.grunn];
  let tekst;
  if (ferdig) {
    const post = rep.linjePost(fremgang, apning.id, linje.id);
    const nar = post.boks === 0 ? t('Den kommer tilbake snart, så vi får den til å sitte.', "It'll come back soon, so we can make it stick.") : t(`Neste repetisjon om ${flertall(rep.dagerTil(post.forfall), 'dag', 'dager')}.`, `Next review in ${flertall(rep.dagerTil(post.forfall), 'day', 'days')}.`);
    const siste = linje.noder.at(-1);
    tekst = `<p class="eyebrow">${esc(grunn)} · ${esc(linjeNavn)}</p><p class="ap-sier"><strong>${ov.feil ? t(`Linjen er gjennomført med ${flertall(ov.feil, 'feil', 'feil')}.`, `Line done with ${flertall(ov.feil, 'mistake', 'mistakes')}.`) : t('Feilfritt! Linjen sitter.', 'Flawless! The line has stuck.')}</strong> ${nar}</p>${siste.entry.plan ? `<p><span class="ap-etikett plan">${ETIKETT.plan()}</span>${esc(siste.entry.plan)}</p>` : ''}${siste.overgang ? `<p><span class="ap-etikett plan">${ETIKETT.omstilling()}</span>${t(`Her går vi over i ${esc(stiTekst(veiTil(siste.overgang)))} – den øver vi på i en annen linje.`, `Here we transpose to ${esc(stiTekst(veiTil(siste.overgang)))} – we practise that in another line.`)}</p>` : ''}`;
  } else if (ov.melding) tekst = ov.melding;
  else if (neste.rep) tekst = `<p class="eyebrow">${esc(grunn)} · ${esc(linjeNavn)}</p><p class="ap-sier">${ov.i === 0 ? t('Vi begynner.', "Let's begin.") : ''} ${t('Din tur – hva spiller vi i repertoaret her?', 'Your turn – what do we play in the repertoire here?')}</p>`;
  else tekst = `<p class="eyebrow">${esc(grunn)} · ${esc(linjeNavn)}</p><p class="ap-sier">${t('Motstanderen tenker …', 'Your opponent is thinking …')}</p>`;
  const knapper = ferdig
    ? `<button type="button" class="button primary" data-ov="neste">${t('Neste linje ▶', 'Next line ▶')}</button><button type="button" class="button secondary" data-ov="laer">${t('Se linjen i Lær', 'See the line in Learn')}</button>`
    : neste.rep ? `<button type="button" class="button secondary" data-ov="vis">${ov.vist ? t('Trekket vises', 'Move shown') : t('Vis trekket', 'Show the move')}</button><button type="button" class="button secondary" data-ov="hopp">${t('Ny linje', 'New line')}</button>` : '';
  respons(ferdig ? (ov.feil ? t(`Gjennomført med ${flertall(ov.feil, 'feil', 'feil')}.`, `Done with ${flertall(ov.feil, 'mistake', 'mistakes')}.`) : t('Feilfritt! Linjen sitter.', 'Flawless! The line has stuck.')) : ov.kort ?? (neste.rep ? t('Din tur.', 'Your turn.') : t('Motstanderen tenker …', 'Your opponent is thinking …')), ferdig ? (ov.feil ? '' : 'bra') : ov.stemning);
  const egne = blandet ? [] : rep.vansker({ feil: { [apning.id]: fremgang.feil[apning.id] ?? {} } }, 2).map(v => apning.noder.get(v.sti)?.barn[0]).filter(Boolean);
  panel().innerHTML = `${trenerBoble(tekst, { stemning: ov.stemning })}<div class="ap-kontroller ap-rad">${knapper}</div>${blandet ? blandetStatus(blandet.farge) : ovStatus(apning)}${egne.length ? `<p class="ap-tips">${t(`${TRENER.navn} har lagt merke til at du oftest bommer på ${egne.map(n => esc(medNummer(n))).join(' og ')}.`, `${TRENER.navn} has noticed you most often miss ${egne.map(n => esc(medNummer(n))).join(' and ')}.`)}</p>` : ''}`;
  panel().querySelector('[data-ov="neste"]')?.addEventListener('click', videre);
  // Skipping after a mistake still counts the line as failed, so it comes back soon.
  panel().querySelector('[data-ov="hopp"]')?.addEventListener('click', () => { if (ov.feil) { rep.vurderLinje(fremgang, apning.id, linje.id, ov.feil); lagre(); } videre(); });
  panel().querySelector('[data-ov="laer"]')?.addEventListener('click', () => gaaTil(`#/a/${apning.id}/laer`, () => visLaer(apning, linje.noder.at(-1))));
  panel().querySelector('[data-ov="vis"]')?.addEventListener('click', () => { if (!ov.vist) { ov.vist = true; ov.feil += 1; notertFeil('(vis)'); } spillOv(apning); });
  gjenopprettFokus(fokus);
  tastLytter = null;
  // The moves before the tree have no place in the mistake list.
  function notertFeil(san) {
    if (forrige.sti === null || forrige.sti === undefined) return;
    rep.noterFeil(fremgang, apning.id, forrige.sti, san);
    lagre();
  }
  tilstand.naarTrekk = trekk => {
    if (ferdig || !neste.rep) return;
    // Another chosen opening is no mistake: the drill follows the move that was played.
    const annen = blandet && trekk.san !== neste.san ? velgBlandetLinje(valgte(), fremgang, { farge: apning.farge, spilt: [...noder.slice(0, ov.i).map(n => n.san), trekk.san] }) : null;
    if (annen) {
      Object.assign(ov, { linje: annen.linje, noder: annen.noder, grunn: annen.grunn, blandet: { ...blandet, nokkel: annen.nokkel } });
      spillOv(annen.apning);
      tilstand.naarTrekk(trekk);
      return;
    }
    if (trekk.san === neste.san) {
      ov.i += 1; ov.forsok = 0; ov.vist = false; ov.feilPil = null; ov.stemning = 'bra';
      const ros = tilfeldig(ROS);
      ov.melding = `<p class="ap-sier"><strong>${ros}</strong> ${esc(medNummer(neste))} – ${esc(neste.entry.hva)}</p>`;
      ov.kort = `${ros} ${medNummer(neste)}`;
      if (ov.i >= noder.length) { rep.vurderLinje(fremgang, apning.id, linje.id, ov.feil); lagre(); }
      spillOv(apning);
      return;
    }
    ov.forsok += 1;
    ov.feil += 1;
    ov.stemning = 'feil';
    notertFeil(trekk.san);
    ov.feilPil = { fra: trekk.from, til: trekk.to, type: 'fare' };
    if (ov.forsok >= 2) ov.vist = true;
    ov.kort = t(`${neste.nummer}${norsk(trekk.san)} er ikke repertoartrekket – ${ov.vist ? 'følg den rosa pilen' : 'prøv igjen'}.`, `${neste.nummer}${norsk(trekk.san)} isn't the repertoire move – ${ov.vist ? 'follow the pink arrow' : 'try again'}.`);
    ov.melding = `<p class="ap-sier">${esc(feilKommentar(trekk.san, neste))}</p><p>${ov.vist ? t('Den rosa pilen viser trekket. Spill det på brettet.', 'The pink arrow shows the move. Play it on the board.') : t('Prøv igjen!', 'Try again!')}</p>`;
    brett.rist();
    spillOv(apning);
  };
  if (!ferdig && !neste.rep) {
    timer = setTimeout(() => {
      ov.i += 1; ov.feilPil = null;
      const svar = noder[ov.i];
      ov.stemning = '';
      ov.kort = svar ? t(`Motstanderen spilte ${medNummer(neste)}. Din tur.`, `Your opponent played ${medNummer(neste)}. Your turn.`) : null;
      ov.melding = svar ? `<p class="eyebrow">${esc(grunn)} · ${esc(linjeNavn)}</p><p class="ap-sier">${t('Motstanderen spilte', 'Your opponent played')} <strong>${esc(medNummer(neste))}</strong>. ${esc(neste.entry.hva)}</p><p>${t('Din tur.', 'Your turn.')}</p>` : null;
      if (!svar) { rep.vurderLinje(fremgang, apning.id, linje.id, ov.feil); lagre(); }
      spillOv(apning);
    }, ov.i === 0 ? 700 : 550);
  }
}

// ---------- Mixed drill ----------
const BLANDET_TITTEL = t({ w: 'Øv repertoaret som hvit', b: 'Øv repertoaret som svart' }, { w: 'Practise your repertoire as White', b: 'Practise your repertoire as Black' });

function blandetStatus(farge) {
  const s = valgte().filter(apning => !farge || apning.farge === farge).map(apning => rep.statusFor(apning, fremgang)).reduce((sum, d) => ({ totalt: sum.totalt + d.totalt, laert: sum.laert + d.laert, forfaller: sum.forfaller + d.forfaller, nye: sum.nye + d.nye }), { totalt: 0, laert: 0, forfaller: 0, nye: 0 });
  return ovstatusHtml(s);
}

function visBlandet(farge) {
  const utvalg = valgte().filter(apning => !farge || apning.farge === farge);
  if (!utvalg.length) { location.hash = repertoarAdresse(farge); return; }
  const tittel = BLANDET_TITTEL[farge] ?? t('Øv hele repertoaret', 'Practise your whole repertoire');
  document.title = `${tittel} · ${t('Åpninger', 'Openings')}`;
  tilstand = {};
  lagBrettside(`<nav class="ap-tilbake"><a href="${repertoarAdresse(farge)}">${t('← Mitt repertoar', '← My repertoire')}</a></nav><header class="ap-apning-topp"><p class="eyebrow">${t('MITT REPERTOAR', 'MY REPERTOIRE')}</p><h1>${tittel}</h1><p class="ap-startlinje">${t('Fra første trekk. Motstanderen velger, og du følger åpningen du har valgt.', 'From move one. Your opponent picks, and you follow the opening you chose.')}</p></header>`);
  startBlandet(farge);
}

function startBlandet(farge, forrige = null) {
  stopp();
  const valg = velgBlandetLinje(valgte(), fremgang, { farge, forrige });
  // Every choice of this colour can be gone by now, removed in another tab.
  if (!valg) { location.hash = repertoarAdresse(farge); return; }
  tilstand = { ...tilstand, fane: 'ov', ov: { linje: valg.linje, noder: valg.noder, rot: { fen: new Chess().fen(), san: null, sti: null }, grunn: valg.grunn, blandet: { farge, nokkel: valg.nokkel }, i: 0, feil: 0, forsok: 0, vist: false, melding: null, stemning: '' } };
  spillOv(valg.apning);
}

// ---------- Traps ----------
function visFeller(apning, valgt = null) {
  const fokus = fokusNokkel();
  stopp();
  tastLytter = null;
  tilstand.naarTrekk = null;
  if (!valgt) {
    evalbar.hold(false);
    brett.sett({ fen: apning.startFen, orientering: apning.farge, laast: true });
    settLinje(apning, [], null);
    respons();
    panel().innerHTML = apning.feller.length
      ? `${trenerBoble(`<p class="ap-sier">${t('Feller er korte drill: finn trekkene som straffer en vanlig feil – eller unngå fella selv.', 'Traps are short drills: find the moves that punish a common mistake – or avoid the trap yourself.')}</p>`, { live: false })}<div class="ap-felleliste">${apning.feller.map((f, i) => `<button type="button" class="ap-felle" data-felle="${i}"><span>${f.type === 'unngå' ? t('Unngå', 'Avoid') : t('Slå til', 'Strike')}${fremgang.feller?.[`${apning.id}|${f.id}`] ? t(' · ✓ løst', ' · ✓ solved') : ''}</span><b>${esc(f.navn)}</b></button>`).join('')}</div>`
      : trenerBoble(`<p>${t('Ingen feller for denne åpningen ennå.', 'No traps for this opening yet.')}</p>`, { live: false });
    panel().querySelectorAll('[data-felle]').forEach(k => k.addEventListener('click', () => visFeller(apning, { felle: apning.feller[Number(k.dataset.felle)], i: 0, feil: 0, melding: '' })));
    gjenopprettFokus(fokus);
    return;
  }
  const { felle } = valgt;
  const chess = new Chess(felle.fen);
  // An accepted alternative ('godta') replaces the main move, so the board and notation show what was played.
  const spilt = valgt.spilt ? [valgt.spilt, ...felle.losning.slice(1)] : felle.losning;
  for (const m of spilt.slice(0, valgt.i)) chess.move(m.san);
  const sist = valgt.i ? spilt[valgt.i - 1] : felle.forTrekk.at(-1);
  const ferdig = valgt.i >= felle.losning.length;
  const minTur = !ferdig && felle.losning[valgt.i].color === felle.side;
  // The number would give the trap away, so the bar waits until it is solved.
  evalbar.hold(!ferdig);
  brett.sett({ fen: chess.fen(), orientering: felle.side, sist: sist ? { from: sist.from, to: sist.to } : null, laast: !minTur, piler: valgt.vis && !ferdig ? [{ fra: felle.losning[valgt.i].from, til: felle.losning[valgt.i].to, type: 'hint' }] : [] });
  linjeFelt().textContent = `${startNotasjon(apning)} ${stiFraTrekk(apning, [...felle.forTrekk, ...spilt.slice(0, valgt.i)])}`;
  linjeFelt().scrollLeft = linjeFelt().scrollWidth;
  const lost = valgt.feil ? t('Løst!', 'Solved!') : t('Perfekt – rett i fella!', 'Perfect – straight into the trap!');
  respons(ferdig ? lost : valgt.kort ?? '', ferdig ? 'bra' : valgt.stemning ?? '');
  const tekst = ferdig
    ? `<p class="ap-sier"><strong>${lost}</strong></p>${valgt.spilt ? `<p>${t(`Du spilte ${esc(norsk(valgt.spilt.san))} – det holder også. Hovedtrekket er ${esc(norsk(felle.losning[0].san))}.`, `You played ${esc(norsk(valgt.spilt.san))} – that works too. The main move is ${esc(norsk(felle.losning[0].san))}.`)}</p>` : ''}<p>${esc(felle.forklaring)}</p>`
    : `<p class="eyebrow">${felle.type === 'unngå' ? t('UNNGÅ FELLA', 'AVOID THE TRAP') : t('SLÅ TIL', 'STRIKE')} · ${esc(felle.navn)}</p>${valgt.melding || `<p class="ap-sier">${esc(felle.tekst)}</p>`}`;
  panel().innerHTML = `${trenerBoble(tekst, { stemning: valgt.stemning ?? '' })}<div class="ap-kontroller ap-rad">${ferdig ? `<button type="button" class="button primary" data-f="liste">${t('Flere feller', 'More traps')}</button><button type="button" class="button secondary" data-f="igjen">${t('Ta den igjen', 'Do it again')}</button>` : `<button type="button" class="button secondary" data-f="vis">${t('Vis trekket', 'Show the move')}</button><button type="button" class="button secondary" data-f="liste">${t('Alle feller', 'All traps')}</button>`}</div>`;
  panel().querySelector('[data-f="liste"]').addEventListener('click', () => visFeller(apning));
  panel().querySelector('[data-f="igjen"]')?.addEventListener('click', () => visFeller(apning, { felle, i: 0, feil: 0 }));
  panel().querySelector('[data-f="vis"]')?.addEventListener('click', () => visFeller(apning, { ...valgt, vis: true, feil: valgt.feil + 1 }));
  gjenopprettFokus(fokus);
  if (ferdig) { (fremgang.feller ??= {})[`${apning.id}|${felle.id}`] = { lost: Date.now(), feil: valgt.feil }; lagre(); return; }
  if (!minTur) { timer = setTimeout(() => visFeller(apning, { ...valgt, i: valgt.i + 1, vis: false, kort: t(`Motstanderen svarte ${norsk(felle.losning[valgt.i].san)}. Fortsett!`, `Your opponent answered ${norsk(felle.losning[valgt.i].san)}. Keep going!`), melding: `<p class="ap-sier">${t(`Motstanderen svarte ${esc(norsk(felle.losning[valgt.i].san))}. Fortsett!`, `Your opponent answered ${esc(norsk(felle.losning[valgt.i].san))}. Keep going!`)}</p>` }), 600); return; }
  tilstand.naarTrekk = trekk => {
    const riktig = felle.losning[valgt.i];
    // Single-move 'avoid' drills may accept other safe moves.
    if (valgt.i === 0 && felle.losning.length === 1 && felle.godta?.includes(trekk.san)) { visFeller(apning, { ...valgt, i: 1, stemning: 'bra', spilt: trekk }); return; }
    const ros = tilfeldig(ROS);
    if (trekk.san === riktig.san) visFeller(apning, { ...valgt, i: valgt.i + 1, vis: false, stemning: 'bra', kort: `${ros} ${norsk(trekk.san)}.`, melding: `<p class="ap-sier"><strong>${ros}</strong> ${esc(norsk(trekk.san))}.</p>` });
    else { brett.rist(); visFeller(apning, { ...valgt, feil: valgt.feil + 1, vis: valgt.feil >= 1, stemning: 'feil', kort: t(`${norsk(trekk.san)} er ikke det sterkeste – prøv igjen.`, `${norsk(trekk.san)} isn't the strongest – try again.`), melding: `<p class="ap-sier">${t(`${esc(norsk(trekk.san))} er ikke det sterkeste her.`, `${esc(norsk(trekk.san))} isn't the strongest here.`)} ${valgt.feil >= 1 ? t('Den rosa pilen viser veien.', 'The pink arrow shows the way.') : t('Se etter sjakker, slag og trusler.', 'Look for checks, captures and threats.')}</p>` }); }
  };
}

// ---------- Routing ----------
function rute() {
  const [, side, id, fane, ekstra] = location.hash.split('/');
  main.classList.remove('ap-kun-tekst');
  tastLytter = null;
  stopp();
  stoppAvspiller();
  if (side === 'a' && id) visApning(id, ['gjennomgang', 'om', 'laer', 'ov', 'feller'].includes(fane) ? fane : 'laer');
  else if (side === 'repertoar' && id === 'bygg') { tilstand = {}; visBygg(ui, fane, ekstra); }
  else if (side === 'repertoar' && id === 'trening') visTrening(ui, fane, ekstra);
  else if (side === 'repertoar' && id === 'kort') {
    const farge = fargeFra(fane);
    if ([fane, ekstra].includes('flere')) { history.replaceState(null, '', oktAdresse(farge)); taFlere(ui, farge); }
    else visKortokt(ui, farge);
  }
  else if (side === 'repertoar' && id === 'ov') visBlandet(fargeFra(fane));
  else if (side === 'repertoar') { tilstand = {}; ui.brettBort(); visRepertoar(ui, fargeFra(id)); }
  else { tilstand = {}; visBibliotek(); }
}

document.addEventListener('keydown', event => tastLytter?.(event));
window.addEventListener('hashchange', event => {
  kom = new URL(event.oldURL).hash;
  rute();
  // Between the tabs the keyboard stays on the tab.
  const fane = erRepertoarside(kom) && erRepertoarside(location.hash) ? main.querySelector('.ap-rep-faner [aria-current]') : null;
  (fane ?? main).focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
});
window.addEventListener('storage', event => { if (event.key === rep.NOKKEL) fremgang = rep.lesFremgang(lager); });
// The trainer is built from data fetched in one language, so another language starts the page again.
lastPaNyttVedSprakbytte();
document.addEventListener('visibilitychange', () => synk.synlig(document.visibilityState === 'visible'));

try {
  await last();
  rute();
  synk.start();
} catch (error) {
  console.error(error);
  main.innerHTML = `<p class="form-error" role="alert">${t('Klarte ikke å hente åpningene. Prøv å laste siden på nytt.', "Couldn't load the openings. Try reloading the page.")}</p>`;
}
