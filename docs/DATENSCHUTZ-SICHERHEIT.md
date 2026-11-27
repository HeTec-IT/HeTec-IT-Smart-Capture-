# Datenschutz, Sicherheit und IT-Freigaben

## Datenfluss

```
Virtueller Arbeitsplatz (Edge, o2-Vorschlag)
   │  Windows + Shift + S  (Windows-Zwischenablage – außerhalb der App)
   ▼
Lokaler Browser: Smart Capture  ── nur Arbeitsspeicher dieses Tabs ──  OCR (Web Worker, WebAssembly)
   │  QR-Code am Monitor: nur Produkt- und Preisangaben (Allowlist)
   ▼
Tablet: Pencil Selling  ── Prüfung, Anzeige, Bestätigung durch Mitarbeiter ──  bestehende Beratung
```

Keine Netzwerkübertragung von Bildern oder Angebotsdaten. Smart Capture lädt nur seine eigenen statischen Dateien
(Content-Security-Policy `default-src 'self'`, automatisiert geprüft: keine Anfrage an fremde Hosts).

## Was Smart Capture tut – und was nicht

| Tut | Tut nicht |
|---|---|
| verarbeitet nur ein **bewusst eingefügtes** Bild (Paste-Ereignis bzw. Klick „Aus Zwischenablage einfügen“) | Zwischenablage überwachen oder im Hintergrund lesen |
| hält Screenshots, OCR-Text und Angebot nur im Arbeitsspeicher | localStorage, IndexedDB, Cookies, Logdateien, Telemetrie, Analyse-Dienste |
| verwirft alles bei „Neues Angebot“, Abbruch, Schließen/Verlassen | Bildschirmaufzeichnung, automatische Screenshots, `getDisplayMedia` |
| filtert personenbezogene Zeilen aus dem OCR-Ergebnis | andere Programme, Fenster, Tabs, Dateien oder Ordner auslesen |
| akzeptiert keine Texte oder anderen Dateitypen | Screenshot-Schutz/DLP des virtuellen Arbeitsplatzes umgehen |

Der Service Worker (optional) speichert ausschließlich die Programmdateien für den Offline-Betrieb – geprüft per Test.
Tesseract läuft mit `cacheMethod: 'none'` (keine Sprachdaten in IndexedDB).

## QR-Code

Für Personen in Sichtweite lesbar. Inhalt deshalb nur: Produktnamen, Vertragsart, Produktdetails (z. B. Datenvolumen),
Einzelpreise, Rabatte, Gesamtkosten, Seitenzahl, Qualität. **Nie:** Kundenname, Adresse, Geburtsdatum, Telefonnummer, IBAN,
Kunden-/Vertragsnummer, E-Mail, Ausweisdaten, OCR-Rohtext, Bild. Gültigkeit 2 Minuten. Strikte Allowlist und Erkennung
personenbezogener Muster in Encoder **und** Decoder. Prüfsumme = Fehlererkennung, keine Authentifizierung.

## Grenzen außerhalb der Browser-App (dokumentiert, nicht technisch lösbar)

- **Windows-Zwischenablage:** Der Screenshot bleibt dort, bis etwas anderes kopiert wird. Ist der **Zwischenablageverlauf**
  (Windows + V) aktiv, bleibt er dort länger. Empfehlung IT: Verlauf per Gruppenrichtlinie deaktivieren
  (`Computerkonfiguration › Administrative Vorlagen › System › Betriebssystemrichtlinien › Zwischenablageverlauf zulassen = Deaktiviert`).
- **Snipping Tool (Windows 11)** speichert Screenshots je nach Einstellung automatisch unter `Bilder\Screenshots`.
  Empfehlung: „Screenshots automatisch speichern“ abschalten (Richtlinie/Image der Shop-PCs).
- Ob der virtuelle Arbeitsplatz Screenshots zulässt (Screen-Capture-Schutz, DLP), entscheidet dessen Konfiguration.
  Blockiert sie die Aufnahme, ist Smart Capture nicht nutzbar – eine Umgehung ist bewusst nicht implementiert.
- Die Inhaltsprüfung erkennt, ob ein Screenshot wie ein o2-Angebotsvorschlag aussieht – sie beweist nicht, aus welcher Anwendung er stammt.

## Erforderliche Freigaben

| Wer | Was |
|---|---|
| HeTec-IT | Aufruf der Adresse im lokalen Edge/Chrome der Shop-PCs (z. B. `hetec-it.github.io` oder internes Hosting) |
| HeTec-IT | Screenshots aus der Windows App heraus (Windows + Shift + S) auf den Shop-PCs erlaubt |
| HeTec-IT | optional: Button „Screenshot erstellen“ – Edge darf `ms-screenclip:` öffnen (Richtlinie `AutoLaunchProtocolsFromOrigins` für die Smart-Capture-Adresse, sonst einmalige Nachfrage) |
| HeTec-IT | optional: PWA-Installation; Richtlinien Zwischenablageverlauf/Snipping-Tool-Autospeichern (s. o.) |
| HeTec-IT | Kamerazugriff für Pencil Selling auf den Tablets (bereits für Foto-Import nötig) |
| HeTec / ggf. o2 | Freigabe des Verfahrens (Screenshot des Angebotsvorschlags, lokale Verarbeitung) vor produktivem Einsatz |
| Datenschutz | Kurzbewertung: keine Speicherung, keine Übermittlung; Verarbeitungsverzeichnis ergänzen |

## Lizenzen

Tesseract.js / tesseract.js-core / tessdata (Apache-2.0), qrcode-generator (MIT), tiny-inflate (MIT, im Protokoll eingebettet).
Angebotsparser: Pencil Selling (HeTec, intern). Herkunft und Prüfsummen: `vendor/manifest.json`.
