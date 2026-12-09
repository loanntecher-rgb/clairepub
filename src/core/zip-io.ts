import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { EpubFileEntry, OcfZipInspection } from '../types/epub';

const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

export const EPUB_MIMETYPE_VALUE = 'application/epub+zip';
export const EPUB_MIMETYPE_BYTES = strToU8(EPUB_MIMETYPE_VALUE);

interface RawZipHeaderMeta {
  path: string;
  entryIndex: number;
  localHeaderOffset: number;
  compressionMethod: number;
  extraFieldLength: number;
  compressedSize: number;
  uncompressedSize: number;
}

/**
 * Normalize archive path to forward slashes without leading slash.
 */
export function normalizeZipPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '');
}

/**
 * Infer a MIME type from file extension when manifest metadata is unavailable.
 */
export function inferMediaType(path: string): string {
  const lower = path.toLowerCase();
  if (lower === 'mimetype') return 'text/plain';
  if (lower.endsWith('.xhtml') || lower.endsWith('.xht')) return 'application/xhtml+xml';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html';
  if (lower.endsWith('.opf')) return 'application/oebps-package+xml';
  if (lower.endsWith('.ncx')) return 'application/x-dtbncx+xml';
  if (lower.endsWith('.xml')) return 'application/xml';
  if (lower.endsWith('.css')) return 'text/css';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.woff2')) return 'font/woff2';
  if (lower.endsWith('.woff')) return 'font/woff';
  if (lower.endsWith('.ttf')) return 'font/ttf';
  if (lower.endsWith('.otf')) return 'font/otf';
  if (lower.endsWith('.js')) return 'application/javascript';
  return 'application/octet-stream';
}

/**
 * Parse ZIP Central Directory + Local File Headers directly from raw bytes.
 * Gives exact entry ordering, byte offsets, compression method, and extra-field length
 * required to validate EPUB OCF 3.3 §4.3 compliance.
 */
function parseZipHeaders(zipBytes: Uint8Array): RawZipHeaderMeta[] {
  const len = zipBytes.byteLength;
  if (len < 22) {
    return [];
  }

  const dv = new DataView(zipBytes.buffer, zipBytes.byteOffset, len);

  // Locate End of Central Directory (EOCD) record scanning backwards (max comment = 65535)
  const minOffset = Math.max(0, len - 22 - 65535);
  let eocdOffset = -1;
  for (let pos = len - 22; pos >= minOffset; pos--) {
    if (dv.getUint32(pos, true) === EOCD_SIG) {
      const commentLen = dv.getUint16(pos + 20, true);
      if (pos + 22 + commentLen === len) {
        eocdOffset = pos;
        break;
      }
    }
  }

  if (eocdOffset === -1) {
    return parseSequentialLocalHeaders(zipBytes);
  }

  const totalEntries = dv.getUint16(eocdOffset + 10, true);
  const cdOffset = dv.getUint32(eocdOffset + 16, true);
  const results: RawZipHeaderMeta[] = [];

  let cursor = cdOffset;
  for (let i = 0; i < totalEntries && cursor + 46 <= len; i++) {
    if (dv.getUint32(cursor, true) !== CENTRAL_DIR_HEADER_SIG) {
      break;
    }

    const cdMethod = dv.getUint16(cursor + 10, true);
    const compressedSize = dv.getUint32(cursor + 20, true);
    const uncompressedSize = dv.getUint32(cursor + 24, true);
    const nameLen = dv.getUint16(cursor + 28, true);
    const cdExtraLen = dv.getUint16(cursor + 30, true);
    const commentLen = dv.getUint16(cursor + 32, true);
    const localHeaderOffset = dv.getUint32(cursor + 42, true);

    const nameBytes = zipBytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const path = normalizeZipPath(strFromU8(nameBytes));

    // Read the actual Local File Header at localHeaderOffset for true LFH method & extra field length
    let lfhMethod = cdMethod;
    let lfhExtraLen = cdExtraLen;
    if (
      localHeaderOffset + 30 <= len &&
      dv.getUint32(localHeaderOffset, true) === LOCAL_FILE_HEADER_SIG
    ) {
      lfhMethod = dv.getUint16(localHeaderOffset + 8, true);
      lfhExtraLen = dv.getUint16(localHeaderOffset + 28, true);
    }

    results.push({
      path,
      entryIndex: i,
      localHeaderOffset,
      compressionMethod: lfhMethod,
      extraFieldLength: lfhExtraLen,
      compressedSize,
      uncompressedSize,
    });

    cursor += 46 + nameLen + cdExtraLen + commentLen;
  }

  // Sort by localHeaderOffset so entryIndex matches physical archive order
  results.sort((a, b) => a.localHeaderOffset - b.localHeaderOffset);
  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    if (item) {
      item.entryIndex = i;
    }
  }

  return results;
}

