// Angebotsaufbereitung: Gültigkeitsprüfung, Tarife/Geräte/Internet, Kosten (einmalig/monatlich), Mehrseitigkeit, Datenschutz.
// Eingaben = Text, wie Tesseract ihn von Screenshots synthetischer Vorschläge liest (z. B. "02" statt "O2", "€ -" für leere Spalte).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic, page, plain } from './helpers.mjs';

const { HSC, Offer } = loadLogic();
const run = (...texts) => plain(Offer.combine(texts.map(t => Offer.analyzePage(page(t)))));
const L = a => a.join('\n');
const HEAD = ['02 business', 'Ihr persönlicher Angebotsvorschlag', 'Vorschlag erstellt am 26.11.2026 17:15', 'Artikel einmalig monatlich'];

const A = L([...HEAD, 'HANDY 2.389,00 € -', 'Apple iPhone 18 Pro 1TB, Burgunder', 'TARIF 39,99 € 34,99 €', '02 Mobile L. (2026)', 'Neuvertrag', 'International Voice Standard', 'Inklusiv Datenvolumen 150 GB', 'Roaming Standard',
  'TARIF 39,99 € 34,99 €', '02 Mobile L. (2026)', 'Neuvertrag', 'International Voice Standard', 'Inklusiv Datenvolumen 150 GB', 'Roaming Standard', 'Einmalige Kosten 2.468,98 €', 'Monatliche Kosten 69,98 €']);
const B = L([...HEAD, 'INTERNET@HOME 9,99€ 54,99 €', '02 Home XL 600', 'Download bis zu 600 MBit/s', 'Anschlusspreis 49,99 € -', 'Rabatt auf Anschlusspreis -40,00 € -', 'HANDY 2.389,00 € -', 'Apple iPhone 18 Pro 1TB, Burgunder',
  'TARIF 39,99 € 29,99€', '02 Mobile M Plus (2026)', 'Vertragsverlängerung', 'International Voice Standard', 'Inklusiv Datenvolumen 60 GB', 'Plus-Rabatt = -15,00 €', 'Einmalige Kosten 2.438,98 €', 'Monatliche Kosten 69,98 €']);
const C = L([...HEAD, 'TARIF 39,99 € 19,99 €', '02 Mobile S (2026)', 'Neuvertrag', 'Inklusiv Datenvolumen 15 GB', 'Roaming Standard', 'Einmalige Kosten 39,99 €', 'Monatliche Kosten 19,99 €']);
const D = L([...HEAD, 'TARIF 39,99 € 39,99 €', '02 Mobile XL (2026)', 'Neuvertrag', 'Inklusiv Datenvolumen 280 GB', 'HANDY 1,00€ 20,50 €', 'Samsung Galaxy S26 256GB, Schwarz', 'O2 My Handy 36 Monate',
  'TARIF 39,99 € 24,99€', '02 Mobile M (2026)', 'Neuvertrag', 'Inklusiv Datenvolumen 60 GB', 'HANDY 1,00€ 15,00 €', 'Google Pixel 10 128GB, Obsidian', 'O2 My Handy 36 Monate', 'Einmalige Kosten 81,98 €', 'Monatliche Kosten 100,48 €']);
const E1 = L([...HEAD, 'TARIF 39,99 € 34,99 €', '02 Mobile L (2026)', 'Neuvertrag', 'International Voice Standard', 'Inklusiv Datenvolumen 150 GB', 'Roaming Standard', 'INTERNET@HOME 9,99 € 44,99 €', 'Seite 1 von 2']);
const E2 = L(['02 Home XL 600', 'Download bis zu 600 MBit/s', 'Upload bis zu 60 MBit/s', 'Einmalige Kosten 49,98 €', 'Monatliche Kosten 79,98 €', 'Seite 2 von 2']);

test('gültiger Vorschlag: Handy + zwei gleiche Tarife, Summen geprüft', () => {
  const r = run(A);
  assert.equal(r.valid, true);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.offer.tarife.length, 2);
  assert.equal(r.offer.tarife[0].name, 'O2 Mobile L (2026)');
  assert.equal(r.offer.tarife[0].art, 'Neuvertrag');
  assert.deepEqual(r.offer.tarife[0].details, ['International Voice Standard', 'Inklusiv Datenvolumen 150 GB', 'Roaming Standard']);
  assert.equal(r.offer.geraete[0].name, 'Apple iPhone 18 Pro 1TB, Burgunder');
  assert.equal(r.offer.geraete[0].e, 238900);
  assert.equal(r.offer.geraete[0].m, null);
  assert.equal(r.offer.einmalig, 246898);
  assert.equal(r.offer.monatlich, 6998);
  assert.equal(r.offer.quality.score, 100);
});

