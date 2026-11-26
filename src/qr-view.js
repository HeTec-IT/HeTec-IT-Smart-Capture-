/*
 * HeTec Smart Capture – qr-view.js
 * QR-Code lokal zeichnen (qrcode-generator, MIT; vendor/qrcode). Immer schwarz auf weiß mit Ruhezone –
 * auch im dunklen Modus, damit die Tablet-Kamera zuverlässig scannt.
 */
(function (root) {
  'use strict';
  function draw(canvas, text, cssSize) {
    if (typeof root.qrcode !== 'function') throw new Error('QR-Bibliothek fehlt');
    var qr = root.qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    var n = qr.getModuleCount(), quiet = 4, cells = n + quiet * 2;
    var dpr = Math.max(1, Math.min(3, root.devicePixelRatio || 1));
    var px = Math.max(2, Math.floor(cssSize * dpr / cells)); // ganze Pixel je Modul → scharfe Kanten
    var size = px * cells;
    canvas.width = size; canvas.height = size;
    canvas.style.width = (size / dpr) + 'px'; canvas.style.height = (size / dpr) + 'px';
    var g = canvas.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, size, size);
    g.fillStyle = '#000000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + quiet) * px, (r + quiet) * px, px, px);
    return { modules: n, version: (n - 17) / 4 };
  }
  root.HSCQr = { draw: draw };
})(window);
