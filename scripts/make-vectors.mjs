// Erzeugt gemeinsame Testvektoren für Encoder (Smart Capture) und Decoder (Pencil Selling): tests/fixtures/hsc-vectors.json
// Synthetische Angebote, feste IDs und Zeitstempel. Pencil Selling prüft mit denselben Vektoren (tests/smart-capture/).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { loadLogic, ROOT } from '../tests/helpers.mjs';

const { HSC } = loadLogic();
const NOW = 1795000000; // fester Zeitpunkt (Sekunden)
const item = (name, o = {}) => Object.assign({ name, art: '', details: [], e: null, m: null, re: 0, rm: 0, ak: false, rbBad: false, unsure: false }, o);
const OFFERS = {
  einzeltarif: { pages: 1, quality: { score: 100, warnings: [] }, tarife: [item('O2 Mobile S (2026)', { art: 'Neuvertrag', details: ['Inklusiv Datenvolumen 15 GB', 'Roaming Standard'], e: 3999, m: 1999 })], geraete: [], internet: [], zusatz: [], einmalig: 3999, monatlich: 1999, priceChanges: [] },
  handy_zwei_tarife_aktionskarte: { pages: 1, quality: { score: 95, warnings: ['UNSURE'] }, tarife: [
    item('O2 Mobile L (2026)', { art: 'Neuvertrag', details: ['International Voice Standard', 'Inklusiv Datenvolumen 150 GB'], e: 3999, m: 3499 }),
    item('O2 Mobile S (2026)', { art: 'Zweitkarte', details: ['Aktionskarte 15 GB'], e: 0, m: 0, ak: true, unsure: true })
  ], geraete: [item('Apple iPhone 18 Pro 1TB, Burgunder', { e: 238900, t: 0 })], internet: [], zusatz: [], einmalig: 242899, monatlich: 3499, priceChanges: [{ month: 25, m: 3999 }] },
  internet_rabatt: { pages: 2, quality: { score: 100, warnings: [] }, tarife: [item('O2 Mobile M Plus (2026)', { art: 'Vertragsverlängerung', e: 3999, m: 2999, rm: -1500 })], geraete: [item('Google Pixel 10 128GB, Obsidian', { e: 100, m: 1500, t: 1 })], internet: [item('O2 Home XL 600', { details: ['Download bis zu 600 MBit/s'], e: 999, m: 5499 })], zusatz: [item('O2 TV L', { m: 1000, unsure: true })], einmalig: 5098, monatlich: 8998, priceChanges: [] }
};
const vectors = { note: 'Automatisch erzeugt von scripts/make-vectors.mjs – synthetische Daten, keine Kunden.', now: NOW, valid: [], invalid: [] };
for (const [name, o] of Object.entries(OFFERS)) {
  const enc = await HSC.encode(o, { now: NOW, id: ('v' + name.replace(/[^a-z]/g, '')).slice(0, 10).padEnd(10, '0'), rev: 1 });
  const dec = HSC.decode(enc.parts, { now: NOW + 10 });
  if (!dec.ok) throw new Error(name + ': ' + dec.code + ' ' + dec.detail);
  vectors.valid.push({ name, parts: enc.parts, offer: dec.offer });
}
// Mehrfach-QR (kleine Teile erzwingen)
{
  const enc = await HSC.encode(OFFERS.internet_rabatt, { now: NOW, id: 'vmultiqr00', rev: 2, chunk: 150 });
  const dec = HSC.decode(enc.parts, { now: NOW + 10 });
  vectors.valid.push({ name: 'mehrfach_qr', parts: enc.parts, offer: dec.offer });
}
// Ungültige Vektoren (erwarteter Fehlercode)
const base = vectors.valid[0].parts[0];
const rebuild = (json, id = 'vmanipul00') => {
  const body = 'z' + Buffer.from(zlib.deflateRawSync(Buffer.from(JSON.stringify(json)))).toString('base64url');
  return `HSC1:${id}:1/1:${HSC.crc32(body)}:${body}`;
};
const good = HSC._internal.pack(vectors.valid[0].offer);
vectors.invalid.push({ name: 'kein_hsc', parts: ['https://example.org/'], code: 'NOT_HSC' });
vectors.invalid.push({ name: 'andere_version', parts: [base.replace(/^HSC1:/, 'HSC2:')], code: 'VERSION' });
vectors.invalid.push({ name: 'pruefsumme', parts: [base.slice(0, -3) + (base.slice(-3) === 'AAA' ? 'BBB' : 'AAA')], code: 'CHECKSUM' });
vectors.invalid.push({ name: 'abgelaufen', parts: vectors.valid[0].parts, now: NOW + 121, code: 'EXPIRED' });
vectors.invalid.push({ name: 'zukunft', parts: vectors.valid[0].parts, now: NOW - 400, code: 'FUTURE' });
vectors.invalid.push({ name: 'unvollstaendig', parts: vectors.valid[3].parts.slice(1), code: 'INCOMPLETE' });
vectors.invalid.push({ name: 'gemischt', parts: [vectors.valid[3].parts[0], vectors.valid[0].parts[0]], code: 'MIXED' });
vectors.invalid.push({ name: 'personenbezogen', parts: [rebuild({ ...good, id: 'vmanipul00', t: [['O2 Mobile S (2026)', '', ['Herr Max Mustermann'], 3999, 1999, 0, 0, 0]] })], code: 'PERSONAL_DATA' });
vectors.invalid.push({ name: 'iban', parts: [rebuild({ ...good, id: 'vmanipul00', t: [['O2 Mobile S (2026)', '', ['DE89 3704 0044 0532 0130 00'], 3999, 1999, 0, 0, 0]] })], code: 'PERSONAL_DATA' });
vectors.invalid.push({ name: 'unbekanntes_feld', parts: [rebuild({ ...good, id: 'vmanipul00', kunde: 'x' })], code: 'INVALID' });
vectors.invalid.push({ name: 'negativer_preis', parts: [rebuild({ ...good, id: 'vmanipul00', m: -5 })], code: 'INVALID' });
vectors.invalid.push({ name: 'html_im_namen', parts: [rebuild({ ...good, id: 'vmanipul00', t: [['<img src=x onerror=alert(1)>', '', [], 3999, 1999, 0, 0, 0]] })], code: 'INVALID' });
vectors.invalid.push({ name: 'zu_viele_tarife', parts: [rebuild({ ...good, id: 'vmanipul00', t: Array(7).fill(['O2 Mobile S (2026)', '', [], 3999, 1999, 0, 0, 0]) })], code: 'INVALID' });
vectors.invalid.push({ name: 'id_passt_nicht', parts: [rebuild({ ...good, id: 'vandereid0' }, 'vmanipul00')], code: 'INVALID' });
vectors.invalid.push({ name: 'gueltigkeit_zu_lang', parts: [rebuild({ ...good, id: 'vmanipul00', x: good.c + 3600 })], code: 'INVALID' });
vectors.invalid.push({ name: 'schema_2', parts: [rebuild({ ...good, id: 'vmanipul00', s: 2 })], code: 'VERSION' });
vectors.invalid.push({ name: 'kein_json', parts: [(() => { const body = 'j' + Buffer.from('{kaputt').toString('base64url'); return `HSC1:vmanipul00:1/1:${HSC.crc32(body)}:${body}`; })()], code: 'DECODE' });
vectors.invalid.push({ name: 'zip_bombe', parts: [(() => { const body = 'z' + zlib.deflateRawSync(Buffer.alloc(200000, 32)).toString('base64url'); return `HSC1:vmanipul00:1/1:${HSC.crc32(body)}:${body}`; })()], code: 'DECODE' });
for (const v of vectors.invalid) {
  const r = HSC.decode(v.parts, { now: v.now || NOW + 10 });
  if (r.ok || r.code !== v.code) throw new Error('Vektor ' + v.name + ': erwartet ' + v.code + ', erhalten ' + (r.ok ? 'ok' : r.code + ' ' + r.detail));
}
fs.writeFileSync(path.join(ROOT, 'tests/fixtures/hsc-vectors.json'), JSON.stringify(vectors, null, 1) + '\n');
console.log('Vektoren:', vectors.valid.length, 'gültig,', vectors.invalid.length, 'ungültig');
