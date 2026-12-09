import { strFromU8, strToU8 } from 'fflate';
import type {
  A11yMetadata,
  AltTextUpdate,
  DiffLine,
  EpubArchive,
  EpubFileEntry,
  FixChange,
  FixId,
  FixPreview,
  FixResult,
  LocalizedText,
} from '../types/epub';
import { DPUB_ARIA_MAP } from './auditor';
import {
  buildArchiveFromFiles,
  computeRelativeHref,
  EPUB_OPS_NS,
  getDirPrefix,
  getEpubType,
  getXmlLang,
  OPF_NS,
  parseStrictXml,
  resolveArchivePath,
  serializeStrictXml,
  XHTML_NS,
  XML_NS,
  XMLNS_NS,
} from './epub-parser';
import { EPUB_MIMETYPE_BYTES, EPUB_MIMETYPE_VALUE, inspectEpubZipBytes, writeEpubZip } from './zip-io';

/**
 * Serialize a modified XML/XHTML Document with clean line breaks after <?xml ...?> and
 * <!DOCTYPE ...> so line-by-line diffs stay readable while strictly preserving XML validity
 * and namespaces (xmlns, xmlns:epub).
 */
export function serializeXmlDocument(doc: Document, originalSource?: string): string {
  let serialized = serializeStrictXml(doc, originalSource);
  serialized = serialized.replace(/^(<\?xml[^?]*\?>)[ \t]*(?=\S)/i, '$1\n');
  serialized = serialized.replace(
    /(<!DOCTYPE\s+(?:[^>\[]|\[[^\]]*\])+>)[ \t]*(?=\S)/i,
    '$1\n',
  );
  return serialized;
}

const FIX_TITLES: Record<FixId, LocalizedText> = {
  'fix-ocf-mimetype': {
    fr: 'Corriger l’entrée ZIP mimetype (OCF strict)',
    en: 'Fix ZIP mimetype entry (strict OCF)',
  },
  'fix-html-lang': {
    fr: 'Déclarer lang et xml:lang sur <html>',
    en: 'Declare lang and xml:lang on <html>',
  },
  'fix-doc-title': {
    fr: 'Renseigner les balises <title> manquantes ou vides',
    en: 'Populate missing or empty <title> elements',
  },
  'fix-epub-type-aria': {
    fr: 'Ajouter les rôles DPUB-ARIA correspondant aux epub:type',
    en: 'Add matching DPUB-ARIA roles for epub:type attributes',
  },
  'fix-table-headers': {
    fr: 'Structurer les en-têtes de tableaux (<th scope>)',
    en: 'Structure table headers (<th scope>)',
  },
  'fix-heading-levels': {
    fr: 'Normaliser les sauts de niveaux de titres (h1→h3)',
    en: 'Normalize skipped heading levels (h1→h3)',
  },
  'fix-nav-landmarks': {
    fr: 'Ajouter les repères <nav epub:type="landmarks">',
    en: 'Add <nav epub:type="landmarks"> navigation block',
  },
};

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function getElements(root: Document | Element, localName: string): Element[] {
  const list = root.getElementsByTagNameNS('*', localName);
  const out: Element[] = [];
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (el) out.push(el);
  }
  return out;
}

/**
 * Compute a concise, deterministic line-by-line diff (LCS with ±2 context lines).
 */
export function computeLineDiff(before: string, after: string, contextRadius = 2): DiffLine[] {
  const a = before.replace(/\r\n/g, '\n').split('\n');
  const b = after.replace(/\r\n/g, '\n').split('\n');

  // Guard for very large documents: fall back to prefix/suffix diffing around changed range
  if (a.length * b.length > 250_000) {
    let prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
    let suffix = 0;
    while (
      suffix < a.length - prefix &&
      suffix < b.length - prefix &&
      a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
    ) {
      suffix++;
    }
    const out: DiffLine[] = [];
    const ctxStart = Math.max(0, prefix - contextRadius);
    for (let i = ctxStart; i < prefix; i++) {
      out.push({ type: 'context', lineNumberBefore: i + 1, lineNumberAfter: i + 1, text: a[i]! });
    }
    for (let i = prefix; i < a.length - suffix; i++) {
      out.push({ type: 'removed', lineNumberBefore: i + 1, text: a[i]! });
    }
    for (let j = prefix; j < b.length - suffix; j++) {
      out.push({ type: 'added', lineNumberAfter: j + 1, text: b[j]! });
    }
    const afterStartA = a.length - suffix;
    const afterStartB = b.length - suffix;
    const ctxEnd = Math.min(suffix, contextRadius);
    for (let k = 0; k < ctxEnd; k++) {
      out.push({
        type: 'context',
        lineNumberBefore: afterStartA + k + 1,
        lineNumberAfter: afterStartB + k + 1,
        text: a[afterStartA + k]!,
      });
    }
    return out;
  }

  // Standard LCS DP table
  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    const row = dp[i]!;
    const nextRow = dp[i + 1]!;
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        row[j] = (nextRow[j + 1] ?? 0) + 1;
      } else {
        row[j] = Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0);
      }
    }
  }

  const raw: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'context', lineNumberBefore: i + 1, lineNumberAfter: j + 1, text: a[i]! });
      i++;
      j++;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      raw.push({ type: 'removed', lineNumberBefore: i + 1, text: a[i]! });
      i++;
    } else {
      raw.push({ type: 'added', lineNumberAfter: j + 1, text: b[j]! });
      j++;
    }
  }
  while (i < m) {
    raw.push({ type: 'removed', lineNumberBefore: i + 1, text: a[i]! });
    i++;
  }
  while (j < n) {
    raw.push({ type: 'added', lineNumberAfter: j + 1, text: b[j]! });
    j++;
  }

  // Keep only changed lines and ±contextRadius surrounding context lines
  const keep = new Uint8Array(raw.length);
  for (let idx = 0; idx < raw.length; idx++) {
    if (raw[idx]!.type !== 'context') {
      const start = Math.max(0, idx - contextRadius);
      const end = Math.min(raw.length - 1, idx + contextRadius);
      for (let k = start; k <= end; k++) keep[k] = 1;
    }
  }

  return raw.filter((_, idx) => keep[idx] === 1);
}