/**
 * Fallback sequential Local File Header reader if EOCD is unavailable.
 */
function parseSequentialLocalHeaders(zipBytes: Uint8Array): RawZipHeaderMeta[] {
  const len = zipBytes.byteLength;
  const dv = new DataView(zipBytes.buffer, zipBytes.byteOffset, len);
  const results: RawZipHeaderMeta[] = [];
  let offset = 0;
  let index = 0;

  while (offset + 30 <= len && dv.getUint32(offset, true) === LOCAL_FILE_HEADER_SIG) {
    const compressionMethod = dv.getUint16(offset + 8, true);
    const compressedSize = dv.getUint32(offset + 18, true);
    const uncompressedSize = dv.getUint32(offset + 22, true);
    const nameLen = dv.getUint16(offset + 26, true);
    const extraFieldLength = dv.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    if (nameStart + nameLen > len) break;

    const path = normalizeZipPath(strFromU8(zipBytes.subarray(nameStart, nameStart + nameLen)));
    results.push({
      path,
      entryIndex: index++,
      localHeaderOffset: offset,
      compressionMethod,
      extraFieldLength,
      compressedSize,
      uncompressedSize,
    });

    const nextOffset = nameStart + nameLen + extraFieldLength + compressedSize;
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }

  return results;
}

/**
 * Inspect raw ZIP bytes for strict EPUB OCF 3.3 §4.3 compliance:
 * 1. `mimetype` exists
 * 2. It is the very first entry in the archive
 * 3. Its Local File Header starts at byte offset 0
 * 4. Compression method is 0 (STORE / uncompressed)
 * 5. Local File Header extra field length is 0
 * 6. Exact 20-byte ASCII content: `application/epub+zip`
 */
export function inspectEpubZipBytes(zipBytes: Uint8Array): OcfZipInspection {
  const headers = parseZipHeaders(zipBytes);
  let unzipped: Record<string, Uint8Array> = {};
  try {
    unzipped = unzipSync(zipBytes);
  } catch {
    return {
      hasMimetype: false,
      isFirstEntry: false,
      isAtOffsetZero: false,
      isUncompressed: false,
      hasNoExtraField: false,
      hasExactContent: false,
      actualContent: null,
      compressionMethod: null,
      extraFieldLength: null,
      isStrictOcfValid: false,
    };
  }

  const mimetypeHeader = headers.find((h) => h.path === 'mimetype');
  const rawMimetypeBytes = unzipped['mimetype'];

  if (!mimetypeHeader && !rawMimetypeBytes) {
    return {
      hasMimetype: false,
      isFirstEntry: false,
      isAtOffsetZero: false,
      isUncompressed: false,
      hasNoExtraField: false,
      hasExactContent: false,
      actualContent: null,
      compressionMethod: null,
      extraFieldLength: null,
      isStrictOcfValid: false,
    };
  }

  const actualContent = rawMimetypeBytes ? strFromU8(rawMimetypeBytes) : null;
  const hasMimetype = true;
  const isFirstEntry = mimetypeHeader ? mimetypeHeader.entryIndex === 0 : false;
  const isAtOffsetZero = mimetypeHeader ? mimetypeHeader.localHeaderOffset === 0 : false;
  const compressionMethod = mimetypeHeader ? mimetypeHeader.compressionMethod : null;
  const extraFieldLength = mimetypeHeader ? mimetypeHeader.extraFieldLength : null;
  const isUncompressed = compressionMethod === 0;
  const hasNoExtraField = extraFieldLength === 0;
  const hasExactContent =
    rawMimetypeBytes !== undefined &&
    rawMimetypeBytes.byteLength === EPUB_MIMETYPE_BYTES.byteLength &&
    actualContent === EPUB_MIMETYPE_VALUE;

  // Double-check literal offset 0 LFH bytes when mimetype claims offset 0
  let verifiedOffsetZero = isAtOffsetZero;
  if (verifiedOffsetZero && zipBytes.byteLength >= 38) {
    const dv = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    const sig = dv.getUint32(0, true);
    const nameLen = dv.getUint16(26, true);
    const lfhName = strFromU8(zipBytes.subarray(30, 30 + nameLen));
    verifiedOffsetZero = sig === LOCAL_FILE_HEADER_SIG && lfhName === 'mimetype';
  }

  const isStrictOcfValid =
    hasMimetype &&
    isFirstEntry &&
    verifiedOffsetZero &&
    isUncompressed &&
    hasNoExtraField &&
    hasExactContent;

  return {
    hasMimetype,
    isFirstEntry,
    isAtOffsetZero: verifiedOffsetZero,
    isUncompressed,
    hasNoExtraField,
    hasExactContent,
    actualContent,
    compressionMethod,
    extraFieldLength,
    isStrictOcfValid,
  };
}

