import { readFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { Script } from "node:vm";
import { PAGE_JS_ENTRIES, hasLocalPathLeak, shortHash } from "./config.mjs";

const REGEX_PREV_KEYWORDS = new Set([
  "return",
  "throw",
  "case",
  "typeof",
  "instanceof",
  "in",
  "of",
  "void",
  "delete",
  "yield",
  "await",
  "else",
  "do",
  "new",
]);

const REGEX_PREV_PUNCT = new Set([
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "?",
  "=",
  "!",
  "&",
  "|",
  "^",
  "~",
  "+",
  "-",
  "*",
  "%",
  "<",
  ">",
  "=>",
  "&&",
  "||",
  "??",
  "==",
  "!=",
  "<=",
  ">=",
]);

function isIdentStartChar(ch) {
  return (
    (ch >= "a" && ch <= "z") ||
    (ch >= "A" && ch <= "Z") ||
    ch === "_" ||
    ch === "$"
  );
}

function isIdentPartChar(ch) {
  return isIdentStartChar(ch) || (ch >= "0" && ch <= "9");
}

/**
 * Lightweight, zero-dependency JS tokenizer that accurately distinguishes comments,
 * strings, template literals (including nested `${ ... }` expressions), regex literals
 * vs division `/`, identifiers, numbers, and punctuation — with exact byte offsets and
 * 1-based line numbers.
 */
export function tokenizeJs(source) {
  const src = String(source ?? "");
  const len = src.length;
  const tokens = [];
  let i = 0;
  let line = 1;

  // Stack of brace depths for active template literal `${ ... }` interpolations.
  const templateBraceStack = [];
  let braceDepth = 0;
  let lastSig = null; // last non-comment token for regex-vs-division disambiguation

  const pushTok = (type, value, start, end, startLine, endLine) => {
    const tok = { type, value, start, end, line: startLine, endLine, depth: braceDepth };
    tokens.push(tok);
    if (type !== "comment") lastSig = tok;
    return tok;
  };

  const canStartRegex = () => {
    if (!lastSig) return true;
    if (lastSig.type === "ident") return REGEX_PREV_KEYWORDS.has(lastSig.value);
    if (lastSig.type === "punct") {
      if (lastSig.value === ")" || lastSig.value === "]" || lastSig.value === "++" || lastSig.value === "--") {
        return false;
      }
      if (lastSig.value === "}") {
        // After a block `}`, `/` may start a regex (best-effort conservative heuristic for code tokens)
        return true;
      }
      return REGEX_PREV_PUNCT.has(lastSig.value);
    }
    return false;
  };

  const scanTemplateChunk = (startIdx, startLine, openChar) => {
    // openChar is '`' (start of template) or '}' (resuming template after ${...})
    const isResume = openChar === "}";
    let cur = startIdx + 1;
    let curLine = startLine;
    while (cur < len) {
      const ch = src[cur];
      if (ch === "\\") {
        if (src[cur + 1] === "\n") curLine += 1;
        cur += 2;
        continue;
      }
      if (ch === "\n") {
        curLine += 1;
        cur += 1;
        continue;
      }
      if (ch === "`") {
        cur += 1;
        pushTok(isResume ? "templateTail" : "template", src.slice(startIdx, cur), startIdx, cur, startLine, curLine);
        return { next: cur, line: curLine };
      }
      if (ch === "$" && src[cur + 1] === "{") {
        cur += 2;
        pushTok(isResume ? "templateMid" : "templateHead", src.slice(startIdx, cur), startIdx, cur, startLine, curLine);
        templateBraceStack.push(braceDepth);
        braceDepth += 1;
        return { next: cur, line: curLine };
      }
      cur += 1;
    }
    pushTok(isResume ? "templateTail" : "template", src.slice(startIdx, cur), startIdx, cur, startLine, curLine);
    return { next: cur, line: curLine };
  };

  while (i < len) {
    const ch = src[i];
    const next = src[i + 1];

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\f" || ch === "\v") {
      i += 1;
      continue;
    }
    if (ch === "\n") {
      line += 1;
      i += 1;
      continue;
    }

    // Line comment
    if (ch === "/" && next === "/") {
      const start = i;
      const startLine = line;
      i += 2;
      while (i < len && src[i] !== "\n") i += 1;
      pushTok("comment", src.slice(start, i), start, i, startLine, line);
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      const start = i;
      const startLine = line;
      i += 2;
      while (i < len && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line += 1;
        i += 1;
      }
      if (i < len) i += 2;
      pushTok("comment", src.slice(start, i), start, i, startLine, line);
      continue;
    }

    // Regex literal vs division `/`
    if (ch === "/" && canStartRegex()) {
      const start = i;
      const startLine = line;
      i += 1;
      let inClass = false;
      let closed = false;
      while (i < len) {
        const rc = src[i];
        if (rc === "\n") break;
        if (rc === "\\") {
          i += 2;
          continue;
        }
        if (rc === "[") {
          inClass = true;
          i += 1;
          continue;
        }
        if (rc === "]") {
          inClass = false;
          i += 1;
          continue;
        }
        if (rc === "/" && !inClass) {
          i += 1;
          while (i < len && /[a-z]/i.test(src[i])) i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (closed) {
        pushTok("regex", src.slice(start, i), start, i, startLine, line);
        continue;
      }
      // Fallback: rewind and emit '/' as punct
      i = start;
    }

    // Quoted strings
    if (ch === '"' || ch === "'") {
      const start = i;
      const startLine = line;
      const quote = ch;
      i += 1;
      while (i < len) {
        const sc = src[i];
        if (sc === "\\") {
          if (src[i + 1] === "\n") line += 1;
          i += 2;
          continue;
        }
        if (sc === "\n") line += 1;
        if (sc === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      pushTok("string", src.slice(start, i), start, i, startLine, line);
      continue;
    }

    // Template literal start
    if (ch === "`") {
      const res = scanTemplateChunk(i, line, "`");
      i = res.next;
      line = res.line;
      continue;
    }

    // Closing brace: may resume template literal
    if (ch === "}") {
      const start = i;
      const startLine = line;
      braceDepth = Math.max(0, braceDepth - 1);
      if (
        templateBraceStack.length > 0 &&
        templateBraceStack[templateBraceStack.length - 1] === braceDepth
      ) {
        templateBraceStack.pop();
        const res = scanTemplateChunk(start, startLine, "}");
        i = res.next;
        line = res.line;
        continue;
      }
      i += 1;
      pushTok("punct", "}", start, i, startLine, startLine);
      continue;
    }

    if (ch === "{") {
      const start = i;
      i += 1;
      pushTok("punct", "{", start, i, line, line);
      braceDepth += 1;
      continue;
    }

    // Identifiers / keywords
    if (isIdentStartChar(ch)) {
      const start = i;
      i += 1;
      while (i < len && isIdentPartChar(src[i])) i += 1;
      pushTok("ident", src.slice(start, i), start, i, line, line);
      continue;
    }

    // Numbers (hex/bin/oct/float/bigint)
    if ((ch >= "0" && ch <= "9") || (ch === "." && next >= "0" && next <= "9")) {
      const start = i;
      i += 1;
      while (i < len && /[0-9A-Za-z_.]/.test(src[i])) {
        if ((src[i] === "e" || src[i] === "E") && (src[i + 1] === "+" || src[i + 1] === "-")) {
          i += 2;
          continue;
        }
        i += 1;
      }
      pushTok("number", src.slice(start, i), start, i, line, line);
      continue;
    }

    // Multi-char punctuation
    const two = src.slice(i, i + 2);
    if (two === "=>" || two === "++" || two === "--" || two === "==" || two === "!=" || two === "<=" || two === ">=" || two === "&&" || two === "||" || two === "??" || two === "?.") {
      const start = i;
      i += 2;
      pushTok("punct", two, start, i, line, line);
      continue;
    }

    // Single-char punctuation
    const start = i;
    i += 1;
    pushTok("punct", ch, start, i, line, line);
  }

  return tokens;
}

const FORBIDDEN_DOM_PROPS = new Set(["innerHTML", "outerHTML", "insertAdjacentHTML"]);

function decodeSimpleStringLiteral(raw) {
  if (!raw || raw.length < 2) return "";
  const inner = raw.slice(1, -1);
  return inner.replace(/\\(['"\\])/g, "$1");
}

/**
 * Lexical Strict-CSP & unsafe-DOM scanner.
 * Skips comments, strings, regexes, and template static text — zero false positives on
 * comments like `Zero innerHTML` or identifiers like `evalCombat` / `createFastEval`.
 */
export function scanJsForCspViolations(source, filename = "<input>") {
  const tokens = tokenizeJs(source).filter((t) => t.type !== "comment");
  const violations = [];

  for (let idx = 0; idx < tokens.length; idx += 1) {
    const tok = tokens[idx];
    const prev = tokens[idx - 1] || null;
    const next = tokens[idx + 1] || null;

    // 1. Property access: .innerHTML / .outerHTML / .insertAdjacentHTML
    if (
      tok.type === "ident" &&
      FORBIDDEN_DOM_PROPS.has(tok.value) &&
      prev?.type === "punct" &&
      (prev.value === "." || prev.value === "?.")
    ) {
      violations.push({
        file: filename,
        line: tok.line,
        rule: `disallowed-dom-${tok.value}`,
        snippet: `.${tok.value}`,
      });
      continue;
    }

    // 2. Bracket access: ["innerHTML"] / ['outerHTML'] / ["insertAdjacentHTML"]
    if (
      tok.type === "string" &&
      prev?.type === "punct" &&
      prev.value === "[" &&
      next?.type === "punct" &&
      next.value === "]"
    ) {
      const prop = decodeSimpleStringLiteral(tok.value);
      if (FORBIDDEN_DOM_PROPS.has(prop)) {
        violations.push({
          file: filename,
          line: tok.line,
          rule: `disallowed-dom-${prop}`,
          snippet: `[${tok.value}]`,
        });
        continue;
      }
    }

    // 3. document.write( / document.writeln(
    if (
      tok.type === "ident" &&
      (tok.value === "write" || tok.value === "writeln") &&
      prev?.type === "punct" &&
      (prev.value === "." || prev.value === "?.") &&
      tokens[idx - 2]?.type === "ident" &&
      tokens[idx - 2]?.value === "document" &&
      next?.type === "punct" &&
      next.value === "("
    ) {
      violations.push({
        file: filename,
        line: tok.line,
        rule: `disallowed-document-${tok.value}`,
        snippet: `document.${tok.value}(`,
      });
      continue;
    }

    // 4. Direct or indirect eval( — ignore property access like obj.eval( and method declarations like `{ eval(v) { ... } }`
    if (
      tok.type === "ident" &&
      tok.value === "eval" &&
      next?.type === "punct" &&
      next.value === "(" &&
      !(prev?.type === "punct" && (prev.value === "." || prev.value === "?."))
    ) {
      // Check whether matching `)` is immediately followed by `{` (method definition, not call)
      let depth = 0;
      let closeIdx = -1;
      for (let j = idx + 1; j < tokens.length; j += 1) {
        const tk = tokens[j];
        if (tk.type === "punct" && tk.value === "(") depth += 1;
        else if (tk.type === "punct" && tk.value === ")") {
          depth -= 1;
          if (depth === 0) {
            closeIdx = j;
            break;
          }
        }
      }
      const isMethodDecl =
        closeIdx !== -1 &&
        tokens[closeIdx + 1]?.type === "punct" &&
        tokens[closeIdx + 1]?.value === "{";
      if (!isMethodDecl) {
        violations.push({
          file: filename,
          line: tok.line,
          rule: "disallowed-eval",
          snippet: "eval(",
        });
      }
      continue;
    }

    // 5. new Function( or Function( constructor call (ignore property .Function)
    if (
      tok.type === "ident" &&
      tok.value === "Function" &&
      next?.type === "punct" &&
      next.value === "(" &&
      !(prev?.type === "punct" && (prev.value === "." || prev.value === "?.")) &&
      !(prev?.type === "ident" && (prev.value === "function" || prev.value === "class"))
    ) {
      const label = prev?.type === "ident" && prev.value === "new" ? "new Function(" : "Function(";
      violations.push({
        file: filename,
        line: tok.line,
        rule: "disallowed-function-constructor",
        snippet: label,
      });
    }
  }

  return { ok: violations.length === 0, violations };
}

export function assertJsCspSafe(source, filename = "<input>") {
  const { ok, violations } = scanJsForCspViolations(source, filename);
  if (!ok) {
    const details = violations
      .slice(0, 5)
      .map((v) => `${v.file}:${v.line} (${v.rule}: ${v.snippet})`)
      .join("; ");
    throw new Error(`Strict CSP / unsafe-DOM violation in JS: ${details}`);
  }
}

function unquoteSpecifier(tok, label) {
  if (!tok || tok.type !== "string") {
    throw new Error(`Expected module specifier string in ${label}:${tok?.line ?? 1}`);
  }
  return decodeSimpleStringLiteral(tok.value);
}

/**
 * Extract declared binding names from a `const`/`let`/`var` declaration starting right
 * after the declaration keyword, stopping at top-level `;` or newline/EOF of statement.
 * Supports simple identifiers (`const a = 1, b = 2`) and object/array destructuring.
 */
function parseDeclaredBindings(codeTokens, startIdx, label) {
  const names = [];
  let idx = startIdx;

  const parsePattern = () => {
    const t = codeTokens[idx];
    if (!t) throw new Error(`Unexpected end of export declaration in ${label}`);
    if (t.type === "ident") {
      names.push(t.value);
      idx += 1;
      return;
    }
    if (t.type === "punct" && t.value === "{") {
      idx += 1;
      while (idx < codeTokens.length && !(codeTokens[idx].type === "punct" && codeTokens[idx].value === "}")) {
        if (codeTokens[idx].type === "punct" && codeTokens[idx].value === ".") {
          // ...rest
          while (idx < codeTokens.length && codeTokens[idx].type === "punct" && codeTokens[idx].value === ".") idx += 1;
          parsePattern();
        } else {
          // key [: pattern] [= default]
          const keyTok = codeTokens[idx];
          idx += 1;
          if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === ":") {
            idx += 1;
            parsePattern();
          } else if (keyTok?.type === "ident") {
            names.push(keyTok.value);
          }
          if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === "=") {
            idx = skipInitializerExpr(codeTokens, idx + 1, "}");
          }
        }
        if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === ",") idx += 1;
      }
      if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === "}") idx += 1;
      return;
    }
    if (t.type === "punct" && t.value === "[") {
      idx += 1;
      while (idx < codeTokens.length && !(codeTokens[idx].type === "punct" && codeTokens[idx].value === "]")) {
        if (codeTokens[idx].type === "punct" && codeTokens[idx].value === ",") {
          idx += 1;
          continue;
        }
        if (codeTokens[idx].type === "punct" && codeTokens[idx].value === ".") {
          while (idx < codeTokens.length && codeTokens[idx].type === "punct" && codeTokens[idx].value === ".") idx += 1;
        }
        parsePattern();
        if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === "=") {
          idx = skipInitializerExpr(codeTokens, idx + 1, "]");
        }
        if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === ",") idx += 1;
      }
      if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === "]") idx += 1;
      return;
    }
    throw new Error(`Unsupported export binding syntax '${t.value}' in ${label}:${t.line}`);
  };

  const skipInitializerExpr = (toks, from, closeDelim) => {
    let cur = from;
    let pDepth = 0;
    let bDepth = 0;
    let cDepth = 0;
    while (cur < toks.length) {
      const tk = toks[cur];
      if (pDepth === 0 && bDepth === 0 && cDepth === 0) {
        if (tk.type === "punct" && (tk.value === "," || tk.value === ";" || tk.value === closeDelim)) {
          return cur;
        }
        // Heuristic: top-level declaration end on newline if next token starts a new statement keyword
        if (
          cur > from &&
          tk.line > toks[cur - 1].endLine &&
          tk.type === "ident" &&
          (tk.value === "export" || tk.value === "import" || tk.value === "const" || tk.value === "let" || tk.value === "var" || tk.value === "function" || tk.value === "class" || tk.value === "async")
        ) {
          return cur;
        }
      }
      if (tk.type === "punct") {
        if (tk.value === "(") pDepth += 1;
        else if (tk.value === ")") pDepth = Math.max(0, pDepth - 1);
        else if (tk.value === "[") bDepth += 1;
        else if (tk.value === "]") bDepth = Math.max(0, bDepth - 1);
        else if (tk.value === "{") cDepth += 1;
        else if (tk.value === "}") cDepth = Math.max(0, cDepth - 1);
      } else if (tk.type === "templateHead") {
        cDepth += 1;
      } else if (tk.type === "templateTail") {
        cDepth = Math.max(0, cDepth - 1);
      }
      cur += 1;
    }
    return cur;
  };

  while (idx < codeTokens.length) {
    parsePattern();
    if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === "=") {
      idx = skipInitializerExpr(codeTokens, idx + 1, null);
    }
    if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === ",") {
      idx += 1;
      continue;
    }
    break;
  }

  return names;
}

