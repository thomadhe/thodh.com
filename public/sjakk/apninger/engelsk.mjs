// English for the opening data. Each data file has a dictionary in data/en/ (same name) from its Norwegian strings
// to English ones; in English the file is run through it before it is read. Norwegian fetches nothing extra.
import { erEngelsk } from '../sprak.mjs';

export const ENGELSK_DATA = '/sjakk/apninger/data/en/';
// Moves, squares, ids and other values that are not text to read.
export const IKKE_TEKST = new Set(['id', 'farge', 'eco', 'niva', 'start', 'sti', 'trekk', 'best', 'piler', 'fare', 'felt', 'fra', 'type', 'apning', 'apninger', 'kurs', 'godta', 'schema', 'overgang', 'svar', 'riktig', 'minutter', 'skarphet', 'vekt', 'cp', 'tap', 'dybde']);

/** A copy of data with every text that the dictionary knows in English. */
export function brukOrdbok(verdi, ordbok, nokkel = '') {
  if (typeof verdi === 'string') return !IKKE_TEKST.has(nokkel) && Object.hasOwn(ordbok, verdi) ? ordbok[verdi] : verdi;
  if (Array.isArray(verdi)) return verdi.map(del => brukOrdbok(del, ordbok, nokkel));
  if (!verdi || typeof verdi !== 'object') return verdi;
  return Object.fromEntries(Object.entries(verdi).map(([navn, del]) => [navn, brukOrdbok(del, ordbok, navn)]));
}

/** navn is the file's name under data/ without .json, e.g. 'traxler', 'kurs/traxler' or 'manifest'. */
export async function oversettData(data, navn, hent = (...args) => fetch(...args)) {
  if (!data || !erEngelsk()) return data;
  try {
    const svar = await hent(`${ENGELSK_DATA}${navn}.json`);
    return svar.ok ? brukOrdbok(data, await svar.json()) : data;
  } catch {
    return data;
  }
}