/**
 * Extract chapter title labels mapped by resolved archive path from nav.xhtml TOC.
 */
function buildNavTitleMap(archive: EpubArchive): Map<string, string> {
  const map = new Map<string, string>();
  if (!archive.navPath || !archive.navContent || !archive.navWellFormed) return map;
  const parsed = parseStrictXml(archive.navContent, 'application/xhtml+xml');
  if (!parsed.isWellFormed) return map;

  const navDir = getDirPrefix(archive.navPath);
  const anchors = getElements(parsed.doc, 'a');
  for (const a of anchors) {
    const href = a.getAttribute('href');
    const text = normalizeWhitespace(a.textContent ?? '');
    if (!href || !text) continue;
    const resolved = resolveArchivePath(archive.files, navDir, href);
    if (resolved && !map.has(resolved)) {
      map.set(resolved, text);
    }
  }
  return map;
}

function deriveFallbackTitle(filePath: string, bookTitle: string): string {
  const fileName = filePath.split('/').pop() ?? filePath;
  const stem = fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  if (stem) {
    const capitalized = stem.charAt(0).toUpperCase() + stem.slice(1);
    return bookTitle ? `${capitalized} — ${bookTitle}` : capitalized;
  }
  return bookTitle || 'Document';
}

/* ============================================================================
 * Individual XML-safe document fixers
 * ============================================================================ */

function fixHtmlLangInXml(source: string, fallbackLang: string): { changed: boolean; result: string; langUsed: string } {
  const parsed = parseStrictXml(source, 'application/xhtml+xml');
  if (!parsed.isWellFormed) return { changed: false, result: source, langUsed: '' };

  const htmlEl = parsed.doc.documentElement;
  if (!htmlEl || htmlEl.localName.toLowerCase() !== 'html') {
    return { changed: false, result: source, langUsed: '' };
  }

  const existingLang = htmlEl.getAttribute('lang')?.trim() ?? '';
  const existingXmlLang = getXmlLang(htmlEl) ?? '';
  const targetLang = fallbackLang || existingLang || existingXmlLang;
  if (!targetLang) return { changed: false, result: source, langUsed: '' };

  const alreadyValid =
    existingLang.length > 0 &&
    existingXmlLang.length > 0 &&
    existingLang.toLowerCase() === existingXmlLang.toLowerCase();

  if (alreadyValid) return { changed: false, result: source, langUsed: existingLang };

  const resolvedLang = existingLang || existingXmlLang || targetLang;
  htmlEl.setAttribute('lang', resolvedLang);
  htmlEl.setAttributeNS(XML_NS, 'xml:lang', resolvedLang);

  return {
    changed: true,
    result: serializeXmlDocument(parsed.doc, source),
    langUsed: resolvedLang,
  };
}

function fixDocTitleInXml(
  source: string,
  filePath: string,
  navTitles: Map<string, string>,
  bookTitle: string,
): { changed: boolean; result: string; titleUsed: string } {
  const parsed = parseStrictXml(source, 'application/xhtml+xml');
  if (!parsed.isWellFormed) return { changed: false, result: source, titleUsed: '' };

  const head =
    parsed.doc.getElementsByTagNameNS(XHTML_NS, 'head')[0] ??
    parsed.doc.getElementsByTagName('head')[0];
  if (!head) return { changed: false, result: source, titleUsed: '' };

  const existingTitleEl =
    head.getElementsByTagNameNS(XHTML_NS, 'title')[0] ??
    head.getElementsByTagName('title')[0] ??
    null;

  if (existingTitleEl && normalizeWhitespace(existingTitleEl.textContent ?? '').length > 0) {
    return { changed: false, result: source, titleUsed: '' };
  }

  // Derive title: first <h1> -> nav.xhtml label -> first <h2> -> filename fallback
  const h1 = getElements(parsed.doc, 'h1')[0];
  const h2 = getElements(parsed.doc, 'h2')[0];
  const derived =
    normalizeWhitespace(h1?.textContent ?? '') ||
    navTitles.get(filePath) ||
    normalizeWhitespace(h2?.textContent ?? '') ||
    deriveFallbackTitle(filePath, bookTitle);

  if (existingTitleEl) {
    existingTitleEl.textContent = derived;
  } else {
    const titleEl = parsed.doc.createElementNS(XHTML_NS, 'title');
    titleEl.textContent = derived;
    head.insertBefore(titleEl, head.firstChild);
  }

  return {
    changed: true,
    result: serializeXmlDocument(parsed.doc, source),
    titleUsed: derived,
  };
}

