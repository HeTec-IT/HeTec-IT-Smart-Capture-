// Ende-zu-Ende im echten Browser (Chromium): Screenshot per STRG+V → echte lokale OCR (Tesseract) → Prüfung → QR-Code →
// QR-Code vom Bildschirm-Canvas lesen → mit dem gemeinsamen HSC-Decoder dekodieren. Synthetische Vorschläge, keine Kundendaten.
// Gemessene Laufzeiten: tests/.out/timings.json (headless auf dem Build-Rechner, NICHT auf Shop-PCs gemessen).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch, appServer, shot, shotE, paste, pasteText, idle, readQrCanvas, newPageTracker, ROOT } from './lib.mjs';
import { OFFER_A, OFFER_B, OFFER_C, OFFER_D, FOREIGN } from '../fixtures/offer-template.mjs';
import { loadLogic } from '../helpers.mjs';

const { HSC } = loadLogic();
let browser, srv;
const timings = [];
const PNG = {};

before(async () => {
  browser = await launch();
  if (!browser) return;
  srv = await appServer();
  PNG.A = await shot(browser, OFFER_A);
  PNG.B = await shot(browser, OFFER_B);
  PNG.C = await shot(browser, OFFER_C);
  PNG.D = await shot(browser, OFFER_D);
  PNG.F = await shot(browser, FOREIGN);
  PNG.E1 = await shotE(browser, 1);
  PNG.E2 = await shotE(browser, 2);
  PNG.A125 = await shot(browser, OFFER_A, { dpr: 1.25 });
  PNG.A150 = await shot(browser, OFFER_A, { dpr: 1.5 });
  PNG.Asmall = await shot(browser, OFFER_A, { fontScale: 0.82, width: 760 });
});
after(async () => {
  if (browser) await browser.close();
  if (srv) await srv.close();
  fs.mkdirSync(path.join(ROOT, 'tests/.out'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'tests/.out/timings.json'), JSON.stringify({ measuredAt: new Date().toISOString(), note: 'Headless Chromium auf dem Build-Rechner – keine Messung auf Shop-PCs.', timings }, null, 2));
});

async function open(t, opts = {}) {
  if (!browser) { t.skip('kein Browser verfügbar'); return null; }
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: opts.sw ? 'allow' : 'block' });
  if (opts.override) await ctx.addInitScript(o => { window.HSC_CONFIG_OVERRIDE = o; }, opts.override);
  const page = await ctx.newPage();
  const tr = newPageTracker(page);
  const t0 = Date.now();
  await page.goto(srv.url);
  await page.waitForFunction(() => /bereit/.test(document.getElementById('engine').textContent), null, { timeout: 90000 });
  tr.loadMs = Date.now() - t0;
  return { ctx, page, tr };
}
const state = page => page.evaluate(() => { const s = window.__HSC_APP.state(); return JSON.parse(JSON.stringify({ view: s.view, pages: s.pages.map(p => ({ status: p.status, ms: p.ms, error: p.error })), result: s.result, qr: s.qr, rev: s.rev, offerId: s.offerId })); });
async function pasteAndWait(page, png, label) {
  const t0 = Date.now();
  await paste(page, png);
  await idle(page);
  const ms = Date.now() - t0;
  const st = await state(page);
  if (label) timings.push({ case: label, totalMs: ms, ocrMs: st.pages.length ? st.pages[st.pages.length - 1].ms : null });
  return st;
}

