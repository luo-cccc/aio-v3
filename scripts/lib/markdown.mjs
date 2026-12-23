/**
 * Zero-dependency frontmatter v2 + structured War-Codex Markdown parser for guide articles.
 */

const CALLOUT_DIRECTIVES = new Set(["verdict", "tip", "warn", "pending"]);
const CALLOUT_DEFAULT_TITLES = Object.freeze({
  verdict: "实战结论",
  tip: "实战提示",
  warn: "避坑提醒",
  pending: "待实测核验",
});
const BLOCK_DIRECTIVES = new Set(["stage-compare", "chain", "loadout"]);
const ALLOWED_CALC_MODES = new Set(["pve", "pvp-offense", "pvp-defense", "heal"]);
const ALLOWED_CALC_ATTRS = new Set(["mode", "pathway", "target", "label", "open"]);

const ZOOM_ICON_SVG =
  '<svg class="ui-icon figure-zoom-btn__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5"></circle><line x1="20" y1="20" x2="15.6" y2="15.6"></line><line x1="11" y1="8.2" x2="11" y2="13.8"></line><line x1="8.2" y1="11" x2="13.8" y2="11"></line></svg>';

const COPY_ICON_SVG =
  '<svg class="ui-icon btn-copy__icon btn-copy__icon--default" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="12" height="12" rx="1.5"></rect><path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 3h9a1.5 1.5 0 0 1 1.5 1.5V5"></path></svg>';

const CHECK_ICON_SVG =
  '<svg class="ui-icon btn-copy__icon btn-copy__icon--done" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="5 12.5 10 17.5 19.5 7.5"></polyline></svg>';

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatFigureIndex(index) {
  return `图 ${String(Math.max(1, Number(index) || 1)).padStart(2, "0")}`;
}

export function isBreakoutDimensions(dims) {
  const w = Number(dims?.width);
  const h = Number(dims?.height);
  return Number.isFinite(w) && Number.isFinite(h) && w >= 1200 && h > 0 && w / h >= 1.55;
}

export function buildCalculatorHref(params = {}, guideId = "") {
  const qs = new URLSearchParams();
  if (params.mode) qs.set("mode", String(params.mode).trim());
  if (params.pathway) qs.set("pathway", String(params.pathway).trim());
  if (params.target) qs.set("target", String(params.target).trim());
  const from = String(params.from || guideId || "").trim();
  if (from) qs.set("from", from);
  if (params.open) qs.set("open", String(params.open).trim());
  const query = qs.toString();
  return query ? `calculator.html?${query}` : "calculator.html";
}

export function renderEmbeddedComboCard(combo, { codeId, theme = "demoness" } = {}) {
  const resolvedCodeId = codeId || `combo-code-${combo.id}`;
  const isSinger = theme === "singer" || combo.classId === "singer";
  const isSpectator = theme === "spectator" || combo.classId === "spectator";
  const isSeer = theme === "seer" || combo.classId === "seer";
  const hasCode = Boolean(String(combo.code || "").trim());
  const summary = combo.scenario || combo.summary || "";
  const metaParts = [combo.version, combo.updated].filter(Boolean);
  const cardMod = isSinger ? " md-combo-card--gold" : isSpectator ? " md-combo-card--spectator" : isSeer ? " md-combo-card--seer" : "";
  const tagMod = isSinger ? "meta-tag--gold" : isSpectator ? "meta-tag--astral" : isSeer ? "meta-tag--seer" : "meta-tag--crimson";

  return `<aside class="md-combo-card${cardMod}" role="note" data-combo-embed="${escapeHtml(combo.id)}">
  <div class="md-combo-card__info">
    <div class="md-combo-card__head">
      <p class="md-combo-card__title">${escapeHtml(combo.title)}</p>
      ${combo.status ? `<span class="meta-tag ${tagMod}">${escapeHtml(combo.status)}</span>` : ""}
    </div>
    ${summary ? `<p class="md-combo-card__summary">${escapeHtml(summary)}</p>` : ""}
    <div class="md-combo-card__foot">
      ${metaParts.length ? `<span class="md-combo-card__meta">${escapeHtml(metaParts.join(" · "))}</span>` : ""}
      <a class="md-combo-card__link" href="combos.html#combo-${escapeHtml(combo.id)}">在连招库查看 →</a>
    </div>
  </div>
  <div class="md-combo-card__action">
    <div class="combo-row__code-wrap" role="region" aria-label="${escapeHtml(combo.title)} 导入码" tabindex="0">
      ${
        hasCode
          ? `<code class="combo-row__code" id="${escapeHtml(resolvedCodeId)}">${escapeHtml(combo.code)}</code>`
          : `<code class="combo-row__code combo-row__code--pending" id="${escapeHtml(resolvedCodeId)}">实测整理中（暂未录入导入码）</code>`
      }
    </div>
    <span class="copy-control">
      ${
        hasCode
          ? `<button type="button" class="btn-copy${isSinger ? " btn-copy--gold" : ""}" data-copy-target="${escapeHtml(resolvedCodeId)}" aria-label="复制连招码：${escapeHtml(combo.title)}">${COPY_ICON_SVG}${CHECK_ICON_SVG}<span>复制连招码</span></button>`
          : `<button type="button" class="btn-copy${isSinger ? " btn-copy--gold" : ""}" disabled aria-disabled="true" aria-label="暂未录入连招码：${escapeHtml(combo.title)}">${COPY_ICON_SVG}${CHECK_ICON_SVG}<span>暂未录入</span></button>`
      }
      <span class="copy-tip" role="status"></span>
    </span>
  </div>
</aside>`;
}

function normalizeNewlines(source) {
  return String(source ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");
}

function stripInlineYamlComment(raw) {
  const text = String(raw ?? "");
  let quote = null;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote === '"' && ch === "\\") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        if (quote === "'" && text[i + 1] === "'") {
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#" && (i === 0 || /\s/.test(text[i - 1]))) {
      return text.slice(0, i).trim();
    }
  }
  return text.trim();
}