function fixEpubTypeAriaInXml(source: string): { changed: boolean; result: string; count: number } {
  const parsed = parseStrictXml(source, 'application/xhtml+xml');
  if (!parsed.isWellFormed) return { changed: false, result: source, count: 0 };

  let count = 0;
  const allElements = parsed.doc.getElementsByTagName('*');
  for (let i = 0; i < allElements.length; i++) {
    const el = allElements[i];
    if (!el) continue;
    // Never overwrite link semantics on <a href="..."> (e.g. landmark links <a epub:type="toc">)
    if (el.localName.toLowerCase() === 'a' && el.hasAttribute('href')) continue;
    const epubType = getEpubType(el);
    if (!epubType) continue;

    const tokens = epubType.split(/\s+/).filter(Boolean);
    const matched = tokens.find((t) => DPUB_ARIA_MAP[t] !== undefined);
    if (!matched) continue;

    const expectedRole = DPUB_ARIA_MAP[matched]!;
    const existingRoles = (el.getAttribute('role') ?? '').split(/\s+/).filter(Boolean);
    if (!existingRoles.includes(expectedRole)) {
      el.setAttribute('role', expectedRole);
      count++;
    }
  }

  if (count === 0) return { changed: false, result: source, count: 0 };
  return {
    changed: true,
    result: serializeXmlDocument(parsed.doc, source),
    count,
  };
}

function fixTableHeadersInXml(source: string): { changed: boolean; result: string; count: number } {
  const parsed = parseStrictXml(source, 'application/xhtml+xml');
  if (!parsed.isWellFormed) return { changed: false, result: source, count: 0 };

  let count = 0;
  const tables = getElements(parsed.doc, 'table');

  for (const table of tables) {
    const role = (table.getAttribute('role') ?? '').trim().toLowerCase();
    if (role === 'presentation' || role === 'none') continue;

    const existingThs = getElements(table, 'th');
    const rows = getElements(table, 'tr');

    if (existingThs.length === 0) {
      if (rows.length < 2) continue;
      const firstRow = rows[0]!;
      const directTds: Element[] = [];
      for (let child = firstRow.firstChild; child !== null; child = child.nextSibling) {
        if (child.nodeType === 1 && (child as Element).localName.toLowerCase() === 'td') {
          directTds.push(child as Element);
        }
      }
      if (directTds.length === 0) continue;

      // Promote each <td> in first row to <th scope="col">
      for (const td of directTds) {
        const th = parsed.doc.createElementNS(XHTML_NS, 'th');
        for (let a = 0; a < td.attributes.length; a++) {
          const attr = td.attributes[a];
          if (attr) {
            th.setAttribute(attr.name, attr.value);
          }
        }
        th.setAttribute('scope', 'col');
        while (td.firstChild) {
          th.appendChild(td.firstChild);
        }
        firstRow.replaceChild(th, td);
      }

      // Wrap promoted first row into <thead> if not already inside <thead>
      const parentLocal = firstRow.parentNode && firstRow.parentNode.nodeType === 1
        ? (firstRow.parentNode as Element).localName.toLowerCase()
        : '';
      if (parentLocal !== 'thead') {
        const thead = parsed.doc.createElementNS(XHTML_NS, 'thead');
        firstRow.parentNode?.removeChild(firstRow);
        thead.appendChild(firstRow);

        // Insert <thead> after <caption> / <colgroup> if present
        let insertBeforeNode: Node | null = table.firstChild;
        while (insertBeforeNode) {
          if (insertBeforeNode.nodeType === 1) {
            const lname = (insertBeforeNode as Element).localName.toLowerCase();
            if (lname !== 'caption' && lname !== 'colgroup') {
              break;
            }
          }
          insertBeforeNode = insertBeforeNode.nextSibling;
        }
        table.insertBefore(thead, insertBeforeNode);
      }

      count++;
    } else {
      // Table already has <th> elements: add missing scope attributes
      let tableUpdated = false;
      const firstRow = rows[0] ?? null;
      for (const th of existingThs) {
        const scope = (th.getAttribute('scope') ?? '').trim();
        const id = (th.getAttribute('id') ?? '').trim();
        if (scope || id) continue;

        const row = th.parentNode as Element | null;
        const rowParent = row?.parentNode as Element | null;
        const inThead = rowParent?.localName?.toLowerCase() === 'thead';
        const isFirstRow = row === firstRow;

        if (inThead || isFirstRow) {
          th.setAttribute('scope', 'col');
        } else {
          // Check if first element cell in row
          let firstCell: Element | null = null;
          if (row) {
            for (let c = row.firstChild; c !== null; c = c.nextSibling) {
              if (c.nodeType === 1) {
                firstCell = c as Element;
                break;
              }
            }
          }
          th.setAttribute('scope', firstCell === th ? 'row' : 'col');
        }
        tableUpdated = true;
      }
      if (tableUpdated) count++;
    }
  }

  if (count === 0) return { changed: false, result: source, count: 0 };
  return {
    changed: true,
    result: serializeXmlDocument(parsed.doc, source),
    count,
  };
}

function fixHeadingLevelsInXml(source: string): { changed: boolean; result: string; count: number } {
  const parsed = parseStrictXml(source, 'application/xhtml+xml');
  if (!parsed.isWellFormed) return { changed: false, result: source, count: 0 };

  const body =
    parsed.doc.getElementsByTagNameNS(XHTML_NS, 'body')[0] ??
    parsed.doc.getElementsByTagName('body')[0] ??
    parsed.doc.documentElement;
  if (!body) return { changed: false, result: source, count: 0 };

  const headings: Array<{ el: Element; level: number }> = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 1) {
      const el = node as Element;
      const m = /^h([1-6])$/i.exec(el.localName);
      if (m && m[1]) {
        headings.push({ el, level: Number.parseInt(m[1], 10) });
      }
    }
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      walk(child);
    }
  };
  walk(body);

  let prevNormLevel = 0;
  let count = 0;

  for (const item of headings) {
    let targetLevel = item.level;
    if (prevNormLevel > 0 && item.level > prevNormLevel + 1) {
      targetLevel = prevNormLevel + 1;
    }

    if (targetLevel !== item.level && item.el.parentNode) {
      const replacement = parsed.doc.createElementNS(XHTML_NS, `h${targetLevel}`);
      for (let a = 0; a < item.el.attributes.length; a++) {
        const attr = item.el.attributes[a];
        if (attr) {
          if (attr.namespaceURI) {
            replacement.setAttributeNS(attr.namespaceURI, attr.name, attr.value);
          } else {
            replacement.setAttribute(attr.name, attr.value);
          }
        }
      }
      while (item.el.firstChild) {
        replacement.appendChild(item.el.firstChild);
      }
      item.el.parentNode.replaceChild(replacement, item.el);
      count++;
    }
    prevNormLevel = targetLevel;
  }

  if (count === 0) return { changed: false, result: source, count: 0 };
  return {
    changed: true,
    result: serializeXmlDocument(parsed.doc, source),
    count,
  };
}

