window.OfisKit = window.OfisKit || {};

window.OfisKit.SpinePdfExport = (function () {
  const MM_TO_PT = 72 / 25.4;
  const MARGIN_MM = 10;
  const GAP_X_MM = 4;
  const GAP_Y_MM = 6;

  const THEMES = {
    blue:  { hex: "#2563eb", rgb: [0.145, 0.388, 0.922] },
    navy:  { hex: "#1e3a8a", rgb: [0.118, 0.227, 0.541] },
    black: { hex: "#0f172a", rgb: [0.059, 0.090, 0.165] },
    red:   { hex: "#dc2626", rgb: [0.863, 0.149, 0.149] },
    green: { hex: "#15803d", rgb: [0.082, 0.502, 0.239] },
    plain: { hex: "#334155", rgb: [0.200, 0.255, 0.333] }
  };

  let cachedRegularFontBytes = null;
  let cachedBoldFontBytes = null;

  function getPageSizeMm(orientation) {
    return orientation === "portrait"
      ? { pageW: 210, pageH: 297 }
      : { pageW: 297, pageH: 210 };
  }

  function packSpinesToSheets(spines, orientation = "landscape") {
    const { pageW, pageH } = getPageSizeMm(orientation);
    const usableW = pageW - MARGIN_MM * 2;
    const usableH = pageH - MARGIN_MM * 2;

    const sheets = [];
    let currentRows = [];
    let currentRow = [];
    let curX = 0;
    let curY = 0;
    let rowMaxH = 0;

    function flushRow() {
      if (!currentRow.length) return;
      currentRows.push({ items: currentRow, yMm: MARGIN_MM + curY, heightMm: rowMaxH });
      curY += rowMaxH + GAP_Y_MM;
      currentRow = [];
      curX = 0;
      rowMaxH = 0;
    }

    function flushSheet() {
      flushRow();
      if (currentRows.length) {
        sheets.push(currentRows);
        currentRows = [];
        curY = 0;
      }
    }

    for (const spine of spines) {
      const w = Math.max(20, Math.min(usableW, Number(spine.widthMm) || 55));
      const h = Math.max(50, Math.min(usableH, Number(spine.heightMm) || 190));

      if (currentRow.length > 0 && curX + GAP_X_MM + w > usableW + 0.01) {
        flushRow();
      }

      if (currentRow.length === 0 && curY + h > usableH + 0.01) {
        flushSheet();
      }

      const xOffset = currentRow.length === 0 ? 0 : curX + GAP_X_MM;
      currentRow.push({
        spine,
        xMm: MARGIN_MM + xOffset,
        wMm: w,
        hMm: h
      });
      curX = xOffset + w;
      rowMaxH = Math.max(rowMaxH, h);
    }

    flushSheet();
    return sheets;
  }

  async function fetchFontBytes(url) {
    try {
      const res = await fetch(url);
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
    } catch {
      // Ağ yoksa fallback
    }
    return null;
  }

  async function getUnicodeFonts() {
    const [regularBytes, boldBytes] = await Promise.all([
      cachedRegularFontBytes
        ? Promise.resolve(cachedRegularFontBytes)
        : fetchFontBytes("https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf"),
      cachedBoldFontBytes
        ? Promise.resolve(cachedBoldFontBytes)
        : fetchFontBytes("https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf")
    ]);
    if (regularBytes) cachedRegularFontBytes = regularBytes;
    if (boldBytes) cachedBoldFontBytes = boldBytes;
    return { regularBytes, boldBytes };
  }

  function wrapPdfText(font, text, fontSize, maxWidthPt, useAscii) {
    const raw = useAscii ? window.OfisKit.Utils.transliterateAscii(text) : String(text || "");
    if (!raw.trim()) return [""];
    const paragraphs = raw.split(/\r?\n/);
    const lines = [];

    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push("");
        continue;
      }
      let line = "";
      for (const word of words) {
        const test = line ? line + " " + word : word;
        if (font.widthOfTextAtSize(test, fontSize) <= maxWidthPt) {
          line = test;
        } else {
          if (line) lines.push(line);
          if (font.widthOfTextAtSize(word, fontSize) <= maxWidthPt) {
            line = word;
          } else {
            let chunk = "";
            for (const ch of word) {
              if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidthPt && chunk) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            line = chunk;
          }
        }
      }
      if (line) lines.push(line);
    }
    return lines.length ? lines : [""];
  }

  function drawAlignedLines(page, font, lines, fontSize, lineHeightPt, boxX, boxW, centerY, align, padPt, color) {
    if (!lines.length) return;
    const totalH = lines.length * lineHeightPt;
    let y = centerY + totalH / 2 - fontSize * 0.85;

    for (const line of lines) {
      if (line) {
        const w = font.widthOfTextAtSize(line, fontSize);
        let x = boxX + padPt;
        if (align === "center") x = boxX + (boxW - w) / 2;
        else if (align === "right") x = boxX + boxW - padPt - w;

        page.drawText(line, { x, y, size: fontSize, font, color });
      }
      y -= lineHeightPt;
    }
  }

  async function buildPdf(spines, showCutLines, orientation = "landscape") {
    if (!window.PDFLib) {
      throw new Error("PDF kütüphanesi (pdf-lib) yüklenemedi.");
    }
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();

    let regularFont = null;
    let boldFont = null;
    let useAscii = false;
    const { regularBytes, boldBytes } = await getUnicodeFonts();
    if (regularBytes && window.fontkit) {
      pdfDoc.registerFontkit(window.fontkit);
      regularFont = await pdfDoc.embedFont(regularBytes);
      boldFont = boldBytes ? await pdfDoc.embedFont(boldBytes) : regularFont;
    } else {
      regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
      boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      useAscii = true;
    }

    const imgCache = new Map();
    const { pageW: pageWMm, pageH: pageHMm } = getPageSizeMm(orientation);
    const sheets = packSpinesToSheets(spines, orientation);
    const pageW = pageWMm * MM_TO_PT;
    const pageH = pageHMm * MM_TO_PT;

    for (const rows of sheets) {
      const page = pdfDoc.addPage([pageW, pageH]);

      for (const row of rows) {
        const yTopPt = row.yMm * MM_TO_PT;

        for (const item of row.items) {
          const { spine, xMm, wMm, hMm } = item;
          const xPt = xMm * MM_TO_PT;
          const wPt = wMm * MM_TO_PT;
          const hPt = hMm * MM_TO_PT;
          const yBottomPt = pageH - yTopPt - hPt;

          const theme = THEMES[spine.theme] || THEMES.blue;
          const themeColor = rgb(theme.rgb[0], theme.rgb[1], theme.rgb[2]);
          const white = rgb(1, 1, 1);
          const darkText = rgb(0.06, 0.09, 0.16);
          const cutColor = rgb(0.58, 0.64, 0.72);

          if (showCutLines) {
            page.drawRectangle({
              x: xPt,
              y: yBottomPt,
              width: wPt,
              height: hPt,
              borderColor: cutColor,
              borderWidth: 0.8,
              borderDashArray: [4, 3]
            });
          }

          const padPt = 2.5 * MM_TO_PT;
          const innerX = xPt + padPt;
          const innerY = yBottomPt + padPt;
          const innerW = wPt - padPt * 2;
          const innerH = hPt - padPt * 2;

          page.drawRectangle({
            x: innerX,
            y: innerY,
            width: innerW,
            height: innerH,
            borderColor: themeColor,
            borderWidth: 1.5
          });

          const elements = spine.elements || [];
          const dividerYs = elements
            .filter(item => item.type === "divider")
            .map(item => item.y ?? 0.5)
            .sort((a, b) => a - b);

          function getBoundsForY(yVal) {
            let topB = 0;
            let botB = 1;
            for (const dy of dividerYs) {
              if (dy < yVal - 0.005) topB = dy;
              else if (dy > yVal + 0.005 && botB === 1) botB = dy;
            }
            return { topB, botB };
          }

          // 1. Katman: Bölme arasını dolduran renkli bantlar
          for (const el of elements) {
            if (el.type === "text" && el.filled && el.fillBetween) {
              const { topB, botB } = getBoundsForY(el.y ?? 0.5);
              const bandTopY = innerY + innerH - topB * innerH;
              const bandBotY = innerY + innerH - botB * innerH;
              page.drawRectangle({
                x: innerX,
                y: bandBotY,
                width: innerW,
                height: Math.max(2, bandTopY - bandBotY),
                color: themeColor
              });
            }
          }

          // 2. Katman: Logolar
          for (const el of elements) {
            if (el.type === "image" && el.dataUrl) {
              let embedded = imgCache.get(el.dataUrl);
              if (!embedded) {
                const bytes = window.OfisKit.Utils.dataUrlToUint8Array(el.dataUrl);
                embedded = await pdfDoc.embedPng(bytes);
                imgCache.set(el.dataUrl, embedded);
              }
              const drawW = innerW * (Math.max(10, Math.min(95, Number(el.widthPct) || 60)) / 100);
              const aspect = el.aspect || (embedded.height / embedded.width);
              const drawH = drawW * aspect;
              const rawCx = innerX + (el.x ?? 0.5) * innerW;
              const rawCy = innerY + innerH - (el.y ?? 0.5) * innerH;
              const minCx = innerX + drawW / 2;
              const maxCx = innerX + innerW - drawW / 2;
              const minCy = innerY + drawH / 2;
              const maxCy = innerY + innerH - drawH / 2;
              const cx = minCx <= maxCx ? Math.max(minCx, Math.min(maxCx, rawCx)) : innerX + innerW / 2;
              const cy = minCy <= maxCy ? Math.max(minCy, Math.min(maxCy, rawCy)) : innerY + innerH / 2;
              page.drawImage(embedded, {
                x: cx - drawW / 2,
                y: cy - drawH / 2,
                width: drawW,
                height: drawH
              });
            }
          }

          // 3. Katman: Ara bölme çizgileri (logoların üstünde)
          for (const el of elements) {
            if (el.type === "divider") {
              const tPt = Math.max(0.2, Math.min(5, Number(el.thickness) || 0.5)) * MM_TO_PT;
              const lineY = innerY + innerH - (el.y ?? 0.5) * innerH;
              page.drawLine({
                start: { x: innerX, y: lineY },
                end: { x: innerX + innerW, y: lineY },
                thickness: tPt,
                color: themeColor,
                dashArray: el.style === "dashed" ? [4, 3] : undefined
              });
            }
          }

          // 4. Katman: Metinler (logoların üstünde)
          for (const el of elements) {
            if (el.type === "text") {
              const activeFont = el.bold ? boldFont : regularFont;
              const fSize = Math.max(6, Math.min(48, Number(el.fontSize) || 14));
              const lineH = fSize * 1.22;
              const padXPt = 2.2 * MM_TO_PT;
              const padYPt = 1.5 * MM_TO_PT;

              if (el.filled && el.fillBetween) {
                const { topB, botB } = getBoundsForY(el.y ?? 0.5);
                const maxTextW = Math.max(10, innerW - padXPt * 2);
                const lines = wrapPdfText(activeFont, el.text || "", fSize, maxTextW, useAscii);
                const bandCenterY = innerY + innerH - ((topB + botB) / 2) * innerH;
                drawAlignedLines(page, activeFont, lines, fSize, lineH, innerX, innerW, bandCenterY, el.align || "center", padXPt, white);
              } else {
                const boxW = innerW * (Math.max(20, Math.min(100, Number(el.widthPct) || 90)) / 100);
                const maxTextW = Math.max(10, boxW - padXPt * 2);
                const lines = wrapPdfText(activeFont, el.text || "", fSize, maxTextW, useAscii);
                const boxH = lines.length * lineH + padYPt * 2;
                const rawCx = innerX + (el.x ?? 0.5) * innerW;
                const rawCy = innerY + innerH - (el.y ?? 0.5) * innerH;
                const cx = Math.max(innerX + boxW / 2, Math.min(innerX + innerW - boxW / 2, rawCx));
                const cy = Math.max(innerY + boxH / 2, Math.min(innerY + innerH - boxH / 2, rawCy));

                if (el.filled) {
                  page.drawRectangle({
                    x: cx - boxW / 2,
                    y: cy - boxH / 2,
                    width: boxW,
                    height: boxH,
                    color: themeColor
                  });
                }

                drawAlignedLines(
                  page,
                  activeFont,
                  lines,
                  fSize,
                  lineH,
                  cx - boxW / 2,
                  boxW,
                  cy,
                  el.align || "center",
                  padXPt,
                  el.filled ? white : darkText
                );
              }
            }
          }
        }
      }
    }

    return await pdfDoc.save();
  }

  return {
    THEMES,
    packSpinesToSheets,
    buildPdf
  };
})();
