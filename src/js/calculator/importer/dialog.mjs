/* importer/dialog.mjs — Panel import dialog & OCR cropper. */

import { clamp } from "../engine/math.mjs";
import { PCT_KEYS } from "../state/field-specs.mjs";
import { bindTablistKeys, el, fmtNum, mkBtn } from "../ui/dom.mjs";
import {
  ALLOWED_IMAGE_MIMES,
  FIELD_SPECS,
  MAX_CANVAS_EDGE,
  MAX_CANVAS_PIXELS,
  MAX_IMAGE_BYTES,
  MAX_PASTE_CHARS,
  MAX_PREVIEW_DIM,
  MAX_SAMPLE_HEIGHT,
  MAX_SAMPLE_WIDTH,
  MIN_CROP_HEIGHT,
  MIN_CROP_WIDTH,
  buildImportMeta,
  interpretRows,
  parsePanelText,
  readPanel,
} from "./index.mjs";

// Lazy OCR reference state
let ocrRefData = null;
let ocrRefPromise = null;
let ocrRefFailed = false;
let currentHost = null;

const importDlg = {
  dialogEl: null,
  mountedRoot: null,
  sessionId: 0,
  lastTriggerEl: null,
  activeTab: "paste",
  activeSource: "paste",
  targetAtOpen: null,
  dmgType: "auto",
  rawText: "",
  parseTimer: null,
  parseRes: null,
  rowStates: new Map(),
  rowStatesBySource: { paste: new Map(), ocr: new Map() },
  ocrTheme: "auto",
  ocrStatus: "",
  ocrError: "",
  ocrHint: "",
  ocrBatches: [],
  activeBatchIdx: 0,
  pendingFiles: null,
  previewCanvas: null,
  cropCanvas: null,
  cropRect: null,
  dragStart: null,
  dragOriginCrop: null,
  refs: null,
};

function mkInput(id, name, type, cls, aria) {
  const inp = document.createElement("input");
  inp.id = id;
  inp.name = name;
  inp.type = type;
  inp.className = cls;
  if (aria) inp.setAttribute("aria-label", aria);
  return inp;
}

function getOcrRefHref() {
  return typeof currentHost?.ocrRefHref === "string" ? currentHost.ocrRefHref : "";
}

function loadOcrRefScript() {
  const href = getOcrRefHref();
  if (!href) return Promise.resolve(null);
  if (ocrRefData) return Promise.resolve(ocrRefData);
  if (ocrRefPromise) return ocrRefPromise;
  ocrRefFailed = false;
  ocrRefPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = href;
    s.async = true;
    s.addEventListener("load", () => {
      const payload = window.__LAOLUO_CALC_OCR_REF__ || null;
      try {
        delete window.__LAOLUO_CALC_OCR_REF__;
      } catch {
        window.__LAOLUO_CALC_OCR_REF__ = undefined;
      }
      if (!payload) {
        s.parentNode?.removeChild(s);
        ocrRefPromise = null;
        ocrRefFailed = true;
        reject(new Error("识别字模加载为空"));
        return;
      }
      ocrRefData = payload;
      resolve(payload);
    });
    s.addEventListener("error", () => {
      s.parentNode?.removeChild(s);
      ocrRefPromise = null;
      ocrRefFailed = true;
      reject(new Error("识别字模文件加载失败"));
    });
    document.head.appendChild(s);
  });
  return ocrRefPromise;
}

function drawScaledToCanvas(source, srcW, srcH, maxDim) {
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const dw = Math.max(1, Math.round(srcW * scale));
  const dh = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const c = canvas.getContext("2d");
  c.drawImage(source, 0, 0, dw, dh);
  return canvas;
}

async function decodeImageFileToCanvas(file) {
  const name = String(file?.name || "");
  const mime = String(file?.type || "").toLowerCase();
  if (mime === "image/heic" || mime === "image/heif" || /\.hei[cf]$/i.test(name)) {
    throw new Error("暂不支持 HEIC/HEIF 格式，请先导出或另存为 JPG/PNG 再试。");
  }
  const extOk = !mime && /\.(?:png|jpe?g|webp|bmp|avif)$/i.test(name);
  if (!file || (!ALLOWED_IMAGE_MIMES.includes(mime) && !extOk)) {
    throw new Error("请选 PNG、JPG、WebP、BMP 或 AVIF 格式的截图。");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("图片超过 25 MB 上限，请先裁剪或压缩后再导入。");
  }

  if (typeof window.createImageBitmap === "function") {
    const overMsg = "图片分辨率过大，请先裁剪到游戏面板区域后再试。";
    try {
      let bmp = await window.createImageBitmap(file);
      if (bmp.width * bmp.height > MAX_CANVAS_PIXELS || Math.max(bmp.width, bmp.height) > MAX_CANVAS_EDGE) {
        const isWide = bmp.width >= bmp.height;
        bmp.close?.();
        try {
          bmp = await window.createImageBitmap(
            file,
            isWide
              ? { resizeWidth: MAX_PREVIEW_DIM, resizeQuality: "high" }
              : { resizeHeight: MAX_PREVIEW_DIM, resizeQuality: "high" },
          );
        } catch {
          throw new Error(overMsg);
        }
        if (bmp.width * bmp.height > MAX_CANVAS_PIXELS || Math.max(bmp.width, bmp.height) > MAX_CANVAS_EDGE) {
          bmp.close?.();
          throw new Error(overMsg);
        }
      }
      const canvas = drawScaledToCanvas(bmp, bmp.width, bmp.height, MAX_PREVIEW_DIM);
      bmp.close?.();
      return canvas;
    } catch (err) {
      if (err && /分辨率过大|裁剪/.test(err.message)) throw err;
    }
  }

  // CSP-safe Data URL fallback
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("读取图片失败，请重新选择。"));
    reader.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("无法解析该图片文件。"));
    im.src = dataUrl;
  });
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (nw * nh > MAX_CANVAS_PIXELS || Math.max(nw, nh) > MAX_CANVAS_EDGE) {
    throw new Error("图片分辨率过大，请先裁剪到游戏面板区域后再试。");
  }
  return drawScaledToCanvas(img, nw, nh, MAX_PREVIEW_DIM);
}