/**
 * Read all files from a ZIP archive using fflate while preserving exact Local File Header metadata.
 */
export function readZipEntries(zipBytes: Uint8Array): Map<string, EpubFileEntry> {
  const headers = parseZipHeaders(zipBytes);
  const headerByPath = new Map<string, RawZipHeaderMeta>();
  for (const h of headers) {
    headerByPath.set(h.path, h);
  }

  const rawEntries = unzipSync(zipBytes);
  const entries = new Map<string, EpubFileEntry>();
  let fallbackIndex = 0;

  // Insert in physical header order when available
  const orderedPaths: string[] = [];
  const seen = new Set<string>();
  for (const h of headers) {
    if (!h.path.endsWith('/') && rawEntries[h.path] !== undefined) {
      orderedPaths.push(h.path);
      seen.add(h.path);
    }
  }
  for (const rawKey of Object.keys(rawEntries)) {
    const normalized = normalizeZipPath(rawKey);
    if (!normalized || normalized.endsWith('/') || seen.has(normalized)) continue;
    orderedPaths.push(normalized);
    seen.add(normalized);
  }

  for (const path of orderedPaths) {
    const data = rawEntries[path] ?? rawEntries[`/${path}`];
    if (!data) continue;
    const meta = headerByPath.get(path);
    entries.set(path, {
      path,
      data,
      size: data.byteLength,
      mediaType: inferMediaType(path),
      compressionMethod: meta?.compressionMethod ?? 8,
      entryIndex: meta?.entryIndex ?? fallbackIndex,
      localHeaderOffset: meta?.localHeaderOffset ?? 0,
      extraFieldLength: meta?.extraFieldLength ?? 0,
    });
    fallbackIndex++;
  }

  return entries;
}

/**
 * Write a strictly compliant OCF EPUB 3 ZIP archive using fflate:
 * - Entry 0 at byte offset 0 is ALWAYS `mimetype`, uncompressed (`level: 0` / STORE),
 *   with zero extra field and exact 20 bytes `application/epub+zip`.
 * - All remaining files follow, compressed with DEFLATE (`level: 6`).
 */
export function writeEpubZip(files: Map<string, EpubFileEntry>): Uint8Array {
  const zippable: Zippable = {};

  // 1. Guarantee mimetype is strictly first, uncompressed (STORE), exact 20 bytes, no extra field
  zippable['mimetype'] = [new Uint8Array(EPUB_MIMETYPE_BYTES), { level: 0 }];

  // 2. Write META-INF/container.xml second if present, then remaining entries in deterministic order
  const containerEntry = files.get('META-INF/container.xml');
  if (containerEntry) {
    zippable['META-INF/container.xml'] = [containerEntry.data, { level: 6 }];
  }

  const remainingPaths = Array.from(files.keys())
    .filter((p) => {
      const normalized = normalizeZipPath(p);
      return (
        normalized.length > 0 &&
        !normalized.endsWith('/') &&
        normalized !== 'mimetype' &&
        normalized !== 'META-INF/container.xml'
      );
    })
    .sort((a, b) => a.localeCompare(b));

  for (const path of remainingPaths) {
    const entry = files.get(path);
    if (!entry) continue;
    zippable[normalizeZipPath(path)] = [entry.data, { level: 6 }];
  }

  return zipSync(zippable);
}
