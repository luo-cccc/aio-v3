import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import vm from "node:vm";
import { projectRoot } from "../lib/config.mjs";
import { assertJsCspSafe, bundleJsEntry, scanJsForCspViolations } from "../lib/js-bundler.mjs";

async function withTempFixture(fn) {
  await mkdir(join(projectRoot, ".tmp"), { recursive: true });
  const dir = await mkdtemp(join(projectRoot, ".tmp/js-bundler-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rmdir(join(projectRoot, ".tmp")).catch(() => {});
  }
}

test("bundleJsEntry bundles static ESM with re-exports, namespace imports, virtual modules, and zero identifier collisions", async () => {
  await withTempFixture(async (root) => {
    await mkdir(join(root, "src"), { recursive: true });

    await writeFile(
      join(root, "src/math.mjs"),
      `// Private helper shares name with sibling module
function helper(x) {
  return x * 2;
}

export const FACTOR = 3;
export const { ALPHA, BETA: SECOND } = { ALPHA: 10, BETA: 20 };

export function double(x) {
  return helper(x);
}

export class Scaler {
  constructor(k) { this.k = k; }
  apply(v) { return v * this.k; }
}
`,
      "utf8",
    );

    await writeFile(
      join(root, "src/format.mjs"),
      `// Identical private helper name must never collide with math.mjs
function helper(n) {
  return \`val=\${n}\`;
}

function rawFormat(n) {
  return helper(n);
}

export { rawFormat as formatVal };
`,
      "utf8",
    );

    await writeFile(
      join(root, "src/side-effect.mjs"),
      `globalThis.__SE_RAN = (globalThis.__SE_RAN || 0) + 1;\n`,
      "utf8",
    );

    // Aggregation barrel using `export { ... } from` and `export * as ns from`
    await writeFile(
      join(root, "src/index.mjs"),
      `export { double, FACTOR, ALPHA, SECOND, Scaler } from "./math.mjs";
export { formatVal as fmt } from "./format.mjs";
export * as mathNs from "./math.mjs";
`,
      "utf8",
    );

    await writeFile(
      join(root, "src/entry.mjs"),
      `import "./side-effect.mjs";
import { double as dbl, FACTOR, ALPHA, SECOND, Scaler, fmt, mathNs } from "./index.mjs";
import * as barrel from "./index.mjs";
import { bonus } from "virtual:calc-data";

export const result = {
  dbl: dbl(5),
  scaled: new Scaler(FACTOR).apply(4),
  alphaBeta: ALPHA + SECOND,
  formatted: fmt(dbl(3) + bonus),
  nsCheck: mathNs.double(7),
  barrelCheck: barrel.FACTOR,
};
`,
      "utf8",
    );

    const bundled = await bundleJsEntry({
      entryPath: "src/entry.mjs",
      root,
      outputPrefix: "demo",
      virtualModules: { "virtual:calc-data": { bonus: 1 } },
      globalAssign: "__DEMO_OUT__",
    });

    assert.match(bundled.relPath, /^static\/demo\.[0-9a-f]{8}\.js$/);
    assert.ok(bundled.code.startsWith("(function () {\n\"use strict\";\n"));

    // Verify `node --check` passes as classic script (no ESM type required)
    const outFile = join(root, "out.js");
    await writeFile(outFile, bundled.code, "utf8");
    const check = spawnSync(process.execPath, ["--check", outFile], { encoding: "utf8" });
    assert.equal(check.status, 0, `node --check failed: ${check.stderr}`);

    // Execute classic IIFE inside clean VM context
    const sandbox = { window: {}, globalThis: {} };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(bundled.code, sandbox);

    assert.equal(sandbox.__SE_RAN, 1);
    assert.deepEqual(structuredClone(sandbox.window.__DEMO_OUT__.result), {
      dbl: 10,
      scaled: 12,
      alphaBeta: 30,
      formatted: "val=7",
      nsCheck: 14,
      barrelCheck: 3,
    });
  });
});

test("bundleJsEntry preserves raw source lines, ASI safety, division vs regex literals, and template expressions", async () => {
  await withTempFixture(async (root) => {
    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(
      join(root, "src/tricky.mjs"),
      `export function compute(a, b) {
  const ratio = a / b
  const pattern = /\\d+\\/[a-z]+/gi
  const matched = pattern.test("12/ab")
  const msg = \`ratio=\${(a / b).toFixed(2)}\`
  return {
    ratio,
    matched,
    msg,
  }
}
`,
      "utf8",
    );

    const bundled = await bundleJsEntry({
      entryPath: "src/tricky.mjs",
      root,
      outputPrefix: "tricky",
      globalAssign: "__TRICKY__",
    });

    // Ensure newlines were NOT crushed (zero hand-rolled whitespace minification)
    assert.ok(bundled.code.includes("const ratio = a / b\n  const pattern = /\\d+\\/[a-z]+/gi\n"));

    const sandbox = { window: {} };
    vm.runInNewContext(bundled.code, sandbox);
    assert.deepEqual(structuredClone(sandbox.window.__TRICKY__.compute(9, 2)), {
      ratio: 4.5,
      matched: true,
      msg: "ratio=4.50",
    });
  });
});

test("bundleJsEntry handles regex literals after multi-char operators (&&, ||, ??, ==, !=, <=, >=) and multi-binding template exports", async () => {
  await withTempFixture(async (root) => {
    await mkdir(join(root, "src"), { recursive: true });
    await writeFile(
      join(root, "src/edge.mjs"),
      `const flag = true;
const x = "a'b";
const okAnd = flag && /['"\`]/.test(x);
const okOr = false || /['"]/.test(x);
const okNullish = null ?? /['"]/.test(x);
const okEq = 1 == 1 && /a'b/.test(x);
const a = "L";
const b = "R";

export function keepMe() {
  return { okAnd, okOr, okNullish, okEq };
}

export const A = \`\${a}-\${b}\`, B = 2, C = \`only \${a}\`, D = 4;
`,
      "utf8",
    );

    const bundled = await bundleJsEntry({
      entryPath: "src/edge.mjs",
      root,
      outputPrefix: "edge",
      globalAssign: "__EDGE__",
    });

    const outFile = join(root, "edge.out.js");
    await writeFile(outFile, bundled.code, "utf8");
    const check = spawnSync(process.execPath, ["--check", outFile], { encoding: "utf8" });
    assert.equal(check.status, 0, `node --check failed: ${check.stderr}`);

    const sandbox = { window: {} };
    vm.runInNewContext(bundled.code, sandbox);
    assert.deepEqual(structuredClone(sandbox.window.__EDGE__.keepMe()), {
      okAnd: true,
      okOr: true,
      okNullish: true,
      okEq: true,
    });
    assert.equal(sandbox.window.__EDGE__.A, "L-R");
    assert.equal(sandbox.window.__EDGE__.B, 2);
    assert.equal(sandbox.window.__EDGE__.C, "only L");
    assert.equal(sandbox.window.__EDGE__.D, 4);
  });
});

test("bundleJsEntry rejects circular deps, missing files, bare specifiers, export default, wildcard re-exports, and dynamic import()", async () => {
  await withTempFixture(async (root) => {
    await mkdir(join(root, "src"), { recursive: true });

    // 1. Circular dependency
    await writeFile(join(root, "src/a.mjs"), `import { b } from "./b.mjs";\nexport const a = b + 1;\n`, "utf8");
    await writeFile(join(root, "src/b.mjs"), `import { a } from "./a.mjs";\nexport const b = a + 1;\n`, "utf8");
    await assert.rejects(
      () => bundleJsEntry({ entryPath: "src/a.mjs", root }),
      /Circular ESM dependency detected: src\/a\.mjs -> src\/b\.mjs -> src\/a\.mjs/,
    );

    // 2. Missing module
    await writeFile(join(root, "src/missing-entry.mjs"), `import { x } from "./nope.mjs";\nexport const y = x;\n`, "utf8");
    await assert.rejects(() => bundleJsEntry({ entryPath: "src/missing-entry.mjs", root }), /Missing ESM module/);

    // 3. Bare / third-party specifier
    await writeFile(join(root, "src/bare.mjs"), `import { chunk } from "lodash";\nexport const c = chunk;\n`, "utf8");
    await assert.rejects(() => bundleJsEntry({ entryPath: "src/bare.mjs", root }), /Bare\/external module specifier/);

    // 4. Disallowed `export default`
    await writeFile(join(root, "src/def.mjs"), `export default function () {}\n`, "utf8");
    await assert.rejects(() => bundleJsEntry({ entryPath: "src/def.mjs", root }), /export default/);

    // 5. Disallowed `export * from`
    await writeFile(join(root, "src/star.mjs"), `export * from "./a.mjs";\n`, "utf8");
    await assert.rejects(() => bundleJsEntry({ entryPath: "src/star.mjs", root }), /Wildcard 'export \* from'/);

    // 6. Disallowed dynamic `import()`
    await writeFile(join(root, "src/dyn.mjs"), `export async function go() { return import("./a.mjs"); }\n`, "utf8");
    await assert.rejects(() => bundleJsEntry({ entryPath: "src/dyn.mjs", root }), /Dynamic import\(\)/);
  });
});

test("scanJsForCspViolations catches unsafe DOM/eval constructs with zero false positives on comments, strings, regexes, and safe identifiers", async () => {
  // Safe code with comments/strings/regexes mentioning innerHTML & eval, plus evalCombat / fast.eval
  const safeCode = `
    /* Zero innerHTML, zero outerHTML, zero eval( here */
    // document.write("never") and new Function("x")
    const docNote = "Never use innerHTML or eval( in this repo";
    const re = /innerHTML|eval\\(/g;
    function evalCombat(x) { return x / 2; }
    const fast = { eval(v) { return v + 1; } };
    const out = \`safe \${evalCombat(10) + fast.eval(2)} text\`;
  `;
  const safeRes = scanJsForCspViolations(safeCode, "safe.mjs");
  assert.equal(safeRes.ok, true, `Unexpected violations: ${JSON.stringify(safeRes.violations)}`);

  // Real violations must all be caught
  for (const [label, badCode, rulePattern] of [
    ["dot innerHTML", "el.innerHTML = '<b>x</b>';", /disallowed-dom-innerHTML/],
    ["dot outerHTML", "el.outerHTML = 'x';", /disallowed-dom-outerHTML/],
    ["insertAdjacentHTML", "el.insertAdjacentHTML('beforeend', 'x');", /disallowed-dom-insertAdjacentHTML/],
    ["bracket innerHTML", `el["innerHTML"] = "x";`, /disallowed-dom-innerHTML/],
    ["document.write", `document.write("x");`, /disallowed-document-write/],
    ["eval call", `const x = eval("1+1");`, /disallowed-eval/],
    ["eval inside template expr", "const s = `v=${eval('1')}`;", /disallowed-eval/],
    ["new Function", `const fn = new Function("return 1");`, /disallowed-function-constructor/],
  ]) {
    assert.throws(() => assertJsCspSafe(badCode, label), rulePattern, `Expected violation for ${label}`);
  }

  // Recursively verify every JS/MJS source file under src/js/ passes Strict CSP lexical scanning
  async function listJsFiles(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    const out = [];
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...(await listJsFiles(full)));
      } else if (entry.isFile() && /\.(?:m?js)$/i.test(entry.name)) {
        out.push(full);
      }
    }
    return out;
  }

  const allSourceJs = await listJsFiles(join(projectRoot, "src/js"));
  assert.ok(allSourceJs.length >= 10, `Expected modular JS files under src/js, found ${allSourceJs.length}`);
  for (const fullPath of allSourceJs) {
    const rel = relative(projectRoot, fullPath).split(sep).join("/");
    const src = await readFile(fullPath, "utf8");
    const res = scanJsForCspViolations(src, rel);
    assert.equal(res.ok, true, `${rel} triggered CSP violation: ${JSON.stringify(res.violations)}`);
  }
});
