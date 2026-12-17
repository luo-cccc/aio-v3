/**
 * Zero-dependency frontmatter + structured Markdown parser for guide articles.
 */

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeNewlines(source) {
  return String(source ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");
}

function unquoteScalar(raw, fileLabel, lineNumber) {
  const trimmed = raw.trim();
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

  for (let i = 1; i < endIndex; i += 1) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed || trimmed.startsWith("#")) continue;

    if (/^\s+-\s+/.test(rawLine) || rawLine.startsWith("- ")) {
      if (!activeArrayKey) {
        throw new Error(`Unexpected list item without key in ${fileLabel}:${lineNumber}`);
      }
      const itemRaw = trimmed.slice(2).trim();
      data[activeArrayKey].push(unquoteScalar(itemRaw, fileLabel, lineNumber));
      continue;
    }

    activeArrayKey = null;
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

    const rawValue = rawLine.slice(colonIdx + 1).trim();
    if (!rawValue) {
      // May be followed by multiline `- item` list; default empty array if next non-empty line is a list item.
      let isMultilineList = false;
      for (let j = i + 1; j < endIndex; j += 1) {
        const probe = lines[j].trim();
        if (!probe || probe.startsWith("#")) continue;
        isMultilineList = /^\s*-\s+/.test(lines[j]);
        break;
      }
      if (isMultilineList) {
        data[key] = [];
        activeArrayKey = key;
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
    stash(`<code>${escapeHtml(code)}</code>`)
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

function isBlockStarter(lines, index, fileLabel) {
  const line = lines[index];
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^```/.test(trimmed)) return true;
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

export function renderMarkdownBlocks(lines, fileLabel = "<input>", referencedAssets = new Set(), options = {}) {
  let assetsSet = referencedAssets;
  let dimsMap = options?.imageDimensions;
  if (referencedAssets && !(referencedAssets instanceof Set) && typeof referencedAssets === "object") {
    dimsMap = referencedAssets.imageDimensions ?? dimsMap;
    assetsSet = new Set();
  }

  const html = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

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
      const customId = headingMatch[3];
      const idAttr = customId ? ` id="${escapeHtml(customId)}"` : "";
      html.push(`<h${level}${idAttr}>${renderInlineMarkdown(text, fileLabel)}</h${level}>`);
      i += 1;
      continue;
    }

    // Standalone image block inside body prose
    const figure = parseStandaloneImageLine(trimmed, fileLabel);
    if (figure) {
      if (figure.src.startsWith("assets/")) assetsSet.add(figure.src);
      const altText = figure.alt || figure.caption || "攻略配图";
      const captionText = figure.caption || figure.alt || "";
      const zoomCaption = figure.caption || figure.alt || "攻略配图";
      const captionHtml = captionText
        ? `<span class="article-figure__caption">${escapeHtml(captionText)}</span>`
        : "<span></span>";
      const zoomIconSvg =
        '<svg class="ui-icon figure-zoom-btn__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5"></circle><line x1="20" y1="20" x2="15.6" y2="15.6"></line><line x1="11" y1="8.2" x2="11" y2="13.8"></line><line x1="8.2" y1="11" x2="13.8" y2="11"></line></svg>';
      const zoomBtnHtml = `<button type="button" class="figure-zoom-btn" data-lightbox-src="${escapeHtml(figure.src)}" data-lightbox-alt="${escapeHtml(altText)}" data-lightbox-caption="${escapeHtml(zoomCaption)}" aria-label="查看大图：${escapeHtml(zoomCaption)}">${zoomIconSvg}<span>查看大图</span></button>`;
      const dims = dimsMap instanceof Map ? dimsMap.get(figure.src) : null;
      const imgWidth = Number(dims?.width) > 0 ? Number(dims.width) : 1280;
      const imgHeight = Number(dims?.height) > 0 ? Number(dims.height) : 720;
      html.push(
        `<figure class="article-figure"><div class="article-figure__frame"><img src="${escapeHtml(figure.src)}" alt="${escapeHtml(altText)}" class="article-figure__img" width="${imgWidth}" height="${imgHeight}" decoding="async" /></div><figcaption class="article-figure__bar">${captionHtml}${zoomBtnHtml}</figcaption></figure>`
      );
      i += 1;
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

    // Pipe table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const headHtml = headers.map((cell) => `<th>${renderInlineMarkdown(cell, fileLabel)}</th>`).join("");
      const bodyRowsHtml = rows
        .map((row) => {
          const cells = headers
            .map((_, colIdx) => `<td>${renderInlineMarkdown(row[colIdx] ?? "", fileLabel)}</td>`)
            .join("");
          return `<tr>${cells}</tr>`;
        })
        .join("");
      html.push(`<div class="table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyRowsHtml}</tbody></table></div>`);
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

function slugifyHeading(title, fallbackIndex, usedIds) {
  const base = String(title ?? "")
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

export function parseGuideMarkdown(source, fileLabel = "<input>", { imageDimensions } = {}) {
  const { data: frontmatter, body } = parseFrontmatter(source, fileLabel);
  const lines = body.split("\n");
  const referencedAssets = new Set();

  // Split intro (before first H2) and H2 sections, ignoring H2 inside fenced code blocks.
  const introLines = [];
  const rawSections = [];
  let currentSection = null;
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      inFence = !inFence;
    }
    if (!inFence) {
      const h2Match = trimmed.match(/^##\s+(.+?)(?:\s+\{#([A-Za-z0-9_-]+)\})?\s*$/);
      if (h2Match) {
        currentSection = {
          title: h2Match[1].trim(),
          customId: h2Match[2] || "",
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

  const introHtml = renderMarkdownBlocks(introLines, fileLabel, referencedAssets, { imageDimensions });
  const intro = introLines
    .map((line) => line.trim())
    .filter((line) => line && !/^!\[/.test(line) && !/^```/.test(line))
    .map((line) => stripInlineMarkdown(line.replace(/^>\s?/, "")))
    .filter(Boolean)
    .join(" ");

  const usedIds = new Set();
  const sections = rawSections.map((rawSection, idx) => {
    let id = rawSection.customId;
    if (id) {
      if (usedIds.has(id)) {
        throw new Error(`Duplicate section id '${id}' in ${fileLabel}`);
      }
    } else {
      id = slugifyHeading(rawSection.title, idx + 1, usedIds);
    }
    usedIds.add(id);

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
        figures.push(figure);
        cursor += 1;
        continue;
      }
      break;
    }

    const bodyHtml = renderMarkdownBlocks(secLines.slice(cursor), fileLabel, referencedAssets, { imageDimensions });
    return {
      id,
      title: rawSection.title,
      lead,
      leadHtml,
      figures,
      bodyHtml,
    };
  });

  return {
    frontmatter,
    intro,
    introHtml,
    sections,
    referencedAssets: [...referencedAssets],
  };
}