test('einzelner Mobilfunktarif', () => {
  const r = run(C);
  assert.equal(r.valid, true);
  assert.equal(r.offer.tarife.length, 1);
  assert.deepEqual([r.offer.tarife[0].e, r.offer.tarife[0].m], [3999, 1999]);
  assert.equal(r.offer.geraete.length, 0);
});

test('mehrere Smartphones und Tarife: Zuordnung Gerät → Tarif, einmalig/monatlich je Spalte', () => {
  const r = run(D);
  assert.equal(r.valid, true, r.reason);
  assert.equal(r.offer.tarife.length, 2);
  assert.equal(r.offer.geraete.length, 2);
  assert.deepEqual(r.offer.geraete.map(g => [g.e, g.m, g.t]), [[100, 2050, 1], [100, 1500, 2]]);
  assert.deepEqual(r.offer.tarife.map(t => t.m), [3999, 2499]);
  assert.deepEqual(r.warnings, []);
});

test('Internet@Home mit Rabatten: Rabatt im Preis enthalten bzw. monatlicher Plus-Rabatt', () => {
  const r = run(B);
  assert.equal(r.valid, true);
  assert.equal(r.offer.internet[0].name, 'O2 Home XL 600');
  assert.deepEqual([r.offer.internet[0].e, r.offer.internet[0].m], [999, 5499]);
  assert.equal(r.offer.tarife[0].rm, -1500);
  assert.equal(r.offer.tarife[0].art, 'Vertragsverlängerung');
  assert.deepEqual(r.warnings, [], 'Summen stimmen inkl. Rabatt');
});

test('Aktionskarte wird markiert', () => {
  const t = L([...HEAD, 'TARIF 39,99 € 34,99 €', '02 Mobile L (2026)', 'Neuvertrag', 'Inklusiv Datenvolumen 150 GB', 'TARIF 0,00 € 0,00 €', '02 Mobile S (2026)', 'Aktionskarte 15 GB', 'Einmalige Kosten 39,99 €', 'Monatliche Kosten 34,99 €']);
  const r = run(t);
  assert.equal(r.valid, true);
  assert.deepEqual(r.offer.tarife.map(x => x.ak), [false, true]);
});

test('mehrseitig: Überschrift auf Seite 1, Tarif auf Seite 2, Summen auf Seite 2', () => {
  const r = run(E1, E2);
  assert.equal(r.valid, true, r.reason);
  assert.equal(r.offer.pages, 2);
  assert.equal(r.offer.internet.length, 1);
  assert.equal(r.offer.internet[0].name, 'O2 Home XL 600');
  assert.deepEqual([r.offer.internet[0].e, r.offer.internet[0].m], [999, 4499]);
  assert.deepEqual(r.offer.internet[0].details, ['Download bis zu 600 MBit/s', 'Upload bis zu 60 MBit/s']);
  assert.deepEqual([r.offer.einmalig, r.offer.monatlich], [4998, 7998]);
  assert.deepEqual(r.warnings, []);
});

test('mehrseitig: fehlende Seite wird gemeldet; Folgeseite ohne Überschrift zählt im Kontext', () => {
  const only2 = run(E2);
  assert.ok(only2.warnings.includes('PAGES'), 'Seite 1 fehlt');
  const weak = L(['Upload bis zu 60 MBit/s', 'Router inklusive', 'Seite 2 von 2']); // ohne Preise/Überschrift
  assert.equal(run(weak).valid, false, 'allein kein Angebot');
  assert.equal(run(E1.replace('Seite 1 von 2', ''), weak).valid, true, 'als Folgeseite gültig');
  const one = run(E1);
  assert.equal(one.valid, true);
  assert.ok(one.warnings.includes('PAGES'), 'Seite 2 fehlt');
  assert.ok(one.warnings.includes('MISS_E') && one.warnings.includes('MISS_M'));
});

test('Überschneidung zweier Screenshots: nichts doppelt, Preise nicht doppelt addiert', () => {
  const lines = A.split('\n');
  const p1 = L(lines.slice(0, 15)), p2 = L(lines.slice(10)); // Zeilen 10–14 doppelt
  const r = run(p1, p2);
  assert.equal(r.valid, true);
  assert.equal(r.offer.tarife.length, 2);
  assert.equal(r.offer.geraete.length, 1);
  assert.deepEqual([r.offer.einmalig, r.offer.monatlich], [246898, 6998]);
  assert.deepEqual(r.warnings, []);
});

test('Reihenfolge der Seiten zählt (vertauscht → Zuordnung über Kontext, Warnung statt Fehler)', () => {
  const r = run(E2, E1);
  assert.equal(r.valid, true);
  assert.ok(r.warnings.length > 0);
});

