/* ==========================================================================
   importer/ocr-core.mjs — Clean-Room Rail-Aligned OCR Pure Pixel Core
   Zero DOM / zero network; consumed by both lazy calc-importer & build-ocr-ref.mjs.
   ========================================================================== */

import {
  COMPOSITE_KEYS,
  MAX_SAMPLE_HEIGHT,
  MAX_SAMPLE_WIDTH,
  PCT_KEYS,
  resolveTarget,
} from "./constants.mjs";

export { MAX_SAMPLE_WIDTH, MAX_SAMPLE_HEIGHT };

export function runs(lo, hi, isOn, join = 0) {
  const out = [];
  let a = -1;
  let b = 0;
  for (let p = lo; p < hi; p += 1) {
    if (!isOn(p)) continue;
    if (a >= 0 && p - b > join + 1) {
      out.push([a, b + 1]);
      a = -1;
    }
    if (a < 0) a = p;
    b = p;
  }
  if (a >= 0) out.push([a, b + 1]);
  return out;
}

export function scanRegionLines(A, W, H, x0, x1, th, isAuto) {
  const rW = x1 - x0;
  if (rW < 40) return [];
  const cnt = new Uint16Array(H);
  for (let y = 0; y < H; y += 1) {
    const rb = y * W;
    let c = 0;
    for (let x = x0; x < x1; x += 1) if (A[rb + x] > 0) c += 1;
    cnt[y] = c;
  }
  const minPx = Math.max(4, Math.round(rW * (isAuto ? 0.015 : 0.009)));
  const maxPx = rW * (isAuto ? 0.72 : 0.58);
  const maxH = isAuto ? Math.min(90, rW * 0.25) : W * 0.27;
  const lines = [];
  for (const [y, b] of runs(0, H, (r) => cnt[r] >= minPx && cnt[r] < maxPx, 1)) {
    const h = b - y;
    if (h < 8 || h > maxH) continue;
    const spans = runs(x0, x1, (x) => {
      for (let z = y; z < b; z += 1) if (A[z * W + x] > th) return true;
      return false;
    });
    if (spans.length < 2) continue;
    const blocks = [];
    const gap = Math.max(h * 0.66, 4);
    for (const [l, r] of spans) {
      if (blocks.length && l - blocks[blocks.length - 1][1] < gap) blocks[blocks.length - 1][1] = r;
      else blocks.push([l, r]);
    }
    lines.push({ y, b, h, x0, x1, spans, blocks });
  }
  return lines;
}

export function buildToneMap(imageData, theme = "auto") {
  const { width: W, height: H, data: d } = imageData;
  const len = W * H;
  const raw = new Uint8Array(len);
  const edge = new Uint8Array(len);
  const mode = theme === "warm" || theme === "neutral" ? theme : "auto";
  if (mode === "auto") {
    const luma = new Uint8Array(len);
    for (let j = 0; j < len; j += 1) {
      const p = j * 4;
      if (d[p + 3] <= 100) continue;
      const r = d[p];
      const g = d[p + 1];
      const b = d[p + 2];
      const L = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      luma[j] = L;
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      if (r >= b - 20 && mx - mn < 95) raw[j] = L;
    }
    const rad = Math.max(5, Math.min(14, Math.round(W * 0.008)));
    for (let y = 0; y < H; y += 1) {
      const rb = y * W;
      for (let x = 0; x < W; x += 1) {
        const j = rb + x;
        const L = raw[j];
        if (!L) continue;
        const lo = x > rad ? x - rad : 0;
        const hi = x + rad < W ? x + rad : W - 1;
        const need = L - Math.max(12, Math.min(28, Math.round(L * 0.22)));
        for (let k = lo; k <= hi; k += 1) {
          if (luma[rb + k] < need) {
            edge[j] = L;
            break;
          }
        }
      }
    }
  } else {
    for (let j = 0; j < len; j += 1) {
      const p = j * 4;
      const r = d[p];
      const g = d[p + 1];
      const b = d[p + 2];
      if (d[p + 3] <= 100) continue;
      const v = mode === "neutral"
        ? (Math.max(r, g, b) - Math.min(r, g, b) < 65 ? Math.round(0.299 * r + 0.587 * g + 0.114 * b) : 0)
        : (r >= g - 12 && g > b - 8 && r - b > 6 && b > r * 0.38 ? r : 0);
      if (v > 0) raw[j] = edge[j] = v;
    }
  }
  return { W, H, raw, edge };
}