/**
 * Parse a brace-enclosed specifier list `{ a, b as c }` starting at `{`.
 * Returns `{ specifiers: [{ imported, local }], nextIdx }`.
 */
function parseSpecifierList(codeTokens, openBraceIdx, label) {
  const specifiers = [];
  let idx = openBraceIdx + 1;
  while (idx < codeTokens.length) {
    const t = codeTokens[idx];
    if (t.type === "punct" && t.value === "}") {
      return { specifiers, nextIdx: idx + 1 };
    }
    if (t.type !== "ident") {
      throw new Error(`Expected identifier in import/export specifier list at ${label}:${t.line}`);
    }
    const imported = t.value;
    let local = imported;
    idx += 1;
    if (codeTokens[idx]?.type === "ident" && codeTokens[idx].value === "as") {
      idx += 1;
      const aliasTok = codeTokens[idx];
      if (!aliasTok || aliasTok.type !== "ident") {
        throw new Error(`Expected alias identifier after 'as' at ${label}:${t.line}`);
      }
      local = aliasTok.value;
      idx += 1;
    }
    specifiers.push({ imported, local });
    if (codeTokens[idx]?.type === "punct" && codeTokens[idx].value === ",") {
      idx += 1;
    } else if (!(codeTokens[idx]?.type === "punct" && codeTokens[idx].value === "}")) {
      throw new Error(`Expected ',' or '}' in specifier list at ${label}:${codeTokens[idx]?.line ?? t.line}`);
    }
  }
  throw new Error(`Unterminated '{ ... }' specifier list in ${label}`);
}

