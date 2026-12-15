(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.OfisKit = root.OfisKit || {};
  root.OfisKit.HakedisParser = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const DEFAULT_DOC_CATEGORIES = [
    { id: "hakedis", name: "Hakediş", keywords: ["hkd", "hakedis", "hakediş"], hasContractor: true, isSequential: true },
    { id: "sozlesme", name: "Sözleşme", keywords: ["sözleşme", "sozlesme", "mukavele"], hasContractor: true, isSequential: false },
    { id: "kesif", name: "Keşif", keywords: ["keşif", "kesif", "keşfi", "metraj"], hasContractor: false, isSequential: false },
    { id: "is-teslimi", name: "İş Teslimi", keywords: ["iş teslimi", "is teslimi", "teslim", "kabul"], hasContractor: true, isSequential: false },
    { id: "ilave-is", name: "İlave İş", keywords: ["ilave iş", "ilave is", "ek iş", "ek is", "zeyilname"], hasContractor: true, isSequential: false },
    { id: "tutanak", name: "Tutanak", keywords: ["tutanak", "tespit"], hasContractor: true, isSequential: false },
    { id: "teklif", name: "Teklif", keywords: ["teklif", "fiyat"], hasContractor: true, isSequential: false }
  ];

  const DEFAULT_SETTINGS = {
    excludeDrafts: false,
    contractorAliases: [],
    projectAliases: [],
    docCategories: DEFAULT_DOC_CATEGORIES.map(c => ({
      id: c.id,
      name: c.name,
      keywords: [...c.keywords],
      hasContractor: c.hasContractor !== false,
      isSequential: c.id === "hakedis" ? true : Boolean(c.isSequential)
    }))
  };

  function normTR(str) {
    return String(str || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("tr-TR");
  }

  function normAscii(str) {
    const map = {
      "ç": "c", "Ç": "c",
      "ğ": "g", "Ğ": "g",
      "ı": "i", "I": "i", "İ": "i",
      "ö": "o", "Ö": "o",
      "ş": "s", "Ş": "s",
      "ü": "u", "Ü": "u"
    };
    return String(str || "")
      .replace(/[çÇğĞıIİöÖşŞüÜ]/g, ch => map[ch] || ch)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function slugifyCategoryId(name, fallbackIdx = 0) {
    const slug = normAscii(name).replace(/\s+/g, "-");
    return slug || `tur-${fallbackIdx + 1}`;
  }

  function normalizeDocCategories(list) {
    if (!Array.isArray(list)) {
      return DEFAULT_DOC_CATEGORIES.map(c => ({
        id: c.id,
        name: c.name,
        keywords: [...c.keywords],
        hasContractor: c.hasContractor !== false,
        isSequential: c.id === "hakedis" ? true : Boolean(c.isSequential)
      }));
    }
    const seenIds = new Set();
    const out = [];
    list.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const name = String(item.name || "").trim();
      if (!name) return;
      const keywordsRaw = Array.isArray(item.keywords)
        ? item.keywords
        : String(item.keywords || "").split(",");
      const keywords = Array.from(
        new Set(keywordsRaw.map(k => String(k || "").trim()).filter(Boolean))
      );
      if (!keywords.length) keywords.push(name);
      let id = String(item.id || "").trim() || slugifyCategoryId(name, idx);
      while (seenIds.has(id)) id = `${id}-${idx + 1}`;
      seenIds.add(id);
      const hasContractor = id === "hakedis"
        ? true
        : (typeof item.hasContractor === "boolean" ? item.hasContractor : true);
      const isSequential = id === "hakedis" ? true : Boolean(item.isSequential);
      out.push({ id, name, keywords, hasContractor, isSequential });
    });
    return out;
  }

  function cloneSettings(userSettings) {
    const s = userSettings && typeof userSettings === "object" ? userSettings : {};
    return {
      excludeDrafts: typeof s.excludeDrafts === "boolean" ? s.excludeDrafts : DEFAULT_SETTINGS.excludeDrafts,
      contractorAliases: Array.isArray(s.contractorAliases)
        ? s.contractorAliases
            .filter(a => a && typeof a.from === "string" && typeof a.to === "string" && a.from.trim() && a.to.trim())
            .map(a => ({ from: a.from.trim(), to: a.to.trim() }))
        : [],
      projectAliases: Array.isArray(s.projectAliases)
        ? s.projectAliases
            .filter(a => a && typeof a.from === "string" && typeof a.to === "string" && a.from.trim() && a.to.trim())
            .map(a => ({ from: a.from.trim(), to: a.to.trim() }))
        : [],
      docCategories: normalizeDocCategories(s.docCategories)
    };
  }

  function normalizeRawRecord(r, index) {
    return {
      id: String(r?.id || `rec-${index + 1}`),
      fileName: String(r?.fileName || "").trim(),
      ext: String(r?.ext || "").replace(/^\./, "").trim().toUpperCase(),
      fileDate: String(r?.fileDate || "").trim(),
      addedAt: String(r?.addedAt || "").trim(),
      backupGroup: String(r?.backupGroup || "").trim()
    };
  }

  function formatIsoToTR(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const pad = n => String(n).padStart(2, "0");
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function extractRecordsFromPayload(payload, fallbackSourceName = "Yüklenen Dosya") {
    if (!payload || typeof payload !== "object") {
      throw new Error("Geçersiz JSON dosyası formatı.");
    }

    let rawList = null;
    let sourceName = fallbackSourceName;
    let exportedAt = "";

    if (Array.isArray(payload)) {
      rawList = payload;
    } else if (payload.type === "ofiskit-kayit-tablosu" && Array.isArray(payload.records)) {
      rawList = payload.records;
      sourceName = payload.groupName ? `${fallbackSourceName} (${payload.groupName})` : fallbackSourceName;
      exportedAt = formatIsoToTR(payload.exportedAt);
    } else if (payload.app === "Teknik Ofis Kiti" && payload.data && typeof payload.data === "object") {
      if (!Array.isArray(payload.data.tarama_logs)) {
        throw new Error("Bu genel Teknik Ofis Kiti yedeğinde Kayıt Tablosu (tarama_logs) verisi bulunmuyor.");
      }
      rawList = payload.data.tarama_logs;
      exportedAt = formatIsoToTR(payload.exportedAt);
    } else if (Array.isArray(payload.records)) {
      rawList = payload.records;
      exportedAt = formatIsoToTR(payload.exportedAt);
    } else {
      throw new Error("Tanınmayan JSON formatı. Kayıt Tablosu yedeği veya kayıt listesi bekleniyor.");
    }

    const records = rawList
      .filter(r => r && typeof r === "object" && (r.fileName || r.name))
      .map((r, idx) => normalizeRawRecord({ ...r, fileName: r.fileName || r.name }, idx));

    return { sourceName, exportedAt, records };
  }

  function parseDateScoreTR(str) {
    if (typeof window !== "undefined" && window.OfisKit && window.OfisKit.Utils && window.OfisKit.Utils.parseDateScoreTR) {
      return window.OfisKit.Utils.parseDateScoreTR(str);
    }
    const m = String(str || "").match(/(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
    if (!m) return 0;
    return new Date(
      Number(m[3]),
      Number(m[2]) - 1,
      Number(m[1]),
      Number(m[4] || 0),
      Number(m[5] || 0)
    ).getTime();
  }

  function extractShortDateTR(str) {
    const m = String(str || "").match(/(\d{2}\.\d{2}\.\d{4})/);
    return m ? m[1] : "";
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function isLikelyDateOrCode(str) {
    const s = String(str || "").trim();
    return /^\d{6,8}$/.test(s) || /^\d{2}\.\d{2}\.\d{4}$/.test(s);
  }

  function matchCategoryInPart(part, docCategories) {
    const partAsc = normAscii(part);
    if (!partAsc) return null;
    const paddedPart = ` ${partAsc} `;
    for (const cat of docCategories) {
      for (const kw of cat.keywords) {
        const kwAsc = normAscii(kw);
        if (!kwAsc) continue;
        if (
          partAsc === kwAsc ||
          paddedPart.includes(` ${kwAsc} `) ||
          (kwAsc.length >= 4 && paddedPart.includes(` ${kwAsc}`))
        ) {
          return cat;
        }
      }
    }
    return null;
  }

  function cleanExtraTokens(parts) {
    const extraTokens = [];
    for (const part of parts) {
      let cleaned = part
        .replace(/(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/g, " ")
        .replace(/\b(?:r\d+|rev\.?\s*\d+)\b/gi, " ");
      cleaned = ` ${cleaned} `
        .replace(/[\s\-_.,]+(?:onayl[ıi]|taslak|tarama|imzal[ıi]|revize|final|son|pdf|xlsx?)(?=[\s\-_.,]+)/gi, " ")
        .replace(/[\s\-_.,]+(?:onayl[ıi]|taslak|tarama|imzal[ıi]|revize|final|son|pdf|xlsx?)(?=[\s\-_.,]+)/gi, " ")
        .replace(/^[\s\-_.,]+|[\s\-_.,]+$/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (cleaned) {
        extraTokens.push(cleaned);
      }
    }
    return extraTokens;
  }

  function escapeRegex(str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function toTurkishInsensitivePattern(kw) {
    return escapeRegex(kw)
      .replace(/[iİıI]/g, "[iİıI]")
      .replace(/[şŞ]/g, "[şŞ]")
      .replace(/[ğĞ]/g, "[ğĞ]")
      .replace(/[üÜ]/g, "[üÜ]")
      .replace(/[öÖ]/g, "[öÖ]")
      .replace(/[çÇ]/g, "[çÇ]");
  }

  function buildHakedisRegexes(hakedisCat) {
    const kws = (hakedisCat && Array.isArray(hakedisCat.keywords) && hakedisCat.keywords.length)
      ? hakedisCat.keywords
      : ["hkd", "hakedis", "hakediş"];
    const variants = [];
    kws.forEach(kw => {
      const t = String(kw || "").trim();
      if (!t) return;
      variants.push(toTurkishInsensitivePattern(t));
      const asc = normAscii(t);
      if (asc && asc !== normTR(t)) {
        variants.push(escapeRegex(asc));
      }
    });
    const uniqueSorted = Array.from(new Set(variants)).sort((a, b) => b.length - a.length);
    const group = uniqueSorted.length ? uniqueSorted.join("|") : "hkd|hakedis|haked[iİıI][şŞ]";
    return {
      partRegex: new RegExp(`^(?:${group})[\\s\\-_.]*(\\d+)(.*)$`, "i"),
      globalRegex: new RegExp(`(?:^|[\\s_\\-])(?:${group})[\\s\\-_.]*(\\d+)`, "i")
    };
  }

  function parseRecord(rec, docCategories = DEFAULT_DOC_CATEGORIES) {
    const fileName = String(rec.fileName || "").trim();
    const rawParts = fileName.split("_").map(p => p.trim());
    const hakedisCat = docCategories.find(c => c.id === "hakedis");
    const hkdRegexes = buildHakedisRegexes(hakedisCat);
    const hkdPartRegex = hkdRegexes.partRegex;

    let hkdIdx = -1;
    let hkdNo = null;
    let hkdPartRest = "";

    if (hakedisCat) {
      for (let i = 0; i < rawParts.length; i++) {
        if (!rawParts[i]) continue;
        const m = rawParts[i].match(hkdPartRegex);
        if (m) {
          hkdIdx = i;
          hkdNo = parseInt(m[1], 10);
          hkdPartRest = (m[2] || "").trim();
          break;
        }
      }
    }

    let docType = "nonstandard";
    let categoryId = "nonstandard";
    let categoryName = "Standart Dışı";
    let hasContractor = true;
    let subject = "";
    let rawProject = "";
    let rawContractor = "";
    let isStandard = false;
    let unparsedReason = "";
    let subjectIdx = -1;

    if (hkdIdx >= 0 && hakedisCat) {
      docType = "hakedis";
      categoryId = hakedisCat.id;
      categoryName = hakedisCat.name;
      hasContractor = true;
      subjectIdx = hkdIdx;
      subject = rawParts[hkdIdx];

      if (hkdIdx === 0) {
        unparsedReason = "Proje adı ve yüklenici adı eksik (Proje_Yüklenici_Hkd-XX)";
        rawProject = "Eksik";
        rawContractor = "Eksik";
      } else if (hkdIdx === 1) {
        unparsedReason = "Proje veya yüklenici adı eksik (Proje_Yüklenici_Hkd-XX)";
        rawProject = rawParts[0] || "Eksik";
        rawContractor = "Eksik";
      } else {
        rawProject = rawParts[0];
        rawContractor = rawParts.slice(1, hkdIdx).filter(Boolean).join(" ").trim();
        if (!rawProject || rawProject.length < 2 || isLikelyDateOrCode(rawProject)) {
          unparsedReason = "Proje adı eksik veya geçersiz";
        } else if (!rawContractor || rawContractor.length < 2 || isLikelyDateOrCode(rawContractor)) {
          unparsedReason = "Yüklenici adı eksik veya geçersiz";
        } else {
          isStandard = true;
        }
      }
    } else {
      let matchedCat = null;
      let catIdx = -1;
      for (let i = 2; i < rawParts.length; i++) {
        if (!rawParts[i]) continue;
        const hit = matchCategoryInPart(rawParts[i], docCategories);
        if (hit) {
          matchedCat = hit;
          catIdx = i;
          break;
        }
      }
      if (!matchedCat) {
        const fallbackOrder = rawParts.length > 1 ? [1, 0] : [0];
        for (const i of fallbackOrder) {
          if (!rawParts[i]) continue;
          const hit = matchCategoryInPart(rawParts[i], docCategories);
          if (hit) {
            matchedCat = hit;
            catIdx = i;
            break;
          }
        }
      }

      if (matchedCat) {
        docType = matchedCat.id === "hakedis" ? "hakedis" : "category";
        categoryId = matchedCat.id;
        categoryName = matchedCat.name;
        hasContractor = matchedCat.hasContractor !== false;
        subjectIdx = catIdx;
        subject = rawParts[catIdx];

        if (catIdx === 0) {
          unparsedReason = hasContractor
            ? "Proje adı ve yüklenici adı eksik (Proje_Yüklenici_Konu)"
            : "Proje adı eksik (Proje_Konu veya Proje_Yapan_Konu)";
          rawProject = "Eksik";
          rawContractor = hasContractor ? "Eksik" : "";
        } else if (catIdx === 1) {
          if (!hasContractor) {
            rawProject = rawParts[0] || "";
            rawContractor = "";
            if (!rawProject || rawProject.length < 2 || isLikelyDateOrCode(rawProject)) {
              unparsedReason = "Proje adı eksik veya geçersiz";
            } else {
              isStandard = true;
            }
          } else {
            unparsedReason = "Proje veya yüklenici adı eksik (Proje_Yüklenici_Konu)";
            rawProject = rawParts[0] || "Eksik";
            rawContractor = "Eksik";
          }
        } else {
          rawProject = rawParts[0];
          rawContractor = rawParts.slice(1, catIdx).filter(Boolean).join(" ").trim();
          if (!rawProject || rawProject.length < 2 || isLikelyDateOrCode(rawProject)) {
            unparsedReason = "Proje adı eksik veya geçersiz";
          } else if (hasContractor && (!rawContractor || rawContractor.length < 2 || isLikelyDateOrCode(rawContractor))) {
            unparsedReason = "Yüklenici adı eksik veya geçersiz";
          } else if (!hasContractor && rawContractor && isLikelyDateOrCode(rawContractor)) {
            unparsedReason = "Yapan bilgisi geçersiz (tarih veya sayı kodu olamaz)";
          } else {
            isStandard = true;
          }
        }
      } else {
        const globalMatch = fileName.match(hkdRegexes.globalRegex);
        if (globalMatch && hakedisCat) {
          hkdNo = parseInt(globalMatch[1], 10);
          unparsedReason = "Standart alt çizgi (_) şablonuna uymuyor (Proje_Yüklenici_Konu)";
        } else {
          unparsedReason = "Tanımlı bir evrak türü veya hakediş numarası bulunamadı";
        }
        const nonEmpty = rawParts.filter(Boolean);
        rawProject = nonEmpty[0] || "Standart Dışı";
        rawContractor = nonEmpty[1] || "Belirsiz";
      }
    }

    const tailParts = subjectIdx >= 0 ? rawParts.slice(subjectIdx + 1).filter(Boolean) : rawParts.slice(2).filter(Boolean);
    const tailText = [hkdPartRest, ...tailParts].filter(Boolean).join(" ");

    // Evrak tarihi (YYYYMMDD)
    let docDate = "";
    let docDateScore = 0;
    let docDateTimestamp = 0;
    const dateMatch = fileName.match(/(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/);
    if (dateMatch) {
      const y = Number(dateMatch[1]);
      const m = Number(dateMatch[2]);
      const day = Number(dateMatch[3]);
      const dt = new Date(y, m - 1, day);
      if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === day) {
        docDate = `${dateMatch[3]}.${dateMatch[2]}.${dateMatch[1]}`;
        docDateScore = Number(`${dateMatch[1]}${dateMatch[2]}${dateMatch[3]}`);
        docDateTimestamp = dt.getTime();
      }
    }

    // Revizyon
    let rev = "";
    const revMatch = tailText.match(/\b(r\d+|rev\.?\s*\d+)\b/i);
    if (revMatch) {
      rev = revMatch[1].replace(/\s+/g, "").toLowerCase();
    }

    // Birleşik nötr durum etiketleri ("Onaylı" tek ifade)
    const lowerAll = normTR(fileName);
    const hasOnayli = /onayl[ıi]/i.test(lowerAll);
    const hasTaslak = /taslak/i.test(lowerAll);

    let status = "kayitli";
    let statusLabel = rec.ext ? `Kayıtlı (${rec.ext})` : "Kayıtlı";
    let isApproved = false;
    let isDraft = false;

    if (hasOnayli) {
      status = "onayli";
      statusLabel = "Onaylı";
      isApproved = true;
    } else if (hasTaslak) {
      status = "taslak";
      statusLabel = "Taslak";
      isDraft = true;
    }

    // Konu sonrası standart dışı ek bölüm kontrolü
    if (subjectIdx >= 0) {
      const checkParts = docType === "hakedis" ? [hkdPartRest, ...tailParts].filter(Boolean) : tailParts;
      const extraTokens = cleanExtraTokens(checkParts);
      const extraTag = extraTokens.join(" / ");
      if (extraTag && isStandard) {
        isStandard = false;
        if (!unparsedReason) {
          unparsedReason = docType === "hakedis"
            ? `Hakediş sonrası standart dışı ek bölüm içeriyor (${extraTag})`
            : `Konu sonrası standart dışı ek bölüm içeriyor (${extraTag})`;
        }
      }
    }

    const fileDateScore = parseDateScoreTR(rec.fileDate);
    const fileDateShort = extractShortDateTR(rec.fileDate);

    return {
      ...rec,
      docType,
      categoryId,
      categoryName,
      hasContractor,
      subject,
      rawProject: rawProject.trim(),
      rawContractor: rawContractor.trim(),
      hkdNo,
      hkdLabel: hkdNo !== null ? pad2(hkdNo) : "—",
      docDate,
      docDateScore,
      docDateTimestamp,
      fileDateScore,
      fileDateShort,
      rev,
      status,
      statusLabel,
      isApproved,
      isDraft,
      isStandard,
      unparsedReason
    };
  }

  function applyAliasMap(value, aliases) {
    let current = value;
    const visited = new Set([normTR(current)]);
    for (let step = 0; step < 10; step++) {
      const key = normTR(current);
      const match = aliases.find(rule => normTR(rule.from) === key);
      if (!match) break;
      const next = match.to.trim();
      const nextKey = normTR(next);
      if (!next || visited.has(nextKey)) {
        current = next || current;
        break;
      }
      visited.add(nextKey);
      current = next;
    }
    return current;
  }

  function formatMissingRanges(nums) {
    if (!nums.length) return "";
    const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
    const ranges = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        ranges.push(start === prev ? pad2(start) : `${pad2(start)}–${pad2(prev)}`);
        start = prev = sorted[i];
      }
    }
    ranges.push(start === prev ? pad2(start) : `${pad2(start)}–${pad2(prev)}`);
    return ranges.join(", ");
  }

  function computeDateRange(files) {
    const withDoc = files.filter(f => f.docDateScore > 0);
    const withFile = files.filter(f => f.fileDateScore > 0);

    const firstDoc = withDoc.length ? [...withDoc].sort((a, b) => a.docDateScore - b.docDateScore)[0] : null;
    const latestDoc = withDoc.length ? [...withDoc].sort((a, b) => b.docDateScore - a.docDateScore)[0] : null;

    const firstFile = withFile.length ? [...withFile].sort((a, b) => a.fileDateScore - b.fileDateScore)[0] : null;
    const latestFile = withFile.length ? [...withFile].sort((a, b) => b.fileDateScore - a.fileDateScore)[0] : null;

    const firstSortScore = firstDoc?.docDateTimestamp || firstFile?.fileDateScore || 0;
    const latestSortScore = latestDoc?.docDateTimestamp || latestFile?.fileDateScore || 0;

    return {
      firstDocDate: firstDoc?.docDate || "",
      firstDocDateScore: firstDoc?.docDateScore || 0,
      firstFileDate: firstFile?.fileDate || "",
      firstFileDateShort: firstFile?.fileDateShort || "",
      firstFileDateScore: firstFile?.fileDateScore || 0,
      latestDocDate: latestDoc?.docDate || "",
      latestDocDateScore: latestDoc?.docDateScore || 0,
      latestFileDate: latestFile?.fileDate || "",
      latestFileDateShort: latestFile?.fileDateShort || "",
      latestFileDateScore: latestFile?.fileDateScore || 0,
      firstSortScore,
      latestSortScore
    };
  }

  function parseIsoDateLocal(isoStr, endOfDay = false) {
    const m = String(isoStr || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return 0;
    return endOfDay
      ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999).getTime()
      : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0).getTime();
  }

  function formatIsoDateTR(isoStr) {
    const m = String(isoStr || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
  }

  function normalizeDateFilter(rawFilter) {
    let from = String(rawFilter?.from || "").trim();
    let to = String(rawFilter?.to || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) from = "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) to = "";
    if (from && to && from > to) {
      [from, to] = [to, from];
    }
    const fromMs = from ? parseIsoDateLocal(from, false) : 0;
    const toMs = to ? parseIsoDateLocal(to, true) : 0;
    let label = "";
    if (from && to) label = `${formatIsoDateTR(from)} – ${formatIsoDateTR(to)}`;
    else if (from) label = `${formatIsoDateTR(from)} sonrası`;
    else if (to) label = `${formatIsoDateTR(to)} öncesi`;
    return { from, to, fromMs, toMs, label };
  }

  function buildReport(rawRecords, userSettings = {}, rawDateFilter = {}) {
    const settings = cloneSettings(userSettings);
    const dateFilter = normalizeDateFilter(rawDateFilter);
    const hasHakedisCategory = settings.docCategories.some(c => c.id === "hakedis");
    const parsedAll = (Array.isArray(rawRecords) ? rawRecords : []).map((r, i) =>
      parseRecord(normalizeRawRecord(r, i), settings.docCategories)
    );

    const hasDateRange = Boolean(dateFilter.fromMs || dateFilter.toMs);
    const allParsed = hasDateRange
      ? parsedAll.filter(r => {
          const ts = r.docDateTimestamp || r.fileDateScore;
          if (!ts) return false;
          if (dateFilter.fromMs && ts < dateFilter.fromMs) return false;
          if (dateFilter.toMs && ts > dateFilter.toMs) return false;
          return true;
        })
      : parsedAll;
    const excludedByDateCount = parsedAll.length - allParsed.length;

    const nonStandardRecords = allParsed.filter(r => !r.isStandard);
    const standardPool = allParsed.filter(r => r.isStandard);

    const excludedDraftCount = settings.excludeDrafts
      ? standardPool.filter(r => r.isDraft).length
      : 0;

    const activeStandard = settings.excludeDrafts
      ? standardPool.filter(r => !r.isDraft)
      : standardPool;

    // Manuel proje ve yüklenici eşleştirme kurallarını uygula
    const standardRecords = activeStandard.map(r => {
      const project = applyAliasMap(r.rawProject, settings.projectAliases);
      const contractor = applyAliasMap(r.rawContractor, settings.contractorAliases);
      const mergedFrom = normTR(r.rawContractor) !== normTR(contractor) ? r.rawContractor : "";
      return {
        ...r,
        project,
        contractor,
        mergedFrom
      };
    });

    const hakedisRecords = standardRecords.filter(r => r.docType === "hakedis");
    const categoryRecords = standardRecords.filter(r => r.docType === "category");

    // Proje–Yüklenici hakediş çiftleri
    const pairMap = new Map();
    for (const r of hakedisRecords) {
      const key = `${normTR(r.project)}|||${normTR(r.contractor)}`;
      if (!pairMap.has(key)) {
        pairMap.set(key, {
          key,
          project: r.project,
          contractor: r.contractor,
          files: [],
          mergedFromSet: new Set()
        });
      }
      const entry = pairMap.get(key);
      entry.files.push(r);
      if (r.mergedFrom) entry.mergedFromSet.add(r.mergedFrom);
    }

    const pairs = [];
    for (const entry of pairMap.values()) {
      const groupMap = new Map();
      for (const f of entry.files) {
        const gKey = f.hkdNo !== null ? `hkd:${f.hkdNo}` : `rec:${f.id}`;

        if (!groupMap.has(gKey)) {
          groupMap.set(gKey, {
            key: gKey,
            hkdNo: f.hkdNo,
            hkdLabel: f.hkdLabel,
            files: []
          });
        }
        groupMap.get(gKey).files.push(f);
      }

      const hkdGroups = Array.from(groupMap.values()).map(g => {
        const sortedFiles = [...g.files].sort((a, b) => {
          if (a.isApproved !== b.isApproved) return a.isApproved ? -1 : 1;
          return b.fileDateScore - a.fileDateScore;
        });

        const hasApproved = g.files.some(f => f.isApproved);
        const hasDraft = g.files.some(f => f.isDraft);
        const isRegisteredApproved = g.files.some(f => !f.isDraft);
        const revs = Array.from(new Set(g.files.map(f => f.rev).filter(Boolean)));
        const exts = Array.from(new Set(g.files.map(f => f.ext).filter(Boolean)));

        let groupStatus = "kayitli";
        let groupStatusLabel = exts.length ? `Kayıtlı (${exts.join("/")})` : "Kayıtlı";
        if (hasApproved) {
          groupStatus = "onayli";
          groupStatusLabel = "Onaylı";
        } else if (hasDraft) {
          groupStatus = "taslak";
          groupStatusLabel = "Taslak";
        }

        const dates = computeDateRange(g.files);

        return {
          ...g,
          files: sortedFiles,
          hasApproved,
          hasDraft,
          isRegisteredApproved,
          groupStatus,
          groupStatusLabel,
          revs,
          exts,
          ...dates
        };
      });

      hkdGroups.sort((a, b) => {
        const na = a.hkdNo ?? Number.MAX_SAFE_INTEGER;
        const nb = b.hkdNo ?? Number.MAX_SAFE_INTEGER;
        if (na !== nb) return na - nb;
        return a.latestFileDateScore - b.latestFileDateScore;
      });

      const numericHkdNos = hkdGroups.map(g => g.hkdNo).filter(n => n !== null);
      const maxHkdNo = numericHkdNos.length ? Math.max(...numericHkdNos) : 0;
      const presentSet = new Set(numericHkdNos);
      const missingNumbers = [];
      for (let n = 1; n <= maxHkdNo; n++) {
        if (!presentSet.has(n)) missingNumbers.push(n);
      }

      const latestGroup = hkdGroups[hkdGroups.length - 1] || null;
      const pairDates = computeDateRange(entry.files);

      const seriesParts = hkdGroups.map(g => {
        let s = g.hkdLabel;
        if (g.revs.length) s += ` (${g.revs.join(",")})`;
        return s;
      });

      const approvedRegisteredHkdCount = hkdGroups.filter(g => g.isRegisteredApproved).length;

      pairs.push({
        key: entry.key,
        project: entry.project,
        contractor: entry.contractor,
        maxHkdNo,
        maxHkdLabel: maxHkdNo > 0 ? pad2(maxHkdNo) : "—",
        distinctHkdCount: hkdGroups.length,
        approvedRegisteredHkdCount,
        hkdGroups,
        seriesText: seriesParts.join(", "),
        missingNumbers,
        missingRangeText: formatMissingRanges(missingNumbers),
        latestGroup,
        latestStatus: latestGroup ? latestGroup.groupStatus : "kayitli",
        latestStatusLabel: latestGroup ? latestGroup.groupStatusLabel : "—",
        hasDraftAndApprovedPair: hkdGroups.some(g => g.hasApproved && g.hasDraft),
        ...pairDates,
        mergedFromNames: Array.from(entry.mergedFromSet),
        files: [...entry.files].sort((a, b) => (a.hkdNo ?? 999) - (b.hkdNo ?? 999) || b.fileDateScore - a.fileDateScore)
      });
    }

    pairs.sort((a, b) => {
      const pCmp = a.project.localeCompare(b.project, "tr-TR");
      if (pCmp !== 0) return pCmp;
      if (b.maxHkdNo !== a.maxHkdNo) return b.maxHkdNo - a.maxHkdNo;
      return a.contractor.localeCompare(b.contractor, "tr-TR");
    });

    // Hakediş proje özetleri
    const projectMap = new Map();
    for (const p of pairs) {
      const key = normTR(p.project);
      if (!projectMap.has(key)) {
        projectMap.set(key, {
          key,
          project: p.project,
          pairs: [],
          contractors: [],
          allFiles: [],
          cumulativeMaxHkd: 0,
          distinctHkdCount: 0,
          approvedRegisteredHkdCount: 0
        });
      }
      const proj = projectMap.get(key);
      proj.pairs.push(p);
      proj.contractors.push(p.contractor);
      proj.allFiles.push(...p.files);
      proj.cumulativeMaxHkd += p.maxHkdNo;
      proj.distinctHkdCount += p.distinctHkdCount;
      proj.approvedRegisteredHkdCount += p.approvedRegisteredHkdCount;
    }

    const projects = Array.from(projectMap.values()).map(proj => {
      const dates = computeDateRange(proj.allFiles);
      return {
        key: proj.key,
        project: proj.project,
        pairs: proj.pairs,
        contractors: proj.contractors,
        contractorCount: proj.contractors.length,
        contractorSummary: proj.pairs.map(x => `${x.contractor} (${x.maxHkdLabel})`).join(", "),
        cumulativeMaxHkd: proj.cumulativeMaxHkd,
        distinctHkdCount: proj.distinctHkdCount,
        approvedRegisteredHkdCount: proj.approvedRegisteredHkdCount,
        ...dates
      };
    });

    projects.sort((a, b) => {
      if (b.contractorCount !== a.contractorCount) return b.contractorCount - a.contractorCount;
      if (b.cumulativeMaxHkd !== a.cumulativeMaxHkd) return b.cumulativeMaxHkd - a.cumulativeMaxHkd;
      return a.project.localeCompare(b.project, "tr-TR");
    });

    // Hakediş yüklenici özetleri
    const contractorMap = new Map();
    for (const p of pairs) {
      const key = normTR(p.contractor);
      if (!contractorMap.has(key)) {
        contractorMap.set(key, {
          key,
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
      const con = contractorMap.get(key);
      con.pairs.push(p);
      con.projects.push(p.project);
      con.allFiles.push(...p.files);
      p.mergedFromNames.forEach(n => con.mergedFromSet.add(n));
      con.cumulativeMaxHkd += p.maxHkdNo;
      con.distinctHkdCount += p.distinctHkdCount;
      con.approvedRegisteredHkdCount += p.approvedRegisteredHkdCount;
    }

    const contractors = Array.from(contractorMap.values()).map(con => {
      const dates = computeDateRange(con.allFiles);
      return {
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
        ...dates
      };
    });

    contractors.sort((a, b) => {
      if (b.projectCount !== a.projectCount) return b.projectCount - a.projectCount;
      if (b.cumulativeMaxHkd !== a.cumulativeMaxHkd) return b.cumulativeMaxHkd - a.cumulativeMaxHkd;
      return a.contractor.localeCompare(b.contractor, "tr-TR");
    });

    // Hakediş dışındaki her evrak türü için konu bazlı detay, durum dağılımı özetleri ve tarih aralığı
    function buildStatusBreakdown(items) {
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

    const categoryReports = settings.docCategories
      .filter(cat => cat.id !== "hakedis")
      .map(cat => {
        const catRecs = categoryRecords
          .filter(r => r.categoryId === cat.id)
          .sort((a, b) => {
            const pCmp = a.project.localeCompare(b.project, "tr-TR");
            if (pCmp !== 0) return pCmp;
            return (b.docDateTimestamp || b.fileDateScore) - (a.docDateTimestamp || a.fileDateScore);
          });

        const hasContractor = cat.hasContractor !== false;
        const isSequential = Boolean(cat.isSequential);
        const catItemMap = new Map();
        for (const r of catRecs) {
          const contractorVal = r.contractor || "";
          const subjectVal = String(r.subject || "").trim();
          const key = `${normTR(r.project)}|||${normTR(contractorVal)}|||${normTR(subjectVal)}`;
          if (!catItemMap.has(key)) {
            catItemMap.set(key, {
              key,
              project: r.project,
              contractor: contractorVal,
              isUnassigned: !contractorVal,
              subject: subjectVal || "—",
              files: [],
              mergedFromSet: new Set()
            });
          }
          const entry = catItemMap.get(key);
          entry.files.push(r);
          if (r.mergedFrom) entry.mergedFromSet.add(r.mergedFrom);
        }

        const catItems = Array.from(catItemMap.values()).map(entry => {
          const sortedFiles = [...entry.files].sort((a, b) => {
            if (a.isApproved !== b.isApproved) return a.isApproved ? -1 : 1;
            return (b.docDateTimestamp || b.fileDateScore) - (a.docDateTimestamp || a.fileDateScore);
          });
          const hasApproved = sortedFiles.some(f => f.isApproved);
          const hasDraft = sortedFiles.some(f => f.isDraft);
          const isRegisteredApproved = sortedFiles.some(f => !f.isDraft);
          const revs = Array.from(new Set(sortedFiles.map(f => f.rev).filter(Boolean)));
          const exts = Array.from(new Set(sortedFiles.map(f => f.ext).filter(Boolean)));

          let status = "kayitli";
          let statusLabel = exts.length ? `Kayıtlı (${exts.join("/")})` : "Kayıtlı";
          if (hasApproved) {
            status = "onayli";
            statusLabel = "Onaylı";
          } else if (!isRegisteredApproved && hasDraft) {
            status = "taslak";
            statusLabel = "Taslak";
          }

          const itemDates = computeDateRange(sortedFiles);
          const seqMatch = entry.subject.match(/(?:^|[\s\-_.])(\d{1,3})$/);
          return {
            key: entry.key,
            project: entry.project,
            contractor: entry.contractor,
            isUnassigned: entry.isUnassigned,
            subject: entry.subject,
            seqNo: seqMatch ? parseInt(seqMatch[1], 10) : null,
            fileCount: sortedFiles.length,
            hasApproved,
            hasDraft,
            isRegisteredApproved,
            revs,
            revsText: revs.join(", ") || "—",
            exts,
            status,
            statusLabel,
            hasDraftAndApproved: hasApproved && hasDraft,
            hasOnlyDraft: !isRegisteredApproved && hasDraft,
            ...itemDates,
            mergedFromNames: Array.from(entry.mergedFromSet),
            files: sortedFiles
          };
        });

        catItems.sort((a, b) => {
          const pCmp = a.project.localeCompare(b.project, "tr-TR");
          if (pCmp !== 0) return pCmp;
          if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
          const cCmp = a.contractor.localeCompare(b.contractor, "tr-TR");
          if (cCmp !== 0) return cCmp;
          return a.subject.localeCompare(b.subject, "tr-TR");
        });

        const pairCount = new Set(catItems.map(it => `${normTR(it.project)}|||${normTR(it.contractor || "")}`)).size;

        let catPairs = [];
        if (isSequential) {
          const seqPairMap = new Map();
          for (const it of catItems) {
            const pKey = `${normTR(it.project)}|||${normTR(it.contractor || "")}`;
            if (!seqPairMap.has(pKey)) {
              seqPairMap.set(pKey, {
                key: pKey,
                project: it.project,
                contractor: it.contractor,
                isUnassigned: it.isUnassigned,
                stages: [],
                mergedFromSet: new Set()
              });
            }
            const entry = seqPairMap.get(pKey);
            entry.stages.push(it);
            it.mergedFromNames.forEach(n => entry.mergedFromSet.add(n));
          }

          catPairs = Array.from(seqPairMap.values()).map(entry => {
            const sortedStages = [...entry.stages].sort((a, b) => {
              if (a.seqNo !== null && b.seqNo !== null && a.seqNo !== b.seqNo) return a.seqNo - b.seqNo;
              if (a.seqNo !== null && b.seqNo === null) return -1;
              if (a.seqNo === null && b.seqNo !== null) return 1;
              if (a.firstSortScore !== b.firstSortScore) return a.firstSortScore - b.firstSortScore;
              return a.subject.localeCompare(b.subject, "tr-TR");
            });
            const allFiles = sortedStages.flatMap(st => st.files).sort((a, b) =>
              (b.docDateTimestamp || b.fileDateScore) - (a.docDateTimestamp || a.fileDateScore)
            );
            const latestStage = sortedStages[sortedStages.length - 1] || null;
            const pairDates = computeDateRange(allFiles);
            return {
              key: entry.key,
              project: entry.project,
              contractor: entry.contractor,
              isUnassigned: entry.isUnassigned,
              stages: sortedStages,
              stageCount: sortedStages.length,
              approvedRegisteredCount: sortedStages.filter(st => st.isRegisteredApproved).length,
              stagesText: sortedStages.map(st => st.revs.length ? `${st.subject} (${st.revs.join(",")})` : st.subject).join(", ") || "—",
              latestStage,
              latestStatus: latestStage ? latestStage.status : "kayitli",
              latestStatusLabel: latestStage ? latestStage.statusLabel : "—",
              ...pairDates,
              mergedFromNames: Array.from(entry.mergedFromSet),
              files: allFiles
            };
          });

          catPairs.sort((a, b) => {
            const pCmp = a.project.localeCompare(b.project, "tr-TR");
            if (pCmp !== 0) return pCmp;
            if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
            if (b.stageCount !== a.stageCount) return b.stageCount - a.stageCount;
            return a.contractor.localeCompare(b.contractor, "tr-TR");
          });
        }

        const catProjectMap = new Map();
        for (const it of catItems) {
          const key = normTR(it.project);
          if (!catProjectMap.has(key)) {
            catProjectMap.set(key, {
              key,
              project: it.project,
              items: [],
              contractorNames: [],
              contractorKeySet: new Set(),
              contractorCountMap: new Map(),
              allFiles: []
            });
          }
          const proj = catProjectMap.get(key);
          proj.items.push(it);
          if (it.contractor) {
            const cKey = normTR(it.contractor);
            if (!proj.contractorKeySet.has(cKey)) {
              proj.contractorKeySet.add(cKey);
              proj.contractorNames.push(it.contractor);
            }
          }
          const labelName = it.contractor || "Belirtilmemiş";
          proj.contractorCountMap.set(labelName, (proj.contractorCountMap.get(labelName) || 0) + 1);
          proj.allFiles.push(...it.files);
        }

        const catProjects = Array.from(catProjectMap.values()).map(proj => {
          const projDates = computeDateRange(proj.allFiles);
          const breakdown = buildStatusBreakdown(proj.items);
          return {
            key: proj.key,
            project: proj.project,
            items: proj.items,
            contractors: proj.contractorNames,
            contractorCount: proj.contractorNames.length,
            contractorSummary: Array.from(proj.contractorCountMap.entries()).map(([name, cnt]) => `${name} (${cnt})`).join(", "),
            itemCount: proj.items.length,
            approvedRegisteredCount: proj.items.filter(it => it.isRegisteredApproved).length,
            ...breakdown,
            ...projDates
          };
        });

        catProjects.sort((a, b) => {
          if (b.contractorCount !== a.contractorCount) return b.contractorCount - a.contractorCount;
          if (b.itemCount !== a.itemCount) return b.itemCount - a.itemCount;
          return a.project.localeCompare(b.project, "tr-TR");
        });

        const catContractorMap = new Map();
        for (const it of catItems) {
          const key = it.contractor ? normTR(it.contractor) : "__unassigned__";
          const displayName = it.contractor || "Belirtilmemiş";
          if (!catContractorMap.has(key)) {
            catContractorMap.set(key, {
              key,
              contractor: displayName,
              isUnassigned: !it.contractor,
              items: [],
              projectNames: [],
              projectKeySet: new Set(),
              projectCountMap: new Map(),
              allFiles: [],
              mergedFromSet: new Set()
            });
          }
          const con = catContractorMap.get(key);
          con.items.push(it);
          const pKey = normTR(it.project);
          if (!con.projectKeySet.has(pKey)) {
            con.projectKeySet.add(pKey);
            con.projectNames.push(it.project);
          }
          con.projectCountMap.set(it.project, (con.projectCountMap.get(it.project) || 0) + 1);
          con.allFiles.push(...it.files);
          it.mergedFromNames.forEach(n => con.mergedFromSet.add(n));
        }

        const catContractors = Array.from(catContractorMap.values()).map(con => {
          const conDates = computeDateRange(con.allFiles);
          const breakdown = buildStatusBreakdown(con.items);
          return {
            key: con.key,
            contractor: con.contractor,
            isUnassigned: con.isUnassigned,
            items: con.items,
            projects: con.projectNames,
            projectCount: con.projectNames.length,
            mergedFromNames: Array.from(con.mergedFromSet),
            projectSummary: Array.from(con.projectCountMap.entries()).map(([pName, cnt]) => `${pName} (${cnt})`).join(", "),
            itemCount: con.items.length,
            approvedRegisteredCount: con.items.filter(it => it.isRegisteredApproved).length,
            ...breakdown,
            ...conDates
          };
        });

        catContractors.sort((a, b) => {
          if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
          if (b.projectCount !== a.projectCount) return b.projectCount - a.projectCount;
          if (b.itemCount !== a.itemCount) return b.itemCount - a.itemCount;
          return a.contractor.localeCompare(b.contractor, "tr-TR");
        });

        const catInsights = {
          multiProjectContractors: catContractors.filter(c => !c.isUnassigned && c.projectCount > 1),
          draftAndApprovedItems: catItems.filter(it => it.hasDraftAndApproved),
          draftOnlyItems: catItems.filter(it => it.hasOnlyDraft),
          nonStandardRecords
        };

        const approvedRegisteredItemCount = catItems.filter(it => it.isRegisteredApproved).length;
        const approvedRegisteredFileCount = catRecs.filter(r => !r.isDraft).length;
        const catBreakdown = buildStatusBreakdown(catItems);
        const dates = computeDateRange(catRecs);
        const namedContractors = catContractors.filter(c => !c.isUnassigned);

        return {
          id: cat.id,
          name: cat.name,
          keywords: cat.keywords,
          hasContractor,
          isSequential,
          hasUnassigned: catRecs.some(r => !r.contractor),
          records: catRecs,
          items: catItems,
          pairs: catPairs,
          projects: catProjects,
          contractors: catContractors,
          insights: catInsights,
          count: catRecs.length,
          itemCount: catItems.length,
          projectCount: catProjects.length,
          contractorCount: namedContractors.length,
          pairCount,
          approvedRegisteredItemCount,
          approvedRegisteredFileCount,
          ...catBreakdown,
          projectsList: catProjects.map(p => p.project),
          contractorsList: namedContractors.map(c => c.contractor),
          ...dates
        };
      });

    // Genel özet
    const allDisplayRecords = [...standardRecords, ...nonStandardRecords];
    let pdfCount = 0;
    let xlsxCount = 0;
    for (const r of allDisplayRecords) {
      if (r.ext === "PDF") pdfCount++;
      else if (r.ext === "XLSX" || r.ext === "XLS") xlsxCount++;
    }

    const distinctHkdCount = pairs.reduce((acc, p) => acc + p.distinctHkdCount, 0);
    const approvedRegisteredHkdCount = pairs.reduce((acc, p) => acc + p.approvedRegisteredHkdCount, 0);
    const approvedRegisteredFileCount = hakedisRecords.filter(r => !r.isDraft).length;

    const summary = {
      totalFiles: allDisplayRecords.length,
      hakedisFileCount: hakedisRecords.length,
      categoryFileCount: categoryRecords.length,
      standardFileCount: standardRecords.length,
      nonStandardCount: nonStandardRecords.length,
      pdfCount,
      xlsxCount,
      excludedDraftCount,
      excludedByDateCount,
      projectCount: projects.length,
      contractorCount: contractors.length,
      pairCount: pairs.length,
      cumulativeMaxHkd: pairs.reduce((acc, p) => acc + p.maxHkdNo, 0),
      distinctHkdCount,
      approvedRegisteredHkdCount,
      approvedRegisteredFileCount,
      draftOnlyHkdCount: distinctHkdCount - approvedRegisteredHkdCount
    };

    const insights = {
      multiProjectContractors: contractors.filter(c => c.projectCount > 1),
      draftAndApprovedPairs: pairs.filter(p => p.hasDraftAndApprovedPair),
      missingSequencePairs: pairs.filter(p => p.missingNumbers.length > 0),
      nonStandardRecords
    };

    return {
      settings,
      dateFilter: { from: dateFilter.from, to: dateFilter.to, label: dateFilter.label },
      hasHakedisCategory,
      summary,
      pairs,
      projects,
      contractors,
      categoryReports,
      records: allDisplayRecords,
      hakedisRecords,
      standardRecords,
      nonStandardRecords,
      insights,
      rawProjectNames: Array.from(new Set(standardPool.map(r => r.rawProject).filter(Boolean))).sort((a, b) => a.localeCompare(b, "tr-TR")),
      rawContractorNames: Array.from(new Set(standardPool.map(r => r.rawContractor).filter(Boolean))).sort((a, b) => a.localeCompare(b, "tr-TR"))
    };
  }

  function csvCell(val) {
    let raw = String(val ?? "");
    if (/^[=+\-@]/.test(raw)) {
      raw = `'${raw}`;
    }
    const s = raw.replace(/"/g, '""');
    return `"${s}"`;
  }

  function mdCell(val) {
    return String(val ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  }

  function pushCsvSection(rows, title, headers, dataRows) {
    if (rows.length > 0) rows.push([]);
    rows.push([`=== ${title} ===`]);
    rows.push(headers);
    dataRows.forEach(r => rows.push(r));
  }

  function pushCategoryCsvSections(rows, cat, prefixName = false) {
    if (!cat || cat.count === 0) return;
    const prefix = prefixName ? `${cat.name.toLocaleUpperCase("tr-TR")} — ` : "";
    const hasContractor = cat.hasContractor !== false;
    const isSequential = Boolean(cat.isSequential);
    const entityLabel = hasContractor ? "Yüklenici" : "Yapan";
    const entityPlural = hasContractor ? "Yükleniciler" : "Yapanlar";
    const entityUpper = hasContractor ? "YÜKLENİCİ BAZLI ÖZET" : "YAPAN BAZLI ÖZET";

    if (isSequential) {
      pushCsvSection(
        rows,
        `${prefix}PROJE BAZLI DETAY`,
        ["Proje", entityLabel, "Birleşen Adlar", "Toplam Aşama", "Kayıtlı Onaylı", "Kayıttaki Aşamalar", "Son Durum", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
        cat.pairs.map(p => [
          p.project,
          p.contractor || "—",
          p.mergedFromNames.join(", "),
          p.stageCount,
          p.approvedRegisteredCount,
          p.stagesText,
          p.latestStatusLabel,
          p.firstDocDate,
          p.firstFileDate,
          p.latestDocDate,
          p.latestFileDate
        ])
      );

      pushCsvSection(
        rows,
        `${prefix}PROJE ÖZETLERİ`,
        ["Proje", `${entityLabel} Sayısı`, entityPlural, "Toplam Aşama", "Kayıtlı Onaylı", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
        cat.projects.map(p => [
          p.project,
          p.contractorCount,
          p.contractorSummary,
          p.itemCount,
          p.approvedRegisteredCount,
          p.firstDocDate,
          p.firstFileDate,
          p.latestDocDate,
          p.latestFileDate
        ])
      );

      pushCsvSection(
        rows,
        `${prefix}${entityUpper}`,
        [entityLabel, "Birleşen Adlar", "Proje Sayısı", "Projeler ve Aşama Sayısı", "Toplam Aşama", "Kayıtlı Onaylı", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
        cat.contractors.map(c => [
          c.contractor,
          c.mergedFromNames.join(", "),
          c.projectCount,
          c.projectSummary,
          c.itemCount,
          c.approvedRegisteredCount,
          c.firstDocDate,
          c.firstFileDate,
          c.latestDocDate,
          c.latestFileDate
        ])
      );
      return;
    }

    pushCsvSection(
      rows,
      `${prefix}PROJE BAZLI DETAY`,
      ["Proje", entityLabel, "Birleşen Adlar", "Konu / İş Kalemi", "Revizyon", "Durum", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
      cat.items.map(it => [
        it.project,
        it.contractor || "—",
        it.mergedFromNames.join(", "),
        it.subject,
        it.revsText,
        it.statusLabel,
        it.firstDocDate,
        it.firstFileDate,
        it.latestDocDate,
        it.latestFileDate
      ])
    );

    pushCsvSection(
      rows,
      `${prefix}PROJE ÖZETLERİ`,
      ["Proje", `${entityLabel} Sayısı`, entityPlural, "Toplam Evrak", "Durum Dağılımı", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
      cat.projects.map(p => [
        p.project,
        p.contractorCount,
        p.contractorSummary,
        p.itemCount,
        p.statusSummary,
        p.firstDocDate,
        p.firstFileDate,
        p.latestDocDate,
        p.latestFileDate
      ])
    );

    pushCsvSection(
      rows,
      `${prefix}${entityUpper}`,
      [entityLabel, "Birleşen Adlar", "Proje Sayısı", "Projeler ve Evrak Sayısı", "Toplam Evrak", "Durum Dağılımı", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
      cat.contractors.map(c => [
        c.contractor,
        c.mergedFromNames.join(", "),
        c.projectCount,
        c.projectSummary,
        c.itemCount,
        c.statusSummary,
        c.firstDocDate,
        c.firstFileDate,
        c.latestDocDate,
        c.latestFileDate
      ])
    );
  }

  function pushHakedisCsvSections(rows, report) {
    if (report.pairs.length > 0) {
      pushCsvSection(
        rows,
        "PROJE BAZLI HAKEDİŞ DETAYI",
        ["Proje", "Yüklenici", "Birleşen Adlar", "En Son Hkd No", "Kayıtlı Onaylı Hkd", "Kayıttaki Seri", "Eksik Hkd No", "Son Durum", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
        report.pairs.map(p => [
          p.project,
          p.contractor,
          p.mergedFromNames.join(", "),
          p.maxHkdNo || "",
          p.approvedRegisteredHkdCount,
          p.seriesText,
          p.missingRangeText,
          p.latestStatusLabel,
          p.firstDocDate,
          p.firstFileDate,
          p.latestDocDate,
          p.latestFileDate
        ])
      );
    }

    if (report.projects.length > 0) {
      pushCsvSection(
        rows,
        "PROJE ÖZETLERİ",
        ["Proje", "Yüklenici Sayısı", "Yükleniciler", "Toplam Hakediş", "Kayıtlı Onaylı Hkd", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
        report.projects.map(p => [
          p.project,
          p.contractorCount,
          p.contractorSummary,
          p.cumulativeMaxHkd,
          p.approvedRegisteredHkdCount,
          p.firstDocDate,
          p.firstFileDate,
          p.latestDocDate,
          p.latestFileDate
        ])
      );
    }

    if (report.contractors.length > 0) {
      pushCsvSection(
        rows,
        "YÜKLENİCİ BAZLI ÖZET",
        ["Yüklenici", "Birleşen Adlar", "Proje Sayısı", "Projeler ve Son Hkd", "Toplam Hakediş", "Kayıtlı Onaylı Hkd", "Başlangıç Evrak Tarihi", "Başlangıç Dosya Tarihi", "Son Evrak Tarihi", "Son Dosya Tarihi"],
        report.contractors.map(c => [
          c.contractor,
          c.mergedFromNames.join(", "),
          c.projectCount,
          c.projectSummary,
          c.cumulativeMaxHkd,
          c.approvedRegisteredHkdCount,
          c.firstDocDate,
          c.firstFileDate,
          c.latestDocDate,
          c.latestFileDate
        ])
      );
    }
  }

  function buildCsv(report, sourceName = "", activeCategoryId = "all") {
    const s = report.summary;
    const rows = [];
    const activeCat = report.categoryReports.find(c => c.id === activeCategoryId) || null;
    const summaryRows = [["Kaynak", sourceName || "—"]];
    if (report.dateFilter?.label) summaryRows.push(["Dönem", report.dateFilter.label]);
    if (report.activeFilterLabel) summaryRows.push(["Aktif Filtre", report.activeFilterLabel]);

    if (activeCategoryId === "hakedis") {
      summaryRows.push(
        ["Sekme", "Hakedişler"],
        ["Proje Sayısı", s.projectCount],
        ["Proje–Yüklenici", s.pairCount],
        ["Yüklenici Sayısı", s.contractorCount],
        ["Toplam Hakediş", s.cumulativeMaxHkd],
        ["Kayıtlı Onaylı Hakediş", s.approvedRegisteredHkdCount],
        ["Hakediş Dosya Sayısı", s.hakedisFileCount]
      );
      pushCsvSection(rows, "GENEL ÖZET — HAKEDİŞLER", ["Gösterge", "Değer"], summaryRows);
      pushHakedisCsvSections(rows, report);
    } else if (activeCat) {
      const entityLabel = activeCat.hasContractor !== false ? "Yüklenici" : "Yapan";
      summaryRows.push(
        ["Sekme", activeCat.name],
        ["İzleme Modu", activeCat.isSequential ? "Sıralı Süreç" : "Tekil Evrak"],
        ["Proje Sayısı", activeCat.projectCount],
        [`Proje–${entityLabel}`, activeCat.pairCount],
        [`${entityLabel} Sayısı`, activeCat.contractorCount],
        [activeCat.isSequential ? `Toplam Aşama` : `Toplam ${activeCat.name}`, activeCat.itemCount],
        ["Durum Dağılımı", activeCat.statusSummary],
        ["Kayıtlı Onaylı", activeCat.approvedRegisteredItemCount],
        ["Toplam Dosya Kaydı", `${activeCat.approvedRegisteredFileCount} / ${activeCat.count}`]
      );
      pushCsvSection(rows, `GENEL ÖZET — ${activeCat.name.toLocaleUpperCase("tr-TR")}`, ["Gösterge", "Değer"], summaryRows);
      pushCategoryCsvSections(rows, activeCat, false);
    } else if (activeCategoryId === "nonstandard") {
      summaryRows.push(
        ["Sekme", "Standart Dışı Kayıtlar"],
        ["Standart Dışı Kayıt", s.nonStandardCount]
      );
      pushCsvSection(rows, "GENEL ÖZET — STANDART DIŞI", ["Gösterge", "Değer"], summaryRows);
      if (report.nonStandardRecords.length > 0) {
        pushCsvSection(
          rows,
          "STANDART DIŞI KAYITLAR",
          ["Kayıt Adı", "Uzantı", "Standart Dışı Nedeni", "Evrak Tarihi", "Dosya Tarihi", "Eklenme Tarihi"],
          report.nonStandardRecords.map(r => [
            r.fileName,
            r.ext,
            r.unparsedReason,
            r.docDate,
            r.fileDate,
            r.addedAt
          ])
        );
      }
    } else {
      summaryRows.push(
        ["Sekme", "Tümü"],
        ["Proje Sayısı", s.projectCount],
        ["Proje–Yüklenici", s.pairCount],
        ["Yüklenici Sayısı", s.contractorCount],
        ["Toplam Hakediş", s.cumulativeMaxHkd],
        ["Kayıtlı Onaylı Hakediş", s.approvedRegisteredHkdCount],
        ["Hakediş Kaydı", s.hakedisFileCount]
      );
      report.categoryReports.forEach(cat => {
        if (cat.count > 0) summaryRows.push([`${cat.name} Kaydı`, cat.count]);
      });
      if (s.nonStandardCount > 0) summaryRows.push(["Standart Dışı Kayıt", s.nonStandardCount]);
      summaryRows.push(["Toplam Kayıt", s.totalFiles]);

      pushCsvSection(rows, "GENEL ÖZET", ["Gösterge", "Değer"], summaryRows);
      pushHakedisCsvSections(rows, report);
      report.categoryReports.forEach(cat => {
        pushCategoryCsvSections(rows, cat, true);
      });
      if (report.nonStandardRecords.length > 0) {
        pushCsvSection(
          rows,
          "STANDART DIŞI KAYITLAR",
          ["Kayıt Adı", "Uzantı", "Standart Dışı Nedeni", "Evrak Tarihi", "Dosya Tarihi", "Eklenme Tarihi"],
          report.nonStandardRecords.map(r => [
            r.fileName,
            r.ext,
            r.unparsedReason,
            r.docDate,
            r.fileDate,
            r.addedAt
          ])
        );
      }
    }

    const csvBody = rows.map(row => row.map(csvCell).join(";")).join("\r\n");
    return "\uFEFF" + csvBody;
  }

  function pushCategoryMdSections(lines, cat, secCounter, includeCategoryPrefix = false) {
    if (!cat || cat.count === 0) return secCounter;
    const prefix = includeCategoryPrefix ? `${mdCell(cat.name)} — ` : "";
    const hasContractor = cat.hasContractor !== false;
    const isSequential = Boolean(cat.isSequential);
    const entityLabel = hasContractor ? "Yüklenici" : "Yapan";
    const entityPlural = hasContractor ? "Yükleniciler" : "Yapanlar";
    const entityTitle = hasContractor ? "Yüklenici Bazlı Özet" : "Yapan Bazlı Özet";

    if (isSequential) {
      lines.push("");
      lines.push(`## ${secCounter++}. ${prefix}Proje Bazlı Detay`);
      lines.push("");
      lines.push(`| Proje | ${entityLabel} | Toplam Aşama | Kayıtlı Onaylı | Kayıttaki Aşamalar | Son Durum | Başlangıç Tarihi | Son İşlem Tarihi |`);
      lines.push("| :--- | :--- | :---: | :---: | :--- | :--- | :--- | :--- |");
      cat.pairs.forEach(p => {
        const mergedNote = p.mergedFromNames.length ? ` *(${p.mergedFromNames.join(", ")} dahil)*` : "";
        const startStr = p.firstDocDate || p.firstFileDateShort || "—";
        const endStr = p.latestDocDate || p.latestFileDateShort || "—";
        const entityText = p.contractor ? `${mdCell(p.contractor)}${mdCell(mergedNote)}` : "—";
        lines.push(`| ${mdCell(p.project)} | ${entityText} | ${p.stageCount} | ${p.approvedRegisteredCount} | ${mdCell(p.stagesText)} | ${mdCell(p.latestStatusLabel)} | ${startStr} | ${endStr} |`);
      });

      lines.push("");
      lines.push(`## ${secCounter++}. ${prefix}Proje Özetleri`);
      lines.push("");
      lines.push(`| Proje | ${entityLabel} Sayısı | ${entityPlural} | Toplam Aşama | Kayıtlı Onaylı | Başlangıç Tarihi | Son İşlem Tarihi |`);
      lines.push("| :--- | :---: | :--- | :---: | :---: | :--- | :--- |");
      cat.projects.forEach(p => {
        const startStr = p.firstDocDate || p.firstFileDateShort || "—";
        const endStr = p.latestDocDate || p.latestFileDateShort || "—";
        lines.push(`| ${mdCell(p.project)} | ${p.contractorCount} | ${mdCell(p.contractorSummary)} | ${p.itemCount} | ${p.approvedRegisteredCount} | ${startStr} | ${endStr} |`);
      });

      lines.push("");
      lines.push(`## ${secCounter++}. ${prefix}${entityTitle}`);
      lines.push("");
      lines.push(`| ${entityLabel} | Proje Sayısı | Çalıştığı Projeler | Toplam Aşama | Kayıtlı Onaylı | Başlangıç Tarihi | Son İşlem Tarihi |`);
      lines.push("| :--- | :---: | :--- | :---: | :---: | :--- | :--- |");
      cat.contractors.forEach(c => {
        const startStr = c.firstDocDate || c.firstFileDateShort || "—";
        const endStr = c.latestDocDate || c.latestFileDateShort || "—";
        lines.push(`| ${mdCell(c.contractor)} | ${c.projectCount} | ${mdCell(c.projectSummary)} | ${c.itemCount} | ${c.approvedRegisteredCount} | ${startStr} | ${endStr} |`);
      });

      return secCounter;
    }

    lines.push("");
    lines.push(`## ${secCounter++}. ${prefix}Proje Bazlı Detay`);
    lines.push("");
    lines.push(`| Proje | ${entityLabel} | Konu / İş Kalemi | Revizyon | Durum | Başlangıç Tarihi | Son İşlem Tarihi |`);
    lines.push("| :--- | :--- | :--- | :---: | :--- | :--- | :--- |");
    cat.items.forEach(it => {
      const mergedNote = it.mergedFromNames.length ? ` *(${it.mergedFromNames.join(", ")} dahil)*` : "";
      const startStr = it.firstDocDate || it.firstFileDateShort || "—";
      const endStr = it.latestDocDate || it.latestFileDateShort || "—";
      const entityText = it.contractor ? `${mdCell(it.contractor)}${mdCell(mergedNote)}` : "—";
      lines.push(`| ${mdCell(it.project)} | ${entityText} | ${mdCell(it.subject)} | ${mdCell(it.revsText)} | ${mdCell(it.statusLabel)} | ${startStr} | ${endStr} |`);
    });

    lines.push("");
    lines.push(`## ${secCounter++}. ${prefix}Proje Özetleri`);
    lines.push("");
    lines.push(`| Proje | ${entityLabel} Sayısı | ${entityPlural} | Toplam Evrak | Durum Dağılımı | Başlangıç Tarihi | Son İşlem Tarihi |`);
    lines.push("| :--- | :---: | :--- | :---: | :--- | :--- | :--- |");
    cat.projects.forEach(p => {
      const startStr = p.firstDocDate || p.firstFileDateShort || "—";
      const endStr = p.latestDocDate || p.latestFileDateShort || "—";
      lines.push(`| ${mdCell(p.project)} | ${p.contractorCount} | ${mdCell(p.contractorSummary)} | ${p.itemCount} | ${mdCell(p.statusSummary)} | ${startStr} | ${endStr} |`);
    });

    lines.push("");
    lines.push(`## ${secCounter++}. ${prefix}${entityTitle}`);
    lines.push("");
    lines.push(`| ${entityLabel} | Proje Sayısı | Çalıştığı Projeler | Toplam Evrak | Durum Dağılımı | Başlangıç Tarihi | Son İşlem Tarihi |`);
    lines.push("| :--- | :---: | :--- | :---: | :--- | :--- | :--- |");
    cat.contractors.forEach(c => {
      const startStr = c.firstDocDate || c.firstFileDateShort || "—";
      const endStr = c.latestDocDate || c.latestFileDateShort || "—";
      lines.push(`| ${mdCell(c.contractor)} | ${c.projectCount} | ${mdCell(c.projectSummary)} | ${c.itemCount} | ${mdCell(c.statusSummary)} | ${startStr} | ${endStr} |`);
    });

    return secCounter;
  }

  function pushHakedisMdSections(lines, report, secCounter) {
    if (report.pairs.length === 0) return secCounter;

    lines.push("");
    lines.push(`## ${secCounter++}. Proje Bazlı Hakediş Detayı`);
    lines.push("");
    lines.push("| Proje | Yüklenici | En Son Hkd No | Kayıtlı Onaylı Hkd | Kayıttaki Seri | Eksik Seri | Son Durum | Başlangıç Tarihi | Son İşlem Tarihi |");
    lines.push("| :--- | :--- | :---: | :---: | :--- | :--- | :--- | :--- | :--- |");
    report.pairs.forEach(p => {
      const mergedNote = p.mergedFromNames.length ? ` *(${p.mergedFromNames.join(", ")} dahil)*` : "";
      const startStr = p.firstDocDate || p.firstFileDateShort || "—";
      const endStr = p.latestDocDate || p.latestFileDateShort || "—";
      lines.push(`| ${mdCell(p.project)} | ${mdCell(p.contractor)}${mdCell(mergedNote)} | ${p.maxHkdLabel} | ${p.approvedRegisteredHkdCount} | ${mdCell(p.seriesText || "—")} | ${mdCell(p.missingRangeText || "Tam")} | ${mdCell(p.latestStatusLabel)} | ${startStr} | ${endStr} |`);
    });

    lines.push("");
    lines.push(`## ${secCounter++}. Proje Özetleri`);
    lines.push("");
    lines.push("| Proje | Yüklenici Sayısı | Yükleniciler | Toplam Hakediş | Kayıtlı Onaylı Hkd | Başlangıç Tarihi | Son İşlem Tarihi |");
    lines.push("| :--- | :---: | :--- | :---: | :---: | :--- | :--- |");
    report.projects.forEach(p => {
      const startStr = p.firstDocDate || p.firstFileDateShort || "—";
      const endStr = p.latestDocDate || p.latestFileDateShort || "—";
      lines.push(`| ${mdCell(p.project)} | ${p.contractorCount} | ${mdCell(p.contractors.join(", "))} | ${p.cumulativeMaxHkd} | ${p.approvedRegisteredHkdCount} | ${startStr} | ${endStr} |`);
    });

    lines.push("");
    lines.push(`## ${secCounter++}. Yüklenici Bazlı Özet`);
    lines.push("");
    lines.push("| Yüklenici | Proje Sayısı | Çalıştığı Projeler | Toplam Hakediş | Kayıtlı Onaylı Hkd | Başlangıç Tarihi | Son İşlem Tarihi |");
    lines.push("| :--- | :---: | :--- | :---: | :---: | :--- | :--- |");
    report.contractors.forEach(c => {
      const startStr = c.firstDocDate || c.firstFileDateShort || "—";
      const endStr = c.latestDocDate || c.latestFileDateShort || "—";
      lines.push(`| ${mdCell(c.contractor)} | ${c.projectCount} | ${mdCell(c.projectSummary)} | ${c.cumulativeMaxHkd} | ${c.approvedRegisteredHkdCount} | ${startStr} | ${endStr} |`);
    });

    return secCounter;
  }

  function buildMarkdown(report, sourceName = "", activeCategoryId = "all") {
    const s = report.summary;
    const activeCat = report.categoryReports.find(c => c.id === activeCategoryId) || null;
    const lines = [];
    const tabTitle = activeCategoryId === "hakedis"
      ? "Hakedişler"
      : activeCat
        ? activeCat.name
        : activeCategoryId === "nonstandard"
          ? "Standart Dışı Kayıtlar"
          : "Tümü";

    lines.push(`# Raporlar — ${mdCell(tabTitle)}${sourceName ? ` (${mdCell(sourceName)})` : ""}`);
    lines.push("");
    lines.push("## 1. Genel Özet");
    lines.push("");
    lines.push("| Gösterge | Değer |");
    lines.push("| :--- | ---: |");
    if (report.dateFilter?.label) {
      lines.push(`| Dönem | ${mdCell(report.dateFilter.label)} |`);
    }
    if (report.activeFilterLabel) {
      lines.push(`| Aktif Filtre | ${mdCell(report.activeFilterLabel)} |`);
    }

    let secNo = 2;

    if (activeCategoryId === "hakedis") {
      lines.push(`| Proje Sayısı | ${s.projectCount} |`);
      lines.push(`| Proje–Yüklenici | ${s.pairCount} |`);
      lines.push(`| Yüklenici Sayısı | ${s.contractorCount} |`);
      lines.push(`| Toplam Hakediş | ${s.cumulativeMaxHkd} |`);
      lines.push(`| Kayıtlı Onaylı Hakediş | ${s.approvedRegisteredHkdCount} |`);
      lines.push(`| Hakediş Kaydı | ${s.hakedisFileCount} |`);
      secNo = pushHakedisMdSections(lines, report, secNo);
    } else if (activeCat) {
      const entityLabel = activeCat.hasContractor !== false ? "Yüklenici" : "Yapan";
      lines.push(`| Proje Sayısı | ${activeCat.projectCount} |`);
      lines.push(`| İzleme Modu | ${activeCat.isSequential ? "Sıralı Süreç" : "Tekil Evrak"} |`);
      lines.push(`| Proje–${entityLabel} | ${activeCat.pairCount} |`);
      lines.push(`| ${entityLabel} Sayısı | ${activeCat.contractorCount} |`);
      lines.push(`| ${activeCat.isSequential ? "Toplam Aşama" : `Toplam ${mdCell(activeCat.name)}`} | ${activeCat.itemCount} |`);
      lines.push(`| Durum Dağılımı | ${mdCell(activeCat.statusSummary)} |`);
      lines.push(`| Kayıtlı Onaylı | ${activeCat.approvedRegisteredItemCount} |`);
      lines.push(`| Toplam Dosya Kaydı | ${activeCat.approvedRegisteredFileCount} / ${activeCat.count} |`);
      secNo = pushCategoryMdSections(lines, activeCat, secNo, false);
    } else if (activeCategoryId === "nonstandard") {
      lines.push(`| Standart Dışı Kayıt | ${s.nonStandardCount} |`);
      if (report.nonStandardRecords.length > 0) {
        lines.push("");
        lines.push(`## ${secNo}. Standart Dışı Kayıtlar`);
        lines.push("");
        lines.push("| Kayıt Adı | Uzantı | Tespit Edilen Sorun | Dosya Tarihi |");
        lines.push("| :--- | :---: | :--- | :--- |");
        report.nonStandardRecords.forEach(r => {
          lines.push(`| ${mdCell(r.fileName)} | ${mdCell(r.ext || "—")} | ${mdCell(r.unparsedReason)} | ${r.fileDate || "—"} |`);
        });
      }
    } else {
      lines.push(`| Proje Sayısı | ${s.projectCount} |`);
      lines.push(`| Proje–Yüklenici | ${s.pairCount} |`);
      lines.push(`| Yüklenici Sayısı | ${s.contractorCount} |`);
      lines.push(`| Toplam Hakediş | ${s.cumulativeMaxHkd} |`);
      lines.push(`| Kayıtlı Onaylı Hakediş | ${s.approvedRegisteredHkdCount} |`);
      lines.push(`| Hakediş Kaydı | ${s.hakedisFileCount} |`);
      report.categoryReports.forEach(cat => {
        if (cat.count > 0) lines.push(`| ${mdCell(cat.name)} Kaydı | ${cat.count} |`);
      });
      if (s.nonStandardCount > 0) {
        lines.push(`| Standart Dışı Kayıt | ${s.nonStandardCount} |`);
      }
      lines.push(`| Toplam Kayıt | ${s.totalFiles} |`);

      secNo = pushHakedisMdSections(lines, report, secNo);
      report.categoryReports.forEach(cat => {
        secNo = pushCategoryMdSections(lines, cat, secNo, true);
      });
      if (report.nonStandardRecords.length > 0) {
        lines.push("");
        lines.push(`## ${secNo}. Standart Dışı Kayıtlar`);
        lines.push("");
        lines.push("| Kayıt Adı | Uzantı | Tespit Edilen Sorun | Dosya Tarihi |");
        lines.push("| :--- | :---: | :--- | :--- |");
        report.nonStandardRecords.forEach(r => {
          lines.push(`| ${mdCell(r.fileName)} | ${mdCell(r.ext || "—")} | ${mdCell(r.unparsedReason)} | ${r.fileDate || "—"} |`);
        });
      }
    }

    return lines.join("\n");
  }

  return {
    DEFAULT_DOC_CATEGORIES,
    DEFAULT_SETTINGS,
    cloneSettings,
    normalizeDocCategories,
    normTR,
    normAscii,
    extractRecordsFromPayload,
    parseRecord,
    computeDateRange,
    buildReport,
    buildCsv,
    buildMarkdown
  };
});