test('gültiger Vorschlag: Screenshot einfügen → QR-Code → Pencil-Selling-Decoder liest dasselbe Angebot', { timeout: 180000 }, async t => {
  const o = await open(t); if (!o) return;
  const { page, tr, ctx } = o;
  timings.push({ case: 'Erststart bis Texterkennung bereit', totalMs: tr.loadMs });
  assert.equal(await page.isVisible('#view-start'), true);
  assert.match(await page.textContent('#view-start'), /Screenshot einfügen[\s\S]*STRG[\s\S]*V[\s\S]*Windows[\s\S]*Shift[\s\S]*S/);
  const st = await pasteAndWait(page, PNG.A, 'Angebot A (Handy + 2 Tarife), 100 %');
  assert.equal(st.view, 'result');
  assert.equal(st.result.valid, true);
  assert.deepEqual(st.result.warnings, []);
  const text = await readQrCanvas(page);
  assert.ok(text, 'QR-Code auf dem Bildschirm lesbar');
  assert.equal(text, st.qr.parts[0]);
  const d = HSC.decode(text);
  assert.equal(d.ok, true, d.message);
  assert.equal(d.offer.tarife.length, 2);
  assert.equal(d.offer.tarife[0].name, 'O2 Mobile L (2026)');
  assert.equal(d.offer.geraete[0].name, 'Apple iPhone 18 Pro 1TB, Burgunder');
  assert.deepEqual([d.offer.einmalig, d.offer.monatlich], [246898, 6998]);
  assert.ok(d.offer.expires - d.offer.created === 120);
  assert.match(await page.textContent('#qr-timer'), /Gültig noch [12]:\d\d/);
  assert.match(await page.textContent('#t-monat'), /69,98 €/);
  assert.match(await page.textContent('#t-einmal'), /2\.468,98 €/);
  // Datenschutz: keine externen Verbindungen, keine Speicherung
  assert.deepEqual(tr.ext, []);
  assert.deepEqual(tr.errors, []);
  const storage = await page.evaluate(async () => ({ ls: localStorage.length, ss: sessionStorage.length, idb: indexedDB.databases ? (await indexedDB.databases()).length : 0, cookies: document.cookie }));
  assert.deepEqual(storage, { ls: 0, ss: 0, idb: 0, cookies: '' });
  // Daten überprüfen
  await page.click('#btn-review');
  assert.match(await page.textContent('#review-body'), /stimmt mit Einzelpreisen/);
  await page.keyboard.press('Escape');
  // Neues Angebot verwirft alles
  await page.click('#btn-new');
  const s2 = await state(page);
  assert.equal(s2.view, 'start'); assert.equal(s2.pages.length, 0); assert.equal(s2.qr, null);
  await ctx.close();
});

test('weitere Angebote: einzelner Tarif, mehrere Smartphones, Internet@Home mit Rabatten, verschiedene Skalierungen', { timeout: 300000 }, async t => {
  const o = await open(t); if (!o) return;
  const { page, ctx } = o;
  const cases = [
    ['C', 'Einzeltarif', d => { assert.equal(d.tarife.length, 1); assert.deepEqual([d.einmalig, d.monatlich], [3999, 1999]); }],
    ['D', 'Zwei Handys + zwei Tarife', d => { assert.equal(d.geraete.length, 2); assert.equal(d.tarife.length, 2); assert.deepEqual(d.geraete.map(g => [g.e, g.m]), [[100, 2050], [100, 1500]]); assert.deepEqual([d.einmalig, d.monatlich], [8198, 10048]); }],
    ['B', 'Internet@Home + Rabatte', d => { assert.equal(d.internet[0].name, 'O2 Home XL 600'); assert.equal(d.tarife[0].rm, -1500); assert.deepEqual([d.einmalig, d.monatlich], [243898, 6998]); }],
    ['A125', 'Angebot A bei 125 %', d => { assert.equal(d.tarife.length, 2); assert.deepEqual([d.einmalig, d.monatlich], [246898, 6998]); }],
    ['A150', 'Angebot A bei 150 %', d => { assert.equal(d.tarife.length, 2); assert.deepEqual([d.einmalig, d.monatlich], [246898, 6998]); }],
    ['Asmall', 'Angebot A kleine Schrift', d => { assert.equal(d.tarife.length, 2); assert.deepEqual([d.einmalig, d.monatlich], [246898, 6998]); }]
  ];
  for (const [k, label, check] of cases) {
    const st = await pasteAndWait(page, PNG[k], label);
    assert.equal(st.result && st.result.valid, true, label);
    const d = HSC.decode(st.qr.parts);
    assert.equal(d.ok, true, label + ': ' + d.message);
    check(JSON.parse(JSON.stringify(d.offer)));
    assert.deepEqual(st.result.warnings, [], label + ': ' + st.result.warnings);
    await page.click('#btn-new');
  }
  await ctx.close();
});

