/*
 * HeTec Smart Capture – zentrale Einstellungen (keine Logik).
 * Alle Pfade relativ zur Anwendung: läuft unverändert auf GitHub Pages, internem Webserver oder später Azure.
 * Keine externen Adressen. Keine Server-Endpunkte (Version 1.0 ist eine rein statische Browser-App).
 */
(function () {
  'use strict';
  var abs = function (p) { return new URL(p, document.baseURI).href; };
  // Testbetrieb: Zahlenwerte können vor dem Laden über window.HSC_CONFIG_OVERRIDE angepasst werden (keine Pfade, keine Adressen)
  var ov = window.HSC_CONFIG_OVERRIDE || {};
  var num = function (k, d) { return typeof ov[k] === 'number' && isFinite(ov[k]) && ov[k] > 0 ? ov[k] : d; };
  window.HSC_CONFIG = Object.freeze({
    version: '1.0.0',
    qrTtlSeconds: num('qrTtlSeconds', 120),          // Standard-Gültigkeit eines QR-Codes (Prüfung in Pencil Selling)
    qrChunk: num('qrChunk', 700),               // Zeichen je QR-Code; größere Angebote → Mehrfach-QR
    qrCycleMs: num('qrCycleMs', 1600),            // Wechsel zwischen den Teilen eines Mehrfach-QR-Codes
    ocrTimeoutMs: num('ocrTimeoutMs', 25000),        // Zeitlimit je Seite (geladene Engine)
    ocrInitTimeoutMs: num('ocrInitTimeoutMs', 60000),    // Zeitlimit für das erstmalige Laden der Engine
    ocrTargetWidth: num('ocrTargetWidth', 1700),       // kleine Screenshots werden bis auf diese Breite hochskaliert (max. Faktor 2)
    ocrMaxPixels: 9000000,      // Obergrenze Bildgröße für die Erkennung
    maxPages: 10,
    maxImageBytes: 25 * 1024 * 1024,
    tesseract: {
      script: abs('vendor/tesseract/tesseract.min.js'),
      options: {
        workerPath: abs('vendor/tesseract/worker.min.js'),
        corePath: abs('vendor/tesseract/core/'),
        langPath: abs('vendor/tesseract/lang'),
        gzip: true,
        cacheMethod: 'none',    // keine Ablage in IndexedDB – Offline-Betrieb über den Service-Worker-Cache (nur statische Dateien)
        workerBlobURL: false
      }
    }
  });
})();
