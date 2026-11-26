# HeTec Smart Capture

o2-Angebote direkt in Pencil Selling übertragen – per Screenshot, ohne Kamerafoto, ohne Installation.

```
Windows + Shift + S  →  STRG + V in Smart Capture  →  lokale OCR  →  QR-Code  →  Pencil Selling scannt  →  Übernahme
```

| | |
|---|---|
| Adresse (GitHub Pages) | https://hetec-it.github.io/HeTec-IT-Smart-Capture-/ |
| Läuft auf | Microsoft Edge / Google Chrome (Windows 10/11), Standardbenutzer, keine Adminrechte |
| Installation | keine (optional als PWA, nur nach IT-Freigabe) |
| Server | keiner – statische Dateien, Verarbeitung vollständig im Browser |
| Gegenstück | Pencil Selling → Smart Scan → „Smart Capture – QR-Code scannen“ |

## Dokumentation

| Thema | Datei |
|---|---|
| Bedienung (Shop) | [docs/BENUTZERANLEITUNG.md](docs/BENUTZERANLEITUNG.md) |
| QR-Übertragungsprotokoll HSC v1 | [docs/PROTOCOL.md](docs/PROTOCOL.md) |
| Datenschutz, Sicherheit, IT-Freigaben | [docs/DATENSCHUTZ-SICHERHEIT.md](docs/DATENSCHUTZ-SICHERHEIT.md) |
| Tests, Messwerte, offene Gerätetests | [docs/TEST-REPORT.md](docs/TEST-REPORT.md) |
| Betrieb, Deployment, Rollback | [docs/BETRIEB.md](docs/BETRIEB.md) |

## Aufbau

| Datei | Aufgabe |
|---|---|
| `index.html`, `assets/app.css` | Oberfläche (Fluent/Windows-11-Stil, hell/dunkel) |
| `src/app.js` | Ablauf: Einfügen, Seiten, Verarbeitung, Ergebnis, QR-Anzeige, Countdown |
| `src/ocr-engine.js` | Tesseract.js (WebAssembly) im Web Worker, abbrechbar, Zeitlimit |
| `lib/smart-scan/parser.js` | Angebotsparser aus Pencil Selling (unverändert übernommen) |
| `src/offer-builder.js` | Gültigkeitsprüfung, Seiten zusammenführen, Kostenprüfung, Datenschutzfilter |
| `src/hsc-protocol.js` | Gemeinsames QR-Protokoll (byte-identisch in Pencil Selling) |
| `src/qr-view.js` | QR-Code zeichnen (qrcode-generator, lokal) |
| `sw.js`, `manifest.webmanifest` | optionaler Offline-Betrieb / PWA (nur statische Dateien im Cache) |
| `vendor/` | selbst gehostete Bibliotheken (Herkunft + SHA-256 in `vendor/manifest.json`) |

**OCR-Entscheidung:** Tesseract.js 5 (deutsches LSTM-Modell, ~5 MB) statt PaddleOCR/ONNX (~41 MB). Auf digitalen
Screenshots gleich genau, schneller (gemessen ~0,3–1,2 s je Seite statt 1–1,8 s), kleiner, liefert Wortkoordinaten für die
Spaltenzuordnung einmalig/monatlich und ist bereits in Pencil Selling im Einsatz (Apache-2.0). Details: [docs/TEST-REPORT.md](docs/TEST-REPORT.md).

## Entwicklung

```
npm install
npm start                 # http://127.0.0.1:8080
npm test                  # Logik, Protokoll, statische Prüfungen (ohne Browser)
npm run test:e2e          # echter Browser: Einfügen, OCR, QR, Mehrseiten, Offline (Playwright Chromium)
npm run build             # dist/ + Service-Worker-Version (vor jedem Commit ausführen, ein Test prüft das)
node scripts/sync-from-pencil.mjs ../sales.hetec   # Parser/Bibliotheken aus Pencil Selling übernehmen
node scripts/make-vectors.mjs                      # gemeinsame Testvektoren neu erzeugen
```

Lokal ohne heruntergeladenen Playwright-Browser: `PW_CHROME=/pfad/zu/chrome npm run test:e2e`.

Nur synthetische Testangebote verwenden (`tests/fixtures/offer-template.mjs`). Keine echten Kundenangebote ins Repository,
in CI oder in externe Dienste.
