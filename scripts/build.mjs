// Produktions-Build: kopiert genau die benötigten Dateien nach dist/ (portabler statischer Web-Build für GitHub Pages,
// internen Webserver oder Azure Static Web Apps) und setzt die Cache-Version des Service Workers auf einen Inhalts-Hash
// (in dist/sw.js UND in der Repository-Wurzel, weil GitHub Pages „Deploy from branch“ die Wurzel ausliefert).
// Alle Pfade relativ → funktioniert in jedem Unterverzeichnis (z. B. /HeTec-IT-Smart-Capture-/).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILES = [
  'index.html', 'manifest.webmanifest', 'sw.js', 'assets/app.css', 'assets/icons/favicon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'src/config.js', 'src/hsc-protocol.js', 'src/offer-builder.js', 'src/ocr-engine.js', 'src/qr-view.js', 'src/app.js',
  'lib/smart-scan/parser.js', 'vendor/qrcode/qrcode.js', 'vendor/manifest.json',
  'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js', 'vendor/tesseract/LICENSE-tesseract.js.txt',
  'vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract/core/tesseract-core-lstm.wasm.js', 'vendor/tesseract/core/LICENSE-tesseract.js-core.txt',
  'vendor/tesseract/lang/deu.traineddata.gz'
];
const VER_RE = /const VERSION = '[^']*';/;

/** Build-Kennung = Version aus package.json + Hash über alle ausgelieferten Dateien (außer sw.js) */
export function computeBuild() {
  const h = crypto.createHash('sha256');
  for (const f of FILES) if (f !== 'sw.js') h.update(f).update(fs.readFileSync(path.join(ROOT, f)));
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version + '-' + h.digest('hex').slice(0, 12);
}
export function currentSwVersion() { return (VER_RE.exec(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8')) || [''])[0].replace(/^const VERSION = '|';$/g, ''); }

function main() {
  const OUT = path.join(ROOT, 'dist');
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const f of FILES) {
    const src = path.join(ROOT, f);
    if (!fs.existsSync(src)) { console.error('Fehlt:', f); process.exit(1); }
    fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
    fs.copyFileSync(src, path.join(OUT, f));
  }
  const build = computeBuild();
  for (const file of [path.join(OUT, 'sw.js'), path.join(ROOT, 'sw.js')]) {
    const sw = fs.readFileSync(file, 'utf8');
    if (!VER_RE.test(sw)) { console.error('sw.js ohne VERSION'); process.exit(1); }
    fs.writeFileSync(file, sw.replace(VER_RE, `const VERSION = '${build}';`));
  }
  // Externe Adressen sind in den eigenen Dateien nicht erlaubt (Prüfung auch in den Tests)
  for (const f of FILES.filter(x => /\.(html|js|css|webmanifest)$/.test(x) && !x.startsWith('vendor/'))) {
    const t = fs.readFileSync(path.join(OUT, f), 'utf8');
    if (/https?:\/\//.test(t)) { console.error('Externe Adresse in', f); process.exit(1); }
  }
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
  fs.writeFileSync(path.join(OUT, 'build.json'), JSON.stringify({ build, files: FILES.length }, null, 2) + '\n');
  console.log('Build', build, '→', OUT);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
