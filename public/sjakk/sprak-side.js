// Swaps the static Norwegian text in a chess page for English before the first paint. A classic script at the end of
// <body>, so it runs before the module scripts load. data-en holds an element's English markup; data-en-<attribute>
// (aria-label, content, title, label, placeholder) an attribute's. The Norwegian is kept, so the swap goes both ways.
(function () {
  var NOKKEL = 'thodh:sprak:v1';
  var ATTRIBUTTER = ['aria-label', 'content', 'title', 'label', 'placeholder'];
  var norsk = typeof WeakMap === 'function' ? new WeakMap() : null;

  function lesSprak() {
    try {
      var lagret = window.localStorage.getItem(NOKKEL);
      if (lagret === 'no' || lagret === 'en') return lagret;
    } catch { /* Blocked storage: the cookie still knows. */ }
    var treff = document.cookie.match(/(?:^|;\s*)thodh_sprak=(no|en)(?:;|$)/);
    return treff ? treff[1] : 'no';
  }

  function original(el) {
    var lagret = norsk.get(el);
    if (!lagret) { lagret = {}; norsk.set(el, lagret); }
    return lagret;
  }

  function oversett(sprak) {
    if (!norsk) return;
    var en = sprak === 'en';
    document.documentElement.lang = en ? 'en' : 'nb';
    var tekster = document.querySelectorAll('[data-en]');
    for (var i = 0; i < tekster.length; i++) {
      var el = tekster[i];
      var o = original(el);
      if (!('html' in o)) o.html = el.innerHTML;
      var ny = en ? el.getAttribute('data-en') : o.html;
      if (el.innerHTML !== ny) el.innerHTML = ny;
    }
    for (var a = 0; a < ATTRIBUTTER.length; a++) {
      var navn = ATTRIBUTTER[a];
      var med = document.querySelectorAll('[data-en-' + navn + ']');
      for (var j = 0; j < med.length; j++) {
        var element = med[j];
        var lager = original(element);
        if (!(navn in lager)) lager[navn] = element.getAttribute(navn);
        var verdi = en ? element.getAttribute('data-en-' + navn) : lager[navn];
        if (verdi !== null && element.getAttribute(navn) !== verdi) element.setAttribute(navn, verdi);
      }
    }
  }

  window.sjakkSprakSide = oversett;
  oversett(lesSprak());
})();