function validateImportValue(key, rawText) {
  const spec = FIELD_SPECS[key];
  const trimmed = String(rawText ?? "").trim();
  if (!trimmed) return { valid: false, msg: "数值不能为空" };
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return { valid: false, msg: "须为有效数字" };
  const min = spec ? spec.min : key === "skillLv" ? 1 : 0;
  const max = spec ? spec.max : 9999999;
  if (spec?.integer && !Number.isInteger(n)) return { valid: false, msg: "须为整数" };
  if (n < min || n > max) return { valid: false, msg: `范围 ${min}–${max}` };
  return { valid: true, value: n };
}

function setImportParseResult(res, source, { preserveEdits = false } = {}) {
  const srcKey = source === "ocr" ? "ocr" : "paste";
  const prevMap = preserveEdits ? importDlg.rowStatesBySource[srcKey] : new Map();
  const nextMap = new Map();
  (res?.items || []).forEach((it) => {
    const prev = prevMap.get(it.key);
    if (prev && prev.dirty) {
      nextMap.set(it.key, prev);
    } else {
      nextMap.set(it.key, {
        checked: Boolean(it.checked),
        valueText: String(it.value),
        dirty: false,
      });
    }
  });
  importDlg.activeSource = srcKey;
  importDlg.parseRes = res;
  importDlg.rowStatesBySource[srcKey] = nextMap;
  importDlg.rowStates = nextMap;
  renderImportDialogReview();
}

function runPasteParse() {
  if (!importDlg.targetAtOpen) return;
  const res = parsePanelText(importDlg.rawText, {
    target: importDlg.targetAtOpen.importerTarget,
    dmgType: importDlg.dmgType,
    currentStats: importDlg.targetAtOpen.currentStats,
  });
  setImportParseResult(res, "paste", { preserveEdits: true });
  updateImportDmgTypePill(res);
}

function updateImportDmgTypePill(res) {
  const refs = importDlg.refs;
  if (!refs?.dmgPillWrap) return;
  const show =
    importDlg.dmgType !== "auto" ||
    (res?.items || []).some((it) => it.candidates && it.candidates.length > 1) ||
    /(物理|魔法)(?:攻击|破防|防御|忽视)/.test(importDlg.rawText);
  refs.dmgPillWrap.hidden = !show;
  refs.dmgBtns.forEach((b) => {
    b.classList.toggle("is-active", b.dataset.dmg === importDlg.dmgType);
  });
}

function renderImportCropOverlay() {
  const refs = importDlg.refs;
  const src = importDlg.previewCanvas;
  if (!refs?.ocrCanvas || !src) return;
  const cvs = refs.ocrCanvas;
  cvs.width = src.width;
  cvs.height = src.height;
  const c = cvs.getContext("2d");
  c.drawImage(src, 0, 0);
  const r = importDlg.cropRect;
  if (r && r.w > 0 && r.h > 0 && (r.x > 0 || r.y > 0 || r.w < src.width || r.h < src.height)) {
    c.fillStyle = "rgba(7, 8, 12, 0.55)";
    c.fillRect(0, 0, src.width, r.y);
    c.fillRect(0, r.y + r.h, src.width, src.height - r.y - r.h);
    c.fillRect(0, r.y, r.x, r.h);
    c.fillRect(r.x + r.w, r.y, src.width - r.x - r.w, r.h);
    c.strokeStyle = "#38c996";
    c.lineWidth = Math.max(2, Math.round(Math.max(src.width, src.height) / 400));
    c.strokeRect(r.x, r.y, r.w, r.h);
  }
}

function syncActiveOcrBatch() {
  const batches = importDlg.ocrBatches;
  if (!batches.length) {
    importDlg.activeBatchIdx = 0;
    importDlg.previewCanvas = null;
    importDlg.cropRect = null;
    importDlg.cropCanvas = null;
    return null;
  }
  importDlg.activeBatchIdx = clamp(importDlg.activeBatchIdx, 0, batches.length - 1);
  const b = batches[importDlg.activeBatchIdx];
  importDlg.previewCanvas = b.previewCanvas;
  importDlg.cropRect = b.cropRect;
  importDlg.cropCanvas = b.cropCanvas;
  return b;
}

function rebuildOcrMergedResult() {
  if (!importDlg.targetAtOpen) return;
  const allRows = importDlg.ocrBatches.flatMap((b, idx) => {
    const batchLabel = `图 ${idx + 1}`;
    return (b.rows || []).map((row) => ({ ...row, batchIndex: idx, batchLabel }));
  });
  const res = interpretRows(allRows, {
    target: importDlg.targetAtOpen.importerTarget,
    dmgType: importDlg.dmgType,
    currentStats: importDlg.targetAtOpen.currentStats,
  });
  setImportParseResult(res, "ocr", { preserveEdits: true });
}