function fixNavLandmarksInXml(
  source: string,
  archive: EpubArchive,
): { changed: boolean; result: string } {
  if (!archive.navPath) return { changed: false, result: source };
  const parsed = parseStrictXml(source, 'application/xhtml+xml');
  if (!parsed.isWellFormed) return { changed: false, result: source };

  const navElements = getElements(parsed.doc, 'nav');
  let tocNav: Element | null = null;
  for (const navEl of navElements) {
    const tokens = (getEpubType(navEl) ?? '').split(/\s+/).filter(Boolean);
    if (tokens.includes('landmarks')) {
      return { changed: false, result: source };
    }
    if (tokens.includes('toc') && !tocNav) {
      tocNav = navEl;
    }
  }

  const htmlEl = parsed.doc.documentElement;
  if (htmlEl && !htmlEl.getAttribute('xmlns:epub')) {
    htmlEl.setAttributeNS(XMLNS_NS, 'xmlns:epub', EPUB_OPS_NS);
  }

  const body =
    parsed.doc.getElementsByTagNameNS(XHTML_NS, 'body')[0] ??
    parsed.doc.getElementsByTagName('body')[0];
  if (!body) return { changed: false, result: source };

  const isFrench = (archive.metadata.language[0] ?? 'fr').toLowerCase().startsWith('fr');
  const landmarksNav = parsed.doc.createElementNS(XHTML_NS, 'nav');
  landmarksNav.setAttributeNS(EPUB_OPS_NS, 'epub:type', 'landmarks');
  landmarksNav.setAttribute('role', 'doc-landmarks');
  landmarksNav.setAttribute('hidden', 'hidden');

  const h2 = parsed.doc.createElementNS(XHTML_NS, 'h2');
  h2.textContent = isFrench ? 'Repères' : 'Landmarks';
  landmarksNav.appendChild(h2);

  const ol = parsed.doc.createElementNS(XHTML_NS, 'ol');

  if (tocNav) {
    let tocId = tocNav.getAttribute('id')?.trim() ?? '';
    if (!tocId) {
      tocId = 'toc';
      tocNav.setAttribute('id', tocId);
    }
    const li = parsed.doc.createElementNS(XHTML_NS, 'li');
    const a = parsed.doc.createElementNS(XHTML_NS, 'a');
    a.setAttributeNS(EPUB_OPS_NS, 'epub:type', 'toc');
    a.setAttribute('href', `#${tocId}`);
    a.textContent = isFrench ? 'Table des matières' : 'Table of Contents';
    li.appendChild(a);
    ol.appendChild(li);
  }

  const firstContentDoc =
    archive.spine.find((d) => d.path !== archive.navPath && d.linear) ??
    archive.spine.find((d) => d.path !== archive.navPath) ??
    archive.spine[0];

  if (firstContentDoc) {
    const li = parsed.doc.createElementNS(XHTML_NS, 'li');
    const a = parsed.doc.createElementNS(XHTML_NS, 'a');
    a.setAttributeNS(EPUB_OPS_NS, 'epub:type', 'bodymatter');
    a.setAttribute('href', computeRelativeHref(archive.navPath, firstContentDoc.path));
    a.textContent = isFrench ? 'Début du contenu' : 'Start of Content';
    li.appendChild(a);
    ol.appendChild(li);
  }

  landmarksNav.appendChild(ol);
  body.appendChild(parsed.doc.createTextNode('\n  '));
  body.appendChild(landmarksNav);
  body.appendChild(parsed.doc.createTextNode('\n'));

  return {
    changed: true,
    result: serializeXmlDocument(parsed.doc, source),
  };
}

/**
 * Preview all deterministic mechanical fixes with exact line-by-line diffs without mutating archive.
 */
