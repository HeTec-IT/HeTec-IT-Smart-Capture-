// HSC-Protokoll: Encoder/Decoder, Validierung, Mehrfach-QR, Manipulation, Ablauf, personenbezogene Daten.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadLogic, plain, ROOT } from './helpers.mjs';

const { HSC } = loadLogic();
const V = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/hsc-vectors.json'), 'utf8'));
const NOW = 1795000000;
const item = (name, o = {}) => Object.assign({ name, art: '', details: [], e: null, m: null, re: 0, rm: 0, ak: false, rbBad: false, unsure: false }, o);
const offer = (o = {}) => Object.assign({ pages: 1, quality: { score: 100, warnings: [] }, tarife: [item('O2 Mobile S (2026)', { art: 'Neuvertrag', e: 3999, m: 1999 })], geraete: [], internet: [], zusatz: [], einmalig: 3999, monatlich: 1999, priceChanges: [] }, o);

test('Hin und zurück: Angebot bleibt vollständig erhalten (Integer-Cent)', async () => {
  const o = offer({ geraete: [item('Apple iPhone 18 Pro 1TB, Burgunder', { e: 238900, t: 1 })], einmalig: 242899 });
  const enc = await HSC.encode(o, { now: NOW });
  assert.equal(enc.parts.length, 1);
  assert.match(enc.parts[0], /^HSC1:[0-9a-z]{10}:1\/1:[0-9a-f]{8}:z[A-Za-z0-9_-]+$/);
  const d = HSC.decode(enc.parts[0], { now: NOW + 5 });
  assert.equal(d.ok, true, d.message);
  assert.equal(d.offer.geraete[0].e, 238900);
  assert.equal(d.offer.geraete[0].t, 1);
  assert.equal(d.offer.einmalig, 242899);
  assert.equal(d.offer.expires - d.offer.created, 120, 'Standard-Gültigkeit zwei Minuten');
  assert.deepEqual(plain(d.offer.tarife), plain([Object.assign(item('O2 Mobile S (2026)', { art: 'Neuvertrag', e: 3999, m: 1999 }))]));
});

test('gemeinsame Testvektoren: alle gültigen Vektoren dekodieren identisch', () => {
  for (const v of V.valid) {
    const d = HSC.decode(v.parts.slice().reverse(), { now: V.now + 10 }); // Reihenfolge der Teile egal
    assert.equal(d.ok, true, v.name + ': ' + d.message);
    assert.deepEqual(plain(d.offer), v.offer, v.name);
  }
});
test('gemeinsame Testvektoren: ungültige werden mit dem erwarteten Fehler abgelehnt', () => {
  for (const v of V.invalid) {
    const d = HSC.decode(v.parts, { now: v.now || V.now + 10 });
    assert.equal(d.ok, false, v.name);
    assert.equal(d.code, v.code, v.name + ': ' + d.detail);
    assert.ok(d.message && d.message.length > 10);
  }
});

test('abgelaufen nach zwei Minuten, Uhrzeit-Toleranz 5 Minuten', async () => {
  const enc = await HSC.encode(offer(), { now: NOW });
  assert.equal(HSC.decode(enc.parts, { now: NOW + 120 }).ok, true);
  assert.equal(HSC.decode(enc.parts, { now: NOW + 121 }).code, 'EXPIRED');
  assert.equal(HSC.decode(enc.parts, { now: NOW - 299 }).ok, true);
  assert.equal(HSC.decode(enc.parts, { now: NOW - 301 }).code, 'FUTURE');
});

test('Mehrfach-QR: eindeutige ID, Reihenfolge, Vollständigkeit, kein Teilimport', async () => {
  const big = offer({ tarife: Array.from({ length: 6 }, (_, i) => item('O2 Mobile L (2026)', { art: 'Neuvertrag', details: ['International Voice Standard', 'Inklusiv Datenvolumen 150 GB', 'Roaming Standard', 'Variante ' + i], e: 3999, m: 3499 })), einmalig: 23994, monatlich: 20994 });
  const enc = await HSC.encode(big, { now: NOW, chunk: 120 });
  assert.ok(enc.parts.length >= 2 && enc.parts.length <= 8, 'Anzahl Teile ' + enc.parts.length);
  const ids = new Set(enc.parts.map(p => HSC.parsePart(p).id));
  assert.equal(ids.size, 1);
  const col = new HSC.Collector();
  let st;
  for (const p of enc.parts.slice().reverse()) { st = col.add(p); }
  col.add(enc.parts[0]); // doppelt gescannt schadet nicht
  assert.equal(st.done, true);
  assert.equal(HSC.decode(col, { now: NOW }).ok, true);
  const part = new HSC.Collector(); part.add(enc.parts[0]);
  const r = HSC.decode(part, { now: NOW });
  assert.equal(r.ok, false); assert.equal(r.code, 'INCOMPLETE');
  assert.equal(r.offer, undefined, 'nie teilweise');
});

test('manipulierte Daten: jede Änderung am Datenteil wird erkannt', async () => {
  const enc = await HSC.encode(offer(), { now: NOW });
  const p = enc.parts[0];
  for (let i = p.lastIndexOf(':') + 2; i < p.length; i += 7) {
    const ch = p[i] === 'A' ? 'B' : 'A';
    const bad = p.slice(0, i) + ch + p.slice(i + 1);
    const d = HSC.decode(bad, { now: NOW });
    assert.equal(d.ok, false, 'Position ' + i);
  }
});