/**
 * Parse top-level ESM `import` / `export` statements from a module's source text.
 * Records exact byte-offset replacement patches while leaving all non-module code untouched.
 */
function parseModuleEsm(source, label) {
  const allTokens = tokenizeJs(source);
  const codeTokens = allTokens.filter((t) => t.type !== "comment");

  // Reject dynamic import(...) anywhere in bundled modules (lazy chunks use manifest script loader)
  for (let i = 0; i < codeTokens.length; i += 1) {
    const t = codeTokens[i];
    const prev = codeTokens[i - 1];
    const next = codeTokens[i + 1];
    if (
      t.type === "ident" &&
      t.value === "import" &&
      next?.type === "punct" &&
      next.value === "(" &&
      !(prev?.type === "punct" && (prev.value === "." || prev.value === "?."))
    ) {
      throw new Error(`Dynamic import() is not supported in static ESM bundle (${label}:${t.line})`);
    }
  }

  const imports = []; // { specifier, kind, specifiers, namespace, start, end }
  const localExports = new Map(); // exportedName -> localIdent
  const reExports = []; // { specifier, exportedName, importedName, isNamespace }
  const edits = []; // { start, end, replace(resolveModVar) }

  let idx = 0;
  while (idx < codeTokens.length) {
    const tok = codeTokens[idx];
    // Only top-level statements (depth === 0)
    if (tok.depth !== 0) {
      idx += 1;
      continue;
    }

    // Ignore property accesses like `obj.export` or `obj.import`
    const prev = codeTokens[idx - 1];
    if (prev?.type === "punct" && (prev.value === "." || prev.value === "?.")) {
      idx += 1;
      continue;
    }

    // === IMPORT STATEMENTS ===
    if (tok.type === "ident" && tok.value === "import") {
      const stmtStart = tok.start;
      const next = codeTokens[idx + 1];
      if (!next) throw new Error(`Unexpected end after 'import' in ${label}:${tok.line}`);

      // import "./side-effect.mjs";
      if (next.type === "string") {
        const specifier = unquoteSpecifier(next, label);
        let endIdx = idx + 2;
        let stmtEnd = next.end;
        if (codeTokens[endIdx]?.type === "punct" && codeTokens[endIdx].value === ";") {
          stmtEnd = codeTokens[endIdx].end;
          endIdx += 1;
        }
        imports.push({ specifier, kind: "side-effect", start: stmtStart, end: stmtEnd });
        edits.push({
          start: stmtStart,
          end: stmtEnd,
          replace: () => `/* import ${JSON.stringify(specifier)} */`,
        });
        idx = endIdx;
        continue;
      }

      // import * as ns from "./x.mjs";
      if (next.type === "punct" && next.value === "*") {
        const asTok = codeTokens[idx + 2];
        const nsTok = codeTokens[idx + 3];
        const fromTok = codeTokens[idx + 4];
        const specTok = codeTokens[idx + 5];
        if (
          asTok?.value !== "as" ||
          nsTok?.type !== "ident" ||
          fromTok?.value !== "from" ||
          specTok?.type !== "string"
        ) {
          throw new Error(`Malformed namespace import in ${label}:${tok.line}`);
        }
        const specifier = unquoteSpecifier(specTok, label);
        let endIdx = idx + 6;
        let stmtEnd = specTok.end;
        if (codeTokens[endIdx]?.type === "punct" && codeTokens[endIdx].value === ";") {
          stmtEnd = codeTokens[endIdx].end;
          endIdx += 1;
        }
        imports.push({ specifier, kind: "namespace", namespace: nsTok.value, start: stmtStart, end: stmtEnd });
        edits.push({
          start: stmtStart,
          end: stmtEnd,
          replace: (getVar) => `const ${nsTok.value} = ${getVar(specifier)};`,
        });
        idx = endIdx;
        continue;
      }

      // import { a, b as c } from "./x.mjs";
      if (next.type === "punct" && next.value === "{") {
        const { specifiers, nextIdx } = parseSpecifierList(codeTokens, idx + 1, label);
        const fromTok = codeTokens[nextIdx];
        const specTok = codeTokens[nextIdx + 1];
        if (fromTok?.value !== "from" || specTok?.type !== "string") {
          throw new Error(`Expected 'from "<specifier>"' in named import at ${label}:${tok.line}`);
        }
        const specifier = unquoteSpecifier(specTok, label);
        let endIdx = nextIdx + 2;
        let stmtEnd = specTok.end;
        if (codeTokens[endIdx]?.type === "punct" && codeTokens[endIdx].value === ";") {
          stmtEnd = codeTokens[endIdx].end;
          endIdx += 1;
        }
        imports.push({ specifier, kind: "named", specifiers, start: stmtStart, end: stmtEnd });
        edits.push({
          start: stmtStart,
          end: stmtEnd,
          replace: (getVar) => {
            if (!specifiers.length) return `/* import {} from ${JSON.stringify(specifier)} */`;
            const bindings = specifiers
              .map(({ imported, local }) => (imported === local ? imported : `${imported}: ${local}`))
              .join(", ");
            return `const { ${bindings} } = ${getVar(specifier)};`;
          },
        });
        idx = endIdx;
        continue;
      }

      throw new Error(
        `Unsupported default or mixed import syntax in ${label}:${tok.line}. Use named 'import { ... } from "./..."' or 'import * as ns from "./..."'.`,
      );
    }

    // === EXPORT STATEMENTS ===
    if (tok.type === "ident" && tok.value === "export") {
      const stmtStart = tok.start;
      const next = codeTokens[idx + 1];
      if (!next) throw new Error(`Unexpected end after 'export' in ${label}:${tok.line}`);

      if (next.type === "ident" && next.value === "default") {
        throw new Error(`'export default' is disallowed in strict static ESM subset (${label}:${tok.line})`);
      }

      // export * as ns from "./x.mjs"  (reject bare `export * from`)
      if (next.type === "punct" && next.value === "*") {
        const asTok = codeTokens[idx + 2];
        const nsTok = codeTokens[idx + 3];
        const fromTok = codeTokens[idx + 4];
        const specTok = codeTokens[idx + 5];
        if (
          asTok?.value !== "as" ||
          nsTok?.type !== "ident" ||
          fromTok?.value !== "from" ||
          specTok?.type !== "string"
        ) {
          throw new Error(
            `Wildcard 'export * from' without 'as <ns>' is disallowed (${label}:${tok.line}). Use explicit 'export { ... } from "./..."' or 'export * as ns from "./..."'.`,
          );
        }
        const specifier = unquoteSpecifier(specTok, label);
        let endIdx = idx + 6;
        let stmtEnd = specTok.end;
        if (codeTokens[endIdx]?.type === "punct" && codeTokens[endIdx].value === ";") {
          stmtEnd = codeTokens[endIdx].end;
          endIdx += 1;
        }
        imports.push({ specifier, kind: "reexport", start: stmtStart, end: stmtEnd });
        reExports.push({ specifier, exportedName: nsTok.value, importedName: "*", isNamespace: true });
        edits.push({
          start: stmtStart,
          end: stmtEnd,
          replace: () => `/* re-export * as ${nsTok.value} from ${JSON.stringify(specifier)} */`,
        });
        idx = endIdx;
        continue;
      }

      // export { a, b as c } [from "./x.mjs"];
      if (next.type === "punct" && next.value === "{") {
        const { specifiers, nextIdx } = parseSpecifierList(codeTokens, idx + 1, label);
        const maybeFrom = codeTokens[nextIdx];
        if (maybeFrom?.type === "ident" && maybeFrom.value === "from") {
          const specTok = codeTokens[nextIdx + 1];
          const specifier = unquoteSpecifier(specTok, label);
          let endIdx = nextIdx + 2;
          let stmtEnd = specTok.end;
          if (codeTokens[endIdx]?.type === "punct" && codeTokens[endIdx].value === ";") {
            stmtEnd = codeTokens[endIdx].end;
            endIdx += 1;
          }
          imports.push({ specifier, kind: "reexport", start: stmtStart, end: stmtEnd });
          for (const { imported, local } of specifiers) {
            reExports.push({ specifier, exportedName: local, importedName: imported, isNamespace: false });
          }
          edits.push({
            start: stmtStart,
            end: stmtEnd,
            replace: () => `/* re-export from ${JSON.stringify(specifier)} */`,
          });
          idx = endIdx;
          continue;
        }

        let endIdx = nextIdx;
        let stmtEnd = codeTokens[nextIdx - 1].end;
        if (codeTokens[endIdx]?.type === "punct" && codeTokens[endIdx].value === ";") {
          stmtEnd = codeTokens[endIdx].end;
          endIdx += 1;
        }
        for (const { imported, local } of specifiers) {
          localExports.set(local, imported);
        }
        edits.push({
          start: stmtStart,
          end: stmtEnd,
          replace: () => `/* export { ${specifiers.map((s) => s.local).join(", ")} } */`,
        });
        idx = endIdx;
        continue;
      }

      // export [async] function[*] name(...)
      if (
        (next.type === "ident" && next.value === "function") ||
        (next.type === "ident" && next.value === "async" && codeTokens[idx + 2]?.value === "function")
      ) {
        let nameIdx = next.value === "async" ? idx + 3 : idx + 2;
        if (codeTokens[nameIdx]?.type === "punct" && codeTokens[nameIdx].value === "*") nameIdx += 1;
        const nameTok = codeTokens[nameIdx];
        if (!nameTok || nameTok.type !== "ident") {
          throw new Error(`Exported function must be named in ${label}:${tok.line}`);
        }
        localExports.set(nameTok.value, nameTok.value);
        // Strip only `export ` prefix, leaving original lines untouched!
        edits.push({ start: stmtStart, end: next.start, replace: () => "" });
        idx = nameIdx + 1;
        continue;
      }

      // export class Name
      if (next.type === "ident" && next.value === "class") {
        const nameTok = codeTokens[idx + 2];
        if (!nameTok || nameTok.type !== "ident") {
          throw new Error(`Exported class must be named in ${label}:${tok.line}`);
        }
        localExports.set(nameTok.value, nameTok.value);
        edits.push({ start: stmtStart, end: next.start, replace: () => "" });
        idx += 3;
        continue;
      }

      // export const/let/var ...
      if (next.type === "ident" && (next.value === "const" || next.value === "let" || next.value === "var")) {
        const names = parseDeclaredBindings(codeTokens, idx + 2, label);
        if (!names.length) {
          throw new Error(`Could not determine exported bindings in ${label}:${tok.line}`);
        }
        for (const name of names) localExports.set(name, name);
        edits.push({ start: stmtStart, end: next.start, replace: () => "" });
        idx += 2;
        continue;
      }

      throw new Error(`Unsupported export form 'export ${next.value}' in ${label}:${tok.line}`);
    }

    idx += 1;
  }

  return { imports, localExports, reExports, edits };
}