function unquoteScalar(raw, fileLabel, lineNumber) {
  const trimmed = stripInlineYamlComment(raw);
  if (!trimmed) return "";

  if (trimmed.startsWith('"')) {
    if (!trimmed.endsWith('"') || trimmed.length < 2) {
      throw new Error(`Unterminated double-quoted string in ${fileLabel}:${lineNumber}`);
    }
    const inner = trimmed.slice(1, -1);
    return inner.replace(/\\(["\\ntr])/g, (_, ch) => {
      if (ch === "n") return "\n";
      if (ch === "t") return "\t";
      if (ch === "r") return "\r";
      return ch;
    });
  }

  if (trimmed.startsWith("'")) {
    if (!trimmed.endsWith("'") || trimmed.length < 2) {
      throw new Error(`Unterminated single-quoted string in ${fileLabel}:${lineNumber}`);
    }
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }

  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function parseInlineArray(raw, fileLabel, lineNumber) {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];

  const items = [];
  let current = "";
  let quote = null;
  let escaped = false;

  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (quote === '"' && ch === "\\") {
      current += ch;
      escaped = true;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) {
        if (quote === "'" && inner[i + 1] === "'") {
          current += "'";
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ",") {
      const piece = current.trim();
      if (piece) items.push(unquoteScalar(piece, fileLabel, lineNumber));
      current = "";
      continue;
    }
    current += ch;
  }

  if (quote) {
    throw new Error(`Unterminated quoted array item in ${fileLabel}:${lineNumber}`);
  }
  const tail = current.trim();
  if (tail) items.push(unquoteScalar(tail, fileLabel, lineNumber));
  return items;
}

function getLeadingIndent(rawLine) {
  const match = rawLine.match(/^[ \t]*/);
  return match ? match[0].length : 0;
}

export function parseFrontmatter(source, fileLabel = "<input>") {
  const text = normalizeNewlines(source);
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") {
    throw new Error(`Missing opening frontmatter delimiter '---' in ${fileLabel}:1`);
  }

  let endIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") {
      endIndex = i;
      break;
    }
  }
  if (endIndex === -1) {
    throw new Error(`Missing closing frontmatter delimiter '---' in ${fileLabel}`);
  }

  const data = {};
  let activeArrayKey = null;
  let activeObjectKey = null;
  let activeObjectIndent = 0;

  for (let i = 1; i < endIndex; i += 1) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed || trimmed.startsWith("#")) continue;

    const indent = getLeadingIndent(rawLine);

    // 1. Indented key-value entry belonging to an active 1-level map (e.g. calcPreset / stageCompare)
    if (indent > 0 && activeObjectKey) {
      if (trimmed.startsWith("- ")) {
        throw new Error(
          `Nested list inside frontmatter object '${activeObjectKey}' is not supported in ${fileLabel}:${lineNumber}`,
        );
      }
      if (indent > activeObjectIndent) {
        throw new Error(`Nested frontmatter object (>= 2 levels) is not supported in ${fileLabel}:${lineNumber}`);
      }
      if (indent < activeObjectIndent) {
        throw new Error(`Inconsistent frontmatter indentation in ${fileLabel}:${lineNumber}`);
      }
      const colonIdx = trimmed.indexOf(":");
      if (colonIdx <= 0) {
        throw new Error(`Malformed frontmatter object entry in ${fileLabel}:${lineNumber}: ${rawLine}`);
      }
      const subKey = trimmed.slice(0, colonIdx).trim();
      if (!/^[A-Za-z_][\w-]*$/.test(subKey)) {
        throw new Error(`Invalid frontmatter key '${activeObjectKey}.${subKey}' in ${fileLabel}:${lineNumber}`);
      }
      if (Object.hasOwn(data[activeObjectKey], subKey)) {
        throw new Error(`Duplicate frontmatter key '${activeObjectKey}.${subKey}' in ${fileLabel}:${lineNumber}`);
      }
      const subVal = stripInlineYamlComment(trimmed.slice(colonIdx + 1));
      if (!subVal) {
        // Reject level-2 nested structures if next non-empty line is indented further
        for (let j = i + 1; j < endIndex; j += 1) {
          const probe = lines[j].trim();
          if (!probe || probe.startsWith("#")) continue;
          if (getLeadingIndent(lines[j]) > activeObjectIndent) {
            throw new Error(
              `Nested frontmatter object (>= 2 levels) under '${activeObjectKey}.${subKey}' is not supported in ${fileLabel}:${j + 1}`,
            );
          }
          break;
        }
        data[activeObjectKey][subKey] = "";
      } else if (subVal.startsWith("[") || subVal.startsWith("{")) {
        throw new Error(
          `Complex inline value under frontmatter object '${activeObjectKey}.${subKey}' is not supported in ${fileLabel}:${lineNumber}`,
        );
      } else {
        data[activeObjectKey][subKey] = unquoteScalar(subVal, fileLabel, lineNumber);
      }
      continue;
    }

    // 2. Multiline array item (`- item` or `  - item`)
    if (/^\s+-\s+/.test(rawLine) || rawLine.startsWith("- ")) {
      if (!activeArrayKey) {
        throw new Error(`Unexpected list item without key in ${fileLabel}:${lineNumber}`);
      }
      const itemRaw = trimmed.slice(2).trim();
      data[activeArrayKey].push(unquoteScalar(itemRaw, fileLabel, lineNumber));
      continue;
    }

    if (indent > 0) {
      throw new Error(`Unexpected indented frontmatter line in ${fileLabel}:${lineNumber}: ${rawLine}`);
    }

    activeArrayKey = null;
    activeObjectKey = null;
    activeObjectIndent = 0;

    const colonIdx = rawLine.indexOf(":");
    if (colonIdx <= 0) {
      throw new Error(`Malformed frontmatter entry in ${fileLabel}:${lineNumber}: ${rawLine}`);
    }

    const key = rawLine.slice(0, colonIdx).trim();
    if (!/^[A-Za-z_][\w-]*$/.test(key)) {
      throw new Error(`Invalid frontmatter key '${key}' in ${fileLabel}:${lineNumber}`);
    }
    if (Object.hasOwn(data, key)) {
      throw new Error(`Duplicate frontmatter key '${key}' in ${fileLabel}:${lineNumber}`);
    }

    const rawValue = stripInlineYamlComment(rawLine.slice(colonIdx + 1));
    if (!rawValue) {
      // Peek ahead to determine whether this introduces a multiline array or a 1-level indented map.
      let nextKind = "empty";
      let nextIndent = 0;
      for (let j = i + 1; j < endIndex; j += 1) {
        const probe = lines[j].trim();
        if (!probe || probe.startsWith("#")) continue;
        if (/^\s*-\s+/.test(lines[j])) {
          nextKind = "array";
        } else {
          const probeIndent = getLeadingIndent(lines[j]);
          if (probeIndent > 0 && probe.includes(":")) {
            nextKind = "object";
            nextIndent = probeIndent;
          }
        }
        break;
      }
      if (nextKind === "array") {
        data[key] = [];
        activeArrayKey = key;
      } else if (nextKind === "object") {
        data[key] = {};
        activeObjectKey = key;
        activeObjectIndent = nextIndent;
      } else {
        data[key] = "";
      }
      continue;
    }

    if (rawValue.startsWith("[")) {
      if (!rawValue.endsWith("]")) {
        throw new Error(`Unterminated inline array for '${key}' in ${fileLabel}:${lineNumber}`);
      }
      data[key] = parseInlineArray(rawValue, fileLabel, lineNumber);
    } else {
      data[key] = unquoteScalar(rawValue, fileLabel, lineNumber);
    }
  }

  return {
    data,
    body: lines.slice(endIndex + 1).join("\n"),
    bodyStartLine: endIndex + 2,
  };
}

