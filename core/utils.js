window.OfisKit = window.OfisKit || {};

window.OfisKit.Utils = {
  createId() {
    return (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  },

  todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  },

  formatDateCompact(isoDate) {
    return isoDate ? String(isoDate).replace(/-/g, "") : "";
  },

  formatDateTR(isoDate) {
    if (!isoDate) return "";
    const p = String(isoDate).split("-");
    return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : isoDate;
  },

  formatDateTimeTR(date = new Date()) {
    const pad = n => String(n).padStart(2, "0");
    return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  },

  buildTimestampCode(date = new Date()) {
    const pad = n => String(n).padStart(2, "0");
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  },

  isPdfFile(file) {
    return !!(file && (file.type === "application/pdf" || /\.pdf$/i.test(file.name)));
  },

  isImageFile(file) {
    return !!(file && ((file.type && file.type.startsWith("image/")) || /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name)));
  },

  normTR(str) {
    return String(str || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("tr-TR");
  },

  escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  parseDateScoreTR(str) {
    const m = String(str || "").match(/(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
    if (!m) return 0;
    return new Date(
      Number(m[3]),
      Number(m[2]) - 1,
      Number(m[1]),
      Number(m[4] || 0),
      Number(m[5] || 0)
    ).getTime();
  },

  transliterateAscii(text) {
    const map = { "ç": "c", "Ç": "C", "ğ": "g", "Ğ": "G", "ı": "i", "İ": "I", "ö": "o", "Ö": "O", "ş": "s", "Ş": "S", "ü": "u", "Ü": "U" };
    return String(text || "")
      .replace(/[çÇğĞıİöÖşŞüÜ]/g, ch => map[ch] || ch)
      .replace(/[^\x20-\x7E]/g, " ");
  },

  sanitizePart(text, asciiOnly = false) {
    if (!text) return "";
    let s = String(text).trim();
    if (asciiOnly) {
      const map = { "ç": "c", "Ç": "C", "ğ": "g", "Ğ": "G", "ı": "i", "İ": "I", "ö": "o", "Ö": "O", "ş": "s", "Ş": "S", "ü": "u", "Ü": "U" };
      s = s.replace(/[çÇğĞıİöÖşŞüÜ]/g, ch => map[ch] || ch);
    }
    return s.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").trim();
  },

  dataUrlToUint8Array(dataUrl) {
    const base64 = String(dataUrl || "").split(",")[1] || "";
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  },

  formatBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return Math.round(n) + " B";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  },

  async saveBlob(blob, filename, mimeType = "application/pdf", ext = ".pdf", desc = "Dosya") {
    if (window.showSaveFilePicker && location.protocol !== "file:") {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: desc, accept: { [mimeType]: [ext] } }]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return "picker";
      } catch (err) {
        if (err.name === "AbortError") return "cancelled";
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 20000);
    return "download";
  },

  attachMemoryDropdown(inputEl, storageKey, onChangeCallback = null) {
    const Storage = window.OfisKit.Storage;
    const wrap = inputEl.closest(".mem-wrap");
    if (!wrap || !Storage) return { saveCurrent() {} };

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "mem-toggle";
    toggleBtn.title = "Kayıtlı değerleri göster";
    toggleBtn.textContent = "▾";

    const menu = document.createElement("div");
    menu.className = "mem-menu";

    wrap.appendChild(toggleBtn);
    wrap.appendChild(menu);

    const getList = () => {
      const raw = Storage.load(storageKey, []);
      return Array.isArray(raw) ? raw.filter(x => typeof x === "string") : [];
    };

    function saveCurrent() {
      const val = inputEl.value.trim();
      if (!val) return;
      const valNorm = window.OfisKit.Utils.normTR(val);
      const list = getList().filter(item => window.OfisKit.Utils.normTR(item) !== valNorm);
      list.unshift(val);
      Storage.save(storageKey, list.slice(0, 30));
    }

    function renderMenu(filterText = "") {
      const q = window.OfisKit.Utils.normTR(filterText);
      const items = getList().filter(item => !q || window.OfisKit.Utils.normTR(item).includes(q));
      menu.innerHTML = "";

      if (items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "mem-empty";
        empty.textContent = "Kayıtlı veri yok";
        menu.appendChild(empty);
        return;
      }

      items.forEach(val => {
        const row = document.createElement("div");
        row.className = "mem-item";

        const txt = document.createElement("span");
        txt.className = "mem-item-text";
        txt.textContent = val;

        const del = document.createElement("button");
        del.type = "button";
        del.className = "mem-del";
        del.title = "Listeden kaldır";
        del.textContent = "×";

        del.addEventListener("mousedown", e => {
          e.preventDefault();
          e.stopPropagation();
          Storage.save(storageKey, getList().filter(x => x !== val));
          renderMenu(inputEl.value);
        });

        row.addEventListener("mousedown", e => {
          if (e.target === del) return;
          e.preventDefault();
          inputEl.value = val;
          menu.classList.remove("open");
          if (onChangeCallback) onChangeCallback(val);
        });

        row.appendChild(txt);
        row.appendChild(del);
        menu.appendChild(row);
      });
    }

    function openMenu(showAll = false) {
      document.querySelectorAll(".mem-menu.open").forEach(m => { if (m !== menu) m.classList.remove("open"); });
      renderMenu(showAll ? "" : inputEl.value);
      menu.classList.add("open");
    }

    inputEl.addEventListener("focus", () => openMenu(false));
    inputEl.addEventListener("input", () => { openMenu(false); if (onChangeCallback) onChangeCallback(inputEl.value); });
    inputEl.addEventListener("change", () => { saveCurrent(); if (onChangeCallback) onChangeCallback(inputEl.value); });
    inputEl.addEventListener("keydown", e => {
      if (e.key === "Enter") { saveCurrent(); menu.classList.remove("open"); }
      if (e.key === "Escape") menu.classList.remove("open");
    });

    toggleBtn.addEventListener("mousedown", e => {
      e.preventDefault();
      if (menu.classList.contains("open")) {
        menu.classList.remove("open");
      } else {
        openMenu(true);
        inputEl.focus();
      }
    });

    document.addEventListener("mousedown", e => {
      if (!wrap.contains(e.target)) menu.classList.remove("open");
    });

    return { saveCurrent };
  }
};