function applySourceEdits(source, edits, resolveModVar) {
  if (!edits.length) return source;
  const sorted = [...edits].sort((a, b) => a.start - b.start);
  let out = "";
  let cursor = 0;
  for (const edit of sorted) {
    out += source.slice(cursor, edit.start);
    out += edit.replace(resolveModVar);
    cursor = edit.end;
  }
  out += source.slice(cursor);
  return out;
}

function toPosixRel(root, absPath) {
  return relative(root, absPath).split(sep).join("/");
}

/**
 * Zero-dependency ESM-to-Classic-IIFE module-factory bundler.
 * - Preserves original source lines verbatim (ZERO hand-rolled whitespace/newline minification -> 0 ASI / regex risk)
 * - Wraps each ESM module in an isolated `const __m_N = (function () { ... return { ... }; })();` factory (zero identifier collisions)
 * - Supports static named imports, namespace imports, side-effect imports, named exports, and `export { ... } from "./x.mjs"` re-exports
 * - Supports `virtualModules` (e.g. `virtual:calc-data`)
 * - Validates Strict CSP, local path leaks, and Classic Script syntax via `vm.Script`
 */
export async function bundleJsEntry({
  entryPath,
  root,
  outputPrefix = "bundle",
  virtualModules = {},
  globalAssign = "",
  headerComment = "",
  checkSyntax = true,
  checkCsp = true,
}) {
  const absRoot = resolve(root);
  const absEntry = resolve(absRoot, entryPath);

  const visited = new Map(); // key -> module record
  const visiting = []; // stack for exact cycle traces
  const order = []; // post-order topological list of keys

  const resolveSpecifier = (fromKey, specifier) => {
    if (Object.hasOwn(virtualModules, specifier)) {
      return { isVirtual: true, key: specifier };
    }
    if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
      throw new Error(
        `Bare/external module specifier '${specifier}' is disallowed in zero-dependency browser bundle (from ${fromKey})`,
      );
    }
    const targetAbs = resolve(dirname(fromKey), specifier);
    const rel = toPosixRel(absRoot, targetAbs);
    if (rel.startsWith("..") || rel.startsWith("/")) {
      throw new Error(`Module import escapes project root: '${specifier}' from ${toPosixRel(absRoot, fromKey)}`);
    }
    return { isVirtual: false, key: targetAbs };
  };

  const loadModule = async (modKey, isVirtual, requestedFrom = "") => {
    if (visited.has(modKey)) return;
    const cycleIdx = visiting.indexOf(modKey);
    if (cycleIdx !== -1) {
      const chain = [...visiting.slice(cycleIdx), modKey]
        .map((k) => (Object.hasOwn(virtualModules, k) ? k : toPosixRel(absRoot, k)))
        .join(" -> ");
      throw new Error(`Circular ESM dependency detected: ${chain}`);
    }

    visiting.push(modKey);

    if (isVirtual) {
      const value = virtualModules[modKey];
      visited.set(modKey, {
        key: modKey,
        label: modKey,
        isVirtual: true,
        virtualValue: value,
        deps: new Map(),
      });
      visiting.pop();
      order.push(modKey);
      return;
    }

    const label = toPosixRel(absRoot, modKey);
    let source;
    try {
      source = await readFile(modKey, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") {
        const fromHint = requestedFrom ? ` (imported from ${requestedFrom})` : "";
        throw new Error(`Missing ESM module '${label}'${fromHint}`);
      }
      throw error;
    }

    if (hasLocalPathLeak(source)) {
      throw new Error(`Local filesystem path exposed in ${label}`);
    }
    if (checkCsp) {
      assertJsCspSafe(source, label);
    }

    const parsed = parseModuleEsm(source, label);
    const deps = new Map();
    for (const imp of parsed.imports) {
      const resolved = resolveSpecifier(modKey, imp.specifier);
      deps.set(imp.specifier, resolved.key);
      await loadModule(resolved.key, resolved.isVirtual, label);
    }

    visited.set(modKey, {
      key: modKey,
      label,
      isVirtual: false,
      source,
      parsed,
      deps,
    });
    visiting.pop();
    order.push(modKey);
  };

  await loadModule(absEntry, false);

  const varByKey = new Map();
  order.forEach((key, idx) => {
    varByKey.set(key, `__m_${idx}`);
  });

  const chunks = [];
  if (headerComment) chunks.push(`/* ${headerComment} */`);
  chunks.push("(function () {");
  chunks.push('"use strict";');

  for (const key of order) {
    const rec = visited.get(key);
    const modVar = varByKey.get(key);

    if (rec.isVirtual) {
      const serialized = JSON.stringify(rec.virtualValue);
      chunks.push(`/* --- virtual: ${rec.label} --- */`);
      chunks.push(`const ${modVar} = Object.freeze(${serialized});`);
      continue;
    }

    const resolveModVar = (specifier) => {
      const depKey = rec.deps.get(specifier);
      return varByKey.get(depKey);
    };

    const transformed = applySourceEdits(rec.source, rec.parsed.edits, resolveModVar);

    const returnEntries = [];
    const seenExported = new Set();
    for (const [expName, localName] of rec.parsed.localExports.entries()) {
      seenExported.add(expName);
      returnEntries.push(expName === localName ? expName : `${expName}: ${localName}`);
    }
    for (const re of rec.parsed.reExports) {
      if (seenExported.has(re.exportedName)) {
        throw new Error(`Duplicate export '${re.exportedName}' in ${rec.label}`);
      }
      seenExported.add(re.exportedName);
      const depVar = resolveModVar(re.specifier);
      if (re.isNamespace) {
        returnEntries.push(`${re.exportedName}: ${depVar}`);
      } else {
        returnEntries.push(`${re.exportedName}: ${depVar}.${re.importedName}`);
      }
    }

    chunks.push(`/* --- module: ${rec.label} --- */`);
    chunks.push(`const ${modVar} = (function () {`);
    chunks.push(transformed.trimEnd());
    if (returnEntries.length > 0) {
      chunks.push(`return { ${returnEntries.join(", ")} };`);
    }
    chunks.push("})();");
  }

  if (globalAssign) {
    const entryVar = varByKey.get(absEntry);
    chunks.push(`window[${JSON.stringify(globalAssign)}] = ${entryVar};`);
  }

  chunks.push("})();");
  const code = `${chunks.join("\n")}\n`;

  if (checkCsp) {
    assertJsCspSafe(code, `static/${outputPrefix}.js`);
  }
  if (checkSyntax) {
    try {
      new Script(code, { filename: `static/${outputPrefix}.js` });
    } catch (error) {
      throw new Error(`JavaScript syntax error in bundled ${outputPrefix}.js: ${error.message}`);
    }
  }

  const hash = shortHash(code);
  const relPath = `static/${outputPrefix}.${hash}.js`;
  return {
    code,
    hash,
    relPath,
    href: relPath,
    modules: order.map((k) => visited.get(k).label),
    bytes: Buffer.byteLength(code, "utf8"),
  };
}

