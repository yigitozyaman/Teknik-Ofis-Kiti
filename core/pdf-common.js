window.OfisKit = window.OfisKit || {};

window.OfisKit.PdfCommon = (function () {
  "use strict";

  const CDN_REGULAR_FONT = "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf";
  const CDN_BOLD_FONT = "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf";

  let cachedRegularBytes = null;
  let cachedBoldBytes = null;

  function decodeBase64(b64) {
    if (!b64) return null;
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes;
    } catch {
      return null;
    }
  }

  async function fetchFontBytes(url) {
    try {
      const res = await fetch(url);
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
    } catch {
      // Ağ yoksa veya file:// kısıtında fallback kullanılır
    }
    return null;
  }

  async function getFontBytes({ bold = true } = {}) {
    const vendor = window.OfisKit?.VendorFonts;

    if (!cachedRegularBytes && vendor?.regular) {
      cachedRegularBytes = decodeBase64(vendor.regular);
    }
    if (bold && !cachedBoldBytes && vendor?.bold) {
      cachedBoldBytes = decodeBase64(vendor.bold);
    }

    const tasks = [];
    if (!cachedRegularBytes) {
      tasks.push(fetchFontBytes(CDN_REGULAR_FONT).then(b => { if (b) cachedRegularBytes = b; }));
    }
    if (bold && !cachedBoldBytes) {
      tasks.push(fetchFontBytes(CDN_BOLD_FONT).then(b => { if (b) cachedBoldBytes = b; }));
    }
    if (tasks.length) {
      await Promise.all(tasks);
    }

    return {
      regularBytes: cachedRegularBytes,
      boldBytes: bold ? cachedBoldBytes : null
    };
  }

  async function embedUnicodeFonts(pdfDoc, { includeBold = true } = {}) {
    const { StandardFonts } = window.PDFLib || {};
    const { regularBytes, boldBytes } = await getFontBytes({ bold: includeBold });

    if (regularBytes && window.fontkit) {
      pdfDoc.registerFontkit(window.fontkit);
      const font = await pdfDoc.embedFont(regularBytes);
      const fontBold = includeBold
        ? (boldBytes ? await pdfDoc.embedFont(boldBytes) : font)
        : font;
      return { font, fontBold, useAscii: false };
    }

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = includeBold
      ? await pdfDoc.embedFont(StandardFonts.HelveticaBold)
      : font;
    return { font, fontBold, useAscii: true };
  }

  function safeText(text, useAscii) {
    const str = String(text ?? "");
    return useAscii && window.OfisKit?.Utils?.transliterateAscii
      ? window.OfisKit.Utils.transliterateAscii(str)
      : str;
  }

  function wrapPdfText(font, text, fontSize, maxWidth, useAscii, emptyFallback = "") {
    const raw = safeText(text, useAscii);
    if (!raw.trim()) return [emptyFallback];

    const paragraphs = raw.split(/\r?\n/);
    const lines = [];

    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) {
        if (emptyFallback === "") lines.push("");
        continue;
      }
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

    return lines.length ? lines : [emptyFallback];
  }

  return {
    getFontBytes,
    embedUnicodeFonts,
    safeText,
    wrapPdfText
  };
})();