function scanOcrBatch(batch) {
  if (!ocrRefData || !batch?.previewCanvas || !importDlg.targetAtOpen) return false;
  const src = batch.previewCanvas;
  const r = batch.cropRect || { x: 0, y: 0, w: src.width, h: src.height };
  if (r.w < MIN_CROP_WIDTH || r.h < MIN_CROP_HEIGHT) {
    importDlg.ocrStatus = "error";
    importDlg.ocrError = `选区太小（至少 ${MIN_CROP_WIDTH}×${MIN_CROP_HEIGHT} 像素），请框选更完整的面板区域。`;
    return false;
  }
  const scale = Math.min(1, MAX_SAMPLE_WIDTH / r.w, MAX_SAMPLE_HEIGHT / r.h);
  const dw = Math.max(1, Math.round(r.w * scale));
  const dh = Math.max(1, Math.round(r.h * scale));
  const cropCvs = document.createElement("canvas");
  cropCvs.width = dw;
  cropCvs.height = dh;
  const c = cropCvs.getContext("2d");
  c.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, dw, dh);
  batch.cropCanvas = cropCvs;

  const imageData = c.getImageData(0, 0, dw, dh);
  const rows = readPanel(imageData, ocrRefData, {
    target: importDlg.targetAtOpen.importerTarget,
    theme: importDlg.ocrTheme,
  });
  batch.rows = rows.map((row) => ({ ...row, ocrCanvas: cropCvs }));
  return true;
}

function runOcrOnCurrentCrop() {
  const active = syncActiveOcrBatch();
  if (!active) return;
  active.cropRect = importDlg.cropRect || active.cropRect;
  if (!scanOcrBatch(active)) {
    renderImportOcrSection();
    return;
  }
  importDlg.cropCanvas = active.cropCanvas;
  importDlg.ocrStatus = "ready";
  importDlg.ocrError = "";
  renderImportOcrSection();
  rebuildOcrMergedResult();
}

function reRunAllOcrBatches() {
  if (!importDlg.ocrBatches.length) return;
  let okAny = false;
  for (const batch of importDlg.ocrBatches) {
    if (scanOcrBatch(batch)) okAny = true;
  }
  syncActiveOcrBatch();
  if (okAny) {
    importDlg.ocrStatus = "ready";
    importDlg.ocrError = "";
  }
  renderImportOcrSection();
  rebuildOcrMergedResult();
}

function setOcrView(status, error = "", hint = "") {
  importDlg.ocrStatus = status;
  importDlg.ocrError = error;
  importDlg.ocrHint = hint;
}

function resetOcrCanvasRefs() {
  importDlg.ocrBatches = [];
  importDlg.activeBatchIdx = 0;
  importDlg.pendingFiles = null;
  importDlg.previewCanvas = null;
  importDlg.cropCanvas = null;
  importDlg.cropRect = null;
  importDlg.dragStart = null;
  importDlg.dragOriginCrop = null;
}

async function handleOcrImageFiles(fileList) {
  if (!getOcrRefHref()) return;
  const files = Array.from(fileList || []).filter(Boolean);
  if (!files.length) return;
  const sid = importDlg.sessionId;
  const isStale = () => sid !== importDlg.sessionId || !importDlg.dialogEl?.open;
  importDlg.pendingFiles = null;
  setOcrView("loading");
  renderImportOcrSection();
  try {
    await loadOcrRefScript();
  } catch (err) {
    if (isStale()) return;
    importDlg.pendingFiles = files;
    setOcrView("error", err?.message || "截图识别失败，请改用「粘贴文字」。");
    if (importDlg.activeTab === "ocr") renderImportOcrSection();
    return;
  }
  if (isStale()) return;
  let added = 0;
  const failed = [];
  for (const file of files) {
    try {
      const canvas = await decodeImageFileToCanvas(file);
      if (isStale()) return;
      const batch = { previewCanvas: canvas, cropRect: { x: 0, y: 0, w: canvas.width, h: canvas.height }, cropCanvas: null, rows: [] };
      importDlg.ocrBatches.push(batch);
      scanOcrBatch(batch);
      importDlg.activeBatchIdx = importDlg.ocrBatches.length - 1;
      syncActiveOcrBatch();
      added += 1;
    } catch (err) {
      if (isStale()) return;
      failed.push(`${file.name || "截图"}：${err?.message || "读取失败"}`);
    }
  }
  if (isStale()) return;
  if (added > 0) setOcrView("ready", "", failed.length ? `部分截图未导入：${failed.join("；")}` : "");
  else if (importDlg.ocrBatches.length > 0) setOcrView("ready", "", failed.join("；"));
  else setOcrView("error", failed.join("；") || "截图识别失败，请改用「粘贴文字」。");
  if (importDlg.activeTab === "ocr") {
    renderImportOcrSection();
    if (added > 0) rebuildOcrMergedResult();
  }
}

function retryLoadOcrRef() {
  const queued = importDlg.pendingFiles;
  ocrRefFailed = false;
  importDlg.pendingFiles = null;
  if (queued?.length) return handleOcrImageFiles(queued);
  setOcrView("loading");
  renderImportOcrSection();
  const sid = importDlg.sessionId;
  return loadOcrRefScript().then(
    () => { if (sid === importDlg.sessionId && importDlg.dialogEl?.open) { setOcrView(""); renderImportOcrSection(); } },
    (err) => { if (sid === importDlg.sessionId && importDlg.dialogEl?.open) { setOcrView("error", err?.message || "识别字模文件加载失败"); renderImportOcrSection(); } },
  );
}

function clearOcrState() {
  resetOcrCanvasRefs();
  importDlg.parseRes = null;
  importDlg.rowStatesBySource.ocr = new Map();
  if (importDlg.activeSource === "ocr") importDlg.rowStates = importDlg.rowStatesBySource.ocr;
  setOcrView("");
}

