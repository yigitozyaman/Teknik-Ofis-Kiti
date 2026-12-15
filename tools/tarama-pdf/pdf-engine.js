window.OfisKit = window.OfisKit || {};

window.OfisKit.TaramaPdfEngine = (function () {
  const THEME_STYLES = {
    dark:   { bg: "rgba(15, 23, 42, 0.85)", color: "#ffffff" },
    light:  { bg: "rgba(255, 255, 255, 0.92)", color: "#0f172a" },
    red:    { bg: "rgba(220, 38, 38, 0.90)", color: "#ffffff" },
    yellow: { bg: "rgba(250, 204, 21, 0.95)", color: "#0f172a" }
  };

  const MM_TO_PT = 72 / 25.4;
  const A4_SHORT = 595.28;
  const A4_LONG = 841.89;
  const MARGIN_MM = { none: 0, narrow: 6, medium: 15, wide: 25 };

  let pdfjsWorkerReady = false;
  let cachedUnicodeFontBytes = null;

  function getStripMetrics(w, h) {
    const shortSide = Math.min(w, h);
    const stripH = Math.max(18, Math.min(Math.round(h * 0.11), Math.round(shortSide * 0.065)));
    const fontSize = Math.max(9, Math.round(stripH * 0.46));
    const padX = Math.max(8, Math.round(w * 0.025));
    const padY = Math.max(4, Math.round((stripH - fontSize) / 2));
    return { stripH, fontSize, padX, padY };
  }

  function getLabelMetrics(w, h, size) {
    const baseUnit = Math.max(w, h);
    const scaleFactor = size === "sm" ? 0.018 : size === "lg" ? 0.034 : 0.025;
    const fontSize = Math.max(10, Math.round(baseUnit * scaleFactor));
    const padX = Math.round(fontSize * 0.65);
    const padY = Math.round(fontSize * 0.35);
    const radius = Math.round(fontSize * 0.25);
    return { fontSize, padX, padY, radius };
  }

  function hasVisualEdits(pageItem) {
    return (
      pageItem.labels.length > 0 ||
      pageItem.strips.top.enabled ||
      pageItem.strips.bottom.enabled
    );
  }

  function loadImageElement(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Görsel yüklenemedi."));
      img.src = url;
    });
  }

  function renderToRotatedCanvas(source, srcW, srcH, rotation, maxDim = 0) {
    const scale = maxDim > 0 ? Math.min(1, maxDim / Math.max(srcW, srcH)) : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);
    const swap = rotation === 90 || rotation === 270;

    const canvas = document.createElement("canvas");
    canvas.width = swap ? h : w;
    canvas.height = swap ? w : h;

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(source, -w / 2, -h / 2, w, h);
    ctx.restore();
    return canvas;
  }

  async function createRotatedPreviewUrl(pageItem) {
    if (pageItem.rotation === 0) return pageItem.url;
    const img = await loadImageElement(pageItem.url);
    const canvas = renderToRotatedCanvas(img, img.naturalWidth, img.naturalHeight, pageItem.rotation, 1400);
    return canvas.toDataURL("image/jpeg", 0.88);
  }

  async function ensurePdfJsWorker() {
    if (!window.pdfjsLib || pdfjsWorkerReady) return;
    if (location.protocol === "file:") {
      pdfjsWorkerReady = true;
      return;
    }
    const workerUrl = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    try {
      const res = await fetch(workerUrl);
      if (!res.ok) throw new Error("Worker alınamadı");
      const code = await res.text();
      const blob = new Blob([code], { type: "application/javascript" });
      pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
    } catch {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    }
    pdfjsWorkerReady = true;
  }

  async function renderPdfPageToCanvas(pdfjsDoc, pageNum, scale = 1.4) {
    const page = await pdfjsDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas;
  }

  async function renderPageItemToCanvas(pageItem) {
    if (pageItem.sourceType === "pdf") {
      const rawCanvas = await renderPdfPageToCanvas(pageItem.pdfSource.pdfjsDoc, pageItem.pdfPageIndex + 1, 2.0);
      if (pageItem.rotation === 0) return rawCanvas;
      return renderToRotatedCanvas(rawCanvas, rawCanvas.width, rawCanvas.height, pageItem.rotation);
    }
    const img = await loadImageElement(pageItem.url);
    return renderToRotatedCanvas(img, img.naturalWidth, img.naturalHeight, pageItem.rotation);
  }

  function wrapText(ctx, text, maxWidth) {
    const raw = String(text || "");
    if (!raw) return [""];
    const paragraphs = raw.split(/\r?\n/);
    const lines = [];

    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        lines.push("");
        continue;
      }
      let current = "";
      for (const word of words) {
        const candidate = current ? current + " " + word : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
          current = candidate;
        } else {
          if (current) {
            lines.push(current);
            current = "";
          }
          if (ctx.measureText(word).width <= maxWidth) {
            current = word;
          } else {
            let chunk = "";
            for (const ch of word) {
              if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            current = chunk;
          }
        }
      }
      if (current) lines.push(current);
    }
    return lines.length ? lines : [""];
  }

  function drawStripOnCanvas(ctx, cw, ch, position, stripObj) {
    if (!stripObj || !stripObj.enabled) return;
    const Utils = window.OfisKit.Utils;
    const { stripH, fontSize, padX, padY } = getStripMetrics(cw, ch);
    const fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

    ctx.save();
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    const dateStr = Utils.formatDateTR(stripObj.date);
    const dateW = dateStr ? ctx.measureText(dateStr).width : 0;
    const gap = dateStr ? Math.round(fontSize * 0.9) : 0;
    const maxDescW = Math.max(40, cw - padX * 2 - dateW - gap);

    ctx.font = `600 ${fontSize}px ${fontFamily}`;
    const descLines = stripObj.desc ? wrapText(ctx, stripObj.desc, maxDescW) : [];
    const lineHeight = Math.round(fontSize * 1.25);
    const contentH = descLines.length ? descLines.length * lineHeight : lineHeight;
    const actualStripH = Math.max(stripH, contentH + padY * 2);
    const yPos = position === "top" ? 0 : ch - actualStripH;

    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(0, yPos, cw, actualStripH);

    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";

    if (descLines.length) {
      ctx.textAlign = "left";
      const blockH = descLines.length * lineHeight;
      const startY = yPos + (actualStripH - blockH) / 2 + lineHeight / 2;
      descLines.forEach((line, i) => {
        ctx.fillText(line, padX, startY + i * lineHeight);
      });
    }

    if (dateStr) {
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      ctx.textAlign = "right";
      ctx.fillText(dateStr, cw - padX, yPos + actualStripH / 2);
    }
    ctx.restore();
  }

  function applyOverlaysToCanvas(canvas, pageItem) {
    if (!hasVisualEdits(pageItem)) return;
    const cw = canvas.width;
    const ch = canvas.height;
    const ctx = canvas.getContext("2d");
    const fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    drawStripOnCanvas(ctx, cw, ch, "top", pageItem.strips.top);
    drawStripOnCanvas(ctx, cw, ch, "bottom", pageItem.strips.bottom);

    pageItem.labels.forEach(lbl => {
      if (!lbl.text) return;
      const st = THEME_STYLES[lbl.theme] || THEME_STYLES.dark;
      const { fontSize, padX, padY, radius } = getLabelMetrics(cw, ch, lbl.size);
      const lineHeight = Math.round(fontSize * 1.25);

      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      const maxTextW = Math.max(40, cw * 0.9 - padX * 2);
      const lines = wrapText(ctx, lbl.text, maxTextW);
      const maxLineW = Math.max(...lines.map(l => ctx.measureText(l).width));
      const boxW = Math.min(cw - 8, maxLineW + padX * 2);
      const boxH = lines.length * lineHeight + padY * 2;

      const cx = Math.max(boxW / 2 + 4, Math.min(cw - boxW / 2 - 4, lbl.x * cw));
      const cy = Math.max(boxH / 2 + 4, Math.min(ch - boxH / 2 - 4, lbl.y * ch));

      ctx.fillStyle = st.bg;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, radius);
      } else {
        ctx.rect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
      }
      ctx.fill();

      ctx.fillStyle = st.color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const blockH = lines.length * lineHeight;
      const startY = cy - blockH / 2 + lineHeight / 2;
      lines.forEach((line, i) => {
        ctx.fillText(line, cx, startY + i * lineHeight);
      });
    });

    ctx.restore();
  }

  async function getUnicodeFontBytes() {
    if (cachedUnicodeFontBytes) return cachedUnicodeFontBytes;
    const fontUrls = [
      "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf"
    ];
    for (const url of fontUrls) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          cachedUnicodeFontBytes = new Uint8Array(await res.arrayBuffer());
          return cachedUnicodeFontBytes;
        }
      } catch {
        // Ağ yoksa fallback font kullanılacak
      }
    }
    return null;
  }

  function buildOcrSegments(data) {
    const lines = data?.lines;
    if (!lines || !lines.length) {
      return (data?.words || [])
        .filter(w => (w.text || "").trim() && w.bbox)
        .map(w => ({ text: w.text.trim(), bbox: w.bbox }));
    }

    const segments = [];
    for (const line of lines) {
      const words = (line.words || []).filter(w => (w.text || "").trim() && w.bbox);
      if (!words.length) {
        const txt = (line.text || "").trim();
        if (txt && line.bbox) segments.push({ text: txt, bbox: line.bbox });
        continue;
      }

      const lineH = Math.max(8, (line.bbox?.y1 || words[0].bbox.y1) - (line.bbox?.y0 || words[0].bbox.y0));
      const gapThreshold = lineH * 2.0;

      let group = [words[0]];
      for (let i = 1; i < words.length; i++) {
        const prev = words[i - 1];
        const curr = words[i];
        const gap = curr.bbox.x0 - prev.bbox.x1;
        if (gap > gapThreshold) {
          segments.push(mergeWordGroup(group));
          group = [curr];
        } else {
          group.push(curr);
        }
      }
      if (group.length) segments.push(mergeWordGroup(group));
    }

    segments.sort((a, b) => {
      const dy = a.bbox.y0 - b.bbox.y0;
      return Math.abs(dy) > 6 ? dy : a.bbox.x0 - b.bbox.x0;
    });
    return segments;
  }

  function mergeWordGroup(words) {
    const text = words.map(w => w.text.trim()).join(" ");
    const bbox = {
      x0: Math.min(...words.map(w => w.bbox.x0)),
      y0: Math.min(...words.map(w => w.bbox.y0)),
      x1: Math.max(...words.map(w => w.bbox.x1)),
      y1: Math.max(...words.map(w => w.bbox.y1))
    };
    return { text, bbox };
  }

  function drawOcrTextOnPage(pdfPage, data, canvasW, canvasH, targetRect, font, useAsciiFallback) {
    const segments = buildOcrSegments(data);
    if (!segments.length) return;

    const scaleX = targetRect.width / canvasW;
    const scaleY = targetRect.height / canvasH;

    for (const seg of segments) {
      const text = useAsciiFallback ? window.OfisKit.Utils.transliterateAscii(seg.text) : seg.text;
      if (!text.trim()) continue;

      const bbox = seg.bbox;
      const targetW = Math.max(4, (bbox.x1 - bbox.x0) * scaleX);
      const targetH = Math.max(4, (bbox.y1 - bbox.y0) * scaleY);

      let fontSize = Math.max(4, Math.min(72, targetH * 0.82));
      try {
        const measuredW = font.widthOfTextAtSize(text, fontSize);
        if (measuredW > targetW * 1.1) {
          fontSize = Math.max(4, fontSize * (targetW / measuredW));
        }
      } catch {
        // Ölçüm hatasında varsayılan fontSize ile devam et
      }

      const x = targetRect.x + bbox.x0 * scaleX;
      const y = targetRect.y + targetRect.height - bbox.y1 * scaleY + targetH * 0.15;

      try {
        pdfPage.drawText(text, {
          x,
          y,
          size: fontSize,
          font,
          opacity: 0
        });
      } catch {
        // Encode edilemeyen nadir sembolleri atla
      }
    }
  }

  async function buildPdf({ pages, marginMode, jpegQuality, ocrEnabled, onProgress }) {
    if (!window.PDFLib) {
      throw new Error("PDF oluşturma kütüphanesi (pdf-lib) yüklenemedi.");
    }

    const { PDFDocument, StandardFonts, degrees } = window.PDFLib;
    const outPdf = await PDFDocument.create();
    const srcDocCache = new Map();

    let ocrWorker = null;
    let ocrFont = null;
    let useAsciiFallback = false;

    if (ocrEnabled) {
      if (!window.Tesseract) {
        throw new Error("OCR kütüphanesi (Tesseract.js) yüklenemedi.");
      }
      if (onProgress) onProgress("Türkçe OCR motoru hazırlanıyor...");

      const fontBytes = await getUnicodeFontBytes();
      if (fontBytes && window.fontkit) {
        outPdf.registerFontkit(window.fontkit);
        ocrFont = await outPdf.embedFont(fontBytes);
      } else {
        ocrFont = await outPdf.embedFont(StandardFonts.Helvetica);
        useAsciiFallback = true;
      }

      ocrWorker = await window.Tesseract.createWorker("tur");
    }

    try {
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        if (onProgress) onProgress(`Sayfa işleniyor (${i + 1}/${pages.length})...`);

        if (p.sourceType === "pdf" && !hasVisualEdits(p)) {
          let srcDoc = srcDocCache.get(p.pdfSource);
          if (!srcDoc) {
            srcDoc = await PDFDocument.load(p.pdfSource.bytes, { ignoreEncryption: true });
            srcDocCache.set(p.pdfSource, srcDoc);
          }
          const [copiedPage] = await outPdf.copyPages(srcDoc, [p.pdfPageIndex]);
          if (p.rotation !== 0) {
            const currentRot = copiedPage.getRotation().angle || 0;
            copiedPage.setRotation(degrees((currentRot + p.rotation) % 360));
          }
          outPdf.addPage(copiedPage);

          if (ocrEnabled && ocrWorker) {
            if (onProgress) onProgress(`OCR taranıyor (${i + 1}/${pages.length})...`);
            const canvas = await renderPageItemToCanvas(p);
            const { data } = await ocrWorker.recognize(canvas);
            const { width: pw, height: ph } = copiedPage.getSize();
            drawOcrTextOnPage(copiedPage, data, canvas.width, canvas.height, { x: 0, y: 0, width: pw, height: ph }, ocrFont, useAsciiFallback);
          }
          continue;
        }

        const canvas = await renderPageItemToCanvas(p);
        applyOverlaysToCanvas(canvas, p);

        const jpgDataUrl = canvas.toDataURL("image/jpeg", jpegQuality);
        const jpgBytes = window.OfisKit.Utils.dataUrlToUint8Array(jpgDataUrl);
        const jpgImage = await outPdf.embedJpg(jpgBytes);

        let pageW, pageH, drawX, drawY, drawW, drawH;
        if (marginMode === "original") {
          pageW = canvas.width * 0.75;
          pageH = canvas.height * 0.75;
          drawX = 0;
          drawY = 0;
          drawW = pageW;
          drawH = pageH;
        } else {
          const isLandscape = canvas.width > canvas.height;
          pageW = isLandscape ? A4_LONG : A4_SHORT;
          pageH = isLandscape ? A4_SHORT : A4_LONG;
          const marginPt = (MARGIN_MM[marginMode] ?? 6) * MM_TO_PT;
          const availW = Math.max(20, pageW - marginPt * 2);
          const availH = Math.max(20, pageH - marginPt * 2);
          const scale = Math.min(availW / canvas.width, availH / canvas.height);
          drawW = canvas.width * scale;
          drawH = canvas.height * scale;
          drawX = (pageW - drawW) / 2;
          drawY = (pageH - drawH) / 2;
        }

        const pdfPage = outPdf.addPage([pageW, pageH]);
        pdfPage.drawImage(jpgImage, { x: drawX, y: drawY, width: drawW, height: drawH });

        if (ocrEnabled && ocrWorker) {
          if (onProgress) onProgress(`OCR taranıyor (${i + 1}/${pages.length})...`);
          const { data } = await ocrWorker.recognize(canvas);
          drawOcrTextOnPage(
            pdfPage,
            data,
            canvas.width,
            canvas.height,
            { x: drawX, y: drawY, width: drawW, height: drawH },
            ocrFont,
            useAsciiFallback
          );
        }
      }

      if (onProgress) onProgress("PDF dosyası hazırlanıyor...");
      return await outPdf.save();
    } finally {
      if (ocrWorker) {
        await ocrWorker.terminate();
      }
    }
  }

  async function renderPageToJpegBytes(pageItem, jpegQuality = 0.9) {
    const canvas = await renderPageItemToCanvas(pageItem);
    applyOverlaysToCanvas(canvas, pageItem);
    const jpgDataUrl = canvas.toDataURL("image/jpeg", jpegQuality);
    return window.OfisKit.Utils.dataUrlToUint8Array(jpgDataUrl);
  }

  return {
    THEME_STYLES,
    getStripMetrics,
    getLabelMetrics,
    hasVisualEdits,
    createRotatedPreviewUrl,
    ensurePdfJsWorker,
    renderPdfPageToCanvas,
    renderPageToJpegBytes,
    buildPdf
  };
})();
