// Puzzle sounds for Sjakk for én: a 90s desktop computer, synthesized with Web Audio (no audio files).
// A soft plastic "tok" for a move, a clonk for a capture, a two-note chime for check, a short start-up tune when
// a puzzle is solved, and a dull thud for a wrong move. The on/off choice is shared with the rest of the site
// through ../lyd.mjs.
import { lydPa, settLyd } from '../lyd.mjs';

export { lydPa, settLyd };

let ctx = null;
function kontekst() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(frekvens, start, varighet, { type = 'sine', volum = 0.12, til, filter } = {}) {
  const c = kontekst();
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(frekvens, t0);
  if (til) o.frequency.exponentialRampToValueAtTime(til, t0 + varighet);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(volum, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + varighet);
  let kjede = o.connect(g);
  if (filter) {
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = filter;
    kjede = kjede.connect(lp);
  }
  kjede.connect(c.destination);
  o.start(t0);
  o.stop(t0 + varighet + 0.03);
}

function stoy(start, varighet, volum, frekvens, type = 'bandpass', q = 1, kurve = 4) {
  const c = kontekst();
  const t0 = c.currentTime + start;
  const lengde = Math.ceil(c.sampleRate * varighet);
  const buffer = c.createBuffer(1, lengde, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < lengde; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / lengde, kurve);
  const kilde = c.createBufferSource();
  const filter = c.createBiquadFilter();
  const g = c.createGain();
  kilde.buffer = buffer;
  filter.type = type;
  filter.frequency.value = frekvens;
  filter.Q.value = q;
  g.gain.value = volum;
  kilde.connect(filter).connect(g).connect(c.destination);
  kilde.start(t0);
}

function spill(lag) {
  if (!lydPa()) return;
  try { lag(); } catch { /* Audio may be blocked until the first click. */ }
}

/** The soft move sound, also the start of the check chime. */
const tok = () => {
  stoy(0, 0.03, 0.55, 1600, 'lowpass', 0.8, 6);
  tone(560, 0, 0.05, { type: 'triangle', volum: 0.07, til: 380 });
};

export const lyd = {
  trekk: () => spill(tok),
  slag: () => spill(() => {
    stoy(0, 0.03, 0.9, 700, 'lowpass', 1, 5);
    tone(320, 0, 0.09, { type: 'triangle', volum: 0.16, til: 170 });
  }),
  sjakk: () => spill(() => {
    tok();
    tone(1047, 0.03, 0.16, { type: 'triangle', volum: 0.09 });
    tone(1397, 0.13, 0.26, { type: 'triangle', volum: 0.08 });
  }),
  riktig: () => spill(() => tone(1047, 0, 0.12, { type: 'triangle', volum: 0.08 })),
  lost: () => spill(() => {
    [523, 659, 784].forEach((f, i) => tone(f, i * 0.11, 0.22, { type: 'triangle', volum: 0.09 }));
    tone(1047, 0.33, 0.7, { type: 'triangle', volum: 0.09 });
    tone(1052, 0.33, 0.7, { volum: 0.05 });
    tone(523, 0.33, 0.7, { volum: 0.05 });
  }),
  feil: () => spill(() => {
    tone(120, 0, 0.2, { type: 'square', volum: 0.12, filter: 500 });
    tone(90, 0.02, 0.22, { type: 'square', volum: 0.1, filter: 400 });
  }),
};

/** The right sound for a chess.js move. */
export const trekklyd = (trekk, chess) => (chess?.isCheck() ? lyd.sjakk() : trekk?.captured ? lyd.slag() : lyd.trekk());
