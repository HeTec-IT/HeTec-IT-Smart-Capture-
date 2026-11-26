// Lädt die Logik von Smart Capture (Parser aus Pencil Selling, HSC-Protokoll, Angebotsaufbereitung) ohne Browser in eine Node-VM.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

export function loadLogic() {
  const ctx = vm.createContext({ console, TextEncoder, TextDecoder, Blob, Response, CompressionStream, Uint8Array, crypto: globalThis.crypto, setTimeout, clearTimeout });
  ctx.globalThis = ctx; ctx.window = ctx;
  vm.runInContext(read('src/hsc-protocol.js'), ctx, { filename: 'hsc-protocol.js' });
  vm.runInContext(read('lib/smart-scan/parser.js') + '\n;this.__p = { psO2Parse, psO2Check, psO2WordsToText, psO2Cents, psO2Fmt };', ctx, { filename: 'parser.js' });
  vm.runInContext(read('src/offer-builder.js'), ctx, { filename: 'offer-builder.js' });
  return { HSC: ctx.HSC, Offer: ctx.HSCOffer, P: ctx.__p, ctx };
}

// Rohdaten einer Seite, wie sie die OCR liefert (nur Text; Koordinaten optional)
export const page = (text, words) => ({ text, words: words || [] });
export const plain = x => JSON.parse(JSON.stringify(x));
