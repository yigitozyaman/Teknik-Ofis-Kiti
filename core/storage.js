window.OfisKit = window.OfisKit || {};

window.OfisKit.Storage = {
  prefix: "ofiskit_",

  save(key, value) {
    try {
      localStorage.setItem(this.prefix + key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error("Kayıt hatası:", e);
      return false;
    }
  },

  load(key, fallback = null) {
    try {
      const raw = localStorage.getItem(this.prefix + key);
      return raw !== null ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },

  remove(key) {
    try {
      localStorage.removeItem(this.prefix + key);
    } catch (e) {
      console.error("Silme hatası:", e);
    }
  },

  sanitizeEntry(shortKey, val) {
    if (!shortKey || typeof shortKey !== "string" || val === undefined) return undefined;

    if (shortKey === "sirtlik_queue" && Array.isArray(val)) {
      return val.map(s => (s && typeof s === "object"
        ? { ...s, elements: Array.isArray(s.elements) ? s.elements.filter(el => el && el.type !== "image") : [] }
        : s));
    }

    if (shortKey === "tarama_logs" && Array.isArray(val)) {
      return val
        .filter(r => r && typeof r === "object")
        .map(r => ({
          id: r.id ? String(r.id) : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: String(r.fileName || ""),
          ext: String(r.ext || "").replace(/^\./, "").trim().toUpperCase(),
          fileDate: String(r.fileDate || ""),
          addedAt: String(r.addedAt || ""),
          backupGroup: String(r.backupGroup || "")
        }));
    }

    return val;
  },

  exportAll() {
    const rawKeys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(this.prefix)) rawKeys.push(k);
    }
    rawKeys.sort();

    const data = {};
    for (const k of rawKeys) {
      const shortKey = k.slice(this.prefix.length);
      let parsed;
      try {
        parsed = JSON.parse(localStorage.getItem(k));
      } catch {
        parsed = localStorage.getItem(k);
      }
      const cleanVal = this.sanitizeEntry(shortKey, parsed);
      if (cleanVal !== undefined) {
        data[shortKey] = cleanVal;
      }
    }
    return {
      app: "Teknik Ofis Kiti",
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      keyCount: Object.keys(data).length,
      data
    };
  },

  // Atomik içe aktarma: Önce anlık yedek alır, kota/yazma hatasında tüm belleği eski haline geri döndürür
  importAll(payload) {
    if (payload && payload.type === "ofiskit-kayit-tablosu") {
      throw new Error("Bu dosya yalnızca Kayıt Tablosu yedeğidir. Kayıt Tablosu aracındaki 'Yedekten Yükle' butonunu kullanın.");
    }
    if (!payload || typeof payload !== "object" || !payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)) {
      throw new Error("Geçersiz genel yedek dosyası formatı.");
    }
    if (payload.app !== "Teknik Ofis Kiti") {
      throw new Error("Bu dosya Teknik Ofis Kiti genel yedeği değil.");
    }

    const entries = [];
    for (const [key, rawVal] of Object.entries(payload.data)) {
      if (!key || typeof key !== "string" || key === "__proto__" || key === "constructor" || key === "prototype" || rawVal === undefined) {
        continue;
      }
      const cleanVal = this.sanitizeEntry(key, rawVal);
      if (cleanVal !== undefined) {
        entries.push([key, cleanVal]);
      }
    }
    if (entries.length === 0) {
      throw new Error("Yedek dosyasında aktarılacak geçerli veri bulunamadı.");
    }

    // Mevcut ofiskit_ verilerinin anlık kopyasını (rollback için) sakla
    const snapshot = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(this.prefix)) {
        snapshot.push([k, localStorage.getItem(k)]);
      }
    }

    try {
      this.clearAll();
      let count = 0;
      for (const [key, val] of entries) {
        if (!this.save(key, val)) {
          throw new Error(`Tarayıcı bellek kotası dolduğu için "${key}" aktarılamadı.`);
        }
        count++;
      }
      return count;
    } catch (err) {
      // Hata durumunda önceki bellek durumunu eksiksiz geri yükle
      this.clearAll();
      for (const [k, rawVal] of snapshot) {
        try {
          localStorage.setItem(k, rawVal);
        } catch {
          // Geri yükleme başarısızsa sessiz geç
        }
      }
      throw err;
    }
  },

  clearAll() {
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(this.prefix)) keys.push(k);
      }
      keys.forEach(k => localStorage.removeItem(k));
      return keys.length;
    } catch (e) {
      console.error("Temizleme hatası:", e);
      return 0;
    }
  },

  getUsageReport() {
    const groups = {
      "tarama-pdf": { id: "tarama-pdf", name: "PDF Oluşturma", icon: "📄", bytes: 0, keyCount: 0 },
      "sayfa-gruplama": { id: "sayfa-gruplama", name: "PDF & Görsel Sayfa Gruplayıcı", icon: "📑", bytes: 0, keyCount: 0 },
      "etiketmatik": { id: "etiketmatik", name: "Görsel Adlandırma ve Sıralama", icon: "🏷️", bytes: 0, keyCount: 0 },
      "klasor-sirtlik": { id: "klasor-sirtlik", name: "Klasör Sırtlığı Yazıcı", icon: "🗂️", bytes: 0, keyCount: 0 },
      "kod-depo": { id: "kod-depo", name: "Kod & Eklenti Deposu", icon: "💾", bytes: 0, keyCount: 0 },
      "kayit-tablosu": { id: "kayit-tablosu", name: "PDF & Evrak Kayıt Tablosu", icon: "📋", bytes: 0, keyCount: 0 },
      "hakedis-rapor": { id: "hakedis-rapor", name: "Raporlar", icon: "📊", bytes: 0, keyCount: 0 }
    };
    let otherBytes = 0;
    let otherKeys = 0;

    function classifyKey(shortKey) {
      if (shortKey.startsWith("tarama_logs")) {
        return "kayit-tablosu";
      }
      if (shortKey.startsWith("tarama_") || shortKey === "last_project" || shortKey === "last_firm" ||
          ["mem_project", "mem_firm", "mem_subject", "mem_rev", "mem_status"].includes(shortKey)) {
        return "tarama-pdf";
      }
      if (shortKey.startsWith("gruplama_") || shortKey.startsWith("mem_gruplama_")) {
        return "sayfa-gruplama";
      }
      if (shortKey.startsWith("etiketmatik_") || shortKey === "mem_etiketmatik_prefix") {
        return "etiketmatik";
      }
      if (shortKey.startsWith("sirtlik_")) {
        return "klasor-sirtlik";
      }
      if (shortKey.startsWith("kod_depo_")) {
        return "kod-depo";
      }
      if (shortKey.startsWith("hakedis_rapor_")) {
        return "hakedis-rapor";
      }
      return "other";
    }

    let totalBytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(this.prefix)) {
        const v = localStorage.getItem(k) || "";
        const bytes = (k.length + v.length) * 2;
        totalBytes += bytes;
        const cat = classifyKey(k.slice(this.prefix.length));
        if (groups[cat]) {
          groups[cat].bytes += bytes;
          groups[cat].keyCount += 1;
        } else {
          otherBytes += bytes;
          otherKeys += 1;
        }
      }
    }

    const sorted = Object.values(groups).sort((a, b) =>
      (b.bytes - a.bytes) || (b.keyCount - a.keyCount) || a.name.localeCompare(b.name, "tr-TR")
    );
    const breakdown = sorted.slice(0, 3);
    const overflow = sorted.slice(3);
    const otherChildren = [...overflow];
    if (otherBytes > 0) {
      otherChildren.push({ id: "unclassified", name: "Diğer Kayıtlar", icon: "📦", bytes: otherBytes, keyCount: otherKeys });
    }
    for (const extra of overflow) {
      otherBytes += extra.bytes;
      otherKeys += extra.keyCount;
    }
    breakdown.push({
      id: "other",
      name: "Diğer Uygulamalar",
      icon: "🧰",
      bytes: otherBytes,
      keyCount: otherKeys,
      isOther: true,
      children: otherChildren
    });

    return {
      totalBytes,
      maxBytes: 4.5 * 1024 * 1024,
      breakdown
    };
  }
};
