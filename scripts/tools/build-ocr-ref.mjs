#!/usr/bin/env node
/* ==========================================================================
   build-ocr-ref.mjs — Offline Clean-Room Glyph Template Calibration Builder
   Reads user-supplied panel screenshots + a JSON manifest via CLI args,
   decodes images to RGBA via local Python Pillow (no third-party npm deps),
   extracts normalized glyph vectors using importer.js's exact scanBands/glyph
   pipeline, and emits src/js/calculator/ocr-ref.js (window.__LAOLUO_CALC_OCR_REF__).

   Usage:
     node scripts/tools/build-ocr-ref.mjs --manifest <manifest.json> --out src/js/calculator/ocr-ref.js
   ========================================================================== */
import { readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const IMP = require("../../src/js/calculator/importer.js");

function parseArgs(argv) {
  let manifestPath = "";
  let outPath = "src/js/calculator/ocr-ref.js";
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--manifest" && argv[i + 1]) { manifestPath = argv[i + 1]; i += 1; }
    else if (argv[i] === "--out" && argv[i + 1]) { outPath = argv[i + 1]; i += 1; }
  }
  if (!manifestPath) throw new Error("Missing --manifest <path-to-manifest.json>");
  return { manifestPath: resolve(manifestPath), outPath: resolve(outPath) };
}

function decodeRgba(filePath, maxW = IMP.MAX_SAMPLE_WIDTH || 1700, maxH = IMP.MAX_SAMPLE_HEIGHT || 3500) {
  const py = [
    "import sys",
    "from PIL import Image",
    "im = Image.open(sys.argv[1]).convert('RGBA')",
    "w, h = im.size",
    "scale = min(1.0, float(sys.argv[2]) / w, float(sys.argv[3]) / h)",
    "if scale < 1.0:",
    "    im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.Resampling.LANCZOS)",
    "sys.stdout.buffer.write(f'{im.size[0]} {im.size[1]}\\n'.encode())",
    "sys.stdout.buffer.write(im.tobytes())",
  ].join("\n");
  const res = spawnSync("python", ["-c", py, filePath, String(maxW), String(maxH)], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) {
    throw new Error(`Image decode failed for ${filePath}: ${res.stderr?.toString() || res.error?.message}`);
  }
  const buf = res.stdout;
  const nl = buf.indexOf(10);
  const [W, H] = buf.subarray(0, nl).toString("utf8").trim().split(" ").map(Number);
  return { width: W, height: H, data: new Uint8ClampedArray(buf.subarray(nl + 1)) };
}

function buildMaskForCell(imageData, th = 108) {
  return IMP.scanBands(imageData, th, "auto");
}

function extractColRow(scan, x0, x1, y0, y1, minRowPx = 6) {
  const { W, A } = scan;
  const cnt = new Uint16Array(y1 - y0);
  for (let y = y0; y < y1; y += 1) {
    let c = 0;
    const rb = y * W;
    for (let x = x0; x < x1; x += 1) if (A[rb + x] > 0) c += 1;
    cnt[y - y0] = c;
  }
  const r = IMP.runs(0, y1 - y0, (i) => cnt[i] >= minRowPx, 1)
    .filter(([a, b]) => b - a >= 12)
    .sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
  if (!r) return null;
  const y = y0 + r[0], b = y0 + r[1];
  const spans = IMP.runs(x0, x1, (x) => {
    for (let z = y; z < b; z += 1) if (A[z * W + x] > 0) return true;
    return false;
  });
  const blocks = [];
  const gap = Math.max((b - y) * 0.66, 4);
  for (const [l, rr] of spans) {
    if (blocks.length && l - blocks[blocks.length - 1][1] < gap) blocks[blocks.length - 1][1] = rr;
    else blocks.push([l, rr]);
  }
  return { y, b, h: b - y, spans, blocks };
}