test('fremdes Dokument: kein QR-Code, klare Meldung; Text in der Zwischenablage wird ignoriert', { timeout: 120000 }, async t => {
  const o = await open(t); if (!o) return;
  const { page, ctx } = o;
  await pasteText(page, 'Kundennummer 123456');
  await page.waitForTimeout(300);
  assert.equal((await state(page)).pages.length, 0);
  assert.match(await page.textContent('#toast'), /keine? .*Texte|kein Bild|Screenshot/i);
  const st = await pasteAndWait(page, PNG.F, 'Fremdes Dokument');
  assert.equal(st.result.valid, false);
  assert.equal(st.qr, null);
  assert.equal(await page.isVisible('#qr-card'), false);
  assert.match(await page.textContent('#invalid-card'), /Kein gültiger o2-Angebotsvorschlag erkannt\. Bitte erfassen Sie ausschließlich den Angebotsbereich\./);
  await ctx.close();
});

test('mehrseitig: Seite 2 hinzufügen erneuert den QR-Code, doppelte Seite wird erkannt, Reihenfolge änderbar', { timeout: 240000 }, async t => {
  const o = await open(t); if (!o) return;
  const { page, ctx } = o;
  const s1 = await pasteAndWait(page, PNG.E1, 'Mehrseitig Seite 1');
  assert.equal(s1.result.valid, true);
  assert.ok(s1.result.warnings.includes('PAGES'));
  const qr1 = s1.qr.parts[0];
  const s2 = await pasteAndWait(page, PNG.E2, 'Mehrseitig Seite 2');
  assert.equal(s2.pages.length, 2);
  assert.notEqual(s2.qr.parts[0], qr1, 'neuer QR-Code');
  assert.equal(s2.rev, 2);
  assert.equal(s2.offerId, s1.offerId);
  const d = HSC.decode(await readQrCanvas(page));
  assert.equal(d.ok, true);
  assert.equal(d.offer.pages, 2);
  assert.equal(d.offer.rev, 2);
  assert.equal(d.offer.internet[0].name, 'O2 Home XL 600');
  assert.deepEqual([d.offer.internet[0].e, d.offer.internet[0].m], [999, 4499]);
  assert.deepEqual([d.offer.einmalig, d.offer.monatlich], [4998, 7998]);
  assert.deepEqual(s2.result.warnings, []);
  // dieselbe Seite noch einmal → abgewiesen
  await paste(page, PNG.E2); await page.waitForTimeout(600); await idle(page);
  assert.equal((await state(page)).pages.length, 2);
  assert.match(await page.textContent('#toast'), /bereits erfasst/);
  // Reihenfolge tauschen → neu berechnet (Warnung), zurücktauschen → wieder sauber
  await page.click('#pages li:nth-child(2) button[title="Nach vorne"]');
  await idle(page);
  const s3 = await state(page);
  assert.ok(s3.result.warnings.length > 0);
  await page.click('#pages li:nth-child(2) button[title="Nach vorne"]');
  await idle(page);
  assert.deepEqual((await state(page)).result.warnings, []);
  // Seite entfernen
  await page.click('#pages li:nth-child(2) button[title="Seite entfernen"]');
  await idle(page);
  assert.equal((await state(page)).pages.length, 1);
  await ctx.close();
});

test('Abbruch während der Verarbeitung und Zeitüberschreitung (langsame OCR)', { timeout: 180000 }, async t => {
  const o = await open(t); if (!o) return;
  const { page, ctx } = o;
  await paste(page, PNG.D);
  await page.waitForSelector('#view-busy:not([hidden])');
  await page.click('#btn-cancel');
  await idle(page);
  const st = await state(page);
  assert.equal(st.view, 'start'); assert.equal(st.pages.length, 0);
  // danach funktioniert die Erkennung wieder
  const s2 = await pasteAndWait(page, PNG.C);
  assert.equal(s2.result.valid, true);
  await ctx.close();
  const slow = await open(t, { override: { ocrTimeoutMs: 30 } });
  const s3 = await pasteAndWait(slow.page, PNG.A);
  assert.equal(s3.pages[0].status, 'error');
  assert.match(s3.pages[0].error, /Zeitüberschreitung/);
  assert.equal(await slow.page.isVisible('#qr-card'), false);
  await slow.ctx.close();
});