function renderImportOcrSection() {
  const refs = importDlg.refs;
  if (!refs?.ocrPane) return;
  refs.ocrPane.replaceChildren();
  const ocrRefHref = getOcrRefHref();

  if (!ocrRefHref) {
    const box = el("div", "calc-import-phase1");
    box.appendChild(el("strong", "calc-import-phase1__title", "截图识别待启用"));
    box.appendChild(
      el("p", "calc-import-phase1__desc", "本地识别，不上传截图；字模校准中，请先用「粘贴文字」。"),
    );
    box.appendChild(mkBtn("btn-primary btn-primary--sm", "改用粘贴文字", () => switchImportTab("paste")));
    refs.ocrPane.appendChild(box);
    return;
  }

  const controls = el("div", "calc-import-ocr-bar");
  const hasBatches = importDlg.ocrBatches.length > 0;
  const fileLabel = el(
    "label",
    "btn-outline btn-outline--sm calc-import-file-btn",
    hasBatches
      ? (importDlg.ocrBatches.length === 1 ? "+ 追加第 2 张截图" : "+ 追加截图")
      : "选择截图（可一次选 2 张合并）",
  );
  const fileIn = mkInput("calc-import-file", "calcImportFile", "file", "calc-sr-only");
  fileIn.multiple = true;
  fileIn.accept = "image/png,image/jpeg,image/webp,image/bmp,image/avif";
  fileIn.addEventListener("change", () => {
    if (fileIn.files?.length) handleOcrImageFiles(fileIn.files);
    fileIn.value = "";
  });
  fileLabel.appendChild(fileIn);

  const themeSwitch = el("div", "calc-mini-switch");
  ["auto", "warm", "neutral"].forEach((id, i) => {
    const label = ["智能", "暖色", "中性色"][i];
    themeSwitch.appendChild(mkBtn(`calc-mini-btn${importDlg.ocrTheme === id ? " is-active" : ""}`, label, () => {
      if (importDlg.ocrTheme === id) return;
      importDlg.ocrTheme = id;
      if (importDlg.ocrBatches.length > 0 && ocrRefData) reRunAllOcrBatches();
      else renderImportOcrSection();
    }));
  });

  controls.append(fileLabel, themeSwitch);
  if (hasBatches) {
    const clearBtn = mkBtn("calc-action-btn calc-action-btn--sm", "清空截图", () => {
      importDlg.sessionId += 1;
      clearOcrState();
      renderImportOcrSection();
      renderImportDialogReview();
    });
    const resetCrop = mkBtn("calc-action-btn calc-action-btn--sm", "重置选区", () => {
      const p = importDlg.previewCanvas;
      if (!p) return;
      importDlg.cropRect = { x: 0, y: 0, w: p.width, h: p.height };
      runOcrOnCurrentCrop();
    });
    const rescanBtn = mkBtn("calc-action-btn calc-action-btn--sm calc-action-btn--accent", "重新识别", reRunAllOcrBatches);
    controls.append(resetCrop, rescanBtn, clearBtn);
  }
  refs.ocrPane.appendChild(controls);

  if (hasBatches) {
    const strip = el("div", "calc-import-batch-strip");
    importDlg.ocrBatches.forEach((b, idx) => {
      const active = idx === importDlg.activeBatchIdx;
      const pill = el("div", `calc-import-batch-pill${active ? " is-active" : ""}`);
      const selBtn = mkBtn("calc-import-batch-sel tabular-nums", `图 ${idx + 1} · ${(b.rows || []).length} 项`, () => {
        if (importDlg.activeBatchIdx === idx) return;
        importDlg.activeBatchIdx = idx;
        syncActiveOcrBatch();
        renderImportOcrSection();
      });
      selBtn.setAttribute("aria-pressed", String(active));
      const rmBtn = mkBtn("calc-import-batch-rm", "×", () => {
        importDlg.ocrBatches.splice(idx, 1);
        if (!importDlg.ocrBatches.length) {
          clearOcrState();
          renderImportOcrSection();
          renderImportDialogReview();
          return;
        }
        if (idx < importDlg.activeBatchIdx) importDlg.activeBatchIdx -= 1;
        syncActiveOcrBatch();
        renderImportOcrSection();
        rebuildOcrMergedResult();
      });
      rmBtn.setAttribute("aria-label", `移除图 ${idx + 1}`);
      pill.append(selBtn, rmBtn);
      strip.appendChild(pill);
    });
    refs.ocrPane.appendChild(strip);
  }

  if (importDlg.targetAtOpen?.mode === "heal") {
    refs.ocrPane.appendChild(
      el("p", "calc-import-hint", "提示：等级/神性与部分治疗专属项（治疗增强、治疗增幅、控制等）暂缺字模，建议改用「粘贴文字」或导入后手补。"),
    );
  }

  if (importDlg.ocrStatus === "loading") {
    refs.ocrPane.appendChild(el("p", "calc-import-hint", "正在本地加载字模并识别截图（不上传图片）…"));
  } else if (importDlg.ocrStatus === "error") {
    const errBox = el("div", "calc-import-warn");
    errBox.appendChild(el("span", "", importDlg.ocrError || "识别出错，请重试或改用粘贴文字。"));
    if (ocrRefFailed) {
      errBox.appendChild(mkBtn("btn-outline btn-outline--sm", "重试加载字模", retryLoadOcrRef));
    }
    const goPaste = mkBtn("calc-link-btn", "改用粘贴文字", () => switchImportTab("paste"));
    errBox.appendChild(goPaste);
    refs.ocrPane.appendChild(errBox);
  } else if (importDlg.ocrHint) {
    refs.ocrPane.appendChild(el("p", "calc-import-hint", importDlg.ocrHint));
  }

  if (importDlg.previewCanvas) {
    const cvsWrap = el("div", "calc-import-crop-wrap");
    const cvs = document.createElement("canvas");
    cvs.className = "calc-import-crop-canvas";
    cvs.setAttribute("aria-label", "拖拽框选截图中的属性面板区域");
    refs.ocrCanvas = cvs;
    const toCanvasPt = (ev) => {
      const rect = cvs.getBoundingClientRect();
      return {
        x: clamp(Math.round(((ev.clientX - rect.left) / Math.max(1, rect.width)) * cvs.width), 0, cvs.width),
        y: clamp(Math.round(((ev.clientY - rect.top) / Math.max(1, rect.height)) * cvs.height), 0, cvs.height),
      };
    };
    cvs.addEventListener("pointerdown", (ev) => {
      importDlg.dragOriginCrop = importDlg.cropRect ? { ...importDlg.cropRect } : null;
      importDlg.dragStart = toCanvasPt(ev);
      cvs.setPointerCapture?.(ev.pointerId);
    });
    cvs.addEventListener("pointermove", (ev) => {
      if (!importDlg.dragStart) return;
      const p = toCanvasPt(ev);
      const x = Math.min(importDlg.dragStart.x, p.x);
      const y = Math.min(importDlg.dragStart.y, p.y);
      importDlg.cropRect = { x, y, w: Math.abs(p.x - importDlg.dragStart.x), h: Math.abs(p.y - importDlg.dragStart.y) };
      renderImportCropOverlay();
    });
    const endDrag = () => {
      if (!importDlg.dragStart) return;
      importDlg.dragStart = null;
      const r = importDlg.cropRect;
      const fallback = importDlg.dragOriginCrop || { x: 0, y: 0, w: importDlg.previewCanvas.width, h: importDlg.previewCanvas.height };
      importDlg.dragOriginCrop = null;
      if (r && r.w >= 16 && r.h >= 16) {
        if (r.w < MIN_CROP_WIDTH || r.h < MIN_CROP_HEIGHT) {
          importDlg.cropRect = fallback;
          importDlg.ocrHint = `选区太小（至少 ${MIN_CROP_WIDTH}×${MIN_CROP_HEIGHT} 像素），已保留原选区`;
          renderImportOcrSection();
          return;
        }
        importDlg.ocrHint = "";
        runOcrOnCurrentCrop();
      } else {
        importDlg.cropRect = fallback;
        renderImportCropOverlay();
      }
    };
    cvs.addEventListener("pointerup", endDrag);
    cvs.addEventListener("pointercancel", endDrag);
    cvsWrap.appendChild(cvs);
    cvsWrap.addEventListener("dragover", (ev) => ev.preventDefault());
    cvsWrap.addEventListener("drop", (ev) => {
      ev.preventDefault();
      if (ev.dataTransfer?.files?.length) handleOcrImageFiles(ev.dataTransfer.files);
    });
    refs.ocrPane.appendChild(cvsWrap);
    renderImportCropOverlay();
  } else if (!ocrRefFailed) {
    const drop = el("div", "calc-import-drop");
    drop.appendChild(el("span", "", "支持一次选 2 张或追加第 2 张合并导入（例如第 1 屏怪物属性 + 第 2 屏途径属性）；相同项自动合并，冲突项取消勾选供你核对。"));
    drop.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      drop.classList.add("is-dragover");
    });
    drop.addEventListener("dragleave", () => drop.classList.remove("is-dragover"));
    drop.addEventListener("drop", (ev) => {
      ev.preventDefault();
      drop.classList.remove("is-dragover");
      if (ev.dataTransfer?.files?.length) handleOcrImageFiles(ev.dataTransfer.files);
    });
    refs.ocrPane.appendChild(drop);
  }
}

