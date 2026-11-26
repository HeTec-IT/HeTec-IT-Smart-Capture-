// Gemeinsame Hilfen für Browser-Tests (Playwright, Chromium). Ohne Python, ohne externe Dienste.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve } from '../../scripts/serve.mjs';
import { offerHtml, offerHtmlE } from '../fixtures/offer-template.mjs';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const require = createRequire(import.meta.url);
export const JSQR = fs.readFileSync(require.resolve('jsqr/dist/jsQR.js'), 'utf8');

export async function launch() {
  let pw;
  try { pw = await import('playwright'); } catch { return null; }
  const opts = { args: ['--no-sandbox'] };
  if (process.env.PW_CHROME) opts.executablePath = process.env.PW_CHROME;
  try { return await pw.chromium.launch(opts); } catch (e) { if (process.env.HSC_REQUIRE_BROWSER) throw e; return null; }
}

/** Statische App (dist/ wenn gebaut, sonst Repository-Wurzel) */
export function appServer() {
  const dist = path.join(ROOT, 'dist');
  return serve(fs.existsSync(path.join(dist, 'index.html')) && process.env.HSC_TEST_SRC !== '1' ? dist : ROOT);
}

/** Screenshot eines synthetischen Angebots (wie Windows + Shift + S). opts: { dpr, fontScale, width, html } → PNG-Buffer */
export async function shot(browser, spec, opts = {}) {
  const pg = await browser.newPage({ deviceScaleFactor: opts.dpr || 1, viewport: { width: (opts.width || 860) + 80, height: 1400 } });
  await pg.setContent(opts.html || offerHtml(spec, opts));
  const el = await pg.$('#offer');
  const b = await el.screenshot({ type: 'png' });
  await pg.close();
  return b;
}
export async function shotE(browser, which, opts = {}) { return shot(browser, null, { ...opts, html: offerHtmlE(which, opts) }); }

/** Bild per STRG+V einfügen (echtes Paste-Ereignis mit DataTransfer, wie der Browser es beim Einfügen erzeugt) */
export async function paste(page, png, type = 'image/png') {
  await page.evaluate(async ({ b64, type }) => {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([u8], 'Bildschirmfoto.png', { type }));
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, { b64: png.toString('base64'), type });
}
export async function pasteText(page, text) {
  await page.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, text);
}

/** Warten, bis die Verarbeitung begonnen hat (oder abgewiesen wurde) und keine Seite mehr verarbeitet wird */
export async function idle(page, timeout = 90000) {
  await page.waitForTimeout(150);
  await page.waitForFunction(() => { const s = window.__HSC_APP && window.__HSC_APP.state(); if (!(s && !s.job && !s.queue.length && s.view !== 'busy' && !s.pages.some(p => p.status === 'queued' || p.status === 'reading'))) return false;
    // QR-Code wird im nächsten Bildaufbau gezeichnet: warten, bis Canvas und Countdown stehen
    return !s.qr || s.view !== 'result' || (document.getElementById('qr').width > 0 && !!document.getElementById('qr-timer').textContent); }, null, { timeout, polling: 100 });
}

/** Sichtbaren QR-Code vom Canvas lesen. Die App-Seite hat eine strenge CSP – dekodiert wird (jsQR) in einer separaten leeren Seite. */
export async function readQrCanvas(page) {
  const url = await page.evaluate(() => { const c = document.getElementById('qr'); return c && c.width ? c.toDataURL('image/png') : null; });
  if (!url) return null;
  const helper = await page.context().browser().newPage();
  try {
    await helper.setContent('<!DOCTYPE html><body></body>');
    await helper.addScriptTag({ content: JSQR });
    return await helper.evaluate(async u => {
      const img = new Image(); img.src = u; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const r = window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      return r ? r.data : null;
    }, url);
  } finally { await helper.close(); }
}

export function newPageTracker(page) {
  const ext = [], errors = [];
  page.on('request', r => { const u = r.url(); if (!/^(data|blob):/.test(u) && !u.startsWith('http://127.0.0.1')) ext.push(u); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  return { ext, errors };
}
