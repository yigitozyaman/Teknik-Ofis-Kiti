(function () {
  const Storage = window.OfisKit?.Storage;
  const Utils = window.OfisKit?.Utils;

  if (!Storage || !Utils) {
    alert("Çekirdek modüller yüklenemedi. Sayfayı yenileyin.");
    return;
  }

  const STORAGE_KEY = "tarama_logs";

  const GROUP_PALETTE = [
    { bg: "#dbeafe", color: "#1e40af", border: "#bfdbfe" },
    { bg: "#dcfce7", color: "#166534", border: "#bbf7d0" },
    { bg: "#ede9fe", color: "#5b21b6", border: "#ddd6fe" },
    { bg: "#ccfbf1", color: "#115e59", border: "#99f6e4" },
    { bg: "#fce7f3", color: "#9d174d", border: "#fbcfe8" },
    { bg: "#e0e7ff", color: "#3730a3", border: "#c7d2fe" }
  ];

  const logTotalInfo = document.getElementById("logTotalInfo");
  const tableStatus = document.getElementById("tableStatus");
  const backupAllBtn = document.getElementById("backupAllBtn");
  const backupSelectedBtn = document.getElementById("backupSelectedBtn");
  const restoreBackupBtn = document.getElementById("restoreBackupBtn");
  const restoreFileInput = document.getElementById("restoreFileInput");

  const logDropzone = document.getElementById("logDropzone");
  const logFileInput = document.getElementById("logFileInput");
  const searchInput = document.getElementById("searchInput");
  const sortSelect = document.getElementById("sortSelect");

  const selectGroupBtn = document.getElementById("selectGroupBtn");
  const clearSelectionBtn = document.getElementById("clearSelectionBtn");
  const resetBackupFlagBtn = document.getElementById("resetBackupFlagBtn");
  const addManualLogBtn = document.getElementById("addManualLogBtn");
  const deleteSelectedLogsBtn = document.getElementById("deleteSelectedLogsBtn");
  const deleteAllLogsBtn = document.getElementById("deleteAllLogsBtn");

  const groupBar = document.getElementById("groupBar");
  const groupChips = document.getElementById("groupChips");
  const logTableBody = document.getElementById("logTableBody");
  const logEmptyState = document.getElementById("logEmptyState");

  const importModeModal = document.getElementById("importModeModal");
  const importModeDesc = document.getElementById("importModeDesc");
  const importAppendBtn = document.getElementById("importAppendBtn");
  const importReplaceBtn = document.getElementById("importReplaceBtn");
  const importCancelBtn = document.getElementById("importCancelBtn");

  function splitFileNameAndExt(rawName) {
    const str = String(rawName || "").trim();
    const m = str.match(/^(.*)\.([a-zA-Z0-9]{1,8})$/);
    if (m && m[1]) {
      return { baseName: m[1], ext: m[2].toUpperCase() };
    }
    return { baseName: str, ext: "" };
  }

  function normalizeRecord(r, forcedGroup = null) {
    return {
      id: r?.id || Utils.createId(),
      fileName: String(r?.fileName || ""),
      ext: String(r?.ext || "").replace(/^\./, "").trim().toUpperCase(),
      fileDate: String(r?.fileDate || ""),
      addedAt: String(r?.addedAt || ""),
      backupGroup: forcedGroup !== null ? forcedGroup : String(r?.backupGroup || "")
    };
  }

  const rawStoredLogs = Storage.load(STORAGE_KEY, []);
  let logs = Array.isArray(rawStoredLogs) ? rawStoredLogs.map(r => normalizeRecord(r)) : [];
  if (Array.isArray(rawStoredLogs) && JSON.stringify(rawStoredLogs) !== JSON.stringify(logs)) {
    Storage.save(STORAGE_KEY, logs);
  }
  const selectedIds = new Set();
  let activeGroupFilter = "all";
  let pendingImport = null;
  let statusTimer = null;

  function showStatus(msg, isError = false) {
    tableStatus.style.color = isError ? "var(--danger)" : "var(--success)";
    tableStatus.textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { tableStatus.textContent = ""; }, 4000);
  }

  function getGroupStyle(groupName) {
    let hash = 0;
    for (let i = 0; i < groupName.length; i++) {
      hash = (hash * 31 + groupName.charCodeAt(i)) >>> 0;
    }
    return GROUP_PALETTE[hash % GROUP_PALETTE.length];
  }

  function pruneSelectedIds() {
    const validIds = new Set(logs.map(x => x.id));
    selectedIds.forEach(id => {
      if (!validIds.has(id)) selectedIds.delete(id);
    });
  }

  function saveLogs() {
    const ok = Storage.save(STORAGE_KEY, logs);
    updateCounters();
    return ok;
  }

  function getGroupIndexMap() {
    const map = new Map();
    let idx = 1;
    for (const e of logs) {
      if (e.backupGroup && !map.has(e.backupGroup)) {
        map.set(e.backupGroup, idx++);
      }
    }
    return map;
  }

  function getGroupDots(groupIndex) {
    if (groupIndex <= 4) return "•".repeat(groupIndex);
    return `${groupIndex}•`;
  }

  function updateCounters(visibleCount = logs.length) {
    logTotalInfo.textContent = visibleCount !== logs.length
      ? `${visibleCount} / ${logs.length} Kayıt`
      : `${logs.length} Kayıt`;
    const backedCount = logs.filter(e => Boolean(e.backupGroup)).length;
    selectGroupBtn.disabled = visibleCount === 0;
    clearSelectionBtn.disabled = selectedIds.size === 0;
    resetBackupFlagBtn.disabled = backedCount === 0;
    backupAllBtn.disabled = logs.length === 0;
    backupSelectedBtn.disabled = selectedIds.size === 0;
    deleteSelectedLogsBtn.disabled = selectedIds.size === 0;
    deleteAllLogsBtn.disabled = logs.length === 0;
  }

  function renderGroupBar() {
    const groupIdxMap = getGroupIndexMap();
    const counts = new Map();
    let unbackedCount = 0;
    logs.forEach(e => {
      if (!e.backupGroup) {
        unbackedCount++;
      } else {
        counts.set(e.backupGroup, (counts.get(e.backupGroup) || 0) + 1);
      }
    });

    if (logs.length === 0) {
      groupBar.classList.add("hidden");
      activeGroupFilter = "all";
      return;
    }

    if (activeGroupFilter !== "all" && activeGroupFilter !== "__unbacked__" && !counts.has(activeGroupFilter)) {
      activeGroupFilter = "all";
    }

    groupBar.classList.remove("hidden");
    groupChips.innerHTML = "";

    const allChip = document.createElement("button");
    allChip.type = "button";
    allChip.className = "group-chip" + (activeGroupFilter === "all" ? " active" : "");
    allChip.textContent = `Tümü (${logs.length})`;
    allChip.onclick = () => {
      if (activeGroupFilter !== "all") selectedIds.clear();
      activeGroupFilter = "all";
      renderAll();
    };
    groupChips.appendChild(allChip);

    if (unbackedCount > 0) {
      const unbChip = document.createElement("button");
      unbChip.type = "button";
      unbChip.className = "group-chip" + (activeGroupFilter === "__unbacked__" ? " active" : "");
      unbChip.textContent = `○ Yedeksiz (${unbackedCount})`;
      unbChip.onclick = () => {
        if (activeGroupFilter !== "__unbacked__") selectedIds.clear();
        activeGroupFilter = "__unbacked__";
        renderAll();
      };
      groupChips.appendChild(unbChip);
    }

    counts.forEach((cnt, groupName) => {
      const chip = document.createElement("span");
      chip.className = "group-chip" + (activeGroupFilter === groupName ? " active" : "");

      const st = getGroupStyle(groupName);
      const dots = getGroupDots(groupIdxMap.get(groupName) || 1);
      if (activeGroupFilter !== groupName) {
        chip.style.borderColor = st.border;
      }

      const txt = document.createElement("span");
      txt.textContent = `${dots} ${groupName} (${cnt})`;
      txt.onclick = () => {
        if (activeGroupFilter !== groupName) selectedIds.clear();
        activeGroupFilter = groupName;
        renderAll();
      };

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "group-chip-del";
      delBtn.title = `"${groupName}" grubundaki tüm kayıtları tablodan kaldır`;
      delBtn.textContent = "✕";
      delBtn.onclick = e => {
        e.stopPropagation();
        if (!confirm(`"${groupName}" grubuna ait ${cnt} kayıt tablodan kaldırılsın mı?`)) return;
        logs = logs.filter(item => item.backupGroup !== groupName);
        pruneSelectedIds();
        if (activeGroupFilter === groupName) activeGroupFilter = "all";
        saveLogs();
        renderAll();
      };

      chip.append(txt, delBtn);
      groupChips.appendChild(chip);
    });
  }

  function getFilteredAndSorted() {
    const q = Utils.normTR(searchInput.value);
    const filtered = logs.filter(e => {
      if (activeGroupFilter === "__unbacked__" && e.backupGroup) return false;
      if (activeGroupFilter !== "all" && activeGroupFilter !== "__unbacked__" && e.backupGroup !== activeGroupFilter) return false;
      if (!q) return true;
      return (
        Utils.normTR(e.fileName).includes(q) ||
        Utils.normTR(e.ext).includes(q) ||
        Utils.normTR(e.fileDate).includes(q) ||
        Utils.normTR(e.addedAt).includes(q) ||
        Utils.normTR(e.backupGroup || "yedeksiz").includes(q)
      );
    });

    const sortVal = sortSelect.value;
    if (sortVal === "manual") return filtered;

    filtered.sort((a, b) => {
      switch (sortVal) {
        case "date-asc":
          return Utils.parseDateScoreTR(a.addedAt) - Utils.parseDateScoreTR(b.addedAt);
        case "date-desc":
          return Utils.parseDateScoreTR(b.addedAt) - Utils.parseDateScoreTR(a.addedAt);
        case "fileDate-asc":
          return Utils.parseDateScoreTR(a.fileDate) - Utils.parseDateScoreTR(b.fileDate);
        case "fileDate-desc":
          return Utils.parseDateScoreTR(b.fileDate) - Utils.parseDateScoreTR(a.fileDate);
        case "name-asc":
          return (a.fileName || "").localeCompare(b.fileName || "", "tr", { numeric: true });
        case "name-desc":
          return (b.fileName || "").localeCompare(a.fileName || "", "tr", { numeric: true });
        case "ext-asc":
          return (a.ext || "").localeCompare(b.ext || "", "tr");
        case "ext-desc":
          return (b.ext || "").localeCompare(a.ext || "", "tr");
        default:
          return 0;
      }
    });

    return filtered;
  }

  function updateSortIndicators() {
    const [col, dir] = sortSelect.value.split("-");
    document.querySelectorAll(".log-table thead th.sortable").forEach(th => {
      const ind = th.querySelector(".sort-ind");
      if (th.dataset.sort === col) {
        ind.textContent = dir === "asc" ? "▲" : "▼";
      } else {
        ind.textContent = "";
      }
    });
  }

  function createEditableCell(value, onInput, placeholder = "", extraClass = "", onBlur = null) {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "log-cell-input" + (extraClass ? " " + extraClass : "");
    input.value = value ?? "";
    if (placeholder) input.placeholder = placeholder;
    input.addEventListener("input", () => onInput(input.value));
    if (onBlur) input.addEventListener("blur", () => onBlur(input.value));
    td.appendChild(input);
    return td;
  }

  function moveEntry(entryId, delta) {
    const currentVisible = getFilteredAndSorted();
    if (sortSelect.value !== "manual") {
      const visSet = new Set(currentVisible.map(x => x.id));
      logs = currentVisible.concat(logs.filter(x => !visSet.has(x.id)));
      sortSelect.value = "manual";
    }
    const visible = getFilteredAndSorted();
    const visIdx = visible.findIndex(x => x.id === entryId);
    const targetVisIdx = visIdx + delta;
    if (visIdx < 0 || targetVisIdx < 0 || targetVisIdx >= visible.length) return;
    const idxA = logs.findIndex(x => x.id === visible[visIdx].id);
    const idxB = logs.findIndex(x => x.id === visible[targetVisIdx].id);
    if (idxA < 0 || idxB < 0) return;
    [logs[idxA], logs[idxB]] = [logs[idxB], logs[idxA]];
    saveLogs();
    renderAll();
  }

  function getExtBadgeClass(ext) {
    const e = String(ext || "").trim().toUpperCase();
    if (e === "PDF") return "ext-pdf";
    if (["JPG", "JPEG", "PNG", "WEBP", "GIF", "BMP", "TIF", "TIFF"].includes(e)) return "ext-img";
    if (["XLS", "XLSX", "XLSM", "XLAM", "CSV"].includes(e)) return "ext-excel";
    if (["DOC", "DOCX", "RTF"].includes(e)) return "ext-word";
    if (["DWG", "DXF", "LSP", "VLX"].includes(e)) return "ext-cad";
    if (["ZIP", "RAR", "7Z"].includes(e)) return "ext-arch";
    return "";
  }

  function renderTable() {
    const list = getFilteredAndSorted();
    const groupIdxMap = getGroupIndexMap();
    logTableBody.innerHTML = "";
    logEmptyState.style.display = list.length > 0 ? "none" : "block";
    logEmptyState.textContent = logs.length === 0
      ? "Henüz kayıt yok. PDF Oluşturma'dan PDF indirdiğinizde veya yukarıya dosya bıraktığınızda burada listelenir."
      : "Aramanızla veya seçili grupla eşleşen kayıt bulunamadı.";

    list.forEach((entry, visIdx) => {
      const tr = document.createElement("tr");
      let statusDot = null;

      // Seçim kutusu
      const tdChk = document.createElement("td");
      tdChk.style.textAlign = "center";
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.checked = selectedIds.has(entry.id);
      chk.addEventListener("change", () => {
        if (chk.checked) selectedIds.add(entry.id);
        else selectedIds.delete(entry.id);
        updateCounters(list.length);
      });
      tdChk.appendChild(chk);
      tr.appendChild(tdChk);

      // Dosya Adı, Uzantı, Oluşturma Tarihi, Eklenme Tarihi
      let lostBackupWhileEditing = false;
      tr.appendChild(createEditableCell(entry.fileName, val => {
        if (entry.fileName === val) return;
        entry.fileName = val;
        const hadBackup = Boolean(entry.backupGroup);
        if (hadBackup) {
          entry.backupGroup = "";
          lostBackupWhileEditing = true;
        }
        if (!saveLogs()) {
          showStatus("Tarayıcı belleği dolu! Değişiklik kaydedilemedi.", true);
          return;
        }
        if (hadBackup) {
          if (statusDot) {
            statusDot.className = "dot-badge unbacked";
            statusDot.style.cssText = "";
            statusDot.textContent = "○";
            statusDot.title = "Yedeksiz (henüz yedek alınmadı)";
          }
          renderGroupBar();
          showStatus("Dosya adı değiştirildi; kayıt yedeksiz durumuna alındı.");
        }
      }, "Dosya adı...", "", () => {
        if (lostBackupWhileEditing) {
          lostBackupWhileEditing = false;
          renderAll();
        }
      }));

      const tdExt = document.createElement("td");
      tdExt.style.textAlign = "center";
      const extInput = document.createElement("input");
      extInput.type = "text";
      extInput.maxLength = 10;
      const extText = String(entry.ext || "").trim().toUpperCase();
      const cls = getExtBadgeClass(extText);
      extInput.className = "ext-badge ext-input" + (cls ? " " + cls : "");
      extInput.value = extText;
      extInput.placeholder = "UZANTI";
      extInput.title = "Uzantıyı değiştirmek için tıklayıp yazın (Örn: PDF, XLSX, DWG)";
      extInput.addEventListener("input", () => {
        const cleanExt = extInput.value.replace(/^\./, "").trim().toUpperCase();
        entry.ext = cleanExt;
        const nextCls = getExtBadgeClass(cleanExt);
        extInput.className = "ext-badge ext-input" + (nextCls ? " " + nextCls : "");
        if (!saveLogs()) {
          showStatus("Tarayıcı belleği dolu! Değişiklik kaydedilemedi.", true);
        }
      });
      extInput.addEventListener("blur", () => {
        extInput.value = String(entry.ext || "").trim().toUpperCase();
      });
      tdExt.appendChild(extInput);
      tr.appendChild(tdExt);

      tr.appendChild(createEditableCell(entry.fileDate, val => {
        entry.fileDate = val;
        if (!Storage.save(STORAGE_KEY, logs)) showStatus("Tarayıcı belleği dolu! Değişiklik kaydedilemedi.", true);
      }, "GG.AA.YYYY SS:DD"));

      tr.appendChild(createEditableCell(entry.addedAt, val => {
        entry.addedAt = val;
        if (!Storage.save(STORAGE_KEY, logs)) showStatus("Tarayıcı belleği dolu! Değişiklik kaydedilemedi.", true);
      }, "GG.AA.YYYY SS:DD"));

      // Sıra / Sil İşlemleri
      const tdAct = document.createElement("td");
      const actWrap = document.createElement("div");
      actWrap.className = "row-actions";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "btn btn-sm";
      upBtn.textContent = "↑";
      upBtn.title = "Yukarı taşı";
      upBtn.disabled = sortSelect.value === "manual" && visIdx === 0;
      upBtn.onclick = () => moveEntry(entry.id, -1);

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "btn btn-sm";
      downBtn.textContent = "↓";
      downBtn.title = "Aşağı taşı";
      downBtn.disabled = sortSelect.value === "manual" && visIdx === list.length - 1;
      downBtn.onclick = () => moveEntry(entry.id, 1);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger";
      delBtn.textContent = "✕";
      delBtn.title = "Kaydı Sil";
      delBtn.onclick = () => {
        logs = logs.filter(x => x.id !== entry.id);
        selectedIds.delete(entry.id);
        saveLogs();
        renderAll();
      };

      actWrap.append(upBtn, downBtn, delBtn);
      tdAct.appendChild(actWrap);
      tr.appendChild(tdAct);

      // Minimal Noktalı Yedek Durumu (Sil sütununun sağında)
      const tdStatus = document.createElement("td");
      tdStatus.style.textAlign = "center";
      const dot = document.createElement("span");
      statusDot = dot;
      if (!entry.backupGroup) {
        dot.className = "dot-badge unbacked";
        dot.textContent = "○";
        dot.title = "Yedeksiz (henüz yedek alınmadı)";
      } else {
        const st = getGroupStyle(entry.backupGroup);
        const gIdx = groupIdxMap.get(entry.backupGroup) || 1;
        dot.className = "dot-badge";
        dot.style.background = st.bg;
        dot.style.color = st.color;
        dot.style.border = `1px solid ${st.border}`;
        dot.textContent = getGroupDots(gIdx);
        dot.title = `Yedek Grubu: ${entry.backupGroup}`;
      }
      tdStatus.appendChild(dot);
      tr.appendChild(tdStatus);

      logTableBody.appendChild(tr);
    });

    updateSortIndicators();
    updateCounters(list.length);
  }

  function renderAll() {
    renderGroupBar();
    renderTable();
  }

  function addEntry({ fileName, ext = "", fileDate = "", addedAt = "", backupGroup = "" }) {
    logs.unshift({
      id: Utils.createId(),
      fileName: fileName || "Belge",
      ext: String(ext || "").replace(/^\./, "").trim().toUpperCase(),
      fileDate: String(fileDate || ""),
      addedAt: addedAt || Utils.formatDateTimeTR(),
      backupGroup: String(backupGroup || "")
    });
    if (!saveLogs()) {
      logs.shift();
      updateCounters();
      showStatus("Tarayıcı belleği dolu! Yeni kayıt eklenemedi.", true);
      return false;
    }
    renderAll();
    return true;
  }

  async function extractFileCreationDate(file) {
    if (Utils.isPdfFile(file)) {
      try {
        const chunkLen = 65536;
        const decoder = new TextDecoder("latin1");
        const slices = [file.slice(0, Math.min(chunkLen, file.size))];
        if (file.size > chunkLen) {
          slices.push(file.slice(Math.max(0, file.size - chunkLen), file.size));
        }
        for (const sl of slices) {
          const buf = await sl.arrayBuffer();
          const text = decoder.decode(buf);
          const m = text.match(/\/CreationDate\s*\(\s*D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/);
          if (m) {
            const mo = Number(m[2]);
            const dy = Number(m[3]);
            if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
              const datePart = `${m[3]}.${m[2]}.${m[1]}`;
              return (m[4] && m[5]) ? `${datePart} ${m[4]}:${m[5]}` : datePart;
            }
          }
        }
      } catch {
        // PDF metadata okunamazsa dosya değiştirme tarihine düş
      }
    }
    if (file.lastModified) {
      return Utils.formatDateTimeTR(new Date(file.lastModified));
    }
    return Utils.formatDateTimeTR();
  }

  async function addExternalFiles(fileListObj) {
    const files = Array.from(fileListObj || []);
    if (!files.length) return;
    const nowStr = Utils.formatDateTimeTR();
    const newEntries = [];
    for (const file of files) {
      const { baseName, ext } = splitFileNameAndExt(file.name);
      const fileDate = await extractFileCreationDate(file);
      newEntries.push({
        id: Utils.createId(),
        fileName: baseName || "Belge",
        ext: String(ext || "").replace(/^\./, "").trim().toUpperCase(),
        fileDate: String(fileDate || ""),
        addedAt: nowStr,
        backupGroup: ""
      });
    }
    const prevLogs = logs.slice();
    for (const item of newEntries) {
      logs.unshift(item);
    }
    if (!saveLogs()) {
      logs = prevLogs;
      updateCounters();
      showStatus("Tarayıcı belleği dolu! Dosyalar kaydedilemedi.", true);
      return;
    }
    renderAll();
    showStatus(`${newEntries.length} dosya tabloya eklendi.`);
  }

  // Tabloya Özel Yedek Alma (Tümü veya Seçilenler)
  async function exportTableBackup(targetRows) {
    if (!targetRows.length) return;
    const code = Utils.buildTimestampCode();
    const groupName = `kayit-${code}`;
    const filename = `kayit-yedek-${code}.json`;

    const payload = {
      type: "ofiskit-kayit-tablosu",
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      groupName,
      records: targetRows.map(r => ({
        id: r.id,
        fileName: r.fileName || "",
        ext: r.ext || "",
        fileDate: r.fileDate || "",
        addedAt: r.addedAt || ""
      }))
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const res = await Utils.saveBlob(blob, filename, "application/json", ".json", "Kayıt Tablosu Yedeği");
    if (res !== "cancelled") {
      const targetIds = new Set(targetRows.map(r => r.id));
      logs.forEach(r => {
        if (targetIds.has(r.id)) r.backupGroup = groupName;
      });
      const savedOk = saveLogs();
      renderAll();
      if (!savedOk) {
        showStatus("Yedek indirildi ancak tarayıcı belleği dolu olduğu için grup işareti kaydedilemedi.", true);
      } else {
        showStatus(`${targetRows.length} kayıt "${groupName}" grubuyla yedeklendi.`);
      }
    }
  }

  backupAllBtn.addEventListener("click", () => exportTableBackup(logs));
  backupSelectedBtn.addEventListener("click", () => {
    const rows = logs.filter(r => selectedIds.has(r.id));
    exportTableBackup(rows);
  });

  // Tabloya Özel Yedek Yükleme (Üzerine Yaz / Ekle)
  function applyImport(mode) {
    if (!pendingImport) return;
    const { groupName, records } = pendingImport;
    const existingIds = new Set(logs.map(r => r.id));

    const normalized = records.map(r => {
      const rec = normalizeRecord(r, groupName);
      if (mode === "append" && existingIds.has(rec.id)) rec.id = Utils.createId();
      return rec;
    });

    const prevLogs = logs.slice();
    const prevSelected = new Set(selectedIds);
    const prevFilter = activeGroupFilter;

    if (mode === "replace") {
      logs = normalized;
      selectedIds.clear();
      activeGroupFilter = "all";
    } else {
      logs = normalized.concat(logs);
    }

    pendingImport = null;
    importModeModal.classList.remove("open");
    if (!saveLogs()) {
      logs = prevLogs;
      selectedIds.clear();
      prevSelected.forEach(id => selectedIds.add(id));
      activeGroupFilter = prevFilter;
      renderAll();
      showStatus("Tarayıcı belleği dolu! Yedek yüklenemedi, mevcut kayıtlar korundu.", true);
      return;
    }
    renderAll();
    showStatus(`${normalized.length} kayıt (${groupName}) ${mode === "replace" ? "üzerine yazıldı" : "mevcutlara eklendi"}.`);
  }

  restoreBackupBtn.addEventListener("click", () => {
    restoreFileInput.value = "";
    restoreFileInput.click();
  });

  restoreFileInput.addEventListener("change", async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed && parsed.app === "Teknik Ofis Kiti" && parsed.data) {
        throw new Error("Bu dosya genel Teknik Ofis Kiti yedeğidir. Ana sayfadaki 'İçe Aktar' butonunu kullanın.");
      }
      if (!parsed || parsed.type !== "ofiskit-kayit-tablosu" || !Array.isArray(parsed.records)) {
        throw new Error("Geçersiz tablo yedek dosyası.");
      }
      if (parsed.records.length === 0) {
        throw new Error("Yedek dosyasında aktarılacak kayıt bulunmuyor.");
      }
      const fallbackGroup = file.name.replace(/\.json$/i, "");
      const groupName = String(parsed.groupName || fallbackGroup);
      pendingImport = { groupName, records: parsed.records };

      if (logs.length === 0) {
        applyImport("replace");
      } else {
        importModeDesc.textContent = `"${groupName}" yedeğinde ${parsed.records.length} kayıt bulundu. Mevcut ${logs.length} kaydın üzerine mi yazılsın, yoksa üst üste eklenip birleştirilsin mi?`;
        importModeModal.classList.add("open");
      }
    } catch (err) {
      showStatus("Hata: " + (err.message || "Dosya okunamadı."), true);
    }
  });

  function closeImportModal() {
    pendingImport = null;
    importModeModal.classList.remove("open");
  }

  importAppendBtn.addEventListener("click", () => applyImport("append"));
  importReplaceBtn.addEventListener("click", () => applyImport("replace"));
  importCancelBtn.addEventListener("click", closeImportModal);
  importModeModal.addEventListener("click", e => {
    if (e.target === importModeModal) closeImportModal();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && importModeModal.classList.contains("open")) {
      closeImportModal();
    }
  });

  searchInput.addEventListener("input", renderTable);
  sortSelect.addEventListener("change", renderTable);

  document.querySelectorAll(".log-table thead th.sortable").forEach(th => {
    th.addEventListener("click", () => {
      const col = th.dataset.sort;
      const [curCol, curDir] = sortSelect.value.split("-");
      const nextDir = curCol === col && curDir === "desc" ? "asc" : "desc";
      sortSelect.value = `${col}-${nextDir}`;
      renderTable();
    });
  });

  selectGroupBtn.addEventListener("click", () => {
    getFilteredAndSorted().forEach(e => selectedIds.add(e.id));
    renderTable();
  });

  clearSelectionBtn.addEventListener("click", () => {
    selectedIds.clear();
    renderTable();
  });

  resetBackupFlagBtn.addEventListener("click", () => {
    const hasSel = selectedIds.size > 0;
    if (!hasSel && !confirm("Tüm kayıtların yedek grubu işareti sıfırlanıp 'Yedeksiz' durumuna getirilecek. Emin misiniz?")) {
      return;
    }
    logs.forEach(e => {
      if (!hasSel || selectedIds.has(e.id)) {
        e.backupGroup = "";
      }
    });
    activeGroupFilter = "all";
    saveLogs();
    renderAll();
    showStatus(hasSel ? "Seçili kayıtların yedek bilgisi sıfırlandı." : "Tüm kayıtların yedek bilgisi sıfırlandı.");
  });

  addManualLogBtn.addEventListener("click", () => {
    const nowStr = Utils.formatDateTimeTR();
    addEntry({ fileName: "Yeni_Kayit", ext: "", fileDate: nowStr, addedAt: nowStr, backupGroup: "" });
  });

  deleteSelectedLogsBtn.addEventListener("click", () => {
    if (selectedIds.size === 0) return;
    logs = logs.filter(e => !selectedIds.has(e.id));
    selectedIds.clear();
    saveLogs();
    renderAll();
  });

  deleteAllLogsBtn.addEventListener("click", () => {
    if (!logs.length) return;
    if (!confirm("Kayıt tablosundaki tüm kayıtlar silinecek. Emin misiniz?")) return;
    logs = [];
    selectedIds.clear();
    activeGroupFilter = "all";
    saveLogs();
    renderAll();
  });

  logDropzone.addEventListener("click", () => {
    logFileInput.value = "";
    logFileInput.click();
  });
  logFileInput.addEventListener("change", e => {
    if (e.target.files?.length) addExternalFiles(e.target.files);
  });
  logDropzone.addEventListener("dragover", e => {
    e.preventDefault();
    logDropzone.classList.add("dragover");
  });
  logDropzone.addEventListener("dragleave", () => logDropzone.classList.remove("dragover"));
  logDropzone.addEventListener("drop", e => {
    e.preventDefault();
    logDropzone.classList.remove("dragover");
    addExternalFiles(e.dataTransfer.files);
  });

  window.addEventListener("focus", () => {
    const fresh = Storage.load(STORAGE_KEY, []);
    if (Array.isArray(fresh)) {
      const normalizedFresh = fresh.map(r => normalizeRecord(r));
      if (JSON.stringify(normalizedFresh) !== JSON.stringify(logs)) {
        logs = normalizedFresh;
        pruneSelectedIds();
        renderAll();
      }
    }
  });

  renderAll();
})();