function updateImportCountsAndConfirm() {
  const refs = importDlg.refs;
  if (!refs) return;
  const res = importDlg.parseRes;
  const items = res?.items || [];
  let checkedValid = 0;
  let checkedInvalid = 0;
  let warnCount = 0;
  let conflictCount = 0;
  let overwriteCount = 0;

  items.forEach((it) => {
    if (it.isConflict) conflictCount += 1;
    if (it.warn) warnCount += 1;
    if (it.isOverwrite) overwriteCount += 1;
    const st = importDlg.rowStates.get(it.key);
    if (!st || !st.checked) return;
    const check = validateImportValue(it.key, st.valueText);
    if (check.valid) checkedValid += 1;
    else checkedInvalid += 1;
  });

  if (refs.statusEl) {
    const mergePrefix =
      importDlg.activeTab === "ocr" && importDlg.ocrBatches.length >= 2
        ? `已合并 ${importDlg.ocrBatches.length} 张截图 · `
        : "";
    refs.statusEl.textContent = items.length
      ? `${mergePrefix}已识别 ${items.length} 项 · 将填入 ${checkedValid} 项${conflictCount > 0 ? ` · 冲突 ${conflictCount} 项` : ""} · 待核对 ${warnCount} 项 · 覆盖 ${overwriteCount} 项${checkedInvalid > 0 ? ` · ${checkedInvalid} 项格式有误` : ""}`
      : importDlg.activeTab === "paste"
        ? "粘贴属性文字后会自动识别并在此列出"
        : getOcrRefHref()
          ? "选择或粘贴面板截图后在此核对识别结果"
          : "当前请使用「粘贴文字」导入";
  }
  if (refs.confirmBtn) {
    refs.confirmBtn.textContent = `确认填入 ${checkedValid} 项`;
    refs.confirmBtn.disabled = checkedValid === 0 || checkedInvalid > 0;
  }
}