/**
 * Bundle modular ESM calculator main entry (`src/js/calculator/index.entry.mjs`),
 * lazy-loaded panel importer (`src/js/calculator/importer/index.entry.mjs`),
 * and lazy OCR reference data (`src/js/calculator/ocr-ref.js`).
 */
export async function bundleCalculatorJs(root, { guidesMap = null } = {}) {
  const calcDataPath = resolve(root, "content/calculator/s2-data.json");
  const calcOcrRefPath = resolve(root, "src/js/calculator/ocr-ref.js");

  const [calcDataRaw, calcOcrRefRaw, importerBundle, mainBundle] = await Promise.all([
    readFile(calcDataPath, "utf8"),
    readFile(calcOcrRefPath, "utf8").catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    }),
    bundleJsEntry({
      entryPath: "src/js/calculator/importer/index.entry.mjs",
      root,
      outputPrefix: "calc-importer",
      checkSyntax: true,
      checkCsp: true,
    }),
    bundleJsEntry({
      entryPath: "src/js/calculator/index.entry.mjs",
      root,
      outputPrefix: "calculator",
      checkSyntax: true,
      checkCsp: true,
    }),
  ]);

  if (hasLocalPathLeak(calcDataRaw)) {
    throw new Error("Local path exposed in content/calculator/s2-data.json");
  }

  let calcOcrRefFile = "";
  let calcOcrRefHref = "";
  let calcOcrRefContent = "";
  if (calcOcrRefRaw !== null) {
    if (hasLocalPathLeak(calcOcrRefRaw)) {
      throw new Error("Local path exposed in src/js/calculator/ocr-ref.js");
    }
    assertJsCspSafe(calcOcrRefRaw, "src/js/calculator/ocr-ref.js");
    try {
      new Script(calcOcrRefRaw, { filename: "static/calc-ocr-ref.js" });
    } catch (error) {
      throw new Error(`JavaScript syntax error in src/js/calculator/ocr-ref.js: ${error.message}`);
    }
    const ocrHash = shortHash(calcOcrRefRaw);
    calcOcrRefFile = `static/calc-ocr-ref.${ocrHash}.js`;
    calcOcrRefHref = calcOcrRefFile;
    calcOcrRefContent = calcOcrRefRaw;
  }

  const calcDataObj = JSON.parse(calcDataRaw);
  const bootstrapPayload = {
    data: calcDataObj,
    importerHref: importerBundle.href,
    ocrRefHref: calcOcrRefHref,
  };
  if (guidesMap && Object.keys(guidesMap).length > 0) {
    bootstrapPayload.guides = guidesMap;
  }

  const calcJsContent = `window.__LAOLUO_CALC_BOOTSTRAP__ = ${JSON.stringify(bootstrapPayload)};\n${mainBundle.code}`;
  assertJsCspSafe(calcJsContent, "static/calculator.js");
  try {
    new Script(calcJsContent, { filename: "static/calculator.js" });
  } catch (error) {
    throw new Error(`JavaScript syntax error in bundled calculator.js: ${error.message}`);
  }
  const calcJsHash = shortHash(calcJsContent);
  const calcJsFile = `static/calculator.${calcJsHash}.js`;

  return {
    calcJsContent,
    calcJsFile,
    calcJsHref: calcJsFile,
    calcImporterContent: importerBundle.code,
    calcImporterFile: importerBundle.relPath,
    calcImporterHref: importerBundle.href,
    calcOcrRefContent,
    calcOcrRefFile,
    calcOcrRefHref,
  };
}

