/*
 * HeTec Smart Capture – app.js
 * Oberfläche und Ablauf: Screenshot per STRG + V → lokale OCR → Angebot prüfen → QR-Code für Pencil Selling.
 *
 * Datenschutz: Screenshots, OCR-Texte und Angebotsdaten liegen nur im Arbeitsspeicher dieses Tabs.
 * Kein localStorage, keine IndexedDB, keine Cookies, keine Telemetrie. Die Zwischenablage wird nur beim
 * bewussten Einfügen (Paste-Ereignis) bzw. per Klick auf „Aus Zwischenablage einfügen“ gelesen – nie im Hintergrund.
 */
(function () {
  'use strict';
  var CFG = window.HSC_CONFIG, HSC = window.HSC, Offer = window.HSCOffer, Ocr = window.HSCOcr, Qr = window.HSCQr;
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  var eur = function (c) { return c == null ? '' : HSC.centsToText(c) + ' €'; };

  // ---------- Zustand (nur im Arbeitsspeicher) ----------
  var S = {
    pages: [],          // { id, blob, url, w, h, hash, status: 'queued'|'reading'|'ok'|'error', error, analysis, ms }
    queue: [],          // Seiten-IDs, die noch erkannt werden
    job: null,          // laufende Erkennung
    result: null,       // HSCOffer.combine(...)
    offerId: null, rev: 0, lastJson: '',
    qr: null,           // { parts, created, expires, idx }
    view: 'start', seq: 0, theme: 'auto'
  };

  // ---------- Ansichten ----------
  function show(view) {
    S.view = view;
    ['start', 'busy', 'result'].forEach(function (v) { $('view-' + v).hidden = v !== view; });
  }
  var toastT = 0;
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 4200); }
  function startMsg(msg, info) { var m = $('start-msg'); m.textContent = msg || ''; m.hidden = !msg; m.classList.toggle('info', !!info); }

  // ---------- Engine-Status ----------
  function engineState(s) {
    var p = $('engine'), dot = $('status-dot'), st = $('status-text');
    p.classList.remove('ok', 'err'); dot.className = 'dot';
    if (s === 'ready') { p.textContent = 'Texterkennung bereit'; p.classList.add('ok'); dot.classList.add('ok'); st.textContent = 'Bereit zur Erfassung'; }
    else if (s === 'error') { p.textContent = 'Texterkennung nicht verfügbar'; p.classList.add('err'); dot.classList.add('err'); st.textContent = 'Texterkennung konnte nicht geladen werden – Seite neu laden'; }
    else { p.textContent = 'Texterkennung wird geladen …'; dot.classList.add('busy'); st.textContent = 'Bereit zur Erfassung · Texterkennung wird geladen …'; }
  }

  // ---------- Doppelte Seiten: Differenz-Hash (17×16 Graustufen) ----------
  async function imageHash(blob) {
    var bmp = await createImageBitmap(blob);
    try {
      var c = document.createElement('canvas'); c.width = 17; c.height = 16;
      var g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bmp, 0, 0, 17, 16);
      var d = g.getImageData(0, 0, 17, 16).data, bits = [];
      for (var y = 0; y < 16; y++) for (var x = 0; x < 16; x++) {
        var i = (y * 17 + x) * 4, j = i + 4;
        bits.push((d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) > (d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11) ? 1 : 0);
      }
      return { bits: bits, w: bmp.width, h: bmp.height };
    } finally { bmp.close(); }
  }
  function sameImage(a, b) {
    if (!a || !b) return false;
    if (Math.abs(a.w / a.h - b.w / b.h) > 0.03) return false;
    var diff = 0; for (var i = 0; i < a.bits.length; i++) if (a.bits[i] !== b.bits[i]) diff++;
    return diff <= 6;
  }

  // ---------- Einfügen ----------
  function imageFromClipboard(dt) {
    if (!dt) return { image: null, other: false };
    var items = Array.prototype.slice.call(dt.items || []);
    var it = items.filter(function (x) { return x.kind === 'file' && /^image\/(png|jpeg|bmp|webp|gif)$/i.test(x.type); })[0];
    if (it) return { image: it.getAsFile(), other: false };
    return { image: null, other: items.length > 0 };
  }
  document.addEventListener('paste', function (e) {
    var tgt = e.target;
    if (tgt && (tgt.isContentEditable || /^(INPUT|TEXTAREA)$/.test(tgt.tagName))) return;
    var r = imageFromClipboard(e.clipboardData);
    e.preventDefault();
    if (r.image) addImage(r.image);
    else if (r.other) toast('Bitte einen Screenshot einfügen – Texte und andere Inhalte werden nicht verarbeitet.');
    else toast('Die Zwischenablage enthält kein Bild. Screenshot mit Windows + Shift + S erstellen.');
  });
  if (navigator.clipboard && navigator.clipboard.read) {
    $('btn-clip').hidden = false;
    $('btn-clip').addEventListener('click', async function () {
      try {
        var items = await navigator.clipboard.read();
        for (var i = 0; i < items.length; i++) {
          var type = items[i].types.filter(function (t) { return /^image\/(png|jpeg|bmp|webp|gif)$/i.test(t); })[0];
          if (type) { addImage(await items[i].getType(type)); return; }
        }
        toast('Die Zwischenablage enthält kein Bild.');
      } catch (e) { toast('Zugriff auf die Zwischenablage nicht erlaubt – bitte STRG + V drücken.'); }
    });
  }

  // Snipping Tool per Windows-Link starten (statt Windows + Shift + S). Das Bild landet in der Zwischenablage –
  // die App liest sie NICHT selbst, der Mitarbeiter fügt mit STRG + V ein. Neuer Link (Snipping Tool ab 2025),
  // mit Verzögerung der ältere Link (Zeit, um die Windows App nach vorne zu holen). Funktion hängt von Windows/IT-Richtlinie ab.
  function startSnip(delay) {
    var uri = delay > 0 ? 'ms-screenclip:?delayInSeconds=' + Math.min(30, Math.max(1, delay | 0)) : 'ms-screenclip://capture/image?rectangle&user-agent=HeTecSmartCapture';
    var a = document.createElement('a'); a.href = uri; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    $('snip-hint').hidden = false;
    toast(delay > 0 ? 'In ' + delay + ' Sekunden startet das Snipping Tool – jetzt die Windows App nach vorne holen.' : 'Angebotsbereich markieren, dann hier STRG + V drücken.');
    var back = function () { window.removeEventListener('focus', back); var d = $('drop'); if (S.view === 'start') d.focus({ preventScroll: true }); };
    window.addEventListener('focus', back);
  }
  ['btn-snip', 'btn-snip-delay'].forEach(function (id) { $(id).addEventListener('click', function (e) { startSnip(+e.currentTarget.getAttribute('data-delay')); }); });
  document.querySelectorAll('#dlg-add [data-snip]').forEach(function (b) { b.addEventListener('click', function () { $('dlg-add').close(); startSnip(+b.getAttribute('data-snip')); }); });

  async function addImage(blob) {
    startMsg('');
    if (!blob || !blob.size) return;
    if (blob.size > CFG.maxImageBytes) { toast('Bild ist zu groß.'); return; }
    if (S.pages.length >= CFG.maxPages) { toast('Höchstens ' + CFG.maxPages + ' Seiten je Angebot.'); return; }
    var hash;
    try { hash = await imageHash(blob); } catch (e) { toast('Das Bild konnte nicht geöffnet werden.'); return; }
    if (hash.w < 120 || hash.h < 60) { toast('Der Ausschnitt ist zu klein – bitte den ganzen Angebotsbereich markieren.'); return; }
    var dup = S.pages.filter(function (p) { return sameImage(p.hash, hash); })[0];
    if (dup) { toast('Diese Seite wurde bereits erfasst (Seite ' + (S.pages.indexOf(dup) + 1) + ').'); return; }
    var page = { id: ++S.seq, blob: blob, url: URL.createObjectURL(blob), w: hash.w, h: hash.h, hash: hash, status: 'queued' };
    S.pages.push(page);
    S.queue.push(page.id);
    invalidateQr();
    pump();
  }

  // ---------- Verarbeitung (nacheinander, abbrechbar) ----------
  var STEPS = ['take', 'ocr', 'parse', 'check', 'qr'];
  function step(name, state) {
    STEPS.forEach(function (s, i) {
      var li = document.querySelector('#steps li[data-step="' + s + '"]');
      var k = STEPS.indexOf(name);
      li.className = i < k ? 'done' : i === k ? (state || 'active') : '';
    });
  }
  function busyView(page) {
    $('busy-thumb').src = page.url;
    $('busy-title').textContent = S.pages.length > 1 ? 'Seite ' + (S.pages.indexOf(page) + 1) + ' wird verarbeitet' : 'Screenshot wird verarbeitet';
    $('busy-note').hidden = true;
    show('busy');
  }

  var pumping = false;
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (S.queue.length) {
        var page = S.pages.filter(function (p) { return p.id === S.queue[0]; })[0];
        S.queue.shift();
        if (!page) continue;
        await processPage(page);
      }
    } finally { pumping = false; }
    finishView();
  }

  async function processPage(page) {
    var job = Ocr.newJob(); S.job = job;
    page.status = 'reading';
    busyView(page);
    step('take', 'done'); step('ocr');
    if (Ocr.state() !== 'ready') { $('busy-note').textContent = 'Die Texterkennung wird beim ersten Mal geladen – das dauert einige Sekunden.'; $('busy-note').hidden = false; }
    var slow = setTimeout(function () { if (S.job === job) { $('busy-note').textContent = 'Die Erkennung dauert länger als üblich …'; $('busy-note').hidden = false; } }, 8000);
    try {
      var ocr = await Ocr.recognize(page.blob, job);
      clearTimeout(slow);
      if (job.cancelled) return;
      page.ms = ocr.ms;
      step('parse');
      await tick();
      page.analysis = Offer.analyzePage(ocr);
      var dupText = S.pages.filter(function (p) { return p !== page && p.analysis && p.analysis.key && p.analysis.key === page.analysis.key; })[0];
      if (dupText) {
        removePage(page.id, true); recompute();
        if (S.result && S.result.valid) await buildQr(false);
        toast('Diese Seite wurde bereits erfasst (Seite ' + (S.pages.indexOf(dupText) + 1) + ').');
        return;
      }
      page.status = 'ok';
      step('check');
      await tick();
      recompute();
      if (S.result && S.result.valid) { step('qr'); await tick(); await buildQr(false); }
    } catch (e) {
      clearTimeout(slow);
      if (job.cancelled || (e && e.cancelled)) return;
      page.status = 'error';
      page.error = e && e.timeout ? 'Zeitüberschreitung bei der Erkennung' : 'Texterkennung fehlgeschlagen';
      step('ocr', 'fail');
      recompute();
    } finally { if (S.job === job) S.job = null; }
  }
  var tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };

  function cancelProcessing() {
    if (S.job) S.job.cancel();
    S.job = null;
    // laufende und wartende Seiten verwerfen
    var drop = S.pages.filter(function (p) { return p.status === 'reading' || p.status === 'queued'; }).map(function (p) { return p.id; });
    S.queue = [];
    drop.forEach(function (id) { removePage(id, true); });
    recompute();
    if (S.pages.length) { if (S.result && S.result.valid) buildQr(false); finishView(); } else { show('start'); startMsg('Verarbeitung abgebrochen.', true); }
  }

  // ---------- Angebot zusammenführen ----------
  function recompute() {
    var ok = S.pages.filter(function (p) { return p.status === 'ok' && p.analysis; });
    S.result = ok.length ? Offer.combine(ok.map(function (p) { return p.analysis; })) : null;
    if (!S.result || !S.result.valid) invalidateQr();
  }

  // ---------- QR-Code ----------
  var timerT = 0, cycleT = 0;
  function invalidateQr() { S.qr = null; clearInterval(timerT); clearInterval(cycleT); }
  async function buildQr(renewOnly) {
    if (!S.result || !S.result.valid) return;
    var json = JSON.stringify(S.result.offer);
    if (!renewOnly && json !== S.lastJson) { S.rev++; S.lastJson = json; }
    if (!S.rev) S.rev = 1;
    var enc;
    try {
      enc = await HSC.encode(S.result.offer, { id: S.offerId || undefined, rev: S.rev, ttl: CFG.qrTtlSeconds, chunk: CFG.qrChunk });
    } catch (e) {
      invalidateQr();
      S.qrError = e && e.message ? e.message : 'QR-Code konnte nicht erstellt werden.';
      return;
    }
    S.qrError = '';
    S.offerId = enc.id;
    S.qr = { parts: enc.parts, created: enc.created, expires: enc.expires, idx: 0 };
  }
  function drawQr() {
    var q = S.qr, wrap = $('qr-wrap'), cv = $('qr');
    clearInterval(timerT); clearInterval(cycleT);
    if (!q) return;
    var size = Math.max(220, Math.min(wrap.clientWidth || 480, 640) - 8);
    var paint = function () { try { Qr.draw(cv, q.parts[q.idx], size); } catch (e) { S.qrError = 'QR-Code konnte nicht gezeichnet werden.'; } var pp = $('qr-part'); pp.hidden = q.parts.length < 2; pp.textContent = 'Teil ' + (q.idx + 1) + ' von ' + q.parts.length; };
    paint();
    if (q.parts.length > 1) cycleT = setInterval(function () { if (!S.qr || S.qr !== q) return; q.idx = (q.idx + 1) % q.parts.length; paint(); }, CFG.qrCycleMs);
    var total = q.expires - q.created;
    var upd = function () {
      var left = Math.max(0, q.expires - Date.now() / 1000);
      var m = Math.floor(left / 60), s = Math.floor(left % 60);
      var t = $('qr-timer');
      t.textContent = left > 0 ? 'Gültig noch ' + m + ':' + ('0' + s).slice(-2) : 'Abgelaufen';
      t.classList.toggle('low', left < 20);
      $('qr-bar').style.transform = 'scaleX(' + (left / total).toFixed(3) + ')';
      var expired = left <= 0;
      $('qr-cover').hidden = !expired;
      if (expired) { clearInterval(timerT); clearInterval(cycleT); }
    };
    upd();
    timerT = setInterval(upd, 250);
  }

  // ---------- Ergebnisansicht ----------
  var ICONS = {
    tarife: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 18h2v-4H5zm4 0h2V10H9zm4 0h2V7h-2zm4 0h2V4h-2z" fill="currentColor"/></svg>',
    geraete: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="7" y="2.5" width="10" height="19" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M11 18.5h2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    internet: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4.5 11a11 11 0 0 1 15 0M7.5 14.2a6.5 6.5 0 0 1 9 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="18" r="1.4" fill="currentColor"/></svg>',
    zusatz: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };
  var KIND = { tarife: 'MOBILFUNK', geraete: 'HARDWARE', internet: 'INTERNET@HOME', zusatz: 'ZUSATZPRODUKT' };

  function groupSame(list) {
    var out = [];
    list.forEach(function (it) {
      var last = out[out.length - 1];
      var key = JSON.stringify([it.name, it.art, it.e, it.m, it.ak]);
      if (last && last.key === key) last.n++; else out.push({ it: it, n: 1, key: key });
    });
    return out;
  }

  function renderPages() {
    var ul = $('pages'); ul.textContent = '';
    $('page-count').textContent = '(' + S.pages.length + ')';
    var issues = (S.result && S.result.pageIssues) || [];
    var okPages = S.pages.filter(function (p) { return p.status === 'ok'; });
    S.pages.forEach(function (p, i) {
      var li = el('li', 'page');
      var bad = issues.some(function (x) { return okPages[x.index] === p; });
      if (p.status === 'error') li.classList.add('err'); else if (bad) li.classList.add('invalid');
      var img = el('img', 'thumb'); img.src = p.url; img.alt = 'Seite ' + (i + 1);
      li.appendChild(img);
      li.appendChild(el('span', 'pno', String(i + 1)));
      li.appendChild(el('div', 'pstate', p.status === 'ok' ? (bad ? 'Kein Angebot erkannt' : 'Erkannt' + (p.ms ? ' · ' + (p.ms / 1000).toFixed(1).replace('.', ',') + ' s' : '')) : p.status === 'error' ? p.error : p.status === 'reading' ? 'Wird erkannt …' : 'Wartet …'));
      var tools = el('div', 'ptools');
      var b = function (txt, label, fn, dis) { var x = el('button', null, txt); x.type = 'button'; x.title = label; x.setAttribute('aria-label', label + ' (Seite ' + (i + 1) + ')'); x.disabled = !!dis; x.addEventListener('click', fn); tools.appendChild(x); };
      var busy = !!S.job || S.queue.length > 0;
      b('←', 'Nach vorne', function () { movePage(i, -1); }, busy || i === 0);
      b('→', 'Nach hinten', function () { movePage(i, 1); }, busy || i === S.pages.length - 1);
      b('✕', 'Seite entfernen', function () { removePage(p.id); }, busy);
      li.appendChild(tools);
      ul.appendChild(li);
    });
  }

  function renderResult() {
    var r = S.result, valid = !!(r && r.valid);
    renderPages();
    var banner = $('result-banner'); banner.className = 'banner'; banner.textContent = '';
    var bTitle = el('span'), bSub = el('span', 'b-sub');
    var errPages = S.pages.filter(function (p) { return p.status === 'error'; }).length;
    if (errPages) { banner.classList.add('err'); bTitle.textContent = 'Texterkennung fehlgeschlagen'; bSub.textContent = 'Betroffene Seite entfernen und den Screenshot erneut einfügen. Ohne alle Seiten wird kein QR-Code erstellt.'; }
    else if (!valid) { banner.classList.add('err'); bTitle.textContent = 'Kein gültiger o2-Angebotsvorschlag erkannt'; bSub.textContent = r && r.pageIssues.length ? r.pageIssues.map(function (x) { return x.msg; }).join(' · ') : 'Bitte erfassen Sie ausschließlich den Angebotsbereich.'; }
    else if (r.warnings.length) { banner.classList.add('warn'); bTitle.textContent = 'Angebot erkannt – bitte prüfen'; bSub.textContent = 'In Pencil Selling vor der Übernahme kontrollieren.'; }
    else { bTitle.textContent = 'Angebot erfolgreich erkannt'; bSub.textContent = 'Summen stimmen mit den Einzelpreisen überein.'; }
    banner.appendChild(bTitle); banner.appendChild(bSub);

    var o = valid ? r.offer : null;
    var tm = $('t-monat'), te = $('t-einmal');
    [[tm, o && o.monatlich], [te, o && o.einmalig]].forEach(function (x) { x[0].textContent = !o ? '–' : x[1] == null ? 'Nicht erkannt' : eur(x[1]); x[0].classList.toggle('missing', !!o && x[1] == null); });

    var ul = $('products'); ul.textContent = '';
    var n = 0;
    if (o) ['geraete', 'tarife', 'internet', 'zusatz'].forEach(function (k) {
      groupSame(o[k]).forEach(function (g) {
        var it = g.it; n += g.n;
        var li = el('li', 'prod' + (it.unsure ? ' unsure' : ''));
        var ico = el('div', 'ico'); ico.innerHTML = ICONS[k]; li.appendChild(ico);
        var mid = el('div');
        mid.appendChild(el('div', 'kind', KIND[k]));
        var nm = el('div', 'name', it.name);
        if (g.n > 1) nm.appendChild(el('span', 'badge n', g.n + '×'));
        if (it.ak) nm.appendChild(el('span', 'badge', 'Aktionskarte'));
        if (it.unsure) nm.appendChild(el('span', 'badge', 'prüfen'));
        mid.appendChild(nm);
        var det = [it.art].concat(it.details.slice(0, 3)).filter(Boolean).join(' · ');
        if (det) mid.appendChild(el('div', 'det', det));
        li.appendChild(mid);
        var pr = el('div', 'price');
        var line = function (lbl, v) { var d = el('div'); d.appendChild(el('span', 'muted', lbl + ' ')); d.appendChild(el('b', null, v == null ? '–' : eur(v))); pr.appendChild(d); };
        line('mtl.', it.m); line('einm.', it.e);
        if (it.re || it.rm) pr.appendChild(el('div', 'muted small', 'Rabatt ' + [it.re ? eur(it.re) + ' einm.' : '', it.rm ? eur(it.rm) + ' mtl.' : ''].filter(Boolean).join(' / ')));
        li.appendChild(pr);
        ul.appendChild(li);
      });
    });
    if (!n) ul.appendChild(el('li', 'muted', valid ? 'Nur Gesamtkosten erkannt.' : 'Keine Produkte erkannt.'));
    $('prod-count').textContent = n ? '(' + n + ')' : '';

    var wl = $('warnings'); wl.textContent = '';
    var warns = valid ? r.warnings.map(function (w) { return HSC.WARN[w]; }) : [];
    if (valid && o.priceChanges.length) o.priceChanges.forEach(function (p) { warns.push('Preisänderung ab Monat ' + p.month + ': ' + eur(p.m) + ' monatlich (Hinweis, nicht in der Summe)'); });
    if (S.qrError) warns.push(S.qrError);
    warns.forEach(function (w) { wl.appendChild(el('li', null, w)); });
    $('warn-card').hidden = !warns.length;

    var hasQr = valid && !!S.qr && !errPages;
    $('qr-card').hidden = !hasQr;
    $('invalid-card').hidden = hasQr || (valid && !S.qrError && !errPages);
    if (!valid || errPages) $('invalid-text').textContent = errPages ? 'Die Texterkennung ist fehlgeschlagen. Bitte die Seite entfernen und den Screenshot erneut einfügen.' : 'Kein gültiger o2-Angebotsvorschlag erkannt. Bitte erfassen Sie ausschließlich den Angebotsbereich.';
    else if (S.qrError) $('invalid-text').textContent = S.qrError;
    $('btn-review').disabled = !valid;
    $('btn-renew').disabled = !valid || !!S.qrError || !!errPages;
    if (hasQr) requestAnimationFrame(drawQr);
  }

  function finishView() {
    if (S.queue.length || S.job) return;
    if (!S.pages.length) { show('start'); return; }
    show('result');
    renderResult();
  }

  // ---------- Seiten bearbeiten ----------
  function removePage(id, quiet) {
    var i = S.pages.findIndex(function (p) { return p.id === id; });
    if (i < 0) return;
    var p = S.pages[i];
    try { URL.revokeObjectURL(p.url); } catch (e) {}
    p.blob = null; p.analysis = null;
    S.pages.splice(i, 1);
    S.queue = S.queue.filter(function (q) { return q !== id; });
    if (quiet) return;
    invalidateQr(); recompute();
    if (!S.pages.length) { resetAll(); return; }
    if (S.result && S.result.valid) buildQr(false).then(finishView); else finishView();
  }
  function movePage(i, d) {
    var j = i + d;
    if (j < 0 || j >= S.pages.length) return;
    var t = S.pages[i]; S.pages[i] = S.pages[j]; S.pages[j] = t;
    invalidateQr(); recompute();
    if (S.result && S.result.valid) buildQr(false).then(finishView); else finishView();
  }

  // Alles verwerfen (Neues Angebot, Abbruch, Verlassen)
  function resetAll() {
    if (S.job) S.job.cancel();
    S.pages.forEach(function (p) { try { URL.revokeObjectURL(p.url); } catch (e) {} p.blob = null; p.analysis = null; });
    S.pages = []; S.queue = []; S.job = null; S.result = null; S.offerId = null; S.rev = 0; S.lastJson = ''; S.qrError = '';
    invalidateQr();
    var cv = $('qr'); cv.width = cv.height = 0;
    $('busy-thumb').removeAttribute('src');
    $('snip-hint').hidden = true;
    startMsg('');
    show('start');
    $('drop').focus({ preventScroll: true });
  }

  // ---------- Daten überprüfen ----------
  function openReview() {
    var r = S.result; if (!r || !r.valid) return;
    var o = r.offer, body = $('review-body'); body.textContent = '';
    var tbl = el('table', 'rtable'), thead = el('thead'), hr = el('tr');
    ['Bereich', 'Bezeichnung', 'Vertragsart', 'Einmalig', 'Monatlich', 'Rabatt'].forEach(function (h, i) { var th = el('th', i >= 3 ? 'num' : null, h); hr.appendChild(th); });
    thead.appendChild(hr); tbl.appendChild(thead);
    var tb = el('tbody');
    ['geraete', 'tarife', 'internet', 'zusatz'].forEach(function (k) {
      o[k].forEach(function (it) {
        var tr = el('tr');
        tr.appendChild(el('td', null, KIND[k]));
        var nm = el('td'); nm.appendChild(el('div', null, it.name + (it.ak ? ' (Aktionskarte)' : '') + (it.unsure ? ' – unsicher' : '')));
        if (it.details.length) nm.appendChild(el('div', 'muted small', it.details.join(' · ')));
        tr.appendChild(nm);
        tr.appendChild(el('td', null, it.art || ''));
        tr.appendChild(el('td', 'num', it.e == null ? '–' : eur(it.e)));
        tr.appendChild(el('td', 'num', it.m == null ? '–' : eur(it.m)));
        tr.appendChild(el('td', 'num', [it.re ? eur(it.re) : '', it.rm ? eur(it.rm) + ' mtl.' : ''].filter(Boolean).join(' / ') + (it.rbBad ? ' (unlesbar)' : '')));
        tb.appendChild(tr);
      });
    });
    var c = r.check;
    var sumRow = function (lbl, val, chk) {
      var tr = el('tr', 'sum');
      tr.appendChild(el('td', null, lbl)); tr.appendChild(el('td'));
      var st = el('td'); if (chk) st.appendChild(el('span', chk.ok ? 'ok-t' : 'bad-t', chk.ok ? '✓ stimmt mit Einzelpreisen' : '⚠ Einzelpreise ergeben ' + chk.calc.map(function (x) { return eur(x); }).join(' bzw. '))); else if (val != null) st.appendChild(el('span', 'muted', 'nicht prüfbar'));
      tr.appendChild(st);
      tr.appendChild(el('td', 'num', lbl.indexOf('Einmal') === 0 ? (val == null ? 'nicht erkannt' : eur(val)) : ''));
      tr.appendChild(el('td', 'num', lbl.indexOf('Monat') === 0 ? (val == null ? 'nicht erkannt' : eur(val)) : ''));
      tr.appendChild(el('td'));
      tb.appendChild(tr);
    };
    sumRow('Einmalige Gesamtkosten', o.einmalig, c && c.e);
    sumRow('Monatliche Gesamtkosten', o.monatlich, c && c.m);
    tbl.appendChild(tb); body.appendChild(tbl);
    var info = el('p', 'muted small', 'Seiten: ' + o.pages + ' · Erkennungsqualität: ' + o.quality.score + ' von 100' + (S.qr ? ' · Angebots-ID ' + S.offerId + ' · Version ' + S.rev + ' · ' + S.qr.parts.length + ' QR-Code' + (S.qr.parts.length > 1 ? 's' : '') : ''));
    body.appendChild(info);
    body.appendChild(el('p', 'muted small', 'Übertragen werden ausschließlich die angezeigten Produkt- und Preisangaben. Keine Kundendaten, keine Bilder, keine OCR-Rohtexte.'));
    $('dlg-review').showModal();
  }

  // ---------- Bedienelemente ----------
  $('btn-cancel').addEventListener('click', cancelProcessing);
  $('btn-new').addEventListener('click', resetAll);
  $('btn-add').addEventListener('click', function () { $('dlg-add').showModal(); });
  $('btn-review').addEventListener('click', openReview);
  var renew = async function () { if (!S.result || !S.result.valid) return; await buildQr(true); renderResult(); toast('Neuer QR-Code erstellt – gültig für ' + Math.round(CFG.qrTtlSeconds / 60) + ' Minuten.'); };
  $('btn-renew').addEventListener('click', renew);
  $('btn-renew-cover').addEventListener('click', renew);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && S.view === 'busy') { e.preventDefault(); cancelProcessing(); }
  });
  var drop = $('drop');
  drop.addEventListener('focus', function () { drop.classList.add('armed'); });
  drop.addEventListener('blur', function () { drop.classList.remove('armed'); });
  // Größe des QR-Codes an das Fenster anpassen
  var rz = 0;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (S.view === 'result' && S.qr) drawQr(); }, 150); });

  // Darstellung: automatisch → hell → dunkel (nur für diese Sitzung, nichts wird gespeichert)
  var THEMES = [['auto', 'automatisch'], ['light', 'hell'], ['dark', 'dunkel']];
  $('btn-theme').addEventListener('click', function () {
    var i = (THEMES.findIndex(function (t) { return t[0] === S.theme; }) + 1) % THEMES.length;
    S.theme = THEMES[i][0];
    document.documentElement.setAttribute('data-theme', S.theme);
    $('btn-theme').setAttribute('aria-label', 'Darstellung: ' + THEMES[i][1]); $('btn-theme').title = 'Darstellung: ' + THEMES[i][1];
  });

  // Beim Verlassen alle Angebotsdaten verwerfen
  window.addEventListener('pagehide', function () { resetAll(); });

  $('ver').textContent = 'Version ' + CFG.version;
  Ocr.onState(engineState);
  engineState('loading');
  Ocr.warm();   // OCR-Engine schon beim Öffnen laden

  // Optionaler Service Worker: nur für Offline-Betrieb der statischen App-Dateien (keine Angebotsdaten)
  var secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {});

  // Für automatisierte Tests: lesender Zugriff auf den Zustand (keine Kundendaten nach außen)
  window.__HSC_APP = { state: function () { return S; }, reset: resetAll };
  show('start');
})();
