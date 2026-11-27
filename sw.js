/*
 * HeTec Smart Capture – Service Worker (optional, nur Offline-Betrieb)
 * Speichert ausschließlich die statischen Anwendungsdateien dieser Liste (App, Parser, Tesseract, Sprachdaten).
 * Screenshots, OCR-Ergebnisse und Angebotsdaten werden NIE gespeichert – Anfragen außerhalb der Liste gehen am Cache vorbei.
 * VERSION = Inhalts-Hash, gesetzt von scripts/build.mjs (npm run build) → neuer Cache bei jeder Änderung. Ein Test prüft, dass er aktuell ist.
 */
const VERSION = '1.0.0-c62db6b9b5de';
const CACHE = 'hsc-' + VERSION;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'assets/app.css', 'assets/icons/favicon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'src/config.js', 'src/hsc-protocol.js', 'src/offer-builder.js', 'src/ocr-engine.js', 'src/qr-view.js', 'src/app.js',
  'lib/smart-scan/parser.js', 'vendor/qrcode/qrcode.js',
  'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js',
  'vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract/core/tesseract-core-lstm.wasm.js',
  'vendor/tesseract/lang/deu.traineddata.gz'
];
const URLS = new Set(FILES.map(f => new URL(f, self.registration.scope).href));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('hsc-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  url.search = ''; url.hash = '';
  const key = req.mode === 'navigate' ? new URL('./', self.registration.scope).href : url.href;
  if (!URLS.has(key)) return; // nicht in der Liste → normales Netzwerk, nichts wird gespeichert
  // Große Bibliotheken (Tesseract, Sprachdaten): Cache zuerst – der Cache-Name wechselt mit jedem Build
  if (url.pathname.indexOf('/vendor/') > -1) {
    e.respondWith(caches.match(key).then(hit => hit || fetch(req).then(res => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    })));
    return;
  }
  // App-Dateien: Netzwerk zuerst (aktuelle Version), Cache als Rückfall für den Offline-Betrieb
  e.respondWith(fetch(req).then(res => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return res;
  }).catch(() => caches.match(key).then(r => r || (req.mode === 'navigate' ? caches.match(new URL('index.html', self.registration.scope).href) : Response.error()))));
});