export function scanBands(imageData, th = 103, theme = "auto") {
  const { W, H, edge } = buildToneMap(imageData, theme);
  const A = new Uint8Array(W * H);
  const isAuto = theme !== "warm" && theme !== "neutral";
  for (let j = 0; j < edge.length; j += 1) if (edge[j] > th) A[j] = edge[j];
  return { W, H, A, lines: scanRegionLines(A, W, H, 0, W, th, isAuto) };
}

export function glyph(scan, line, span, cols = 12, rows = 16) {
  const { A, W } = scan;
  const [l, r] = span;
  let y = line.y;
  let b = line.b;
  const has = (row) => {
    for (let x = l; x < r; x += 1) if (A[row * W + x]) return true;
    return false;
  };
  while (y < b && !has(y)) y += 1;
  while (b > y && !has(b - 1)) b -= 1;
  const w = r - l;
  const h = b - y;
  if (w <= 0 || h <= 0) return null;
  const raw = new Float64Array(cols * rows);
  let energy = 0;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      let s = 0;
      for (let sy = 0; sy < 3; sy += 1) {
        const rb = (y + Math.floor(((j + (sy + 0.5) / 3) * h) / rows)) * W;
        for (let sx = 0; sx < 3; sx += 1) {
          const v = A[rb + l + Math.floor(((i + (sx + 0.5) / 3) * w) / cols)];
          if (v) s += 0.55 + v / 550;
        }
      }
      raw[j * cols + i] = s;
      energy += s * s;
    }
  }
  const norm = Math.max(1, Math.sqrt(energy));
  return { f: Array.from(raw, (v) => Math.round((v * 2450) / norm)), ratio: w / h, h, w };
}

export function affinity(a, b) {
  if (!a || !b || !a.f || !b.f || a.f.length !== b.f.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.f.length; i += 1) dot += a.f[i] * b.f[i];
  return dot / 6002500 - (a.ratio > 0 && b.ratio > 0 ? 0.14 * Math.min(2, Math.abs(Math.log(b.ratio / a.ratio))) : 0);
}

