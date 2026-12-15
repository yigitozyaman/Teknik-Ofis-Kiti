(function () {
  const errorBanner = document.getElementById("errorBanner");
  function showBanner(msg) {
    errorBanner.style.display = "block";
    errorBanner.textContent = "Hata tespit edildi: " + msg;
  }
  window.addEventListener("error", e => showBanner(e.message));
  window.addEventListener("unhandledrejection", e => showBanner(e.reason?.message || String(e.reason)));

  const Storage = window.OfisKit?.Storage;
  const Utils = window.OfisKit?.Utils;
  const Engine = window.OfisKit?.TaramaPdfEngine;

  if (!Storage || !Utils || !Engine || typeof Utils.attachMemoryDropdown !== "function" || typeof Utils.isImageFile !== "function") {
    showBanner("Çekirdek dosyalar yüklenemedi. Dosyaları kaydedip Ctrl+Shift+R ile yenileyin.");
    return;
  }

  const SVG_GRIP = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/></svg>`;
  const SVG_ROTATE = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>`;
  const SVG_TRASH = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;

  let pages = [];
  let dragSrcIndex = null;
  let folderEntries = [];
  let selectedFolderName = "";

  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const folderInput = document.getElementById("folderInput");
  const folderInfoText = document.getElementById("folderInfoText");
  const openNameMatchBtn = document.getElementById("openNameMatchBtn");
  const pagesGrid = document.getElementById("pagesGrid");
  const gridToolbar = document.getElementById("gridToolbar");
  const clearBtn = document.getElementById("clearBtn");
  const generateBtn = document.getElementById("generateBtn");
  const logRecordToggle = document.getElementById("logRecordToggle");
  const statusMsg = document.getElementById("statusMsg");
  const pageCountBadge = document.getElementById("pageCountBadge");
  const ocrToggle = document.getElementById("ocrToggle");
  const pageMargin = document.getElementById("pageMargin");

  const nameMatchModal = document.getElementById("nameMatchModal");
  const closeNameMatchBtn = document.getElementById("closeNameMatchBtn");
  const modalFolderStatus = document.getElementById("modalFolderStatus");
  const modalChangeFolderBtn = document.getElementById("modalChangeFolderBtn");
  const nameListInput = document.getElementById("nameListInput");
  const preserveOrderChk = document.getElementById("preserveOrderChk");
  const matchSummary = document.getElementById("matchSummary");
  const unmatchedBox = document.getElementById("unmatchedBox");
  const cancelNameMatchBtn = document.getElementById("cancelNameMatchBtn");
  const applyNameMatchBtn = document.getElementById("applyNameMatchBtn");

  const fProject = document.getElementById("fProject");
  const fFirm = document.getElementById("fFirm");
  const fSubject = document.getElementById("fSubject");
  const fDate = document.getElementById("fDate");
  const fRev = document.getElementById("fRev");
  const fStatus = document.getElementById("fStatus");
  const asciiToggle = document.getElementById("asciiToggle");
  const previewName = document.getElementById("previewName");
  const qualityRange = document.getElementById("qualityRange");
  const qualityVal = document.getElementById("qualityVal");

  fDate.value = Utils.todayISO();
  fProject.value = Storage.load("last_project", "");
  fFirm.value = Storage.load("last_firm", "");
  pageMargin.value = Storage.load("tarama_margin", "narrow");
  qualityRange.value = Storage.load("tarama_quality", "82");
  qualityVal.textContent = qualityRange.value + "%";
  asciiToggle.checked = Boolean(Storage.load("tarama_ascii", false));
  ocrToggle.checked = Boolean(Storage.load("tarama_ocr", false));
  logRecordToggle.checked = Boolean(Storage.load("tarama_log_enabled", true));
  let isLoadingFiles = false;
  let isGenerating = false;

  const studio = window.OfisKit.createLabelStudio({
    getPages: () => pages,
    getDefaultDate: () => fDate.value,
    onSaveAndClose: renderPages
  });

  function appendDownloadLog(fileName) {
    const existing = Storage.load("tarama_logs", []);
    const logs = Array.isArray(existing) ? existing : [];
    const raw = String(fileName || "Tarama.pdf").trim();
    const dotIdx = raw.lastIndexOf(".");
    const baseName = dotIdx > 0 ? raw.slice(0, dotIdx) : raw;
    const ext = dotIdx > 0 ? raw.slice(dotIdx + 1).toUpperCase() : "PDF";
    const nowStr = Utils.formatDateTimeTR();
    logs.unshift({
      id: Utils.createId(),
      fileName: baseName,
      ext,
      fileDate: nowStr,
      addedAt: nowStr,
      backupGroup: ""
    });
    return Storage.save("tarama_logs", logs);
  }

  function releaseUnusedPdfDocs(removedSources) {
    const stillUsed = new Set(pages.filter(p => p.pdfSource).map(p => p.pdfSource));
    removedSources.forEach(src => {
      if (src && !stillUsed.has(src) && src.pdfjsDoc && typeof src.pdfjsDoc.destroy === "function") {
        src.pdfjsDoc.destroy().catch(() => {});
      }
    });
  }

  function buildFilename() {
    const ascii = asciiToggle.checked;
    const parts = [
      Utils.sanitizePart(fProject.value, ascii),
      Utils.sanitizePart(fFirm.value, ascii),
      Utils.sanitizePart(fSubject.value, ascii),
      Utils.formatDateCompact(fDate.value),
      Utils.sanitizePart(fRev.value, ascii),
      Utils.sanitizePart(fStatus.value, ascii)
    ].filter(Boolean);
    return (parts.length ? parts.join("_") : "Tarama") + ".pdf";
  }

  function refreshPreviewUI() {
    previewName.textContent = buildFilename();
    pageCountBadge.textContent = `${pages.length} Sayfa`;
    generateBtn.disabled = pages.length === 0;
    clearBtn.style.display = pages.length > 0 ? "inline-flex" : "none";
    gridToolbar.style.display = pages.length > 0 ? "flex" : "none";
  }

  function updatePreview() {
    if (fProject.value.trim()) Storage.save("last_project", fProject.value);
    else Storage.remove("last_project");
    if (fFirm.value.trim()) Storage.save("last_firm", fFirm.value);
    else Storage.remove("last_firm");
    refreshPreviewUI();
  }

  const memoryFields = [
    Utils.attachMemoryDropdown(fProject, "mem_project", updatePreview),
    Utils.attachMemoryDropdown(fFirm, "mem_firm", updatePreview),
    Utils.attachMemoryDropdown(fSubject, "mem_subject", updatePreview),
    Utils.attachMemoryDropdown(fRev, "mem_rev", updatePreview),
    Utils.attachMemoryDropdown(fStatus, "mem_status", updatePreview)
  ];

  [fDate, asciiToggle].forEach(el => {
    el.addEventListener("input", updatePreview);
    el.addEventListener("change", () => {
      Storage.save("tarama_ascii", asciiToggle.checked);
      updatePreview();
    });
  });
  pageMargin.addEventListener("change", () => Storage.save("tarama_margin", pageMargin.value));
  ocrToggle.addEventListener("change", () => Storage.save("tarama_ocr", ocrToggle.checked));
  logRecordToggle.addEventListener("change", () => Storage.save("tarama_log_enabled", logRecordToggle.checked));
  qualityRange.addEventListener("input", () => {
    qualityVal.textContent = qualityRange.value + "%";
    Storage.save("tarama_quality", qualityRange.value);
  });

  function createEmptyStrips(defaultDate) {
    return {
      top: { enabled: false, date: defaultDate, desc: "" },
      bottom: { enabled: false, date: defaultDate, desc: "" }
    };
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length || isLoadingFiles || isGenerating) return;
    isLoadingFiles = true;
    generateBtn.disabled = true;
    clearBtn.disabled = true;
    const defaultDate = fDate.value || Utils.todayISO();

    try {
      for (const file of files) {
        if (Utils.isImageFile(file)) {
          pages.push({
            id: Utils.createId(),
            sourceType: "image",
            name: file.name,
            file,
            url: URL.createObjectURL(file),
            isBlobUrl: true,
            rotation: 0,
            strips: createEmptyStrips(defaultDate),
            labels: []
          });
        } else if (Utils.isPdfFile(file)) {
          if (!window.pdfjsLib) {
            showBanner("PDF okuma kütüphanesi (pdf.js) yüklenemedi. Sayfayı yenileyin.");
            continue;
          }
          try {
            statusMsg.style.color = "var(--muted)";
            statusMsg.textContent = `PDF açılıyor: ${file.name}...`;
            await Engine.ensurePdfJsWorker();
            const rawBytes = new Uint8Array(await file.arrayBuffer());
            const pdfjsDoc = await window.pdfjsLib.getDocument({
              data: rawBytes.slice(),
              disableWorker: location.protocol === "file:"
            }).promise;
            const pdfSource = { bytes: rawBytes, pdfjsDoc, fileName: file.name };

            for (let pNum = 1; pNum <= pdfjsDoc.numPages; pNum++) {
              statusMsg.textContent = `PDF okunuyor: ${file.name} (${pNum}/${pdfjsDoc.numPages})...`;
              const previewCanvas = await Engine.renderPdfPageToCanvas(pdfjsDoc, pNum, 1.35);
              const previewUrl = previewCanvas.toDataURL("image/jpeg", 0.85);

              pages.push({
                id: Utils.createId(),
                sourceType: "pdf",
                name: `${file.name} (S.${pNum})`,
                pdfSource,
                pdfPageIndex: pNum - 1,
                url: previewUrl,
                isBlobUrl: false,
                rotation: 0,
                strips: createEmptyStrips(defaultDate),
                labels: []
              });
            }
            statusMsg.textContent = "";
          } catch (err) {
            console.error(err);
            statusMsg.style.color = "var(--danger)";
            statusMsg.textContent = `PDF okuma hatası (${file.name}): ${err.message}`;
          }
        }
      }
    } finally {
      isLoadingFiles = false;
      clearBtn.disabled = false;
      renderPages();
    }
  }

  function movePage(fromIdx, toIdx) {
    if (toIdx < 0 || toIdx >= pages.length || fromIdx === toIdx) return;
    const [moved] = pages.splice(fromIdx, 1);
    pages.splice(toIdx, 0, moved);
    renderPages();
  }

  function renderPages() {
    pagesGrid.innerHTML = "";
    pages.forEach((p, idx) => {
      const card = document.createElement("div");
      card.className = "page-card";
      card.draggable = true;

      const totalBadge = p.labels.length + (p.strips.top.enabled ? 1 : 0) + (p.strips.bottom.enabled ? 1 : 0);
      const labelBadge = totalBadge > 0 ? `<span class="label-pill">${totalBadge} etiket</span>` : "";
      const sourceBadge = p.sourceType === "pdf" ? `<span class="source-pill badge-pdf">PDF</span>` : "";

      card.innerHTML = `
        <div class="card-top">
          <div style="display:flex; align-items:center; gap:4px;">
            <span class="drag-grip" title="Sürükleyerek sırala">${SVG_GRIP}</span>
            <span class="page-index-badge">${idx + 1}</span>
          </div>
          <div class="card-icon-actions">
            <button type="button" class="icon-btn" data-act="rotR" title="90° Sağa Döndür">${SVG_ROTATE}</button>
            <button type="button" class="icon-btn danger" data-act="del" title="Sayfayı Sil">${SVG_TRASH}</button>
          </div>
        </div>
        <div class="thumb-wrap" data-act="edit">
          ${sourceBadge}
          <img alt="" />
          ${labelBadge}
        </div>
        <div class="page-meta"></div>
      `;

      const thumbImg = card.querySelector(".thumb-wrap img");
      thumbImg.src = p.url;
      thumbImg.style.transform = `rotate(${p.rotation}deg)`;

      const metaEl = card.querySelector(".page-meta");
      metaEl.textContent = p.name;
      metaEl.title = p.name;

      card.querySelector('[data-act="rotR"]').onclick = e => {
        e.stopPropagation();
        if (isLoadingFiles || isGenerating) return;
        p.rotation = (p.rotation + 90) % 360;
        renderPages();
      };
      card.querySelector('[data-act="del"]').onclick = e => {
        e.stopPropagation();
        if (isLoadingFiles || isGenerating) return;
        if (p.isBlobUrl) URL.revokeObjectURL(p.url);
        const removedSrc = p.pdfSource ? [p.pdfSource] : [];
        pages.splice(idx, 1);
        releaseUnusedPdfDocs(removedSrc);
        renderPages();
      };
      card.querySelector('[data-act="edit"]').onclick = () => {
        if (isLoadingFiles || isGenerating) return;
        studio.open(idx);
      };

      card.addEventListener("dragstart", e => {
        dragSrcIndex = idx;
        card.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
      });
      card.addEventListener("dragend", () => {
        card.classList.remove("dragging");
        document.querySelectorAll(".drag-over").forEach(el => el.classList.remove("drag-over"));
        dragSrcIndex = null;
      });
      card.addEventListener("dragover", e => {
        e.preventDefault();
        if (dragSrcIndex !== null && dragSrcIndex !== idx) card.classList.add("drag-over");
      });
      card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
      card.addEventListener("drop", e => {
        e.preventDefault();
        card.classList.remove("drag-over");
        if (dragSrcIndex !== null && dragSrcIndex !== idx) movePage(dragSrcIndex, idx);
      });

      pagesGrid.appendChild(card);
    });
    updatePreview();
  }

  dropzone.addEventListener("click", () => {
    fileInput.value = "";
    fileInput.click();
  });
  fileInput.addEventListener("change", e => {
    if (e.target.files && e.target.files.length) addFiles(e.target.files);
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

  function normalizeNameKey(str) {
    return String(str || "")
      .trim()
      .replace(/^["']|["']$/g, "")
      .replace(/\\/g, "/")
      .toLocaleLowerCase("tr-TR");
  }

  function stripExt(filename) {
    const idx = filename.lastIndexOf(".");
    return idx > 0 ? filename.slice(0, idx) : filename;
  }

  function isSupportedFilename(name) {
    const ext = String(name || "").split(".").pop().toLowerCase();
    return ["pdf", "jpg", "jpeg", "png", "webp"].includes(ext);
  }

  function updateFolderUi() {
    if (folderEntries.length > 0) {
      openNameMatchBtn.classList.add("has-folder");
      folderInfoText.textContent = `📂 ${selectedFolderName}`;
      modalFolderStatus.textContent = `📂 ${selectedFolderName} (${folderEntries.length} dosya dizinlendi — yalnızca eşleşenler yüklenecek)`;
    } else {
      openNameMatchBtn.classList.remove("has-folder");
      folderInfoText.textContent = "Klasörden listeyle bul";
      modalFolderStatus.textContent = "Henüz klasör seçilmedi.";
    }
  }

  function evaluateNameMatches() {
    const rawLines = nameListInput.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!folderEntries.length) {
      unmatchedBox.style.display = "none";
      unmatchedBox.textContent = "";
      if (rawLines.length > 0) {
        matchSummary.className = "match-summary";
        matchSummary.textContent = `${rawLines.length} dosya adı girildi. Aşağıdan klasör seçip eşleşenleri tarayabilirsiniz.`;
        applyNameMatchBtn.textContent = "📂 Klasör Seç ve Tara";
        applyNameMatchBtn.disabled = false;
      } else {
        matchSummary.className = "match-summary warn";
        matchSummary.textContent = "Önce klasör seçin veya eşleştirilecek dosya adlarını yapıştırın.";
        applyNameMatchBtn.textContent = "Eşleşenleri Ekle";
        applyNameMatchBtn.disabled = true;
      }
      return { matched: [], unmatched: rawLines };
    }

    applyNameMatchBtn.textContent = "Eşleşenleri Ekle";
    if (!rawLines.length) {
      matchSummary.className = "match-summary";
      matchSummary.textContent = `Klasörde ${folderEntries.length} dosya dizinlendi. Eşleştirilecek adları yazın veya yapıştırın.`;
      unmatchedBox.style.display = "none";
      unmatchedBox.textContent = "";
      applyNameMatchBtn.disabled = true;
      return { matched: [], unmatched: [] };
    }

    const byFullName = new Map();
    const byStem = new Map();
    const byRelPath = new Map();

    function pushMap(map, key, item) {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }

    folderEntries.forEach(item => {
      pushMap(byFullName, normalizeNameKey(item.name), item);
      pushMap(byStem, normalizeNameKey(stripExt(item.name)), item);
      if (item.relPath) {
        pushMap(byRelPath, normalizeNameKey(item.relPath), item);
      }
    });

    const seenEntries = new Set();
    const matched = [];
    const unmatched = [];

    for (const line of rawLines) {
      const key = normalizeNameKey(line);
      let hits = byFullName.get(key) || byStem.get(key) || byRelPath.get(key);
      if (!hits && key.includes("/")) {
        const base = key.split("/").pop();
        hits = byFullName.get(base) || byStem.get(base);
      }
      if (hits && hits.length > 0) {
        hits.forEach(item => {
          if (!seenEntries.has(item)) {
            seenEntries.add(item);
            matched.push(item);
          }
        });
      } else {
        unmatched.push(line);
      }
    }

    if (!preserveOrderChk.checked) {
      matched.sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true, sensitivity: "base" }));
    }

    applyNameMatchBtn.disabled = matched.length === 0;
    if (unmatched.length === 0) {
      matchSummary.className = "match-summary ok";
      matchSummary.textContent = `${matched.length} dosya eşleşti; yalnızca bunlar klasörden okunup eklenecek.`;
      unmatchedBox.style.display = "none";
      unmatchedBox.textContent = "";
    } else {
      matchSummary.className = "match-summary warn";
      matchSummary.textContent = `${matched.length} dosya eşleşti, ${unmatched.length} ad klasörde bulunamadı.`;
      unmatchedBox.style.display = "block";
      unmatchedBox.textContent = `Bulunamayanlar: ${unmatched.join(", ")}`;
    }
    return { matched, unmatched };
  }

  async function collectEntriesFromDirHandle(dirHandle, prefix = "") {
    const collected = [];
    for await (const [, entry] of dirHandle.entries()) {
      if (entry.kind === "file") {
        if (isSupportedFilename(entry.name)) {
          collected.push({
            name: entry.name,
            relPath: prefix ? `${prefix}/${entry.name}` : entry.name,
            getFile: () => entry.getFile()
          });
        }
      } else if (entry.kind === "directory") {
        const subPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
        const subEntries = await collectEntriesFromDirHandle(entry, subPrefix);
        for (const sub of subEntries) collected.push(sub);
      }
    }
    return collected;
  }

  async function triggerFolderPick() {
    if (typeof window.showDirectoryPicker === "function") {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: "read" });
        modalFolderStatus.textContent = "Klasör taranıyor (yalnızca dosya adları dizinleniyor)...";
        folderEntries = await collectEntriesFromDirHandle(dirHandle);
        selectedFolderName = dirHandle.name || "Seçili Klasör";
        updateFolderUi();
        evaluateNameMatches();
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
        // file:// veya güvenlik kısıtında gizli klasör seçiciye düş
      }
    }
    folderInput.value = "";
    folderInput.click();
  }

  function openNameMatchModal() {
    nameListInput.value = "";
    updateFolderUi();
    evaluateNameMatches();
    nameMatchModal.classList.add("open");
    setTimeout(() => nameListInput.focus(), 20);
  }

  function closeNameMatchModal() {
    nameMatchModal.classList.remove("open");
    nameListInput.value = "";
  }

  modalChangeFolderBtn.addEventListener("click", triggerFolderPick);
  openNameMatchBtn.addEventListener("click", openNameMatchModal);
  closeNameMatchBtn.addEventListener("click", closeNameMatchModal);
  cancelNameMatchBtn.addEventListener("click", closeNameMatchModal);

  nameMatchModal.addEventListener("click", e => {
    if (e.target === nameMatchModal) closeNameMatchModal();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && nameMatchModal.classList.contains("open")) {
      closeNameMatchModal();
    }
  });

  folderInput.addEventListener("change", e => {
    const all = Array.from(e.target.files || []);
    if (!all.length) return;
    folderEntries = all
      .filter(f => Utils.isImageFile(f) || Utils.isPdfFile(f))
      .map(f => ({
        name: f.name,
        relPath: f.webkitRelativePath || f.name,
        getFile: () => Promise.resolve(f)
      }));
    const rel = all[0]?.webkitRelativePath || "";
    selectedFolderName = rel.includes("/") ? rel.split("/")[0] : "Seçili Klasör";
    updateFolderUi();
    evaluateNameMatches();
  });

  nameListInput.addEventListener("input", evaluateNameMatches);
  preserveOrderChk.addEventListener("change", evaluateNameMatches);

  applyNameMatchBtn.addEventListener("click", async () => {
    if (isLoadingFiles || isGenerating) return;
    if (folderEntries.length === 0) {
      await triggerFolderPick();
      return;
    }
    const { matched, unmatched } = evaluateNameMatches();
    if (!matched.length) return;
    closeNameMatchModal();

    statusMsg.style.color = "var(--muted)";
    statusMsg.textContent = `Eşleşen ${matched.length} dosya klasörden okunuyor...`;
    const filesToAdd = [];
    let readErrorCount = 0;
    for (const item of matched) {
      try {
        filesToAdd.push(await item.getFile());
      } catch {
        readErrorCount++;
      }
    }
    if (filesToAdd.length > 0) {
      await addFiles(filesToAdd);
    }
    const totalSkip = unmatched.length + readErrorCount;
    statusMsg.style.color = totalSkip ? "#b45309" : "var(--success)";
    if (totalSkip) {
      const parts = [];
      if (unmatched.length) parts.push(`${unmatched.length} ad bulunamadı`);
      if (readErrorCount) parts.push(`${readErrorCount} dosya okunamadı`);
      statusMsg.textContent = `${filesToAdd.length} dosya eklendi (${parts.join(", ")}).`;
    } else {
      statusMsg.textContent = `Listedeki ${filesToAdd.length} dosya klasörden eklendi.`;
    }
  });

  const sortAscBtn = document.getElementById("sortAscBtn");
  const sortDescBtn = document.getElementById("sortDescBtn");

  clearBtn.addEventListener("click", () => {
    if (isLoadingFiles || isGenerating) return;
    const removedSources = new Set();
    pages.forEach(p => {
      if (p.isBlobUrl) URL.revokeObjectURL(p.url);
      if (p.pdfSource) removedSources.add(p.pdfSource);
    });
    pages = [];
    releaseUnusedPdfDocs(removedSources);
    statusMsg.textContent = "";
    renderPages();
  });

  sortAscBtn.addEventListener("click", () => {
    if (isLoadingFiles || isGenerating) return;
    pages.sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true }));
    renderPages();
  });
  sortDescBtn.addEventListener("click", () => {
    if (isLoadingFiles || isGenerating) return;
    pages.reverse();
    renderPages();
  });

  generateBtn.addEventListener("click", async () => {
    if (isLoadingFiles || isGenerating || !pages.length) return;
    memoryFields.forEach(m => m.saveCurrent());

    isGenerating = true;
    generateBtn.disabled = true;
    clearBtn.disabled = true;
    sortAscBtn.disabled = true;
    sortDescBtn.disabled = true;
    statusMsg.style.color = "var(--muted)";
    statusMsg.textContent = "PDF hazırlanıyor...";

    try {
      const pdfBytes = await Engine.buildPdf({
        pages,
        marginMode: pageMargin.value,
        jpegQuality: Number(qualityRange.value) / 100,
        ocrEnabled: ocrToggle.checked,
        onProgress: msg => { statusMsg.textContent = msg; }
      });

      const filename = buildFilename();
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const result = await Utils.saveBlob(blob, filename, "application/pdf", ".pdf", "PDF Dosyası");

      if (result === "cancelled") {
        statusMsg.style.color = "var(--muted)";
        statusMsg.textContent = "Kayıt iptal edildi.";
      } else {
        const wantLog = logRecordToggle.checked;
        const logged = wantLog ? appendDownloadLog(filename) : true;
        statusMsg.style.color = "var(--success)";
        statusMsg.textContent = `Hazır: ${filename} (${Utils.formatBytes(pdfBytes.byteLength)})` +
          (!wantLog
            ? " (Kayıt defterine eklenmedi)"
            : logged
              ? ""
              : " — Uyarı: Bellek dolu olduğu için kayıt tablosuna işlenemedi.");
      }
    } catch (err) {
      console.error(err);
      statusMsg.style.color = "var(--danger)";
      statusMsg.textContent = "Hata: " + (err.message || String(err));
    } finally {
      isGenerating = false;
      clearBtn.disabled = false;
      sortAscBtn.disabled = false;
      sortDescBtn.disabled = false;
      generateBtn.disabled = pages.length === 0;
    }
  });

  function syncSettingsFromStorage() {
    if (isLoadingFiles || isGenerating) return;
    if (document.activeElement !== fProject) {
      fProject.value = Storage.load("last_project", "");
    }
    if (document.activeElement !== fFirm) {
      fFirm.value = Storage.load("last_firm", "");
    }
    pageMargin.value = Storage.load("tarama_margin", "narrow");
    qualityRange.value = Storage.load("tarama_quality", "82");
    qualityVal.textContent = qualityRange.value + "%";
    asciiToggle.checked = Boolean(Storage.load("tarama_ascii", false));
    ocrToggle.checked = Boolean(Storage.load("tarama_ocr", false));
    logRecordToggle.checked = Boolean(Storage.load("tarama_log_enabled", true));
    previewName.textContent = buildFilename();
  }

  window.addEventListener("focus", syncSettingsFromStorage);
  window.addEventListener("storage", e => {
    if (!e.key || e.key.startsWith("ofiskit_tarama_") || e.key.startsWith("ofiskit_last_")) {
      syncSettingsFromStorage();
    }
  });

  refreshPreviewUI();
})();
