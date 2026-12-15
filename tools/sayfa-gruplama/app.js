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
  const ZipBuilder = window.OfisKit?.ZipBuilder;
  const createLabelStudio = window.OfisKit?.createLabelStudio;

  if (!Storage || !Utils || !Engine || !ZipBuilder || typeof createLabelStudio !== "function") {
    showBanner("Çekirdek veya paylaşılan modüller yüklenemedi. Sayfayı yenileyin.");
    return;
  }

  const GROUP_PALETTE = [
    { bg: "#dbeafe", color: "#1e40af", border: "#2563eb" },
    { bg: "#dcfce7", color: "#166534", border: "#16a34a" },
    { bg: "#ede9fe", color: "#5b21b6", border: "#7c3aed" },
    { bg: "#ccfbf1", color: "#115e59", border: "#0d9488" },
    { bg: "#fce7f3", color: "#9d174d", border: "#db2777" },
    { bg: "#fef3c7", color: "#92400e", border: "#d97706" }
  ];

  const poolBadge = document.getElementById("poolBadge");
  const clearAllBtn = document.getElementById("clearAllBtn");
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");

  const viewTabs = document.getElementById("viewTabs");
  const selectAllVisBtn = document.getElementById("selectAllVisBtn");
  const clearSelBtn = document.getElementById("clearSelBtn");
  const createGroupFromSelBtn = document.getElementById("createGroupFromSelBtn");
  const targetGroupSelect = document.getElementById("targetGroupSelect");
  const addToGroupBtn = document.getElementById("addToGroupBtn");
  const ungroupSelBtn = document.getElementById("ungroupSelBtn");
  const sortAscBtn = document.getElementById("sortAscBtn");
  const reverseOrderBtn = document.getElementById("reverseOrderBtn");
  const deleteSelBtn = document.getElementById("deleteSelBtn");

  const poolEmpty = document.getElementById("poolEmpty");
  const pagesGrid = document.getElementById("pagesGrid");

  const groupCountBadge = document.getElementById("groupCountBadge");
  const addEmptyGroupBtn = document.getElementById("addEmptyGroupBtn");
  const pageMargin = document.getElementById("pageMargin");
  const qualityRange = document.getElementById("qualityRange");
  const qualityVal = document.getElementById("qualityVal");
  const asciiToggle = document.getElementById("asciiToggle");
  const logRecordToggle = document.getElementById("logRecordToggle");
  const groupsEmpty = document.getElementById("groupsEmpty");
  const groupsList = document.getElementById("groupsList");
  const exportAllPdfZipBtn = document.getElementById("exportAllPdfZipBtn");
  const exportAllJpgZipBtn = document.getElementById("exportAllJpgZipBtn");
  const statusMsg = document.getElementById("statusMsg");
  const applyStripsAllBtn = document.getElementById("applyStripsAllBtn");
  const modalNewGroupBtn = document.getElementById("modalNewGroupBtn");
  const modalGroupChips = document.getElementById("modalGroupChips");

  let pages = [];
  let groups = [];
  const selectedIds = new Set();
  let lastClickedVisIdx = -1;
  let activeView = "all"; // "all" | "ungrouped" | groupId
  let nextColorIdx = 0;
  let groupCounter = 1;
  let dragSrcPageId = null;
  let studioScopePages = [];
  let activeStudioPage = null;
  let isLoadingFiles = false;
  let isExporting = false;

  pageMargin.value = Storage.load("gruplama_margin", "narrow");
  qualityRange.value = Storage.load("gruplama_quality", "88");
  qualityVal.textContent = qualityRange.value + "%";
  asciiToggle.checked = Boolean(Storage.load("gruplama_ascii", false));
  logRecordToggle.checked = Boolean(Storage.load("gruplama_log_enabled", true));

  pageMargin.addEventListener("change", () => Storage.save("gruplama_margin", pageMargin.value));
  qualityRange.addEventListener("input", () => {
    qualityVal.textContent = qualityRange.value + "%";
    Storage.save("gruplama_quality", qualityRange.value);
  });
  asciiToggle.addEventListener("change", () => Storage.save("gruplama_ascii", asciiToggle.checked));
  logRecordToggle.addEventListener("change", () => Storage.save("gruplama_log_enabled", logRecordToggle.checked));

  function appendDownloadLogs(fileNames) {
    if (!Array.isArray(fileNames) || !fileNames.length) return true;
    const existing = Storage.load("tarama_logs", []);
    const logs = Array.isArray(existing) ? existing : [];
    const nowStr = Utils.formatDateTimeTR();
    for (let i = fileNames.length - 1; i >= 0; i--) {
      const raw = String(fileNames[i] || "Grup.pdf").trim();
      const dotIdx = raw.lastIndexOf(".");
      const baseName = dotIdx > 0 ? raw.slice(0, dotIdx) : raw;
      const ext = dotIdx > 0 ? raw.slice(dotIdx + 1).toUpperCase() : "PDF";
      logs.unshift({
        id: Utils.createId(),
        fileName: baseName,
        ext,
        fileDate: nowStr,
        addedAt: nowStr,
        backupGroup: ""
      });
    }
    return Storage.save("tarama_logs", logs);
  }

  function syncStudioScopeAfterGroupChange(page) {
    if (!page) return;
    const currentVisible = getVisiblePages();
    const prevIdx = studioScopePages.findIndex(x => x.id === page.id);
    if (currentVisible.some(x => x.id === page.id)) {
      const nextIdx = currentVisible.findIndex(x => x.id === page.id);
      studioScopePages = currentVisible;
      if (nextIdx >= 0 && nextIdx !== prevIdx) {
        studio.open(nextIdx);
      }
    } else if (prevIdx >= 0) {
      studioScopePages = studioScopePages.map((x, idx) => (idx === prevIdx ? page : x));
    }
  }

  function updateStudioGroupControls(page) {
    if (!page) return;
    const ownerGroup = findGroupForPage(page.id);
    if (ownerGroup) {
      applyStripsAllBtn.disabled = false;
      applyStripsAllBtn.textContent = "Gruba Uygula";
      applyStripsAllBtn.title = `Üst ve alt şeritleri "${ownerGroup.name || "Adsız Grup"}" grubundaki tüm sayfalara uygula`;
    } else {
      applyStripsAllBtn.disabled = true;
      applyStripsAllBtn.textContent = "Gruba Uygula";
      applyStripsAllBtn.title = "Bu sayfa henüz bir gruba dahil değil — önce bir gruba ekleyin";
    }

    modalGroupChips.innerHTML = "";

    const noneBtn = document.createElement("button");
    noneBtn.type = "button";
    noneBtn.className = "modal-group-chip" + (!ownerGroup ? " active" : "");
    if (!ownerGroup) {
      noneBtn.style.background = "#e2e8f0";
      noneBtn.style.borderColor = "#64748b";
    }
    noneBtn.textContent = "Grupsuz";
    noneBtn.onclick = () => {
      if (!ownerGroup) return;
      removePageFromGroups(page.id);
      syncStudioScopeAfterGroupChange(page);
      updateStudioGroupControls(page);
      renderAll();
    };
    modalGroupChips.appendChild(noneBtn);

    groups.forEach(g => {
      const pal = GROUP_PALETTE[g.colorIdx % GROUP_PALETTE.length];
      const isActive = ownerGroup?.id === g.id;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "modal-group-chip" + (isActive ? " active" : "");
      if (isActive) {
        chip.style.background = pal.bg;
        chip.style.color = pal.color;
        chip.style.borderColor = pal.border;
      } else {
        chip.style.borderColor = pal.border;
      }

      const dot = document.createElement("span");
      dot.className = "tab-dot";
      dot.style.background = pal.border;

      const txt = document.createElement("span");
      txt.textContent = `${g.name || "Adsız Grup"} (${g.pageIds.length})`;

      chip.append(dot, txt);
      chip.onclick = () => {
        if (isActive) return;
        removePageFromGroups(page.id);
        g.pageIds.push(page.id);
        syncGroupsOrderFromPages();
        syncStudioScopeAfterGroupChange(page);
        updateStudioGroupControls(page);
        renderAll();
      };
      modalGroupChips.appendChild(chip);
    });
  }

  const studio = createLabelStudio({
    getPages: () => studioScopePages,
    getDefaultDate: () => Utils.todayISO(),
    onSaveAndClose: () => {
      activeStudioPage = null;
      renderAll();
    },
    onPageOpened: page => {
      activeStudioPage = page;
      updateStudioGroupControls(page);
    },
    getApplyTargets: srcPage => {
      const ownerGroup = findGroupForPage(srcPage.id);
      if (!ownerGroup) {
        return { pages: [], feedback: "Bu sayfa bir grupta değil; şerit yalnızca grup içi uygulanabilir." };
      }
      const gPages = getGroupPages(ownerGroup);
      return {
        pages: gPages,
        feedback: `Şeritler "${ownerGroup.name || "Adsız Grup"}" grubundaki ${gPages.length} sayfaya uygulandı.`
      };
    }
  });

  function setStatus(msg, isError = false) {
    statusMsg.style.color = isError ? "var(--danger)" : "var(--success)";
    statusMsg.textContent = msg;
  }

  function setProgress(msg) {
    statusMsg.style.color = "var(--muted)";
    statusMsg.textContent = msg;
  }

  function createEmptyStrips() {
    const today = Utils.todayISO();
    return {
      top: { enabled: false, date: today, desc: "" },
      bottom: { enabled: false, date: today, desc: "" }
    };
  }

  function getPageById(id) {
    return pages.find(p => p.id === id) || null;
  }

  function findGroupForPage(pageId) {
    return groups.find(g => g.pageIds.includes(pageId)) || null;
  }

  function getGroupPages(group) {
    return group.pageIds.map(id => getPageById(id)).filter(Boolean);
  }

  function getVisiblePages() {
    if (activeView === "all") return pages.slice();
    if (activeView === "ungrouped") {
      const groupedSet = new Set();
      groups.forEach(g => g.pageIds.forEach(id => groupedSet.add(id)));
      return pages.filter(p => !groupedSet.has(p.id));
    }
    const g = groups.find(x => x.id === activeView);
    return g ? getGroupPages(g) : pages.slice();
  }

  function releaseUnusedResources(removedPages) {
    const activeUrls = new Set(pages.map(p => p.url));
    const activePdfSources = new Set(pages.filter(p => p.pdfSource).map(p => p.pdfSource));
    const disposedSources = new Set();

    removedPages.forEach(p => {
      if (p.isBlobUrl && p.url && !activeUrls.has(p.url)) {
        URL.revokeObjectURL(p.url);
      }
      if (p.pdfSource && !activePdfSources.has(p.pdfSource) && !disposedSources.has(p.pdfSource)) {
        disposedSources.add(p.pdfSource);
        if (p.pdfSource.pdfjsDoc && typeof p.pdfSource.pdfjsDoc.destroy === "function") {
          p.pdfSource.pdfjsDoc.destroy().catch(() => {});
        }
      }
    });
  }

  function removePageEverywhere(pageId) {
    const target = getPageById(pageId);
    if (!target) return;
    pages = pages.filter(p => p.id !== pageId);
    groups.forEach(g => {
      g.pageIds = g.pageIds.filter(id => id !== pageId);
    });
    selectedIds.delete(pageId);
    releaseUnusedResources([target]);
  }

  function removePageFromGroups(pageId) {
    groups.forEach(g => {
      g.pageIds = g.pageIds.filter(id => id !== pageId);
    });
  }

  function openStudioForVisibleIndex(visIdx) {
    const visible = getVisiblePages();
    if (visIdx < 0 || visIdx >= visible.length) return;
    studioScopePages = visible;
    studio.open(visIdx);
  }

  function syncGroupsOrderFromPages() {
    const posMap = new Map(pages.map((p, i) => [p.id, i]));
    groups.forEach(g => {
      g.pageIds.sort((a, b) => (posMap.get(a) ?? 0) - (posMap.get(b) ?? 0));
    });
  }

  function syncPagesSlotsFromGroup(g) {
    const idSet = new Set(g.pageIds);
    const slots = [];
    pages.forEach((p, idx) => {
      if (idSet.has(p.id)) slots.push(idx);
    });
    const orderedGroupPages = getGroupPages(g);
    slots.forEach((slotIdx, i) => {
      if (orderedGroupPages[i]) pages[slotIdx] = orderedGroupPages[i];
    });
  }

  async function addFiles(fileListObj) {
    const files = Array.from(fileListObj || []);
    if (!files.length || isLoadingFiles || isExporting) return;

    isLoadingFiles = true;
    clearAllBtn.disabled = true;
    updateToolbarAndBadges();
    let added = 0;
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
            strips: createEmptyStrips(),
            labels: []
          });
          added++;
        } else if (Utils.isPdfFile(file)) {
          if (!window.pdfjsLib) {
            showBanner("PDF okuma kütüphanesi (pdf.js) yüklenemedi. Sayfayı yenileyin.");
            continue;
          }
          try {
            setProgress(`PDF açılıyor: ${file.name}...`);
            await Engine.ensurePdfJsWorker();
            const rawBytes = new Uint8Array(await file.arrayBuffer());
            const pdfjsDoc = await window.pdfjsLib.getDocument({
              data: rawBytes.slice(),
              disableWorker: location.protocol === "file:"
            }).promise;
            const pdfSource = { bytes: rawBytes, pdfjsDoc, fileName: file.name };

            for (let pNum = 1; pNum <= pdfjsDoc.numPages; pNum++) {
              setProgress(`Sayfa ayrılıyor: ${file.name} (${pNum}/${pdfjsDoc.numPages})...`);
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
                strips: createEmptyStrips(),
                labels: []
              });
              added++;
            }
          } catch (err) {
            console.error(err);
            setStatus(`PDF okuma hatası (${file.name}): ${err.message}`, true);
          }
        }
      }
    } finally {
      isLoadingFiles = false;
      clearAllBtn.disabled = false;
      if (added > 0) {
        setStatus(`${added} sayfa havuza eklendi.`);
      }
      renderAll();
    }
  }

  function renderViewTabs() {
    if (activeView !== "all" && activeView !== "ungrouped" && !groups.some(g => g.id === activeView)) {
      activeView = "all";
    }

    const groupedSet = new Set();
    groups.forEach(g => g.pageIds.forEach(id => groupedSet.add(id)));
    const ungroupedCount = pages.filter(p => !groupedSet.has(p.id)).length;

    viewTabs.innerHTML = "";

    const allTab = document.createElement("button");
    allTab.type = "button";
    allTab.className = "view-tab" + (activeView === "all" ? " active" : "");
    allTab.textContent = `Tümü (${pages.length})`;
    allTab.onclick = () => {
      activeView = "all";
      selectedIds.clear();
      lastClickedVisIdx = -1;
      renderAll();
    };
    viewTabs.appendChild(allTab);

    const unbTab = document.createElement("button");
    unbTab.type = "button";
    unbTab.className = "view-tab" + (activeView === "ungrouped" ? " active" : "");
    unbTab.textContent = `Grupsuz (${ungroupedCount})`;
    unbTab.onclick = () => {
      activeView = "ungrouped";
      selectedIds.clear();
      lastClickedVisIdx = -1;
      renderAll();
    };
    viewTabs.appendChild(unbTab);

    groups.forEach(g => {
      const pal = GROUP_PALETTE[g.colorIdx % GROUP_PALETTE.length];
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "view-tab" + (activeView === g.id ? " active" : "");
      if (activeView !== g.id) {
        tab.style.borderColor = pal.border;
      }

      const dot = document.createElement("span");
      dot.className = "tab-dot";
      dot.style.background = activeView === g.id ? "#fff" : pal.border;

      const label = document.createElement("span");
      label.textContent = `${g.name || "Adsız Grup"} (${g.pageIds.length})`;

      tab.append(dot, label);
      tab.onclick = () => {
        activeView = g.id;
        selectedIds.clear();
        lastClickedVisIdx = -1;
        renderAll();
      };
      viewTabs.appendChild(tab);
    });
  }

  function updateToolbarAndBadges() {
    const visible = getVisiblePages();
    const visibleSelIds = visible.filter(p => selectedIds.has(p.id)).map(p => p.id);
    const selCount = visibleSelIds.length;
    const anyGroupedSelected = visibleSelIds.some(id => Boolean(findGroupForPage(id)));

    poolBadge.textContent = `${pages.length} Sayfa`;
    clearAllBtn.style.display = pages.length > 0 || groups.length > 0 ? "inline-flex" : "none";
    groupCountBadge.textContent = `${groups.length} Grup`;

    const busy = isLoadingFiles || isExporting;
    selectAllVisBtn.disabled = busy || visible.length === 0;
    clearSelBtn.disabled = busy || selCount === 0;
    createGroupFromSelBtn.disabled = busy || selCount === 0;
    ungroupSelBtn.disabled = busy || !anyGroupedSelected;
    sortAscBtn.disabled = busy || visible.length < 2;
    reverseOrderBtn.disabled = busy || visible.length < 2;
    deleteSelBtn.disabled = busy || selCount === 0;
    addEmptyGroupBtn.disabled = busy;

    const prevTarget = targetGroupSelect.value;
    targetGroupSelect.innerHTML = "";
    if (groups.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Hedef grup yok";
      targetGroupSelect.appendChild(opt);
      targetGroupSelect.disabled = true;
      addToGroupBtn.disabled = true;
    } else {
      groups.forEach(g => {
        const opt = document.createElement("option");
        opt.value = g.id;
        opt.textContent = `${g.name || "Adsız Grup"} (${g.pageIds.length})`;
        targetGroupSelect.appendChild(opt);
      });
      if (groups.some(g => g.id === prevTarget)) {
        targetGroupSelect.value = prevTarget;
      } else if (activeView !== "all" && activeView !== "ungrouped" && groups.some(g => g.id === activeView)) {
        targetGroupSelect.value = activeView;
      }
      targetGroupSelect.disabled = busy;
      addToGroupBtn.disabled = busy || selCount === 0;
    }

    const nonEmptyGroups = groups.filter(g => g.pageIds.length > 0);
    exportAllPdfZipBtn.disabled = busy || nonEmptyGroups.length === 0;
    exportAllJpgZipBtn.disabled = busy || nonEmptyGroups.length === 0;
  }

  function reorderVisibleByDrag(srcId, targetId) {
    if (isLoadingFiles || isExporting || !srcId || !targetId || srcId === targetId) return;
    if (activeView !== "all" && activeView !== "ungrouped") {
      const g = groups.find(x => x.id === activeView);
      if (!g) return;
      const from = g.pageIds.indexOf(srcId);
      const to = g.pageIds.indexOf(targetId);
      if (from < 0 || to < 0) return;
      const [moved] = g.pageIds.splice(from, 1);
      g.pageIds.splice(to, 0, moved);
      syncPagesSlotsFromGroup(g);
    } else {
      const from = pages.findIndex(p => p.id === srcId);
      const to = pages.findIndex(p => p.id === targetId);
      if (from < 0 || to < 0) return;
      const [moved] = pages.splice(from, 1);
      pages.splice(to, 0, moved);
      syncGroupsOrderFromPages();
    }
    renderAll();
  }

  function renderPagesGrid() {
    const visible = getVisiblePages();
    pagesGrid.innerHTML = "";
    poolEmpty.style.display = visible.length > 0 ? "none" : "block";
    if (visible.length === 0) {
      poolEmpty.textContent = pages.length === 0
        ? "Henüz sayfa yok. Yukarıya PDF veya görsel bırakarak sayfaları ayırmaya başlayabilirsiniz."
        : activeView === "ungrouped"
          ? "Grupsuz sayfa kalmadı — tüm sayfalar gruplara ayrılmış durumda."
          : "Bu grupta henüz sayfa yok. 'Tümü' sekmesinden sayfa seçip ekleyebilirsiniz.";
    }

    visible.forEach((p, visIdx) => {
      const isSelected = selectedIds.has(p.id);
      const ownerGroup = findGroupForPage(p.id);
      const totalOverlays = p.labels.length + (p.strips.top.enabled ? 1 : 0) + (p.strips.bottom.enabled ? 1 : 0);

      const card = document.createElement("div");
      card.className = "page-card" + (isSelected ? " selected" : "");
      card.draggable = true;

      // Üst satır: geniş tıklanabilir seçim alanı + döndür / sil
      const topRow = document.createElement("div");
      topRow.className = "card-top";

      const selectZone = document.createElement("div");
      selectZone.className = "card-select-zone";
      selectZone.title = "Seçmek için tıklayın (Shift + Tık ile aralık seçin)";

      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "card-select-chk";
      chk.checked = isSelected;
      chk.onclick = e => {
        e.stopPropagation();
        toggleSelectWithRange(p.id, visIdx, e.shiftKey);
      };

      const idxBadge = document.createElement("span");
      idxBadge.className = "page-index-badge";
      idxBadge.textContent = String(visIdx + 1);

      selectZone.append(chk, idxBadge);
      selectZone.onclick = e => {
        e.stopPropagation();
        toggleSelectWithRange(p.id, visIdx, e.shiftKey);
      };

      const acts = document.createElement("div");
      acts.className = "card-icon-actions";

      const rotBtn = document.createElement("button");
      rotBtn.type = "button";
      rotBtn.className = "icon-btn";
      rotBtn.textContent = "↻";
      rotBtn.title = "90° Sağa Döndür";
      rotBtn.onclick = e => {
        e.stopPropagation();
        p.rotation = (p.rotation + 90) % 360;
        renderPagesGrid();
      };

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "icon-btn danger";
      delBtn.textContent = "✕";
      delBtn.title = "Sayfayı Havuzdan Sil";
      delBtn.onclick = e => {
        e.stopPropagation();
        removePageEverywhere(p.id);
        renderAll();
      };
      acts.append(rotBtn, delBtn);

      topRow.append(selectZone, acts);

      // Önizleme görseli (tıklayınca önizleme & şerit/etiket stüdyosu açılır)
      const thumbWrap = document.createElement("div");
      thumbWrap.className = "thumb-wrap";
      thumbWrap.title = "Önizlemek ve şerit/etiket eklemek için tıklayın";

      const srcPill = document.createElement("span");
      srcPill.className = "source-pill " + (p.sourceType === "pdf" ? "badge-pdf" : "badge-img");
      srcPill.textContent = p.sourceType === "pdf" ? "PDF" : "JPG";

      const img = document.createElement("img");
      img.alt = "";
      img.src = p.url;
      img.style.transform = `rotate(${p.rotation}deg)`;

      thumbWrap.append(srcPill, img);
      if (totalOverlays > 0) {
        const lblPill = document.createElement("span");
        lblPill.className = "label-pill";
        lblPill.textContent = `${totalOverlays} etiket`;
        thumbWrap.appendChild(lblPill);
      }

      thumbWrap.onclick = e => {
        e.stopPropagation();
        openStudioForVisibleIndex(visIdx);
      };

      // Grup rozeti
      const grpRow = document.createElement("div");
      grpRow.className = "group-badge-row";
      const grpPill = document.createElement("span");
      if (ownerGroup) {
        const pal = GROUP_PALETTE[ownerGroup.colorIdx % GROUP_PALETTE.length];
        grpPill.className = "group-pill";
        grpPill.dataset.groupBadge = ownerGroup.id;
        grpPill.style.background = pal.bg;
        grpPill.style.color = pal.color;
        grpPill.style.border = `1px solid ${pal.border}`;
        grpPill.textContent = ownerGroup.name || "Adsız Grup";
      } else {
        grpPill.className = "group-pill unassigned";
        grpPill.textContent = "Grupsuz";
      }
      grpRow.appendChild(grpPill);

      const meta = document.createElement("div");
      meta.className = "page-meta";
      meta.textContent = p.name;
      meta.title = p.name;

      card.append(topRow, thumbWrap, grpRow, meta);

      card.addEventListener("dragstart", e => {
        dragSrcPageId = p.id;
        card.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
      });
      card.addEventListener("dragend", () => {
        card.classList.remove("dragging");
        document.querySelectorAll(".page-card.drag-over").forEach(el => el.classList.remove("drag-over"));
        dragSrcPageId = null;
      });
      card.addEventListener("dragover", e => {
        e.preventDefault();
        if (dragSrcPageId && dragSrcPageId !== p.id) card.classList.add("drag-over");
      });
      card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
      card.addEventListener("drop", e => {
        e.preventDefault();
        card.classList.remove("drag-over");
        reorderVisibleByDrag(dragSrcPageId, p.id);
      });

      pagesGrid.appendChild(card);
    });
  }

  function toggleSelectWithRange(pageId, visIdx, shiftKey) {
    const visible = getVisiblePages();
    if (shiftKey && lastClickedVisIdx >= 0 && lastClickedVisIdx < visible.length) {
      const start = Math.min(lastClickedVisIdx, visIdx);
      const end = Math.max(lastClickedVisIdx, visIdx);
      for (let i = start; i <= end; i++) {
        selectedIds.add(visible[i].id);
      }
    } else {
      if (selectedIds.has(pageId)) selectedIds.delete(pageId);
      else selectedIds.add(pageId);
    }
    lastClickedVisIdx = visIdx;
    renderPagesGrid();
    updateToolbarAndBadges();
  }

  function renderGroupsPanel(focusGroupId = null) {
    groupsList.innerHTML = "";
    groupsEmpty.style.display = groups.length > 0 ? "none" : "block";

    groups.forEach(g => {
      const pal = GROUP_PALETTE[g.colorIdx % GROUP_PALETTE.length];
      const gPages = getGroupPages(g);

      const box = document.createElement("div");
      box.className = "group-box" + (g.collapsed ? " collapsed" : "");
      box.style.borderLeftColor = pal.border;

      const head = document.createElement("div");
      head.className = "group-box-head";

      const collapseBtn = document.createElement("button");
      collapseBtn.type = "button";
      collapseBtn.className = "group-collapse-btn";
      collapseBtn.textContent = g.collapsed ? "▸" : "▾";
      collapseBtn.title = g.collapsed ? "Grubu genişlet" : "Grubu daralt";
      collapseBtn.onclick = () => {
        g.collapsed = !g.collapsed;
        renderGroupsPanel();
      };

      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.className = "group-name-input";
      nameInput.value = g.name;
      nameInput.placeholder = "Grup adı...";
      nameInput.dataset.groupId = g.id;
      nameInput.addEventListener("input", () => {
        g.name = nameInput.value;
        const badgeLabel = g.name || "Adsız Grup";
        pagesGrid.querySelectorAll(`.group-pill[data-group-badge="${g.id}"]`).forEach(el => {
          el.textContent = badgeLabel;
        });
        renderViewTabs();
        updateToolbarAndBadges();
      });

      const cntSpan = document.createElement("span");
      cntSpan.className = "group-count";
      cntSpan.textContent = `${gPages.length} sayfa`;

      const delGrpBtn = document.createElement("button");
      delGrpBtn.type = "button";
      delGrpBtn.className = "icon-btn danger";
      delGrpBtn.textContent = "✕";
      delGrpBtn.title = "Grubu Sil (Sayfalar havuzda kalır)";
      delGrpBtn.onclick = () => {
        if (gPages.length > 0 && !confirm(`"${g.name || "Adsız Grup"}" grubu silinsin mi? (Sayfalar havuzda kalır.)`)) {
          return;
        }
        groups = groups.filter(x => x.id !== g.id);
        if (activeView === g.id) activeView = "all";
        renderAll();
      };

      head.append(collapseBtn, nameInput, cntSpan, delGrpBtn);
      box.appendChild(head);

      if (gPages.length === 0) {
        const note = document.createElement("div");
        note.className = "group-empty-note";
        note.textContent = "Henüz sayfa yok — soldan seçip 'Gruba Ekle'ye basın.";
        box.appendChild(note);
      } else {
        const miniList = document.createElement("div");
        miniList.className = "group-mini-list";
        gPages.forEach((p, idx) => {
          const item = document.createElement("div");
          item.className = "group-mini-item";

          const title = document.createElement("span");
          title.className = "group-mini-title";
          title.textContent = `${idx + 1}. ${p.name}`;
          title.title = `${p.name} — Etiketlemek için tıklayın`;
          title.onclick = () => {
            activeView = g.id;
            renderAll();
            openStudioForVisibleIndex(idx);
          };

          const mActs = document.createElement("div");
          mActs.className = "group-mini-acts";

          const upBtn = document.createElement("button");
          upBtn.type = "button";
          upBtn.className = "mini-btn";
          upBtn.textContent = "↑";
          upBtn.disabled = idx === 0;
          upBtn.title = "Yukarı";
          upBtn.onclick = () => {
            [g.pageIds[idx - 1], g.pageIds[idx]] = [g.pageIds[idx], g.pageIds[idx - 1]];
            syncPagesSlotsFromGroup(g);
            renderAll();
          };

          const dnBtn = document.createElement("button");
          dnBtn.type = "button";
          dnBtn.className = "mini-btn";
          dnBtn.textContent = "↓";
          dnBtn.disabled = idx === gPages.length - 1;
          dnBtn.title = "Aşağı";
          dnBtn.onclick = () => {
            [g.pageIds[idx], g.pageIds[idx + 1]] = [g.pageIds[idx + 1], g.pageIds[idx]];
            syncPagesSlotsFromGroup(g);
            renderAll();
          };

          const rmBtn = document.createElement("button");
          rmBtn.type = "button";
          rmBtn.className = "mini-btn danger";
          rmBtn.textContent = "✕";
          rmBtn.title = "Gruptan Çıkar";
          rmBtn.onclick = () => {
            g.pageIds.splice(idx, 1);
            renderAll();
          };

          mActs.append(upBtn, dnBtn, rmBtn);
          item.append(title, mActs);
          miniList.appendChild(item);
        });
        box.appendChild(miniList);
      }

      const actions = document.createElement("div");
      actions.className = "group-box-actions";

      const filterBtn = document.createElement("button");
      filterBtn.type = "button";
      filterBtn.className = "btn btn-sm btn-group-view" + (activeView === g.id ? " active" : "");
      filterBtn.textContent = activeView === g.id ? "✓ Gösteriliyor" : "👁️ Göster";
      filterBtn.title = activeView === g.id ? "Tüm sayfalara dön" : "Yalnızca bu grubun sayfalarını göster";
      filterBtn.onclick = () => {
        activeView = activeView === g.id ? "all" : g.id;
        selectedIds.clear();
        lastClickedVisIdx = -1;
        renderAll();
      };

      const dlWrap = document.createElement("div");
      dlWrap.className = "group-dl-btns";

      const pdfBtn = document.createElement("button");
      pdfBtn.type = "button";
      pdfBtn.className = "btn btn-sm btn-dl-pdf";
      pdfBtn.textContent = "📄 PDF";
      pdfBtn.disabled = isExporting || gPages.length === 0;
      pdfBtn.title = "Bu grubu PDF olarak indir";
      pdfBtn.onclick = () => exportGroupPdf(g);

      const jpgBtn = document.createElement("button");
      jpgBtn.type = "button";
      jpgBtn.className = "btn btn-sm btn-dl-jpg";
      jpgBtn.textContent = "🖼️ JPEG";
      jpgBtn.disabled = isExporting || gPages.length === 0;
      jpgBtn.title = gPages.length > 1 ? "Bu grubu JPEG (ZIP) olarak indir" : "Bu sayfayı JPEG olarak indir";
      jpgBtn.onclick = () => exportGroupJpeg(g);

      dlWrap.append(pdfBtn, jpgBtn);
      actions.append(filterBtn, dlWrap);
      box.appendChild(actions);
      groupsList.appendChild(box);
    });

    if (focusGroupId) {
      const targetInput = groupsList.querySelector(`input[data-group-id="${focusGroupId}"]`);
      if (targetInput) {
        targetInput.focus();
        targetInput.select();
      }
    }
  }

  function renderAll(focusGroupId = null) {
    renderViewTabs();
    renderPagesGrid();
    renderGroupsPanel(focusGroupId);
    updateToolbarAndBadges();
  }

  function sanitizeGroupName(raw, fallback = "Grup") {
    const cleaned = Utils.sanitizePart(raw, asciiToggle.checked);
    return cleaned || fallback;
  }

  function makeUniqueBaseName(desired, usedMap) {
    const key = desired.toLocaleLowerCase("tr-TR");
    const count = (usedMap.get(key) || 0) + 1;
    usedMap.set(key, count);
    return count === 1 ? desired : `${desired}_${count}`;
  }

  async function runExportTask(taskFn) {
    if (isExporting || isLoadingFiles) return;
    isExporting = true;
    updateToolbarAndBadges();
    renderGroupsPanel();
    try {
      await taskFn();
    } catch (err) {
      console.error(err);
      setStatus("Hata: " + (err.message || String(err)), true);
    } finally {
      isExporting = false;
      updateToolbarAndBadges();
      renderGroupsPanel();
    }
  }

  async function exportGroupPdf(group) {
    const gPages = getGroupPages(group);
    if (!gPages.length) return;
    await runExportTask(async () => {
      const base = sanitizeGroupName(group.name, "Grup");
      const filename = `${base}.pdf`;
      const pdfBytes = await Engine.buildPdf({
        pages: gPages,
        marginMode: pageMargin.value,
        jpegQuality: Number(qualityRange.value) / 100,
        ocrEnabled: false,
        onProgress: msg => setProgress(`${base}: ${msg}`)
      });
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const res = await Utils.saveBlob(blob, filename, "application/pdf", ".pdf", "PDF Dosyası");
      if (res === "cancelled") {
        setProgress("Kayıt iptal edildi.");
      } else {
        const wantLog = logRecordToggle.checked;
        const logged = wantLog ? appendDownloadLogs([filename]) : true;
        const logNote = !wantLog
          ? ""
          : logged
            ? " • Kayıt tablosuna eklendi"
            : " — Uyarı: Bellek dolu olduğu için kayıt tablosuna işlenemedi.";
        setStatus(`${filename} indirildi (${Utils.formatBytes(pdfBytes.byteLength)})${logNote}`);
      }
    });
  }

  async function exportGroupJpeg(group) {
    const gPages = getGroupPages(group);
    if (!gPages.length) return;
    await runExportTask(async () => {
      const base = sanitizeGroupName(group.name, "Grup");
      const quality = Number(qualityRange.value) / 100;

      if (gPages.length === 1) {
        setProgress(`${base}: JPEG hazırlanıyor...`);
        const jpgBytes = await Engine.renderPageToJpegBytes(gPages[0], quality);
        const filename = `${base}.jpg`;
        const blob = new Blob([jpgBytes], { type: "image/jpeg" });
        const res = await Utils.saveBlob(blob, filename, "image/jpeg", ".jpg", "JPEG Görsel");
        if (res === "cancelled") {
          setProgress("Kayıt iptal edildi.");
        } else {
          setStatus(`${filename} indirildi (${Utils.formatBytes(jpgBytes.byteLength)}).`);
        }
        return;
      }

      const entries = [];
      const padWidth = String(gPages.length).length < 2 ? 2 : String(gPages.length).length;
      for (let i = 0; i < gPages.length; i++) {
        setProgress(`${base}: JPEG dönüştürülüyor (${i + 1}/${gPages.length})...`);
        const jpgBytes = await Engine.renderPageToJpegBytes(gPages[i], quality);
        const num = String(i + 1).padStart(padWidth, "0");
        entries.push({ path: `${base}_${num}.jpg`, data: jpgBytes });
      }
      const zipBlob = ZipBuilder.buildZipBlob(entries);
      const zipName = `${base}_jpeg.zip`;
      const res = await Utils.saveBlob(zipBlob, zipName, "application/zip", ".zip", "ZIP Arşivi");
      if (res === "cancelled") {
        setProgress("Kayıt iptal edildi.");
      } else {
        setStatus(`${zipName} (${gPages.length} JPEG) indirildi (${Utils.formatBytes(zipBlob.size)}).`);
      }
    });
  }

  async function exportAllGroupsPdfZip() {
    const activeGroups = groups.filter(g => g.pageIds.length > 0);
    if (!activeGroups.length) return;
    await runExportTask(async () => {
      const entries = [];
      const usedNames = new Map();
      const margin = pageMargin.value;
      const quality = Number(qualityRange.value) / 100;

      for (let i = 0; i < activeGroups.length; i++) {
        const g = activeGroups[i];
        const gPages = getGroupPages(g);
        const uniqueBase = makeUniqueBaseName(sanitizeGroupName(g.name, `Grup_${i + 1}`), usedNames);
        const pdfBytes = await Engine.buildPdf({
          pages: gPages,
          marginMode: margin,
          jpegQuality: quality,
          ocrEnabled: false,
          onProgress: msg => setProgress(`Grup ${i + 1}/${activeGroups.length} (${uniqueBase}): ${msg}`)
        });
        entries.push({ path: `${uniqueBase}.pdf`, data: pdfBytes });
      }

      const zipBlob = ZipBuilder.buildZipBlob(entries);
      const zipName = `Gruplar_PDF_${Utils.buildTimestampCode()}.zip`;
      const res = await Utils.saveBlob(zipBlob, zipName, "application/zip", ".zip", "ZIP Arşivi");
      if (res === "cancelled") {
        setProgress("Kayıt iptal edildi.");
      } else {
        const wantLog = logRecordToggle.checked;
        const logged = wantLog ? appendDownloadLogs(entries.map(e => e.path)) : true;
        const logNote = !wantLog
          ? ""
          : logged
            ? " • Kayıt tablosuna eklendi"
            : " — Uyarı: Bellek dolu olduğu için kayıt tablosuna işlenemedi.";
        setStatus(`${activeGroups.length} grup PDF olarak ZIP'lendi (${Utils.formatBytes(zipBlob.size)})${logNote}`);
      }
    });
  }

  async function exportAllGroupsJpegZip() {
    const activeGroups = groups.filter(g => g.pageIds.length > 0);
    if (!activeGroups.length) return;
    await runExportTask(async () => {
      const entries = [];
      const usedNames = new Map();
      const quality = Number(qualityRange.value) / 100;

      for (let i = 0; i < activeGroups.length; i++) {
        const g = activeGroups[i];
        const gPages = getGroupPages(g);
        const uniqueBase = makeUniqueBaseName(sanitizeGroupName(g.name, `Grup_${i + 1}`), usedNames);
        const padWidth = String(gPages.length).length < 2 ? 2 : String(gPages.length).length;

        for (let j = 0; j < gPages.length; j++) {
          setProgress(`${uniqueBase} (${j + 1}/${gPages.length}) JPEG hazırlanıyor...`);
          const jpgBytes = await Engine.renderPageToJpegBytes(gPages[j], quality);
          const num = String(j + 1).padStart(padWidth, "0");
          entries.push({ path: `${uniqueBase}/${uniqueBase}_${num}.jpg`, data: jpgBytes });
        }
      }

      const zipBlob = ZipBuilder.buildZipBlob(entries);
      const zipName = `Gruplar_JPEG_${Utils.buildTimestampCode()}.zip`;
      const res = await Utils.saveBlob(zipBlob, zipName, "application/zip", ".zip", "ZIP Arşivi");
      if (res === "cancelled") {
        setProgress("Kayıt iptal edildi.");
      } else {
        setStatus(`${activeGroups.length} grup (${entries.length} JPEG) ZIP olarak indirildi (${Utils.formatBytes(zipBlob.size)}).`);
      }
    });
  }

  function createGroup(initialPageIds = []) {
    const g = {
      id: Utils.createId(),
      name: `Grup ${groupCounter++}`,
      colorIdx: nextColorIdx++,
      collapsed: false,
      pageIds: []
    };
    initialPageIds.forEach(id => {
      removePageFromGroups(id);
      g.pageIds.push(id);
    });
    groups.push(g);
    return g;
  }

  // Yükleme olayları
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

  // Seçim & Grup kontrolleri
  selectAllVisBtn.addEventListener("click", () => {
    getVisiblePages().forEach(p => selectedIds.add(p.id));
    renderPagesGrid();
    updateToolbarAndBadges();
  });

  clearSelBtn.addEventListener("click", () => {
    selectedIds.clear();
    lastClickedVisIdx = -1;
    renderPagesGrid();
    updateToolbarAndBadges();
  });

  createGroupFromSelBtn.addEventListener("click", () => {
    if (isLoadingFiles || isExporting || selectedIds.size === 0) return;
    const orderedSel = getVisiblePages().filter(p => selectedIds.has(p.id)).map(p => p.id);
    if (!orderedSel.length) return;
    const newGrp = createGroup(orderedSel);
    selectedIds.clear();
    lastClickedVisIdx = -1;
    renderAll(newGrp.id);
    setStatus(`"${newGrp.name}" oluşturuldu (${orderedSel.length} sayfa).`);
  });

  addEmptyGroupBtn.addEventListener("click", () => {
    if (isLoadingFiles || isExporting) return;
    const newGrp = createGroup([]);
    renderAll(newGrp.id);
  });

  modalNewGroupBtn.addEventListener("click", () => {
    if (!activeStudioPage) return;
    const newGrp = createGroup([activeStudioPage.id]);
    syncGroupsOrderFromPages();
    syncStudioScopeAfterGroupChange(activeStudioPage);
    updateStudioGroupControls(activeStudioPage);
    renderAll();
    setStatus(`"${newGrp.name}" oluşturuldu ve sayfa eklendi.`);
  });

  addToGroupBtn.addEventListener("click", () => {
    if (isLoadingFiles || isExporting) return;
    const targetId = targetGroupSelect.value;
    const target = groups.find(g => g.id === targetId);
    if (!target || selectedIds.size === 0) return;
    const orderedSel = getVisiblePages().filter(p => selectedIds.has(p.id)).map(p => p.id);
    orderedSel.forEach(id => {
      removePageFromGroups(id);
      target.pageIds.push(id);
    });
    selectedIds.clear();
    lastClickedVisIdx = -1;
    renderAll();
    setStatus(`${orderedSel.length} sayfa "${target.name}" grubuna eklendi.`);
  });

  ungroupSelBtn.addEventListener("click", () => {
    if (isLoadingFiles || isExporting) return;
    const visibleSel = getVisiblePages().filter(p => selectedIds.has(p.id)).map(p => p.id);
    if (!visibleSel.length) return;
    let moved = 0;
    visibleSel.forEach(id => {
      if (findGroupForPage(id)) {
        removePageFromGroups(id);
        moved++;
      }
    });
    if (moved > 0) {
      selectedIds.clear();
      lastClickedVisIdx = -1;
      renderAll();
      setStatus(`${moved} sayfa gruptan çıkarıldı.`);
    }
  });

  sortAscBtn.addEventListener("click", () => {
    if (isLoadingFiles || isExporting) return;
    if (activeView !== "all" && activeView !== "ungrouped") {
      const g = groups.find(x => x.id === activeView);
      if (g) {
        g.pageIds.sort((idA, idB) => {
          const a = getPageById(idA);
          const b = getPageById(idB);
          return (a?.name || "").localeCompare(b?.name || "", "tr", { numeric: true });
        });
        syncPagesSlotsFromGroup(g);
      }
    } else {
      pages.sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true }));
      syncGroupsOrderFromPages();
    }
    renderAll();
  });

  reverseOrderBtn.addEventListener("click", () => {
    if (isLoadingFiles || isExporting) return;
    if (activeView !== "all" && activeView !== "ungrouped") {
      const g = groups.find(x => x.id === activeView);
      if (g) {
        g.pageIds.reverse();
        syncPagesSlotsFromGroup(g);
      }
    } else {
      pages.reverse();
      syncGroupsOrderFromPages();
    }
    renderAll();
  });

  deleteSelBtn.addEventListener("click", () => {
    if (isLoadingFiles || isExporting) return;
    const ids = getVisiblePages().filter(p => selectedIds.has(p.id)).map(p => p.id);
    if (!ids.length) return;
    if (!confirm(`Seçili ${ids.length} sayfa havuzdan silinsin mi?`)) return;
    ids.forEach(id => removePageEverywhere(id));
    lastClickedVisIdx = -1;
    renderAll();
  });

  clearAllBtn.addEventListener("click", () => {
    if (isLoadingFiles || isExporting) return;
    if (!pages.length && !groups.length) return;
    if (!confirm("Tüm sayfalar ve gruplar temizlenecek. Emin misiniz?")) return;
    const allPages = pages.slice();
    pages = [];
    groups = [];
    selectedIds.clear();
    lastClickedVisIdx = -1;
    activeView = "all";
    nextColorIdx = 0;
    groupCounter = 1;
    releaseUnusedResources(allPages);
    statusMsg.textContent = "";
    renderAll();
  });

  exportAllPdfZipBtn.addEventListener("click", exportAllGroupsPdfZip);
  exportAllJpgZipBtn.addEventListener("click", exportAllGroupsJpegZip);

  function syncSettingsFromStorage() {
    if (isExporting) return;
    pageMargin.value = Storage.load("gruplama_margin", "narrow");
    qualityRange.value = Storage.load("gruplama_quality", "88");
    qualityVal.textContent = qualityRange.value + "%";
    asciiToggle.checked = Boolean(Storage.load("gruplama_ascii", false));
    logRecordToggle.checked = Boolean(Storage.load("gruplama_log_enabled", true));
  }

  window.addEventListener("focus", syncSettingsFromStorage);
  window.addEventListener("storage", e => {
    if (!e.key || e.key.startsWith("ofiskit_gruplama_")) {
      syncSettingsFromStorage();
    }
  });

  renderAll();
})();