export function previewMechanicalFixes(archive: EpubArchive): FixPreview {
  if (!archive.isEpub3 || archive.layout === 'pre-paginated') {
    const blockedReason: LocalizedText = !archive.isEpub3
      ? {
          fr: `Réparation automatique désactivée : ce fichier est un EPUB ${archive.version} (seuls les EPUB 3 adaptables sont réparés automatiquement en v1).`,
          en: `Automatic remediation disabled: this file is EPUB ${archive.version} (only reflowable EPUB 3 files are auto-remediated in v1).`,
        }
      : {
          fr: 'Réparation automatique désactivée : les livres Fixed-Layout (pre-paginated) sont audités en lecture seule en v1.',
          en: 'Automatic remediation disabled: Fixed-Layout (pre-paginated) publications are audited read-only in v1.',
        };

    return {
      canRemediate: false,
      blockedReason,
      changes: [],
      availableFixIds: [],
    };
  }

  const changes: FixChange[] = [];
  const navTitles = buildNavTitleMap(archive);
  const primaryLang = archive.metadata.language[0]?.trim() ?? '';

  // 1. OCF mimetype fix
  if (!archive.ocf.isStrictOcfValid) {
    const beforeSummary = [
      `entry[0]: ${archive.ocf.isFirstEntry ? 'mimetype' : '(non-mimetype entry)'}`,
      `offset: ${archive.ocf.isAtOffsetZero ? '0' : 'non-zero'}`,
      `compression: ${archive.ocf.compressionMethod ?? 'missing'}`,
      `extraFieldLength: ${archive.ocf.extraFieldLength ?? 'missing'}`,
      `content: ${archive.ocf.actualContent !== null ? JSON.stringify(archive.ocf.actualContent) : 'missing'}`,
    ].join('\n');

    const afterSummary = [
      'entry[0]: mimetype',
      'offset: 0',
      'compression: 0 (STORE)',
      'extraFieldLength: 0',
      `content: "${EPUB_MIMETYPE_VALUE}" (20 bytes)`,
    ].join('\n');

    changes.push({
      fixId: 'fix-ocf-mimetype',
      filePath: 'mimetype',
      title: FIX_TITLES['fix-ocf-mimetype'],
      summary: {
        fr: 'Place mimetype en 1re entrée non compressée (STORE, offset 0, sans champ extra).',
        en: 'Writes mimetype as the first uncompressed entry (STORE, offset 0, no extra field).',
      },
      defaultEnabled: true,
      before: beforeSummary,
      after: afterSummary,
      diffLines: computeLineDiff(beforeSummary, afterSummary),
    });
  }

  const navInSpine = archive.navPath !== null && archive.spine.some((s) => s.path === archive.navPath);
  const allXhtmlTargets: Array<{ path: string; content: string; isSpine: boolean }> = [
    ...archive.spine
      .filter((d) => d.isWellFormedXml)
      .map((d) => ({ path: d.path, content: d.content, isSpine: true })),
  ];
  if (archive.navPath && archive.navContent !== null && archive.navWellFormed && !navInSpine) {
    allXhtmlTargets.push({ path: archive.navPath, content: archive.navContent, isSpine: false });
  }

  // 2. HTML lang & xml:lang
  for (const target of allXhtmlTargets) {
    const fixed = fixHtmlLangInXml(target.content, primaryLang);
    if (fixed.changed) {
      changes.push({
        fixId: 'fix-html-lang',
        filePath: target.path,
        title: FIX_TITLES['fix-html-lang'],
        summary: {
          fr: `Ajoute lang="${fixed.langUsed}" et xml:lang="${fixed.langUsed}" sur <html>.`,
          en: `Sets lang="${fixed.langUsed}" and xml:lang="${fixed.langUsed}" on <html>.`,
        },
        defaultEnabled: true,
        before: target.content,
        after: fixed.result,
        diffLines: computeLineDiff(target.content, fixed.result),
      });
    }
  }

  // 3. Document <title>
  for (const target of allXhtmlTargets) {
    if (!target.isSpine) continue;
    const fixed = fixDocTitleInXml(target.content, target.path, navTitles, archive.metadata.title);
    if (fixed.changed) {
      changes.push({
        fixId: 'fix-doc-title',
        filePath: target.path,
        title: FIX_TITLES['fix-doc-title'],
        summary: {
          fr: `Renseigne <title>${fixed.titleUsed}</title>.`,
          en: `Populates <title>${fixed.titleUsed}</title>.`,
        },
        defaultEnabled: true,
        before: target.content,
        after: fixed.result,
        diffLines: computeLineDiff(target.content, fixed.result),
      });
    }
  }

  // 4. epub:type -> DPUB-ARIA role
  for (const target of allXhtmlTargets) {
    const fixed = fixEpubTypeAriaInXml(target.content);
    if (fixed.changed) {
      changes.push({
        fixId: 'fix-epub-type-aria',
        filePath: target.path,
        title: FIX_TITLES['fix-epub-type-aria'],
        summary: {
          fr: `Ajoute ${fixed.count} rôle(s) DPUB-ARIA correspondant aux epub:type.`,
          en: `Adds ${fixed.count} matching DPUB-ARIA role(s) for epub:type attributes.`,
        },
        defaultEnabled: true,
        before: target.content,
        after: fixed.result,
        diffLines: computeLineDiff(target.content, fixed.result),
      });
    }
  }

  // 5. Table headers promotion / scope
  for (const target of allXhtmlTargets) {
    if (!target.isSpine) continue;
    const fixed = fixTableHeadersInXml(target.content);
    if (fixed.changed) {
      changes.push({
        fixId: 'fix-table-headers',
        filePath: target.path,
        title: FIX_TITLES['fix-table-headers'],
        summary: {
          fr: `Structure ${fixed.count} tableau(x) avec des en-têtes <th scope>.`,
          en: `Structures ${fixed.count} table(s) with <th scope> header cells.`,
        },
        defaultEnabled: true,
        before: target.content,
        after: fixed.result,
        diffLines: computeLineDiff(target.content, fixed.result),
      });
    }
  }

  // 6. Heading hierarchy normalization
  for (const target of allXhtmlTargets) {
    if (!target.isSpine) continue;
    const fixed = fixHeadingLevelsInXml(target.content);
    if (fixed.changed) {
      changes.push({
        fixId: 'fix-heading-levels',
        filePath: target.path,
        title: FIX_TITLES['fix-heading-levels'],
        summary: {
          fr: `Normalise ${fixed.count} saut(s) de niveau de titre dans l’ordre hiérarchique.`,
          en: `Normalizes ${fixed.count} skipped heading level(s) into sequential order.`,
        },
        defaultEnabled: true,
        before: target.content,
        after: fixed.result,
        diffLines: computeLineDiff(target.content, fixed.result),
      });
    }
  }

  // 7. Navigation landmarks
  if (archive.navPath && archive.navContent !== null && archive.navWellFormed) {
    const fixed = fixNavLandmarksInXml(archive.navContent, archive);
    if (fixed.changed) {
      changes.push({
        fixId: 'fix-nav-landmarks',
        filePath: archive.navPath,
        title: FIX_TITLES['fix-nav-landmarks'],
        summary: {
          fr: 'Ajoute le bloc <nav epub:type="landmarks" role="doc-landmarks"> dans nav.xhtml.',
          en: 'Adds <nav epub:type="landmarks" role="doc-landmarks"> block in nav.xhtml.',
        },
        defaultEnabled: true,
        before: archive.navContent,
        after: fixed.result,
        diffLines: computeLineDiff(archive.navContent, fixed.result),
      });
    }
  }

  const availableFixIds = Array.from(new Set(changes.map((c) => c.fixId)));
  return {
    canRemediate: true,
    changes,
    availableFixIds,
  };
}