function renderImportDialogReview() {
  const refs = importDlg.refs;
  if (!refs?.reviewEl) return;
  refs.reviewEl.replaceChildren();
  const res = importDlg.parseRes;

  if (res?.meta?.hasShareLink) {
    const box = el("div", "calc-import-warn");
    box.appendChild(el("span", "", "检测到队友分享链接，建议改用「导入队友链接」读取完整对手面板。"));
    const goLink = mkBtn("btn-outline btn-outline--sm", "改用导入队友链接", () => {
      const raw = importDlg.rawText;
      importDlg.dialogEl?.close();
      currentHost?.onRedirectShareLink?.(raw);
    });
    box.appendChild(goLink);
    refs.reviewEl.appendChild(box);
  }

  if (Array.isArray(res?.warnings) && res.warnings.length > 0) {
    const wBox = el("div", "calc-import-warn-list");
    res.warnings
      .filter((w) => !w.includes("导入队友链接"))
      .forEach((w) => wBox.appendChild(el("span", "calc-import-warn__line", w)));
    if (wBox.childNodes.length) refs.reviewEl.appendChild(wBox);
  }

  const items = res?.items || [];
  if (items.length > 0) {
    const list = el("div", "calc-import-list");
    items.forEach((it) => {
      const st = importDlg.rowStates.get(it.key) || { checked: Boolean(it.checked), valueText: String(it.value) };
      importDlg.rowStates.set(it.key, st);

      const row = el("div", `calc-import-row ${it.isConflict ? "is-conflict is-warn" : it.warn ? "is-warn" : ""}`);
      const cb = mkInput(`calc-import-check-${it.key}`, `calcImportCheck_${it.key}`, "checkbox", "calc-import-check", `填入${it.sourceLabel}`);
      cb.checked = st.checked;

      const main = el("div", "calc-import-row__main");
      const head = el("div", "calc-import-row__head");
      const unit = PCT_KEYS.has(it.key) ? "%" : "";
      head.appendChild(el("span", "calc-import-row__label", unit ? `${it.sourceLabel} (%)` : it.sourceLabel));
      if (it.isConflict) head.appendChild(el("span", "calc-stage-tag calc-stage-tag--conflict", "冲突"));
      else if (it.warn) head.appendChild(el("span", "calc-stage-tag calc-stage-tag--warn", "待核对"));
      if (Array.isArray(it.mergedBatches) && it.mergedBatches.length >= 2) {
        head.appendChild(el("span", "calc-attr-tag", it.mergedBatches.join("+")));
      }
      if (it.isOverwrite) head.appendChild(el("span", "calc-attr-tag", "覆盖"));
      main.appendChild(head);

      const metaParts = [];
      if (it.isOverwrite && it.prevValue !== null) {
        metaParts.push(`原 ${fmtNum(it.prevValue)}${unit} →`);
      }
      if (it.reason && it.reason !== it.rawText) metaParts.push(it.reason);
      if (metaParts.length > 0) {
        main.appendChild(el("span", "calc-import-row__meta tabular-nums", metaParts.join(" ")));
      }

      const sliceSrc = it.ocrCanvas || importDlg.cropCanvas;
      if (it.ocrSlice && sliceSrc) {
        const sl = it.ocrSlice;
        const sw = Math.max(1, sl.rgt - sl.lft);
        const sh = Math.max(1, sl.end - sl.y);
        const sc = document.createElement("canvas");
        sc.className = "calc-import-slice";
        const targetH = 24;
        sc.height = targetH;
        sc.width = Math.min(180, Math.max(24, Math.round((sw / sh) * targetH)));
        const sctx = sc.getContext("2d");
        sctx.drawImage(sliceSrc, sl.lft, sl.y, sw, sh, 0, 0, sc.width, sc.height);
        main.appendChild(sc);
      }

      const errEl = el("span", "calc-import-row__err");
      errEl.hidden = true;

      const valIn = mkInput(`calc-import-val-${it.key}`, `calcImportVal_${it.key}`, "number", "calc-input calc-import-row__input tabular-nums", `${it.sourceLabel}数值`);
      valIn.inputMode = FIELD_SPECS[it.key]?.integer ? "numeric" : "decimal";
      valIn.step = FIELD_SPECS[it.key]?.integer ? "1" : "any";
      valIn.min = String(FIELD_SPECS[it.key]?.min ?? 0);
      if (FIELD_SPECS[it.key]?.max !== undefined) valIn.max = String(FIELD_SPECS[it.key].max);
      valIn.value = st.valueText;

      const syncRowValidity = () => {
        const v = validateImportValue(it.key, st.valueText);
        row.classList.toggle("is-invalid", st.checked && !v.valid);
        errEl.hidden = !st.checked || v.valid;
        if (!v.valid) errEl.textContent = v.msg;
        updateImportCountsAndConfirm();
      };

      cb.addEventListener("change", () => {
        st.checked = cb.checked;
        st.dirty = true;
        syncRowValidity();
      });
      valIn.addEventListener("input", () => {
        st.valueText = valIn.value;
        st.dirty = true;
        syncRowValidity();
      });

      const choices = Array.isArray(it.candidateChoices) && it.candidateChoices.length > 1
        ? it.candidateChoices.map((cc) => [cc.value, `${cc.label}: ${fmtNum(cc.value)}`])
        : Array.isArray(it.candidates) && it.candidates.length > 1
          ? it.candidates.map((cv) => [cv, `用 ${fmtNum(cv)}`])
          : null;
      if (choices) {
        const cands = el("div", "calc-import-cands");
        choices.forEach(([cv, label]) => {
          const cBtn = mkBtn("calc-link-btn tabular-nums", label, () => {
            st.valueText = String(cv);
            st.checked = true;
            st.dirty = true;
            valIn.value = st.valueText;
            cb.checked = true;
            syncRowValidity();
          });
          cands.appendChild(cBtn);
        });
        main.appendChild(cands);
      }
      main.appendChild(errEl);
      row.append(cb, main, valIn);
      list.appendChild(row);
    });
    refs.reviewEl.appendChild(list);
  }

  if (Array.isArray(res?.skipped) && res.skipped.length > 0) {
    const det = el("details", "calc-details calc-details--sub calc-import-skipped");
    det.appendChild(el("summary", "calc-details__summary", `已跳过 ${res.skipped.length} 项（不适用或格式异常）`));
    const ul = el("ul", "calc-import-skipped__list");
    res.skipped.forEach((sk) => {
      ul.appendChild(el("li", "", `${sk.label || sk.rawText}：${sk.why}`));
    });
    det.appendChild(ul);
    refs.reviewEl.appendChild(det);
  }

  updateImportCountsAndConfirm();
}

