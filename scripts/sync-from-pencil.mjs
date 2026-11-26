// Übernimmt die wiederverwendeten Bausteine aus Pencil Selling (Repository HeTec-IT/sales.hetec) unverändert:
//   - Angebotsparser  frontend/smart-scan/parser.js  → lib/smart-scan/parser.js
//   - QR-Encoder      vendor/qrcode.js               → vendor/qrcode/qrcode.js   (qrcode-generator, MIT)
//   - Tesseract.js    vendor/tesseract/{tesseract.min.js, worker.min.js, core/*, lang/deu.traineddata.gz}
// und prüft, dass src/hsc-protocol.js in beiden Repositories identisch ist (falls dort schon vorhanden).
// Schreibt vendor/manifest.json (Herkunft + SHA-256). Aufruf:  node scripts/sync-from-pencil.mjs ../sales.hetec
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PS = path.resolve(process.argv[2] || path.join(ROOT, '..', 'sales.hetec'));
if (!fs.existsSync(path.join(PS, 'frontend/smart-scan/parser.js'))) { console.error('Pencil-Selling-Checkout nicht gefunden:', PS); process.exit(1); }

const MAP = [
  ['frontend/smart-scan/parser.js', 'lib/smart-scan/parser.js', 'Pencil Selling (HeTec, intern)'],
  ['vendor/qrcode.js', 'vendor/qrcode/qrcode.js', 'qrcode-generator 1.4.4 (MIT)'],
  ['vendor/tesseract/tesseract.min.js', 'vendor/tesseract/tesseract.min.js', 'tesseract.js 5.1.1 (Apache-2.0)'],
  ['vendor/tesseract/worker.min.js', 'vendor/tesseract/worker.min.js', 'tesseract.js 5.1.1 (Apache-2.0)'],
  ['vendor/tesseract/LICENSE-tesseract.js.txt', 'vendor/tesseract/LICENSE-tesseract.js.txt', 'Lizenz'],
  ['vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js', 'tesseract.js-core 5.1.1 (Apache-2.0)'],
  ['vendor/tesseract/core/tesseract-core-lstm.wasm.js', 'vendor/tesseract/core/tesseract-core-lstm.wasm.js', 'tesseract.js-core 5.1.1 (Apache-2.0)'],
  ['vendor/tesseract/core/LICENSE-tesseract.js-core.txt', 'vendor/tesseract/core/LICENSE-tesseract.js-core.txt', 'Lizenz'],
  ['vendor/tesseract/lang/deu.traineddata.gz', 'vendor/tesseract/lang/deu.traineddata.gz', 'tessdata_fast deu (Apache-2.0), über @tesseract.js-data/deu 1.0.0']
];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const manifest = { note: 'Automatisch erzeugt von scripts/sync-from-pencil.mjs – nicht von Hand ändern.', files: {} };
for (const [from, to, origin] of MAP) {
  const b = fs.readFileSync(path.join(PS, from));
  fs.mkdirSync(path.dirname(path.join(ROOT, to)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, to), b);
  manifest.files[to] = { from: 'sales.hetec/' + from, origin, sha256: sha(b), bytes: b.length };
}
fs.writeFileSync(path.join(ROOT, 'vendor/manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
const ours = path.join(ROOT, 'src/hsc-protocol.js'), theirs = path.join(PS, 'frontend/smart-scan/hsc-protocol.js');
if (fs.existsSync(theirs) && sha(fs.readFileSync(ours)) !== sha(fs.readFileSync(theirs))) console.warn('ACHTUNG: hsc-protocol.js unterscheidet sich zwischen Smart Capture und Pencil Selling!');
console.log('Übernommen:', MAP.length, 'Dateien aus', PS);