test('fremdes Dokument und o2-Logo allein: kein QR-Code', () => {
  const f = run(L(['Protokoll Teamsitzung', 'Themen: Urlaubsplanung, Schaufensterdeko', 'Nächster Termin: Montag 9 Uhr']));
  assert.equal(f.valid, false);
  assert.equal(f.reason, 'Kein gültiger o2-Angebotsvorschlag erkannt. Bitte erfassen Sie ausschließlich den Angebotsbereich.');
  assert.equal(f.offer, null);
  assert.equal(run('02 business\no2\nTelefónica Germany').valid, false);
  assert.equal(run(L(['Rechnung', 'Kaffee 3,50 €', 'Kuchen 2,80 €', 'Summe 6,30 €'])).valid, false);
});

test('fehlende Preise und unstimmige Summen werden markiert, nie erfunden', () => {
  const miss = run(L([...HEAD, 'TARIF', '02 Mobile S (2026)', 'Inklusiv Datenvolumen 15 GB', 'HANDY 1,00 € 20,50 €', 'Samsung Galaxy S26 256GB, Schwarz', 'Einmalige Kosten 40,99 €', 'Monatliche Kosten 40,49 €']));
  assert.equal(miss.valid, true);
  assert.equal(miss.offer.tarife[0].m, null);
  assert.ok(miss.warnings.includes('PRICE'));
  assert.deepEqual([miss.offer.einmalig, miss.offer.monatlich], [4099, 4049], 'Summen bleiben wie gelesen');
  const bad = run(C.replace('Monatliche Kosten 19,99 €', 'Monatliche Kosten 24,99 €'));
  assert.ok(bad.warnings.includes('SUM_M'));
  assert.equal(bad.offer.monatlich, 2499, 'nicht stillschweigend korrigiert');
  assert.ok(bad.offer.quality.score < 100);
});

test('vertauschte Summen (Einmalsumme im Monatsfeld) werden verworfen statt übernommen', () => {
  const r = run(A.replace('Monatliche Kosten 69,98 €', 'Monatliche Kosten 2.468,98 €'));
  assert.equal(r.offer.monatlich, null);
  assert.ok(r.warnings.includes('MISS_M'));
});

test('personenbezogene Daten im OCR-Ergebnis gelangen nicht ins Angebot', () => {
  const t = L(['Angebot für Herr Max Mustermann', 'Kundennummer 123456789', ...HEAD, 'INTERNET@HOME 9,99 € 54,99 €', '02 Home XL 600', 'Installationsadresse Musterstraße 12', '74564 Crailsheim',
    'Download bis zu 600 MBit/s', 'Kontakt 0171 1234567', 'IBAN DE89 3704 0044 0532 0130 00', 'max.mustermann@example.de', 'Einmalige Kosten 9,99 €', 'Monatliche Kosten 54,99 €']);
  const r = run(t);
  assert.equal(r.valid, true);
  const json = JSON.stringify(r.offer);
  for (const s of ['Mustermann', '123456789', 'Musterstraße', '74564', '0171', 'DE89', '@example']) assert.ok(!json.includes(s), 'enthalten: ' + s);
  assert.deepEqual(r.offer.internet[0].details, ['Download bis zu 600 MBit/s']);
});

test('Preisänderung nach Aktionsende ist nur Hinweis, nie Summe', () => {
  const r = run(C.replace('Monatliche Kosten 19,99 €', 'Monatliche Kosten 19,99 €\n*Ab dem 25. Monat: 29,99 €'));
  assert.equal(r.offer.monatlich, 1999);
  assert.deepEqual(r.offer.priceChanges, [{ month: 25, m: 2999 }]);
});

test('Zusatzprodukt mit Preis (o2 TV) wird erkannt und in der Summenprüfung berücksichtigt', () => {
  const r = run(L([...HEAD, 'TARIF 39,99 € 19,99 €', '02 Mobile S (2026)', 'Neuvertrag', 'Inklusiv Datenvolumen 15 GB', 'O2 TV L - 10,00 €', 'Einmalige Kosten 39,99 €', 'Monatliche Kosten 29,99 €']));
  assert.equal(r.valid, true);
  assert.equal(r.offer.zusatz.length, 1);
  assert.equal(r.offer.zusatz[0].m, 1000);
  assert.ok(!r.warnings.includes('SUM_M'), JSON.stringify(r.warnings));
  assert.ok(r.warnings.includes('ZUSATZ'));
});

test('jedes erkannte Angebot ist mit dem HSC-Protokoll übertragbar', async () => {
  for (const t of [A, B, C, D]) {
    const r = run(t);
    const enc = await HSC.encode(r.offer);
    const d = HSC.decode(enc.parts);
    assert.equal(d.ok, true, d.message + ' ' + d.detail);
    assert.ok(enc.parts.length === 1, 'normale Angebote passen in einen QR-Code');
    assert.ok(enc.parts[0].length < 800, 'Länge ' + enc.parts[0].length);
  }
});
