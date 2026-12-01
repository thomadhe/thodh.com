// English opening data: every dictionary in data/en/ must cover its file, and the translated files must still read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { lesApning } from '../public/sjakk/apninger/modell.mjs';
import { lesKurs } from '../public/sjakk/apninger/kurs.mjs';
import { IKKE_TEKST, brukOrdbok } from '../public/sjakk/apninger/engelsk.mjs';

const DATA = 'public/sjakk/apninger/data';
const les = fil => JSON.parse(readFileSync(fil, 'utf8'));
const manifest = les(`${DATA}/manifest.json`);
const kursIder = readdirSync(`${DATA}/kurs`).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
const engelsk = navn => brukOrdbok(les(`${DATA}/${navn}.json`), les(`${DATA}/en/${navn}.json`));

// Signs that a Norwegian text slipped through: Norwegian letters or words, Norwegian piece letters, castling with zeros.
const NORSK = [/[æøåÆØÅ]/, /\b(og|ikke|etter|kommer|motoren|hvit|svart|bonden|springeren|løperen)\b/i, /(?<![\p{L}\d])[SLTD]x?[a-h][1-8](?![\p{L}\d])|=[SLTD]\b/u, /\b0-0\b/];
// Proper names that keep their Norwegian letters.
const NAVN = /Møller/g;

// Walks the data like brukOrdbok does: strings under a non-text key are values, not text.
function norskeTekster(verdi, sti = '', nokkel = '') {
  if (typeof verdi === 'string') return !IKKE_TEKST.has(nokkel) && NORSK.some(re => re.test(verdi.replace(NAVN, ''))) ? [`${sti}: ${verdi}`] : [];
  if (Array.isArray(verdi)) return verdi.flatMap((del, i) => norskeTekster(del, `${sti}[${i}]`, nokkel));
  if (!verdi || typeof verdi !== 'object') return [];
  return Object.entries(verdi).flatMap(([navn, del]) => norskeTekster(del, `${sti}.${navn}`, navn));
}

test('engelsk: hver datafil har en ordbok', () => {
  for (const navn of ['manifest', ...manifest.apninger, ...kursIder.map(id => `kurs/${id}`)]) assert.ok(existsSync(`${DATA}/en/${navn}.json`), `mangler en/${navn}.json`);
});

test('engelsk: ingen norsk tekst blir igjen etter oversettelsen', () => {
  for (const navn of ['manifest', ...manifest.apninger, ...kursIder.map(id => `kurs/${id}`)]) {
    assert.deepEqual(norskeTekster(engelsk(navn)).slice(0, 5), [], `norsk tekst i ${navn}`);
  }
});

test('engelsk: oversatte åpninger og kurs leses like godt som de norske', () => {
  for (const id of manifest.apninger) {
    const { apning, feil } = lesApning(engelsk(id));
    assert.deepEqual(feil, lesApning(les(`${DATA}/${id}.json`)).feil, id);
    assert.ok(apning, id);
  }
  const finnes = id => manifest.apninger.includes(id);
  for (const id of kursIder) {
    const apning = lesApning(engelsk(id)).apning;
    const norsk = lesKurs(les(`${DATA}/kurs/${id}.json`), { apning: lesApning(les(`${DATA}/${id}.json`)).apning, finnes });
    const { kurs, feil, advarsler } = lesKurs(engelsk(`kurs/${id}`), { apning, finnes });
    assert.ok(kurs, id);
    assert.equal(feil.length, norsk.feil.length, `${id}: ${feil.join('; ')}`);
    assert.equal(advarsler.length, norsk.advarsler.length, `${id}: ${advarsler.join('; ')}`);
  }
});

test('engelsk: oversettelsen endrer ikke trekk, stier eller struktur', () => {
  for (const id of manifest.apninger) {
    const no = les(`${DATA}/${id}.json`);
    const en = engelsk(id);
    assert.deepEqual(en.trekk.map(t => t.sti), no.trekk.map(t => t.sti), id);
    assert.equal(en.start, no.start, id);
    assert.equal(en.farge, no.farge, id);
  }
});