function averageTemplates(tpls) {
  if (tpls.length === 1) return tpls[0];
  const len = tpls[0].f.length;
  const f = new Array(len).fill(0);
  let ratio = 0, w = 0, h = 0;
  for (const t of tpls) {
    for (let i = 0; i < len; i += 1) f[i] += t.f[i];
    ratio += t.ratio;
    w += t.w;
    h += t.h;
  }
  let energy = 0;
  for (let i = 0; i < len; i += 1) {
    f[i] /= tpls.length;
    energy += f[i] * f[i];
  }
  const norm = Math.max(1, Math.sqrt(energy));
  return {
    f: f.map((v) => Math.round((v * 2450) / norm)),
    ratio: +(ratio / tpls.length).toFixed(3),
    w: Math.round(w / tpls.length),
    h: Math.round(h / tpls.length),
  };
}

function roundTpl(t) {
  return { f: t.f.map((v) => Math.round(v)), ratio: +t.ratio.toFixed(3), h: t.h, w: t.w };
}

function selectDiverse(tpls, maxKeep = 2) {
  if (tpls.length <= maxKeep) return tpls.map(roundTpl);
  const byLen = new Map();
  for (const t of tpls) {
    if (!byLen.has(t.f.length)) byLen.set(t.f.length, []);
    byLen.get(t.f.length).push(t);
  }
  const out = [];
  for (const grp of byLen.values()) {
    if (grp.length <= maxKeep) {
      out.push(...grp.map(roundTpl));
    } else if (maxKeep === 2) {
      let a = 0, b = 1, worst = 2;
      for (let i = 0; i < grp.length; i += 1) {
        for (let j = i + 1; j < grp.length; j += 1) {
          const s = IMP.affinity(grp[i], grp[j]);
          if (s < worst) { worst = s; a = i; b = j; }
        }
      }
      if (worst >= 0.88) {
        out.push(roundTpl(averageTemplates(grp)));
      } else {
        const cA = [], cB = [];
        for (const t of grp) {
          if (IMP.affinity(t, grp[a]) >= IMP.affinity(t, grp[b])) cA.push(t);
          else cB.push(t);
        }
        out.push(roundTpl(averageTemplates(cA)));
        out.push(roundTpl(averageTemplates(cB)));
      }
    } else {
      out.push(roundTpl(averageTemplates(grp)));
    }
  }
  return out;
}

function compactGlyphArray(arr) {
  // Store quantized 0..255 byte-scaled features as base64? No — JSON arrays of small ints
  // OR averageTemplates per (key, len) so raw JS stays compact (<100 KB).
  return arr;
}

function buildRefFromManifest(manifest, onlyImages = null) {
  const th = Number(manifest.threshold) || 108;
  const wordBuckets = {};
  const numBuckets = {};
  const addWord = (key, tpl) => {
    if (!tpl) return;
    if (!wordBuckets[key]) wordBuckets[key] = [];
    wordBuckets[key].push(tpl);
  };
  const addNum = (ch, tpl) => {
    if (!tpl) return;
    if (!numBuckets[ch]) numBuckets[ch] = [];
    numBuckets[ch].push(tpl);
  };

  for (const imgSpec of manifest.images) {
    if (onlyImages && !onlyImages.has(imgSpec.id)) continue;
    const im = decodeRgba(imgSpec.path);
    const scan = buildMaskForCell(im, th);
    for (const row of imgSpec.rows) {
      const cell = extractColRow(scan, row.x0, row.x1, row.y0, row.y1);
      if (!cell || cell.blocks.length < 2) {
        console.warn(`[WARN] Missed cell ${imgSpec.id} ${row.key} y=[${row.y0},${row.y1}] x=[${row.x0},${row.x1}]`);
        continue;
      }
      const lblIdx = row.labelBlockIdx ?? 0;
      const valIdx = row.valueBlockIdx ?? cell.blocks.length - 1;
      const lblBlk = cell.blocks[lblIdx];
      const valBlk = cell.blocks[valIdx];
      if (!row.skipLabel) {
        const chars = row.chars;
        const g = IMP.glyph(scan, cell, lblBlk, chars * 10, 13);
        addWord(row.key, g);
      }
      if (row.tokens && row.tokens.length) {
        const parts = cell.spans.filter((s) => s[0] >= valBlk[0] && s[1] <= valBlk[1]);
        if (parts.length !== row.tokens.length) {
          console.warn(`[WARN] Token count mismatch ${imgSpec.id} ${row.key}: got ${parts.length} spans, expected ${row.tokens.length} (${row.tokens.join("")})`);
          continue;
        }
        for (let i = 0; i < parts.length; i += 1) {
          const ch = row.tokens[i];
          if (ch === "." || ch === "-") continue;
          const g = IMP.glyph(scan, cell, parts[i], 12, 16);
          addNum(ch, g);
        }
      }
    }
  }

  // Collapse each (key, charLen) to 1 centroid or 2 diverse medoids when distinct styles exist (e.g. compact badge prefix)
  const word = {};
  for (const [key, list] of Object.entries(wordBuckets)) {
    word[key] = selectDiverse(list, manifest.maxWordTemplates || 2);
  }

  const num = {};
  for (const [ch, list] of Object.entries(numBuckets)) {
    // Keep 1 centroid template for digits/symbols (check if 2 needed later)
    num[ch] = selectDiverse(list, manifest.maxNumTemplates || 1);
  }

  return { word, num };
}

