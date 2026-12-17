import { lstat, readdir, readFile } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";

const SUPPORTED_IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function parsePngDimensions(buf) {
  if (buf.length < 24) return null;
  if (
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47 ||
    buf[4] !== 0x0d ||
    buf[5] !== 0x0a ||
    buf[6] !== 0x1a ||
    buf[7] !== 0x0a
  ) {
    return null;
  }
  if (buf.toString("ascii", 12, 16) !== "IHDR") return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

function parseJpegDimensions(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset < buf.length) {
    while (offset < buf.length && buf[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buf.length) break;

    const marker = buf[offset];
    offset += 1;

    // Standalone markers without payload length
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }
    // EOI or SOS (SOF always precedes SOS)
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }

    if (offset + 2 > buf.length) break;
    const segmentLength = buf.readUInt16BE(offset);
    if (segmentLength < 2) break;

    // SOF0..SOF3 (baseline, extended sequential, progressive, lossless)
    if (marker >= 0xc0 && marker <= 0xc3) {
      if (offset + 7 > buf.length) break;
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      if (width <= 0 || height <= 0) return null;
      return { width, height };
    }

    offset += segmentLength;
  }
  return null;
}

function parseWebpDimensions(buf) {
  if (buf.length < 16) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataOffset = offset + 8;

    if (chunkId === "VP8X") {
      if (dataOffset + 10 > buf.length) return null;
      const width = 1 + (buf[dataOffset + 4] | (buf[dataOffset + 5] << 8) | (buf[dataOffset + 6] << 16));
      const height = 1 + (buf[dataOffset + 7] | (buf[dataOffset + 8] << 8) | (buf[dataOffset + 9] << 16));
      if (width <= 0 || height <= 0) return null;
      return { width, height };
    }

    if (chunkId === "VP8 ") {
      if (dataOffset + 10 > buf.length) return null;
      // Bit 0 of frame tag indicates keyframe (0 = keyframe)
      if ((buf[dataOffset] & 0x01) !== 0) return null;
      if (buf[dataOffset + 3] !== 0x9d || buf[dataOffset + 4] !== 0x01 || buf[dataOffset + 5] !== 0x2a) {
        return null;
      }
      const width = buf.readUInt16LE(dataOffset + 6) & 0x3fff;
      const height = buf.readUInt16LE(dataOffset + 8) & 0x3fff;
      if (width <= 0 || height <= 0) return null;
      return { width, height };
    }

    if (chunkId === "VP8L") {
      if (dataOffset + 5 > buf.length) return null;
      if (buf[dataOffset] !== 0x2f) return null;
      const bits = buf.readUInt32LE(dataOffset + 1);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      if (width <= 0 || height <= 0) return null;
      return { width, height };
    }

    offset = dataOffset + chunkSize + (chunkSize & 1);
  }

  return null;
}

/**
 * Reads intrinsic `{ width, height }` from a `.png`, `.jpg`/`.jpeg`, or `.webp` file.
 * Returns `null` for unsupported extensions or unrecognized headers.
 */
export async function readImageDimensions(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (!SUPPORTED_IMAGE_EXTENSIONS.has(ext)) {
    return null;
  }

  const buf = await readFile(filePath);
  if (ext === ".png") return parsePngDimensions(buf);
  if (ext === ".jpg" || ext === ".jpeg") return parseJpegDimensions(buf);
  if (ext === ".webp") return parseWebpDimensions(buf);
  return null;
}

async function scanDirectory(dirPath, root, dimensionsMap) {
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  entries.sort((a, b) => a.name.localeCompare(b.name, "en"));

  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    const relPath = relative(root, fullPath).split(sep).join("/");

    if (relPath === "assets/archive" || relPath.startsWith("assets/archive/")) {
      continue;
    }

    const info = await lstat(fullPath);
    if (info.isSymbolicLink()) continue;

    if (info.isDirectory()) {
      await scanDirectory(fullPath, root, dimensionsMap);
      continue;
    }

    if (!info.isFile()) continue;
    if (!SUPPORTED_IMAGE_EXTENSIONS.has(extname(entry.name).toLowerCase())) continue;

    const dims = await readImageDimensions(fullPath);
    if (dims) {
      dimensionsMap.set(relPath, dims);
    }
  }
}

/**
 * Recursively scans `assets/` (skipping `assets/archive/` and non-image files)
 * and returns `Map<string, { width: number, height: number }>` keyed by POSIX relative path.
 */
export async function collectAssetImageDimensions(root) {
  const dimensions = new Map();
  await scanDirectory(join(root, "assets"), root, dimensions);
  return dimensions;
}