export function sliceCos(sv, rv, cols, c0, c1) {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < sv.length; i += 1) {
    const c = i % cols;
    if (c < c0 || c >= c1) continue;
    ab += sv[i] * rv[i];
    aa += sv[i] * sv[i];
    bb += rv[i] * rv[i];
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

export function prefixCheck(scan, line, area, refs, cols = 40, rows = 13) {
  const s = glyph(scan, line, area, cols, rows);
  if (!s || !Array.isArray(refs) || !refs.length) return false;
  const mid = cols >> 1;
  return refs.some(
    (t) =>
      t?.f?.length === cols * rows &&
      sliceCos(s.f, t.f, cols, 0, mid) >= 0.85 &&
      sliceCos(s.f, t.f, cols, mid, cols) >= 0.8,
  );
}

export function matchLabel(scan, line, area, ref, minScore = 0.72) {
  if (!ref?.word) return null;
  const approx = (area[1] - area[0]) / line.h;
  if (approx < 0.9 || approx > 8.4) return null;
  let best = 0;
  let runner = 0;
  let bestKey = null;
  let bestG = null;
  let bestN = 0;
  for (const n of [2, 3, 4, 5, 6]) {
    if (approx < 0.65 * n || approx > 1.85 * n) continue;
    const g = glyph(scan, line, area, n * 10, 13);
    if (!g) continue;
    const nl = n * 130;
    for (const [k, tpls] of Object.entries(ref.word)) {
      if (!Array.isArray(tpls)) continue;
      for (const t of tpls) {
        if (t?.f?.length !== nl) continue;
        const s = affinity(g, t);
        if (s > best) {
          if (bestKey !== k) runner = best;
          best = s;
          bestKey = k;
          bestG = g;
          bestN = n;
        } else if (bestKey !== k && s > runner) {
          runner = s;
        }
      }
    }
  }
  return best >= minScore && bestKey && bestG ? { key: bestKey, score: best, diff: best - runner, h: bestG.h, chars: bestN } : null;
}

export function readNumeric(scan, line, span, h, ref) {
  if (!ref?.num) return null;
  const parts = line.spans.filter((s) => s[0] >= span[0] && s[1] <= span[1]);
  if (!parts.length || parts.length > 22) return null;
  let txt = "";
  let minS = 1;
  let minM = 1;
  for (let i = 0; i < parts.length; i += 1) {
    const g = glyph(scan, line, parts[i], 12, 16);
    if (!g) return null;
    if (g.w > h * 1.01 && i === parts.length - 1 && g.h < h * 0.99) break;
    if (g.w <= h * 0.28 && g.h < h * 0.37) { txt += "."; continue; }
    if (g.h < h * 0.24 && g.w > h * 0.26) { txt += "-"; continue; }
    if (g.h < h * 0.44 || g.h > h * 1.6) {
      if (txt && i === parts.length - 1 && g.w >= h * 0.55) break;
      return null;
    }
    const ranks = [];
    for (const [ch, tpls] of Object.entries(ref.num)) {
      if (ch === "." || ch === "-" || !Array.isArray(tpls) || !tpls.length) continue;
      let mx = 0;
      for (const t of tpls) {
        const s = affinity(g, t);
        if (s > mx) mx = s;
      }
      ranks.push({ ch, s: mx });
    }
    if (!ranks.length) return null;
    ranks.sort((a, b) => b.s - a.s);
    if (ranks[0].ch === "v") {
      if (txt) break;
      return null;
    }
    if (txt && i === parts.length - 1 && g.w >= h * 0.65 && g.h < h * 0.9 && ranks[0].s < 0.65) break;
    if (i === parts.length - 1 && g.w > h * 0.95 && ranks[0].s < 0.6) break;
    txt += ranks[0].ch;
    minS = Math.min(minS, ranks[0].s);
    minM = Math.min(minM, ranks[0].s - (ranks[1] ? ranks[1].s : 0));
  }
  return txt ? { txt, min: minS, margin: minM } : null;
}

function pickAdaptiveCuts(edge, W, H, explicit) {
  if (Array.isArray(explicit) && explicit.length) return explicit;
  const hist = new Uint32Array(256);
  const step = Math.max(1, Math.floor((W * H) / 160000));
  let total = 0;
  let hi = 180;
  for (let j = 0; j < edge.length; j += step) if (edge[j]) { hist[edge[j]] += 1; total += 1; }
  if (total >= 32) {
    for (let i = 1, acc = 0, t = total * 0.97; i < 256; i += 1) {
      if ((acc += hist[i]) >= t) { hi = i; break; }
    }
  }
  return [...new Set([0.34, 0.44, 0.54, 0.64, 0.74].map((f) => Math.max(22, Math.min(195, Math.round(hi * f)))))];
}

function detectColumnRails(A, W, H) {
  const hits = new Uint16Array(W);
  const peaks = [];
  for (let y = 0; y < H; y += 1) {
    const rb = y * W;
    for (let x = 0, last = -8; x < W; x += 1) {
      if (A[rb + x]) {
        if (x - last > 4) hits[x] += 1;
        last = x;
      }
    }
  }
  const minH = Math.max(4, Math.min(8, Math.round(H * 0.015)));
  for (let x = 0; x < W - 45; x += 1) {
    const v = hits[x] + (hits[x - 1] || 0) + (hits[x + 1] || 0);
    if (v >= minH) peaks.push({ x, v });
  }
  peaks.sort((a, b) => b.v - a.v);
  const rails = [];
  const gap = Math.max(5, Math.min(10, Math.round(H / 90)));
  const cap = Math.min(24, 6 + Math.floor(W / 80));
  for (const { x } of peaks) {
    if (rails.every((p) => Math.abs(p - x) > gap)) rails.push(x);
    if (rails.length >= cap) break;
  }
  return rails;
}

function passPrefix(scan, line, area, key, ref) {
  if (!COMPOSITE_KEYS.has(key) && key !== "pd" && key !== "pen" && key !== "antiCrit") return true;
  const byLen = new Map();
  for (const t of Array.isArray(ref.word[key]) ? ref.word[key] : []) {
    if (!t?.f || t.f.length % 130) continue;
    if (!byLen.has(t.f.length)) byLen.set(t.f.length, []);
    byLen.get(t.f.length).push(t);
  }
  let mLen = 0;
  let bestS = 0;
  for (const [len, tpls] of byLen.entries()) {
    const g = glyph(scan, line, area, Math.round(len / 13), 13);
    if (g) {
      for (const t of tpls) {
        const s = affinity(g, t);
        if (s > bestS) { bestS = s; mLen = len; }
      }
    }
  }
  return mLen && (COMPOSITE_KEYS.has(key) || key === "antiCrit" || mLen >= 520)
    ? prefixCheck(scan, line, area, byLen.get(mLen), Math.round(mLen / 13), 13)
    : true;
}

function collectRailLabels(tone, ref, cuts) {
  const { W, H, edge } = tone;
  const rawHits = [];
  const maxH = Math.min(96, Math.round(W * 0.25));
  for (const cut of cuts) {
    const A = new Uint8Array(W * H);
    for (let j = 0; j < edge.length; j += 1) if (edge[j] > cut) A[j] = edge[j];
    const scan = { W, H, A };
    const rails = detectColumnRails(A, W, H);
    const seen = new Set();
    for (let ri = 0; ri < rails.length; ri += 1) {
      const rx = rails[ri];
      const px0 = Math.max(0, rx - 5);
      const px1 = Math.min(W, rx + Math.min(56, Math.max(22, Math.round(H / 28))));
      for (const [y, b] of runs(0, H, (r) => {
        for (let x = r * W + px0, c = 0; x < r * W + px1; x += 1) if (A[x] && ++c >= 2) return true;
        return false;
      }, 1)) {
        const h = b - y;
        if (h < 7 || h > maxH) continue;
        const spans = runs(
          Math.max(0, rx - Math.max(8, Math.round(h * 0.45))),
          Math.min(W, rx + Math.round(h * 8.6)),
          (x) => {
            for (let z = y; z < b; z += 1) if (A[z * W + x]) return true;
            return false;
          },
        );
        if (!spans.length) continue;
        if (spans[0][1] < rx - h * 0.25 && spans.length > 1 && spans[1][0] - spans[0][1] > h * 0.18) spans.shift();
        const l = spans[0][0];
        let r = spans[0][1];
        if (l < rx - Math.max(7, h * 0.36) || l > rx + 5) continue;
        for (let i = 1; i < spans.length && spans[i][0] - r < h * 0.58; i += 1) r = spans[i][1];
        const line = { y: Math.max(0, y - Math.round(h * 0.18)), b: Math.min(H, b + Math.round(h * 0.18)), h };
        const q = matchLabel(scan, line, [l, r], ref, 0.64);
        if (!q || !passPrefix(scan, line, [l, r], q.key, ref)) continue;
        const u = (r - l) / q.chars;
        const sig = `${Math.round(y / 3)}:${Math.round(l / 3)}:${q.key}`;
        if (u < q.h * 0.72 || u > q.h * 1.75 || seen.has(sig)) continue;
        seen.add(sig);
        if ((q.key === "atk" || q.key === "pd" || q.key === "def") && q.score >= 0.76 && rails.length < 32) {
          const nx = rx + Math.round(q.h * 0.55);
          if (nx + 60 < W && rails.every((p) => Math.abs(p - nx) > 4)) rails.push(nx);
        }
        rawHits.push({ key: q.key, score: q.score, diff: q.diff, l, r, y, b, h: q.h, u });
      }
    }
  }
  const clusters = [];
  const out = [];
  for (const hit of rawHits) {
    const grp = clusters.find((g) => Math.abs(g[0].y - hit.y) < hit.h * 0.55 && Math.abs(g[0].l - hit.l) < hit.h * 0.55);
    if (grp) grp.push(hit);
    else clusters.push([hit]);
  }
  for (const grp of clusters) {
    let win = null;
    let winW = -1;
    let winCnt = 0;
    for (const h of grp) {
      const cnt = grp.filter((o) => o.key === h.key).length;
      const w = h.score + Math.min(0.08, h.diff) * 0.6 + cnt * 0.025;
      if (w > winW) { winW = w; win = h; winCnt = cnt; }
    }
    if (win && ((winCnt >= 2 && win.score >= 0.68) || win.score >= 0.78)) out.push(win);
  }
  return out;
}

export const isValidOcrVal = (k, t) =>
  k === "pd"
    ? /^\d{1,7}(?:\/\d+(?:\.\d+)?%?)?$/.test(t)
    : k === "maxHp"
      ? /^\d{1,8}(?:\/\d{1,8})?$/.test(t)
      : k === "atk"
        ? /^\d{1,7}(?:-\d{1,7})?$/.test(t)
        : PCT_KEYS.has(k)
          ? /^-?\d+(?:\.\d+)?%$/.test(t)
          : /^\d{1,8}$/.test(t);

function readValueAdaptive(tone, label, allLabels, ref) {
  const { W, H, raw } = tone;
  const lh = label.h;
  const Y = Math.max(0, Math.floor(label.y - lh * 0.28));
  const B = Math.min(H, Math.ceil(label.b + lh * 0.28));
  const valX0 = Math.min(W, label.r + Math.max(3, Math.round(lh * 0.2)));
  let valX1 = Math.min(W, Math.round(label.l + lh * 22));
  for (const o of allLabels) {
    if (o !== label && Math.abs(o.y + o.b - (label.y + label.b)) < Math.max(lh, o.h) * 1.1 && o.l > label.r + lh) {
      valX1 = Math.min(valX1, o.l - Math.max(4, Math.round(lh * 0.35)));
    }
  }
  const pW = valX1 - valX0;
  const pH = B - Y;
  if (pW < 10 || pH < 6) return [];
  const gray = new Uint8Array(pW * pH);
  const hist = new Uint32Array(256);
  for (let y = 0; y < pH; y += 1) {
    for (let x = 0, s = (Y + y) * W + valX0, d = y * pW; x < pW; x += 1) {
      hist[gray[d + x] = raw[s + x]] += 1;
    }
  }
  const quant = (n) => {
    let i = 0;
    while (i < 255 && n > hist[i]) n -= hist[i++];
    return i;
  };
  const floor = quant(pW * pH * 0.42);
  const peak = quant(pW * pH - Math.max(3, Math.round(lh * lh * 0.05)));
  if (peak - floor < 18) return [];
  const gap = Math.max(lh * 0.66, 4);
  const readings = [];
  for (const frac of [0.16, 0.22, 0.28, 0.34, 0.40]) {
    const cut = Math.round(floor + frac * (peak - floor));
    const pA = new Uint8Array(pW * pH);
    for (let i = 0; i < gray.length; i += 1) if (gray[i] >= cut) pA[i] = gray[i];
    const spans = runs(0, pW, (x) => {
      for (let z = 0; z < pH; z += 1) if (pA[z * pW + x]) return true;
      return false;
    });
    const blocks = [];
    for (const [l, r] of spans) {
      if (blocks.length && l - blocks[blocks.length - 1][1] < gap) blocks[blocks.length - 1][1] = r;
      else blocks.push([l, r]);
    }
    let picked = null;
    let pickRank = -1;
    for (const blk of blocks) {
      const ratio = (valX0 + blk[1] - label.l) / lh;
      if (ratio < 3 || ratio > 23) continue;
      const num = readNumeric({ W: pW, H: pH, A: pA }, { y: 0, b: pH, spans }, blk, lh, ref);
      if (!num || num.min < 0.52 || !isValidOcrVal(label.key, num.txt)) continue;
      const rank = num.min + Math.min(0.18, num.txt.length * 0.03) + Math.min(0.1, num.margin);
      if (rank > pickRank) { pickRank = rank; picked = { blk, num }; }
    }
    if (picked) {
      const { blk, num } = picked;
      readings.push({
        key: label.key,
        rawText: num.txt,
        ocrSlice: { y: Y, end: B, lft: valX0 + blk[0], rgt: valX0 + blk[1] },
        ocrMeta: {
          cut,
          minDigit: +num.min.toFixed(3),
          labelScore: +label.score.toFixed(3),
          margin: +num.margin.toFixed(3),
          votes: 1,
          conflict: false,
        },
        score: 0.6 * num.min + 0.4 * label.score + Math.min(0.1, num.margin) - Math.abs(frac - 0.28) * 0.08,
      });
    }
  }
  return readings;
}

export function readPanel(imageData, ref, options = {}) {
  if (!imageData?.data || !ref?.word || !ref?.num) return [];
  const allowed = new Set(resolveTarget(options.target).spec.keys);
  const tone = buildToneMap(imageData, options.theme === "warm" || options.theme === "neutral" ? options.theme : "auto");
  const labels = collectRailLabels(tone, ref, pickAdaptiveCuts(tone.edge, tone.W, tone.H, options.thresholds));
  const found = [];
  for (const label of labels) {
    if (label.key !== "_ignore" && allowed.has(label.key)) {
      for (const r of readValueAdaptive(tone, label, labels, ref)) found.push(r);
    }
  }
  const best = [];
  for (const key of new Set(found.map((e) => e.key))) {
    const grp = found.filter((e) => e.key === key);
    for (const c of grp) c.ocrMeta.votes = grp.filter((o) => o.rawText === c.rawText).length;
    grp.sort((a, b) => b.score + b.ocrMeta.votes * 0.045 - (a.score + a.ocrMeta.votes * 0.045));
    grp[0].ocrMeta.conflict = grp.some((o) => o.rawText !== grp[0].rawText && o.ocrMeta.votes >= 2);
    best.push(grp[0]);
  }
  return best.sort((a, b) => a.ocrSlice.y - b.ocrSlice.y);
}
