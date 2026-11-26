/*
 * HeTec Smart Capture – offer-builder.js
 * OCR-Ergebnis einer oder mehrerer Seiten → geprüftes, strukturiertes Angebot (Allowlist, Integer-Cent) für das HSC-Protokoll.
 *
 * Nutzt den Angebotsparser aus Pencil Selling (lib/smart-scan/parser.js, unverändert übernommen):
 *   psO2Parse (Zeilen), psO2WordsToText (Spaltenzuordnung über OCR-Koordinaten), psO2Check (Summenprüfung inkl. Rabatte).
 * Reine Logik, kein DOM, kein Netzwerk, kein Speichern. Läuft im Browser (window.HSCOffer) und in Node-Tests (vm).
 */
(function (root) {
  'use strict';
  var HSC = root.HSC;

  // ---------- Hilfen ----------
  var AMT = /(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?!\d)/g;
  var cents = function (v) { var c = psO2Cents(v); return c == null ? null : c; };
  var norm = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, ''); };
  var count = function (re, s) { var m = String(s || '').match(re); return m ? m.length : 0; };
  var NOISE_ALL = /^\W*Seite\s*\d+\s*v[o0]n\s*\d+\W*$/i;
  var NOISE_FOLLOW = /^\W*(?:Artikel\W+einmalig\W+monatlich|einmalig\W+monatlich)\W*$/i;
  // Zusatzprodukte (o2 TV, Schutz, Versicherungen, Streaming-Optionen) – nur übernehmen, wenn ein Preis in derselben Zeile steht
  var ZUSATZ_RE = /\b(?:[O0]2\s?TV\b|TV\s?(?:S|M|L|XL|Plus|Basic|Premium)\b|Online[- ]?Schutz|Handy[- ]?Versicherung|Ger[äa]te[- ]?Versicherung|Versicherung|my\s?Protect|Sicherheitspaket|Netflix|Disney\s?\+|DAZN|WOW\b|RTL\s?\+)/i;
  var AB_MONAT = /Ab\s*dem\s*(\d{1,2})\.?\s*Monat\w*\s*:?\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})/gi;

  // ---------- Prüfung: ist das ein o2-Angebotsvorschlag? ----------
  function signals(text) {
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var kinds = {}, names = 0, details = 0;
    lines.forEach(function (l) {
      var k = psO2HeadKind(l); if (k) kinds[k] = 1;
      if (PS_O2_NAME.tarife.test(l) || PS_O2_NAME.internet.test(l)) names++;
      if (/Datenvolumen|MBit\/?s|Roaming|Flatrate|My\s?Handy|Router|Allnet|International Voice/i.test(l)) details++;
    });
    var t = lines.join('\n');
    var s = {
      heads: Object.keys(kinds).length, names: names, details: details,
      costs: count(/(?:Einmalige|Monatliche)\s*Kosten/gi, t),
      colHdr: /einmalig/i.test(t) && /monatlich/i.test(t) ? 1 : 0,
      amounts: count(AMT, t),
      offerWord: /Vorschlag|Angebot/i.test(t) ? 1 : 0
    };
    s.score = (s.heads ? 3 : 0) + (s.heads > 1 ? 1 : 0) + (s.names ? 3 : 0) + (s.costs ? 2 : 0) + (s.costs > 1 ? 1 : 0) +
      s.colHdr + (s.amounts >= 2 ? 1 : 0) + (s.amounts >= 4 ? 1 : 0) + s.offerWord + (s.details ? 1 : 0);
    // Erste/eigenständige Seite: klare Angebotsstruktur + Preise. Ein o2-Logo allein zählt nichts.
    s.strong = s.score >= 6 && s.amounts >= 2 && (s.heads > 0 || s.names > 0 || s.costs > 0);
    // Folgeseite (nur im Kontext einer gültigen Seite): Tarif-/Produktinformationen oder Preise
    s.weak = s.names > 0 || s.heads > 0 || s.details > 0 || s.costs > 0 || (s.amounts >= 1 && s.score >= 2);
    return s;
  }

  /** Eine Seite auswerten. ocr: { text, words: [{t,x0,y0,x1,y1,ln}] } */
  function analyzePage(ocr) {
    var text = String((ocr && ocr.text) || '');
    var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var pos = '';
    try { pos = psO2WordsToText((ocr && ocr.words) || [], false) || ''; } catch (e) { pos = ''; }
    var posLines = pos.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var pg = /Seite\s*(\d{1,2})\s*v[o0]n\s*(\d{1,2})/i.exec(text);
    return {
      lines: lines, posLines: posLines, signals: signals(text),
      pageNo: pg ? +pg[1] : null, pageOf: pg ? +pg[2] : null,
      key: norm(lines.join(' ')).slice(0, 4000)
    };
  }

  // Überschneidung: letzte k Zeilen von A = erste k Zeilen von B (Screenshots eines gescrollten Vorschlags)
  function overlap(a, b) {
    for (var k = Math.min(a.length, b.length, 14); k >= 2; k--) {
      var ok = true, len = 0;
      for (var i = 0; i < k && ok; i++) { var x = norm(a[a.length - k + i]), y = norm(b[i]); ok = x === y && x.length > 0; len += x.length; }
      if (ok && len >= 20) return k;
    }
    return 0;
  }

  function joinPages(pages, field, cutOverlap) {
    var out = [], ov = 0;
    pages.forEach(function (p, i) {
      var ls = (p[field] && p[field].length ? p[field] : p.lines).filter(function (l) { return !NOISE_ALL.test(l) && !(i > 0 && NOISE_FOLLOW.test(l)); });
      if (i > 0 && cutOverlap) { var k = overlap(out, ls); if (k) { ls = ls.slice(k); ov += k; } }
      out = out.concat(ls);
    });
    return { text: out.join('\n'), overlap: ov };
  }

  function verifiedLevel(r) {
    var c = psO2Check(r);
    if (!c) return 0;
    return (c.e && c.e.ok ? 1 : 0) + (c.m && c.m.ok ? 1 : 0);
  }

  function cleanName(kind, it) {
    var n = kind === 'geraete' ? psO2Pretty(it.name) : String(it.name || '');
    n = n.replace(/^[0O][2z]\s+/, 'O2 ').replace(/\b([SMLX]{1,2})\.(\s|$)/, '$1$2').replace(/\s+/g, ' ').trim();
    return n.slice(0, HSC.LIMITS.name);
  }
  function artOf(a) {
    a = String(a || '').trim();
    if (!a) return '';
    var hit = HSC.ARTEN.filter(function (x) { return norm(x) === norm(a); })[0];
    return hit || '';
  }

  /**
   * Seiten (in Reihenfolge) zu einem Angebot zusammenführen und prüfen.
   * Rückgabe: { valid, reason, pageIssues, offer, warnings, check, info }
   *   offer = lesbares Angebot für HSC.encode (ohne id/created/expires), nur zulässige Felder.
   */
  function combine(pages) {
    pages = pages || [];
    var res = { valid: false, reason: '', pageIssues: [], offer: null, warnings: [], check: null, info: {} };
    if (!pages.length) { res.reason = 'Noch keine Seite erfasst.'; return res; }
    var anyStrong = pages.some(function (p) { return p.signals.strong; });
    pages.forEach(function (p, i) { if (!(p.signals.strong || (anyStrong && p.signals.weak))) res.pageIssues.push({ index: i, msg: 'Seite ' + (i + 1) + ': kein gültiger o2-Angebotsvorschlag' }); });
    if (!anyStrong || res.pageIssues.length) { res.reason = 'Kein gültiger o2-Angebotsvorschlag erkannt. Bitte erfassen Sie ausschließlich den Angebotsbereich.'; return res; }

    // Varianten: Zeilentext / Spaltentext (Koordinaten), jeweils mit und ohne Entfernen von Überschneidungen
    var variants = [];
    ['posLines', 'lines'].forEach(function (field) {
      [true, false].forEach(function (cut) {
        var j = joinPages(pages, field, cut);
        if (!cut && !variants.some(function (v) { return v.field === field && v.overlap; })) return; // ohne Überschneidung identisch
        var r = psO2Parse(j.text);
        variants.push({ field: field, cut: cut, overlap: j.overlap, text: j.text, r: r, lvl: verifiedLevel(r), score: psO2Score(r) });
      });
    });
    variants.sort(function (a, b) { return b.lvl - a.lvl || b.score - a.score || (a.field === 'posLines' ? -1 : 1); });
    var best = variants[0], r = best.r, warn = {};
    var raw = joinPages(pages, 'lines', false).text;
    res.info = { variant: best.field + (best.cut && best.overlap ? '+overlap' : ''), overlap: best.cut ? best.overlap : 0 };
    if (best.cut && best.overlap && best.lvl < 2) warn.OVERLAP = 1;

    // Summen absichern (Zeilenversatz / unplausible Monatssumme / einzelne verlesene Ziffer) – lieber leer als falsch
    if (psO2SuspectTotals(r)) r.monatlich = '';
    if (!psO2TotalsPlausible(r, [r])) { r.einmalig = ''; r.monatlich = ''; }
    psO2TotalsDigitSlip(r).forEach(function (f) { r[f] = ''; });

    // Zusatzprodukte mit Preis in der Zeile
    var zusatz = [], zKeys = {};
    best.text.split('\n').forEach(function (l) {
      if (!ZUSATZ_RE.test(l) || PS_O2_NAME.tarife.test(l)) return;
      var cols = psO2Cols(l);
      if (!cols) return;
      var name = l.replace(AMT, ' ').replace(/[€–—|*]/g, ' ').replace(/\s+-\s*$/, '').replace(/\s+/g, ' ').trim();
      if (name.length < 3 || zKeys[norm(name)]) return;
      zKeys[norm(name)] = 1;
      zusatz.push({ name: name.slice(0, HSC.LIMITS.name), art: '', details: [], e: cents(cols[0]), m: cents(cols[1]), re: 0, rm: 0, ak: false, rbBad: false, unsure: true });
    });
    if (zusatz.length) warn.ZUSATZ = 1;

    var pii = 0;
    var conv = function (kind) {
      return (r[kind] || []).map(function (it) {
        var name = cleanName(kind, it);
        if (HSC.personalData(name)) { pii++; return null; }
        var art = artOf(it.art);
        var det = (it.details || []).map(function (d) { return String(d).replace(/\s+/g, ' ').trim().slice(0, HSC.LIMITS.detail); })
          .filter(function (d) { if (!d || norm(d) === norm(art) || norm(d) === norm(name)) return false; if (HSC.personalData(d)) { pii++; return false; } return !(zusatz.length && (zKeys[norm(d)] || ZUSATZ_RE.test(d))); })
          .slice(0, HSC.LIMITS.details);
        var am = it.am || [null, null], rb = it.rb || { e: 0, m: 0, bad: false };
        var o = {
          name: name, art: art, details: det, e: cents(am[0]), m: cents(am[1]),
          re: Math.min(0, rb.e || 0), rm: Math.min(0, rb.m || 0), rbBad: !!rb.bad,
          ak: kind === 'tarife' && /Aktions-?\s?karte/i.test([name, it.art].concat(it.details || []).join(' ')),
          unsure: psO2ItemQ(kind, it) < 0.8,
          _idx: it.idx
        };
        return o;
      }).filter(Boolean);
    };
    var tarife = conv('tarife'), geraete = conv('geraete'), internet = conv('internet');
    if (pii) warn.PII = 1;
    // Gerät gehört zum Tarif darüber (gleiches Verfahren wie der Foto-Import in Pencil Selling)
    geraete.forEach(function (g) { g.t = Math.min(tarife.length, tarife.filter(function (t) { return t._idx < g._idx; }).length); });
    var cut = function (a, k) { if (a.length > HSC.LIMITS[k]) { warn.UNSURE = 1; return a.slice(0, HSC.LIMITS[k]); } return a; };
    tarife = cut(tarife, 'tarife'); geraete = cut(geraete, 'geraete'); internet = cut(internet, 'internet'); zusatz = cut(zusatz, 'zusatz');
    geraete.forEach(function (g) { if (g.t > tarife.length) g.t = tarife.length; });
    [tarife, geraete, internet].forEach(function (a) { a.forEach(function (x) { delete x._idx; }); });

    var einmalig = cents(r.einmalig), monatlich = cents(r.monatlich);
    if (einmalig == null) warn.MISS_E = 1;
    if (monatlich == null) warn.MISS_M = 1;

    // Preisänderungen nach Ablauf einer Aktion ("*Ab dem 25. Monat: 84,98 €") – nur Hinweis, nie Summe
    var pcs = [], m;
    AB_MONAT.lastIndex = 0;
    while ((m = AB_MONAT.exec(raw)) && pcs.length < HSC.LIMITS.priceChanges) {
      var mo = +m[1], v = cents(m[2]);
      if (mo >= 2 && mo <= 60 && v != null && !pcs.some(function (x) { return x.month === mo && x.m === v; })) pcs.push({ month: mo, m: v });
    }

    // Kostenprüfung: Einzelpreise (+ Rabatte, + Zusatzprodukte) gegen ausgewiesene Gesamtkosten
    var chkIn = { tarife: r.tarife, geraete: (r.geraete || []).concat(zusatz.map(function (z) { return { name: z.name, am: [z.e == null ? null : psO2Fmt(z.e), z.m == null ? null : psO2Fmt(z.m)], rb: { e: 0, m: 0, bad: false } }; })), internet: r.internet, einmalig: r.einmalig, monatlich: r.monatlich };
    var c = psO2Check(chkIn);
    res.check = c;
    if (c) {
      if (c.e && !c.e.ok) warn.SUM_E = 1;
      if (c.m && !c.m.ok) warn.SUM_M = 1;
    } else if (einmalig != null || monatlich != null) warn.NOCHECK = 1;
    var all = tarife.concat(geraete, internet);
    var miss = tarife.some(function (x) { return x.m == null; }) || internet.some(function (x) { return x.m == null; }) || geraete.some(function (x) { return x.e == null && x.m == null; });
    if (miss) warn.PRICE = 1;
    if (all.some(function (x) { return x.unsure; })) warn.UNSURE = 1;
    var declared = Math.max.apply(null, [0].concat(pages.map(function (p) { return p.pageOf || 0; })));
    var seenNo = pages.map(function (p) { return p.pageNo; }).filter(Boolean);
    if (declared && (pages.length < declared || seenNo.length && seenNo.length < declared && seenNo.length === pages.length)) warn.PAGES = 1;

    if (!all.length && einmalig == null && monatlich == null) { res.reason = 'Kein gültiger o2-Angebotsvorschlag erkannt. Bitte erfassen Sie ausschließlich den Angebotsbereich.'; return res; }

    var order = ['SUM_E', 'SUM_M', 'MISS_E', 'MISS_M', 'PRICE', 'NOCHECK', 'PAGES', 'OVERLAP', 'ZUSATZ', 'PII', 'UNSURE'];
    res.warnings = order.filter(function (k) { return warn[k]; });
    var pen = { SUM_E: 25, SUM_M: 25, MISS_E: 20, MISS_M: 20, PRICE: 10, NOCHECK: 10, PAGES: 15, OVERLAP: 10, ZUSATZ: 5, PII: 5, UNSURE: 5 };
    var score = 100 - res.warnings.reduce(function (s, k) { return s + pen[k]; }, 0) - 3 * all.filter(function (x) { return x.unsure; }).length;
    res.offer = {
      pages: Math.min(pages.length, HSC.LIMITS.pages),
      quality: { score: Math.max(0, Math.min(100, score)), warnings: res.warnings.slice() },
      tarife: tarife, geraete: geraete, internet: internet, zusatz: zusatz,
      einmalig: einmalig, monatlich: monatlich, priceChanges: pcs
    };
    res.valid = true;
    return res;
  }

  root.HSCOffer = { signals: signals, analyzePage: analyzePage, combine: combine, overlap: overlap };
})(typeof window !== 'undefined' ? window : globalThis);
