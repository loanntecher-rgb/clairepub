import type { AltCsvImportResult, AltTextUpdate, ImageAltItem } from '../types/epub';

export const ALT_CSV_COLUMNS = [
  'file',
  'img_index',
  'src',
  'context_before',
  'context_after',
  'decorative',
  'alt_text',
] as const;

const UTF8_BOM = '\uFEFF';
const CRLF = '\r\n';

/**
 * Formula-injection pattern for spreadsheet tools (Excel / LibreOffice Calc).
 * Neutralizes dangerous formula prefixes (=, @, leading tab/CR + formula, or +/-
 * followed by a non-space formula token) while preserving natural prose such as
 * French dialogue dashes ("- Bonjour") or em-dashes ("— Bonjour").
 */
const FORMULA_INJECTION_RE = /^(?:[\t\r]*[=@]|[\t\r]*[+-](?![ \u00A0]))/;

const TRUTHY_DECORATIVE = new Set(['true', '1', 'oui', 'yes', 'x', 'vrai', 'y', 'o']);
const FALSY_DECORATIVE = new Set(['false', '0', 'non', 'no', 'faux', 'n', '']);

/**
 * Escapes a single CSV field per RFC 4180, with optional anti-CSV-injection
 * neutralization that preserves natural editorial text.
 */
function escapeCsvCell(rawValue: string, neutralizeFormulas = true): string {
  let value = rawValue;
  if (neutralizeFormulas && value.length > 0 && FORMULA_INJECTION_RE.test(value)) {
    value = `'${value}`;
  }

  const needsQuotes =
    value.includes(',') ||
    value.includes(';') ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r') ||
    value.startsWith(' ') ||
    value.endsWith(' ');

  if (!needsQuotes) {
    return value;
  }

  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Exports extracted EPUB images to an RFC 4180 UTF-8 CSV with BOM for seamless
 * editing in Microsoft Excel (FR/EN) and LibreOffice Calc.
 */
export function exportAltTextCsv(images: ImageAltItem[]): string {
  const lines: string[] = [ALT_CSV_COLUMNS.join(',')];

  for (const item of images) {
    const row = [
      escapeCsvCell(item.documentPath, false),
      String(item.imgIndex),
      escapeCsvCell(item.src, false),
      escapeCsvCell(item.contextBefore, true),
      escapeCsvCell(item.contextAfter, true),
      item.isDecorative ? 'true' : 'false',
      escapeCsvCell(item.isDecorative ? '' : (item.alt ?? ''), true),
    ];
    lines.push(row.join(','));
  }

  return UTF8_BOM + lines.join(CRLF) + CRLF;
}

/**
 * Detects whether a CSV file uses `,` or `;` (Excel French locale default)
 * by inspecting the first logical header row outside quoted strings.
 */
function detectDelimiter(text: string): ',' | ';' {
  let inQuotes = false;
  let commaCount = 0;
  let semicolonCount = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (!inQuotes) {
      if (ch === '\n' || ch === '\r') {
        break;
      }
      if (ch === ',') {
        commaCount += 1;
      } else if (ch === ';') {
        semicolonCount += 1;
      }
    }
  }

  if (semicolonCount > 0 && commaCount === 0) {
    return ';';
  }
  if (semicolonCount > commaCount && semicolonCount >= 3) {
    return ';';
  }
  return ',';
}

interface ParsedCsvRows {
  rows: string[][];
  unclosedQuote: boolean;
}

/**
 * RFC 4180 compliant state-machine CSV parser supporting `\r\n`, `\n`, `\r`,
 * multiline quoted fields, escaped quotes (`""`), and configurable delimiter.
 */
function parseCsvRows(text: string, delimiter: ',' | ';'): ParsedCsvRows {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let fieldStarted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (!fieldStarted && ch === '"') {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }

    if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
      fieldStarted = false;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField);
      // Skip completely empty blank lines
      if (currentRow.some((cell) => cell.trim().length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      fieldStarted = false;
      continue;
    }

    currentField += ch;
    fieldStarted = true;
  }

  // Final trailing record without terminating newline
  if (fieldStarted || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim().length > 0)) {
      rows.push(currentRow);
    }
  }

  return { rows, unclosedQuote: inQuotes };
}

function normalizeArchivePath(input: string): string {
  return input.trim().replace(/\\/g, '/').replace(/^\/+/, '');
}