export function validateMarkdownUrl(rawUrl, fileLabel, kind = "link") {
  const url = String(rawUrl ?? "").trim();
  if (!url) {
    throw new Error(`Empty ${kind} URL in ${fileLabel}`);
  }
  const compact = url.replace(/[\u0000-\u0020]+/g, "");
  if (/^(?:javascript|vbscript|data|file):/i.test(compact)) {
    throw new Error(`Disallowed ${kind} URL protocol in ${fileLabel}: ${url}`);
  }
  if (/C:\\Users\\|file:\/\//i.test(url)) {
    throw new Error(`Local filesystem path in ${kind} URL in ${fileLabel}: ${url}`);
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(compact)) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(`Malformed ${kind} URL in ${fileLabel}: ${url}`);
    }
    if (parsed.protocol !== "https:") {
      throw new Error(`External ${kind} URL must use HTTPS in ${fileLabel}: ${url}`);
    }
    return parsed.href;
  }
  if (url.startsWith("//")) {
    throw new Error(`Protocol-relative ${kind} URL is not allowed in ${fileLabel}: ${url}`);
  }
  return url;
}

function parseStandaloneImageLine(line, fileLabel) {
  const trimmed = line.trim();
  const match = trimmed.match(/^!\[([^\]]*)\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'))?\s*\)$/);
  if (!match) return null;

  const alt = match[1].trim();
  const srcRaw = (match[2] || match[3] || "").trim();
  const src = validateMarkdownUrl(srcRaw, fileLabel, "image");
  const captionRaw = match[4] ?? match[5] ?? "";
  const caption = captionRaw.replace(/\\(["'\\])/g, "$1").trim();

  return { src, alt, caption };
}

function stripInlineMarkdown(text) {
  return String(text ?? "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function estimateReadingMinutes(markdownBody) {
  const text = String(markdownBody ?? "")
    .replace(/^:::.*$/gm, " ")
    .replace(/^```.*$/gm, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_>#|]/g, " ");

  const cjkMatches = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g);
  const wordMatches = text.match(/[A-Za-z0-9]+(?:[._'-][A-Za-z0-9]+)*/g);
  const units = (cjkMatches ? cjkMatches.length : 0) + (wordMatches ? wordMatches.length : 0);
  return Math.max(1, Math.ceil(units / 450));
}

export function renderInlineMarkdown(text, fileLabel = "<input>") {
  const source = String(text ?? "");
  const tokens = [];
  const stash = (html) => {
    const id = `\u0000TOK${tokens.length}\u0000`;
    tokens.push(html);
    return id;
  };

  // 1. Extract inline code spans first so formatting inside code is untouched.
  let working = source.replace(/`([^`\n]+)`/g, (_, code) =>
    stash(`<code>${escapeHtml(code)}</code>`),
  );

  // 2. Extract inline links [label](url).
  working = working.replace(/\[([^\]]+)\]\(\s*(?:<([^>]+)>|([^\s)]+))\s*\)/g, (_, label, angleUrl, bareUrl) => {
    const safeUrl = validateMarkdownUrl(angleUrl || bareUrl, fileLabel, "link");
    const isExternal = safeUrl.startsWith("https://");
    const attrs = isExternal ? ' target="_blank" rel="noreferrer"' : "";
    const renderedLabel = renderEmphasis(escapeHtml(label));
    return stash(`<a href="${escapeHtml(safeUrl)}"${attrs}>${renderedLabel}</a>`);
  });

  // 3. Escape all remaining raw HTML and apply bold / italic formatting.
  working = renderEmphasis(escapeHtml(working));

  // 4. Restore stashed inline code and link tokens.
  return working.replace(/\u0000TOK(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
}

function renderEmphasis(escapedText) {
  return escapedText
    .replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+?)\*/g, "<em>$1</em>");
}

function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function hasUnescapedTrailingPipe(str) {
  if (!str.endsWith("|")) return false;
  let backslashes = 0;
  for (let i = str.length - 2; i >= 0 && str[i] === "\\"; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 0;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (hasUnescapedTrailingPipe(trimmed)) trimmed = trimmed.slice(0, -1);

  const cells = [];
  let current = "";
  let codeTickLen = 0;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];

    if (ch === "`") {
      let run = 1;
      while (i + run < trimmed.length && trimmed[i + run] === "`") {
        run += 1;
      }
      if (codeTickLen === 0) {
        codeTickLen = run;
      } else if (run === codeTickLen) {
        codeTickLen = 0;
      }
      current += "`".repeat(run);
      i += run - 1;
      continue;
    }

    if (codeTickLen === 0 && ch === "\\" && i + 1 < trimmed.length) {
      const next = trimmed[i + 1];
      if (next === "|") {
        current += "|";
        i += 1;
        continue;
      }
      if (next === "\\") {
        current += "\\\\";
        i += 1;
        continue;
      }
    }

    if (codeTickLen === 0 && ch === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }

    current += ch;
  }

  cells.push(current.trim());
  return cells;
}

/**
 * Split directive row fields using fullwidth `｜` (or unescaped ASCII `|`, preserving `\|`).
 */
function splitDirectiveFields(rawLine) {
  const text = String(rawLine ?? "").trim();
  const hasFullwidth = text.includes("｜");
  const fields = [];
  let current = "";

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length && (text[i + 1] === "|" || text[i + 1] === "｜")) {
      current += text[i + 1];
      i += 1;
      continue;
    }
    if (hasFullwidth ? ch === "｜" : ch === "|") {
      fields.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  fields.push(current.trim());
  return fields;
}

function parseDirectiveAttrs(rawArgs, fileLabel, lineNumber) {
  const input = String(rawArgs ?? "").trim();
  const attrs = {};
  let i = 0;

  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i])) i += 1;
    if (i >= input.length) break;

    const keyStart = i;
    while (i < input.length && /[A-Za-z0-9_-]/.test(input[i])) i += 1;
    const key = input.slice(keyStart, i);
    if (!key || input[i] !== "=") {
      throw new Error(`Malformed :::calc-link attribute near '${input.slice(keyStart)}' in ${fileLabel}:${lineNumber}`);
    }
    if (!ALLOWED_CALC_ATTRS.has(key)) {
      throw new Error(`Unknown :::calc-link attribute '${key}' in ${fileLabel}:${lineNumber}`);
    }
    if (Object.hasOwn(attrs, key)) {
      throw new Error(`Duplicate :::calc-link attribute '${key}' in ${fileLabel}:${lineNumber}`);
    }
    i += 1; // skip '='

    let value = "";
    const ch = input[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let closed = false;
      while (i < input.length) {
        if (quote === '"' && input[i] === "\\" && i + 1 < input.length) {
          value += input[i + 1];
          i += 2;
          continue;
        }
        if (input[i] === quote) {
          closed = true;
          i += 1;
          break;
        }
        value += input[i];
        i += 1;
      }
      if (!closed) {
        throw new Error(`Unterminated quoted value for '${key}' in :::calc-link (${fileLabel}:${lineNumber})`);
      }
    } else {
      const valStart = i;
      while (i < input.length && !/\s/.test(input[i])) i += 1;
      value = input.slice(valStart, i);
      if (!value) {
        throw new Error(`Missing value for '${key}' in :::calc-link (${fileLabel}:${lineNumber})`);
      }
    }
    attrs[key] = value.trim();
  }

  return attrs;
}

