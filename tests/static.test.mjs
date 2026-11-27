// Statische Prüfungen: keine externen Adressen/Dienste, keine Speicherung, Service-Worker-Version aktuell,
// übernommene Bausteine unverändert (Herkunft + SHA-256), Startansicht mit den verbindlichen Texten.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './helpers.mjs';
import { FILES, computeBuild, currentSwVersion } from '../scripts/build.mjs';

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const OWN = FILES.filter(f => /\.(html|js|css|webmanifest)$/.test(f) && !f.startsWith('vendor/'));

test('eigene Dateien: keine externen Adressen, keine Cloud-/KI-/OCR-Dienste, kein Firebase', () => {
  for (const f of OWN) {
    const s = read(f);
    assert.doesNotMatch(s, /https?:\/\//, f);
    assert.doesNotMatch(s, /firebase|googleapis|gstatic|vision\.|openai|anthropic|azure\.com|cdn\.|unpkg|jsdelivr|cdnjs/i, f);
  }
});
test('keine Speicherung von Angebotsdaten (kein localStorage/IndexedDB/Cookie) und keine Überwachung', () => {
  for (const f of OWN.filter(x => x.endsWith('.js'))) {
    const s = read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''); // Kommentare ignorieren
    assert.doesNotMatch(s, /localStorage|sessionStorage|indexedDB|document\.cookie/, f);
    assert.doesNotMatch(s, /getDisplayMedia|setInterval\([^)]*clipboard|clipboard\.readText|navigator\.sendBeacon|XMLHttpRequest|WebSocket/, f);
    if (f !== 'sw.js') assert.doesNotMatch(s, /fetch\(/, f + ': kein Netzwerkzugriff in der App');
  }
  // Zwischenablage nur im Paste-Ereignis bzw. auf Klick
  const app = read('src/app.js');
  assert.match(app, /addEventListener\('paste'/);
  assert.match(app, /\$\('btn-clip'\)\.addEventListener\('click'[\s\S]*?clipboard\.read\(\)/);
  assert.equal((app.match(/clipboard\.read\(/g) || []).length, 1);
  // Tesseract ohne IndexedDB-Cache
  assert.match(read('src/config.js'), /cacheMethod: 'none'/);
});
test('Content-Security-Policy: nur eigene Adresse', () => {
  const h = read('index.html');
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(h)[1];
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /connect-src 'self' blob: data:/);
  assert.doesNotMatch(csp, /'unsafe-inline'|'unsafe-eval'|\*|https:/);
  assert.doesNotMatch(h, /<script(?![^>]*src=)[^>]*>/, 'keine Inline-Skripte');
});
test('Service Worker: Cache-Version passt zum Inhalt (sonst „npm run build“ ausführen)', () => {
  assert.equal(currentSwVersion(), computeBuild());
  const sw = read('sw.js');
  for (const f of FILES.filter(x => !/manifest\.json|LICENSE|sw\.js/.test(x))) assert.ok(sw.includes("'" + f + "'"), 'fehlt im Offline-Cache: ' + f);
});
test('übernommene Bausteine unverändert (vendor/manifest.json)', () => {
  const m = JSON.parse(read('vendor/manifest.json'));
  for (const [f, info] of Object.entries(m.files)) {
    const b = fs.readFileSync(path.join(ROOT, f));
    assert.equal(crypto.createHash('sha256').update(b).digest('hex'), info.sha256, f);
  }
  assert.ok(m.files['lib/smart-scan/parser.js'], 'Parser aus Pencil Selling');
});
test('Startansicht enthält die vorgegebenen Texte', () => {
  const h = read('index.html');
  for (const t of ['HeTec Smart Capture', 'o2-Angebote direkt in Pencil Selling übertragen.', 'Screenshot einfügen', 'Drücken Sie <kbd>STRG</kbd> + <kbd>V</kbd>', 'Bereit zur Erfassung',
    'Screenshot erstellen', 'Weitere Seite hinzufügen', 'Daten überprüfen', 'QR-Code erneuern', 'Neues Angebot', 'Mit Pencil Selling scannen']) assert.ok(h.includes(t), t);
  for (const t of ['Screenshot übernommen', 'Angebot wird erkannt', 'Tarifdaten werden analysiert', 'Preise werden überprüft', 'QR-Code wird erstellt']) assert.ok(h.includes(t), t);
  assert.ok(read('src/offer-builder.js').includes('Kein gültiger o2-Angebotsvorschlag erkannt. Bitte erfassen Sie ausschließlich den Angebotsbereich.'));
});
test('PWA-Manifest relativ (Hosting-unabhängig)', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.start_url, './'); assert.equal(m.scope, './');
  assert.ok(m.icons.every(i => !/^\/|:\/\//.test(i.src)));
});
