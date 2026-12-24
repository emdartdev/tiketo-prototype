/* Ticket extractor: turns a file into plain text, inside the browser. Nothing is sent anywhere.
   PDF.js and Tesseract.js travel with the site and load only when a file needs them. */
window.TicketFiles = (function () {
  'use strict';
  const base = new URL('.', document.currentScript.src).href, lib = base + '../vendor/';
  const LIMIT = 20 * 1024 * 1024, PAGES = 10, loaded = {};
  const fail = (code) => Object.assign(new Error(code), { code });
  const script = (src) => loaded[src] || (loaded[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete loaded[src]; no(fail('library')); }; document.head.append(s); }));

  /* Words with a place on the page become lines, with columns kept apart by spaces. */
  function layout(words) {
    const w = words.filter((x) => x.s.trim()); if (!w.length) return '';
    const unit = w.map((x) => x.w / x.s.length).sort((a, b) => a - b)[w.length >> 1] || 5, rows = [];
    w.sort((a, b) => a.y - b.y).forEach((x) => { const r = rows.slice(-6).find((o) => Math.abs(o.y - x.y) < Math.min(o.h, x.h) * 0.55); if (r) r.list.push(x); else rows.push({ y: x.y, h: x.h, list: [x] }); });
    const left = Math.min(...w.map((x) => x.x));
    return rows.map((r) => { let line = '', end = null; r.list.sort((a, b) => a.x - b.x).forEach((x) => { const gap = end === null ? 9 : (x.x - end) / unit; if (end === null || gap > 1.6) line = line.padEnd(Math.max(line.length + (end === null ? 0 : 2), Math.min(300, Math.round((x.x - left) / unit)))); else if (gap > 0.25) line += ' '; line += x.s.trim(); end = x.x + x.w; }); return line; }).join('\n');
  }

  async function photo(source, on) {
    if (location.protocol === 'file:') throw fail('photoOffline');
    on.step('load'); await script(lib + 'tesseract/tesseract.min.js');
    let worker; const stop = new Promise((_, no) => { on.stop(() => { no(fail('cancel')); if (worker) worker.terminate(); }); });
    stop.catch(() => {});
    const work = (async () => {
      worker = await window.Tesseract.createWorker('eng', 1, { workerPath: lib + 'tesseract/worker.min.js', corePath: lib + 'tesseract/tesseract-core-simd-lstm.wasm.js', langPath: lib + 'tesseract', workerBlobURL: false, logger: (m) => { if (m.status === 'recognizing text') on.step('photo', Math.round(m.progress * 100)); } });
      await worker.setParameters({ preserve_interword_spaces: '1' });
      const r = await worker.recognize(source); await worker.terminate();
      return layout((r.data.words || []).filter((x) => /[A-Za-z0-9]/.test(x.text)).map((x) => ({ s: x.text, x: x.bbox.x0, w: x.bbox.x1 - x.bbox.x0, y: (x.bbox.y0 + x.bbox.y1) / 2, h: x.bbox.y1 - x.bbox.y0 })));
    })();
    try { return await Promise.race([work, stop]); } catch (e) { throw e && e.code ? e : fail('photoFail'); }
  }
  async function picture(file) {
    let b; try { b = await createImageBitmap(file); } catch (e) { throw fail('badPhoto'); }
    const k = Math.min(3, Math.max(b.width < 1500 ? 1500 / b.width : 1, 0)) * (Math.max(b.width, b.height) > 3000 ? 3000 / Math.max(b.width, b.height) : 1);
    const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data; let sum = 0;
    for (let i = 0; i < p.length; i += 4) { const v = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; p[i] = p[i + 1] = p[i + 2] = v; sum += v; }
    if (sum / (p.length / 4) < 110) for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 255 - p[i];
    g.putImageData(d, 0, 0); return c;
  }
  async function pdf(file, on) {
    on.step('open'); await script(lib + 'pdfjs/pdf.min.js');
    const lib_ = window.pdfjsLib; lib_.GlobalWorkerOptions.workerSrc = lib + 'pdfjs/pdf.worker.min.js';
    let stopped = false; const task = lib_.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: false });
    on.stop(() => { stopped = true; task.destroy(); });
    task.onPassword = (use, why) => on.password(use, why === lib_.PasswordResponses.INCORRECT_PASSWORD);
    let doc; try { doc = await task.promise; } catch (e) { throw fail(stopped ? 'cancel' : 'badPdf'); }
    try {
      const out = [], n = Math.min(doc.numPages, PAGES);
      for (let i = 1; i <= n; i++) {
        if (stopped) throw fail('cancel'); on.step('page', i, n); const page = await doc.getPage(i), t = await page.getTextContent();
        out.push(layout(t.items.filter((x) => x.str).map((x) => ({ s: x.str, x: x.transform[4], w: x.width || 1, y: -x.transform[5], h: Math.abs(x.transform[3]) || x.height || 8 }))));
      }
      const text = out.join('\n'); if (text.replace(/\s/g, '').length > 30) return text;
      /* A scan has no text inside, so read its first page as a photo. */
      const page = await doc.getPage(1), v = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: 1800 / v.width }), c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: view }).promise; return await photo(c, on);
    } catch (e) { throw stopped ? fail('cancel') : e.code ? e : fail('badPdf'); } finally { task.destroy(); }
  }
  async function read(file, on) {
    if (file.size > LIMIT) throw fail('tooBig'); if (!file.size) throw fail('nothing');
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer()), start = String.fromCharCode(...head);
    if (start.includes('%PDF-')) return pdf(file, on);
    if (/^image\//.test(file.type) || /^\u0089PNG|^\u00ff\u00d8\u00ff|^RIFF....WEBP/.test(start)) { if (location.protocol === 'file:') throw fail('photoOffline'); on.step('open'); return photo(await picture(file), on); }
    if (/^text\//.test(file.type) || /\.(txt|eml)$/i.test(file.name)) return file.text();
    throw fail('wrongType');
  }
  return { read, layout };
})();
