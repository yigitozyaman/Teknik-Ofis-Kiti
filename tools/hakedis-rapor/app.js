(function () {
  "use strict";

  const Storage = window.OfisKit?.Storage;
  const Utils = window.OfisKit?.Utils;
  const Parser = window.OfisKit?.HakedisParser;
  const PdfExport = window.OfisKit?.RaporPdfExport;

  if (!Storage || !Utils || !Parser) {
    alert("Çekirdek modüller yüklenemedi. Sayfayı yenileyin.");
    return;
  }

  const SETTINGS_KEY = "hakedis_rapor_settings";
  const LIVE_LOGS_KEY = "tarama_logs";

  const recordCountBadge = document.getElementById("recordCountBadge");
  const statusMsg = document.getElementById("statusMsg");
  const jsonFileInput = document.getElementById("jsonFileInput");
  const toggleSettingsBtn = document.getElementById("toggleSettingsBtn");
  const exportCsvBtn = document.getElementById("exportCsvBtn");
  const exportMdBtn = document.getElementById("exportMdBtn");
  const exportPdfBtn = document.getElementById("exportPdfBtn");

  const sourceWelcome = document.getElementById("sourceWelcome");
  const dropzone = document.getElementById("dropzone");
  const dropPickBtn = document.getElementById("dropPickBtn");
  const dropLoadLiveBtn = document.getElementById("dropLoadLiveBtn");

  const sourceBar = document.getElementById("sourceBar");
  const sourceTitle = document.getElementById("sourceTitle");
  const sourceMeta = document.getElementById("sourceMeta");
  const nonStandardJumpBtn = document.getElementById("nonStandardJumpBtn");
  const backToSourceBtn = document.getElementById("backToSourceBtn");

  const settingsPanel = document.getElementById("settingsPanel");
  const settingExcludeDrafts = document.getElementById("settingExcludeDrafts");
  const resetSettingsBtn = document.getElementById("resetSettingsBtn");

  const catNameInput = document.getElementById("catNameInput");
  const catKeywordsInput = document.getElementById("catKeywordsInput");
  const catHasContractorToggle = document.getElementById("catHasContractorToggle");
  const catHasContractorLabel = document.getElementById("catHasContractorLabel");
  const catIsSequentialToggle = document.getElementById("catIsSequentialToggle");
  const catIsSequentialLabel = document.getElementById("catIsSequentialLabel");
  const addCategoryBtn = document.getElementById("addCategoryBtn");
  const cancelEditCatBtn = document.getElementById("cancelEditCatBtn");
  const docCategoryList = document.getElementById("docCategoryList");

  const contractorFromInput = document.getElementById("contractorFromInput");
  const contractorToInput = document.getElementById("contractorToInput");
  const addContractorAliasBtn = document.getElementById("addContractorAliasBtn");
  const contractorAliasList = document.getElementById("contractorAliasList");

  const projectFromInput = document.getElementById("projectFromInput");
  const projectToInput = document.getElementById("projectToInput");
  const addProjectAliasBtn = document.getElementById("addProjectAliasBtn");
  const projectAliasList = document.getElementById("projectAliasList");

  const reportContent = document.getElementById("reportContent");
  const categoryBar = document.getElementById("categoryBar");
  const kpiGrid = document.getElementById("kpiGrid");
  const nonStandardBanner = document.getElementById("nonStandardBanner");
  const nonStandardBannerText = document.getElementById("nonStandardBannerText");
  const nonStandardBannerBtn = document.getElementById("nonStandardBannerBtn");
  const subTabs = document.getElementById("subTabs");
  const searchInput = document.getElementById("searchInput");
  const dateFromInput = document.getElementById("dateFromInput");
  const dateToInput = document.getElementById("dateToInput");
  const projectFilter = document.getElementById("projectFilter");
  const contractorFilter = document.getElementById("contractorFilter");
  const statusFilter = document.getElementById("statusFilter");
  const sortSelect = document.getElementById("sortSelect");
  const clearFiltersBtn = document.getElementById("clearFiltersBtn");
  const tabContent = document.getElementById("tabContent");

  let settings = Parser.cloneSettings(Storage.load(SETTINGS_KEY, Parser.DEFAULT_SETTINGS));
  let loadedSource = null; // { sourceName, exportedAt, records, isLive }
  let currentReport = null;
  let activeCategoryId = "hakedis"; // "hakedis" | category.id | "nonstandard" | "all"
  let activeSubTab = "pairs";       // "pairs" | "projects" | "contractors" | "insights"
  let editingCategoryIdx = null;
  const expandedPairKeys = new Set();
  let statusTimer = null;

  function escapeHtml(str) {
    return Utils.escapeHtml(str);
  }

  function showStatus(msg, isError = false) {
    statusMsg.style.color = isError ? "var(--danger)" : "var(--success)";
    statusMsg.textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusMsg.textContent = "";
    }, 4500);
  }

  function saveSettings() {
    Storage.save(SETTINGS_KEY, settings);
  }

  function syncSettingsUI() {
    settingExcludeDrafts.checked = settings.excludeDrafts;
  }

  function refreshLiveButtonLabels() {
    const raw = Storage.load(LIVE_LOGS_KEY, []);
    const count = Array.isArray(raw) ? raw.length : 0;
    const suffix = count > 0 ? ` (${count})` : "";
    dropLoadLiveBtn.textContent = `📋 Kayıt Tablosu'ndan Yükle${suffix}`;
  }

  function statusPillClass(status) {
    if (status === "onayli") return "status-approved";
    if (status === "taslak") return "status-draft";
    return "status-work";
  }

  function renderStatusBreakdownHtml(approvedCount, registeredCount, draftCount) {
    const pills = [];
    if (approvedCount > 0) {
      pills.push(`<span class="status-pill status-approved">${approvedCount} Onaylı</span>`);
    }
    if (registeredCount > 0) {
      pills.push(`<span class="status-pill status-work">${registeredCount} Kayıtlı</span>`);
    }
    if (draftCount > 0) {
      pills.push(`<span class="status-pill status-draft">${draftCount} Taslak</span>`);
    }
    return pills.length
      ? `<div class="status-mix">${pills.join("")}</div>`
      : `<span style="color:var(--muted);">—</span>`;
  }

  function renderDateDual(docDate, fileDateShort, fileDateFull) {
    const main = docDate ? `Evrak: ${escapeHtml(docDate)}` : "Evrak: —";
    const sub = fileDateShort ? `Dosya: ${escapeHtml(fileDateShort)}` : "Dosya: —";
    const titleAttr = fileDateFull ? ` title="Dosya Tarihi: ${escapeHtml(fileDateFull)}"` : "";
    return `
      <div class="date-dual"${titleAttr}>
        <span class="date-dual-main">${main}</span>
        <span class="date-dual-sub">${sub}</span>
      </div>
    `;
  }

  function updateNonStandardBanner() {
    if (!currentReport) return;
    const n = currentReport.summary.nonStandardCount;
    const hasNonStd = n > 0;
    nonStandardJumpBtn.classList.toggle("hidden", !hasNonStd);
    nonStandardJumpBtn.textContent = `⚠️ ${n} Standart Dışı`;
    nonStandardBanner.classList.toggle("hidden", !hasNonStd || activeCategoryId === "nonstandard");
    nonStandardBannerText.textContent = `${n} kayıt standart şablona uymadığı için diğer raporlara karıştırılmadı.`;
  }

  function syncFilterOptionVisibility() {
    const isHakedis = activeCategoryId === "hakedis";
    const isStandardTab = activeCategoryId !== "nonstandard" && activeCategoryId !== "all";
    const missingSeqOpt = statusFilter.querySelector('option[value="missing_seq"]');
    if (missingSeqOpt) {
      missingSeqOpt.hidden = !isHakedis;
      missingSeqOpt.disabled = !isHakedis;
    }
    if (!isHakedis && statusFilter.value === "missing_seq") {
      statusFilter.value = "all";
    }

    ["max-desc", "distinct-desc"].forEach(val => {
      const opt = sortSelect.querySelector(`option[value="${val}"]`);
      if (opt) {
        opt.hidden = !isStandardTab;
        opt.disabled = !isStandardTab;
      }
    });
    if (!isStandardTab && (sortSelect.value === "max-desc" || sortSelect.value === "distinct-desc")) {
      sortSelect.value = "default";
    }
  }

  function selectCategory(catId) {
    activeCategoryId = catId;
    syncFilterOptionVisibility();
    updateNonStandardBanner();
    renderCategoryBar();
    renderKpis();
    populateFilters();
    renderCurrentView();
  }

  function switchSubTab(tabName) {
    activeSubTab = tabName;
    subTabs.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tabName));
    renderCurrentView();
  }

  function renderAliasChips(container, list, type) {
    if (!list.length) {
      container.innerHTML = `<span style="font-size:0.76rem; color:var(--muted);">Henüz manuel kural eklenmedi.</span>`;
      return;
    }
    container.innerHTML = list
      .map((rule, idx) => `
        <span class="alias-chip">
          <span>${escapeHtml(rule.from)} → ${escapeHtml(rule.to)}</span>
          <button type="button" data-alias-type="${type}" data-alias-idx="${idx}" title="Kuralı kaldır">×</button>
        </span>
      `)
      .join("");
  }

  function renderDocCategoriesList() {
    if (!settings.docCategories.length) {
      docCategoryList.innerHTML = `<span style="font-size:0.76rem; color:var(--muted);">Tanımlı evrak türü yok.</span>`;
      return;
    }
    docCategoryList.innerHTML = settings.docCategories
      .map(
        (cat, idx) => `
        <span class="alias-chip cat-chip${editingCategoryIdx === idx ? " editing" : ""}">
          <span>${escapeHtml(cat.name)} <small>(${escapeHtml(cat.keywords.join(", "))})</small></span>
          ${cat.hasContractor === false ? `<span class="cat-mode-tag" title="Yüklenici yerine opsiyonel yapan bilgisi kullanılır">Yapan</span>` : ""}
          ${cat.isSequential ? `<span class="cat-mode-tag cat-mode-seq" title="Kayıtlar sıralı süreç aşamaları olarak izlenir">Süreç</span>` : ""}
          <button type="button" class="cat-edit-btn" data-cat-edit="${idx}" title="Anahtar kelimeleri düzenle">✎</button>
          <button type="button" data-cat-del="${idx}" title="Evrak türünü kaldır">×</button>
        </span>`
      )
      .join("");
  }

  function getSuggestionNames(type) {
    const map = new Map();
    const addName = val => {
      const clean = String(val || "").trim();
      if (!clean) return;
      const key = Parser.normTR(clean);
      if (key && !map.has(key)) map.set(key, clean);
    };

    if (currentReport) {
      if (type === "contractor") {
        (currentReport.rawContractorNames || []).forEach(addName);
        (currentReport.contractors || []).forEach(c => addName(c.contractor));
        (currentReport.categoryReports || []).forEach(cat => (cat.contractorsList || []).forEach(addName));
      } else {
        (currentReport.rawProjectNames || []).forEach(addName);
        (currentReport.projects || []).forEach(p => addName(p.project));
        (currentReport.categoryReports || []).forEach(cat => (cat.projectsList || []).forEach(addName));
      }
    }

    // Açık rapor yoksa veya ek kaynak olarak canlı Kayıt Tablosu kayıtlarından oku
    if (!currentReport) {
      const liveRaw = Storage.load(LIVE_LOGS_KEY, []);
      if (Array.isArray(liveRaw) && liveRaw.length > 0) {
        try {
          const extracted = Parser.extractRecordsFromPayload(liveRaw, "Kayıt Tablosu");
          extracted.records.forEach(rec => {
            const parsed = Parser.parseRecord(rec, settings.docCategories);
            if (!parsed.isStandard) return;
            addName(type === "contractor" ? parsed.rawContractor : parsed.rawProject);
          });
        } catch {
          // Sessiz geç
        }
      }
    }

    // PDF Oluşturma hafızası ve tanımlı birleştirme kurallarını da dahil et
    const memKey = type === "contractor" ? "mem_firm" : "mem_project";
    const memList = Storage.load(memKey, []);
    if (Array.isArray(memList)) memList.forEach(addName);

    const aliasRules = type === "contractor" ? settings.contractorAliases : settings.projectAliases;
    aliasRules.forEach(rule => {
      addName(rule.from);
      addName(rule.to);
    });

    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "tr-TR"));
  }

  function attachSuggestionDropdown(inputEl, getItemsFn) {
    const wrap = inputEl.closest(".mem-wrap");
    if (!wrap) return;

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "mem-toggle";
    toggleBtn.title = "Kayıtlı değerleri göster";
    toggleBtn.textContent = "▾";

    const menu = document.createElement("div");
    menu.className = "mem-menu";

    wrap.appendChild(toggleBtn);
    wrap.appendChild(menu);

    function renderMenu(filterText = "") {
      const q = Parser.normTR(filterText);
      const items = getItemsFn().filter(item => !q || Parser.normTR(item).includes(q));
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

        row.addEventListener("mousedown", e => {
          e.preventDefault();
          inputEl.value = val;
          menu.classList.remove("open");
          inputEl.focus();
        });

        row.appendChild(txt);
        menu.appendChild(row);
      });
    }

    function openMenu(showAll = false) {
      document.querySelectorAll(".mem-menu.open").forEach(m => {
        if (m !== menu) m.classList.remove("open");
      });
      renderMenu(showAll ? "" : inputEl.value);
      menu.classList.add("open");
    }

    inputEl.addEventListener("focus", () => openMenu(false));
    inputEl.addEventListener("input", () => openMenu(false));
    inputEl.addEventListener("keydown", e => {
      if (e.key === "Escape" || e.key === "Enter") menu.classList.remove("open");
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
  }

  function renderSettingsInsights() {
    renderDocCategoriesList();
    renderAliasChips(contractorAliasList, settings.contractorAliases, "contractor");
    renderAliasChips(projectAliasList, settings.projectAliases, "project");
  }

  function renderCategoryBar() {
    if (!currentReport) return;
    const s = currentReport.summary;
    const btns = [];

    if (currentReport.hasHakedisCategory) {
      const hkdCat = settings.docCategories.find(c => c.id === "hakedis");
      btns.push({
        id: "hakedis",
        label: hkdCat ? hkdCat.name : "Hakediş",
        count: s.hakedisFileCount,
        cls: s.hakedisFileCount === 0 ? "muted-cat" : ""
      });
    }

    currentReport.categoryReports.forEach(cat => {
      btns.push({
        id: cat.id,
        label: cat.name,
        count: cat.count,
        cls: cat.count === 0 ? "muted-cat" : ""
      });
    });

    btns.push({
      id: "nonstandard",
      label: "⚠️ Standart Dışı",
      count: s.nonStandardCount,
      cls: s.nonStandardCount > 0 ? "warn-cat" : "muted-cat"
    });

    btns.push({
      id: "all",
      label: "📄 Tüm Kayıtlar",
      count: s.totalFiles,
      cls: ""
    });

    categoryBar.innerHTML = btns
      .map(b => {
        const isActive = activeCategoryId === b.id;
        return `
          <button type="button" class="cat-btn ${b.cls} ${isActive ? "active" : ""}" data-cat-id="${escapeHtml(b.id)}">
            <span>${escapeHtml(b.label)}</span>
            <span class="cat-badge">${b.count}</span>
          </button>`;
      })
      .join("");
  }

  function getActiveCategoryObj() {
    if (!currentReport) return null;
    if (activeCategoryId === "hakedis" || activeCategoryId === "nonstandard" || activeCategoryId === "all") {
      return null;
    }
    return currentReport.categoryReports.find(c => c.id === activeCategoryId) || null;
  }

  function isActiveContractorMode() {
    const cat = getActiveCategoryObj();
    return cat ? cat.hasContractor !== false : true;
  }

  function populateFilters() {
    if (!currentReport) return;
    const prevProj = projectFilter.value;
    const prevCon = contractorFilter.value;
    const isContractorMode = isActiveContractorMode();

    let sourceRecs = [];
    if (activeCategoryId === "hakedis") {
      sourceRecs = currentReport.hakedisRecords;
    } else if (activeCategoryId === "all") {
      sourceRecs = currentReport.standardRecords;
    } else if (activeCategoryId !== "nonstandard") {
      const cat = currentReport.categoryReports.find(c => c.id === activeCategoryId);
      sourceRecs = cat ? cat.records : [];
    }

    const projList = Array.from(new Set(sourceRecs.map(r => r.project).filter(Boolean))).sort((a, b) => a.localeCompare(b, "tr-TR"));
    const conList = Array.from(new Set(sourceRecs.map(r => r.contractor).filter(Boolean))).sort((a, b) => a.localeCompare(b, "tr-TR"));
    const hasUnassigned = sourceRecs.some(r => !r.contractor);

    projectFilter.innerHTML = `<option value="all">Tüm Projeler (${projList.length})</option>` +
      projList.map(p => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");

    const allConLabel = isContractorMode ? "Tüm Yükleniciler" : "Tüm Yapanlar";
    contractorFilter.innerHTML = `<option value="all">${allConLabel} (${conList.length})</option>` +
      conList.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("") +
      (hasUnassigned ? `<option value="__unassigned__">Belirtilmemiş</option>` : "");
    contractorFilter.title = isContractorMode ? "Yükleniciye göre filtrele" : "Yapana göre filtrele";

    projectFilter.value = projList.includes(prevProj) ? prevProj : "all";
    const validConOpt = conList.includes(prevCon) || (prevCon === "__unassigned__" && hasUnassigned);
    contractorFilter.value = validConOpt ? prevCon : "all";

    const disableProjCon = activeCategoryId === "nonstandard";
    projectFilter.disabled = disableProjCon;
    contractorFilter.disabled = disableProjCon;
  }

  function renderKpis() {
    const s = currentReport.summary;
    let cards = [];

    if (activeCategoryId === "hakedis") {
      cards = [
        { label: "Proje Sayısı", value: s.projectCount, sub: "Hakediş çalışılan proje" },
        { label: "Proje–Yüklenici", value: s.pairCount, sub: "Aktif çalışma çifti" },
        { label: "Yüklenici Sayısı", value: s.contractorCount, sub: `${currentReport.insights.multiProjectContractors.length} çoklu proje yüklenicisi` },
        { label: "Toplam Hakediş", value: s.cumulativeMaxHkd, sub: "Ulaşılan son hakedişlerin toplamı" },
        { label: "Kayıtlı Onaylı Hakediş", value: s.approvedRegisteredHkdCount, sub: `${s.approvedRegisteredFileCount} / ${s.hakedisFileCount} kayıt` }
      ];
    } else if (activeCategoryId === "nonstandard") {
      const recs = currentReport.nonStandardRecords;
      cards = [
        { label: "Standart Dışı Kayıt", value: recs.length, sub: "Ana raporlara dahil edilmedi" },
        { label: "PDF Kaydı", value: recs.filter(r => r.ext === "PDF").length, sub: "Standart dışı PDF" },
        { label: "XLSX Kaydı", value: recs.filter(r => r.ext === "XLSX" || r.ext === "XLS").length, sub: "Standart dışı Excel" },
        { label: "Toplam Kayıt", value: s.totalFiles, sub: `${s.standardFileCount} standart kayıt` }
      ];
    } else if (activeCategoryId === "all") {
      const activeCatsCount = currentReport.categoryReports.filter(c => c.count > 0).length + (s.hakedisFileCount > 0 ? 1 : 0);
      cards = [
        { label: "Toplam Kayıt", value: s.totalFiles, sub: `${s.standardFileCount} standart • ${s.nonStandardCount} standart dışı` },
        { label: "Hakediş Kaydı", value: s.hakedisFileCount, sub: `${s.projectCount} proje` },
        { label: "Diğer Evraklar", value: s.categoryFileCount, sub: `${activeCatsCount} aktif evrak türü` },
        { label: "Standart Dışı", value: s.nonStandardCount, sub: "Şablon kontrolüne takılanlar" }
      ];
    } else {
      const cat = currentReport.categoryReports.find(c => c.id === activeCategoryId);
      if (cat) {
        const hasContractor = cat.hasContractor !== false;
        const entityLabel = hasContractor ? "Yüklenici" : "Yapan";
        const emptyEntitySub = hasContractor
          ? "Henüz yüklenici yok"
          : (cat.hasUnassigned ? "Yapan belirtilmemiş" : "Henüz yapan yok");
        cards = [
          { label: "Proje Sayısı", value: cat.projectCount, sub: (cat.projectsList || []).slice(0, 3).join(", ") || "Henüz proje yok" },
          { label: `Proje–${entityLabel}`, value: cat.pairCount, sub: "Aktif çalışma çifti" },
          { label: `${entityLabel} Sayısı`, value: cat.contractorCount, sub: (cat.contractorsList || []).slice(0, 3).join(", ") || emptyEntitySub },
          { label: cat.isSequential ? "Toplam Aşama" : `Toplam ${cat.name}`, value: cat.itemCount, sub: cat.statusSummary && cat.statusSummary !== "—" ? cat.statusSummary : "Henüz kayıt yok" },
          { label: "Toplam Kayıtlı", value: cat.approvedRegisteredItemCount, sub: `${cat.approvedRegisteredFileCount} / ${cat.count} kayıt` }
        ];
      }
    }

    kpiGrid.innerHTML = cards
      .map(
        c => `
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(c.label)}</div>
          <div class="kpi-value">${escapeHtml(c.value)}</div>
          <div class="kpi-sub">${escapeHtml(c.sub)}</div>
        </div>`
      )
      .join("");
  }

  function getFilterState() {
    return {
      q: Parser.normTR(searchInput.value),
      proj: projectFilter.value,
      con: contractorFilter.value,
      status: statusFilter.value,
      sort: sortSelect.value
    };
  }

  function matchesStatusFilterForPair(pair, statusVal) {
    if (statusVal === "all") return true;
    if (statusVal === "onayli") return pair.files.some(f => f.isApproved);
    if (statusVal === "draft") return pair.files.some(f => f.isDraft);
    if (statusVal === "missing_seq") return (pair.missingNumbers || []).length > 0;
    if (statusVal === "pdf") return pair.files.some(f => f.ext === "PDF");
    if (statusVal === "xlsx") return pair.files.some(f => f.ext === "XLSX" || f.ext === "XLS");
    return true;
  }

  function getFilteredHakedisPairs(f) {
    const list = currentReport.pairs.filter(p => {
      if (f.proj !== "all" && p.project !== f.proj) return false;
      if (f.con !== "all" && p.contractor !== f.con) return false;
      if (!matchesStatusFilterForPair(p, f.status)) return false;
      if (f.q) {
        const hay = Parser.normTR(`${p.project} ${p.contractor} ${p.seriesText} ${p.latestStatusLabel} ${p.mergedFromNames.join(" ")}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });
    if (f.sort === "max-desc") list.sort((a, b) => b.maxHkdNo - a.maxHkdNo);
    else if (f.sort === "distinct-desc") list.sort((a, b) => b.approvedRegisteredHkdCount - a.approvedRegisteredHkdCount);
    else if (f.sort === "name-asc") list.sort((a, b) => a.contractor.localeCompare(b.contractor, "tr-TR"));
    else if (f.sort === "date-desc") list.sort((a, b) => b.latestSortScore - a.latestSortScore);
    return list;
  }

  function renderPairsTab() {
    const list = getFilteredHakedisPairs(getFilterState());

    if (!list.length) {
      tabContent.innerHTML = `<div class="empty-box">Seçili filtrelere uygun hakediş kaydı bulunamadı.</div>`;
      return;
    }

    const sumMax = list.reduce((a, b) => a + b.maxHkdNo, 0);
    const sumApproved = list.reduce((a, b) => a + b.approvedRegisteredHkdCount, 0);

    const rowsHtml = list
      .map(p => {
        const isOpen = expandedPairKeys.has(p.key);
        const mergedBadge = p.mergedFromNames.length
          ? `<span class="merged-tag" title="Birleştirilen adlar">${escapeHtml(p.mergedFromNames.join(", "))} dahil</span>`
          : "";
        const missingHtml = p.missingRangeText
          ? `<span class="warn-pill" title="Yedekte olmayan önceki numaralar">${escapeHtml(p.missingRangeText)} yok</span>`
          : `<span class="ok-pill">Tam</span>`;

        const detailHtml = isOpen
          ? `<tr class="detail-row">
               <td colspan="9">
                 <div class="detail-list">
                   ${p.files
                     .map(
                       file => `
                     <div class="detail-item">
                       <div class="detail-item-left">
                         <span class="badge ${file.ext === "PDF" ? "badge-pdf" : "badge-muted"}">${escapeHtml(file.ext || "DOSYA")}</span>
                         <strong>${escapeHtml(file.fileName)}</strong>
                         <span class="status-pill ${statusPillClass(file.status)}">${escapeHtml(file.statusLabel)}</span>
                         ${file.rev ? `<span class="badge badge-muted">${escapeHtml(file.rev)}</span>` : ""}
                       </div>
                       <div class="detail-item-right">
                         Hkd: <strong>${escapeHtml(file.hkdLabel)}</strong>
                         ${file.docDate ? ` • Evrak: ${escapeHtml(file.docDate)}` : ""}
                         ${file.fileDate ? ` • Dosya: ${escapeHtml(file.fileDate)}` : ""}
                       </div>
                     </div>`
                     )
                     .join("")}
                 </div>
               </td>
             </tr>`
          : "";

        return `
          <tr class="clickable-row" data-pair-key="${escapeHtml(p.key)}" title="Kayıtları görmek için tıklayın">
            <td><span class="expand-icon">${isOpen ? "▼" : "▶"}</span><strong>${escapeHtml(p.project)}</strong></td>
            <td>${escapeHtml(p.contractor)}${mergedBadge}</td>
            <td class="num-cell"><span class="hkd-pill">${escapeHtml(p.maxHkdLabel)}</span></td>
            <td class="num-cell"><strong>${p.approvedRegisteredHkdCount}</strong></td>
            <td>${escapeHtml(p.seriesText || "—")}</td>
            <td class="num-cell">${missingHtml}</td>
            <td><span class="status-pill ${statusPillClass(p.latestStatus)}">${escapeHtml(p.latestStatusLabel)}</span></td>
            <td>${renderDateDual(p.firstDocDate, p.firstFileDateShort, p.firstFileDate)}</td>
            <td>${renderDateDual(p.latestDocDate, p.latestFileDateShort, p.latestFileDate)}</td>
          </tr>
          ${detailHtml}
        `;
      })
      .join("");

    tabContent.innerHTML = `
      <div class="table-wrap">
        <table class="rapor-table">
          <thead>
            <tr>
              <th>Proje</th>
              <th>Yüklenici</th>
              <th class="num-cell">En Son Hkd No</th>
              <th class="num-cell">Kayıtlı Onaylı Hkd</th>
              <th>Kayıttaki Seri</th>
              <th class="num-cell">Seri Durumu</th>
              <th>Son Durum</th>
              <th>Başlangıç Tarihi</th>
              <th>Son İşlem Tarihi</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="2">Görüntülenen Toplam (${list.length} eşleşme)</td>
              <td class="num-cell">${sumMax}</td>
              <td class="num-cell">${sumApproved}</td>
              <td colspan="5"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function getFilteredHakedisProjects(f) {
    const list = currentReport.projects.filter(p => {
      if (f.proj !== "all" && p.project !== f.proj) return false;
      if (f.con !== "all" && !p.contractors.includes(f.con)) return false;
      if (f.status !== "all" && !p.pairs.some(pair => matchesStatusFilterForPair(pair, f.status))) return false;
      if (f.q) {
        const hay = Parser.normTR(`${p.project} ${p.contractorSummary}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });
    if (f.sort === "max-desc") list.sort((a, b) => b.cumulativeMaxHkd - a.cumulativeMaxHkd);
    else if (f.sort === "distinct-desc") list.sort((a, b) => b.approvedRegisteredHkdCount - a.approvedRegisteredHkdCount);
    else if (f.sort === "name-asc") list.sort((a, b) => a.project.localeCompare(b.project, "tr-TR"));
    else if (f.sort === "date-desc") list.sort((a, b) => b.latestSortScore - a.latestSortScore);
    return list;
  }

  function renderProjectsTab(reportObj = currentReport) {
    const list = reportObj === currentReport
      ? getFilteredHakedisProjects(getFilterState())
      : (reportObj?.projects || []);

    if (!list.length) {
      tabContent.innerHTML = `<div class="empty-box">Seçili filtrelere uygun proje bulunamadı.</div>`;
      return;
    }

    const sumMax = list.reduce((a, b) => a + b.cumulativeMaxHkd, 0);
    const sumApproved = list.reduce((a, b) => a + b.approvedRegisteredHkdCount, 0);

    tabContent.innerHTML = `
      <div class="table-wrap">
        <table class="rapor-table">
          <thead>
            <tr>
              <th>Proje</th>
              <th class="num-cell">Yüklenici Sayısı</th>
              <th>Yükleniciler ve Son Hakedişler</th>
              <th class="num-cell">Toplam Hakediş</th>
              <th class="num-cell">Kayıtlı Onaylı Hkd</th>
              <th>Başlangıç Tarihi</th>
              <th>Son İşlem Tarihi</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                p => `
              <tr>
                <td><strong>${escapeHtml(p.project)}</strong></td>
                <td class="num-cell"><span class="hkd-pill">${p.contractorCount}</span></td>
                <td>${escapeHtml(p.contractorSummary)}</td>
                <td class="num-cell"><strong>${p.cumulativeMaxHkd}</strong></td>
                <td class="num-cell">${p.approvedRegisteredHkdCount}</td>
                <td>${renderDateDual(p.firstDocDate, p.firstFileDateShort, p.firstFileDate)}</td>
                <td>${renderDateDual(p.latestDocDate, p.latestFileDateShort, p.latestFileDate)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
          <tfoot>
            <tr>
              <td>Toplam (${list.length} proje)</td>
              <td class="num-cell">—</td>
              <td></td>
              <td class="num-cell">${sumMax}</td>
              <td class="num-cell">${sumApproved}</td>
              <td colspan="2"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function getFilteredHakedisContractors(f) {
    const list = currentReport.contractors.filter(c => {
      if (f.con !== "all" && c.contractor !== f.con) return false;
      if (f.proj !== "all" && !c.projects.includes(f.proj)) return false;
      if (f.status !== "all" && !c.pairs.some(pair => matchesStatusFilterForPair(pair, f.status))) return false;
      if (f.q) {
        const hay = Parser.normTR(`${c.contractor} ${c.projectSummary} ${c.mergedFromNames.join(" ")}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });
    if (f.sort === "max-desc") list.sort((a, b) => b.cumulativeMaxHkd - a.cumulativeMaxHkd);
    else if (f.sort === "distinct-desc") list.sort((a, b) => b.approvedRegisteredHkdCount - a.approvedRegisteredHkdCount);
    else if (f.sort === "name-asc") list.sort((a, b) => a.contractor.localeCompare(b.contractor, "tr-TR"));
    else if (f.sort === "date-desc") list.sort((a, b) => b.latestSortScore - a.latestSortScore);
    return list;
  }

  function renderContractorsTab(reportObj = currentReport) {
    const list = reportObj === currentReport
      ? getFilteredHakedisContractors(getFilterState())
      : (reportObj?.contractors || []);

    if (!list.length) {
      tabContent.innerHTML = `<div class="empty-box">Seçili filtrelere uygun yüklenici bulunamadı.</div>`;
      return;
    }

    const sumMax = list.reduce((a, b) => a + b.cumulativeMaxHkd, 0);
    const sumApproved = list.reduce((a, b) => a + b.approvedRegisteredHkdCount, 0);

    tabContent.innerHTML = `
      <div class="table-wrap">
        <table class="rapor-table">
          <thead>
            <tr>
              <th>Yüklenici</th>
              <th class="num-cell">Proje Sayısı</th>
              <th>Çalıştığı Proje(ler) ve Son Hkd</th>
              <th class="num-cell">Toplam Hakediş</th>
              <th class="num-cell">Kayıtlı Onaylı Hkd</th>
              <th>Başlangıç Tarihi</th>
              <th>Son İşlem Tarihi</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(c => {
                const mergedBadge = c.mergedFromNames.length
                  ? `<span class="merged-tag">${escapeHtml(c.mergedFromNames.join(", "))} dahil</span>`
                  : "";
                return `
                  <tr>
                    <td><strong>${escapeHtml(c.contractor)}</strong>${mergedBadge}</td>
                    <td class="num-cell"><span class="hkd-pill">${c.projectCount}</span></td>
                    <td>${escapeHtml(c.projectSummary)}</td>
                    <td class="num-cell"><strong>${c.cumulativeMaxHkd}</strong></td>
                    <td class="num-cell">${c.approvedRegisteredHkdCount}</td>
                    <td>${renderDateDual(c.firstDocDate, c.firstFileDateShort, c.firstFileDate)}</td>
                    <td>${renderDateDual(c.latestDocDate, c.latestFileDateShort, c.latestFileDate)}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
          <tfoot>
            <tr>
              <td>Toplam (${list.length} yüklenici)</td>
              <td class="num-cell">—</td>
              <td></td>
              <td class="num-cell">${sumMax}</td>
              <td class="num-cell">${sumApproved}</td>
              <td colspan="2"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function renderInsightsTab() {
    const ins = currentReport.insights;

    const multiHtml = ins.multiProjectContractors.length
      ? ins.multiProjectContractors
          .map(c => `<li><strong>${escapeHtml(c.contractor)}</strong> (${c.projectCount} proje): ${escapeHtml(c.projectSummary)}</li>`)
          .join("")
      : `<li>Birden fazla projede yer alan yüklenici yok.</li>`;

    const draftPairHtml = ins.draftAndApprovedPairs.length
      ? ins.draftAndApprovedPairs
          .map(p => {
            const bothGroups = p.hkdGroups.filter(g => g.hasApproved && g.hasDraft).map(g => `Hkd-${g.hkdLabel}`).join(", ");
            return `<li><strong>${escapeHtml(p.project)}</strong> — ${escapeHtml(p.contractor)} (${escapeHtml(bothGroups)})</li>`;
          })
          .join("")
      : `<li>Taslak ve Onaylı çift kaydı bulunan hakediş yok.</li>`;

    const missingSeqHtml = ins.missingSequencePairs.length
      ? ins.missingSequencePairs
          .map(
            p => `<li><strong>${escapeHtml(p.project)}</strong> — ${escapeHtml(p.contractor)} (Son: ${escapeHtml(p.maxHkdLabel)}, Eksik: <span class="warn-pill">${escapeHtml(p.missingRangeText)}</span>)</li>`
          )
          .join("")
      : `<li>Tüm hakediş serileri 01'den itibaren eksiksiz görünüyor.</li>`;

    const nonStdHtml = ins.nonStandardRecords.length
      ? ins.nonStandardRecords
          .map(r => `<li><code>${escapeHtml(r.fileName)}</code> (${escapeHtml(r.ext || "—")}) — <small>${escapeHtml(r.unparsedReason)}</small></li>`)
          .join("")
      : `<li>Tüm kayıt adları standart şablona uygun.</li>`;

    tabContent.innerHTML = `
      <div class="insights-grid">
        <div class="insight-card">
          <h4>🏗️ Birden Fazla Projede Çalışanlar <span class="badge">${ins.multiProjectContractors.length}</span></h4>
          <ul class="insight-list">${multiHtml}</ul>
        </div>
        <div class="insight-card">
          <h4>📝 Taslak + Onaylı Birlikte Bulunanlar <span class="badge">${ins.draftAndApprovedPairs.length}</span></h4>
          <ul class="insight-list">${draftPairHtml}</ul>
        </div>
        <div class="insight-card">
          <h4>🔢 Önceki Hakediş Numarası Kayıtta Eksik Olanlar <span class="badge">${ins.missingSequencePairs.length}</span></h4>
          <ul class="insight-list">${missingSeqHtml}</ul>
        </div>
        <div class="insight-card">
          <h4>⚠️ Standart Dışı Şablonlar <span class="badge">${ins.nonStandardRecords.length}</span></h4>
          <ul class="insight-list">${nonStdHtml}</ul>
        </div>
      </div>
    `;
  }

  function getFilteredCategorySeqPairs(cat, f) {
    const seqList = cat.pairs.filter(p => {
      if (f.proj !== "all" && p.project !== f.proj) return false;
      if (f.con === "__unassigned__") {
        if (p.contractor) return false;
      } else if (f.con !== "all" && p.contractor !== f.con) {
        return false;
      }
      if (!matchesStatusFilterForPair(p, f.status)) return false;
      if (f.q) {
        const hay = Parser.normTR(`${p.project} ${p.contractor} ${p.stagesText} ${p.latestStatusLabel} ${p.mergedFromNames.join(" ")}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });
    if (f.sort === "max-desc") seqList.sort((a, b) => b.stageCount - a.stageCount);
    else if (f.sort === "distinct-desc") seqList.sort((a, b) => b.approvedRegisteredCount - a.approvedRegisteredCount);
    else if (f.sort === "name-asc") seqList.sort((a, b) => (a.contractor || "—").localeCompare(b.contractor || "—", "tr-TR"));
    else if (f.sort === "date-desc") seqList.sort((a, b) => b.latestSortScore - a.latestSortScore);
    return seqList;
  }

  function getFilteredCategoryItems(cat, f) {
    const list = cat.items.filter(it => {
      if (f.proj !== "all" && it.project !== f.proj) return false;
      if (f.con === "__unassigned__") {
        if (it.contractor) return false;
      } else if (f.con !== "all" && it.contractor !== f.con) {
        return false;
      }
      if (!matchesStatusFilterForPair(it, f.status)) return false;
      if (f.q) {
        const hay = Parser.normTR(`${it.project} ${it.contractor} ${it.subject} ${it.revsText} ${it.statusLabel} ${it.mergedFromNames.join(" ")}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });
    if (f.sort === "max-desc") list.sort((a, b) => b.fileCount - a.fileCount);
    else if (f.sort === "distinct-desc") {
      list.sort((a, b) => (b.isRegisteredApproved ? 1 : 0) - (a.isRegisteredApproved ? 1 : 0) || (b.status === "onayli" ? 1 : 0) - (a.status === "onayli" ? 1 : 0));
    } else if (f.sort === "name-asc") {
      list.sort((a, b) => a.project.localeCompare(b.project, "tr-TR") || a.subject.localeCompare(b.subject, "tr-TR"));
    } else if (f.sort === "date-desc") {
      list.sort((a, b) => b.latestSortScore - a.latestSortScore);
    }
    return list;
  }

  function renderCategoryPairsTab(cat) {
    const f = getFilterState();
    const hasContractor = cat.hasContractor !== false;
    const entityLabel = hasContractor ? "Yüklenici" : "Yapan";

    if (cat.isSequential) {
      const seqList = getFilteredCategorySeqPairs(cat, f);

      if (!seqList.length) {
        tabContent.innerHTML = `<div class="empty-box">Seçili filtrelere uygun ${escapeHtml(cat.name)} kaydı bulunamadı.</div>`;
        return;
      }

      const sumStages = seqList.reduce((a, b) => a + b.stageCount, 0);
      const sumApproved = seqList.reduce((a, b) => a + b.approvedRegisteredCount, 0);

      const seqRowsHtml = seqList
        .map(p => {
          const expandKey = `${cat.id}::${p.key}`;
          const isOpen = expandedPairKeys.has(expandKey);
          const mergedBadge = p.mergedFromNames.length
            ? `<span class="merged-tag" title="Birleştirilen adlar">${escapeHtml(p.mergedFromNames.join(", "))} dahil</span>`
            : "";
          const entityHtml = p.contractor
            ? `${escapeHtml(p.contractor)}${mergedBadge}`
            : `<span style="color:var(--muted);">—</span>`;

          const detailHtml = isOpen
            ? `<tr class="detail-row">
                 <td colspan="8">
                   <div class="detail-list">
                     ${p.files
                       .map(
                         file => `
                       <div class="detail-item">
                         <div class="detail-item-left">
                           <span class="badge ${file.ext === "PDF" ? "badge-pdf" : "badge-muted"}">${escapeHtml(file.ext || "DOSYA")}</span>
                           <strong>${escapeHtml(file.fileName)}</strong>
                           <span class="status-pill ${statusPillClass(file.status)}">${escapeHtml(file.statusLabel)}</span>
                           ${file.rev ? `<span class="badge badge-muted">${escapeHtml(file.rev)}</span>` : ""}
                         </div>
                         <div class="detail-item-right">
                           ${file.subject ? `Aşama: <strong>${escapeHtml(file.subject)}</strong>` : ""}
                           ${file.docDate ? ` • Evrak: ${escapeHtml(file.docDate)}` : ""}
                           ${file.fileDate ? ` • Dosya: ${escapeHtml(file.fileDate)}` : ""}
                         </div>
                       </div>`
                       )
                       .join("")}
                   </div>
                 </td>
               </tr>`
            : "";

          return `
            <tr class="clickable-row" data-pair-key="${escapeHtml(expandKey)}" title="Kayıtları görmek için tıklayın">
              <td><span class="expand-icon">${isOpen ? "▼" : "▶"}</span><strong>${escapeHtml(p.project)}</strong></td>
              <td>${entityHtml}</td>
              <td class="num-cell"><span class="hkd-pill">${p.stageCount}</span></td>
              <td class="num-cell"><strong>${p.approvedRegisteredCount}</strong></td>
              <td>${escapeHtml(p.stagesText)}</td>
              <td><span class="status-pill ${statusPillClass(p.latestStatus)}">${escapeHtml(p.latestStatusLabel)}</span></td>
              <td>${renderDateDual(p.firstDocDate, p.firstFileDateShort, p.firstFileDate)}</td>
              <td>${renderDateDual(p.latestDocDate, p.latestFileDateShort, p.latestFileDate)}</td>
            </tr>
            ${detailHtml}
          `;
        })
        .join("");

      tabContent.innerHTML = `
        <div class="table-wrap">
          <table class="rapor-table">
            <thead>
              <tr>
                <th>Proje</th>
                <th>${entityLabel}</th>
                <th class="num-cell">Toplam Aşama</th>
                <th class="num-cell">Kayıtlı Onaylı</th>
                <th>Kayıttaki Aşamalar</th>
                <th>Son Durum</th>
                <th>Başlangıç Tarihi</th>
                <th>Son İşlem Tarihi</th>
              </tr>
            </thead>
            <tbody>${seqRowsHtml}</tbody>
            <tfoot>
              <tr>
                <td colspan="2">Görüntülenen Toplam (${seqList.length} eşleşme)</td>
                <td class="num-cell">${sumStages}</td>
                <td class="num-cell">${sumApproved}</td>
                <td colspan="4"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;
      return;
    }

    const list = getFilteredCategoryItems(cat, f);

    if (!list.length) {
      tabContent.innerHTML = `<div class="empty-box">Seçili filtrelere uygun ${escapeHtml(cat.name)} kaydı bulunamadı.</div>`;
      return;
    }

    const sumApproved = list.filter(it => it.status === "onayli").length;
    const sumRegistered = list.filter(it => it.status === "kayitli").length;
    const sumDraft = list.filter(it => it.status === "taslak").length;

    const rowsHtml = list
      .map(it => {
        const expandKey = `${cat.id}::${it.key}`;
        const isOpen = expandedPairKeys.has(expandKey);
        const mergedBadge = it.mergedFromNames.length
          ? `<span class="merged-tag" title="Birleştirilen adlar">${escapeHtml(it.mergedFromNames.join(", "))} dahil</span>`
          : "";
        const entityHtml = it.contractor
          ? `${escapeHtml(it.contractor)}${mergedBadge}`
          : `<span style="color:var(--muted);">—</span>`;

        const detailHtml = isOpen
          ? `<tr class="detail-row">
               <td colspan="7">
                 <div class="detail-list">
                   ${it.files
                     .map(
                       file => `
                     <div class="detail-item">
                       <div class="detail-item-left">
                         <span class="badge ${file.ext === "PDF" ? "badge-pdf" : "badge-muted"}">${escapeHtml(file.ext || "DOSYA")}</span>
                         <strong>${escapeHtml(file.fileName)}</strong>
                         <span class="status-pill ${statusPillClass(file.status)}">${escapeHtml(file.statusLabel)}</span>
                         ${file.rev ? `<span class="badge badge-muted">${escapeHtml(file.rev)}</span>` : ""}
                       </div>
                       <div class="detail-item-right">
                         ${file.docDate ? `Evrak: ${escapeHtml(file.docDate)}` : ""}
                         ${file.fileDate ? `${file.docDate ? " • " : ""}Dosya: ${escapeHtml(file.fileDate)}` : ""}
                       </div>
                     </div>`
                     )
                     .join("")}
                 </div>
               </td>
             </tr>`
          : "";

        return `
          <tr class="clickable-row" data-pair-key="${escapeHtml(expandKey)}" title="Kayıtları görmek için tıklayın">
            <td><span class="expand-icon">${isOpen ? "▼" : "▶"}</span><strong>${escapeHtml(it.project)}</strong></td>
            <td>${entityHtml}</td>
            <td><strong>${escapeHtml(it.subject)}</strong></td>
            <td class="num-cell">${it.revs.length ? `<span class="badge badge-muted">${escapeHtml(it.revsText)}</span>` : "—"}</td>
            <td><span class="status-pill ${statusPillClass(it.status)}">${escapeHtml(it.statusLabel)}</span></td>
            <td>${renderDateDual(it.firstDocDate, it.firstFileDateShort, it.firstFileDate)}</td>
            <td>${renderDateDual(it.latestDocDate, it.latestFileDateShort, it.latestFileDate)}</td>
          </tr>
          ${detailHtml}
        `;
      })
      .join("");

    tabContent.innerHTML = `
      <div class="table-wrap">
        <table class="rapor-table">
          <thead>
            <tr>
              <th>Proje</th>
              <th>${entityLabel}</th>
              <th>Konu / İş Kalemi</th>
              <th class="num-cell">Revizyon</th>
              <th>Durum</th>
              <th>Başlangıç Tarihi</th>
              <th>Son İşlem Tarihi</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="4">Görüntülenen Toplam (${list.length} evrak)</td>
              <td>${renderStatusBreakdownHtml(sumApproved, sumRegistered, sumDraft)}</td>
              <td colspan="2"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function getFilteredCategoryProjects(cat, f) {
    const list = cat.projects.filter(p => {
      if (f.proj !== "all" && p.project !== f.proj) return false;
      if (f.con === "__unassigned__") {
        if (!p.items.some(it => !it.contractor)) return false;
      } else if (f.con !== "all" && !p.contractors.includes(f.con)) {
        return false;
      }
      if (f.status !== "all" && !p.items.some(it => matchesStatusFilterForPair(it, f.status))) return false;
      if (f.q) {
        const hay = Parser.normTR(`${p.project} ${p.contractorSummary} ${p.statusSummary}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });
    if (f.sort === "max-desc") list.sort((a, b) => b.itemCount - a.itemCount);
    else if (f.sort === "distinct-desc") list.sort((a, b) => b.approvedRegisteredCount - a.approvedRegisteredCount);
    else if (f.sort === "name-asc") list.sort((a, b) => a.project.localeCompare(b.project, "tr-TR"));
    else if (f.sort === "date-desc") list.sort((a, b) => b.latestSortScore - a.latestSortScore);
    return list;
  }

  function renderCategoryProjectsTab(cat, prefilteredCat = null) {
    const hasContractor = cat.hasContractor !== false;
    const entityLabel = hasContractor ? "Yüklenici" : "Yapan";
    const entityPlural = hasContractor ? "Yükleniciler" : "Yapanlar";
    const list = prefilteredCat
      ? prefilteredCat.projects
      : getFilteredCategoryProjects(cat, getFilterState());

    if (!list.length) {
      tabContent.innerHTML = `<div class="empty-box">Seçili filtrelere uygun proje bulunamadı.</div>`;
      return;
    }

    const sumItems = list.reduce((a, b) => a + b.itemCount, 0);
    const sumRegItems = list.reduce((a, b) => a + b.approvedRegisteredCount, 0);
    const sumApproved = list.reduce((a, b) => a + b.approvedCount, 0);
    const sumRegistered = list.reduce((a, b) => a + b.registeredCount, 0);
    const sumDraft = list.reduce((a, b) => a + b.draftCount, 0);
    const isSequential = Boolean(cat.isSequential);

    tabContent.innerHTML = `
      <div class="table-wrap">
        <table class="rapor-table">
          <thead>
            <tr>
              <th>Proje</th>
              <th class="num-cell">${entityLabel} Sayısı</th>
              <th>${entityPlural} ve ${isSequential ? "Aşama Sayısı" : "Evrak Sayısı"}</th>
              <th class="num-cell">${isSequential ? "Toplam Aşama" : "Toplam Evrak"}</th>
              <th>${isSequential ? "Kayıtlı Onaylı" : "Durum Dağılımı"}</th>
              <th>Başlangıç Tarihi</th>
              <th>Son İşlem Tarihi</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                p => `
              <tr>
                <td><strong>${escapeHtml(p.project)}</strong></td>
                <td class="num-cell"><span class="hkd-pill">${p.contractorCount}</span></td>
                <td>${escapeHtml(p.contractorSummary)}</td>
                <td class="num-cell"><strong>${p.itemCount}</strong></td>
                ${isSequential
                  ? `<td class="num-cell">${p.approvedRegisteredCount}</td>`
                  : `<td>${renderStatusBreakdownHtml(p.approvedCount, p.registeredCount, p.draftCount)}</td>`}
                <td>${renderDateDual(p.firstDocDate, p.firstFileDateShort, p.firstFileDate)}</td>
                <td>${renderDateDual(p.latestDocDate, p.latestFileDateShort, p.latestFileDate)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
          <tfoot>
            <tr>
              <td>Toplam (${list.length} proje)</td>
              <td class="num-cell">—</td>
              <td></td>
              <td class="num-cell">${sumItems}</td>
              ${isSequential
                ? `<td class="num-cell">${sumRegItems}</td>`
                : `<td>${renderStatusBreakdownHtml(sumApproved, sumRegistered, sumDraft)}</td>`}
              <td colspan="2"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function getFilteredCategoryContractors(cat, f) {
    const list = cat.contractors.filter(c => {
      if (f.con === "__unassigned__") {
        if (!c.isUnassigned) return false;
      } else if (f.con !== "all" && c.contractor !== f.con) {
        return false;
      }
      if (f.proj !== "all" && !c.projects.includes(f.proj)) return false;
      if (f.status !== "all" && !c.items.some(it => matchesStatusFilterForPair(it, f.status))) return false;
      if (f.q) {
        const hay = Parser.normTR(`${c.contractor} ${c.projectSummary} ${c.statusSummary} ${c.mergedFromNames.join(" ")}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });
    if (f.sort === "max-desc") list.sort((a, b) => b.itemCount - a.itemCount);
    else if (f.sort === "distinct-desc") list.sort((a, b) => b.approvedRegisteredCount - a.approvedRegisteredCount);
    else if (f.sort === "name-asc") list.sort((a, b) => a.contractor.localeCompare(b.contractor, "tr-TR"));
    else if (f.sort === "date-desc") list.sort((a, b) => b.latestSortScore - a.latestSortScore);
    return list;
  }

  function renderCategoryContractorsTab(cat, prefilteredCat = null) {
    const hasContractor = cat.hasContractor !== false;
    const entityLabel = hasContractor ? "Yüklenici" : "Yapan";
    const entityLower = hasContractor ? "yüklenici" : "yapan";
    const list = prefilteredCat
      ? prefilteredCat.contractors
      : getFilteredCategoryContractors(cat, getFilterState());

    if (!list.length) {
      tabContent.innerHTML = `<div class="empty-box">Seçili filtrelere uygun ${entityLower} bulunamadı.</div>`;
      return;
    }

    const sumItems = list.reduce((a, b) => a + b.itemCount, 0);
    const sumRegItems = list.reduce((a, b) => a + b.approvedRegisteredCount, 0);
    const sumApproved = list.reduce((a, b) => a + b.approvedCount, 0);
    const sumRegistered = list.reduce((a, b) => a + b.registeredCount, 0);
    const sumDraft = list.reduce((a, b) => a + b.draftCount, 0);
    const namedCount = list.filter(c => !c.isUnassigned).length;
    const hasUnassigned = list.some(c => c.isUnassigned);
    const isSequential = Boolean(cat.isSequential);

    tabContent.innerHTML = `
      <div class="table-wrap">
        <table class="rapor-table">
          <thead>
            <tr>
              <th>${entityLabel}</th>
              <th class="num-cell">Proje Sayısı</th>
              <th>Çalıştığı Proje(ler) ve ${isSequential ? "Aşama Sayısı" : "Evrak Sayısı"}</th>
              <th class="num-cell">${isSequential ? "Toplam Aşama" : "Toplam Evrak"}</th>
              <th>${isSequential ? "Kayıtlı Onaylı" : "Durum Dağılımı"}</th>
              <th>Başlangıç Tarihi</th>
              <th>Son İşlem Tarihi</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(c => {
                const mergedBadge = c.mergedFromNames.length
                  ? `<span class="merged-tag">${escapeHtml(c.mergedFromNames.join(", "))} dahil</span>`
                  : "";
                const nameHtml = c.isUnassigned
                  ? `<span style="color:var(--muted); font-style:italic;">Belirtilmemiş</span>`
                  : `<strong>${escapeHtml(c.contractor)}</strong>${mergedBadge}`;
                return `
                  <tr>
                    <td>${nameHtml}</td>
                    <td class="num-cell"><span class="hkd-pill">${c.projectCount}</span></td>
                    <td>${escapeHtml(c.projectSummary)}</td>
                    <td class="num-cell"><strong>${c.itemCount}</strong></td>
                    ${isSequential
                      ? `<td class="num-cell">${c.approvedRegisteredCount}</td>`
                      : `<td>${renderStatusBreakdownHtml(c.approvedCount, c.registeredCount, c.draftCount)}</td>`}
                    <td>${renderDateDual(c.firstDocDate, c.firstFileDateShort, c.firstFileDate)}</td>
                    <td>${renderDateDual(c.latestDocDate, c.latestFileDateShort, c.latestFileDate)}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
          <tfoot>
            <tr>
              <td>Toplam (${namedCount} ${entityLower}${hasUnassigned ? " + belirtilmemiş" : ""})</td>
              <td class="num-cell">—</td>
              <td></td>
              <td class="num-cell">${sumItems}</td>
              ${isSequential
                ? `<td class="num-cell">${sumRegItems}</td>`
                : `<td>${renderStatusBreakdownHtml(sumApproved, sumRegistered, sumDraft)}</td>`}
              <td colspan="2"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function renderCategoryInsightsTab(cat) {
    const ins = cat.insights;
    const entityLower = cat.hasContractor !== false ? "yüklenici" : "yapan";

    const multiHtml = ins.multiProjectContractors.length
      ? ins.multiProjectContractors
          .map(c => `<li><strong>${escapeHtml(c.contractor)}</strong> (${c.projectCount} proje): ${escapeHtml(c.projectSummary)}</li>`)
          .join("")
      : `<li>Birden fazla projede yer alan ${entityLower} yok.</li>`;

    const draftPairHtml = ins.draftAndApprovedItems.length
      ? ins.draftAndApprovedItems
          .map(it => `<li><strong>${escapeHtml(it.project)}</strong>${it.contractor ? ` — ${escapeHtml(it.contractor)}` : ""} — ${escapeHtml(it.subject)}</li>`)
          .join("")
      : `<li>Aynı konuda Taslak ve Onaylı çift kaydı bulunan evrak yok.</li>`;

    const draftOnlyHtml = ins.draftOnlyItems.length
      ? ins.draftOnlyItems
          .map(it => `<li><strong>${escapeHtml(it.project)}</strong>${it.contractor ? ` — ${escapeHtml(it.contractor)}` : ""} — ${escapeHtml(it.subject)} <span class="badge badge-muted">${it.fileCount} dosya</span></li>`)
          .join("")
      : `<li>Yalnızca taslak olarak bekleyen evrak yok.</li>`;

    const nonStdHtml = ins.nonStandardRecords.length
      ? ins.nonStandardRecords
          .map(r => `<li><code>${escapeHtml(r.fileName)}</code> (${escapeHtml(r.ext || "—")}) — <small>${escapeHtml(r.unparsedReason)}</small></li>`)
          .join("")
      : `<li>Tüm kayıt adları standart şablona uygun.</li>`;

    tabContent.innerHTML = `
      <div class="insights-grid">
        <div class="insight-card">
          <h4>🏗️ Birden Fazla Projede Çalışanlar <span class="badge">${ins.multiProjectContractors.length}</span></h4>
          <ul class="insight-list">${multiHtml}</ul>
        </div>
        <div class="insight-card">
          <h4>📝 Aynı Konuda Taslak + Onaylı Birlikte Bulunanlar <span class="badge">${ins.draftAndApprovedItems.length}</span></h4>
          <ul class="insight-list">${draftPairHtml}</ul>
        </div>
        <div class="insight-card">
          <h4>⏳ Yalnızca Taslak Bekleyenler <span class="badge">${ins.draftOnlyItems.length}</span></h4>
          <ul class="insight-list">${draftOnlyHtml}</ul>
        </div>
        <div class="insight-card">
          <h4>⚠️ Standart Dışı Şablonlar <span class="badge">${ins.nonStandardRecords.length}</span></h4>
          <ul class="insight-list">${nonStdHtml}</ul>
        </div>
      </div>
    `;
  }

  function renderCategoryView(catId, viewReport = currentReport) {
    const cat = currentReport.categoryReports.find(c => c.id === catId);
    if (!cat) {
      tabContent.innerHTML = `<div class="empty-box">Evrak türü bulunamadı.</div>`;
      return;
    }

    if (cat.count === 0) {
      tabContent.innerHTML = `<div class="empty-box">Bu türde henüz kayıtlı evrak bulunmuyor.</div>`;
      return;
    }

    const viewCat = viewReport?.categoryReports?.find(c => c.id === catId) || cat;
    if (activeSubTab === "pairs") renderCategoryPairsTab(cat);
    else if (activeSubTab === "projects") renderCategoryProjectsTab(cat, viewCat);
    else if (activeSubTab === "contractors") renderCategoryContractorsTab(cat, viewCat);
    else renderCategoryInsightsTab(cat);
  }

  function getFilteredNonStandardRecords(f) {
    const list = currentReport.nonStandardRecords.filter(r => {
      if (f.status === "onayli" && !r.isApproved) return false;
      if (f.status === "draft" && !r.isDraft) return false;
      if (f.status === "pdf" && r.ext !== "PDF") return false;
      if (f.status === "xlsx" && r.ext !== "XLSX" && r.ext !== "XLS") return false;
      if (f.q) {
        const hay = Parser.normTR(`${r.fileName} ${r.ext} ${r.unparsedReason}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });
    if (f.sort === "name-asc") list.sort((a, b) => a.fileName.localeCompare(b.fileName, "tr-TR"));
    else if (f.sort === "date-desc") list.sort((a, b) => b.fileDateScore - a.fileDateScore);
    return list;
  }

  function renderNonStandardView() {
    const list = getFilteredNonStandardRecords(getFilterState());

    const guideHtml = `
      <div class="template-guide">
        <strong>Beklenen Standart Şablon:</strong>
        <code>ProjeAdı_YükleniciAdı_Konu_YYYYAAGG</code> / yüklenicisiz türler için <code>ProjeAdı_[Yapan_]Konu_YYYYAAGG</code>
        <span style="color:var(--muted);">— Proje adı, konu/hakediş tanımı veya gereken yüklenici alanı eksik ya da şablon dışı olan kayıtlar diğer raporlara karıştırılmadan burada gösterilir.</span>
      </div>
    `;

    if (currentReport.nonStandardRecords.length === 0) {
      tabContent.innerHTML = guideHtml + `
        <div class="empty-box success">
          ✅ Tüm kayıtlar standart şablona uygun! Standart dışı kayıt bulunamadı.
        </div>
      `;
      return;
    }

    if (!list.length) {
      tabContent.innerHTML = guideHtml + `<div class="empty-box">Arama veya filtreyle eşleşen standart dışı kayıt bulunamadı.</div>`;
      return;
    }

    tabContent.innerHTML = guideHtml + `
      <div class="table-wrap">
        <table class="rapor-table">
          <thead>
            <tr>
              <th>Kayıt Adı</th>
              <th class="num-cell">Uzantı</th>
              <th>Tespit Edilen Sorun</th>
              <th>Evrak / Dosya Tarihi</th>
              <th>Eklenme Tarihi</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                r => `
              <tr>
                <td><strong>${escapeHtml(r.fileName)}</strong></td>
                <td class="num-cell"><span class="badge ${r.ext === "PDF" ? "badge-pdf" : "badge-muted"}">${escapeHtml(r.ext || "—")}</span></td>
                <td><span class="warn-pill">${escapeHtml(r.unparsedReason)}</span></td>
                <td>${renderDateDual(r.docDate, r.fileDateShort, r.fileDate)}</td>
                <td>${escapeHtml(r.addedAt || "—")}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAllRecordsView() {
    const f = getFilterState();
    let list = currentReport.records.filter(r => {
      if (f.proj !== "all" && (!r.isStandard || r.project !== f.proj)) return false;
      if (f.con === "__unassigned__") {
        if (!r.isStandard || r.contractor) return false;
      } else if (f.con !== "all" && (!r.isStandard || r.contractor !== f.con)) {
        return false;
      }
      if (f.status === "onayli" && !r.isApproved) return false;
      if (f.status === "draft" && !r.isDraft) return false;
      if (f.status === "pdf" && r.ext !== "PDF") return false;
      if (f.status === "xlsx" && r.ext !== "XLSX" && r.ext !== "XLS") return false;
      if (f.q) {
        const hay = Parser.normTR(`${r.fileName} ${r.categoryName} ${r.project || ""} ${r.contractor || ""} ${r.ext} ${r.statusLabel} ${r.unparsedReason || ""}`);
        if (!hay.includes(f.q)) return false;
      }
      return true;
    });

    if (f.sort === "name-asc") {
      list.sort((a, b) => a.fileName.localeCompare(b.fileName, "tr-TR"));
    } else if (f.sort === "date-desc") {
      list.sort((a, b) => b.fileDateScore - a.fileDateScore);
    }

    if (!list.length) {
      tabContent.innerHTML = `<div class="empty-box">Seçili filtrelere uygun kayıt bulunamadı.</div>`;
      return;
    }

    tabContent.innerHTML = `
      <div class="table-wrap">
        <table class="rapor-table">
          <thead>
            <tr>
              <th>Evrak Türü</th>
              <th>Kayıt Adı</th>
              <th class="num-cell">Uzantı</th>
              <th>Proje</th>
              <th>Yüklenici / Yapan</th>
              <th>Konu / Hkd</th>
              <th>Durum</th>
              <th>Evrak / Dosya Tarihi</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(r => {
                const catPill = r.isStandard
                  ? `<span class="badge">${escapeHtml(r.categoryName)}</span>`
                  : `<span class="warn-pill">Standart Dışı</span>`;
                const subj = r.docType === "hakedis"
                  ? `Hkd-${r.hkdLabel}${r.rev ? ` (${r.rev})` : ""}`
                  : (r.subject || r.unparsedReason || "—");
                return `
                  <tr>
                    <td>${catPill}</td>
                    <td><strong>${escapeHtml(r.fileName)}</strong></td>
                    <td class="num-cell"><span class="badge ${r.ext === "PDF" ? "badge-pdf" : "badge-muted"}">${escapeHtml(r.ext || "—")}</span></td>
                    <td>${r.isStandard ? escapeHtml(r.project) : "—"}</td>
                    <td>${r.isStandard ? (escapeHtml(r.contractor) || "—") : "—"}${r.mergedFrom ? `<span class="merged-tag">${escapeHtml(r.mergedFrom)}</span>` : ""}</td>
                    <td>${escapeHtml(subj)}</td>
                    <td><span class="status-pill ${statusPillClass(r.status)}">${escapeHtml(r.statusLabel)}</span></td>
                    <td>${renderDateDual(r.docDate, r.fileDateShort, r.fileDate)}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function hasActiveExportData(reportObj = currentReport) {
    if (!reportObj) return false;
    if (activeCategoryId === "hakedis") return reportObj.pairs.length > 0;
    if (activeCategoryId === "nonstandard") return reportObj.nonStandardRecords.length > 0;
    if (activeCategoryId === "all") {
      return (
        reportObj.pairs.length > 0 ||
        reportObj.nonStandardRecords.length > 0 ||
        reportObj.categoryReports.some(c => c.count > 0)
      );
    }
    const cat = reportObj.categoryReports.find(c => c.id === activeCategoryId);
    return Boolean(cat && cat.count > 0);
  }

  function getActiveFilterDescription(f) {
    const parts = [];
    if (f.proj !== "all") parts.push(`Proje: ${f.proj}`);
    if (f.con === "__unassigned__") parts.push("Yapan: Belirtilmemiş");
    else if (f.con !== "all") parts.push(`${isActiveContractorMode() ? "Yüklenici" : "Yapan"}: ${f.con}`);
    if (f.status !== "all") {
      const statusLabel = statusFilter.options[statusFilter.selectedIndex]?.textContent || f.status;
      parts.push(`Durum: ${statusLabel}`);
    }
    if (searchInput.value.trim()) parts.push(`Arama: "${searchInput.value.trim()}"`);
    return parts.join(" • ");
  }

  function rebuildHakedisSummariesFromPairs(filteredPairs, f) {
    const projectMap = new Map();
    const contractorMap = new Map();

    filteredPairs.forEach(p => {
      const pKey = Parser.normTR(p.project);
      if (!projectMap.has(pKey)) {
        projectMap.set(pKey, {
          key: pKey,
          project: p.project,
          pairs: [],
          contractors: [],
          allFiles: [],
          cumulativeMaxHkd: 0,
          distinctHkdCount: 0,
          approvedRegisteredHkdCount: 0
        });
      }
      const proj = projectMap.get(pKey);
      proj.pairs.push(p);
      proj.contractors.push(p.contractor);
      proj.allFiles.push(...(p.files || []));
      proj.cumulativeMaxHkd += p.maxHkdNo;
      proj.distinctHkdCount += p.distinctHkdCount;
      proj.approvedRegisteredHkdCount += p.approvedRegisteredHkdCount;

      const cKey = Parser.normTR(p.contractor);
      if (!contractorMap.has(cKey)) {
        contractorMap.set(cKey, {
          key: cKey,
          contractor: p.contractor,
          pairs: [],
          projects: [],
          allFiles: [],
          mergedFromSet: new Set(),
          cumulativeMaxHkd: 0,
          distinctHkdCount: 0,
          approvedRegisteredHkdCount: 0
        });
      }
      const con = contractorMap.get(cKey);
      con.pairs.push(p);
      con.projects.push(p.project);
      con.allFiles.push(...(p.files || []));
      (p.mergedFromNames || []).forEach(n => con.mergedFromSet.add(n));
      con.cumulativeMaxHkd += p.maxHkdNo;
      con.distinctHkdCount += p.distinctHkdCount;
      con.approvedRegisteredHkdCount += p.approvedRegisteredHkdCount;
    });

    const projects = Array.from(projectMap.values()).map(proj => ({
      key: proj.key,
      project: proj.project,
      pairs: proj.pairs,
      contractors: proj.contractors,
      contractorCount: proj.contractors.length,
      contractorSummary: proj.pairs.map(x => `${x.contractor} (${x.maxHkdLabel})`).join(", "),
      cumulativeMaxHkd: proj.cumulativeMaxHkd,
      distinctHkdCount: proj.distinctHkdCount,
      approvedRegisteredHkdCount: proj.approvedRegisteredHkdCount,
      ...Parser.computeDateRange(proj.allFiles)
    }));

    const contractors = Array.from(contractorMap.values()).map(con => ({
      key: con.key,
      contractor: con.contractor,
      pairs: con.pairs,
      projects: con.projects,
      projectCount: con.projects.length,
      mergedFromNames: Array.from(con.mergedFromSet),
      projectSummary: con.pairs.map(x => `${x.project} (${x.maxHkdLabel})`).join(", "),
      cumulativeMaxHkd: con.cumulativeMaxHkd,
      distinctHkdCount: con.distinctHkdCount,
      approvedRegisteredHkdCount: con.approvedRegisteredHkdCount,
      ...Parser.computeDateRange(con.allFiles)
    }));

    if (f.sort === "max-desc") {
      projects.sort((a, b) => b.cumulativeMaxHkd - a.cumulativeMaxHkd);
      contractors.sort((a, b) => b.cumulativeMaxHkd - a.cumulativeMaxHkd);
    } else if (f.sort === "distinct-desc") {
      projects.sort((a, b) => b.approvedRegisteredHkdCount - a.approvedRegisteredHkdCount);
      contractors.sort((a, b) => b.approvedRegisteredHkdCount - a.approvedRegisteredHkdCount);
    } else if (f.sort === "name-asc") {
      projects.sort((a, b) => a.project.localeCompare(b.project, "tr-TR"));
      contractors.sort((a, b) => a.contractor.localeCompare(b.contractor, "tr-TR"));
    } else if (f.sort === "date-desc") {
      projects.sort((a, b) => b.latestSortScore - a.latestSortScore);
      contractors.sort((a, b) => b.latestSortScore - a.latestSortScore);
    } else {
      projects.sort((a, b) =>
        (b.contractorCount - a.contractorCount) ||
        (b.cumulativeMaxHkd - a.cumulativeMaxHkd) ||
        a.project.localeCompare(b.project, "tr-TR")
      );
      contractors.sort((a, b) =>
        (b.projectCount - a.projectCount) ||
        (b.cumulativeMaxHkd - a.cumulativeMaxHkd) ||
        a.contractor.localeCompare(b.contractor, "tr-TR")
      );
    }

    return { projects, contractors };
  }

  function buildExportStatusBreakdown(items) {
    const approvedCount = items.filter(it => it.status === "onayli").length;
    const registeredCount = items.filter(it => it.status === "kayitli").length;
    const draftCount = items.filter(it => it.status === "taslak").length;
    const parts = [];
    if (approvedCount > 0) parts.push(`${approvedCount} Onaylı`);
    if (registeredCount > 0) parts.push(`${registeredCount} Kayıtlı`);
    if (draftCount > 0) parts.push(`${draftCount} Taslak`);
    return {
      approvedCount,
      registeredCount,
      draftCount,
      statusSummary: parts.join(" • ") || "—"
    };
  }

  function rebuildCategorySummariesFromEntries(isSequential, activeEntries, f) {
    const projectMap = new Map();
    const contractorMap = new Map();

    activeEntries.forEach(entry => {
      const entryCount = isSequential ? entry.stageCount : 1;
      const entryRegApproved = isSequential
        ? entry.approvedRegisteredCount
        : (entry.isRegisteredApproved ? 1 : 0);
      const entryFiles = entry.files || [];
      const entityLabel = entry.contractor || "Belirtilmemiş";

      const pKey = Parser.normTR(entry.project);
      if (!projectMap.has(pKey)) {
        projectMap.set(pKey, {
          key: pKey,
          project: entry.project,
          items: [],
          contractorNames: [],
          contractorKeySet: new Set(),
          contractorCountMap: new Map(),
          allFiles: [],
          itemCount: 0,
          approvedRegisteredCount: 0
        });
      }
      const proj = projectMap.get(pKey);
      proj.items.push(entry);
      if (entry.contractor) {
        const cNorm = Parser.normTR(entry.contractor);
        if (!proj.contractorKeySet.has(cNorm)) {
          proj.contractorKeySet.add(cNorm);
          proj.contractorNames.push(entry.contractor);
        }
      }
      proj.contractorCountMap.set(entityLabel, (proj.contractorCountMap.get(entityLabel) || 0) + entryCount);
      proj.allFiles.push(...entryFiles);
      proj.itemCount += entryCount;
      proj.approvedRegisteredCount += entryRegApproved;

      const cKey = entry.contractor ? Parser.normTR(entry.contractor) : "__unassigned__";
      if (!contractorMap.has(cKey)) {
        contractorMap.set(cKey, {
          key: cKey,
          contractor: entityLabel,
          isUnassigned: !entry.contractor,
          items: [],
          projectNames: [],
          projectKeySet: new Set(),
          projectCountMap: new Map(),
          allFiles: [],
          mergedFromSet: new Set(),
          itemCount: 0,
          approvedRegisteredCount: 0
        });
      }
      const con = contractorMap.get(cKey);
      con.items.push(entry);
      if (!con.projectKeySet.has(pKey)) {
        con.projectKeySet.add(pKey);
        con.projectNames.push(entry.project);
      }
      con.projectCountMap.set(entry.project, (con.projectCountMap.get(entry.project) || 0) + entryCount);
      con.allFiles.push(...entryFiles);
      (entry.mergedFromNames || []).forEach(n => con.mergedFromSet.add(n));
      con.itemCount += entryCount;
      con.approvedRegisteredCount += entryRegApproved;
    });

    const projects = Array.from(projectMap.values()).map(proj => ({
      key: proj.key,
      project: proj.project,
      items: proj.items,
      contractors: proj.contractorNames,
      contractorCount: proj.contractorNames.length,
      contractorSummary: Array.from(proj.contractorCountMap.entries()).map(([n, cnt]) => `${n} (${cnt})`).join(", "),
      itemCount: proj.itemCount,
      approvedRegisteredCount: proj.approvedRegisteredCount,
      ...(isSequential
        ? { approvedCount: 0, registeredCount: 0, draftCount: 0, statusSummary: "—" }
        : buildExportStatusBreakdown(proj.items)),
      ...Parser.computeDateRange(proj.allFiles)
    }));

    const contractors = Array.from(contractorMap.values()).map(con => ({
      key: con.key,
      contractor: con.contractor,
      isUnassigned: con.isUnassigned,
      items: con.items,
      projects: con.projectNames,
      projectCount: con.projectNames.length,
      mergedFromNames: Array.from(con.mergedFromSet),
      projectSummary: Array.from(con.projectCountMap.entries()).map(([pName, cnt]) => `${pName} (${cnt})`).join(", "),
      itemCount: con.itemCount,
      approvedRegisteredCount: con.approvedRegisteredCount,
      ...(isSequential
        ? { approvedCount: 0, registeredCount: 0, draftCount: 0, statusSummary: "—" }
        : buildExportStatusBreakdown(con.items)),
      ...Parser.computeDateRange(con.allFiles)
    }));

    if (f.sort === "max-desc") {
      projects.sort((a, b) => b.itemCount - a.itemCount);
      contractors.sort((a, b) => b.itemCount - a.itemCount);
    } else if (f.sort === "distinct-desc") {
      projects.sort((a, b) => b.approvedRegisteredCount - a.approvedRegisteredCount);
      contractors.sort((a, b) => b.approvedRegisteredCount - a.approvedRegisteredCount);
    } else if (f.sort === "name-asc") {
      projects.sort((a, b) => a.project.localeCompare(b.project, "tr-TR"));
      contractors.sort((a, b) => a.contractor.localeCompare(b.contractor, "tr-TR"));
    } else if (f.sort === "date-desc") {
      projects.sort((a, b) => b.latestSortScore - a.latestSortScore);
      contractors.sort((a, b) => b.latestSortScore - a.latestSortScore);
    } else {
      projects.sort((a, b) =>
        (b.contractorCount - a.contractorCount) ||
        (b.itemCount - a.itemCount) ||
        a.project.localeCompare(b.project, "tr-TR")
      );
      contractors.sort((a, b) =>
        (a.isUnassigned !== b.isUnassigned ? (a.isUnassigned ? 1 : -1) : 0) ||
        (b.projectCount - a.projectCount) ||
        (b.itemCount - a.itemCount) ||
        a.contractor.localeCompare(b.contractor, "tr-TR")
      );
    }

    return { projects, contractors };
  }

  function filterCategoryForExport(cat, f) {
    const filteredPairs = cat.isSequential ? getFilteredCategorySeqPairs(cat, f) : [];
    const filteredItems = cat.isSequential ? [] : getFilteredCategoryItems(cat, f);
    const activeEntries = cat.isSequential ? filteredPairs : filteredItems;
    const { projects: filteredProjects, contractors: filteredContractors } =
      rebuildCategorySummariesFromEntries(Boolean(cat.isSequential), activeEntries, f);

    let fileCount = 0;
    let regFileCount = 0;
    activeEntries.forEach(entry => {
      (entry.files || []).forEach(fl => {
        fileCount += 1;
        if (!fl.isDraft) regFileCount += 1;
      });
    });

    const breakdown = cat.isSequential
      ? { approvedCount: 0, registeredCount: 0, draftCount: 0, statusSummary: "—" }
      : buildExportStatusBreakdown(filteredItems);

    return {
      ...cat,
      pairs: filteredPairs,
      items: filteredItems,
      projects: filteredProjects,
      contractors: filteredContractors,
      count: fileCount,
      itemCount: cat.isSequential
        ? filteredPairs.reduce((a, b) => a + b.stageCount, 0)
        : filteredItems.length,
      projectCount: filteredProjects.length,
      contractorCount: filteredContractors.filter(c => !c.isUnassigned).length,
      pairCount: activeEntries.length,
      hasUnassigned: filteredContractors.some(c => c.isUnassigned),
      approvedRegisteredItemCount: cat.isSequential
        ? filteredPairs.reduce((a, b) => a + b.approvedRegisteredCount, 0)
        : filteredItems.filter(it => it.isRegisteredApproved).length,
      approvedRegisteredFileCount: regFileCount,
      ...breakdown
    };
  }

  function buildFilteredExportReport() {
    if (!currentReport) return null;
    const f = getFilterState();
    const isUnfiltered = !f.q && f.proj === "all" && f.con === "all" && f.status === "all" && f.sort === "default";
    if (isUnfiltered) return currentReport;

    const filterLabel = getActiveFilterDescription(f);
    const filteredPairs = getFilteredHakedisPairs(f);
    const { projects: filteredProjects, contractors: filteredContractors } =
      rebuildHakedisSummariesFromPairs(filteredPairs, f);
    const filteredCats = currentReport.categoryReports.map(cat => filterCategoryForExport(cat, f));
    const filteredNonStd = (f.proj !== "all" || f.con !== "all") ? [] : getFilteredNonStandardRecords(f);

    let hkdFileCount = 0;
    filteredPairs.forEach(p => { hkdFileCount += (p.files || []).length; });
    const catFileCount = filteredCats.reduce((acc, c) => acc + c.count, 0);

    return {
      ...currentReport,
      activeFilterLabel: filterLabel,
      pairs: filteredPairs,
      projects: filteredProjects,
      contractors: filteredContractors,
      categoryReports: filteredCats,
      nonStandardRecords: filteredNonStd,
      summary: {
        ...currentReport.summary,
        totalFiles: hkdFileCount + catFileCount + filteredNonStd.length,
        hakedisFileCount: hkdFileCount,
        categoryFileCount: catFileCount,
        nonStandardCount: filteredNonStd.length,
        projectCount: filteredProjects.length,
        contractorCount: filteredContractors.length,
        pairCount: filteredPairs.length,
        cumulativeMaxHkd: filteredPairs.reduce((a, b) => a + b.maxHkdNo, 0),
        approvedRegisteredHkdCount: filteredPairs.reduce((a, b) => a + b.approvedRegisteredHkdCount, 0)
      }
    };
  }

  function getActiveExportSlug() {
    if (activeCategoryId === "hakedis") return "hakedisler";
    if (activeCategoryId === "nonstandard") return "standart-disi";
    if (activeCategoryId === "all") return "tumu";
    const cat = currentReport?.categoryReports.find(c => c.id === activeCategoryId);
    return Parser.normAscii(cat ? cat.name : activeCategoryId).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "rapor";
  }

  function syncExportButtons(exportReport = buildFilteredExportReport()) {
    const disabled = !exportReport || !hasActiveExportData(exportReport);
    exportCsvBtn.disabled = disabled;
    exportMdBtn.disabled = disabled;
    exportPdfBtn.disabled = disabled;
  }

  function renderCurrentView() {
    if (!currentReport) return;

    const isStandardTab = activeCategoryId !== "nonstandard" && activeCategoryId !== "all";
    subTabs.classList.toggle("hidden", !isStandardTab);
    const conTabBtn = subTabs.querySelector('.tab-btn[data-tab="contractors"]');
    if (conTabBtn) {
      conTabBtn.textContent = isActiveContractorMode() ? "Yüklenici Bazlı" : "Yapan Bazlı";
    }
    syncFilterOptionVisibility();
    const viewReport = buildFilteredExportReport() || currentReport;
    syncExportButtons(viewReport);
    updateNonStandardBanner();

    if (activeCategoryId === "hakedis") {
      if (activeSubTab === "pairs") renderPairsTab();
      else if (activeSubTab === "projects") renderProjectsTab(viewReport);
      else if (activeSubTab === "contractors") renderContractorsTab(viewReport);
      else renderInsightsTab();
    } else if (activeCategoryId === "nonstandard") {
      renderNonStandardView();
    } else if (activeCategoryId === "all") {
      renderAllRecordsView();
    } else {
      renderCategoryView(activeCategoryId, viewReport);
    }
  }

  function recomputeAndRender(autoSelectCategory = false) {
    if (!loadedSource) return;
    currentReport = Parser.buildReport(loadedSource.records, settings, {
      from: dateFromInput.value,
      to: dateToInput.value
    });

    const isValidCat =
      (activeCategoryId === "hakedis" && currentReport.hasHakedisCategory) ||
      activeCategoryId === "nonstandard" ||
      activeCategoryId === "all" ||
      currentReport.categoryReports.some(c => c.id === activeCategoryId);

    if (autoSelectCategory || !isValidCat) {
      if (currentReport.hasHakedisCategory && currentReport.summary.hakedisFileCount > 0) {
        activeCategoryId = "hakedis";
      } else {
        const firstFilled = currentReport.categoryReports.find(c => c.count > 0);
        if (firstFilled) activeCategoryId = firstFilled.id;
        else if (currentReport.hasHakedisCategory) activeCategoryId = "hakedis";
        else activeCategoryId = currentReport.categoryReports[0]?.id || "nonstandard";
      }
    }

    sourceWelcome.classList.add("hidden");
    sourceBar.classList.remove("hidden");
    reportContent.classList.remove("hidden");

    const s = currentReport.summary;
    recordCountBadge.textContent = `${s.totalFiles} Kayıt • ${s.projectCount} Proje`;
    sourceTitle.textContent = loadedSource.sourceName;
    sourceMeta.textContent = `${loadedSource.records.length} ham kayıt` +
      (loadedSource.exportedAt ? ` • Yedek Tarihi: ${loadedSource.exportedAt}` : "") +
      (currentReport.dateFilter?.label ? ` • Dönem: ${currentReport.dateFilter.label}` : "") +
      (s.excludedByDateCount ? ` (${s.excludedByDateCount} dönem dışı)` : "") +
      (s.excludedDraftCount ? ` • ${s.excludedDraftCount} taslak gizli` : "");

    updateNonStandardBanner();
    renderSettingsInsights();
    renderCategoryBar();
    populateFilters();
    renderKpis();
    renderCurrentView();
  }

  async function loadJsonFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const extracted = Parser.extractRecordsFromPayload(parsed, file.name);
      if (!extracted.records.length) {
        showStatus("Dosyada analiz edilecek kayıt bulunamadı.", true);
        return;
      }
      expandedPairKeys.clear();
      loadedSource = { ...extracted, isLive: false };
      recomputeAndRender(true);
      showStatus(`${extracted.records.length} kayıt yüklendi ve raporlar oluşturuldu.`);
    } catch (err) {
      showStatus("Hata: " + (err.message || "JSON dosyası okunamadı."), true);
    }
  }

  function loadLiveLogs() {
    const raw = Storage.load(LIVE_LOGS_KEY, []);
    if (!Array.isArray(raw) || raw.length === 0) {
      showStatus("Kayıt Tablosu'nda henüz kayıt yok. JSON dosyası yükleyebilirsiniz.", true);
      return;
    }
    const extracted = Parser.extractRecordsFromPayload(raw, "Kayıt Tablosu (Tarayıcı Belleği)");
    expandedPairKeys.clear();
    loadedSource = { ...extracted, isLive: true, exportedAt: Utils.formatDateTimeTR() };
    recomputeAndRender(true);
    showStatus(`Kayıt Tablosu'ndan ${extracted.records.length} kayıt analiz edildi.`);
  }

  function addAliasRule(type, fromInput, toInput) {
    const fromVal = fromInput.value.trim();
    const toVal = toInput.value.trim();
    if (!fromVal || !toVal) {
      showStatus("Hem eski adı hem hedef adı girin.", true);
      return;
    }
    if (Parser.normTR(fromVal) === Parser.normTR(toVal)) {
      showStatus("Eski ad ve hedef ad aynı olamaz.", true);
      return;
    }
    const targetKey = type === "contractor" ? "contractorAliases" : "projectAliases";
    const list = settings[targetKey].filter(r => Parser.normTR(r.from) !== Parser.normTR(fromVal));
    list.push({ from: fromVal, to: toVal });
    settings[targetKey] = list;
    fromInput.value = "";
    toInput.value = "";
    saveSettings();
    renderSettingsInsights();
    recomputeAndRender(false);
    showStatus(`Eşleştirme kuralı kaydedildi: ${fromVal} → ${toVal}`);
  }

  function syncCatToggleLabel() {
    const hasCon = catHasContractorToggle.checked;
    catHasContractorLabel.textContent = hasCon ? "Evet" : "Hayır";
    catHasContractorLabel.classList.toggle("is-yes", hasCon);
    catHasContractorLabel.classList.toggle("is-no", !hasCon);

    const isSeq = catIsSequentialToggle.checked;
    catIsSequentialLabel.textContent = isSeq ? "Evet" : "Hayır";
    catIsSequentialLabel.classList.toggle("is-yes", isSeq);
    catIsSequentialLabel.classList.toggle("is-no", !isSeq);
  }

  function startEditCategory(idx) {
    const cat = settings.docCategories[idx];
    if (!cat) return;
    editingCategoryIdx = idx;
    catNameInput.value = cat.name;
    catKeywordsInput.value = cat.keywords.join(", ");
    catHasContractorToggle.checked = cat.hasContractor !== false;
    catHasContractorToggle.disabled = cat.id === "hakedis";
    catIsSequentialToggle.checked = Boolean(cat.isSequential);
    catIsSequentialToggle.disabled = cat.id === "hakedis";
    syncCatToggleLabel();
    addCategoryBtn.textContent = "Kaydet";
    cancelEditCatBtn.classList.remove("hidden");
    renderDocCategoriesList();
    catKeywordsInput.focus();
  }

  function cancelEditCategory() {
    editingCategoryIdx = null;
    catNameInput.value = "";
    catKeywordsInput.value = "";
    catHasContractorToggle.checked = true;
    catHasContractorToggle.disabled = false;
    catIsSequentialToggle.checked = false;
    catIsSequentialToggle.disabled = false;
    syncCatToggleLabel();
    addCategoryBtn.textContent = "Ekle";
    cancelEditCatBtn.classList.add("hidden");
    renderDocCategoriesList();
  }

  function saveOrAddDocCategory() {
    const name = catNameInput.value.trim();
    const rawKw = catKeywordsInput.value.trim();
    const hasContractorChoice = catHasContractorToggle.checked;
    const isSequentialChoice = catIsSequentialToggle.checked;
    if (!name) {
      showStatus("Evrak türü adını girin.", true);
      return;
    }
    const keywords = Array.from(
      new Set((rawKw ? rawKw.split(",") : [name]).map(k => k.trim()).filter(Boolean))
    );
    if (!keywords.length) keywords.push(name);

    if (editingCategoryIdx !== null && settings.docCategories[editingCategoryIdx]) {
      const conflictIdx = settings.docCategories.findIndex(
        (c, i) => i !== editingCategoryIdx && Parser.normTR(c.name) === Parser.normTR(name)
      );
      if (conflictIdx !== -1) {
        showStatus(`"${name}" adında başka bir evrak türü zaten var.`, true);
        return;
      }
      const existing = settings.docCategories[editingCategoryIdx];
      settings.docCategories[editingCategoryIdx] = {
        id: existing.id,
        name,
        keywords,
        hasContractor: existing.id === "hakedis" ? true : hasContractorChoice,
        isSequential: existing.id === "hakedis" ? true : isSequentialChoice
      };
      settings.docCategories = Parser.normalizeDocCategories(settings.docCategories);
      saveSettings();
      cancelEditCategory();
      renderSettingsInsights();
      recomputeAndRender(false);
      showStatus(`Evrak türü güncellendi: ${name}`);
      return;
    }

    const existingIdx = settings.docCategories.findIndex(c => Parser.normTR(c.name) === Parser.normTR(name));
    if (existingIdx !== -1) {
      const target = settings.docCategories[existingIdx];
      const mergedMap = new Map();
      [...target.keywords, ...keywords].forEach(k => {
        const key = Parser.normTR(k);
        if (key && !mergedMap.has(key)) mergedMap.set(key, k);
      });
      settings.docCategories[existingIdx] = {
        id: target.id,
        name: target.name,
        keywords: Array.from(mergedMap.values()),
        hasContractor: target.id === "hakedis" ? true : hasContractorChoice,
        isSequential: target.id === "hakedis" ? true : isSequentialChoice
      };
      settings.docCategories = Parser.normalizeDocCategories(settings.docCategories);
      catNameInput.value = "";
      catKeywordsInput.value = "";
      catHasContractorToggle.checked = true;
      catHasContractorToggle.disabled = false;
      catIsSequentialToggle.checked = false;
      catIsSequentialToggle.disabled = false;
      syncCatToggleLabel();
      saveSettings();
      renderSettingsInsights();
      recomputeAndRender(false);
      showStatus(`"${target.name}" türü güncellendi.`);
      return;
    }

    settings.docCategories = Parser.normalizeDocCategories([
      ...settings.docCategories,
      { name, keywords, hasContractor: hasContractorChoice, isSequential: isSequentialChoice }
    ]);
    catNameInput.value = "";
    catKeywordsInput.value = "";
    catHasContractorToggle.checked = true;
    catHasContractorToggle.disabled = false;
    catIsSequentialToggle.checked = false;
    catIsSequentialToggle.disabled = false;
    syncCatToggleLabel();
    saveSettings();
    renderSettingsInsights();
    recomputeAndRender(false);
    showStatus(`Evrak türü eklendi: ${name}`);
  }

  // Etkinlik bağlantıları
  dropPickBtn.addEventListener("click", e => {
    e.stopPropagation();
    jsonFileInput.value = "";
    jsonFileInput.click();
  });
  jsonFileInput.addEventListener("change", e => {
    const file = e.target.files?.[0];
    if (file) loadJsonFile(file);
  });

  dropLoadLiveBtn.addEventListener("click", e => {
    e.stopPropagation();
    loadLiveLogs();
  });

  backToSourceBtn.addEventListener("click", () => {
    loadedSource = null;
    currentReport = null;
    expandedPairKeys.clear();
    reportContent.classList.add("hidden");
    sourceBar.classList.add("hidden");
    sourceWelcome.classList.remove("hidden");
    recordCountBadge.textContent = "0 Kayıt";
    exportCsvBtn.disabled = true;
    exportMdBtn.disabled = true;
    exportPdfBtn.disabled = true;
    renderSettingsInsights();
    refreshLiveButtonLabels();
  });

  nonStandardJumpBtn.addEventListener("click", () => selectCategory("nonstandard"));
  nonStandardBannerBtn.addEventListener("click", () => selectCategory("nonstandard"));

  dropzone.addEventListener("click", () => {
    jsonFileInput.value = "";
    jsonFileInput.click();
  });

  // Sayfa geneli sürükle-bırak
  let dragDepth = 0;
  document.addEventListener("dragenter", e => {
    e.preventDefault();
    dragDepth++;
    document.body.classList.add("page-dragover");
    dropzone.classList.add("dragover");
  });
  document.addEventListener("dragover", e => {
    e.preventDefault();
  });
  document.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) {
      document.body.classList.remove("page-dragover");
      dropzone.classList.remove("dragover");
    }
  });
  document.addEventListener("drop", e => {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove("page-dragover");
    dropzone.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file) loadJsonFile(file);
  });

  toggleSettingsBtn.addEventListener("click", () => {
    const isHidden = settingsPanel.classList.toggle("hidden");
    toggleSettingsBtn.classList.toggle("active-toggle", !isHidden);
  });

  settingExcludeDrafts.addEventListener("change", () => {
    settings.excludeDrafts = settingExcludeDrafts.checked;
    saveSettings();
    recomputeAndRender(false);
  });

  resetSettingsBtn.addEventListener("click", () => {
    settings = Parser.cloneSettings(Parser.DEFAULT_SETTINGS);
    saveSettings();
    cancelEditCategory();
    syncSettingsUI();
    renderSettingsInsights();
    recomputeAndRender(false);
    showStatus("Ayarlar varsayılanlara döndürüldü.");
  });

  catHasContractorToggle.addEventListener("change", syncCatToggleLabel);
  catIsSequentialToggle.addEventListener("change", syncCatToggleLabel);
  addCategoryBtn.addEventListener("click", saveOrAddDocCategory);
  cancelEditCatBtn.addEventListener("click", cancelEditCategory);
  addContractorAliasBtn.addEventListener("click", () => addAliasRule("contractor", contractorFromInput, contractorToInput));
  addProjectAliasBtn.addEventListener("click", () => addAliasRule("project", projectFromInput, projectToInput));

  [catNameInput, catKeywordsInput].forEach(el => {
    el.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveOrAddDocCategory();
      } else if (e.key === "Escape" && editingCategoryIdx !== null) {
        e.preventDefault();
        cancelEditCategory();
      }
    });
  });
  [contractorFromInput, contractorToInput].forEach(el => {
    el.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        addAliasRule("contractor", contractorFromInput, contractorToInput);
      }
    });
  });
  [projectFromInput, projectToInput].forEach(el => {
    el.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        addAliasRule("project", projectFromInput, projectToInput);
      }
    });
  });

  settingsPanel.addEventListener("click", e => {
    const catEditBtn = e.target.closest("button[data-cat-edit]");
    if (catEditBtn) {
      startEditCategory(Number(catEditBtn.dataset.catEdit));
      return;
    }

    const catDelBtn = e.target.closest("button[data-cat-del]");
    if (catDelBtn) {
      const idx = Number(catDelBtn.dataset.catDel);
      settings.docCategories.splice(idx, 1);
      if (editingCategoryIdx === idx) cancelEditCategory();
      else if (editingCategoryIdx !== null && idx < editingCategoryIdx) editingCategoryIdx--;
      saveSettings();
      renderSettingsInsights();
      recomputeAndRender(false);
      return;
    }

    const delBtn = e.target.closest("button[data-alias-type]");
    if (delBtn) {
      const type = delBtn.dataset.aliasType;
      const idx = Number(delBtn.dataset.aliasIdx);
      const targetKey = type === "contractor" ? "contractorAliases" : "projectAliases";
      settings[targetKey].splice(idx, 1);
      saveSettings();
      renderSettingsInsights();
      recomputeAndRender(false);
    }
  });

  categoryBar.addEventListener("click", e => {
    const btn = e.target.closest("button[data-cat-id]");
    if (!btn) return;
    selectCategory(btn.dataset.catId);
  });

  subTabs.addEventListener("click", e => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;
    switchSubTab(btn.dataset.tab);
  });

  [dateFromInput, dateToInput].forEach(el => {
    el.addEventListener("change", () => recomputeAndRender(false));
  });

  [searchInput, projectFilter, contractorFilter, statusFilter, sortSelect].forEach(el => {
    el.addEventListener("input", renderCurrentView);
    el.addEventListener("change", renderCurrentView);
  });

  clearFiltersBtn.addEventListener("click", () => {
    const hadDate = Boolean(dateFromInput.value || dateToInput.value);
    searchInput.value = "";
    dateFromInput.value = "";
    dateToInput.value = "";
    projectFilter.value = "all";
    contractorFilter.value = "all";
    statusFilter.value = "all";
    sortSelect.value = "default";
    if (hadDate && loadedSource) recomputeAndRender(false);
    else renderCurrentView();
  });

  tabContent.addEventListener("click", e => {
    const row = e.target.closest("tr[data-pair-key]");
    if (!row) return;
    const key = row.dataset.pairKey;
    if (expandedPairKeys.has(key)) expandedPairKeys.delete(key);
    else expandedPairKeys.add(key);
    renderCurrentView();
  });

  exportCsvBtn.addEventListener("click", async () => {
    const exportReport = buildFilteredExportReport();
    if (!exportReport || !hasActiveExportData(exportReport)) {
      showStatus("Aktif filtrelere uygun dışa aktarılacak kayıt bulunmuyor.", true);
      return;
    }
    const csv = Parser.buildCsv(exportReport, loadedSource?.sourceName || "", activeCategoryId);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const filename = `rapor-${getActiveExportSlug()}-${Utils.buildTimestampCode()}.csv`;
    const res = await Utils.saveBlob(blob, filename, "text/csv", ".csv", "CSV Rapor Dosyası");
    if (res !== "cancelled") {
      const note = exportReport.activeFilterLabel ? " (aktif filtrelerle)" : "";
      showStatus(`Aktif sekme CSV olarak indirildi${note} (${filename}).`);
    }
  });

  exportMdBtn.addEventListener("click", async () => {
    const exportReport = buildFilteredExportReport();
    if (!exportReport || !hasActiveExportData(exportReport)) {
      showStatus("Aktif filtrelere uygun dışa aktarılacak kayıt bulunmuyor.", true);
      return;
    }
    const md = Parser.buildMarkdown(exportReport, loadedSource?.sourceName || "", activeCategoryId);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const filename = `rapor-${getActiveExportSlug()}-${Utils.buildTimestampCode()}.md`;
    const res = await Utils.saveBlob(blob, filename, "text/markdown", ".md", "Markdown Rapor Dosyası");
    if (res !== "cancelled") {
      const note = exportReport.activeFilterLabel ? " (aktif filtrelerle)" : "";
      showStatus(`Aktif sekme Markdown olarak indirildi${note} (${filename}).`);
    }
  });

  exportPdfBtn.addEventListener("click", async () => {
    const exportReport = buildFilteredExportReport();
    if (!exportReport || !hasActiveExportData(exportReport)) {
      showStatus("Aktif filtrelere uygun dışa aktarılacak kayıt bulunmuyor.", true);
      return;
    }
    if (!PdfExport || !window.PDFLib) {
      showStatus("PDF kütüphanesi henüz yüklenemedi. Sayfayı yenileyin.", true);
      return;
    }
    const prevLabel = exportPdfBtn.textContent;
    exportPdfBtn.disabled = true;
    exportPdfBtn.textContent = "⏳ PDF...";
    try {
      const pdfBytes = await PdfExport.buildReportPdf(exportReport, loadedSource?.sourceName || "", activeCategoryId);
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const filename = `rapor-${getActiveExportSlug()}-${Utils.buildTimestampCode()}.pdf`;
      const res = await Utils.saveBlob(blob, filename, "application/pdf", ".pdf", "PDF Rapor Dosyası");
      if (res !== "cancelled") {
        const note = exportReport.activeFilterLabel ? " (aktif filtrelerle)" : "";
        showStatus(`Aktif sekme PDF olarak indirildi${note} (${filename}).`);
      }
    } catch (err) {
      showStatus("PDF hatası: " + (err.message || "Oluşturulamadı"), true);
    } finally {
      exportPdfBtn.textContent = prevLabel;
      syncExportButtons();
    }
  });

  window.addEventListener("focus", () => {
    refreshLiveButtonLabels();
    const freshSettings = Parser.cloneSettings(Storage.load(SETTINGS_KEY, Parser.DEFAULT_SETTINGS));
    const settingsChanged = JSON.stringify(freshSettings) !== JSON.stringify(settings);
    if (settingsChanged) {
      settings = freshSettings;
      if (editingCategoryIdx !== null) cancelEditCategory();
      syncSettingsUI();
      renderSettingsInsights();
    }

    let logsChanged = false;
    if (loadedSource?.isLive) {
      const raw = Storage.load(LIVE_LOGS_KEY, []);
      if (Array.isArray(raw)) {
        const extracted = Parser.extractRecordsFromPayload(raw, "Kayıt Tablosu (Tarayıcı Belleği)");
        if (JSON.stringify(extracted.records) !== JSON.stringify(loadedSource.records)) {
          loadedSource = { ...extracted, isLive: true, exportedAt: Utils.formatDateTimeTR() };
          logsChanged = true;
        }
      }
    }

    if ((settingsChanged || logsChanged) && loadedSource) {
      recomputeAndRender(false);
    }
  });

  attachSuggestionDropdown(contractorFromInput, () => getSuggestionNames("contractor"));
  attachSuggestionDropdown(contractorToInput, () => getSuggestionNames("contractor"));
  attachSuggestionDropdown(projectFromInput, () => getSuggestionNames("project"));
  attachSuggestionDropdown(projectToInput, () => getSuggestionNames("project"));

  syncSettingsUI();
  syncCatToggleLabel();
  renderSettingsInsights();
  refreshLiveButtonLabels();
})();