function getPathBasename(path: string): string {
  const normalized = normalizeArchivePath(path);
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

/**
 * Strips the single leading apostrophe inserted solely to neutralize spreadsheet
 * formula injection on export, leaving genuine apostrophes intact.
 */
function unneutralizeSpreadsheetCell(value: string): string {
  if (value.length >= 2 && value[0] === "'" && FORMULA_INJECTION_RE.test(value.slice(1))) {
    return value.slice(1);
  }
  return value;
}

function parseDecorativeFlag(
  raw: string,
  rowNumber: number,
  warnings: string[],
): boolean {
  const normalized = raw.trim().toLowerCase();
  if (TRUTHY_DECORATIVE.has(normalized)) {
    return true;
  }
  if (FALSY_DECORATIVE.has(normalized)) {
    return false;
  }
  warnings.push(
    `Row ${rowNumber}: unrecognized decorative value "${raw.trim()}", treated as false.`,
  );
  return false;
}

/**
 * Imports an author-edited Alt-Text CSV (UTF-8 with or without BOM, `,` or `;`
 * delimiter) and matches each row back to the EPUB's extracted images.
 */
export function importAltTextCsv(
  csvText: string,
  images: ImageAltItem[],
): AltCsvImportResult {
  const warnings: string[] = [];
  const cleaned = csvText.startsWith(UTF8_BOM) ? csvText.slice(1) : csvText;

  if (cleaned.trim().length === 0) {
    warnings.push('CSV input is empty.');
    return {
      updates: [],
      matchedCount: 0,
      updatedCount: 0,
      unchangedCount: 0,
      ignoredCount: 0,
      warnings,
    };
  }

  const delimiter = detectDelimiter(cleaned);
  const { rows, unclosedQuote } = parseCsvRows(cleaned, delimiter);

  if (unclosedQuote) {
    warnings.push('CSV contains an unclosed quoted field; trailing content may be truncated.');
  }

  if (rows.length === 0) {
    warnings.push('CSV contains no rows.');
    return {
      updates: [],
      matchedCount: 0,
      updatedCount: 0,
      unchangedCount: 0,
      ignoredCount: 0,
      warnings,
    };
  }

  const headerRow = rows[0].map((col) => col.trim().toLowerCase());
  const colIndex = new Map<string, number>();
  headerRow.forEach((name, idx) => {
    if (name.length > 0 && !colIndex.has(name)) {
      colIndex.set(name, idx);
    }
  });

  const fileIdx = colIndex.get('file');
  const imgIndexIdx = colIndex.get('img_index');
  const srcIdx = colIndex.get('src');
  const decorativeIdx = colIndex.get('decorative');
  const altTextIdx = colIndex.get('alt_text') ?? colIndex.get('alt');

  if (altTextIdx === undefined && decorativeIdx === undefined) {
    warnings.push(
      'Missing required CSV columns: expected at least "alt_text" or "decorative".',
    );
    return {
      updates: [],
      matchedCount: 0,
      updatedCount: 0,
      unchangedCount: 0,
      ignoredCount: Math.max(0, rows.length - 1),
      warnings,
    };
  }

  if (fileIdx === undefined && srcIdx === undefined) {
    warnings.push('Missing required image locator columns: expected "file" and/or "src".');
    return {
      updates: [],
      matchedCount: 0,
      updatedCount: 0,
      unchangedCount: 0,
      ignoredCount: Math.max(0, rows.length - 1),
      warnings,
    };
  }

  // Build deterministic lookup indices
  const byFileAndIndex = new Map<string, ImageAltItem>();
  const byFileAndSrc = new Map<string, ImageAltItem[]>();
  const bySrc = new Map<string, ImageAltItem[]>();
  const bySrcBasename = new Map<string, ImageAltItem[]>();

  for (const img of images) {
    const normFile = normalizeArchivePath(img.documentPath);
    const normSrc = normalizeArchivePath(img.src);
    const baseSrc = getPathBasename(img.src);

    byFileAndIndex.set(`${normFile}#${img.imgIndex}`, img);

    const fileSrcKey = `${normFile}|${normSrc}`;
    const fileSrcBucket = byFileAndSrc.get(fileSrcKey) ?? [];
    fileSrcBucket.push(img);
    byFileAndSrc.set(fileSrcKey, fileSrcBucket);

    const srcBucket = bySrc.get(normSrc) ?? [];
    srcBucket.push(img);
    bySrc.set(normSrc, srcBucket);

    const baseBucket = bySrcBasename.get(baseSrc) ?? [];
    baseBucket.push(img);
    bySrcBasename.set(baseSrc, baseBucket);
  }

  const matchedById = new Map<
    string,
    { item: ImageAltItem; update: AltTextUpdate | null; changed: boolean }
  >();
  let ignoredCount = 0;

  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    const rowNumber = r + 1;

    const rawFile = fileIdx !== undefined ? (row[fileIdx] ?? '') : '';
    const rawImgIndex = imgIndexIdx !== undefined ? (row[imgIndexIdx] ?? '') : '';
    const rawSrc = srcIdx !== undefined ? (row[srcIdx] ?? '') : '';
    const rawDecorative = decorativeIdx !== undefined ? (row[decorativeIdx] ?? '') : '';
    const rawAltText = altTextIdx !== undefined ? (row[altTextIdx] ?? '') : '';

    const normFile = normalizeArchivePath(rawFile);
    const normSrc = normalizeArchivePath(rawSrc);
    const parsedIndex =
      rawImgIndex.trim().length > 0 && /^\d+$/.test(rawImgIndex.trim())
        ? Number.parseInt(rawImgIndex.trim(), 10)
        : null;

    let target: ImageAltItem | undefined;

    // 1. Primary match: exact (file, img_index)
    if (normFile.length > 0 && parsedIndex !== null) {
      target = byFileAndIndex.get(`${normFile}#${parsedIndex}`);
    }

    // 2. Fallback match: exact (file, src) when unique
    if (!target && normFile.length > 0 && normSrc.length > 0) {
      const candidates = byFileAndSrc.get(`${normFile}|${normSrc}`);
      if (candidates && candidates.length === 1) {
        target = candidates[0];
      } else if (candidates && candidates.length > 1) {
        warnings.push(
          `Row ${rowNumber}: ambiguous match for file "${rawFile}" and src "${rawSrc}" (${candidates.length} candidates).`,
        );
        ignoredCount += 1;
        continue;
      }
    }

    // 3. Fallback match: exact src across archive when unique
    if (!target && normSrc.length > 0) {
      const srcCandidates = bySrc.get(normSrc);
      if (srcCandidates && srcCandidates.length === 1) {
        target = srcCandidates[0];
      } else if (srcCandidates && srcCandidates.length > 1) {
        warnings.push(
          `Row ${rowNumber}: ambiguous src fallback "${rawSrc}" matches ${srcCandidates.length} images; specify exact file and img_index.`,
        );
        ignoredCount += 1;
        continue;
      } else {
        // 4. Final fallback: src basename when unique
        const baseCandidates = bySrcBasename.get(getPathBasename(normSrc));
        if (baseCandidates && baseCandidates.length === 1) {
          target = baseCandidates[0];
        } else if (baseCandidates && baseCandidates.length > 1) {
          warnings.push(
            `Row ${rowNumber}: ambiguous image filename "${rawSrc}" matches ${baseCandidates.length} images.`,
          );
          ignoredCount += 1;
          continue;
        }
      }
    }

    if (!target) {
      warnings.push(
        `Row ${rowNumber}: no matching image found for file="${rawFile.trim()}", img_index="${rawImgIndex.trim()}", src="${rawSrc.trim()}".`,
      );
      ignoredCount += 1;
      continue;
    }

    const decorative = parseDecorativeFlag(rawDecorative, rowNumber, warnings);
    const normalizedAlt = unneutralizeSpreadsheetCell(rawAltText).replace(/\r\n?/g, '\n');

    if (decorative && normalizedAlt.trim().length > 0) {
      warnings.push(
        `Row ${rowNumber}: image "${target.id}" marked decorative; alt_text was cleared to "".`,
      );
    }

    const finalAlt = decorative ? '' : normalizedAlt;

    // Determine whether this row actually changes the image's accessibility state
    const currentDecorative = target.isDecorative;
    const currentAlt = target.isDecorative ? '' : (target.alt ?? '');

    // If an image currently has no alt attribute and the CSV leaves it non-decorative
    // and blank, treat it as untouched rather than silently injecting empty alt="".
    const leftBlankOnMissingAlt =
      !decorative && finalAlt === '' && !target.hasAltAttribute && !currentDecorative;

    const isUnchanged =
      leftBlankOnMissingAlt ||
      (decorative === currentDecorative && finalAlt === currentAlt);

    if (matchedById.has(target.id)) {
      warnings.push(
        `Row ${rowNumber}: duplicate entry for image "${target.id}"; keeping latest row.`,
      );
    }

    matchedById.set(target.id, {
      item: target,
      changed: !isUnchanged,
      update: isUnchanged
        ? null
        : {
            documentPath: target.documentPath,
            imgIndex: target.imgIndex,
            src: target.src,
            decorative,
            altText: finalAlt,
          },
    });
  }

  const updates: AltTextUpdate[] = [];
  let updatedCount = 0;
  let unchangedCount = 0;

  for (const entry of matchedById.values()) {
    if (entry.changed && entry.update) {
      updates.push(entry.update);
      updatedCount += 1;
    } else {
      unchangedCount += 1;
    }
  }

  return {
    updates,
    matchedCount: matchedById.size,
    updatedCount,
    unchangedCount,
    ignoredCount,
    warnings,
  };
}
