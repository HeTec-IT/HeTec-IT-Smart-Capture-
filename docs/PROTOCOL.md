# HSC – HeTec Smart Capture Übertragungsprotokoll, Version 1

Gemeinsame Implementierung: `src/hsc-protocol.js` (Smart Capture) = `frontend/smart-scan/hsc-protocol.js` (Pencil Selling),
byte-identisch. Beide Repositories prüfen den SHA-256 (`hsc-protocol.sha256`) und dieselben Testvektoren (`hsc-vectors.json`).

## QR-Inhalt

```
HSC1:<id>:<teil>/<anzahl>:<crc32>:<daten>
```

| Feld | Inhalt |
|---|---|
| `HSC1` | Protokollkennung + Version (andere Versionen → Fehler `VERSION`) |
| `id` | 10 Zeichen `[0-9a-z]`, zufällig je Angebot (bleibt bei „QR-Code erneuern“ und beim Hinzufügen von Seiten gleich) |
| `teil/anzahl` | 1..8; mehr als ein Teil = Mehrfach-QR (Smart Capture zeigt die Teile im Wechsel) |
| `crc32` | 8 Hex-Zeichen über den vollständigen Datenteil – **nur Fehlererkennung, keine Authentifizierung** |
| `daten` | `z` + Base64url(deflate-raw(JSON)) oder `j` + Base64url(JSON) |

Zeichenvorrat `A–Z a–z 0–9 : / _ -`. Datenteil je QR-Code höchstens 700 Zeichen (≈ QR-Version 22, Fehlerkorrektur M) –
normale Angebote passen in **einen** QR-Code (gemessen 330–400 Zeichen).

## Nutzlast (JSON, kurze Schlüssel)

| Schlüssel | Bedeutung |
|---|---|
| `s` | Schemaversion = 1 |
| `id`, `r` | Angebots-ID, Revision (steigt, wenn sich die Angebotsdaten ändern, z. B. weitere Seite) |
| `c`, `x` | Erstellt / läuft ab (Unix-Sekunden). Standard `x = c + 120` (2 Minuten), höchstens 600 |
| `p` | Anzahl Seiten |
| `q` | `[Qualität 0–100, [Warncodes]]` |
| `t`, `g`, `i`, `z` | Tarife (≤ 6), Geräte (≤ 6), Internet@Home (≤ 2), Zusatzprodukte (≤ 6) |
| `e`, `m` | Einmalige / monatliche Gesamtkosten in **Integer-Cent** (fehlt = nicht erkannt) |
| `pa` | Preisänderungen `[[Monat, Cent]]` („Ab dem 25. Monat …“) – nur Hinweis |

Position: `[Name, Vertragsart, [Details], einmalig, monatlich, Rabatt einmalig (≤0), Rabatt monatlich (≤0), Flags, Tarifindex]`
Flags: 1 = Aktionskarte, 2 = Rabatt unlesbar, 4 = unsicher erkannt. Tarifindex nur bei Geräten (Anzahl Tarife davor).

Warncodes: `SUM_E SUM_M MISS_E MISS_M PRICE NOCHECK PII OVERLAP PAGES ZUSATZ UNSURE` (Texte: `HSC.WARN`).

## Validierung (Encoder und Decoder identisch)

- Strikte Allowlist: unbekannte Schlüssel → `INVALID`. Typen, Längen (Name ≤ 80, Detail ≤ 90, ≤ 12 Details), Anzahlen, Beträge
  (ganze Cent, 0 … 100.000,00 €, Rabatte ≤ 0), Vertragsart aus fester Liste, Tarifindex im Bereich.
- Keine Steuerzeichen, keine spitzen Klammern (kein HTML), keine Bidi-Steuerzeichen.
- Personenbezogene Angaben (Name mit Anrede, Adresse/PLZ/Straße, Telefonnummer, E-Mail, IBAN, Geburtsdatum, Kunden-/Vertragsnummer,
  lange Ziffernfolgen, Schlüsselwörter wie „Kundennummer“) → `PERSONAL_DATA`. Smart Capture entfernt solche Zeilen schon vorher.
- Größen: QR-Text ≤ 1200 Zeichen, Datenteil gesamt ≤ 8000, JSON ≤ 16 KB (auch nach Dekompression – Schutz gegen „Zip-Bomben“).
- Zeit: abgelaufen → `EXPIRED`; Erstellzeit mehr als 5 Minuten in der Zukunft → `FUTURE` (Uhrzeit-Toleranz).
- Mehrfach-QR: alle Teile gleiche ID/Anzahl/Prüfsumme (sonst `MIXED`), Import erst wenn vollständig (`INCOMPLETE`) – **nie teilweise**.
- Dekompression ohne Browser-API (eingebettetes tiny-inflate, MIT) → funktioniert auch auf älteren iPads.

## Sicherheitshinweis

Der QR-Code ist für jeden in Sichtweite lesbar. Er enthält deshalb ausschließlich Produkt- und Preisangaben des Angebots,
keine Kundendaten, keine Bilder, keine OCR-Rohtexte. Die Prüfsumme schützt vor Lesefehlern, nicht vor Fälschung; Pencil Selling
prüft jeden Code vollständig und zeigt die Daten vor der Übernahme zur Bestätigung an.
