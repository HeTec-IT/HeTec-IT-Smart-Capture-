/*
 * HeTec Smart Capture – ocr-engine.js
 * Lokale Texterkennung mit Tesseract.js (WebAssembly) in einem eigenen Web Worker.
 * - Engine wird beim Öffnen der App geladen und wiederverwendet (ein Worker).
 * - Jede Erkennung ist abbrechbar und hat ein Zeitlimit; ein hängender Worker wird beendet und neu aufgebaut.
 * - Alle Dateien von der eigenen Adresse (vendor/tesseract). Keine Bilder verlassen den Browser.
 */
(function (root) {
  'use strict';
  var CFG = root.HSC_CONFIG;
  var worker = null, workerP = null, gen = 0, state = 'idle'; // idle | loading | ready | error
  var listeners = [];

  function setState(s) { state = s; listeners.forEach(function (fn) { try { fn(s); } catch (e) {} }); }
  function withTimeout(p, ms, tag) {
    var t;
    return Promise.race([p, new Promise(function (_, rej) { t = setTimeout(function () { rej(Object.assign(new Error(tag), { timeout: true })); }, ms); })])
      .then(function (v) { clearTimeout(t); return v; }, function (e) { clearTimeout(t); throw e; });
  }
  function loadScript(src) {
    if (root.Tesseract) return Promise.resolve();
    return new Promise(function (ok, no) {
      if (new URL(src).origin !== location.origin) { no(new Error('Nur eigene Adresse erlaubt')); return; }
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { ok(); };
      s.onerror = function () { s.remove(); no(new Error('Texterkennung konnte nicht geladen werden')); };
      document.head.appendChild(s);
    });
  }
  function kill() {
    gen++;
    var w = worker; worker = null; workerP = null;
    if (w) { try { var p = w.terminate(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  }
  function getWorker() {
    if (worker) return Promise.resolve(worker);
    if (!workerP) {
      var my = gen;
      setState('loading');
      workerP = loadScript(CFG.tesseract.script).then(function () {
        return root.Tesseract.createWorker('deu', 1, CFG.tesseract.options);
      }).then(function (w) {
        return w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }).then(function () { return w; });
      }).then(function (w) {
        if (my !== gen) { try { w.terminate(); } catch (e) {} throw new Error('verworfen'); }
        worker = w; workerP = null; setState('ready'); return w;
      }, function (e) {
        if (my === gen) { workerP = null; setState('error'); }
        throw e;
      });
    }
    return withTimeout(workerP, CFG.ocrInitTimeoutMs, 'init-timeout');
  }

  // Screenshot dekodieren und für die Erkennung vorbereiten. Nur Hochskalieren kleiner Bilder – keine Filter.
  async function prepare(blob) {
    var bmp = await createImageBitmap(blob);
    try {
      var w = bmp.width, h = bmp.height;
      if (!w || !h) throw new Error('Leeres Bild');
      var f = Math.max(1, Math.min(2, CFG.ocrTargetWidth / w));
      if (w * h * f * f > CFG.ocrMaxPixels) f = Math.max(Math.sqrt(CFG.ocrMaxPixels / (w * h)), 0.25);
      var c = document.createElement('canvas');
      c.width = Math.round(w * f); c.height = Math.round(h * f);
      var g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      return { canvas: c, w: w, h: h, scale: f };
    } finally { bmp.close(); }
  }

  function wordsOf(data) {
    var out = [], ln = 0;
    ((data && data.blocks) || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) {
      ln++;
      (l.words || []).forEach(function (w) { var t = String(w.text || '').trim(), bb = w.bbox; if (t && bb) out.push({ t: t, x0: bb.x0, y0: bb.y0, x1: bb.x1, y1: bb.y1, ln: ln }); });
    }); }); });
    return out;
  }

  /**
   * Text einer Screenshot-Seite erkennen.
   * job: { cancelled, onCancel(fn) } – siehe newJob(). Rückgabe: { text, words, ms, w, h }
   */
  async function recognize(blob, job) {
    var t0 = performance.now();
    var cancelP = new Promise(function (_, rej) { job.onCancel(function () { rej(Object.assign(new Error('abgebrochen'), { cancelled: true })); }); });
    cancelP.catch(function () {});
    var race = function (p) { return Promise.race([p, cancelP]); };
    var prep = await race(prepare(blob));
    try {
      var w = await race(getWorker());
      var r;
      try {
        r = await race(withTimeout(w.recognize(prep.canvas, {}, { text: true, blocks: true }), CFG.ocrTimeoutMs, 'ocr-timeout'));
      } catch (e) {
        kill(); // abgebrochen oder Zeitlimit: Worker beenden, beim nächsten Mal neu aufbauen
        warm();
        throw e;
      }
      var data = (r && r.data) || {};
      return { text: data.text || '', words: wordsOf(data), ms: Math.round(performance.now() - t0), w: prep.w, h: prep.h };
    } finally { prep.canvas.width = prep.canvas.height = 0; }
  }

  function newJob() {
    var fns = [];
    var job = { cancelled: false, onCancel: function (fn) { if (job.cancelled) fn(); else fns.push(fn); }, cancel: function () { if (job.cancelled) return; job.cancelled = true; fns.splice(0).forEach(function (f) { try { f(); } catch (e) {} }); } };
    return job;
  }

  function warm() { return getWorker().then(function () { return true; }, function () { return false; }); }

  root.HSCOcr = {
    warm: warm, recognize: recognize, newJob: newJob, reset: kill,
    state: function () { return state; },
    onState: function (fn) { listeners.push(fn); }
  };
})(window);
