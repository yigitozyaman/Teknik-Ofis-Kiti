window.OfisKit = window.OfisKit || {};

window.OfisKit.RaporPdfExport = (function () {
  "use strict";

  const PAGE_W = 841.89; // A4 Yatay (pt)
  const PAGE_H = 595.28;
  const MARGIN = 32;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const HEADER_BLOCK_H = 44;
  const BOTTOM_LIMIT = MARGIN + 24;

  let cachedRegularFontBytes = null;
  let cachedBoldFontBytes = null;

  async function fetchFontBytes(url) {
    try {
      const res = await fetch(url);
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
    } catch {
      // Ağ yoksa StandardFonts fallback kullanılır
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

  function safeText(text, useAscii) {
    const str = String(text ?? "");
    return useAscii && window.OfisKit?.Utils?.transliterateAscii
      ? window.OfisKit.Utils.transliterateAscii(str)
      : str;
  }

  function wrapCellText(font, text, fontSize, maxWidth, useAscii) {
    const raw = safeText(text, useAscii).trim();
    if (!raw) return ["—"];
    const paragraphs = raw.split(/\r?\n/);
    const lines = [];

    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      let line = "";
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
          line = candidate;
        } else {
          if (line) lines.push(line);
          if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
            line = word;
          } else {
            let chunk = "";
            for (const ch of word) {
              if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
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
    return lines.length ? lines : ["—"];
  }

  function cleanSingleDate(docDate, fileDateShort) {
    return docDate || fileDateShort || "—";
  }

  async function buildReportPdf(report, sourceName = "", activeCategoryId = "all") {
    if (!window.PDFLib) {
      throw new Error("PDF kütüphanesi (pdf-lib) yüklenemedi. İnternet bağlantısını kontrol edin.");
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

    const colDark = rgb(0.08, 0.11, 0.18);
    const colMuted = rgb(0.4, 0.46, 0.54);
    const colLineStrong = rgb(0.2, 0.25, 0.33);
    const colBorder = rgb(0.87, 0.89, 0.92);
    const colHeaderBg = rgb(0.95, 0.96, 0.98);
    const colZebraBg = rgb(0.985, 0.988, 0.994);
    const colWhite = rgb(1, 1, 1);

    const dateNow = window.OfisKit?.Utils?.formatDateTimeTR
      ? window.OfisKit.Utils.formatDateTimeTR()
      : "";

    const activeCat = report.categoryReports.find(c => c.id === activeCategoryId) || null;
    const activeTabName = activeCategoryId === "hakedis"
      ? "Hakedişler"
      : activeCat
        ? activeCat.name
        : activeCategoryId === "nonstandard"
          ? "Standart Dışı Kayıtlar"
          : "Tüm Evrak Türleri";
    const kickerText = `TEKNİK OFİS KİTİ — RAPORLAR (${activeTabName.toLocaleUpperCase("tr-TR")})`;
    const pages = []; // { page, sectionTitle }

    function createSectionPage(sectionTitle, isCont = false) {
      const p = pdfDoc.addPage([PAGE_W, PAGE_H]);
      pages.push({ page: p, sectionTitle });

      const topY = PAGE_H - MARGIN;
      const kicker = safeText(kickerText, useAscii);
      const title = safeText(isCont ? `${sectionTitle} (Devam)` : sectionTitle, useAscii);

      p.drawText(kicker, {
        x: MARGIN,
        y: topY - 8,
        size: 7.5,
        font: boldFont,
        color: colMuted
      });

      p.drawText(title, {
        x: MARGIN,
        y: topY - 23,
        size: 12,
        font: boldFont,
        color: colDark
      });

      // Sağ üst kaynak, dönem ve tarih
      const rightTop = safeText(sourceName ? `Kaynak: ${sourceName}` : "", useAscii);
      const periodStr = report.dateFilter?.label ? `Dönem: ${report.dateFilter.label}` : "";
      const datePart = dateNow ? `Tarih: ${dateNow}` : "";
      const rightBot = safeText([periodStr, datePart].filter(Boolean).join("   |   "), useAscii);
      if (rightTop) {
        const w1 = regularFont.widthOfTextAtSize(rightTop, 8);
        p.drawText(rightTop, {
          x: PAGE_W - MARGIN - w1,
          y: topY - 10,
          size: 8,
          font: regularFont,
          color: colMuted
        });
      }
      if (rightBot) {
        const w2 = regularFont.widthOfTextAtSize(rightBot, 8);
        p.drawText(rightBot, {
          x: PAGE_W - MARGIN - w2,
          y: topY - 22,
          size: 8,
          font: regularFont,
          color: colMuted
        });
      }

      p.drawLine({
        start: { x: MARGIN, y: topY - 32 },
        end: { x: PAGE_W - MARGIN, y: topY - 32 },
        thickness: 0.9,
        color: colLineStrong
      });

      return { page: p, cursorY: topY - HEADER_BLOCK_H };
    }

    function drawTableSection(title, columns, dataRows, footerRow = null) {
      if (!dataRows.length) return;

      const totalWeight = columns.reduce((acc, c) => acc + c.w, 0);
      const colWidths = columns.map(c => (c.w / totalWeight) * CONTENT_W);
      const fontSize = 8;
      const headerFontSize = 8;
      const lineH = 10.5;
      const padX = 6;
      const padY = 5.5;
      const headerH = 22;

      let state = createSectionPage(title, false);

      function drawHeaderRow() {
        const p = state.page;
        const yTop = state.cursorY;
        const yBot = yTop - headerH;

        p.drawRectangle({
          x: MARGIN,
          y: yBot,
          width: CONTENT_W,
          height: headerH,
          color: colHeaderBg
        });

        p.drawLine({
          start: { x: MARGIN, y: yTop },
          end: { x: PAGE_W - MARGIN, y: yTop },
          thickness: 0.8,
          color: colLineStrong
        });
        p.drawLine({
          start: { x: MARGIN, y: yBot },
          end: { x: PAGE_W - MARGIN, y: yBot },
          thickness: 0.8,
          color: colLineStrong
        });

        let cx = MARGIN;
        columns.forEach((col, ci) => {
          const cw = colWidths[ci];
          const txt = safeText(col.label, useAscii);
          let tx = cx + padX;
          if (col.align === "center") {
            const tw = boldFont.widthOfTextAtSize(txt, headerFontSize);
            tx = cx + Math.max(padX, (cw - tw) / 2);
          }
          p.drawText(txt, {
            x: tx,
            y: yBot + 7,
            size: headerFontSize,
            font: boldFont,
            color: colDark
          });
          cx += cw;
        });
        state.cursorY = yBot;
      }

      drawHeaderRow();

      const allRows = footerRow ? [...dataRows, { isFooter: true, cells: footerRow }] : dataRows;

      allRows.forEach((rowObj, rIdx) => {
        const isFooter = Boolean(rowObj && rowObj.isFooter);
        const cells = isFooter ? rowObj.cells : rowObj;
        const cellFont = isFooter ? boldFont : regularFont;

        const wrappedCells = columns.map((col, ci) =>
          wrapCellText(cellFont, cells[ci], fontSize, Math.max(14, colWidths[ci] - padX * 2), useAscii)
        );
        const maxLines = Math.max(1, ...wrappedCells.map(lines => lines.length));
        const rowH = Math.max(19, maxLines * lineH + padY * 2);

        if (state.cursorY - rowH < BOTTOM_LIMIT) {
          state = createSectionPage(title, true);
          drawHeaderRow();
        }

        const p = state.page;
        const rowTop = state.cursorY;
        const rowBottom = rowTop - rowH;

        const bgColor = isFooter ? colHeaderBg : rIdx % 2 === 1 ? colZebraBg : colWhite;
        p.drawRectangle({
          x: MARGIN,
          y: rowBottom,
          width: CONTENT_W,
          height: rowH,
          color: bgColor
        });

        if (isFooter) {
          p.drawLine({
            start: { x: MARGIN, y: rowTop },
            end: { x: PAGE_W - MARGIN, y: rowTop },
            thickness: 0.8,
            color: colLineStrong
          });
        }

        p.drawLine({
          start: { x: MARGIN, y: rowBottom },
          end: { x: PAGE_W - MARGIN, y: rowBottom },
          thickness: isFooter ? 0.8 : 0.45,
          color: isFooter ? colLineStrong : colBorder
        });

        let cx = MARGIN;
        columns.forEach((col, ci) => {
          const cw = colWidths[ci];
          const lines = wrappedCells[ci];
          lines.forEach((line, li) => {
            let tx = cx + padX;
            if (col.align === "center") {
              const tw = cellFont.widthOfTextAtSize(line, fontSize);
              tx = cx + Math.max(padX, (cw - tw) / 2);
            }
            const ty = rowTop - padY - fontSize - li * lineH + 1;
            p.drawText(line, {
              x: tx,
              y: ty,
              size: fontSize,
              font: cellFont,
              color: colDark
            });
          });
          cx += cw;
        });

        state.cursorY = rowBottom;
      });
    }

    const s = report.summary;

    function drawHakedisTables() {
      if (report.pairs.length === 0) return;

      drawTableSection(
        "Proje Bazlı Hakediş Detayı",
        [
          { label: "Proje", w: 14 },
          { label: "Yüklenici", w: 14 },
          { label: "En Son Hkd", w: 8, align: "center" },
          { label: "Kayıtlı Onaylı Hkd", w: 10, align: "center" },
          { label: "Kayıttaki Seri", w: 13 },
          { label: "Seri Durumu", w: 9, align: "center" },
          { label: "Son Durum", w: 10 },
          { label: "Başlangıç Tarihi", w: 11 },
          { label: "Son İşlem Tarihi", w: 11 }
        ],
        report.pairs.map(p => [
          p.project,
          p.mergedFromNames.length ? `${p.contractor} (${p.mergedFromNames.join(", ")})` : p.contractor,
          p.maxHkdLabel,
          String(p.approvedRegisteredHkdCount),
          p.seriesText || "—",
          p.missingRangeText ? `${p.missingRangeText} yok` : "Tam",
          p.latestStatusLabel,
          cleanSingleDate(p.firstDocDate, p.firstFileDateShort),
          cleanSingleDate(p.latestDocDate, p.latestFileDateShort)
        ]),
        [
          `Toplam (${report.pairs.length} eşleşme)`,
          "",
          String(s.cumulativeMaxHkd),
          String(s.approvedRegisteredHkdCount),
          "",
          "",
          "",
          "",
          ""
        ]
      );

      drawTableSection(
        "Proje Özetleri",
        [
          { label: "Proje", w: 16 },
          { label: "Yüklenici", w: 8, align: "center" },
          { label: "Yükleniciler ve Son Hakedişler", w: 32 },
          { label: "Toplam Hakediş", w: 11, align: "center" },
          { label: "Kayıtlı Onaylı Hkd", w: 11, align: "center" },
          { label: "Başlangıç Tarihi", w: 11 },
          { label: "Son İşlem Tarihi", w: 11 }
        ],
        report.projects.map(p => [
          p.project,
          String(p.contractorCount),
          p.contractorSummary,
          String(p.cumulativeMaxHkd),
          String(p.approvedRegisteredHkdCount),
          cleanSingleDate(p.firstDocDate, p.firstFileDateShort),
          cleanSingleDate(p.latestDocDate, p.latestFileDateShort)
        ]),
        [
          `Toplam (${report.projects.length} proje)`,
          "—",
          "",
          String(s.cumulativeMaxHkd),
          String(s.approvedRegisteredHkdCount),
          "",
          ""
        ]
      );

      drawTableSection(
        "Yüklenici Bazlı Özet",
        [
          { label: "Yüklenici", w: 18 },
          { label: "Proje Sayısı", w: 9, align: "center" },
          { label: "Çalıştığı Projeler ve Son Hkd", w: 31 },
          { label: "Toplam Hakediş", w: 10, align: "center" },
          { label: "Kayıtlı Onaylı Hkd", w: 10, align: "center" },
          { label: "Başlangıç Tarihi", w: 11 },
          { label: "Son İşlem Tarihi", w: 11 }
        ],
        report.contractors.map(c => [
          c.mergedFromNames.length ? `${c.contractor} (${c.mergedFromNames.join(", ")})` : c.contractor,
          String(c.projectCount),
          c.projectSummary,
          String(c.cumulativeMaxHkd),
          String(c.approvedRegisteredHkdCount),
          cleanSingleDate(c.firstDocDate, c.firstFileDateShort),
          cleanSingleDate(c.latestDocDate, c.latestFileDateShort)
        ]),
        [
          `Toplam (${report.contractors.length} yüklenici)`,
          "—",
          "",
          String(s.cumulativeMaxHkd),
          String(s.approvedRegisteredHkdCount),
          "",
          ""
        ]
      );
    }

    function drawCategoryTables(cat) {
      if (!cat || cat.count === 0) return;
      const hasContractor = cat.hasContractor !== false;
      const isSequential = Boolean(cat.isSequential);
      const entityLabel = hasContractor ? "Yüklenici" : "Yapan";
      const entityPlural = hasContractor ? "Yükleniciler" : "Yapanlar";
      const namedCount = typeof cat.contractorCount === "number"
        ? cat.contractorCount
        : cat.contractors.filter(c => !c.isUnassigned).length;
      const hasUnassigned = Boolean(cat.hasUnassigned || cat.contractors.some(c => c.isUnassigned));

      if (isSequential) {
        drawTableSection(
          `${cat.name} — Proje Bazlı Detay`,
          [
            { label: "Proje", w: 15 },
            { label: entityLabel, w: 15 },
            { label: "Aşama", w: 8, align: "center" },
            { label: "Kayıtlı Onaylı", w: 10, align: "center" },
            { label: "Kayıttaki Aşamalar", w: 20 },
            { label: "Son Durum", w: 10 },
            { label: "Başlangıç Tarihi", w: 11 },
            { label: "Son İşlem Tarihi", w: 11 }
          ],
          cat.pairs.map(p => [
            p.project,
            p.contractor ? (p.mergedFromNames.length ? `${p.contractor} (${p.mergedFromNames.join(", ")})` : p.contractor) : "—",
            String(p.stageCount),
            String(p.approvedRegisteredCount),
            p.stagesText,
            p.latestStatusLabel,
            cleanSingleDate(p.firstDocDate, p.firstFileDateShort),
            cleanSingleDate(p.latestDocDate, p.latestFileDateShort)
          ]),
          [
            `Toplam (${cat.pairs.length} eşleşme)`,
            "",
            String(cat.itemCount),
            String(cat.approvedRegisteredItemCount),
            "",
            "",
            "",
            ""
          ]
        );

        drawTableSection(
          `${cat.name} — Proje Özetleri`,
          [
            { label: "Proje", w: 16 },
            { label: entityLabel, w: 8, align: "center" },
            { label: `${entityPlural} ve Aşama Sayısı`, w: 32 },
            { label: "Toplam Aşama", w: 11, align: "center" },
            { label: "Kayıtlı Onaylı", w: 11, align: "center" },
            { label: "Başlangıç Tarihi", w: 11 },
            { label: "Son İşlem Tarihi", w: 11 }
          ],
          cat.projects.map(p => [
            p.project,
            String(p.contractorCount),
            p.contractorSummary,
            String(p.itemCount),
            String(p.approvedRegisteredCount),
            cleanSingleDate(p.firstDocDate, p.firstFileDateShort),
            cleanSingleDate(p.latestDocDate, p.latestFileDateShort)
          ]),
          [
            `Toplam (${cat.projects.length} proje)`,
            "—",
            "",
            String(cat.itemCount),
            String(cat.approvedRegisteredItemCount),
            "",
            ""
          ]
        );

        drawTableSection(
          `${cat.name} — ${hasContractor ? "Yüklenici Bazlı Özet" : "Yapan Bazlı Özet"}`,
          [
            { label: entityLabel, w: 18 },
            { label: "Proje Sayısı", w: 9, align: "center" },
            { label: "Çalıştığı Projeler ve Aşama Sayısı", w: 31 },
            { label: "Toplam Aşama", w: 10, align: "center" },
            { label: "Kayıtlı Onaylı", w: 10, align: "center" },
            { label: "Başlangıç Tarihi", w: 11 },
            { label: "Son İşlem Tarihi", w: 11 }
          ],
          cat.contractors.map(c => [
            c.mergedFromNames.length ? `${c.contractor} (${c.mergedFromNames.join(", ")})` : c.contractor,
            String(c.projectCount),
            c.projectSummary,
            String(c.itemCount),
            String(c.approvedRegisteredCount),
            cleanSingleDate(c.firstDocDate, c.firstFileDateShort),
            cleanSingleDate(c.latestDocDate, c.latestFileDateShort)
          ]),
          [
            `Toplam (${namedCount} ${hasContractor ? "yüklenici" : "yapan"}${hasUnassigned ? " + belirtilmemiş" : ""})`,
            "—",
            "",
            String(cat.itemCount),
            String(cat.approvedRegisteredItemCount),
            "",
            ""
          ]
        );
        return;
      }

      drawTableSection(
        `${cat.name} — Proje Bazlı Detay`,
        [
          { label: "Proje", w: 16 },
          { label: entityLabel, w: 15 },
          { label: "Konu / İş Kalemi", w: 24 },
          { label: "Rev", w: 7, align: "center" },
          { label: "Durum", w: 14 },
          { label: "Başlangıç Tarihi", w: 12 },
          { label: "Son İşlem Tarihi", w: 12 }
        ],
        cat.items.map(it => [
          it.project,
          it.contractor ? (it.mergedFromNames.length ? `${it.contractor} (${it.mergedFromNames.join(", ")})` : it.contractor) : "—",
          it.subject,
          it.revsText,
          it.statusLabel,
          cleanSingleDate(it.firstDocDate, it.firstFileDateShort),
          cleanSingleDate(it.latestDocDate, it.latestFileDateShort)
        ]),
        [
          `Toplam (${cat.items.length} evrak)`,
          "",
          "",
          "",
          cat.statusSummary || "—",
          "",
          ""
        ]
      );

      drawTableSection(
        `${cat.name} — Proje Özetleri`,
        [
          { label: "Proje", w: 16 },
          { label: entityLabel, w: 8, align: "center" },
          { label: `${entityPlural} ve Evrak Sayısı`, w: 28 },
          { label: "Toplam Evrak", w: 10, align: "center" },
          { label: "Durum Dağılımı", w: 16 },
          { label: "Başlangıç Tarihi", w: 11 },
          { label: "Son İşlem Tarihi", w: 11 }
        ],
        cat.projects.map(p => [
          p.project,
          String(p.contractorCount),
          p.contractorSummary,
          String(p.itemCount),
          p.statusSummary || "—",
          cleanSingleDate(p.firstDocDate, p.firstFileDateShort),
          cleanSingleDate(p.latestDocDate, p.latestFileDateShort)
        ]),
        [
          `Toplam (${cat.projects.length} proje)`,
          "—",
          "",
          String(cat.itemCount),
          cat.statusSummary || "—",
          "",
          ""
        ]
      );

      drawTableSection(
        `${cat.name} — ${hasContractor ? "Yüklenici Bazlı Özet" : "Yapan Bazlı Özet"}`,
        [
          { label: entityLabel, w: 16 },
          { label: "Proje Sayısı", w: 9, align: "center" },
          { label: "Çalıştığı Projeler ve Evrak Sayısı", w: 27 },
          { label: "Toplam Evrak", w: 10, align: "center" },
          { label: "Durum Dağılımı", w: 16 },
          { label: "Başlangıç Tarihi", w: 11 },
          { label: "Son İşlem Tarihi", w: 11 }
        ],
        cat.contractors.map(c => [
          c.mergedFromNames.length ? `${c.contractor} (${c.mergedFromNames.join(", ")})` : c.contractor,
          String(c.projectCount),
          c.projectSummary,
          String(c.itemCount),
          c.statusSummary || "—",
          cleanSingleDate(c.firstDocDate, c.firstFileDateShort),
          cleanSingleDate(c.latestDocDate, c.latestFileDateShort)
        ]),
        [
          `Toplam (${namedCount} ${hasContractor ? "yüklenici" : "yapan"}${hasUnassigned ? " + belirtilmemiş" : ""})`,
          "—",
          "",
          String(cat.itemCount),
          cat.statusSummary || "—",
          "",
          ""
        ]
      );
    }

    function drawNonStandardTable() {
      if (report.nonStandardRecords.length === 0) return;
      drawTableSection(
        `Standart Dışı Kayıtlar (${report.nonStandardRecords.length})`,
        [
          { label: "Dosya Adı", w: 34 },
          { label: "Uzantı", w: 8, align: "center" },
          { label: "Tespit Edilen Sorun", w: 34 },
          { label: "Tarih", w: 12 },
          { label: "Eklenme", w: 12 }
        ],
        report.nonStandardRecords.map(r => [
          r.fileName,
          r.ext || "—",
          r.unparsedReason,
          cleanSingleDate(r.docDate, r.fileDateShort),
          r.addedAt || "—"
        ])
      );
    }

    if (activeCategoryId === "hakedis") {
      drawHakedisTables();
    } else if (activeCat) {
      drawCategoryTables(activeCat);
    } else if (activeCategoryId === "nonstandard") {
      drawNonStandardTable();
    } else {
      drawHakedisTables();
      report.categoryReports.forEach(drawCategoryTables);
      drawNonStandardTable();
    }

    if (pages.length === 0) {
      const emptyState = createSectionPage("Rapor Özeti", false);
      emptyState.page.drawText(safeText("Listelenecek kayıt bulunamadı.", useAscii), {
        x: MARGIN,
        y: emptyState.cursorY - 20,
        size: 10,
        font: regularFont,
        color: colMuted
      });
    }

    // Altbilgi: İnce çizgi + bölüm adı + Sayfa X / Y
    const totalPages = pages.length;
    pages.forEach((entry, idx) => {
      const p = entry.page;
      p.drawLine({
        start: { x: MARGIN, y: MARGIN - 4 },
        end: { x: PAGE_W - MARGIN, y: MARGIN - 4 },
        thickness: 0.6,
        color: colBorder
      });

      const leftFooter = safeText(entry.sectionTitle, useAscii);
      const rightFooter = safeText(`Sayfa ${idx + 1} / ${totalPages}`, useAscii);

      p.drawText(leftFooter, {
        x: MARGIN,
        y: MARGIN - 15,
        size: 7.5,
        font: regularFont,
        color: colMuted
      });
      const rightW = regularFont.widthOfTextAtSize(rightFooter, 7.5);
      p.drawText(rightFooter, {
        x: PAGE_W - MARGIN - rightW,
        y: MARGIN - 15,
        size: 7.5,
        font: regularFont,
        color: colMuted
      });
    });

    return await pdfDoc.save();
  }

  return { buildReportPdf };
})();