function switchImportTab(tab) {
  if (importDlg.parseTimer) {
    clearTimeout(importDlg.parseTimer);
    importDlg.parseTimer = null;
  }
  importDlg.activeTab = tab === "ocr" ? "ocr" : "paste";
  const refs = importDlg.refs;
  if (!refs) return;
  const isPaste = importDlg.activeTab === "paste";
  refs.tabPaste.classList.toggle("is-active", isPaste);
  refs.tabPaste.setAttribute("aria-selected", isPaste ? "true" : "false");
  refs.tabPaste.tabIndex = isPaste ? 0 : -1;
  refs.tabOcr.classList.toggle("is-active", !isPaste);
  refs.tabOcr.setAttribute("aria-selected", !isPaste ? "true" : "false");
  refs.tabOcr.tabIndex = !isPaste ? 0 : -1;
  refs.pastePane.hidden = !isPaste;
  refs.ocrPane.hidden = isPaste;
  if (isPaste) {
    refs.textarea?.focus();
    runPasteParse();
  } else {
    renderImportOcrSection();
    if (importDlg.ocrBatches.length > 0) rebuildOcrMergedResult();
    else setImportParseResult(null, "ocr", { preserveEdits: true });
  }
}

function confirmImportApply() {
  if (importDlg.activeTab === "paste" && importDlg.parseTimer) {
    clearTimeout(importDlg.parseTimer);
    importDlg.parseTimer = null;
    importDlg.rawText = importDlg.refs?.textarea?.value ?? importDlg.rawText;
    runPasteParse();
  }
  const tInfo = importDlg.targetAtOpen;
  if (!tInfo || !currentHost || currentHost.isPreviewMode() || tInfo.mode !== currentHost.getMode()) {
    if (importDlg.refs?.statusEl) {
      importDlg.refs.statusEl.textContent = "场景已切换或正在预览分享面板，请关闭后重试。";
    }
    return;
  }
  const items = importDlg.parseRes?.items || [];
  const applied = [];
  for (const it of items) {
    const st = importDlg.rowStates.get(it.key);
    if (!st || !st.checked) continue;
    const check = validateImportValue(it.key, st.valueText);
    if (!check.valid) return;
    applied.push([it.key, check.value]);
  }
  if (applied.length === 0) return;

  importDlg.dialogEl?.close();
  currentHost.onApplyImport({
    targetKey: tInfo.targetKey,
    source: importDlg.activeSource,
    applied,
    skippedKeys: importDlg.parseRes?.meta?.skippedKeys || [],
    buildImportMeta,
  });
}