function isBlockStarter(lines, index, fileLabel) {
  const line = lines[index];
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^```/.test(trimmed)) return true;
  if (/^:::/.test(trimmed)) return true;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^>\s?/.test(trimmed)) return true;
  if (/^[-*+]\s+/.test(trimmed)) return true;
  if (/^\d+\.\s+/.test(trimmed)) return true;
  if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) return true;
  if (parseStandaloneImageLine(trimmed, fileLabel)) return true;
  if (trimmed.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
    return true;
  }
  return false;
}

function slugifyHeading(title, fallbackIndex, usedIds) {
  const base =
    String(title ?? "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || `section-${fallbackIndex}`;

  let candidate = base;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function renderSingleFigureHtml(figure, { dimsMap, figureIndex, allowBreakout }) {
  const altText = figure.alt || figure.caption || "攻略配图";
  const captionText = figure.caption || figure.alt || "";
  const zoomCaption = figure.caption || figure.alt || "攻略配图";
  const indexLabel = formatFigureIndex(figureIndex);
  const indexHtml = `<span class="article-figure__index tabular-nums">${escapeHtml(indexLabel)}</span>`;
  const captionHtml = captionText
    ? `<span class="article-figure__caption">${escapeHtml(captionText)}</span>`
    : '<span class="article-figure__caption"></span>';
  const zoomBtnHtml = `<button type="button" class="figure-zoom-btn" data-lightbox-src="${escapeHtml(figure.src)}" data-lightbox-alt="${escapeHtml(altText)}" data-lightbox-caption="${escapeHtml(zoomCaption)}" aria-label="查看大图：${escapeHtml(zoomCaption)}">${ZOOM_ICON_SVG}<span>查看大图</span></button>`;
  const dims = dimsMap instanceof Map ? dimsMap.get(figure.src) : null;
  const imgWidth = Number(dims?.width) > 0 ? Number(dims.width) : 1280;
  const imgHeight = Number(dims?.height) > 0 ? Number(dims.height) : 720;
  const breakoutClass = allowBreakout && isBreakoutDimensions(dims) ? " article-figure--breakout" : "";

  return `<figure class="article-figure${breakoutClass}"><div class="article-figure__frame"><img src="${escapeHtml(figure.src)}" alt="${escapeHtml(altText)}" class="article-figure__img" width="${imgWidth}" height="${imgHeight}" decoding="async" /></div><figcaption class="article-figure__bar">${indexHtml}${captionHtml}${zoomBtnHtml}</figcaption></figure>`;
}

function renderStageCompareDirective(heading, innerLines, fileLabel, startLine) {
  const rows = [];
  for (let idx = 0; idx < innerLines.length; idx += 1) {
    const trimmed = innerLines[idx].trim();
    if (!trimmed) continue;
    const itemMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (!itemMatch) {
      throw new Error(
        `:::stage-compare lines must start with '- ' in ${fileLabel}:${startLine + idx + 1}`,
      );
    }
    const parts = splitDirectiveFields(itemMatch[1]);
    if (parts.length < 2 || parts.length > 3) {
      throw new Error(
        `:::stage-compare row must have 2 or 3 '｜'-separated segments (标题｜状态标｜要点) in ${fileLabel}:${startLine + idx + 1}`,
      );
    }
    const title = parts[0];
    const meta = parts.length === 3 ? parts[1] : "";
    const body = parts.length === 3 ? parts[2] : parts[1];
    if (!title || !body) {
      throw new Error(`:::stage-compare row requires non-empty title and body in ${fileLabel}:${startLine + idx + 1}`);
    }
    rows.push({ title, meta, body });
  }

  if (rows.length !== 2) {
    throw new Error(`:::stage-compare requires exactly 2 comparison rows (got ${rows.length}) in ${fileLabel}:${startLine}`);
  }

  // Zero-Eyebrow contract: title strictly on top, status badge after/below.
  const colsHtml = rows
    .map((item, idx) => {
      const side = idx === 0 ? "left" : "right";
      return `<div class="stage-compare__col stage-compare__col--${side}"><div class="stage-compare__col-head"><p class="stage-compare__title">${renderInlineMarkdown(item.title, fileLabel)}</p>${item.meta ? `<span class="stage-compare__meta">${escapeHtml(item.meta)}</span>` : ""}</div><p class="stage-compare__body">${renderInlineMarkdown(item.body, fileLabel)}</p></div>`;
    })
    .join("");

  const ariaLabel = heading || "双阶段对照";
  const headHtml = heading
    ? `<div class="stage-compare__head"><p class="stage-compare__heading">${escapeHtml(heading)}</p></div>`
    : "";
  return `<section class="stage-compare" aria-label="${escapeHtml(ariaLabel)}">${headHtml}<div class="stage-compare__grid">${colsHtml}</div></section>`;
}

function renderChainDirective(heading, innerLines, fileLabel, startLine) {
  const nonEmpty = innerLines.map((l) => l.trim()).filter(Boolean);
  const steps = [];

  for (const line of nonEmpty) {
    const bulletMatch = line.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      const parts = splitDirectiveFields(bulletMatch[1]);
      steps.push({
        name: parts[0] || "",
        note: parts.slice(1).join(" · "),
      });
    } else if (line.includes("->") || line.includes("→")) {
      const chunks = line.split(/\s*(?:->|→)\s*/).map((s) => s.trim()).filter(Boolean);
      for (const chunk of chunks) {
        const parts = splitDirectiveFields(chunk);
        steps.push({
          name: parts[0] || "",
          note: parts.slice(1).join(" · "),
        });
      }
    } else {
      const parts = splitDirectiveFields(line);
      steps.push({
        name: parts[0] || "",
        note: parts.slice(1).join(" · "),
      });
    }
  }

  const validSteps = steps.filter((s) => s.name);
  if (validSteps.length < 2) {
    throw new Error(`:::chain requires at least 2 steps in ${fileLabel}:${startLine}`);
  }

  const itemsHtml = validSteps
    .map(
      (step) =>
        `<li class="skill-chain__step"><span class="skill-chain__name">${renderInlineMarkdown(step.name, fileLabel)}</span>${step.note ? `<span class="skill-chain__note">${renderInlineMarkdown(step.note, fileLabel)}</span>` : ""}</li>`,
    )
    .join("");

  return `<div class="skill-chain-box">${heading ? `<p class="skill-chain-box__title">${escapeHtml(heading)}</p>` : ""}<ol class="skill-chain">${itemsHtml}</ol></div>`;
}

function renderLoadoutDirective(heading, innerLines, fileLabel, startLine) {
  const items = [];
  for (let idx = 0; idx < innerLines.length; idx += 1) {
    const trimmed = innerLines[idx].trim();
    if (!trimmed) continue;
    const itemMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (!itemMatch) {
      throw new Error(`:::loadout lines must start with '- ' in ${fileLabel}:${startLine + idx + 1}`);
    }
    const parts = splitDirectiveFields(itemMatch[1]);
    if (parts.length < 2 || parts.length > 3) {
      throw new Error(
        `:::loadout row must have 2 or 3 '｜'-separated segments (部位｜名称｜机制要点) in ${fileLabel}:${startLine + idx + 1}`,
      );
    }
    const slot = parts[0];
    const name = parts[1];
    const note = parts[2] || "";
    if (!slot || !name) {
      throw new Error(`:::loadout row requires non-empty slot and name in ${fileLabel}:${startLine + idx + 1}`);
    }
    items.push({ slot, name, note });
  }

  if (!items.length) {
    throw new Error(`:::loadout requires at least 1 item in ${fileLabel}:${startLine}`);
  }

  // Zero-Eyebrow contract: item name STRICTLY first, slot label AFTER/BELOW.
  const cardsHtml = items
    .map(
      (item) =>
        `<div class="loadout-item" data-sheen><div class="loadout-item__head"><span class="loadout-item__name">${renderInlineMarkdown(item.name, fileLabel)}</span><span class="loadout-item__slot">${escapeHtml(item.slot)}</span></div>${item.note ? `<p class="loadout-item__note">${renderInlineMarkdown(item.note, fileLabel)}</p>` : ""}</div>`,
    )
    .join("");

  return `<div class="loadout-box">${heading ? `<p class="loadout-box__title">${escapeHtml(heading)}</p>` : ""}<div class="loadout-grid">${cardsHtml}</div></div>`;
}

function renderCalcLinkDirective(rawArgs, fileLabel, lineNumber, state) {
  const attrs = parseDirectiveAttrs(rawArgs, fileLabel, lineNumber);
  if (!attrs.mode || !ALLOWED_CALC_MODES.has(attrs.mode)) {
    throw new Error(
      `:::calc-link requires mode in {pve, pvp-offense, pvp-defense, heal} in ${fileLabel}:${lineNumber}`,
    );
  }
  if (attrs.open && attrs.open !== "import") {
    throw new Error(`:::calc-link open attribute only supports 'import' in ${fileLabel}:${lineNumber}`);
  }

  const modeLabels = {
    pve: "PVE 副本测算",
    "pvp-offense": "PVP 测输出",
    "pvp-defense": "PVP 测坦度",
    heal: "观众 · 治疗",
  };
  const label = attrs.label || `打开 S2 计算器 · ${modeLabels[attrs.mode]}`;
  const href = buildCalculatorHref(attrs, state.guideId);

  const linkRecord = {
    mode: attrs.mode,
    pathway: attrs.pathway || "",
    target: attrs.target || "",
    label,
    open: attrs.open || "",
    href,
    line: lineNumber,
  };
  state.calcLinks.push(linkRecord);
  state.directives.push({ type: "calc-link", ...linkRecord });

  if (typeof state.renderCalcLink === "function") {
    return state.renderCalcLink(linkRecord);
  }

  const metaParts = [modeLabels[attrs.mode]];
  if (attrs.pathway) metaParts.push(attrs.pathway);
  if (attrs.target) metaParts.push(attrs.target);

  return `<aside class="calc-link-card" role="note"><div class="calc-link-card__copy"><p class="calc-link-card__title">${escapeHtml(label)}</p><p class="calc-link-card__meta">${escapeHtml(metaParts.join(" · "))}</p></div><a class="calc-link-card__cta" href="${escapeHtml(href)}">前往 S2 计算器测算 →</a></aside>`;
}

export function renderMarkdownBlocks(lines, fileLabel = "<input>", referencedAssets = new Set(), options = {}) {
  let assetsSet = referencedAssets;
  let opts = options || {};
  if (referencedAssets && !(referencedAssets instanceof Set) && typeof referencedAssets === "object") {
    opts = referencedAssets;
    assetsSet = new Set();
  }

  const dimsMap = opts.imageDimensions;
  const lineOffset = Number(opts.lineOffset) || 1;
  const inDirective = Boolean(opts._inDirective);
  const state = opts._state || {
    imageDimensions: dimsMap,
    combosById: opts.combosById || null,
    renderCombo: opts.renderCombo || null,
    renderCalcLink: opts.renderCalcLink || null,
    guideId: String(opts.guideId || "").trim(),
    theme: opts.theme || "demoness",
    tocDepth: Number(opts.tocDepth) === 3 ? 3 : 2,
    figureCounter: Number(opts.figureCounterStart) || 0,
    inlineComboIds: [],
    comboCounts: new Map(),
    calcLinks: [],
    directives: [],
    usedIds: new Set(),
  };
  const subsections = opts._subsections || null;

  const html = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();
    const currentLineNo = lineOffset + i;

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([A-Za-z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1];
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const langAttr = lang ? ` class="language-${escapeHtml(lang)}"` : "";
      html.push(`<pre><code${langAttr}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // Custom War-Codex `:::` directives
    if (trimmed.startsWith(":::")) {
      if (trimmed === ":::") {
        throw new Error(`Unexpected closing ':::' directive in ${fileLabel}:${currentLineNo}`);
      }
      const dirMatch = trimmed.match(/^:::([a-z][a-z0-9-]*)(?:\s+(.*))?$/);
      if (!dirMatch) {
        throw new Error(`Malformed markdown directive '${trimmed}' in ${fileLabel}:${currentLineNo}`);
      }
      const directiveName = dirMatch[1];
      const directiveArg = (dirMatch[2] || "").trim();

      // Single-line self-closing: :::combo <comboId>
      if (directiveName === "combo") {
        if (!/^[A-Za-z0-9_-]+$/.test(directiveArg)) {
          throw new Error(`:::combo requires a single valid comboId in ${fileLabel}:${currentLineNo}`);
        }
        const occurrence = (state.comboCounts.get(directiveArg) || 0) + 1;
        state.comboCounts.set(directiveArg, occurrence);
        const codeId = occurrence === 1 ? `combo-code-${directiveArg}` : `combo-code-${directiveArg}-${occurrence}`;
        state.inlineComboIds.push(directiveArg);
        state.directives.push({ type: "combo", comboId: directiveArg, occurrence, codeId, line: currentLineNo });

        if (typeof state.renderCombo === "function") {
          html.push(state.renderCombo({ comboId: directiveArg, occurrence, codeId, theme: state.theme }));
        } else if (state.combosById instanceof Map && state.combosById.has(directiveArg)) {
          html.push(renderEmbeddedComboCard(state.combosById.get(directiveArg), { codeId, theme: state.theme }));
        } else {
          html.push(
            `<div class="md-combo-slot" data-combo-slot="${escapeHtml(directiveArg)}" data-combo-code-id="${escapeHtml(codeId)}"></div>`,
          );
        }
        i += 1;
        continue;
      }

      // Single-line self-closing: :::calc-link mode=... pathway=... target=... label="..."
      if (directiveName === "calc-link") {
        html.push(renderCalcLinkDirective(directiveArg, fileLabel, currentLineNo, state));
        i += 1;
        continue;
      }

      if (!CALLOUT_DIRECTIVES.has(directiveName) && !BLOCK_DIRECTIVES.has(directiveName)) {
        throw new Error(`Unknown markdown directive ':::${directiveName}' in ${fileLabel}:${currentLineNo}`);
      }
      if (inDirective) {
        throw new Error(`Nested container directive ':::${directiveName}' is not allowed in ${fileLabel}:${currentLineNo}`);
      }

      const innerLines = [];
      let closed = false;
      let innerFence = false;
      const startLine = currentLineNo;
      i += 1;
      while (i < lines.length) {
        const innerTrimmed = lines[i].trim();
        if (/^```/.test(innerTrimmed)) {
          innerFence = !innerFence;
        }
        if (!innerFence && innerTrimmed === ":::") {
          closed = true;
          i += 1;
          break;
        }
        innerLines.push(lines[i]);
        i += 1;
      }
      if (!closed) {
        throw new Error(`Unclosed directive ':::${directiveName}' opened at ${fileLabel}:${startLine}`);
      }

      if (CALLOUT_DIRECTIVES.has(directiveName)) {
        const title = directiveArg || CALLOUT_DEFAULT_TITLES[directiveName];
        const innerHtml = renderMarkdownBlocks(innerLines, fileLabel, assetsSet, {
          ...opts,
          lineOffset: startLine + 1,
          _state: state,
          _inDirective: true,
        });
        const pendingBadge =
          directiveName === "pending" && title !== "待实测核验"
            ? '<span class="md-callout__badge">待实测核验</span>'
            : "";
        html.push(
          `<aside class="md-callout md-callout--${directiveName}" role="note"><div class="md-callout__head"><p class="md-callout__title">${escapeHtml(title)}</p>${pendingBadge}</div><div class="md-callout__body">${innerHtml}</div></aside>`,
        );
        state.directives.push({ type: directiveName, title, line: startLine });
        continue;
      }

      if (directiveName === "stage-compare") {
        html.push(renderStageCompareDirective(directiveArg, innerLines, fileLabel, startLine));
        state.directives.push({ type: "stage-compare", title: directiveArg, line: startLine });
        continue;
      }

      if (directiveName === "chain") {
        html.push(renderChainDirective(directiveArg, innerLines, fileLabel, startLine));
        state.directives.push({ type: "chain", title: directiveArg, line: startLine });
        continue;
      }

      if (directiveName === "loadout") {
        html.push(renderLoadoutDirective(directiveArg, innerLines, fileLabel, startLine));
        state.directives.push({ type: "loadout", title: directiveArg, line: startLine });
        continue;
      }
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      html.push("<hr />");
      i += 1;
      continue;
    }

    // Headings (# - ######); h1/h2 inside prose demote to h3 to preserve page heading hierarchy
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+?)(?:\s+\{#([A-Za-z0-9_-]+)\})?\s*$/);
    if (headingMatch) {
      const level = Math.max(3, headingMatch[1].length);
      const text = headingMatch[2].trim();
      let customId = headingMatch[3] || "";
      if (customId) {
        if (state.usedIds.has(customId)) {
          throw new Error(`Duplicate heading id '${customId}' in ${fileLabel}:${currentLineNo}`);
        }
        state.usedIds.add(customId);
      } else if (level === 3 && state.tocDepth === 3 && subsections) {
        customId = slugifyHeading(stripInlineMarkdown(text), subsections.length + 1, state.usedIds);
        state.usedIds.add(customId);
      }
      if (level === 3 && state.tocDepth === 3 && customId && subsections) {
        subsections.push({ id: customId, title: stripInlineMarkdown(text) });
      }
      const idAttr = customId ? ` id="${escapeHtml(customId)}"` : "";
      html.push(`<h${level}${idAttr}>${renderInlineMarkdown(text, fileLabel)}</h${level}>`);
      i += 1;
      continue;
    }

    // Standalone image block inside body prose (consecutive lines auto-merge into dual-plate breakout grid)
    const firstFigure = parseStandaloneImageLine(trimmed, fileLabel);
    if (firstFigure) {
      const figureRun = [firstFigure];
      i += 1;
      while (i < lines.length && lines[i].trim() !== "") {
        const nextFigure = parseStandaloneImageLine(lines[i], fileLabel);
        if (!nextFigure) break;
        figureRun.push(nextFigure);
        i += 1;
      }

      for (const fig of figureRun) {
        if (fig.src.startsWith("assets/")) assetsSet.add(fig.src);
      }

      if (figureRun.length >= 2) {
        const platesHtml = figureRun
          .map((fig) => {
            state.figureCounter += 1;
            return renderSingleFigureHtml(fig, {
              dimsMap,
              figureIndex: state.figureCounter,
              allowBreakout: false,
            });
          })
          .join("");
        html.push(`<div class="figure-grid figure-grid--multi figure-breakout">${platesHtml}</div>`);
      } else {
        state.figureCounter += 1;
        html.push(
          renderSingleFigureHtml(figureRun[0], {
            dimsMap,
            figureIndex: state.figureCounter,
            allowBreakout: true,
          }),
        );
      }
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const quoteText = quoteLines.filter(Boolean).join(" ");
      html.push(`<blockquote><p>${renderInlineMarkdown(quoteText, fileLabel)}</p></blockquote>`);
      continue;
    }

    // Pipe table (auto-routed by column count: 2-4 cols stack with data-label, >=5 cols scroll region)
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const headerLabels = headers.map((cell) => stripInlineMarkdown(cell));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }

      const isStack = headers.length >= 2 && headers.length <= 4;
      const isScroll = headers.length >= 5;
      const wrapOpen = isScroll
        ? '<div class="table-wrap table-wrap--scroll" role="region" tabindex="0" aria-label="宽幅数据对比表（可横向滑动）">'
        : isStack
          ? '<div class="table-wrap table-wrap--stack">'
          : '<div class="table-wrap">';

      const headHtml = headers.map((cell) => `<th>${renderInlineMarkdown(cell, fileLabel)}</th>`).join("");
      const bodyRowsHtml = rows
        .map((row) => {
          const cells = headers
            .map((_, colIdx) => {
              const labelAttr = isStack ? ` data-label="${escapeHtml(headerLabels[colIdx] || "")}"` : "";
              return `<td${labelAttr}>${renderInlineMarkdown(row[colIdx] ?? "", fileLabel)}</td>`;
            })
            .join("");
          return `<tr>${cells}</tr>`;
        })
        .join("");
      html.push(`${wrapOpen}<table><thead><tr>${headHtml}</tr></thead><tbody>${bodyRowsHtml}</tbody></table></div>`);
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i += 1;
      }
      html.push(`<ul>${items.map((item) => `<li>${renderInlineMarkdown(item, fileLabel)}</li>`).join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      html.push(`<ol>${items.map((item) => `<li>${renderInlineMarkdown(item, fileLabel)}</li>`).join("")}</ol>`);
      continue;
    }

    // Paragraph (consume consecutive non-block-starter lines)
    const paraLines = [];
    while (i < lines.length && lines[i].trim() !== "") {
      if (paraLines.length > 0 && isBlockStarter(lines, i, fileLabel)) break;
      paraLines.push(lines[i].trim());
      i += 1;
    }
    html.push(`<p>${renderInlineMarkdown(paraLines.join(" "), fileLabel)}</p>`);
  }

  return html.join("\n");
}

export function parseGuideMarkdown(source, fileLabel = "<input>", options = {}) {
  const { imageDimensions, combosById, renderCombo, renderCalcLink, theme, guideId: fallbackGuideId } = options || {};
  const { data: frontmatter, body, bodyStartLine } = parseFrontmatter(source, fileLabel);
  const lines = body.split("\n");
  const referencedAssets = new Set();

  // Split intro (before first H2) and H2 sections, ignoring H2 inside fenced code blocks or ::: containers.
  const introLines = [];
  const rawSections = [];
  let currentSection = null;
  let inFence = false;
  let inDirectiveBlock = false;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const trimmed = line.trim();
    const absLine = bodyStartLine + idx;

    if (/^```/.test(trimmed)) {
      inFence = !inFence;
    }
    if (!inFence) {
      if (inDirectiveBlock && trimmed === ":::") {
        inDirectiveBlock = false;
      } else if (!inDirectiveBlock && /^:::([a-z][a-z0-9-]*)(?:\s+.*)?$/.test(trimmed)) {
        const dName = trimmed.match(/^:::([a-z][a-z0-9-]*)/)[1];
        if (CALLOUT_DIRECTIVES.has(dName) || BLOCK_DIRECTIVES.has(dName)) {
          inDirectiveBlock = true;
        }
      }
    }

    if (!inFence && !inDirectiveBlock) {
      const h2Match = trimmed.match(/^##\s+(.+?)(?:\s+\{#([A-Za-z0-9_-]+)\})?\s*$/);
      if (h2Match) {
        currentSection = {
          title: h2Match[1].trim(),
          customId: h2Match[2] || "",
          startLine: absLine + 1,
          lines: [],
        };
        rawSections.push(currentSection);
        continue;
      }
    }
    if (currentSection) {
      currentSection.lines.push(line);
    } else {
      introLines.push(line);
    }
  }

  const usedIds = new Set();
  const resolvedSectionIds = rawSections.map((rawSection, idx) => {
    let id = rawSection.customId;
    if (id) {
      if (usedIds.has(id)) {
        throw new Error(`Duplicate section id '${id}' in ${fileLabel}`);
      }
    } else {
      id = slugifyHeading(rawSection.title, idx + 1, usedIds);
    }
    usedIds.add(id);
    return id;
  });

  const sharedState = {
    imageDimensions,
    combosById: combosById || null,
    renderCombo: renderCombo || null,
    renderCalcLink: renderCalcLink || null,
    guideId: String(frontmatter.id || frontmatter.slug || fallbackGuideId || "").trim(),
    theme: theme || (frontmatter.classId === "singer" ? "singer" : "demoness"),
    tocDepth: Number(frontmatter.tocDepth) === 3 ? 3 : 2,
    figureCounter: 0,
    inlineComboIds: [],
    comboCounts: new Map(),
    calcLinks: [],
    directives: [],
    usedIds,
  };

  const introHtml = renderMarkdownBlocks(introLines, fileLabel, referencedAssets, {
    imageDimensions,
    lineOffset: bodyStartLine,
    _state: sharedState,
  });
  const intro = introLines
    .map((line) => line.trim())
    .filter((line) => line && !/^!\[/.test(line) && !/^```/.test(line) && !/^:::/.test(line))
    .map((line) => stripInlineMarkdown(line.replace(/^>\s?/, "")))
    .filter(Boolean)
    .join(" ");

  const sections = rawSections.map((rawSection, idx) => {
    const id = resolvedSectionIds[idx];

    // Extract optional leading blockquote (`lead` / `leadHtml`) and leading standalone images (`figures`).
    let lead = "";
    let leadHtml = "";
    const figures = [];
    let cursor = 0;
    const secLines = rawSection.lines;

    while (cursor < secLines.length) {
      const trimmed = secLines[cursor].trim();
      if (!trimmed) {
        cursor += 1;
        continue;
      }
      if (!lead && /^>\s?/.test(trimmed)) {
        const quoteLines = [];
        while (cursor < secLines.length && /^>\s?/.test(secLines[cursor].trim())) {
          quoteLines.push(secLines[cursor].trim().replace(/^>\s?/, ""));
          cursor += 1;
        }
        const quoteText = quoteLines.filter(Boolean).join(" ");
        lead = stripInlineMarkdown(quoteText);
        leadHtml = renderInlineMarkdown(quoteText, fileLabel);
        continue;
      }
      const figure = parseStandaloneImageLine(trimmed, fileLabel);
      if (figure) {
        if (figure.src.startsWith("assets/")) referencedAssets.add(figure.src);
        sharedState.figureCounter += 1;
        figures.push({
          ...figure,
          index: sharedState.figureCounter,
          indexLabel: formatFigureIndex(sharedState.figureCounter),
        });
        cursor += 1;
        continue;
      }
      break;
    }

    // Mark breakout on single leading 2K figure (multi-figure grids use `.figure-grid--multi.figure-breakout`)
    for (const fig of figures) {
      const dims = imageDimensions instanceof Map ? imageDimensions.get(fig.src) : null;
      fig.breakout = figures.length === 1 && isBreakoutDimensions(dims);
    }

    const subsections = [];
    const bodyHtml = renderMarkdownBlocks(secLines.slice(cursor), fileLabel, referencedAssets, {
      imageDimensions,
      lineOffset: rawSection.startLine + cursor,
      _state: sharedState,
      _subsections: subsections,
    });
    return {
      id,
      title: rawSection.title,
      lead,
      leadHtml,
      figures,
      subsections,
      bodyHtml,
    };
  });

  const readingMinutes = estimateReadingMinutes(body);

  return {
    frontmatter,
    intro,
    introHtml,
    sections,
    readingMinutes,
    figureCount: sharedState.figureCounter,
    inlineComboIds: [...new Set(sharedState.inlineComboIds)],
    calcLinks: sharedState.calcLinks,
    directives: sharedState.directives,
    referencedAssets: [...referencedAssets],
  };
}