function cloneFileMap(files: Map<string, EpubFileEntry>): Map<string, EpubFileEntry> {
  const cloned = new Map<string, EpubFileEntry>();
  for (const [path, entry] of files.entries()) {
    cloned.set(path, { ...entry, data: new Uint8Array(entry.data) });
  }
  return cloned;
}

function updateFileText(
  files: Map<string, EpubFileEntry>,
  path: string,
  content: string,
  mediaType: string,
): void {
  const bytes = strToU8(content);
  const existing = files.get(path);
  files.set(path, {
    path,
    data: bytes,
    size: bytes.byteLength,
    mediaType: existing?.mediaType ?? mediaType,
    compressionMethod: existing?.compressionMethod ?? 8,
    entryIndex: existing?.entryIndex ?? files.size,
    localHeaderOffset: existing?.localHeaderOffset ?? 0,
    extraFieldLength: existing?.extraFieldLength ?? 0,
  });
}

/**
 * Apply selected mechanical fixes non-destructively and return a freshly cloned EpubArchive.
 */
export function applyMechanicalFixes(
  archive: EpubArchive,
  selectedFixIds?: FixId[],
): FixResult {
  const preview = previewMechanicalFixes(archive);
  if (!preview.canRemediate) {
    const clonedFiles = cloneFileMap(archive.files);
    const clonedArchive = buildArchiveFromFiles(
      clonedFiles,
      { ...archive.ocf },
      archive.fileName,
      archive.totalByteSize,
      archive.isDemoBook,
    );
    return {
      archive: clonedArchive,
      appliedChanges: [],
      appliedFixIds: [],
    };
  }

  const allowedSet = new Set<FixId>(selectedFixIds ?? preview.availableFixIds);
  const files = cloneFileMap(archive.files);
  const navTitles = buildNavTitleMap(archive);
  const primaryLang = archive.metadata.language[0]?.trim() ?? '';
  const appliedChanges: FixChange[] = [];

  const getCurrentText = (path: string): string | null => {
    const entry = files.get(path);
    return entry ? strFromU8(entry.data) : null;
  };

  const navInSpine = archive.navPath !== null && archive.spine.some((s) => s.path === archive.navPath);
  const targetPaths: Array<{ path: string; isSpine: boolean }> = [
    ...archive.spine.filter((d) => d.isWellFormedXml).map((d) => ({ path: d.path, isSpine: true })),
  ];
  if (archive.navPath && archive.navWellFormed && !navInSpine) {
    targetPaths.push({ path: archive.navPath, isSpine: false });
  }

  // Apply XML fixes sequentially on each file so multiple fixes on the same document compose cleanly
  for (const target of targetPaths) {
    let current = getCurrentText(target.path);
    if (current === null) continue;

    if (allowedSet.has('fix-html-lang')) {
      const fixed = fixHtmlLangInXml(current, primaryLang);
      if (fixed.changed) {
        appliedChanges.push({
          fixId: 'fix-html-lang',
          filePath: target.path,
          title: FIX_TITLES['fix-html-lang'],
          summary: {
            fr: `lang="${fixed.langUsed}" et xml:lang="${fixed.langUsed}" appliqués.`,
            en: `Applied lang="${fixed.langUsed}" and xml:lang="${fixed.langUsed}".`,
          },
          defaultEnabled: true,
          before: current,
          after: fixed.result,
          diffLines: computeLineDiff(current, fixed.result),
        });
        current = fixed.result;
      }
    }

    if (target.isSpine && allowedSet.has('fix-doc-title')) {
      const fixed = fixDocTitleInXml(current, target.path, navTitles, archive.metadata.title);
      if (fixed.changed) {
        appliedChanges.push({
          fixId: 'fix-doc-title',
          filePath: target.path,
          title: FIX_TITLES['fix-doc-title'],
          summary: {
            fr: `<title>${fixed.titleUsed}</title> appliqué.`,
            en: `Applied <title>${fixed.titleUsed}</title>.`,
          },
          defaultEnabled: true,
          before: current,
          after: fixed.result,
          diffLines: computeLineDiff(current, fixed.result),
        });
        current = fixed.result;
      }
    }

    if (allowedSet.has('fix-epub-type-aria')) {
      const fixed = fixEpubTypeAriaInXml(current);
      if (fixed.changed) {
        appliedChanges.push({
          fixId: 'fix-epub-type-aria',
          filePath: target.path,
          title: FIX_TITLES['fix-epub-type-aria'],
          summary: {
            fr: `${fixed.count} rôle(s) DPUB-ARIA ajouté(s).`,
            en: `Added ${fixed.count} DPUB-ARIA role(s).`,
          },
          defaultEnabled: true,
          before: current,
          after: fixed.result,
          diffLines: computeLineDiff(current, fixed.result),
        });
        current = fixed.result;
      }
    }

    if (target.isSpine && allowedSet.has('fix-table-headers')) {
      const fixed = fixTableHeadersInXml(current);
      if (fixed.changed) {
        appliedChanges.push({
          fixId: 'fix-table-headers',
          filePath: target.path,
          title: FIX_TITLES['fix-table-headers'],
          summary: {
            fr: `${fixed.count} tableau(x) structuré(s) avec <th scope>.`,
            en: `Structured ${fixed.count} table(s) with <th scope>.`,
          },
          defaultEnabled: true,
          before: current,
          after: fixed.result,
          diffLines: computeLineDiff(current, fixed.result),
        });
        current = fixed.result;
      }
    }

    if (target.isSpine && allowedSet.has('fix-heading-levels')) {
      const fixed = fixHeadingLevelsInXml(current);
      if (fixed.changed) {
        appliedChanges.push({
          fixId: 'fix-heading-levels',
          filePath: target.path,
          title: FIX_TITLES['fix-heading-levels'],
          summary: {
            fr: `${fixed.count} saut(s) de titre normalisé(s).`,
            en: `Normalized ${fixed.count} skipped heading level(s).`,
          },
          defaultEnabled: true,
          before: current,
          after: fixed.result,
          diffLines: computeLineDiff(current, fixed.result),
        });
        current = fixed.result;
      }
    }

    updateFileText(files, target.path, current, 'application/xhtml+xml');
  }

  // Apply nav landmarks fix on updated nav content
  if (archive.navPath && archive.navWellFormed && allowedSet.has('fix-nav-landmarks')) {
    const currentNav = getCurrentText(archive.navPath);
    if (currentNav !== null) {
      const fixed = fixNavLandmarksInXml(currentNav, archive);
      if (fixed.changed) {
        appliedChanges.push({
          fixId: 'fix-nav-landmarks',
          filePath: archive.navPath,
          title: FIX_TITLES['fix-nav-landmarks'],
          summary: {
            fr: 'Bloc landmarks ajouté dans nav.xhtml.',
            en: 'Added landmarks block in nav.xhtml.',
          },
          defaultEnabled: true,
          before: currentNav,
          after: fixed.result,
          diffLines: computeLineDiff(currentNav, fixed.result),
        });
        updateFileText(files, archive.navPath, fixed.result, 'application/xhtml+xml');
      }
    }
  }

  // Apply OCF mimetype fix if needed and selected
  let nextOcf = { ...archive.ocf };
  let nextTotalSize = archive.totalByteSize;
  if (!archive.ocf.isStrictOcfValid && allowedSet.has('fix-ocf-mimetype')) {
    files.set('mimetype', {
      path: 'mimetype',
      data: new Uint8Array(EPUB_MIMETYPE_BYTES),
      size: EPUB_MIMETYPE_BYTES.byteLength,
      mediaType: 'text/plain',
      compressionMethod: 0,
      entryIndex: 0,
      localHeaderOffset: 0,
      extraFieldLength: 0,
    });
    const repacked = writeEpubZip(files);
    nextOcf = inspectEpubZipBytes(repacked);
    nextTotalSize = repacked.byteLength;

    const previewOcfChange = preview.changes.find((c) => c.fixId === 'fix-ocf-mimetype');
    if (previewOcfChange) {
      appliedChanges.unshift(previewOcfChange);
    }
  }

  const nextArchive = buildArchiveFromFiles(
    files,
    nextOcf,
    archive.fileName,
    nextTotalSize,
    archive.isDemoBook,
  );

  return {
    archive: nextArchive,
    appliedChanges,
    appliedFixIds: Array.from(new Set(appliedChanges.map((c) => c.fixId))),
  };
}

