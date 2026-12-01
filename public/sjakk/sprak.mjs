// The site language for the static chess pages. thodh.com keeps it in localStorage with a cookie as fallback;
// Norwegian is the default. In Node (tests and scripts) there is no window, so everything stays Norwegian.
const NOKKEL = 'thodh:sprak:v1';

function lesSprak() {
  if (typeof window === 'undefined') return 'no';
  try {
    const lagret = window.localStorage.getItem(NOKKEL);
    if (lagret === 'no' || lagret === 'en') return lagret;
  } catch { /* Blocked storage: the cookie still knows. */ }
  try {
    const treff = document.cookie.match(/(?:^|;\s*)thodh_sprak=(no|en)(?:;|$)/);
    if (treff) return treff[1];
  } catch { /* No cookie access: Norwegian. */ }
  return 'no';
}

let sprak = lesSprak();

export const aktivtSprak = () => sprak;
export const erEngelsk = () => sprak === 'en';
/** t('Norsk', 'English'): picks by the current language. */
export const t = (no, en) => (sprak === 'en' ? en : no);
export const lokale = () => (sprak === 'en' ? 'en-GB' : 'nb-NO');
/** A decimal number the way the language writes it: "1,5" or "1.5". */
export const desimal = (tall, siffer = 1) => { const tekst = tall.toFixed(siffer); return sprak === 'en' ? tekst : tekst.replace('.', ','); };
/** For tests: run with another language. */
export function settSprak(ny) { sprak = ny === 'en' ? 'en' : 'no'; }

// The static text in the HTML (data-en attributes) is swapped by sprak-side.js before the first paint.
export function oversettSiden() {
  if (typeof window === 'undefined') return;
  if (typeof window.sjakkSprakSide === 'function') window.sjakkSprakSide(sprak);
  else document.documentElement.lang = sprak === 'en' ? 'en' : 'nb';
}

/** Calls naar(sprak) when the language is changed in another tab, or while this tab was hidden. */
export function vedSprakbytte(naar) {
  if (typeof window === 'undefined') return;
  const sjekk = () => {
    const ny = lesSprak();
    if (ny === sprak) return;
    sprak = ny;
    oversettSiden();
    naar(ny);
  };
  window.addEventListener('storage', event => { if (event.key === null || event.key === NOKKEL) sjekk(); });
  // A change that only reached the cookie (blocked storage) shows up when the tab is looked at again.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sjekk(); });
  window.addEventListener('pageshow', event => { if (event.persisted) sjekk(); });
}

/** For pages that build too much at load to redraw in place: start again in the new language. */
export const lastPaNyttVedSprakbytte = () => vedSprakbytte(() => location.reload());
