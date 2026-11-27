# Testbericht – HeTec Smart Capture 1.0 (26.11.2026)

Alle Tests mit **synthetischen** Angebotsvorschlägen (`tests/fixtures/offer-template.mjs`), keine Kundendaten.
Umgebung: Linux-Build-Rechner, headless Chromium (Chrome 153). **Nicht** auf Shop-PCs, Tablets oder Smartphones gemessen.

## Automatisierte Tests

| Suite | Inhalt | Ergebnis |
|---|---|---|
| `tests/protocol.test.mjs` | Hin/zurück, gemeinsame Vektoren (4 gültig / 18 ungültig), Ablauf 2 Min., Uhrzeit-Toleranz, Mehrfach-QR, Manipulation jeder Position, Übergröße, Zip-Bombe, Allowlist, personenbezogene Daten (17 Muster, 16 Produkttexte ohne Fehlalarm), ohne CompressionStream, Protokoll-Prüfsumme | 12/12 ✓ |
| `tests/offer.test.mjs` | gültiger Vorschlag, Einzeltarif, mehrere Tarife/Smartphones, Gerät→Tarif, Internet@Home, Rabatte, Aktionskarte, mehrseitig (seitenübergreifend), fehlende Seite, Überschneidung, Reihenfolge, fremdes Dokument, Logo allein, fehlende Preise, Summenabweichung (Warnung, keine Korrektur), vertauschte Summen, personenbezogene Daten im OCR-Ergebnis, Preisänderung, Zusatzprodukt | 16/16 ✓ |
| `tests/static.test.mjs` | keine externen Adressen/Dienste, kein Storage, Zwischenablage nur bei Paste/Klick, CSP, Service-Worker-Version, Vendor-Prüfsummen, Pflichttexte, relatives Manifest | 7/7 ✓ |
| `tests/e2e/app.test.mjs` (Chromium, echte OCR) | STRG+V → OCR → QR → QR vom Canvas gelesen → Decoder; 6 Angebote/Skalierungen (100/125/150 %, kleine Schrift); fremdes Dokument; Text-Paste; mehrseitig inkl. neuer QR, doppelte Seite, Umsortieren, Entfernen; Abbruch; Zeitüberschreitung; QR-Ablauf + Erneuern; dunkler Modus; Mehrfach-QR; Offline nach Laden; keine externen Anfragen; kein Storage | 8/8 ✓ |

Pencil Selling (Branch `feature/hetec-smart-capture`): siehe dort `tests/smart-capture/` (7/7 ✓) und
`tests/e2e/smart-capture-qr.test.mjs` (4/4 ✓, Kamera-Attrappe spielt QR-Video ab: Kamera-Freigabe, Kamera-Stopp nach Scan/Abbruch,
Bestätigung, Ergänzen/Ersetzen/Abbrechen, doppelte Übernahme, Mehrfach-QR, abgelaufen, personenbezogene Daten).
Bestehende Pencil-Selling-Tests nach der Änderung: OCR-Logik 66/66 ✓, Smart-Scan-Dialog 13/13 ✓, echte Foto-OCR 15/15 ✓, Firebase-Betrieb 1/1 ✓.

## Gemessene Laufzeiten (headless, Build-Rechner)

| Ablauf | gemessen | Ziel |
|---|---|---|
| App öffnen bis „Texterkennung bereit“ (lokaler Server, Cache leer) | 0,4 s | – |
| Screenshot einfügen bis QR-Code (Angebot A, Handy + 2 Tarife) | 1,2 s (OCR 1,1 s) | < 10 s |
| Einzeltarif | 0,8 s | |
| 2 Handys + 2 Tarife | 1,1 s | |
| Internet@Home + Rabatte | 1,1 s | |
| 125 % / 150 % Skalierung, kleine Schrift | 0,9–1,0 s | |
| Folgeseite (mehrseitig) | 0,4 s | |
| QR-Erstellung | < 50 ms | < 1 s |

Auf Shop-PCs (ältere CPUs, Remote-Desktop-Last) ist mit dem 2–4-fachen zu rechnen. Erstes Laden über das Internet:
~9 MB (Tesseract-Kern + deutsches Sprachmodell), danach aus dem Cache.

**OCR-Vergleich** (gleiche Screenshots, gleicher Rechner): Tesseract.js 0,6–0,8 s je Seite, Init 0,3 s; PaddleOCR PP-OCRv6 tiny
(ONNX) 1,0–1,8 s je Seite, Init 1,4 s, 41 MB. Erkennungsqualität auf Screenshots gleichwertig → Tesseract.

## Offen – nur auf echter Hardware prüfbar

| Test | Status |
|---|---|
| Echte HeTec-Shop-PCs (Windows 10/11, Edge/Chrome, Standardbenutzer), Screenshot aus der Windows App, echter o2-Vorschlag | **offen** |
| Echte o2-Angebotslayouts (alle Varianten, mehrseitig, Zusatzprodukte) – Testangebote sind nachgebildet | **offen** |
| QR-Scan vom Monitor (22/24/27 Zoll, Sichtschutzfolie) mit Samsung Galaxy Tab S9 FE | **offen** |
| Google Pixel, weitere Android-Smartphones (BarcodeDetector) | **offen** |
| Apple iPad / Safari (jsQR, Kamera-Freigabe in der installierten PWA) | **offen** |
| QR-Erkennungszeit am Gerät (Ziel < 2 s) | **offen** |
| Button „Screenshot erstellen“ (`ms-screenclip:`) auf Windows 10/11, Edge/Chrome, mit/ohne Verzögerung | **offen** – im Testbrowser nur der Aufruf geprüft |
| GitHub-Pages-Auslieferung und Erreichbarkeit im HeTec-Netz | siehe Abschlussbericht |