function ensureImportDialog(rootEl) {
  if (importDlg.dialogEl && importDlg.mountedRoot === rootEl && importDlg.dialogEl.isConnected) {
    return importDlg.dialogEl;
  }
  if (importDlg.dialogEl && importDlg.dialogEl.isConnected) {
    importDlg.dialogEl.remove();
  }

  const dialog = document.createElement("dialog");
  dialog.className = "calc-import-dialog";
  dialog.setAttribute("closedby", "any");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "calc-import-dialog-title");

  const frame = el("div", "calc-import-frame");

  const head = el("div", "calc-import-head");
  const headCopy = el("div", "calc-import-head__copy");
  const title = el("h2", "calc-import-title", "导入面板属性");
  title.id = "calc-import-dialog-title";
  const targetBadge = el("span", "calc-import-target");
  headCopy.append(title, targetBadge);
  const closeBtn = mkBtn("calc-action-btn calc-action-btn--sm", "关闭", () => dialog.close());
  head.append(headCopy, closeBtn);

  const tabs = el("div", "calc-import-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "导入方式");
  const mkTab = (id, label, tab, active) => {
    const b = mkBtn(`calc-panel-tab${active ? " is-active" : ""}`, label, () => switchImportTab(tab));
    b.id = id;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", id.replace("tab-", "pane-"));
    b.setAttribute("aria-selected", String(active));
    b.tabIndex = active ? 0 : -1;
    return b;
  };
  const tabPaste = mkTab("calc-import-tab-paste", "粘贴文字", "paste", true);
  const tabOcr = mkTab("calc-import-tab-ocr", getOcrRefHref() ? "截图识别" : "截图识别（待校准）", "ocr", false);
  tabs.append(tabPaste, tabOcr);
  bindTablistKeys(tabs);

  const body = el("div", "calc-import-body");

  const pastePane = el("div", "calc-import-paste");
  pastePane.id = "calc-import-pane-paste";
  pastePane.setAttribute("role", "tabpanel");
  pastePane.setAttribute("aria-labelledby", "calc-import-tab-paste");
  const textarea = document.createElement("textarea");
  textarea.id = "calc-import-paste-text";
  textarea.name = "calcImportPasteText";
  textarea.className = "calc-input calc-import-textarea";
  textarea.rows = 5;
  textarea.maxLength = MAX_PASTE_CHARS;
  textarea.placeholder =
    "直接粘贴属性文字，如：\n攻击 14000-15000\n破防 4300/37%\n暴击 2800  暴伤 164.2%\n70(41)级";
  textarea.setAttribute("aria-label", "粘贴角色面板属性文字");
  const flushPasteParse = () => {
    if (importDlg.parseTimer) {
      clearTimeout(importDlg.parseTimer);
      importDlg.parseTimer = null;
    }
    importDlg.rawText = textarea.value;
    runPasteParse();
  };
  textarea.addEventListener("input", () => {
    importDlg.rawText = textarea.value;
    if (importDlg.parseTimer) clearTimeout(importDlg.parseTimer);
    importDlg.parseTimer = setTimeout(() => {
      importDlg.parseTimer = null;
      runPasteParse();
    }, 100);
  });
  textarea.addEventListener("change", flushPasteParse);
  textarea.addEventListener("paste", () => {
    setTimeout(flushPasteParse, 0);
  });

  const dmgPillWrap = el("div", "calc-import-dmg-row");
  dmgPillWrap.hidden = true;
  dmgPillWrap.appendChild(el("span", "calc-import-hint", "攻击/防御类型："));
  const dmgSwitch = el("div", "calc-mini-switch");
  const dmgBtns = ["auto", "phys", "magic"].map((id, i) => {
    const b = mkBtn(`calc-mini-btn${i ? "" : " is-active"}`, ["自动", "物理", "魔法"][i], () => {
      importDlg.dmgType = id;
      runPasteParse();
    });
    b.dataset.dmg = id;
    dmgSwitch.appendChild(b);
    return b;
  });
  dmgPillWrap.appendChild(dmgSwitch);
  const pasteTip = el("p", "calc-import-hint", "支持 Ctrl+V 直接粘贴双屏截图；兼容技强/物防/暴抗/血量等简称及 70(41)级。");
  pastePane.append(textarea, pasteTip, dmgPillWrap);

  const ocrPane = el("div", "calc-import-ocr");
  ocrPane.id = "calc-import-pane-ocr";
  ocrPane.setAttribute("role", "tabpanel");
  ocrPane.setAttribute("aria-labelledby", "calc-import-tab-ocr");
  ocrPane.hidden = true;

  const statusEl = el("p", "calc-import-status tabular-nums");
  statusEl.setAttribute("role", "status");
  statusEl.setAttribute("aria-live", "polite");

  const reviewEl = el("div", "calc-import-review");
  body.append(pastePane, ocrPane, statusEl, reviewEl);

  const footer = el("div", "calc-import-footer");
  const cancelBtn = mkBtn("btn-outline btn-outline--sm", "取消", () => dialog.close());
  const confirmBtn = mkBtn("btn-primary btn-primary--sm", "确认填入 0 项", confirmImportApply);
  confirmBtn.disabled = true;
  footer.append(cancelBtn, confirmBtn);

  frame.append(head, tabs, body, footer);
  dialog.appendChild(frame);

  dialog.addEventListener("click", (ev) => {
    if (ev.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside =
      ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    if (!inside) dialog.close();
  });
  dialog.addEventListener("close", () => {
    importDlg.sessionId += 1;
    if (importDlg.parseTimer) {
      clearTimeout(importDlg.parseTimer);
      importDlg.parseTimer = null;
    }
    resetOcrCanvasRefs();
    currentHost?.onDialogVisibilityChange?.(false);
    const trig = importDlg.lastTriggerEl;
    importDlg.lastTriggerEl = null;
    if (trig && typeof trig.focus === "function" && trig.isConnected) {
      trig.focus();
    }
  });

  rootEl.appendChild(dialog);
  importDlg.dialogEl = dialog;
  importDlg.mountedRoot = rootEl;
  importDlg.refs = {
    targetBadge,
    tabPaste,
    tabOcr,
    pastePane,
    ocrPane,
    textarea,
    dmgPillWrap,
    dmgBtns,
    statusEl,
    reviewEl,
    confirmBtn,
    ocrCanvas: null,
  };
  return dialog;
}

export function openImportDialog(hostContext, { targetKey, tab = "paste", initialImageFile = null, triggerEl = null } = {}) {
  if (!hostContext || !hostContext.rootEl || hostContext.isPreviewMode()) return;
  currentHost = hostContext;
  const dialog = ensureImportDialog(hostContext.rootEl);
  importDlg.refs.tabOcr.textContent = getOcrRefHref() ? "截图识别" : "截图识别（待校准）";
  importDlg.sessionId += 1;
  importDlg.lastTriggerEl = triggerEl || document.activeElement;
  importDlg.targetAtOpen = hostContext.getTargetDescriptor(targetKey);
  importDlg.dmgType = "auto";
  importDlg.rawText = "";
  importDlg.parseRes = null;
  importDlg.rowStatesBySource = { paste: new Map(), ocr: new Map() };
  importDlg.rowStates = importDlg.rowStatesBySource.paste;
  ocrRefFailed = false;
  setOcrView("");
  resetOcrCanvasRefs();
  importDlg.refs.textarea.value = "";
  importDlg.refs.targetBadge.textContent = `目标：${importDlg.targetAtOpen.label}`;
  importDlg.refs.dmgPillWrap.hidden = true;

  if (!dialog.open) dialog.showModal();
  hostContext.onDialogVisibilityChange?.(true);
  switchImportTab(tab);
  if (tab === "ocr" && initialImageFile && getOcrRefHref()) {
    handleOcrImageFiles([initialImageFile]);
  }
}

export function handlePasteImage(imgFile) {
  if (!imgFile || !importDlg.dialogEl?.open || !getOcrRefHref()) return;
  if (importDlg.activeTab !== "ocr") switchImportTab("ocr");
  handleOcrImageFiles([imgFile]);
}
