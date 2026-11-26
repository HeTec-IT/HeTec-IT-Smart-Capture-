# Betrieb, Deployment, Rollback

## Hosting

Smart Capture ist eine statische Web-App (relative Pfade, kein Server, keine Datenbank). Möglich:

- **GitHub Pages** (aktuell): Repository-Einstellung „Pages → Deploy from a branch → `main` / `(root)`“.
  Adresse: https://hetec-it.github.io/HeTec-IT-Smart-Capture-/
- **Intern / Azure Static Web Apps / beliebiger Webserver:** `npm run build` → Inhalt von `dist/` hochladen (z. B. per SFTP).
  Keine Konfiguration nötig. Empfohlen: HTTPS (für Service Worker/PWA), Header `X-Content-Type-Options: nosniff`.
  `.wasm`/`.gz` müssen als Datei ausgeliefert werden (keine Komprimierung erzwingen, die `deu.traineddata.gz` entpackt).

Spätere Erweiterungen (Entra ID, eigene HeTec-API, zentrale Konfiguration) sind für Version 1.0 nicht nötig; `src/config.js`
ist der zentrale Ort für Einstellungen, es gibt keine Bindung an GitHub.

## Update

1. Änderung → `npm run build` (setzt die Service-Worker-Version) → `npm test` + `npm run test:e2e`.
2. Commit/Push auf `main` → GitHub Pages veröffentlicht automatisch (1–3 Minuten).
3. Geöffnete Browser holen die neue Version beim nächsten Laden (App-Dateien „Netzwerk zuerst“, Bibliotheken über neuen Cache).

## Rollback

- GitHub: `git revert <commit>` auf `main` und pushen (Pages veröffentlicht den vorherigen Stand), oder in den Repository-
  Einstellungen kurzfristig Pages auf einen älteren Branch/Tag umstellen.
- Intern: vorheriges `dist/`-Verzeichnis wieder einspielen.
- Pencil Selling ist unabhängig: Ohne Smart Capture funktionieren Foto- und Datei-Import unverändert.

## Gemeinsame Bausteine mit Pencil Selling

| Baustein | Quelle | Abgleich |
|---|---|---|
| Angebotsparser | `sales.hetec/frontend/smart-scan/parser.js` | `node scripts/sync-from-pencil.mjs ../sales.hetec` |
| QR-Protokoll | identische Datei in beiden Repositories | SHA-256-Test + gemeinsame Vektoren in beiden Repositories |
| Tesseract.js, qrcode-generator | `sales.hetec/vendor/` | Sync-Skript, Prüfsummen in `vendor/manifest.json` |

Protokolländerung = neue Datei in **beide** Repositories, `node scripts/make-vectors.mjs`, `tests/fixtures/hsc-protocol.sha256`
und Vektoren in beide Repositories kopieren. Inkompatible Änderung → neue Kennung `HSC2` (alte Pencil-Selling-Versionen melden „andere Version“).