/**
 * Phase 2 modular JS bundler:
 * - `static/core.<hash>.js` (shared lightweight runtime)
 * - `static/search.<hash>.js` (lazy-loaded full-site search dialog)
 * - `static/page-{home,sections,article,mechanics}.<hash>.js` (AAA mode-isolated page bundles)
 * - `static/calculator.<hash>.js` + lazy `static/calc-importer.<hash>.js` + lazy `static/calc-ocr-ref.<hash>.js`
 */
export async function bundleSiteJs(root, { guidesMap = null } = {}) {
  const pageEntries = Object.entries(PAGE_JS_ENTRIES);

  const [coreBundle, searchBundle, calcBundles, ...pageResults] = await Promise.all([
    bundleJsEntry({
      entryPath: "src/js/core/index.entry.mjs",
      root,
      outputPrefix: "core",
      checkSyntax: true,
      checkCsp: true,
    }),
    bundleJsEntry({
      entryPath: "src/js/search/index.entry.mjs",
      root,
      outputPrefix: "search",
      checkSyntax: true,
      checkCsp: true,
    }),
    bundleCalculatorJs(root, { guidesMap }),
    ...pageEntries.map(async ([pageKey, entryPath]) => [
      pageKey,
      await bundleJsEntry({
        entryPath,
        root,
        outputPrefix: `page-${pageKey}`,
        checkSyntax: true,
        checkCsp: true,
      }),
    ]),
  ]);

  const pageJsMap = {
    calculator: calcBundles.calcJsHref,
  };
  const pageJsBundles = {};
  for (const [pageKey, bundled] of pageResults) {
    pageJsMap[pageKey] = bundled.href;
    pageJsBundles[pageKey] = bundled;
  }

  return {
    jsContent: coreBundle.code,
    jsFile: coreBundle.relPath,
    jsHref: coreBundle.href,
    coreJsContent: coreBundle.code,
    coreJsFile: coreBundle.relPath,
    coreJsHref: coreBundle.href,
    searchJsContent: searchBundle.code,
    searchJsFile: searchBundle.relPath,
    searchJsHref: searchBundle.href,
    pageJsMap,
    pageJsBundles,
    ...calcBundles,
  };
}

// Backward-compatible alias
export const bundleLegacySiteJs = bundleSiteJs;