/**
 * Apply human-authored alt texts and decorative flags into spine XHTML documents non-destructively.
 * Strictly preserves XML serialization and namespaces (xmlns, xmlns:epub).
 */
export function applyAltTexts(archive: EpubArchive, updates: AltTextUpdate[]): EpubArchive {
  const files = cloneFileMap(archive.files);

  const updatesByDoc = new Map<string, AltTextUpdate[]>();
  for (const update of updates) {
    const list = updatesByDoc.get(update.documentPath) ?? [];
    list.push(update);
    updatesByDoc.set(update.documentPath, list);
  }

  for (const [docPath, docUpdates] of updatesByDoc.entries()) {
    const entry = files.get(docPath);
    if (!entry) continue;
    const source = strFromU8(entry.data);
    const parsed = parseStrictXml(source, 'application/xhtml+xml');
    if (!parsed.isWellFormed) continue;

    const imgs = getElements(parsed.doc, 'img');
    let modified = false;

    for (const upd of docUpdates) {
      const img = imgs[upd.imgIndex];
      if (!img) continue;
      if (upd.src !== undefined && img.getAttribute('src') !== upd.src) {
        // Fallback: search matching src if document was edited
        const matchBySrc = imgs.find((candidate) => candidate.getAttribute('src') === upd.src);
        if (!matchBySrc) continue;
        applySingleImgUpdate(matchBySrc, upd);
        modified = true;
        continue;
      }
      applySingleImgUpdate(img, upd);
      modified = true;
    }

    if (modified) {
      const serialized = serializeXmlDocument(parsed.doc, source);
      updateFileText(files, docPath, serialized, 'application/xhtml+xml');
    }
  }

  return buildArchiveFromFiles(
    files,
    { ...archive.ocf },
    archive.fileName,
    archive.totalByteSize,
    archive.isDemoBook,
  );
}

