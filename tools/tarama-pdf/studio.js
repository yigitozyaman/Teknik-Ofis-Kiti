window.OfisKit = window.OfisKit || {};

window.OfisKit.createLabelStudio = function ({ getPages, getDefaultDate, onSaveAndClose, getApplyTargets, onPageOpened }) {
  const Utils = window.OfisKit.Utils;
  const Engine = window.OfisKit.TaramaPdfEngine;

  const labelModal = document.getElementById("labelModal");
  const modalTitle = document.getElementById("modalTitle");
  const prevPageBtn = document.getElementById("prevPageBtn");
  const nextPageBtn = document.getElementById("nextPageBtn");
  const closeModalBtn = document.getElementById("closeModalBtn");

  const stageWrap = document.getElementById("stageWrap");
  const stage = document.getElementById("stage");
  const stageImg = document.getElementById("stageImg");
  const stageStripTop = document.getElementById("stageStripTop");
  const topTextPreview = document.getElementById("topTextPreview");
  const topDatePreview = document.getElementById("topDatePreview");
  const stageStripBottom = document.getElementById("stageStripBottom");
  const bottomTextPreview = document.getElementById("bottomTextPreview");
  const bottomDatePreview = document.getElementById("bottomDatePreview");
  const stageLabelsLayer = document.getElementById("stageLabelsLayer");

  const topEnabled = document.getElementById("topEnabled");
  const topFields = document.getElementById("topFields");
  const topDate = document.getElementById("topDate");
  const topDesc = document.getElementById("topDesc");

  const bottomEnabled = document.getElementById("bottomEnabled");
  const bottomFields = document.getElementById("bottomFields");
  const bottomDate = document.getElementById("bottomDate");
  const bottomDesc = document.getElementById("bottomDesc");

  const applyStripsAllBtn = document.getElementById("applyStripsAllBtn");
  const stripApplyFeedback = document.getElementById("stripApplyFeedback");
  const addLabelBtn = document.getElementById("addLabelBtn");
  const labelList = document.getElementById("labelList");
  const selectedLabelControls = document.getElementById("selectedLabelControls");
  const lblText = document.getElementById("lblText");
  const lblSize = document.getElementById("lblSize");
  const lblTheme = document.getElementById("lblTheme");

  let activeModalIdx = -1;
  let selectedLabelId = null;
  let stageW = 0;
  let stageH = 0;
  let feedbackTimer = null;
  let openToken = 0;

  function getActivePage() {
    const pages = getPages();
    return activeModalIdx >= 0 && activeModalIdx < pages.length ? pages[activeModalIdx] : null;
  }

  function fitStageToImage() {
    if (!labelModal.classList.contains("open")) return;
    const natW = stageImg.naturalWidth;
    const natH = stageImg.naturalHeight;
    if (!natW || !natH) return;

    const wrapStyle = getComputedStyle(stageWrap);
    const padX = parseFloat(wrapStyle.paddingLeft) + parseFloat(wrapStyle.paddingRight);
    const padY = parseFloat(wrapStyle.paddingTop) + parseFloat(wrapStyle.paddingBottom);
    const availW = Math.max(120, stageWrap.clientWidth - padX);
    const availH = Math.max(120, stageWrap.clientHeight - padY);

    const scale = Math.min(availW / natW, availH / natH);
    stageW = Math.round(natW * scale);
    stageH = Math.round(natH * scale);

    stage.style.width = stageW + "px";
    stage.style.height = stageH + "px";

    const m = Engine.getStripMetrics(stageW, stageH);
    [stageStripTop, stageStripBottom].forEach(stripEl => {
      stripEl.style.minHeight = m.stripH + "px";
      stripEl.style.fontSize = m.fontSize + "px";
      stripEl.style.padding = `${m.padY}px ${m.padX}px`;
    });
  }

  function syncSelectedControls(preserveTextInput = false) {
    const p = getActivePage();
    const lbl = p?.labels.find(x => x.id === selectedLabelId);
    if (!lbl) {
      selectedLabelControls.style.display = "none";
      return;
    }
    selectedLabelControls.style.display = "flex";
    if (!preserveTextInput) {
      lblText.value = lbl.text;
    }
    lblSize.value = lbl.size;
    lblTheme.value = lbl.theme;
  }

  function renderStageOverlay(preserveTextInput = false) {
    const p = getActivePage();
    if (!p) return;

    topFields.classList.toggle("disabled", !p.strips.top.enabled);
    stageStripTop.style.display = p.strips.top.enabled ? "flex" : "none";
    if (p.strips.top.enabled) {
      topTextPreview.textContent = p.strips.top.desc || "";
      topDatePreview.textContent = Utils.formatDateTR(p.strips.top.date);
    }

    bottomFields.classList.toggle("disabled", !p.strips.bottom.enabled);
    stageStripBottom.style.display = p.strips.bottom.enabled ? "flex" : "none";
    if (p.strips.bottom.enabled) {
      bottomTextPreview.textContent = p.strips.bottom.desc || "";
      bottomDatePreview.textContent = Utils.formatDateTR(p.strips.bottom.date);
    }

    stageLabelsLayer.innerHTML = "";
    labelList.innerHTML = "";

    const refW = stageW || stage.clientWidth || 600;
    const refH = stageH || stage.clientHeight || 800;

    p.labels.forEach((lbl, i) => {
      const st = Engine.THEME_STYLES[lbl.theme] || Engine.THEME_STYLES.dark;
      const lm = Engine.getLabelMetrics(refW, refH, lbl.size);

      const el = document.createElement("div");
      el.className = "stage-label" + (lbl.id === selectedLabelId ? " selected" : "");
      el.textContent = lbl.text || "Yeni Etiket";
      el.style.left = (lbl.x * 100) + "%";
      el.style.top = (lbl.y * 100) + "%";
      el.style.background = st.bg;
      el.style.color = st.color;
      el.style.fontSize = lm.fontSize + "px";
      el.style.padding = `${lm.padY}px ${lm.padX}px`;
      el.style.borderRadius = lm.radius + "px";

      el.addEventListener("pointerdown", e => {
        e.preventDefault();
        e.stopPropagation();
        if (el.setPointerCapture) {
          try { el.setPointerCapture(e.pointerId); } catch {}
        }
        selectedLabelId = lbl.id;
        syncSelectedControls();
        const rect = stage.getBoundingClientRect();

        function onMove(ev) {
          lbl.x = Math.max(0.05, Math.min(0.95, (ev.clientX - rect.left) / rect.width));
          lbl.y = Math.max(0.05, Math.min(0.95, (ev.clientY - rect.top) / rect.height));
          el.style.left = (lbl.x * 100) + "%";
          el.style.top = (lbl.y * 100) + "%";
        }
        function onUp() {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          renderStageOverlay();
        }
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      });

      stageLabelsLayer.appendChild(el);

      const row = document.createElement("div");
      row.className = "label-item" + (lbl.id === selectedLabelId ? " active" : "");

      const rowText = document.createElement("span");
      rowText.style.cssText = "overflow:hidden; text-overflow:ellipsis; white-space:nowrap;";
      rowText.textContent = `${i + 1}. ${lbl.text || "Yeni Etiket"}`;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger";
      delBtn.style.padding = "2px 6px";
      delBtn.textContent = "✕";

      row.appendChild(rowText);
      row.appendChild(delBtn);

      row.onclick = () => {
        selectedLabelId = lbl.id;
        renderStageOverlay();
      };
      delBtn.onclick = e => {
        e.stopPropagation();
        p.labels = p.labels.filter(x => x.id !== lbl.id);
        if (selectedLabelId === lbl.id) selectedLabelId = p.labels[0]?.id || null;
        renderStageOverlay();
      };
      labelList.appendChild(row);
    });

    syncSelectedControls(preserveTextInput);
  }

  async function open(idx) {
    const pages = getPages();
    if (idx < 0 || idx >= pages.length) return;
    activeModalIdx = idx;
    const p = pages[idx];
    selectedLabelId = p.labels.length ? p.labels[0].id : null;

    const fallbackDate = getDefaultDate() || Utils.todayISO();
    if (!p.strips.top.date) p.strips.top.date = fallbackDate;
    if (!p.strips.bottom.date) p.strips.bottom.date = fallbackDate;

    modalTitle.textContent = `Sayfa ${idx + 1} / ${pages.length} — ${p.name}`;
    prevPageBtn.disabled = idx === 0;
    nextPageBtn.disabled = idx === pages.length - 1;
    stripApplyFeedback.textContent = "";

    topEnabled.checked = p.strips.top.enabled;
    topDate.value = p.strips.top.date;
    topDesc.value = p.strips.top.desc;

    bottomEnabled.checked = p.strips.bottom.enabled;
    bottomDate.value = p.strips.bottom.date;
    bottomDesc.value = p.strips.bottom.desc;

    if (typeof onPageOpened === "function") {
      onPageOpened(p);
    }

    labelModal.classList.add("open");

    const myToken = ++openToken;
    const previewSrc = await Engine.createRotatedPreviewUrl(p);
    if (myToken !== openToken || !labelModal.classList.contains("open")) return;

    stageImg.onload = () => {
      if (myToken !== openToken) return;
      stageImg.onload = null;
      fitStageToImage();
      renderStageOverlay();
    };
    stageImg.src = previewSrc;
    if (stageImg.complete && stageImg.naturalWidth) {
      stageImg.onload = null;
      fitStageToImage();
      renderStageOverlay();
    }
  }

  function close() {
    labelModal.classList.remove("open");
    activeModalIdx = -1;
    if (onSaveAndClose) onSaveAndClose();
  }

  function syncStripsFromInputs() {
    const p = getActivePage();
    if (!p) return;
    p.strips.top = { enabled: topEnabled.checked, date: topDate.value, desc: topDesc.value };
    p.strips.bottom = { enabled: bottomEnabled.checked, date: bottomDate.value, desc: bottomDesc.value };
    renderStageOverlay();
  }

  window.addEventListener("resize", () => {
    if (labelModal.classList.contains("open")) {
      fitStageToImage();
      renderStageOverlay();
    }
  });

  [topEnabled, topDate, topDesc, bottomEnabled, bottomDate, bottomDesc].forEach(el => {
    el.addEventListener("input", syncStripsFromInputs);
    el.addEventListener("change", syncStripsFromInputs);
  });

  applyStripsAllBtn.addEventListener("click", () => {
    const srcPage = getActivePage();
    if (!srcPage) return;
    syncStripsFromInputs();
    const src = srcPage.strips;

    let targets = getPages();
    let feedback = "Üst ve alt şerit ayarları tüm sayfalara uygulandı.";
    if (typeof getApplyTargets === "function") {
      const custom = getApplyTargets(srcPage);
      if (!custom || !Array.isArray(custom.pages) || custom.pages.length === 0) {
        stripApplyFeedback.textContent = custom?.feedback || "Bu sayfa henüz bir gruba dahil değil.";
        clearTimeout(feedbackTimer);
        feedbackTimer = setTimeout(() => { stripApplyFeedback.textContent = ""; }, 3000);
        return;
      }
      targets = custom.pages;
      if (custom.feedback) feedback = custom.feedback;
    }

    targets.forEach(p => {
      p.strips = { top: { ...src.top }, bottom: { ...src.bottom } };
    });
    stripApplyFeedback.textContent = feedback;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { stripApplyFeedback.textContent = ""; }, 3000);
  });

  addLabelBtn.addEventListener("click", () => {
    const p = getActivePage();
    if (!p) return;
    const newLbl = {
      id: Utils.createId(),
      text: "Açıklama " + (p.labels.length + 1),
      x: 0.5,
      y: Math.min(0.85, 0.25 + p.labels.length * 0.1),
      size: "md",
      theme: "dark"
    };
    p.labels.push(newLbl);
    selectedLabelId = newLbl.id;
    renderStageOverlay();
    lblText.focus();
    lblText.select();
  });

  lblText.addEventListener("input", () => {
    const l = getActivePage()?.labels.find(x => x.id === selectedLabelId);
    if (l) {
      l.text = lblText.value;
      renderStageOverlay(true);
    }
  });

  lblSize.addEventListener("change", () => {
    const l = getActivePage()?.labels.find(x => x.id === selectedLabelId);
    if (l) {
      l.size = lblSize.value;
      renderStageOverlay();
    }
  });

  lblTheme.addEventListener("change", () => {
    const l = getActivePage()?.labels.find(x => x.id === selectedLabelId);
    if (l) {
      l.theme = lblTheme.value;
      renderStageOverlay();
    }
  });

  document.querySelectorAll(".pos-grid button").forEach(btn => {
    btn.addEventListener("click", () => {
      const l = getActivePage()?.labels.find(x => x.id === selectedLabelId);
      if (!l) return;
      const [x, y] = btn.dataset.pos.split(",").map(Number);
      l.x = x;
      l.y = y;
      renderStageOverlay();
    });
  });

  prevPageBtn.addEventListener("click", e => {
    e.currentTarget.blur();
    if (activeModalIdx > 0) open(activeModalIdx - 1);
  });

  nextPageBtn.addEventListener("click", e => {
    e.currentTarget.blur();
    if (activeModalIdx < getPages().length - 1) open(activeModalIdx + 1);
  });

  closeModalBtn.addEventListener("click", close);

  document.addEventListener("keydown", e => {
    if (!labelModal.classList.contains("open")) return;
    if (e.key === "Escape") {
      close();
      return;
    }
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "ArrowLeft" && activeModalIdx > 0) {
      e.preventDefault();
      open(activeModalIdx - 1);
    } else if (e.key === "ArrowRight" && activeModalIdx < getPages().length - 1) {
      e.preventDefault();
      open(activeModalIdx + 1);
    }
  });

  return { open, close };
};