test('QR-Code läuft ab und kann erneuert werden; dunkler Modus beeinträchtigt den QR-Code nicht', { timeout: 120000 }, async t => {
  const o = await open(t, { override: { qrTtlSeconds: 3 } }); if (!o) return;
  const { page, ctx } = o;
  await pasteAndWait(page, PNG.C);
  await page.waitForSelector('#qr-cover:not([hidden])', { timeout: 8000 });
  assert.match(await page.textContent('#qr-timer'), /Abgelaufen/);
  const before = (await state(page)).qr.parts[0];
  await page.click('#btn-renew-cover');
  await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#qr-cover'), false);
  const after = (await state(page)).qr.parts[0];
  assert.notEqual(after, before);
  assert.equal(HSC.parsePart(after).id, HSC.parsePart(before).id, 'gleiche Angebots-ID');
  await page.click('#btn-theme'); await page.click('#btn-theme'); // → dunkel
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');
  const px = await page.evaluate(() => { const c = document.getElementById('qr'); const d = c.getContext('2d').getImageData(1, 1, 1, 1).data; return [d[0], d[1], d[2]]; });
  assert.deepEqual(px, [255, 255, 255], 'Ruhezone weiß');
  assert.ok(await readQrCanvas(page), 'im dunklen Modus lesbar');
  await ctx.close();
});

test('Mehrfach-QR: alle Teile werden nacheinander angezeigt und ergeben zusammen das Angebot', { timeout: 120000 }, async t => {
  const o = await open(t, { override: { qrChunk: 160, qrCycleMs: 400 } }); if (!o) return;
  const { page, ctx } = o;
  const st = await pasteAndWait(page, PNG.D);
  assert.ok(st.qr.parts.length >= 2, 'Teile: ' + st.qr.parts.length);
  assert.match(await page.textContent('#qr-part'), /Teil \d von \d/);
  const col = new HSC.Collector();
  for (let i = 0; i < 40 && !(col.id && col.have() === col.total); i++) { const x = await readQrCanvas(page); if (x) col.add(x); await page.waitForTimeout(150); }
  const d = HSC.decode(col);
  assert.equal(d.ok, true, d.message);
  assert.equal(d.offer.geraete.length, 2);
  await ctx.close();
});

test('Offline-Betrieb nach vollständigem Laden (Service Worker, nur statische Dateien im Cache)', { timeout: 180000 }, async t => {
  const o = await open(t, { sw: true }); if (!o) return;
  const { page, ctx } = o;
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => { const ks = await caches.keys(); if (!ks.length) return false; const c = await caches.open(ks[0]); return (await c.keys()).some(r => /deu\.traineddata/.test(r.url)); }, null, { timeout: 60000 });
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => /bereit/.test(document.getElementById('engine').textContent), null, { timeout: 60000 });
  const st = await pasteAndWait(page, PNG.C, 'Offline nach Laden');
  assert.equal(st.result.valid, true);
  const cached = await page.evaluate(async () => { const out = []; for (const k of await caches.keys()) { const c = await caches.open(k); (await c.keys()).forEach(r => out.push(r.url)); } return out; });
  assert.ok(cached.length > 5);
  assert.ok(cached.every(u => !/^blob:|^data:/.test(u) && /\/(index\.html|manifest\.webmanifest|assets\/|src\/|lib\/|vendor\/)|\/$/.test(u)), 'nur App-Dateien: ' + cached.join(', '));
  await ctx.close();
});

test('Button „Screenshot erstellen“ startet das Snipping Tool per Windows-Link (ohne Zwischenablage zu lesen)', { timeout: 120000 }, async t => {
  if (!browser) return t.skip('kein Browser verfügbar');
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  // Klicks auf Links mitschreiben statt das Protokoll wirklich zu öffnen (im Testbrowser gibt es kein Snipping Tool)
  await ctx.addInitScript(() => { window.__links = []; const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (/^ms-screenclip:/.test(this.href)) { window.__links.push(this.href); return; } return o.call(this); }; });
  const page = await ctx.newPage();
  await page.goto(srv.url);
  await page.click('#btn-snip');
  await page.click('#btn-snip-delay');
  const links = await page.evaluate('window.__links');
  assert.deepEqual(links, ['ms-screenclip://capture/image?rectangle&user-agent=HeTecSmartCapture', 'ms-screenclip:?delayInSeconds=3']);
  assert.equal(await page.isVisible('#snip-hint'), true);
  assert.equal((await state(page)).pages.length, 0, 'nichts eingefügt, Zwischenablage nicht gelesen');
  await ctx.close();
});
