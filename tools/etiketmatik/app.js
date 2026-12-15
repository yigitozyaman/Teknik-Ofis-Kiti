(function () {
  const Storage = window.OfisKit?.Storage;
  const Utils = window.OfisKit?.Utils;
  const ZipBuilder = window.OfisKit?.ZipBuilder;

  if (!Storage || !Utils || !ZipBuilder) {
    alert("Çekirdek modüller yüklenemedi. Sayfayı yenileyin.");
    return;
  }

  const dropZone = document.getElementById("dropZone");
  const fileInput = document.getElementById("fileInput");
  const fileSummary = document.getElementById("fileSummary");
  const fileCountText = document.getElementById("fileCountText");
  const sortNatBtn = document.getElementById("sortNatBtn");
  const clearFilesBtn = document.getElementById("clearFilesBtn");

  const prefixInput = document.getElementById("prefixInput");
  const startNumInput = document.getElementById("startNumInput");
  const enableLabelToggle = document.getElementById("enableLabelToggle");
  const positionSelect = document.getElementById("positionSelect");
  const styleSelect = document.getElementById("styleSelect");
  const sizeSelect = document.getElementById("sizeSelect");

  const processBtn = document.getElementById("processBtn");
  const progressWrap = document.getElementById("progressWrap");
  const progressFill = document.getElementById("progressFill");
  const progressText = document.getElementById("progressText");

  const previewFilename = document.getElementById("previewFilename");
  const previewEmpty = document.getElementById("previewEmpty");
  const previewCanvasWrap = document.getElementById("previewCanvasWrap");
  const previewCanvas = document.getElementById("previewCanvas");

  const fileListEmpty = document.getElementById("fileListEmpty");
  const fileList = document.getElementById("fileList");
  const bottomGrid = document.getElementById("bottomGrid");
  const splitResizer = document.getElementById("splitResizer");

  let items = [];
  let selectedIndex = -1;
  let isProcessing = false;
  let previewToken = 0;

  prefixInput.value = Storage.load("etiketmatik_prefix", "İSG_Ceza");
  startNumInput.value = Storage.load("etiketmatik_start_num", "1");
  enableLabelToggle.checked = Boolean(Storage.load("etiketmatik_enable_label", true));
  positionSelect.value = Storage.load("etiketmatik_position", "top-right");
  styleSelect.value = Storage.load("etiketmatik_style", "print-box");
  sizeSelect.value = Storage.load("etiketmatik_size", "medium");

  function syncLabelToggleState() {
    const enabled = enableLabelToggle.checked;
    positionSelect.disabled = !enabled;
    styleSelect.disabled = !enabled;
    sizeSelect.disabled = !enabled;
    processBtn.textContent = enabled ? "Tümünü Etiketle ve ZIP İndir" : "Tümünü Adlandır ve ZIP İndir";
  }
  syncLabelToggleState();

  function sanitizePrefix(raw) {
    const cleaned = (raw || "").trim().replace(/[\\/:*?"<>|]/g, "_");
    return cleaned || "dosya";
  }

  function getStartInfo() {
    const digits = (startNumInput.value || "").replace(/\D/g, "");
    if (!digits) return { value: 1, padWidth: 1 };
    return { value: parseInt(digits, 10), padWidth: digits.length };
  }

  function getTargetInfo(index) {
    const start = getStartInfo();
    const numStr = String(start.value + index).padStart(start.padWidth, "0");
    const prefix = sanitizePrefix(prefixInput.value);
    return {
      labelText: numStr,
      fileName: `${prefix}_${numStr}.jpg`,
      folderName: prefix
    };
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = err => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  function renderToCanvas(canvas, img, labelText) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    if (!enableLabelToggle.checked) return;

    const sizeMultipliers = { small: 0.021, medium: 0.028, large: 0.036 };
    const mult = sizeMultipliers[sizeSelect.value] || 0.028;
    const refDim = Math.min(w, h * 1.4);
    const fontSize = Math.max(16, Math.round(refDim * mult));

    ctx.font = `700 ${fontSize}px "Segoe UI", Arial, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";

    const metrics = ctx.measureText(labelText);
    const padX = Math.round(fontSize * 0.35);
    const padY = Math.round(fontSize * 0.18);
    const boxW = Math.ceil(metrics.width) + padX * 2;
    const boxH = Math.ceil(fontSize * 1.15) + padY * 2;

    const marginX = Math.max(16, Math.round(w * 0.027));
    const marginY = Math.max(14, Math.round(h * 0.012));

    const pos = positionSelect.value;
    const boxX = pos.includes("right") ? w - marginX - boxW : marginX;
    const boxY = pos.includes("bottom") ? h - marginY - boxH : marginY;

    const style = styleSelect.value;
    if (style === "print-box") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.lineWidth = Math.max(1.5, Math.round(fontSize * 0.045));
      ctx.strokeStyle = "#828282";
      ctx.strokeRect(boxX, boxY, boxW, boxH);
      ctx.fillStyle = "#191919";
    } else if (style === "dark-badge") {
      ctx.fillStyle = "rgba(25, 25, 25, 0.9)";
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.fillStyle = "#ffffff";
    } else {
      ctx.fillStyle = "#191919";
    }

    ctx.fillText(labelText, boxX + boxW / 2, boxY + boxH / 2 + fontSize * 0.04);
  }

  async function updatePreview() {
    const token = ++previewToken;
    if (selectedIndex < 0 || selectedIndex >= items.length) {
      previewEmpty.classList.remove("hidden");
      previewCanvasWrap.classList.add("hidden");
      previewFilename.classList.add("hidden");
      return;
    }

    const item = items[selectedIndex];
    const info = getTargetInfo(selectedIndex);
    previewFilename.textContent = info.fileName;
    previewFilename.classList.remove("hidden");
    previewEmpty.classList.add("hidden");
    previewCanvasWrap.classList.remove("hidden");

    try {
      const img = await loadImage(item.file);
      if (token !== previewToken) return;
      renderToCanvas(previewCanvas, img, info.labelText);
    } catch {
      // Okunamayan dosyalar için önizlemeyi yoksay
    }
  }

  function renderList() {
    const hasFiles = items.length > 0;
    fileSummary.classList.toggle("hidden", !hasFiles);
    fileListEmpty.classList.toggle("hidden", hasFiles);
    processBtn.disabled = !hasFiles || isProcessing;
    fileCountText.textContent = `${items.length} dosya seçildi`;

    fileList.innerHTML = "";
    items.forEach((item, idx) => {
      const info = getTargetInfo(idx);
      const li = document.createElement("li");
      li.className = "file-item" + (idx === selectedIndex ? " active" : "");
      li.addEventListener("click", () => {
        selectedIndex = idx;
        renderList();
        updatePreview();
        fileList.focus({ preventScroll: true });
        const activeEl = fileList.querySelector(".file-item.active");
        if (activeEl) activeEl.scrollIntoView({ block: "nearest" });
      });

      const names = document.createElement("div");
      names.className = "file-names";

      const oldSpan = document.createElement("span");
      oldSpan.className = "old-name";
      oldSpan.title = item.file.name;
      oldSpan.textContent = item.file.name;

      const arrow = document.createElement("span");
      arrow.className = "arrow";
      arrow.textContent = "→";

      const newSpan = document.createElement("span");
      newSpan.className = "new-name";
      newSpan.title = info.fileName;
      newSpan.textContent = info.fileName;

      names.append(oldSpan, arrow, newSpan);

      const actions = document.createElement("div");
      actions.className = "item-actions";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "move-btn";
      upBtn.textContent = "↑";
      upBtn.title = "Yukarı taşı";
      upBtn.disabled = idx === 0;
      upBtn.addEventListener("click", e => {
        e.stopPropagation();
        moveItem(idx, -1);
      });

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "move-btn";
      downBtn.textContent = "↓";
      downBtn.title = "Aşağı taşı";
      downBtn.disabled = idx === items.length - 1;
      downBtn.addEventListener("click", e => {
        e.stopPropagation();
        moveItem(idx, 1);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "move-btn remove";
      delBtn.textContent = "✕";
      delBtn.title = "Kaldır";
      delBtn.addEventListener("click", e => {
        e.stopPropagation();
        removeItem(idx);
      });

      actions.append(upBtn, downBtn, delBtn);
      li.append(names, actions);
      fileList.appendChild(li);
    });
  }

  function moveItem(idx, delta) {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    const [moved] = items.splice(idx, 1);
    items.splice(target, 0, moved);
    if (selectedIndex === idx) selectedIndex = target;
    else if (selectedIndex === target) selectedIndex = idx;
    renderList();
    updatePreview();
  }

  function removeItem(idx) {
    items.splice(idx, 1);
    if (items.length === 0) selectedIndex = -1;
    else if (selectedIndex >= items.length) selectedIndex = items.length - 1;
    renderList();
    updatePreview();
  }

  function addFiles(fileListObj) {
    const incoming = Array.from(fileListObj || []).filter(f => Utils.isImageFile(f));
    if (incoming.length === 0) return;
    incoming.sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true, sensitivity: "base" }));
    for (const file of incoming) {
      items.push({ file, id: Utils.createId() });
    }
    if (selectedIndex === -1) selectedIndex = 0;
    renderList();
    updatePreview();
  }

  function onSettingChanged() {
    syncLabelToggleState();
    Storage.save("etiketmatik_prefix", prefixInput.value);
    Storage.save("etiketmatik_start_num", startNumInput.value);
    Storage.save("etiketmatik_enable_label", enableLabelToggle.checked);
    Storage.save("etiketmatik_position", positionSelect.value);
    Storage.save("etiketmatik_style", styleSelect.value);
    Storage.save("etiketmatik_size", sizeSelect.value);
    renderList();
    updatePreview();
  }

  const prefixMemory = Utils.attachMemoryDropdown(prefixInput, "mem_etiketmatik_prefix", onSettingChanged);

  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener("change", () => {
    addFiles(fileInput.files);
    fileInput.value = "";
  });

  dropZone.addEventListener("dragover", e => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", e => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    addFiles(e.dataTransfer.files);
  });

  sortNatBtn.addEventListener("click", () => {
    items.sort((a, b) => a.file.name.localeCompare(b.file.name, "tr", { numeric: true, sensitivity: "base" }));
    selectedIndex = items.length > 0 ? 0 : -1;
    renderList();
    updatePreview();
  });

  clearFilesBtn.addEventListener("click", () => {
    items = [];
    selectedIndex = -1;
    renderList();
    updatePreview();
  });

  [startNumInput, enableLabelToggle, positionSelect, styleSelect, sizeSelect].forEach(el => {
    el.addEventListener("input", onSettingChanged);
    el.addEventListener("change", onSettingChanged);
  });

  fileList.tabIndex = 0;
  document.addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    if (items.length === 0 || selectedIndex < 0) return;

    const active = document.activeElement;
    if (
      active &&
      (active === splitResizer ||
        active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.tagName === "SELECT" ||
        active.isContentEditable)
    ) {
      return;
    }

    const delta = e.key === "ArrowRight" ? 1 : -1;
    const nextIndex = Math.max(0, Math.min(items.length - 1, selectedIndex + delta));
    e.preventDefault();
    if (nextIndex === selectedIndex) return;

    selectedIndex = nextIndex;
    renderList();
    updatePreview();
    const activeItem = fileList.querySelector(".file-item.active");
    if (activeItem) activeItem.scrollIntoView({ block: "nearest" });
  });

  const DEFAULT_LIST_WIDTH = 420;
  const MIN_LIST_WIDTH = 280;

  function setListWidth(px) {
    const maxW = Math.max(MIN_LIST_WIDTH, Math.floor(bottomGrid.getBoundingClientRect().width * 0.72));
    const clamped = Math.min(maxW, Math.max(MIN_LIST_WIDTH, Math.round(px)));
    bottomGrid.style.setProperty("--list-width", `${clamped}px`);
  }

  let isResizing = false;
  splitResizer.addEventListener("pointerdown", e => {
    isResizing = true;
    splitResizer.classList.add("dragging");
    document.body.classList.add("resizing");
    splitResizer.setPointerCapture(e.pointerId);
  });

  splitResizer.addEventListener("pointermove", e => {
    if (!isResizing) return;
    const rect = bottomGrid.getBoundingClientRect();
    setListWidth(e.clientX - rect.left);
  });

  function stopResize(e) {
    if (!isResizing) return;
    isResizing = false;
    splitResizer.classList.remove("dragging");
    document.body.classList.remove("resizing");
    if (e.pointerId !== undefined && splitResizer.hasPointerCapture(e.pointerId)) {
      splitResizer.releasePointerCapture(e.pointerId);
    }
  }

  splitResizer.addEventListener("pointerup", stopResize);
  splitResizer.addEventListener("pointercancel", stopResize);
  splitResizer.addEventListener("dblclick", () => setListWidth(DEFAULT_LIST_WIDTH));
  splitResizer.addEventListener("keydown", e => {
    const current = parseInt(getComputedStyle(bottomGrid).getPropertyValue("--list-width"), 10) || DEFAULT_LIST_WIDTH;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setListWidth(current - 24);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setListWidth(current + 24);
    }
  });

  function canvasToJpegBytes(canvas, quality = 0.92) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(async blob => {
        if (!blob) {
          reject(new Error("Görsel dönüştürülemedi"));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      }, "image/jpeg", quality);
    });
  }

  processBtn.addEventListener("click", async () => {
    if (items.length === 0 || isProcessing) return;
    prefixMemory.saveCurrent();
    isProcessing = true;
    processBtn.disabled = true;
    progressWrap.classList.remove("hidden");
    progressFill.style.width = "0%";
    progressText.textContent = `0 / ${items.length} işlendi`;

    const workCanvas = document.createElement("canvas");
    const zipEntries = [];
    const folderName = sanitizePrefix(prefixInput.value);
    const failedFiles = [];

    try {
      for (let i = 0; i < items.length; i++) {
        try {
          const info = getTargetInfo(i);
          const img = await loadImage(items[i].file);
          renderToCanvas(workCanvas, img, info.labelText);
          const bytes = await canvasToJpegBytes(workCanvas, 0.92);

          zipEntries.push({
            path: `${info.folderName}/${info.fileName}`,
            data: bytes
          });
        } catch {
          failedFiles.push(items[i].file.name);
        }

        const pct = Math.round(((i + 1) / items.length) * 100);
        progressFill.style.width = `${pct}%`;
        progressText.textContent = `${i + 1} / ${items.length} işlendi`;
      }

      if (zipEntries.length === 0) {
        progressText.textContent = "Hata: İşlenebilecek geçerli görsel bulunamadı.";
        return;
      }

      const zipBlob = ZipBuilder.buildZipBlob(zipEntries);
      const zipSuffix = enableLabelToggle.checked ? "etiketli" : "adlandirilmis";
      const zipFilename = `${folderName}_${zipSuffix}.zip`;
      const result = await Utils.saveBlob(zipBlob, zipFilename, "application/zip", ".zip", "ZIP Arşivi");

      if (result === "cancelled") {
        progressText.textContent = "Kayıt iptal edildi.";
      } else if (failedFiles.length > 0) {
        progressText.textContent = `Tamamlandı (${zipEntries.length} dosya ZIP'lendi, ${failedFiles.length} bozuk görsel atlandı).`;
      } else {
        progressText.textContent = `Tamamlandı! ${zipEntries.length} dosya ZIP olarak indirildi (${Utils.formatBytes(zipBlob.size)}).`;
      }
    } catch (err) {
      progressText.textContent = `Hata: ${err.message || "İşlem başarısız oldu."}`;
    } finally {
      isProcessing = false;
      processBtn.disabled = items.length === 0;
    }
  });

  function syncSettingsFromStorage() {
    if (isProcessing) return;
    let changed = false;

    const nextPrefix = Storage.load("etiketmatik_prefix", "İSG_Ceza");
    if (document.activeElement !== prefixInput && prefixInput.value !== nextPrefix) {
      prefixInput.value = nextPrefix;
      changed = true;
    }

    const nextStart = Storage.load("etiketmatik_start_num", "1");
    if (document.activeElement !== startNumInput && startNumInput.value !== nextStart) {
      startNumInput.value = nextStart;
      changed = true;
    }

    const nextEnable = Boolean(Storage.load("etiketmatik_enable_label", true));
    if (enableLabelToggle.checked !== nextEnable) {
      enableLabelToggle.checked = nextEnable;
      changed = true;
    }

    const nextPos = Storage.load("etiketmatik_position", "top-right");
    if (positionSelect.value !== nextPos) {
      positionSelect.value = nextPos;
      changed = true;
    }

    const nextStyle = Storage.load("etiketmatik_style", "print-box");
    if (styleSelect.value !== nextStyle) {
      styleSelect.value = nextStyle;
      changed = true;
    }

    const nextSize = Storage.load("etiketmatik_size", "medium");
    if (sizeSelect.value !== nextSize) {
      sizeSelect.value = nextSize;
      changed = true;
    }

    if (!changed) return;
    syncLabelToggleState();
    renderList();
    updatePreview();
  }

  window.addEventListener("focus", syncSettingsFromStorage);
  window.addEventListener("storage", e => {
    if (!e.key || e.key.startsWith("ofiskit_etiketmatik_")) {
      syncSettingsFromStorage();
    }
  });
})();
