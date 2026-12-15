(function () {
  const errorBanner = document.getElementById("errorBanner");
  function showBanner(msg) {
    if (!errorBanner) return;
    errorBanner.style.display = "block";
    errorBanner.textContent = "Hata: " + msg;
  }
  window.addEventListener("error", e => showBanner(e.message));
  window.addEventListener("unhandledrejection", e => showBanner(e.reason?.message || String(e.reason)));

  const Storage = window.OfisKit?.Storage;
  const Utils = window.OfisKit?.Utils;

  if (!Storage || !Utils) {
    showBanner("Çekirdek modüller yüklenemedi. Sayfayı yenileyin.");
    return;
  }

  const TEXT_EXTS = new Set(["lsp", "bas", "cls", "frm", "txt", "vbs", "ps1", "py", "js", "json", "csv", "md"]);
  const STORAGE_KEY = "kod_depo_items";

  const quotaPill = document.getElementById("quotaPill");
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const statusMsg = document.getElementById("statusMsg");

  const searchInput = document.getElementById("searchInput");
  const typeFilter = document.getElementById("typeFilter");
  const listEmpty = document.getElementById("listEmpty");
  const fileList = document.getElementById("fileList");

  const detailEmpty = document.getElementById("detailEmpty");
  const detailWrap = document.getElementById("detailWrap");
  const detailTitle = document.getElementById("detailTitle");
  const detailMeta = document.getElementById("detailMeta");
  const downloadBtn = document.getElementById("downloadBtn");
  const deleteBtn = document.getElementById("deleteBtn");
  const noteInput = document.getElementById("noteInput");
  const codeBoxWrap = document.getElementById("codeBoxWrap");
  const copyCodeBtn = document.getElementById("copyCodeBtn");
  const codePre = document.getElementById("codePre");
  const binaryBox = document.getElementById("binaryBox");

  let isAddingFiles = false;
  let statusTimer = null;

  function normalizeItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = String(raw.name || "isimsiz_dosya");
    const ext = raw.ext !== undefined ? String(raw.ext || "").toLowerCase() : getExt(name);
    return {
      id: raw.id ? String(raw.id) : Utils.createId(),
      name,
      ext,
      category: raw.category || getCategory(ext),
      size: Number(raw.size) || 0,
      encoding: raw.encoding === "base64" ? "base64" : "text",
      content: String(raw.content || ""),
      note: String(raw.note || ""),
      addedAt: raw.addedAt ? String(raw.addedAt) : Utils.todayISO()
    };
  }

  function loadStoredItems() {
    const raw = Storage.load(STORAGE_KEY, []);
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeItem).filter(Boolean);
  }

  searchInput.value = "";
  typeFilter.value = "all";

  let items = loadStoredItems();
  let selectedId = items.length ? items[0].id : null;

  function showStatus(msg, isError = false) {
    statusMsg.style.color = isError ? "var(--danger)" : "var(--success)";
    statusMsg.textContent = msg;
    clearTimeout(statusTimer);
    if (!isError) {
      statusTimer = setTimeout(() => { statusMsg.textContent = ""; }, 4000);
    }
  }

  function getExt(filename) {
    const parts = String(filename || "").split(".");
    return parts.length > 1 ? parts.pop().toLowerCase() : "";
  }

  function getCategory(ext) {
    if (ext === "lsp" || ext === "vlx" || ext === "fas") return "lsp";
    if (ext === "bas" || ext === "cls" || ext === "frm") return "bas";
    if (ext === "xlam" || ext === "xla") return "xlam";
    if (ext === "txt") return "txt";
    return "other";
  }

  function updateQuotaPill() {
    const report = Storage.getUsageReport();
    const pct = Math.round((report.totalBytes / report.maxBytes) * 100);
    quotaPill.textContent = `Bellek: ${Utils.formatBytes(report.totalBytes)} / ${Utils.formatBytes(report.maxBytes)}`;
    quotaPill.classList.toggle("warn", pct >= 82);
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function base64ToUint8Array(base64) {
    try {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    } catch {
      throw new Error("Kayıt verisi bozuk olduğu için çözümlenemedi.");
    }
  }

  function saveItems() {
    const ok = Storage.save(STORAGE_KEY, items);
    if (ok && items.length > 0 && localStorage.getItem(Storage.prefix + STORAGE_KEY) === null) {
      showBanner("Tarayıcı yerel depolamaya (localStorage) yazmaya izin vermiyor veya gizli sekme kısıtlaması aktif.");
      updateQuotaPill();
      return false;
    }
    updateQuotaPill();
    return ok;
  }

  async function addFiles(fileListObj) {
    const incoming = Array.from(fileListObj || []);
    if (!incoming.length) return;

    isAddingFiles = true;
    let addedCount = 0;
    try {
      for (const file of incoming) {
        const ext = getExt(file.name);
        const isText = TEXT_EXTS.has(ext);
        let encoding = isText ? "text" : "base64";
        let content = "";

        try {
          if (isText) {
            content = await file.text();
          } else {
            const buf = await file.arrayBuffer();
            content = arrayBufferToBase64(buf);
          }
        } catch {
          showStatus(`Dosya okunamadı: ${file.name}`, true);
          continue;
        }

        const newItem = {
          id: Utils.createId(),
          name: file.name,
          ext,
          category: getCategory(ext),
          size: file.size,
          encoding,
          content,
          note: "",
          addedAt: Utils.todayISO()
        };

        const prevItems = items.slice();
        items.unshift(newItem);
        if (!saveItems()) {
          items = prevItems;
          updateQuotaPill();
          showStatus(`Bellek kotası dolu veya depolama kapalı! "${file.name}" (${Utils.formatBytes(file.size)}) kaydedilemedi.`, true);
          break;
        }
        selectedId = newItem.id;
        addedCount++;
      }

      if (addedCount > 0) {
        searchInput.value = "";
        typeFilter.value = "all";
        showStatus(`${addedCount} dosya depoya kaydedildi.`);
      }
      renderList();
      renderDetail();
    } finally {
      isAddingFiles = false;
    }
  }

  async function downloadItem(item) {
    if (!item) return;
    let blob;
    try {
      if (item.encoding === "text") {
        blob = new Blob([item.content || ""], { type: "text/plain;charset=utf-8" });
      } else {
        const bytes = base64ToUint8Array(item.content || "");
        blob = new Blob([bytes], { type: "application/octet-stream" });
      }
    } catch (err) {
      showStatus(err.message || "Dosya indirilemedi.", true);
      return;
    }
    const extDot = item.ext ? "." + item.ext : "";
    await Utils.saveBlob(blob, item.name, "application/octet-stream", extDot, "Kod / Eklenti Dosyası");
  }

  function deleteItem(id) {
    const target = items.find(x => x.id === id);
    if (!target) return;
    if (!confirm(`"${target.name}" depodan kalıcı olarak silinsin mi?`)) return;
    items = items.filter(x => x.id !== id);
    if (selectedId === id) {
      selectedId = items.length ? items[0].id : null;
    }
    saveItems();
    renderList();
    renderDetail();
  }

  function renderList() {
    const q = Utils.normTR(searchInput.value);
    const cat = typeFilter.value;

    const filtered = items.filter(item => {
      const matchCat = cat === "all" || item.category === cat;
      const matchQ =
        !q ||
        Utils.normTR(item.name).includes(q) ||
        Utils.normTR(item.note).includes(q);
      return matchCat && matchQ;
    });

    if (filtered.length === 0) {
      listEmpty.classList.remove("hidden");
      fileList.classList.add("hidden");
      listEmpty.textContent = items.length === 0
        ? "Henüz kaydedilmiş kod veya eklenti yok."
        : "Aramanızla eşleşen dosya bulunamadı.";
      return;
    }

    listEmpty.classList.add("hidden");
    fileList.classList.remove("hidden");
    fileList.innerHTML = "";

    filtered.forEach(item => {
      const row = document.createElement("div");
      row.className = "file-row" + (item.id === selectedId ? " active" : "");

      const main = document.createElement("div");
      main.className = "file-row-main";

      const top = document.createElement("div");
      top.className = "file-row-top";

      const badge = document.createElement("span");
      badge.className = "ext-badge " + item.category;
      badge.textContent = item.ext || "dosya";

      const nameEl = document.createElement("span");
      nameEl.className = "file-name";
      nameEl.textContent = item.name;
      nameEl.title = item.name;

      top.append(badge, nameEl);

      const sub = document.createElement("div");
      sub.className = "file-sub";
      const subParts = [Utils.formatBytes(item.size)];
      if (item.note) subParts.push(item.note);
      sub.textContent = subParts.join(" • ");

      main.append(top, sub);

      const actions = document.createElement("div");
      actions.className = "file-row-actions";

      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "btn btn-sm";
      dlBtn.style.padding = "3px 7px";
      dlBtn.title = "İndir";
      dlBtn.textContent = "⬇️";
      dlBtn.onclick = e => {
        e.stopPropagation();
        downloadItem(item);
      };

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger";
      delBtn.style.padding = "3px 7px";
      delBtn.title = "Sil";
      delBtn.textContent = "✕";
      delBtn.onclick = e => {
        e.stopPropagation();
        deleteItem(item.id);
      };

      actions.append(dlBtn, delBtn);
      row.append(main, actions);
      row.onclick = () => {
        selectedId = item.id;
        renderList();
        renderDetail();
      };
      fileList.appendChild(row);
    });
  }

  function renderDetail() {
    const item = items.find(x => x.id === selectedId);
    if (!item) {
      detailEmpty.classList.remove("hidden");
      detailWrap.classList.add("hidden");
      return;
    }

    detailEmpty.classList.add("hidden");
    detailWrap.classList.remove("hidden");

    detailTitle.textContent = item.name;
    detailMeta.textContent = `${Utils.formatBytes(item.size)} • Eklenme: ${Utils.formatDateTR(item.addedAt)}`;

    if (document.activeElement !== noteInput) noteInput.value = item.note || "";

    if (item.encoding === "text") {
      codeBoxWrap.classList.remove("hidden");
      binaryBox.classList.add("hidden");
      codePre.textContent = item.content || "";
    } else {
      codeBoxWrap.classList.add("hidden");
      binaryBox.classList.remove("hidden");
    }
  }

  dropzone.addEventListener("click", () => {
    fileInput.value = "";
    fileInput.click();
  });
  fileInput.addEventListener("change", e => {
    if (e.target.files?.length) addFiles(e.target.files);
  });
  dropzone.addEventListener("dragover", e => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", e => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    addFiles(e.dataTransfer.files);
  });

  searchInput.addEventListener("input", renderList);
  typeFilter.addEventListener("change", renderList);

  let noteSaveTimer = null;

  function flushNoteSave() {
    if (noteSaveTimer) {
      clearTimeout(noteSaveTimer);
      noteSaveTimer = null;
    }
    if (!saveItems()) {
      showStatus("Tarayıcı belleği dolu! Not kaydedilemedi.", true);
    }
  }

  noteInput.addEventListener("input", () => {
    const item = items.find(x => x.id === selectedId);
    if (!item) return;
    item.note = noteInput.value;
    renderList();
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => {
      noteSaveTimer = null;
      if (!saveItems()) {
        showStatus("Tarayıcı belleği dolu! Not kaydedilemedi.", true);
      }
    }, 400);
  });

  noteInput.addEventListener("blur", () => {
    if (noteSaveTimer) flushNoteSave();
  });

  window.addEventListener("pagehide", () => {
    if (noteSaveTimer) flushNoteSave();
  });

  downloadBtn.addEventListener("click", () => {
    const item = items.find(x => x.id === selectedId);
    if (item) downloadItem(item);
  });

  deleteBtn.addEventListener("click", () => {
    if (selectedId) deleteItem(selectedId);
  });

  copyCodeBtn.addEventListener("click", async () => {
    const item = items.find(x => x.id === selectedId);
    if (!item || item.encoding !== "text") return;
    try {
      await navigator.clipboard.writeText(item.content || "");
      copyCodeBtn.textContent = "✓ Kopyalandı";
      setTimeout(() => { copyCodeBtn.textContent = "📋 Kodu Kopyala"; }, 2000);
    } catch {
      showStatus("Panoya kopyalanamadı.", true);
    }
  });

  function syncFromStorage() {
    if (isAddingFiles) return;
    const fresh = loadStoredItems();
    if (JSON.stringify(fresh) !== JSON.stringify(items)) {
      items = fresh;
      if (!items.some(x => x.id === selectedId)) {
        selectedId = items.length ? items[0].id : null;
      }
      updateQuotaPill();
      renderList();
      renderDetail();
    }
  }

  window.addEventListener("focus", syncFromStorage);
  window.addEventListener("storage", syncFromStorage);

  updateQuotaPill();
  renderList();
  renderDetail();
})();
