// Synthetische o2-Angebotsvorschläge (frei erfunden, KEINE echten Kundendaten) als HTML.
// Dienen als Testbilder: Playwright rendert sie und macht daraus Screenshots wie mit Windows + Shift + S.
// Das Layout ist an die bekannten Strukturen des Vorschlags angelehnt (Artikel | einmalig | monatlich,
// Bereiche HANDY / TARIF / INTERNET@HOME, Kostenblock), ist aber KEINE Kopie des echten o2-Layouts.

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const eur = v => v == null ? '–' : esc(v) + ' €';

/**
 * spec: { ts, title, blocks: [{ head, e, m, name, art, details: [], rows: [[text, e, m]] }], einmalig, monatlich, page, pages,
 *         noHeader, abMonat, extraTop: [text], foreign }
 */
export function offerHtml(spec, opts = {}) {
  const scale = opts.fontScale || 1;
  const blocks = (spec.blocks || []).map(b => `
    <tr class="head"><td>${esc(b.head)}</td><td class="p">${eur(b.e)}</td><td class="p">${eur(b.m)}</td></tr>
    <tr class="name"><td>${esc(b.name)}</td><td></td><td></td></tr>
    ${b.art ? `<tr class="det"><td>${esc(b.art)}</td><td></td><td></td></tr>` : ''}
    ${(b.details || []).map(d => `<tr class="det"><td>${esc(d)}</td><td></td><td></td></tr>`).join('')}
    ${(b.rows || []).map(r => `<tr class="row"><td>${esc(r[0])}</td><td class="p">${eur(r[1])}</td><td class="p">${eur(r[2])}</td></tr>`).join('')}
    <tr class="sp"><td colspan="3"></td></tr>`).join('');
  const costs = spec.einmalig || spec.monatlich ? `
    <tr class="sum"><td>Einmalige Kosten</td><td></td><td class="p">${eur(spec.einmalig)}</td></tr>
    <tr class="sum"><td>Monatliche Kosten${spec.abMonat ? `<div class="ab">*Ab dem 25. Monat: ${esc(spec.abMonat)} €</div>` : ''}</td><td></td><td class="p">${eur(spec.monatlich)}</td></tr>` : '';
  const header = spec.noHeader ? '' : `
    <div class="logo">o2 business</div>
    <h1>${esc(spec.title || 'Ihr persönlicher Angebotsvorschlag')}</h1>
    <div class="meta">Vorschlag erstellt am ${esc(spec.ts || '26.11.2026 17:15')}</div>
    <table><tr class="cols"><td>Artikel</td><td class="p">einmalig</td><td class="p">monatlich</td></tr></table>`;
  const foreign = spec.foreign ? `<div class="foreign">${spec.foreign.map(l => `<p>${esc(l)}</p>`).join('')}</div>` : '';
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>
    body{margin:0;background:#fff;font-family:Arial,Helvetica,sans-serif;color:#0b1e42;font-size:${15 * scale}px}
    .page{width:${opts.width || 860}px;padding:${22 * scale}px ${28 * scale}px}
    .logo{font-weight:700;color:#0019a5;font-size:${20 * scale}px;margin-bottom:6px}
    h1{font-size:${22 * scale}px;margin:4px 0}
    .meta{color:#475569;font-size:${13 * scale}px;margin-bottom:12px}
    table{width:100%;border-collapse:collapse}
    td{padding:${3 * scale}px 6px;vertical-align:top}
    td.p{width:${120 * scale}px;text-align:right;white-space:nowrap}
    tr.cols td{font-weight:700;color:#475569;border-bottom:1px solid #cbd5e1;font-size:${13 * scale}px}
    tr.head td{font-weight:700;padding-top:${10 * scale}px;border-top:1px solid #e2e8f0}
    tr.name td{font-weight:700;font-size:${16 * scale}px}
    tr.det td{color:#334155}
    tr.row td{color:#334155}
    tr.sp td{height:${6 * scale}px}
    tr.sum td{font-weight:700;font-size:${17 * scale}px;border-top:2px solid #0b1e42;padding-top:${6 * scale}px}
    .ab{font-weight:400;font-size:${12 * scale}px;color:#475569}
    .foot{margin-top:14px;color:#64748b;font-size:${12 * scale}px}
    .foreign p{margin:0 0 8px}
  </style></head><body><div class="page" id="offer">
    ${header}${foreign}
    <table>${blocks}${costs}</table>
    ${spec.pages ? `<div class="foot">Seite ${spec.page || 1} von ${spec.pages}</div>` : ''}
  </div></body></html>`;
}

// ---- Testangebote (synthetisch) --------------------------------------------------------------------------------
// A: 1 Handy + 2 gleiche Tarife (eine davon Aktionskarte möglich), Summen 2.468,98 / 69,98
export const OFFER_A = {
  ts: '26.11.2026 17:15',
  blocks: [
    { head: 'HANDY', e: '2.389,00', m: null, name: 'Apple iPhone 18 Pro 1TB, Burgunder', details: [] },
    { head: 'TARIF', e: '39,99', m: '34,99', name: 'O2 Mobile L (2026)', art: 'Neuvertrag', details: ['International Voice Standard', 'Inklusiv Datenvolumen 150 GB', 'Roaming Standard'] },
    { head: 'TARIF', e: '39,99', m: '34,99', name: 'O2 Mobile L (2026)', art: 'Neuvertrag', details: ['International Voice Standard', 'Inklusiv Datenvolumen 150 GB', 'Roaming Standard'] }
  ],
  einmalig: '2.468,98', monatlich: '69,98'
};
// B: Internet@Home + Handy + Tarif mit Rabatten. Einmalig 9,99 + 2.389,00 + 39,99 = 2.438,98; monatlich 54,99 + 29,99 - 15,00 = 69,98
export const OFFER_B = {
  ts: '26.11.2026 18:02',
  blocks: [
    { head: 'INTERNET@HOME', e: '9,99', m: '54,99', name: 'O2 Home XL 600', details: ['Download bis zu 600 MBit/s'], rows: [['Anschlusspreis', '49,99', null], ['Rabatt auf Anschlusspreis', '-40,00', null]] },
    { head: 'HANDY', e: '2.389,00', m: null, name: 'Apple iPhone 18 Pro 1TB, Burgunder' },
    { head: 'TARIF', e: '39,99', m: '29,99', name: 'O2 Mobile M Plus (2026)', art: 'Vertragsverlängerung', details: ['International Voice Standard', 'Inklusiv Datenvolumen 60 GB'], rows: [['Plus-Rabatt', null, '-15,00']] }
  ],
  einmalig: '2.438,98', monatlich: '69,98'
};
// C: Einzeltarif ohne Handy. 39,99 / 19,99
export const OFFER_C = {
  ts: '26.11.2026 09:40',
  blocks: [{ head: 'TARIF', e: '39,99', m: '19,99', name: 'O2 Mobile S (2026)', art: 'Neuvertrag', details: ['Inklusiv Datenvolumen 15 GB', 'Roaming Standard'] }],
  einmalig: '39,99', monatlich: '19,99'
};
// D: zwei Handys, zwei Tarife. Einmalig 1,00 + 1,00 + 39,99 + 39,99 = 81,98; monatlich 20,50 + 15,00 + 39,99 + 24,99 = 100,48
export const OFFER_D = {
  ts: '26.11.2026 11:05',
  blocks: [
    { head: 'TARIF', e: '39,99', m: '39,99', name: 'O2 Mobile XL (2026)', art: 'Neuvertrag', details: ['Inklusiv Datenvolumen 280 GB'] },
    { head: 'HANDY', e: '1,00', m: '20,50', name: 'Samsung Galaxy S26 256GB, Schwarz', details: ['O2 My Handy 36 Monate'] },
    { head: 'TARIF', e: '39,99', m: '24,99', name: 'O2 Mobile M (2026)', art: 'Neuvertrag', details: ['Inklusiv Datenvolumen 60 GB'] },
    { head: 'HANDY', e: '1,00', m: '15,00', name: 'Google Pixel 10 128GB, Obsidian', details: ['O2 My Handy 36 Monate'] }
  ],
  einmalig: '81,98', monatlich: '100,48'
};
// E: zweiseitig – Seite 1 endet mit der Überschrift INTERNET@HOME, Seite 2 beginnt mit dem Tarifnamen.
// Einmalig 39,99 + 9,99 = 49,98; monatlich 34,99 + 44,99 = 79,98
export const OFFER_E_P1 = {
  ts: '26.11.2026 14:20', page: 1, pages: 2,
  blocks: [
    { head: 'TARIF', e: '39,99', m: '34,99', name: 'O2 Mobile L (2026)', art: 'Neuvertrag', details: ['International Voice Standard', 'Inklusiv Datenvolumen 150 GB', 'Roaming Standard'] }
  ],
  tailHead: { head: 'INTERNET@HOME', e: '9,99', m: '44,99' }
};
export const OFFER_E_P2 = {
  noHeader: true, page: 2, pages: 2,
  blocks: [],
  leadName: { name: 'O2 Home XL 600', details: ['Download bis zu 600 MBit/s', 'Upload bis zu 60 MBit/s'] },
  einmalig: '49,98', monatlich: '79,98'
};
// Fremdes Dokument (kein Angebot)
export const FOREIGN = {
  noHeader: true,
  foreign: ['Protokoll Teamsitzung', 'Themen: Urlaubsplanung, Schaufensterdeko, Kassenabschluss', 'Nächster Termin: Montag 9 Uhr', 'Bitte Kaffee mitbringen.']
};

// Mehrseitige Sonderfälle als HTML (Seite 1 endet mit Bereichsüberschrift / Seite 2 beginnt ohne Überschrift)
export function offerHtmlE(which, opts) {
  if (which === 1) {
    const s = { ...OFFER_E_P1 };
    const html = offerHtml(s, opts);
    const t = s.tailHead;
    return html.replace('</table>\n    <div class="foot">', `<tr class="head"><td>${t.head}</td><td class="p">${t.e} €</td><td class="p">${t.m} €</td></tr></table>\n    <div class="foot">`);
  }
  const s = { ...OFFER_E_P2 };
  const html = offerHtml(s, opts);
  const l = s.leadName;
  const rows = `<tr class="name"><td>${l.name}</td><td></td><td></td></tr>` + l.details.map(d => `<tr class="det"><td>${d}</td><td></td><td></td></tr>`).join('') + '<tr class="sp"><td colspan="3"></td></tr>';
  return html.replace('<table>', '<table>' + rows);
}
