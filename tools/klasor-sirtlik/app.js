(function () {
  const Storage = window.OfisKit?.Storage;
  const Utils = window.OfisKit?.Utils;
  const Exporter = window.OfisKit?.SpinePdfExport;

  if (!Storage || !Utils || !Exporter) {
    alert("Çekirdek modüller yüklenemedi. Sayfayı yenileyin.");
    return;
  }

  const presetSelect = document.getElementById("presetSelect");
  const themeSelect = document.getElementById("themeSelect");
  const widthMmInput = document.getElementById("widthMmInput");
  const heightMmInput = document.getElementById("heightMmInput");

  const addTextBtn = document.getElementById("addTextBtn");
  const addLogoBtn = document.getElementById("addLogoBtn");
  const addDividerBtn = document.getElementById("addDividerBtn");
  const logoFileInput = document.getElementById("logoFileInput");
  const elementList = document.getElementById("elementList");

  const emptyPropsState = document.getElementById("emptyPropsState");
  const textEditor = document.getElementById("textEditor");
  const elTextInput = document.getElementById("elTextInput");
  const elSizeInput = document.getElementById("elSizeInput");
  const sizeDecBtn = document.getElementById("sizeDecBtn");
  const sizeIncBtn = document.getElementById("sizeIncBtn");
  const elWidthRange = document.getElementById("elWidthRange");
  const elWidthVal = document.getElementById("elWidthVal");
  const elBoldInput = document.getElementById("elBoldInput");
  const elFilledInput = document.getElementById("elFilledInput");
  const elFillBetweenWrap = document.getElementById("elFillBetweenWrap");
  const elFillBetweenInput = document.getElementById("elFillBetweenInput");
  const centerTextXBtn = document.getElementById("centerTextXBtn");
  const centerTextYBtn = document.getElementById("centerTextYBtn");
  const alignTextTopBtn = document.getElementById("alignTextTopBtn");
  const alignTextBottomBtn = document.getElementById("alignTextBottomBtn");
  const centerTextBetweenBtn = document.getElementById("centerTextBetweenBtn");

  const logoEditor = document.getElementById("logoEditor");
  const logoWidthRange = document.getElementById("logoWidthRange");
  const logoWidthVal = document.getElementById("logoWidthVal");
  const centerLogoXBtn = document.getElementById("centerLogoXBtn");
  const centerLogoYBtn = document.getElementById("centerLogoYBtn");
  const centerLogoBetweenBtn = document.getElementById("centerLogoBetweenBtn");

  const dividerEditor = document.getElementById("dividerEditor");
  const divThicknessInput = document.getElementById("divThicknessInput");
  const divStyleSelect = document.getElementById("divStyleSelect");

  const addSpineBtn = document.getElementById("addSpineBtn");
  const dupSpineBtn = document.getElementById("dupSpineBtn");
  const delSpineBtn = document.getElementById("delSpineBtn");
  const clearQueueBtn = document.getElementById("clearQueueBtn");
  const queueCount = document.getElementById("queueCount");
  const spineQueue = document.getElementById("spineQueue");

  const orientationSelect = document.getElementById("orientationSelect");
  const printOrientationStyle = document.getElementById("printOrientationStyle");
  const cutLinesToggle = document.getElementById("cutLinesToggle");
  const sheetsViewport = document.getElementById("sheetsViewport");
  const statusMsg = document.getElementById("statusMsg");
  const printBtn = document.getElementById("printBtn");
  const pdfBtn = document.getElementById("pdfBtn");

  const PRESETS = {
    wide: { widthMm: 55, heightMm: 190 },
    narrow: { widthMm: 35, heightMm: 190 }
  };

  function createDefaultSpine() {
    return {
      id: Utils.createId(),
      preset: "wide",
      widthMm: 55,
      heightMm: 190,
      theme: "blue",
      elements: []
    };
  }

  const rawQueue = Storage.load("sirtlik_queue", null);
  const hasStoredQueue = Array.isArray(rawQueue) && rawQueue.length > 0 && Array.isArray(rawQueue[0]?.elements);
  let spines = hasStoredQueue ? rawQueue : [createDefaultSpine()];
  let selectedSpineIdx = 0;
  let selectedElIdx = -1;
  let lastSavedQueueJson = hasStoredQueue ? (localStorage.getItem(Storage.prefix + "sirtlik_queue") || "") : "";

  orientationSelect.value = Storage.load("sirtlik_orientation", "landscape");
  cutLinesToggle.checked = Boolean(Storage.load("sirtlik_cut_lines", true));
  if (!hasStoredQueue) persistQueue();

  function persistQueue() {
    const slim = spines.map(s => ({
      ...s,
      elements: (s.elements || []).filter(el => el.type !== "image")
    }));
    const ok = Storage.save("sirtlik_queue", slim);
    if (ok) {
      lastSavedQueueJson = JSON.stringify(slim);
    } else {
      statusMsg.style.color = "var(--danger)";
      statusMsg.textContent = "Tarayıcı belleği dolu! Değişiklikler kaydedilemedi.";
    }
  }

  function getActiveSpine() {
    return spines[selectedSpineIdx] || spines[0];
  }

  function getActiveElement() {
    const s = getActiveSpine();
    if (!s || selectedElIdx < 0 || selectedElIdx >= s.elements.length) return null;
    return s.elements[selectedElIdx];
  }

  function getDimensionLimits() {
    return orientationSelect.value === "portrait"
      ? { maxW: 190, maxH: 277 }
      : { maxW: 277, maxH: 190 };
  }

  function syncDimensionLimits() {
    const { maxW, maxH } = getDimensionLimits();
    widthMmInput.max = String(maxW);
    heightMmInput.max = String(maxH);
    const s = getActiveSpine();
    if (s) {
      s.widthMm = Math.max(20, Math.min(maxW, Number(s.widthMm) || 55));
      s.heightMm = Math.max(50, Math.min(maxH, Number(s.heightMm) || 190));
      widthMmInput.value = s.widthMm;
      heightMmInput.value = s.heightMm;
    }
  }

  function updatePrintOrientation(savePref = false) {
    const ori = orientationSelect.value === "portrait" ? "portrait" : "landscape";
    if (savePref) Storage.save("sirtlik_orientation", ori);
    printOrientationStyle.textContent = `@media print { @page { size: A4 ${ori}; margin: 0; } }`;
    syncDimensionLimits();
  }

  function syncSpineSettingsToForm() {
    const s = getActiveSpine();
    if (!s) return;
    presetSelect.value = s.preset || "wide";
    const isCustom = presetSelect.value === "custom";
    widthMmInput.disabled = !isCustom;
    heightMmInput.disabled = !isCustom;
    widthMmInput.value = s.widthMm || 55;
    heightMmInput.value = s.heightMm || 190;
    themeSelect.value = s.theme || "blue";
    delSpineBtn.disabled = spines.length <= 1;
  }

  function syncElementEditor() {
    const el = getActiveElement();
    textEditor.classList.add("hidden");
    logoEditor.classList.add("hidden");
    dividerEditor.classList.add("hidden");

    if (!el) {
      emptyPropsState.classList.remove("hidden");
      return;
    }
    emptyPropsState.classList.add("hidden");

    if (el.type === "text") {
      textEditor.classList.remove("hidden");
      if (document.activeElement !== elTextInput) {
        elTextInput.value = el.text || "";
      }
      elSizeInput.value = el.fontSize || 14;
      const wPct = el.widthPct || 90;
      elWidthRange.value = wPct;
      elWidthVal.textContent = wPct + "%";
      elBoldInput.checked = Boolean(el.bold);
      elFilledInput.checked = Boolean(el.filled);
      elFillBetweenWrap.classList.toggle("disabled", !el.filled);
      elFillBetweenInput.disabled = !el.filled;
      elFillBetweenInput.checked = Boolean(el.fillBetween);

      const isFillBetween = Boolean(el.filled && el.fillBetween);
      elWidthRange.disabled = isFillBetween;
      centerTextXBtn.disabled = isFillBetween;
      centerTextYBtn.disabled = isFillBetween;
      alignTextTopBtn.disabled = isFillBetween;
      alignTextBottomBtn.disabled = isFillBetween;
      centerTextBetweenBtn.disabled = isFillBetween;

      const currentAlign = el.align || "center";
      document.querySelectorAll(".align-btn").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.align === currentAlign);
      });
    } else if (el.type === "image") {
      logoEditor.classList.remove("hidden");
      const wPct = el.widthPct || 60;
      logoWidthRange.value = wPct;
      logoWidthVal.textContent = wPct + "%";
    } else if (el.type === "divider") {
      dividerEditor.classList.remove("hidden");
      divThicknessInput.value = el.thickness ?? 0.5;
      divStyleSelect.value = el.style || "solid";
    }
  }

  function renderElementList() {
    const s = getActiveSpine();
    elementList.innerHTML = "";
    if (!s || !s.elements.length) return;

    s.elements.forEach((el, idx) => {
      const row = document.createElement("div");
      row.className = "block-item" + (idx === selectedElIdx ? " active" : "");

      const lbl = document.createElement("span");
      lbl.className = "block-label";
      if (el.type === "divider") {
        lbl.textContent = `— Ara Bölme (${el.thickness ?? 0.5} mm)`;
      } else if (el.type === "image") {
        lbl.textContent = `🖼️ Logo (${el.widthPct || 60}%)`;
      } else {
        const preview = (el.text || "").replace(/\s+/g, " ").trim();
        lbl.textContent = `T: ${preview || "(Boş metin)"}`;
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger";
      delBtn.style.padding = "2px 6px";
      delBtn.textContent = "✕";
      delBtn.onclick = e => {
        e.stopPropagation();
        s.elements.splice(idx, 1);
        if (selectedElIdx >= s.elements.length) selectedElIdx = s.elements.length - 1;
        onDataChanged();
      };

      row.append(lbl, delBtn);
      row.onclick = () => {
        selectedElIdx = idx;
        renderElementList();
        syncElementEditor();
        renderSheets();
      };
      elementList.appendChild(row);
    });
  }

  function getSpineSummaryTitle(spine) {
    const firstText = (spine.elements || []).find(e => e.type === "text" && (e.text || "").trim());
    if (firstText) return firstText.text.replace(/\s+/g, " ").trim();
    return spine.elements.length ? `${spine.elements.length} öğe` : "Boş";
  }

  function renderQueue() {
    queueCount.textContent = spines.length;
    spineQueue.innerHTML = "";
    delSpineBtn.disabled = spines.length <= 1;

    spines.forEach((s, idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "spine-chip" + (idx === selectedSpineIdx ? " active" : "");
      chip.textContent = `${idx + 1}. ${getSpineSummaryTitle(s)}`;
      chip.title = `${s.widthMm}×${s.heightMm} mm`;
      chip.onclick = () => {
        selectedSpineIdx = idx;
        selectedElIdx = spines[idx].elements.length ? 0 : -1;
        onSpineSelectionChanged();
      };
      spineQueue.appendChild(chip);
    });
  }

  function attachDragHandler(domEl, innerContainer, spineIdx, elIdx, isDivider) {
    domEl.addEventListener("pointerdown", e => {
      e.preventDefault();
      e.stopPropagation();
      if (domEl.setPointerCapture) {
        try { domEl.setPointerCapture(e.pointerId); } catch {}
      }
      const needFullRerender = selectedSpineIdx !== spineIdx || selectedElIdx !== elIdx;
      selectedSpineIdx = spineIdx;
      selectedElIdx = elIdx;

      if (needFullRerender) {
        syncSpineSettingsToForm();
        renderElementList();
        syncElementEditor();
        renderQueue();
      }

      const rect = innerContainer.getBoundingClientRect();
      const targetEl = spines[spineIdx].elements[elIdx];

      function onMove(ev) {
        const ny = Math.round(Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height)) * 10000) / 10000;
        targetEl.y = ny;
        domEl.style.top = (ny * 100) + "%";

        if (!isDivider) {
          const nx = Math.round(Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)) * 10000) / 10000;
          targetEl.x = nx;
          domEl.style.left = (nx * 100) + "%";
        }
      }

      function onUp() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        persistQueue();
        if (needFullRerender || isDivider) renderSheets();
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
  }

  function fitSheetsToViewport() {
    const wraps = sheetsViewport.querySelectorAll(".sheet-scale-wrap");
    if (!wraps.length) return;
    const style = getComputedStyle(sheetsViewport);
    const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const availW = Math.max(240, sheetsViewport.clientWidth - padX);
    const availH = Math.max(200, sheetsViewport.clientHeight - padY);
    const isLandscape = orientationSelect.value !== "portrait";

    wraps.forEach(wrap => {
      const sheet = wrap.querySelector(".a4-sheet");
      if (!sheet) return;
      const natW = sheet.offsetWidth;
      const natH = sheet.offsetHeight;
      if (!natW || !natH) return;
      const scale = isLandscape
        ? Math.min(1, availW / natW, availH / natH)
        : Math.min(1, availW / natW);
      sheet.style.transform = scale < 1 ? `scale(${scale})` : "none";
      wrap.style.width = Math.round(natW * scale) + "px";
      wrap.style.height = Math.round(natH * scale) + "px";
    });
  }

  function renderSheets() {
    sheetsViewport.innerHTML = "";
    const ori = orientationSelect.value === "portrait" ? "portrait" : "landscape";
    const sheets = Exporter.packSpinesToSheets(spines, ori);
    const showCut = cutLinesToggle.checked;

    sheets.forEach(rows => {
      const wrap = document.createElement("div");
      wrap.className = "sheet-scale-wrap";

      const sheetEl = document.createElement("div");
      sheetEl.className = "a4-sheet" + (ori === "portrait" ? " portrait" : "");

      rows.forEach(row => {
        const rowEl = document.createElement("div");
        rowEl.className = "a4-row";

        row.items.forEach(item => {
          const { spine, wMm, hMm } = item;
          const spineIdx = spines.indexOf(spine);
          const isSelectedSpine = spineIdx === selectedSpineIdx;
          const theme = Exporter.THEMES[spine.theme] || Exporter.THEMES.blue;

          const box = document.createElement("div");
          box.className = "spine-box" + (showCut ? " cut-lines" : "") + (isSelectedSpine ? " selected-spine" : "");
          box.style.width = wMm + "mm";
          box.style.height = hMm + "mm";
          box.style.padding = "2.5mm";

          box.addEventListener("click", () => {
            if (selectedSpineIdx !== spineIdx) {
              selectedSpineIdx = spineIdx;
              selectedElIdx = spine.elements.length ? 0 : -1;
              onSpineSelectionChanged();
            }
          });

          const inner = document.createElement("div");
          inner.className = "spine-inner";
          inner.style.border = `0.5mm solid ${theme.hex}`;

          (spine.elements || []).forEach((el, elIdx) => {
            const isSel = isSelectedSpine && elIdx === selectedElIdx;

            if (el.type === "divider") {
              const wrapDiv = document.createElement("div");
              wrapDiv.className = "spine-el-divider" + (isSel ? " spine-el-selected" : "");
              wrapDiv.style.top = ((el.y ?? 0.5) * 100) + "%";

              const line = document.createElement("div");
              line.className = "spine-el-divider-line";
              const tMm = Math.max(0.2, Math.min(5, Number(el.thickness) || 0.5));
              line.style.borderTop = `${tMm}mm ${el.style === "dashed" ? "dashed" : "solid"} ${theme.hex}`;

              wrapDiv.appendChild(line);
              attachDragHandler(wrapDiv, inner, spineIdx, elIdx, true);
              inner.appendChild(wrapDiv);
            } else if (el.type === "image" && el.dataUrl) {
              const wrapImg = document.createElement("div");
              wrapImg.className = "spine-el-image" + (isSel ? " spine-el-selected" : "");
              wrapImg.style.left = ((el.x ?? 0.5) * 100) + "%";
              wrapImg.style.top = ((el.y ?? 0.5) * 100) + "%";
              wrapImg.style.width = (el.widthPct || 60) + "%";

              const img = document.createElement("img");
              img.src = el.dataUrl;
              wrapImg.appendChild(img);

              attachDragHandler(wrapImg, inner, spineIdx, elIdx, false);
              inner.appendChild(wrapImg);
            } else if (el.type === "text") {
              const txtEl = document.createElement("div");
              const isFillBetween = Boolean(el.filled && el.fillBetween);
              txtEl.className = "spine-el-text" + (isFillBetween ? " fill-between" : "") + (isSel ? " spine-el-selected" : "");

              if (isFillBetween) {
                const { topBound, bottomBound } = getBoundsForY(spine, el.y ?? 0.5);
                txtEl.style.top = (topBound * 100) + "%";
                txtEl.style.height = ((bottomBound - topBound) * 100) + "%";
              } else {
                txtEl.style.left = ((el.x ?? 0.5) * 100) + "%";
                txtEl.style.top = ((el.y ?? 0.5) * 100) + "%";
                txtEl.style.width = (el.widthPct || 90) + "%";
              }

              txtEl.style.fontSize = (Number(el.fontSize) || 14) + "pt";
              txtEl.style.fontWeight = el.bold ? "700" : "400";
              txtEl.style.textAlign = el.align || "center";
              if (el.filled) {
                txtEl.style.background = theme.hex;
                txtEl.style.color = "#ffffff";
              } else {
                txtEl.style.color = "#0f172a";
              }
              txtEl.textContent = el.text || "";

              if (isSel && !isFillBetween) {
                const handle = document.createElement("div");
                handle.className = "spine-resize-handle";
                handle.title = "Kutu genişliğini ayarla";
                handle.addEventListener("pointerdown", e => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (handle.setPointerCapture) {
                    try { handle.setPointerCapture(e.pointerId); } catch {}
                  }
                  const innerRect = inner.getBoundingClientRect();
                  const startX = e.clientX;
                  const startW = el.widthPct || 90;
                  function onMove(ev) {
                    const deltaPct = ((ev.clientX - startX) / innerRect.width) * 200;
                    const nextW = Math.max(20, Math.min(100, Math.round(startW + deltaPct)));
                    el.widthPct = nextW;
                    txtEl.style.width = nextW + "%";
                    elWidthRange.value = nextW;
                    elWidthVal.textContent = nextW + "%";
                  }
                  function onUp() {
                    window.removeEventListener("pointermove", onMove);
                    window.removeEventListener("pointerup", onUp);
                    window.removeEventListener("pointercancel", onUp);
                    persistQueue();
                  }
                  window.addEventListener("pointermove", onMove);
                  window.addEventListener("pointerup", onUp);
                  window.addEventListener("pointercancel", onUp);
                });
                txtEl.appendChild(handle);
              }

              if (!isFillBetween) {
                attachDragHandler(txtEl, inner, spineIdx, elIdx, false);
              } else {
                txtEl.style.cursor = "pointer";
                txtEl.addEventListener("click", e => {
                  e.stopPropagation();
                  selectedSpineIdx = spineIdx;
                  selectedElIdx = elIdx;
                  syncSpineSettingsToForm();
                  renderElementList();
                  syncElementEditor();
                  renderQueue();
                  renderSheets();
                });
              }
              inner.appendChild(txtEl);
            }
          });

          box.appendChild(inner);
          rowEl.appendChild(box);
        });

        sheetEl.appendChild(rowEl);
      });

      wrap.appendChild(sheetEl);
      sheetsViewport.appendChild(wrap);
    });

    fitSheetsToViewport();
  }

  function onDataChanged() {
    persistQueue();
    renderElementList();
    syncElementEditor();
    renderQueue();
    renderSheets();
  }

  function onSpineSelectionChanged() {
    persistQueue();
    syncSpineSettingsToForm();
    renderElementList();
    syncElementEditor();
    renderQueue();
    renderSheets();
  }

  function fileToPngDataUrl(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxW = 800;
        const scale = Math.min(1, maxW / img.naturalWidth);
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: canvas.toDataURL("image/png"), aspect: h / w });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Logo görseli okunamadı."));
      };
      img.src = url;
    });
  }

  window.addEventListener("resize", fitSheetsToViewport);

  presetSelect.addEventListener("change", () => {
    const s = getActiveSpine();
    if (!s) return;
    s.preset = presetSelect.value;
    const isCustom = s.preset === "custom";
    widthMmInput.disabled = !isCustom;
    heightMmInput.disabled = !isCustom;
    if (PRESETS[s.preset]) {
      s.widthMm = PRESETS[s.preset].widthMm;
      s.heightMm = PRESETS[s.preset].heightMm;
      widthMmInput.value = s.widthMm;
      heightMmInput.value = s.heightMm;
    }
    onDataChanged();
  });

  themeSelect.addEventListener("change", () => {
    const s = getActiveSpine();
    if (!s) return;
    s.theme = themeSelect.value;
    onDataChanged();
  });

  [widthMmInput, heightMmInput].forEach(el => {
    el.addEventListener("input", () => {
      const s = getActiveSpine();
      if (!s) return;
      const { maxW, maxH } = getDimensionLimits();
      s.widthMm = Math.max(20, Math.min(maxW, Number(widthMmInput.value) || 55));
      s.heightMm = Math.max(50, Math.min(maxH, Number(heightMmInput.value) || 190));
      onDataChanged();
    });
  });

  addTextBtn.addEventListener("click", () => {
    const s = getActiveSpine();
    if (!s) return;
    s.elements.push({
      id: Utils.createId(),
      type: "text",
      text: "Yeni Metin",
      x: 0.5,
      y: Math.min(0.85, 0.2 + s.elements.length * 0.12),
      widthPct: 90,
      align: "center",
      fontSize: 14,
      bold: true,
      filled: false
    });
    selectedElIdx = s.elements.length - 1;
    onDataChanged();
    elTextInput.focus();
    elTextInput.select();
  });

  addLogoBtn.addEventListener("click", () => {
    logoFileInput.value = "";
    logoFileInput.click();
  });

  logoFileInput.addEventListener("change", async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl, aspect } = await fileToPngDataUrl(file);
      const s = getActiveSpine();
      if (!s) return;
      s.elements.push({
        id: Utils.createId(),
        type: "image",
        dataUrl,
        aspect,
        x: 0.5,
        y: 0.18,
        widthPct: 60
      });
      selectedElIdx = s.elements.length - 1;
      onDataChanged();
      statusMsg.style.color = "var(--muted)";
      statusMsg.textContent = "Logo eklendi (Not: Logolar tarayıcı belleğinde saklanmaz, sayfa yenilenirse tekrar eklenmelidir).";
    } catch (err) {
      statusMsg.style.color = "var(--danger)";
      statusMsg.textContent = err.message;
    }
  });

  addDividerBtn.addEventListener("click", () => {
    const s = getActiveSpine();
    if (!s) return;
    s.elements.push({
      id: Utils.createId(),
      type: "divider",
      y: 0.5,
      thickness: 0.5,
      style: "solid"
    });
    selectedElIdx = s.elements.length - 1;
    onDataChanged();
  });

  elTextInput.addEventListener("input", () => {
    const el = getActiveElement();
    if (!el || el.type !== "text") return;
    el.text = elTextInput.value;
    persistQueue();
    renderElementList();
    renderQueue();
    renderSheets();
  });

  document.querySelectorAll(".align-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const el = getActiveElement();
      if (!el || el.type !== "text") return;
      el.align = btn.dataset.align;
      onDataChanged();
    });
  });

  function updateFontSize(newSize) {
    const el = getActiveElement();
    if (!el || el.type !== "text") return;
    el.fontSize = Math.max(6, Math.min(48, Math.round(newSize)));
    onDataChanged();
  }

  elSizeInput.addEventListener("input", () => {
    const val = parseInt(elSizeInput.value, 10);
    if (!Number.isNaN(val) && val >= 6) {
      const el = getActiveElement();
      if (!el || el.type !== "text") return;
      el.fontSize = Math.max(6, Math.min(48, val));
      persistQueue();
      renderSheets();
    }
  });
  elSizeInput.addEventListener("change", () => updateFontSize(Number(elSizeInput.value) || 14));
  elSizeInput.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      updateFontSize(Number(elSizeInput.value) || 14);
    }
  });
  sizeDecBtn.addEventListener("click", () => updateFontSize((Number(elSizeInput.value) || 14) - 1));
  sizeIncBtn.addEventListener("click", () => updateFontSize((Number(elSizeInput.value) || 14) + 1));

  [elBoldInput, elFilledInput, elFillBetweenInput].forEach(chk => {
    chk.addEventListener("change", () => {
      const el = getActiveElement();
      if (!el || el.type !== "text") return;
      el.bold = elBoldInput.checked;
      el.filled = elFilledInput.checked;
      el.fillBetween = elFilledInput.checked ? elFillBetweenInput.checked : false;
      onDataChanged();
    });
  });

  function getBoundsForY(spine, curY) {
    const dividers = (spine.elements || [])
      .filter(item => item.type === "divider")
      .map(item => item.y ?? 0.5)
      .sort((a, b) => a - b);

    let topBound = 0;
    let bottomBound = 1;
    for (const dy of dividers) {
      if (dy < curY - 0.005) topBound = dy;
      else if (dy > curY + 0.005 && bottomBound === 1) bottomBound = dy;
    }
    return { topBound, bottomBound };
  }

  function centerBetweenDividers(spine, el) {
    const { topBound, bottomBound } = getBoundsForY(spine, el.y ?? 0.5);
    el.x = 0.5;
    el.y = (topBound + bottomBound) / 2;
  }

  elWidthRange.addEventListener("input", () => {
    const el = getActiveElement();
    if (!el || el.type !== "text") return;
    el.widthPct = Number(elWidthRange.value) || 90;
    elWidthVal.textContent = el.widthPct + "%";
    onDataChanged();
  });

  centerTextXBtn.addEventListener("click", () => {
    const el = getActiveElement();
    if (!el || el.type !== "text") return;
    el.x = 0.5;
    onDataChanged();
  });

  centerTextYBtn.addEventListener("click", () => {
    const el = getActiveElement();
    if (!el || el.type !== "text") return;
    el.y = 0.5;
    onDataChanged();
  });

  alignTextTopBtn.addEventListener("click", () => {
    const el = getActiveElement();
    if (!el || el.type !== "text") return;
    const domEl = sheetsViewport.querySelector(".spine-box.selected-spine .spine-el-text.spine-el-selected");
    const innerEl = domEl?.closest(".spine-inner");
    const halfRatio = (domEl && innerEl && innerEl.clientHeight) ? (domEl.offsetHeight / 2) / innerEl.clientHeight : 0.04;
    el.y = Math.max(0, Math.min(0.5, halfRatio));
    onDataChanged();
  });

  alignTextBottomBtn.addEventListener("click", () => {
    const el = getActiveElement();
    if (!el || el.type !== "text") return;
    const domEl = sheetsViewport.querySelector(".spine-box.selected-spine .spine-el-text.spine-el-selected");
    const innerEl = domEl?.closest(".spine-inner");
    const halfRatio = (domEl && innerEl && innerEl.clientHeight) ? (domEl.offsetHeight / 2) / innerEl.clientHeight : 0.04;
    el.y = Math.max(0.5, Math.min(1, 1 - halfRatio));
    onDataChanged();
  });

  centerTextBetweenBtn.addEventListener("click", () => {
    const el = getActiveElement();
    if (!el || el.type !== "text") return;
    centerBetweenDividers(getActiveSpine(), el);
    onDataChanged();
  });

  logoWidthRange.addEventListener("input", () => {
    const el = getActiveElement();
    if (!el || el.type !== "image") return;
    el.widthPct = Number(logoWidthRange.value) || 60;
    logoWidthVal.textContent = el.widthPct + "%";
    onDataChanged();
  });

  centerLogoXBtn.addEventListener("click", () => {
    const el = getActiveElement();
    if (!el || el.type !== "image") return;
    el.x = 0.5;
    onDataChanged();
  });

  centerLogoYBtn.addEventListener("click", () => {
    const el = getActiveElement();
    if (!el || el.type !== "image") return;
    el.y = 0.5;
    onDataChanged();
  });

  centerLogoBetweenBtn.addEventListener("click", () => {
    const el = getActiveElement();
    if (!el || el.type !== "image") return;
    centerBetweenDividers(getActiveSpine(), el);
    onDataChanged();
  });

  divThicknessInput.addEventListener("input", () => {
    const el = getActiveElement();
    if (!el || el.type !== "divider") return;
    el.thickness = Math.max(0.2, Math.min(5, Number(divThicknessInput.value) || 0.5));
    onDataChanged();
  });

  divStyleSelect.addEventListener("change", () => {
    const el = getActiveElement();
    if (!el || el.type !== "divider") return;
    el.style = divStyleSelect.value;
    onDataChanged();
  });

  addSpineBtn.addEventListener("click", () => {
    const newSpine = createDefaultSpine();
    const cur = getActiveSpine();
    if (cur) {
      newSpine.preset = cur.preset;
      newSpine.widthMm = cur.widthMm;
      newSpine.heightMm = cur.heightMm;
      newSpine.theme = cur.theme;
    }
    spines.push(newSpine);
    selectedSpineIdx = spines.length - 1;
    selectedElIdx = -1;
    onSpineSelectionChanged();
  });

  dupSpineBtn.addEventListener("click", () => {
    const cur = getActiveSpine();
    if (!cur) return;
    const copy = JSON.parse(JSON.stringify(cur));
    copy.id = Utils.createId();
    copy.elements.forEach(el => { el.id = Utils.createId(); });
    spines.splice(selectedSpineIdx + 1, 0, copy);
    selectedSpineIdx = selectedSpineIdx + 1;
    selectedElIdx = copy.elements.length ? 0 : -1;
    onSpineSelectionChanged();
  });

  delSpineBtn.addEventListener("click", () => {
    if (spines.length <= 1) return;
    spines.splice(selectedSpineIdx, 1);
    if (selectedSpineIdx >= spines.length) selectedSpineIdx = spines.length - 1;
    selectedElIdx = spines[selectedSpineIdx].elements.length ? 0 : -1;
    onSpineSelectionChanged();
  });

  clearQueueBtn.addEventListener("click", () => {
    const hasContent = spines.length > 1 || (spines[0]?.elements?.length || 0) > 0;
    if (hasContent && !confirm("Tüm sırtlık tasarımları sıfırlanıp tek bir boş sırtlık oluşturulacak. Emin misiniz?")) {
      return;
    }
    spines = [createDefaultSpine()];
    selectedSpineIdx = 0;
    selectedElIdx = -1;
    onSpineSelectionChanged();
  });

  orientationSelect.addEventListener("change", () => {
    updatePrintOrientation(true);
    persistQueue();
    renderSheets();
  });

  cutLinesToggle.addEventListener("change", () => {
    Storage.save("sirtlik_cut_lines", cutLinesToggle.checked);
    renderSheets();
  });
  printBtn.addEventListener("click", () => window.print());

  pdfBtn.addEventListener("click", async () => {
    pdfBtn.disabled = true;
    statusMsg.style.color = "var(--muted)";
    statusMsg.textContent = "A4 PDF hazırlanıyor...";

    try {
      const ori = orientationSelect.value === "portrait" ? "portrait" : "landscape";
      const pdfBytes = await Exporter.buildPdf(spines, cutLinesToggle.checked, ori);
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const dateStr = Utils.formatDateCompact(Utils.todayISO());
      const res = await Utils.saveBlob(blob, `Klasor_Sirtlik_${dateStr}.pdf`, "application/pdf", ".pdf", "PDF Dosyası");
      if (res === "cancelled") {
        statusMsg.textContent = "Kayıt iptal edildi.";
      } else {
        statusMsg.style.color = "var(--success)";
        statusMsg.textContent = `Hazır (${Utils.formatBytes(pdfBytes.byteLength)})`;
      }
    } catch (err) {
      statusMsg.style.color = "var(--danger)";
      statusMsg.textContent = "Hata: " + (err.message || String(err));
    } finally {
      pdfBtn.disabled = false;
    }
  });

  function syncFromStorage() {
    const raw = localStorage.getItem(Storage.prefix + "sirtlik_queue");
    const nextOri = Storage.load("sirtlik_orientation", "landscape");
    const nextCut = Boolean(Storage.load("sirtlik_cut_lines", true));
    let changed = false;

    if (raw !== lastSavedQueueJson) {
      const fresh = Storage.load("sirtlik_queue", null);
      spines = (Array.isArray(fresh) && fresh.length > 0 && Array.isArray(fresh[0]?.elements))
        ? fresh
        : [createDefaultSpine()];
      selectedSpineIdx = 0;
      selectedElIdx = spines[0].elements.length ? 0 : -1;
      lastSavedQueueJson = raw;
      changed = true;
    }

    if (orientationSelect.value !== nextOri) {
      orientationSelect.value = nextOri;
      updatePrintOrientation();
      changed = true;
    }
    if (cutLinesToggle.checked !== nextCut) {
      cutLinesToggle.checked = nextCut;
      changed = true;
    }

    if (changed) {
      syncSpineSettingsToForm();
      renderElementList();
      syncElementEditor();
      renderQueue();
      renderSheets();
    }
  }

  window.addEventListener("focus", syncFromStorage);
  window.addEventListener("storage", syncFromStorage);

  updatePrintOrientation();
  syncSpineSettingsToForm();
  renderElementList();
  syncElementEditor();
  renderQueue();
  renderSheets();
})();