function encodeRefCompact(ref) {
  // Store vectors using compact base-scaled strings? Keep direct importer format { f, ratio, h, w }
  // Quantize f entries to integer 0..2450 directly; to cut size by >50%, encode as compact unpacker inside ocr-ref.js!
  // Each feature value is in [0..2450], divisible/rounded cleanly to step 10 -> 0..245 -> 1 byte per feature (base64)!
  const packVec = (f) => {
    const bytes = Buffer.alloc(f.length);
    for (let i = 0; i < f.length; i += 1) {
      bytes[i] = Math.max(0, Math.min(255, Math.round(f[i] / 10)));
    }
    return bytes.toString("base64");
  };
  const packedWord = {};
  for (const [k, tpls] of Object.entries(ref.word)) {
    packedWord[k] = tpls.map((t) => [packVec(t.f), +t.ratio.toFixed(3), t.h, t.w]);
  }
  const packedNum = {};
  for (const [ch, tpls] of Object.entries(ref.num)) {
    packedNum[ch] = tpls.map((t) => [packVec(t.f), +t.ratio.toFixed(3), t.h, t.w]);
  }
  const payload = JSON.stringify({ w: packedWord, n: packedNum });
  return `/* calc-ocr-ref.js — Clean-room quantized glyph templates (generated offline by scripts/tools/build-ocr-ref.mjs). */\n(function () {\n  "use strict";\n  function u(b) {\n    const s = atob(b);\n    const f = new Array(s.length);\n    for (let i = 0; i < s.length; i += 1) f[i] = s.charCodeAt(i) * 10;\n    return f;\n  }\n  function m(obj) {\n    const out = {};\n    for (const k of Object.keys(obj)) {\n      out[k] = obj[k].map((t) => ({ f: u(t[0]), ratio: t[1], h: t[2], w: t[3] }));\n    }\n    return out;\n  }\n  const raw = ${payload};\n  window.__LAOLUO_CALC_OCR_REF__ = { word: m(raw.w), num: m(raw.n) };\n})();\n`;
}

async function main() {
  const { manifestPath, outPath } = parseArgs(process.argv);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const ref = buildRefFromManifest(manifest);
  const code = encodeRefCompact(ref);
  await writeFile(outPath, code, "utf8");
  const bytes = Buffer.byteLength(code, "utf8");
  console.log(`Wrote ${outPath}: ${bytes} bytes (${(bytes / 1024).toFixed(2)} KB raw)`);
  console.log(`Word keys (${Object.keys(ref.word).length}):`, Object.entries(ref.word).map(([k, v]) => `${k}(${v.length})`).join(", "));
  console.log(`Num keys (${Object.keys(ref.num).length}):`, Object.entries(ref.num).map(([k, v]) => `${k}(${v.length})`).join(", "));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => { console.error(err); process.exit(1); });
}

export { buildRefFromManifest, encodeRefCompact, decodeRgba };
