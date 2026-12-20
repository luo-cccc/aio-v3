import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { buildSite, projectRoot } from "./lib/repository.mjs";

const MIME_TYPES = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
});

function parseArgs(argv) {
  let host = "127.0.0.1";
  let port = Number(process.env.PORT || 4173);
  let forceBuild = false;
  let noBuild = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--port" && argv[i + 1]) {
      port = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--host" && argv[i + 1]) {
      host = argv[i + 1];
      i += 1;
    } else if (arg === "--build") {
      forceBuild = true;
    } else if (arg === "--no-build") {
      noBuild = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/dev.mjs [--host 127.0.0.1] [--port 4173] [--build] [--no-build]");
      process.exit(0);
    }
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port: ${port}`);
  }
  return { host, port, forceBuild, noBuild };
}

async function getNewestMtimeMs(dirPath) {
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return 0;
    throw error;
  }

  let newest = 0;
  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const childNewest = await getNewestMtimeMs(fullPath);
      if (childNewest > newest) newest = childNewest;
    } else if (entry.isFile()) {
      const info = await stat(fullPath);
      if (info.mtimeMs > newest) newest = info.mtimeMs;
    }
  }
  return newest;
}

async function loadGlobalHeaders(publicDir) {
  const headers = {};
  const raw = await readFile(join(publicDir, "_headers"), "utf8").catch(() => "");
  let currentRule = null;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (/^\S/.test(line)) {
      currentRule = trimmed;
      continue;
    }

    if (currentRule === "/*") {
      if (trimmed.startsWith("!")) continue;
      const colonIdx = trimmed.indexOf(":");
      if (colonIdx > 0) {
        const name = trimmed.slice(0, colonIdx).trim();
        const value = trimmed.slice(colonIdx + 1).trim();
        if (name && value) {
          headers[name] = value;
        }
      }
    }
  }

  return headers;
}

async function loadRedirects(publicDir) {
  const redirects = new Map();
  const raw = await readFile(join(publicDir, "_redirects"), "utf8").catch(() => "");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const [from, to, statusText] = trimmed.split(/\s+/);
    if (from && to) {
      redirects.set(from, { to, status: Number(statusText) || 301 });
    }
  }
  return redirects;
}

async function resolvePublicFile(publicDir, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }

  const normalized = normalize(decoded).replaceAll("\\", "/");
  if (normalized.includes("..")) return null;

  const trimmed = normalized.replace(/^\/+/, "");
  const candidates = [];
  if (!trimmed) {
    candidates.push("index.html");
  } else {
    candidates.push(trimmed);
    if (trimmed.endsWith("/")) {
      candidates.push(`${trimmed}index.html`);
    } else if (!extname(trimmed)) {
      candidates.push(`${trimmed}.html`, `${trimmed}/index.html`);
    }
  }

  for (const candidate of candidates) {
    const fullPath = resolve(publicDir, candidate);
    const rel = relative(publicDir, fullPath).split(sep).join("/");
    if (!rel || rel.startsWith("..") || rel.startsWith("/")) continue;
    if (rel === "_headers" || rel === "_redirects") continue;
    const info = await stat(fullPath).catch(() => null);
    if (info?.isFile()) return { fullPath, info };
  }
  return null;
}

async function main() {
  const { host, port, forceBuild, noBuild } = parseArgs(process.argv.slice(2));
  const publicDir = join(projectRoot, "public");

  const indexInfo = await stat(join(publicDir, "index.html")).catch(() => null);
  let needsBuild = forceBuild;
  if (!needsBuild && !noBuild) {
    if (!indexInfo?.isFile()) {
      needsBuild = true;
    } else {
      const [srcMtime, contentMtime] = await Promise.all([
        getNewestMtimeMs(join(projectRoot, "src")),
        getNewestMtimeMs(join(projectRoot, "content")),
      ]);
      if (Math.max(srcMtime, contentMtime) > indexInfo.mtimeMs) {
        needsBuild = true;
      }
    }
  }

  if (needsBuild) {
    console.log("Building ./public before starting preview server...");
    await buildSite({ root: projectRoot, requestedOutput: "public" });
  }

  const [redirects, globalHeaders] = await Promise.all([
    loadRedirects(publicDir),
    loadGlobalHeaders(publicDir),
  ]);

  const server = createServer(async (req, res) => {
    try {
      const parsed = new URL(req.url || "/", `http://${host}:${port}`);
      const pathname = parsed.pathname;

      const fileMatch = await resolvePublicFile(publicDir, pathname);
      if (!fileMatch) {
        const redirect = redirects.get(pathname);
        if (redirect) {
          res.writeHead(redirect.status, { Location: redirect.to });
          res.end();
          return;
        }
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("404 Not Found");
        return;
      }

      const { fullPath, info } = fileMatch;
      const ext = extname(fullPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      const baseHeaders = {
        ...globalHeaders,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
      };
      if (!Object.keys(globalHeaders).some((k) => k.toLowerCase() === "x-content-type-options")) {
        baseHeaders["X-Content-Type-Options"] = "nosniff";
      }

      const range = req.headers.range;
      if (range && /^bytes=\d*-\d*$/.test(range)) {
        const [startText, endText] = range.slice(6).split("-");
        let start;
        let end;
        let invalidRange = false;

        if (startText === "" && endText === "") {
          invalidRange = true;
        } else if (startText === "") {
          const suffix = Number(endText);
          if (!Number.isFinite(suffix) || suffix <= 0 || info.size === 0) {
            invalidRange = true;
          } else {
            start = Math.max(0, info.size - suffix);
            end = info.size - 1;
          }
        } else {
          start = Number(startText);
          end = endText ? Math.min(Number(endText), info.size - 1) : info.size - 1;
          if (info.size === 0 || start > end || start >= info.size) {
            invalidRange = true;
          }
        }

        if (invalidRange) {
          res.writeHead(416, { "Content-Range": `bytes */${info.size}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          ...baseHeaders,
          "Content-Range": `bytes ${start}-${end}/${info.size}`,
          "Content-Length": end - start + 1,
        });
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        createReadStream(fullPath, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        ...baseHeaders,
        "Content-Length": info.size,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      createReadStream(fullPath).pipe(res);
    } catch (error) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Server error: ${error.message}`);
    }
  });

  server.listen(port, host, () => {
    console.log(`Preview server running at http://${host}:${port}/ (serving ./public)`);
  });
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