function applySingleImgUpdate(img: Element, update: AltTextUpdate): void {
  if (update.decorative) {
    img.setAttribute('alt', '');
    img.setAttribute('role', 'presentation');
  } else {
    img.setAttribute('alt', update.altText);
    const role = (img.getAttribute('role') ?? '').trim().toLowerCase();
    if (role === 'presentation' || role === 'none') {
      img.removeAttribute('role');
    }
  }
}

const MANAGED_META_PROPERTIES = new Set([
  'schema:accessMode',
  'schema:accessModeSufficient',
  'schema:accessibilityFeature',
  'schema:accessibilityHazard',
  'schema:accessibilitySummary',
  'dcterms:conformsTo',
  'a11y:certifiedBy',
  'a11y:certifierCredential',
  'a11y:certifierReport',
  'a11y:exemption',
]);

const MANAGED_LINK_RELS = new Set(['dcterms:conformsTo', 'a11y:certifierReport']);

/**
 * Inject Schema.org, dcterms:conformsTo, and a11y:* metadata into content.opf non-destructively.
 * Strictly preserves existing OPF XML, namespaces, and unrelated Dublin Core metadata.
 */
export function applyA11yMetadata(archive: EpubArchive, metadata: A11yMetadata): EpubArchive {
  const files = cloneFileMap(archive.files);
  const opfEntry = files.get(archive.opfPath);
  if (!opfEntry) {
    return buildArchiveFromFiles(
      files,
      { ...archive.ocf },
      archive.fileName,
      archive.totalByteSize,
      archive.isDemoBook,
    );
  }

  const source = strFromU8(opfEntry.data);
  const parsed = parseStrictXml(source, 'application/xml');
  if (!parsed.isWellFormed) {
    return buildArchiveFromFiles(
      files,
      { ...archive.ocf },
      archive.fileName,
      archive.totalByteSize,
      archive.isDemoBook,
    );
  }

  const metadataEl = getElements(parsed.doc, 'metadata')[0];
  if (!metadataEl) {
    return buildArchiveFromFiles(
      files,
      { ...archive.ocf },
      archive.fileName,
      archive.totalByteSize,
      archive.isDemoBook,
    );
  }

  const ns = metadataEl.namespaceURI ?? OPF_NS;

  // Remove previously managed accessibility meta & link elements
  const existingMetas = getElements(metadataEl, 'meta');
  for (const meta of existingMetas) {
    const prop = (meta.getAttribute('property') ?? '').trim();
    if (MANAGED_META_PROPERTIES.has(prop)) {
      meta.parentNode?.removeChild(meta);
    }
  }
  const existingLinks = getElements(metadataEl, 'link');
  for (const link of existingLinks) {
    const rel = (link.getAttribute('rel') ?? '').trim();
    if (MANAGED_LINK_RELS.has(rel)) {
      link.parentNode?.removeChild(link);
    }
  }

  const appendMeta = (property: string, value: string): void => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const el = parsed.doc.createElementNS(ns, 'meta');
    el.setAttribute('property', property);
    el.textContent = trimmed;
    metadataEl.appendChild(parsed.doc.createTextNode('\n    '));
    metadataEl.appendChild(el);
  };

  const appendLink = (rel: string, href: string): void => {
    const trimmed = href.trim();
    if (!trimmed) return;
    const el = parsed.doc.createElementNS(ns, 'link');
    el.setAttribute('rel', rel);
    el.setAttribute('href', trimmed);
    metadataEl.appendChild(parsed.doc.createTextNode('\n    '));
    metadataEl.appendChild(el);
  };

  const dedupe = (arr: string[]): string[] =>
    Array.from(new Set(arr.map((s) => s.trim()).filter(Boolean)));

  for (const mode of dedupe(metadata.accessMode)) {
    appendMeta('schema:accessMode', mode);
  }
  for (const suff of dedupe(metadata.accessModeSufficient)) {
    appendMeta('schema:accessModeSufficient', suff);
  }
  for (const feature of dedupe(metadata.accessibilityFeature)) {
    appendMeta('schema:accessibilityFeature', feature);
  }
  for (const hazard of dedupe(metadata.accessibilityHazard)) {
    appendMeta('schema:accessibilityHazard', hazard);
  }
  if (metadata.accessibilitySummary.trim()) {
    appendMeta('schema:accessibilitySummary', metadata.accessibilitySummary);
  }
  if (metadata.conformsTo && metadata.conformsTo.trim()) {
    const val = metadata.conformsTo.trim();
    if (/^https?:\/\//i.test(val)) {
      appendLink('dcterms:conformsTo', val);
    } else {
      appendMeta('dcterms:conformsTo', val);
    }
  }
  if (metadata.certifiedBy && metadata.certifiedBy.trim()) {
    appendMeta('a11y:certifiedBy', metadata.certifiedBy);
  }
  if (metadata.certifierCredential && metadata.certifierCredential.trim()) {
    appendMeta('a11y:certifierCredential', metadata.certifierCredential);
  }
  if (metadata.certifierReport && metadata.certifierReport.trim()) {
    const val = metadata.certifierReport.trim();
    if (/^https?:\/\//i.test(val)) {
      appendLink('a11y:certifierReport', val);
    } else {
      appendMeta('a11y:certifierReport', val);
    }
  }
  if (metadata.exemption && metadata.exemption.trim()) {
    appendMeta('a11y:exemption', metadata.exemption);
  }

  metadataEl.appendChild(parsed.doc.createTextNode('\n  '));

  const serializedOpf = serializeXmlDocument(parsed.doc, source);
  updateFileText(files, archive.opfPath, serializedOpf, 'application/oebps-package+xml');

  return buildArchiveFromFiles(
    files,
    { ...archive.ocf },
    archive.fileName,
    archive.totalByteSize,
    archive.isDemoBook,
  );
}