test('überdimensionierte Nutzlast und ungültige Teile werden abgelehnt', () => {
  assert.equal(HSC.decode('HSC1:abcdefghij:1/1:00000000:' + 'A'.repeat(5000), { now: NOW }).code, 'FORMAT');
  assert.equal(HSC.decode('HSC1:abcdefghij:2/1:00000000:zAAA', { now: NOW }).code, 'FORMAT');
  assert.equal(HSC.decode('HSC1:ABC:1/1:00000000:zAAA', { now: NOW }).code, 'FORMAT');
  assert.equal(HSC.decode('', { now: NOW }).code, 'NOT_HSC');
  assert.equal(HSC.decode('PSO2zabc', { now: NOW }).code, 'NOT_HSC');
});

test('Encoder lehnt unzulässige Angebote ab (Allowlist)', async () => {
  await assert.rejects(HSC.encode(offer({ kunde: 'Max' }), { now: NOW }), e => e.hscCode === 'INVALID');
  await assert.rejects(HSC.encode(offer({ tarife: [item('O2 Mobile S (2026)', { details: ['Tel. 0171 1234567'] })] }), { now: NOW }), e => e.hscCode === 'PERSONAL_DATA');
  await assert.rejects(HSC.encode(offer({ einmalig: 12.5 }), { now: NOW }), e => e.hscCode === 'INVALID');
  await assert.rejects(HSC.encode(offer({ tarife: [], geraete: [], einmalig: null, monatlich: null }), { now: NOW }), e => e.hscCode === 'INVALID');
  await assert.rejects(HSC.encode(offer({ geraete: [item('Pixel', { ak: true })] }), { now: NOW }), e => e.hscCode === 'INVALID');
});

test('personenbezogene Daten werden erkannt – Produktangaben nicht', () => {
  const pii = ['Herr Max Mustermann', 'Frau Erika Musterfrau', 'DE89 3704 0044 0532 0130 00', 'max.mustermann@example.de', '0171 1234567', '+49 7951 123456',
    'Kundennummer 123456789', 'Vertragsnummer: 98765', 'geb. 01.02.1980', '12.03.1975', 'Musterstraße 12', 'Hauptstr. 5a', '74564 Crailsheim', 'Installationsadresse Am Markt 1', 'Rufnummer 01761234567', 'IBAN', '8949 0200 0012 3456 789'];
  for (const s of pii) assert.ok(HSC.personalData(s), 'nicht erkannt: ' + s);
  const ok = ['O2 Mobile L (2026)', 'Apple iPhone 18 Pro 1TB, Burgunder', 'Inklusiv Datenvolumen 150 GB', 'Download bis zu 600 MBit/s', 'International Voice Standard', 'O2 My Handy 36 Monate',
    'Rufnummernmitnahme', 'Telefonie Flatrate in alle Netze', 'Samsung Galaxy S26 256GB, Schwarz', 'O2 Home XL 600', 'Upload bis zu 60 MBit/s', 'Roaming Standard', 'Google Pixel 10 128GB, Obsidian', 'Unbegrenztes Datenvolumen', 'O2 TV L', 'Herrenberg Edition'];
  for (const s of ok) assert.equal(HSC.personalData(s), null, 'fälschlich erkannt: ' + s);
});

test('ohne CompressionStream: unkomprimierte Übertragung, Decoder braucht keine Browser-API', async () => {
  const ctx = vm.createContext({ TextEncoder, TextDecoder, Uint8Array, crypto: globalThis.crypto });
  ctx.globalThis = ctx;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/hsc-protocol.js'), 'utf8'), ctx);
  const enc = await ctx.HSC.encode(offer(), { now: NOW });
  assert.match(enc.parts[0], /:j[A-Za-z0-9_-]+$/);
  assert.equal(ctx.HSC.decode(enc.parts, { now: NOW }).ok, true);
  // komprimierte Vektoren dekodiert auch der Kontext ohne DecompressionStream (eigenes Inflate)
  assert.equal(ctx.HSC.decode(V.valid[0].parts, { now: V.now }).ok, true);
});

test('Beträge als Text (deutsch)', () => {
  assert.equal(HSC.centsToText(246898), '2.468,98');
  assert.equal(HSC.centsToText(-1500), '-15,00');
  assert.equal(HSC.centsToText(5), '0,05');
  assert.equal(HSC.centsToText(123456789), '1.234.567,89');
});

test('Protokoll-Datei entspricht der vereinbarten Fassung (identisch in Pencil Selling: frontend/smart-scan/hsc-protocol.js)', async () => {
  const crypto = await import('node:crypto');
  const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'src/hsc-protocol.js'))).digest('hex');
  assert.equal(sha, fs.readFileSync(path.join(ROOT, 'tests/fixtures/hsc-protocol.sha256'), 'utf8').trim(),
    'hsc-protocol.js geändert: Datei in BEIDE Repositories kopieren, Vektoren neu erzeugen (node scripts/make-vectors.mjs) und tests/fixtures/hsc-protocol.sha256 aktualisieren');
});
