import { strFromU8, strToU8 } from 'fflate';
import type {
  A11yMetadata,
  EpubArchive,
  EpubFileEntry,
  EpubLayout,
  EpubVersion,
  ImageAltItem,
  ManifestItem,
  OcfZipInspection,
  SpineDocument,
} from '../types/epub';
import {
  inferMediaType,
  inspectEpubZipBytes,
  normalizeZipPath,
  readZipEntries,
  writeEpubZip,
} from './zip-io';

export const XML_NS = 'http://www.w3.org/XML/1998/namespace';
export const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';
export const XHTML_NS = 'http://www.w3.org/1999/xhtml';
export const OPF_NS = 'http://www.idpf.org/2007/opf';
export const DC_NS = 'http://purl.org/dc/elements/1.1/';
export const EPUB_OPS_NS = 'http://www.idpf.org/2007/ops';

export interface XmlParseResult {
  doc: Document;
  isWellFormed: boolean;
  error?: string;
}

/**
 * Strictly parse XML or XHTML using DOMParser — NEVER uses 'text/html'.
 */
export function parseStrictXml(
  source: string,
  mimeType: 'application/xml' | 'application/xhtml+xml' = 'application/xml',
): XmlParseResult {
  const parser = new DOMParser();
  const doc = parser.parseFromString(source, mimeType);
  const errorEl =
    doc.getElementsByTagNameNS('*', 'parsererror')[0] ??
    doc.getElementsByTagName('parsererror')[0] ??
    null;

  if (errorEl) {
    const rawMsg = errorEl.textContent?.trim() || 'Malformed XML document';
    return {
      doc,
      isWellFormed: false,
      error: rawMsg.replace(/\s+/g, ' ').slice(0, 300),
    };
  }

  return { doc, isWellFormed: true };
}

/**
 * Serialize an XML/XHTML Document strictly while preserving XML declaration, DOCTYPE, and namespaces,
 * ensuring clean line breaks after the XML declaration and DOCTYPE for readable diffs.
 */
export function serializeStrictXml(doc: Document, originalSource?: string): string {
  const serializer = new XMLSerializer();
  let serialized = serializer.serializeToString(doc).replace(/^\s+/, '');

  const hasXmlDecl = /^<\?xml\b/i.test(serialized);
  const originalXmlDecl = originalSource?.match(/^\s*(<\?xml[^?]*\?>)/i)?.[1];

  if (!hasXmlDecl) {
    const decl = originalXmlDecl ?? '<?xml version="1.0" encoding="UTF-8"?>';
    serialized = `${decl}\n${serialized}`;
  }

  // Ensure DOCTYPE is preserved for XHTML docs if original had one and serializer omitted it
  const originalDoctype = originalSource?.match(/<!DOCTYPE\s+(?:[^>\[]|\[[^\]]*\])+>/i)?.[0];
  if (originalDoctype && !/<!DOCTYPE\b/i.test(serialized)) {
    serialized = serialized.replace(/^(<\?xml[^?]*\?>)[ \t]*(?:\r?\n)?/i, `$1\n${originalDoctype}\n`);
  }

  // Ensure a clean newline after <?xml ...?> and after <!DOCTYPE ...> so XMLSerializer
  // never glues the prolog and root element onto a single noisy diff line.
  serialized = serialized.replace(/^(<\?xml[^?]*\?>)[ \t]*(?=\S)/i, '$1\n');
  serialized = serialized.replace(
    /(<!DOCTYPE\s+(?:[^>\[]|\[[^\]]*\])+>)[ \t]*(?=\S)/i,
    '$1\n',
  );

  // Preserve trailing newline when original source ended with one
  if (originalSource && /\r?\n$/.test(originalSource) && !/\r?\n$/.test(serialized)) {
    serialized += '\n';
  }

  return serialized;
}

/**
 * Get epub:type attribute value cleanly across namespace-aware and prefixed XML DOMs.
 */
export function getEpubType(el: Element): string | null {
  const value = el.getAttributeNS(EPUB_OPS_NS, 'type') || el.getAttribute('epub:type');
  return value && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Get xml:lang attribute value cleanly across XML DOMs.
 */
export function getXmlLang(el: Element): string | null {
  const value = el.getAttributeNS(XML_NS, 'lang') || el.getAttribute('xml:lang');
  return value && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Safely percent-decode a URI path segment or href, falling back to the raw string on malformed sequences.
 */
export function safeDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isExternalUri(value: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value);
}

function stripFragmentAndQuery(href: string): string {
  const trimmed = href.trim();
  const hashIdx = trimmed.indexOf('#');
  const withoutHash = hashIdx === -1 ? trimmed : trimmed.slice(0, hashIdx);
  const queryIdx = withoutHash.indexOf('?');
  return queryIdx === -1 ? withoutHash : withoutHash.slice(0, queryIdx);
}

function normalizeRelativeSegments(baseDir: string, relativePath: string): string {
  const normalizedInput = relativePath.replace(/\\/g, '/');
  if (!normalizedInput) return '';
  if (isExternalUri(normalizedInput)) {
    return normalizedInput;
  }

  const normalizedBase = baseDir.replace(/\\/g, '/');
  const combined = normalizedInput.startsWith('/')
    ? normalizedInput.slice(1)
    : `${normalizedBase}${normalizedInput}`;
  const segments = combined.split('/');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }
  return resolved.join('/');
}

/**
 * Return directory prefix with trailing slash (e.g. "OEBPS/text/" or "").
 */
export function getDirPrefix(filePath: string): string {
  const normalized = normalizeZipPath(filePath);
  const slashIdx = normalized.lastIndexOf('/');
  return slashIdx === -1 ? '' : normalized.slice(0, slashIdx + 1);
}

/**
 * Resolve a relative href against a directory prefix inside the EPUB archive.
 * Strips #fragments and ?query strings, safely decodes percent-encoded segments,
 * and collapses relative ./ and ../ segments.
 */
export function resolveRelativePath(baseDir: string, href: string): string {
  const trimmed = href.trim();
  if (!trimmed) return '';
  if (isExternalUri(trimmed)) {
    return trimmed;
  }

  const withoutQuery = stripFragmentAndQuery(trimmed);
  if (!withoutQuery) return '';

  const decoded = safeDecodeUriComponent(withoutQuery);
  if (isExternalUri(decoded)) {
    return decoded;
  }

  return normalizeRelativeSegments(baseDir, decoded);
}

/**
 * Build a lookup map from percent-decoded archive paths to their exact ZIP entry keys.
 */
function buildDecodedPathIndex(files: Map<string, EpubFileEntry>): Map<string, string> {
  const index = new Map<string, string>();
  for (const key of files.keys()) {
    const decoded = safeDecodeUriComponent(key);
    if (!index.has(decoded)) {
      index.set(decoded, key);
    }
  }
  return index;
}

/**
 * Resolve a relative href against an actual archive file map.
 * Tries percent-decoded resolution first (standard EPUB 3 / InDesign %20 hrefs),
 * then falls back cleanly to raw path resolution (literal %20 or malformed % in ZIP keys)
 * and decoded-key index lookup.
 */
export function resolveArchivePath(
  files: Map<string, EpubFileEntry>,
  baseDir: string,
  href: string,
  decodedIndex?: Map<string, string>,
): string {
  const trimmed = href.trim();
  if (!trimmed) return '';
  if (isExternalUri(trimmed)) {
    return trimmed;
  }

  const withoutQuery = stripFragmentAndQuery(trimmed);
  if (!withoutQuery) return '';

  const decodedHref = safeDecodeUriComponent(withoutQuery);
  if (isExternalUri(decodedHref)) {
    return decodedHref;
  }

  const decodedCandidate = normalizeRelativeSegments(baseDir, decodedHref);
  if (decodedCandidate && files.has(decodedCandidate)) {
    return decodedCandidate;
  }

  const rawCandidate = normalizeRelativeSegments(baseDir, withoutQuery);
  if (rawCandidate && rawCandidate !== decodedCandidate && files.has(rawCandidate)) {
    return rawCandidate;
  }

  const decodedBase = safeDecodeUriComponent(baseDir);
  const decodedBothCandidate = normalizeRelativeSegments(decodedBase, decodedHref);
  if (
    decodedBothCandidate &&
    decodedBothCandidate !== decodedCandidate &&
    files.has(decodedBothCandidate)
  ) {
    return decodedBothCandidate;
  }

  if (decodedIndex) {
    const fromIndex =
      decodedIndex.get(decodedCandidate) ??
      (decodedBothCandidate ? decodedIndex.get(decodedBothCandidate) : undefined);
    if (fromIndex) return fromIndex;
  } else {
    for (const key of files.keys()) {
      const decodedKey = safeDecodeUriComponent(key);
      if (decodedKey === decodedCandidate || decodedKey === decodedBothCandidate) {
        return key;
      }
    }
  }

  return decodedCandidate || rawCandidate;
}

/**
 * Compute relative href from one archive path to another archive path.
 * Encodes raw whitespace in path segments as %20 without double-encoding existing % sequences.
 */
export function computeRelativeHref(fromFilePath: string, toFilePath: string): string {
  const fromParts = getDirPrefix(fromFilePath).split('/').filter(Boolean);
  const toParts = normalizeZipPath(toFilePath).split('/').filter(Boolean);

  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length - 1 &&
    fromParts[common] === toParts[common]
  ) {
    common++;
  }

  const ups = Array(fromParts.length - common).fill('..');
  const rest = toParts
    .slice(common)
    .map((seg) => seg.replace(/\s/g, (ch) => encodeURIComponent(ch)));
  return [...ups, ...rest].join('/');
}

/**
 * Check if an alt attribute looks like a raw filename or generic camera/export placeholder.
 */
export function isSuspectAltText(alt: string | null): boolean {
  if (alt === null) return false;
  const trimmed = alt.trim();
  if (!trimmed) return false;

  // Image file extension in alt text
  if (/\.(?:jpe?g|png|gif|svg|webp|bmp|tiff?|avif)(?:\b|$)/i.test(trimmed)) {
    return true;
  }
  // File path separator
  if (/(?:^|\s)(?:images?|img|media|assets?)[/\\]/i.test(trimmed)) {
    return true;
  }
  // Boilerplate placeholders like "image1", "IMG_0023", "photo", "figure 2", "untitled"
  if (
    /^(?:img|image|photo|picture|pic|fig|figure|scan|screenshot|capture|dsc|untitled|sans[-_ ]?titre|graphic|illustration)[-_ \s]*\d*$/i.test(
      trimmed,
    )
  ) {
    return true;
  }
  return false;
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Extract readable surrounding text before and after an <img> element inside an XHTML document.
 */
function extractImageContext(imgEl: Element): { before: string; after: string } {
  const body =
    imgEl.ownerDocument.getElementsByTagNameNS(XHTML_NS, 'body')[0] ??
    imgEl.ownerDocument.getElementsByTagName('body')[0] ??
    imgEl.ownerDocument.documentElement;

  const textChunks: Array<{ node: Node; text: string }> = [];
  let imgPosition = -1;

  const walk = (node: Node): void => {
    if (node === imgEl) {
      imgPosition = textChunks.length;
      return;
    }
    if (node.nodeType === 3) {
      const text = normalizeText(node.nodeValue ?? '');
      if (text) {
        textChunks.push({ node, text });
      }
      return;
    }
    if (node.nodeType === 1) {
      const localName = (node as Element).localName.toLowerCase();
      if (localName === 'script' || localName === 'style') return;
    }
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      walk(child);
    }
  };

  if (body) walk(body);

  if (imgPosition === -1) {
    return { before: '', after: '' };
  }

  const beforeParts: string[] = [];
  let beforeLen = 0;
  for (let i = imgPosition - 1; i >= 0 && beforeLen < 180; i--) {
    const chunk = textChunks[i]!.text;
    beforeParts.unshift(chunk);
    beforeLen += chunk.length + 1;
  }

  const afterParts: string[] = [];
  let afterLen = 0;
  for (let i = imgPosition; i < textChunks.length && afterLen < 180; i++) {
    const chunk = textChunks[i]!.text;
    afterParts.push(chunk);
    afterLen += chunk.length + 1;
  }

  const before = beforeParts.join(' ').slice(-200).trim();
  const after = afterParts.join(' ').slice(0, 200).trim();
  return { before, after };
}

function parseNumericAttr(el: Element, name: string): number | null {
  const raw = el.getAttribute(name);
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseEpubVersion(raw: string | null): { version: EpubVersion; isEpub3: boolean } {
  const v = (raw ?? '').trim();
  if (v === '3.3') return { version: '3.3', isEpub3: true };
  if (v === '3.2') return { version: '3.2', isEpub3: true };
  if (v === '3.1') return { version: '3.1', isEpub3: true };
  if (v === '3.0' || v.startsWith('3.')) return { version: '3.0', isEpub3: true };
  if (v === '2.0' || v.startsWith('2.')) return { version: '2.0', isEpub3: false };
  return { version: 'unknown', isEpub3: false };
}

function findOpfPath(
  files: Map<string, EpubFileEntry>,
  decodedPathIndex: Map<string, string>,
): string {
  const containerEntry = files.get('META-INF/container.xml');
  if (containerEntry) {
    const containerXml = strFromU8(containerEntry.data);
    const parsed = parseStrictXml(containerXml, 'application/xml');
    if (parsed.isWellFormed) {
      const rootfiles = parsed.doc.getElementsByTagNameNS('*', 'rootfile');
      for (let i = 0; i < rootfiles.length; i++) {
        const fullPath = rootfiles[i]?.getAttribute('full-path');
        if (fullPath && fullPath.trim()) {
          const resolved = resolveArchivePath(files, '', fullPath, decodedPathIndex);
          if (resolved && files.has(resolved)) {
            return resolved;
          }
          return normalizeZipPath(fullPath.trim());
        }
      }
    }
  }

  // Fallback: locate any .opf file in the archive
  for (const path of files.keys()) {
    if (path.toLowerCase().endsWith('.opf')) {
      return path;
    }
  }

  throw new Error('Invalid EPUB archive: unable to locate OPF package document via META-INF/container.xml.');
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const list = root.getElementsByTagNameNS('*', localName);
  const out: Element[] = [];
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (el) out.push(el);
  }
  return out;
}

function extractOpfMetadata(opfDoc: Document): {
  metadata: EpubArchive['metadata'];
  a11y: A11yMetadata;
  layout: EpubLayout;
} {
  const metadataEl = getElementsByLocalName(opfDoc, 'metadata')[0] ?? opfDoc.documentElement;

  const dcValues = (localName: string): string[] => {
    const byNs = metadataEl.getElementsByTagNameNS(DC_NS, localName);
    const out: string[] = [];
    for (let i = 0; i < byNs.length; i++) {
      const txt = normalizeText(byNs[i]?.textContent ?? '');
      if (txt) out.push(txt);
    }
    if (out.length === 0) {
      // Fallback for non-namespaced or prefixed dc:* elements
      const byLocal = metadataEl.getElementsByTagNameNS('*', localName);
      for (let i = 0; i < byLocal.length; i++) {
        const el = byLocal[i];
        if (!el) continue;
        if (el.tagName.toLowerCase().startsWith('dc:') || el.namespaceURI === DC_NS) {
          const txt = normalizeText(el.textContent ?? '');
          if (txt) out.push(txt);
        }
      }
    }
    return out;
  };

  const title = dcValues('title')[0] ?? '';
  const creator = dcValues('creator');
  const language = dcValues('language');
  const identifier = dcValues('identifier')[0] ?? '';
  const publisher = dcValues('publisher')[0] ?? '';
  const rights = dcValues('rights')[0] ?? '';

  let modified = '';
  let layout: EpubLayout = 'reflowable';

  const a11y: A11yMetadata = {
    accessMode: [],
    accessModeSufficient: [],
    accessibilityFeature: [],
    accessibilityHazard: [],
    accessibilitySummary: '',
    conformsTo: null,
    certifiedBy: null,
    certifierCredential: null,
    certifierReport: null,
    exemption: null,
  };

  const metas = getElementsByLocalName(metadataEl, 'meta');
  for (const meta of metas) {
    const property = (meta.getAttribute('property') ?? '').trim();
    const name = (meta.getAttribute('name') ?? '').trim().toLowerCase();
    const contentAttr = (meta.getAttribute('content') ?? '').trim().toLowerCase();
    const textValue = normalizeText(meta.textContent ?? '');

    if (property === 'dcterms:modified' && textValue) {
      modified = textValue;
    } else if (property === 'rendition:layout' && textValue.toLowerCase() === 'pre-paginated') {
      layout = 'pre-paginated';
    } else if (name === 'fixed-layout' && contentAttr === 'true') {
      layout = 'pre-paginated';
    } else if (property === 'schema:accessMode' && textValue) {
      a11y.accessMode.push(textValue);
    } else if (property === 'schema:accessModeSufficient' && textValue) {
      a11y.accessModeSufficient.push(textValue);
    } else if (property === 'schema:accessibilityFeature' && textValue) {
      a11y.accessibilityFeature.push(textValue);
    } else if (property === 'schema:accessibilityHazard' && textValue) {
      a11y.accessibilityHazard.push(textValue);
    } else if (property === 'schema:accessibilitySummary' && textValue) {
      a11y.accessibilitySummary = textValue;
    } else if (property === 'dcterms:conformsTo' && textValue) {
      a11y.conformsTo = textValue;
    } else if (property === 'a11y:certifiedBy' && textValue) {
      a11y.certifiedBy = textValue;
    } else if (property === 'a11y:certifierCredential' && textValue) {
      a11y.certifierCredential = textValue;
    } else if (property === 'a11y:certifierReport' && textValue) {
      a11y.certifierReport = textValue;
    } else if (property === 'a11y:exemption' && textValue) {
      a11y.exemption = textValue;
    }
  }

  const links = getElementsByLocalName(metadataEl, 'link');
  for (const link of links) {
    const rel = (link.getAttribute('rel') ?? '').trim();
    const href = (link.getAttribute('href') ?? '').trim();
    if (!href) continue;
    if (rel === 'dcterms:conformsTo' && !a11y.conformsTo) {
      a11y.conformsTo = href;
    } else if (rel === 'a11y:certifierReport' && !a11y.certifierReport) {
      a11y.certifierReport = href;
    }
  }

  return {
    metadata: {
      title,
      creator,
      language,
      identifier,
      publisher,
      modified,
      rights,
    },
    a11y,
    layout,
  };
}

/**
 * Build a complete EpubArchive object from an in-memory file map + OCF inspection metadata.
 * Used by both parseEpub() and non-destructive remediators.
 */
export function buildArchiveFromFiles(
  files: Map<string, EpubFileEntry>,
  ocf: OcfZipInspection,
  fileName: string,
  totalByteSize: number,
  isDemoBook: boolean,
): EpubArchive {
  const decodedPathIndex = buildDecodedPathIndex(files);
  const opfPath = findOpfPath(files, decodedPathIndex);
  const opfDir = getDirPrefix(opfPath);
  const opfEntry = files.get(opfPath);
  if (!opfEntry) {
    throw new Error(`OPF package document not found in archive: ${opfPath}`);
  }

  const opfContent = strFromU8(opfEntry.data);
  const opfParsed = parseStrictXml(opfContent, 'application/xml');

  const packageEl =
    getElementsByLocalName(opfParsed.doc, 'package')[0] ?? opfParsed.doc.documentElement;
  const { version, isEpub3 } = parseEpubVersion(packageEl?.getAttribute('version') ?? null);

  let metadata: EpubArchive['metadata'] = {
    title: '',
    creator: [],
    language: [],
    identifier: '',
    publisher: '',
    modified: '',
    rights: '',
  };
  let a11y: A11yMetadata = {
    accessMode: [],
    accessModeSufficient: [],
    accessibilityFeature: [],
    accessibilityHazard: [],
    accessibilitySummary: '',
    conformsTo: null,
    certifiedBy: null,
    certifierCredential: null,
    certifierReport: null,
    exemption: null,
  };
  let layout: EpubLayout = 'reflowable';

  const manifest: ManifestItem[] = [];
  const manifestById = new Map<string, ManifestItem>();
  const manifestByPath = new Map<string, ManifestItem>();
  let navPath: string | null = null;
  const spine: SpineDocument[] = [];
  const images: ImageAltItem[] = [];
  const stylesheets: Array<{ path: string; content: string }> = [];
  const linkedCssPaths: string[] = [];

  if (opfParsed.isWellFormed) {
    const extracted = extractOpfMetadata(opfParsed.doc);
    metadata = extracted.metadata;
    a11y = extracted.a11y;
    layout = extracted.layout;

    // Parse manifest
    const manifestEl = getElementsByLocalName(opfParsed.doc, 'manifest')[0];
    if (manifestEl) {
      const items = getElementsByLocalName(manifestEl, 'item');
      for (const item of items) {
        const id = item.getAttribute('id') ?? '';
        const href = item.getAttribute('href') ?? '';
        const properties = (item.getAttribute('properties') ?? '')
          .split(/\s+/)
          .map((t) => t.trim())
          .filter(Boolean);
        if (!id || !href) continue;

        const path = resolveArchivePath(files, opfDir, href, decodedPathIndex);
        const mediaType = item.getAttribute('media-type') ?? inferMediaType(path || href);
        const mItem: ManifestItem = { id, href, path, mediaType, properties };
        manifest.push(mItem);
        manifestById.set(id, mItem);
        manifestByPath.set(path, mItem);

        // Update file entry mediaType from manifest
        const fileEntry = files.get(path);
        if (fileEntry) {
          fileEntry.mediaType = mediaType;
        }

        if (properties.includes('nav') && navPath === null) {
          navPath = path;
        }
      }
    }

    // Parse spine
    const spineEl = getElementsByLocalName(opfParsed.doc, 'spine')[0];
    if (spineEl) {
      const itemrefs = getElementsByLocalName(spineEl, 'itemref');
      let spineIndex = 0;
      for (const itemref of itemrefs) {
        const idref = itemref.getAttribute('idref') ?? '';
        const mItem = manifestById.get(idref);
        if (!mItem) continue;

        const itemrefProps = (itemref.getAttribute('properties') ?? '')
          .split(/\s+/)
          .filter(Boolean);
        if (itemrefProps.includes('rendition:layout-pre-paginated')) {
          layout = 'pre-paginated';
        }

        const linear = (itemref.getAttribute('linear') ?? 'yes').toLowerCase() !== 'no';
        const fileEntry = files.get(mItem.path);
        const content = fileEntry ? strFromU8(fileEntry.data) : '';
        const parsedDoc = parseStrictXml(content, 'application/xhtml+xml');

        let docTitle = '';
        if (parsedDoc.isWellFormed) {
          const titleEl =
            parsedDoc.doc.getElementsByTagNameNS(XHTML_NS, 'title')[0] ??
            parsedDoc.doc.getElementsByTagName('title')[0];
          docTitle = normalizeText(titleEl?.textContent ?? '');
        }

        const spineDoc: SpineDocument = {
          id: mItem.id,
          path: mItem.path,
          href: mItem.href,
          mediaType: mItem.mediaType,
          properties: mItem.properties,
          linear,
          spineIndex: spineIndex++,
          title: docTitle,
          content,
          isWellFormedXml: parsedDoc.isWellFormed,
          xmlError: parsedDoc.error,
        };
        spine.push(spineDoc);

        // Extract images and linked stylesheets from well-formed spine documents
        if (parsedDoc.isWellFormed) {
          const docDir = getDirPrefix(mItem.path);

          const linkElements = getElementsByLocalName(parsedDoc.doc, 'link');
          for (const linkEl of linkElements) {
            const relTokens = (linkEl.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
            const linkType = (linkEl.getAttribute('type') ?? '').toLowerCase().trim();
            const linkHref = (linkEl.getAttribute('href') ?? '').trim();
            if (!linkHref || isExternalUri(linkHref)) continue;
            if (relTokens.includes('stylesheet') || linkType === 'text/css') {
              const cssPath = resolveArchivePath(files, docDir, linkHref, decodedPathIndex);
              if (cssPath) {
                linkedCssPaths.push(cssPath);
              }
            }
          }

          const imgElements = getElementsByLocalName(parsedDoc.doc, 'img');
          imgElements.forEach((imgEl, imgIndex) => {
            const src = imgEl.getAttribute('src') ?? '';
            const trimmedSrc = src.trim();
            const isExternal = isExternalUri(trimmedSrc);
            const candidatePath =
              trimmedSrc && !isExternal
                ? resolveArchivePath(files, docDir, trimmedSrc, decodedPathIndex)
                : '';
            const resolvedPath = candidatePath || null;
            const imgFile = resolvedPath ? files.get(resolvedPath) : undefined;
            const manifestImg = resolvedPath ? manifestByPath.get(resolvedPath) : undefined;
            const mediaType =
              manifestImg?.mediaType ??
              imgFile?.mediaType ??
              (resolvedPath ? inferMediaType(resolvedPath) : 'image/unknown');

            const hasAltAttribute = imgEl.hasAttribute('alt');
            const alt = hasAltAttribute ? (imgEl.getAttribute('alt') ?? '') : null;
            const role = imgEl.getAttribute('role');
            const isDecorative =
              alt === '' && (role === 'presentation' || role === 'none');
            const { before, after } = extractImageContext(imgEl);

            images.push({
              id: `${mItem.path}#${imgIndex}`,
              documentPath: mItem.path,
              documentTitle: docTitle || mItem.href,
              imgIndex,
              src,
              resolvedPath,
              mediaType,
              byteSize: imgFile?.size ?? 0,
              data: imgFile?.data ?? null,
              alt,
              hasAltAttribute,
              role,
              isDecorative,
              isSuspectAlt: isSuspectAltText(alt),
              contextBefore: before,
              contextAfter: after,
              width: parseNumericAttr(imgEl, 'width'),
              height: parseNumericAttr(imgEl, 'height'),
            });
          });
        }
      }
    }
  }

  // Parse nav.xhtml if present
  let navContent: string | null = null;
  let navWellFormed = true;
  let navXmlError: string | undefined;
  if (navPath) {
    const navEntry = files.get(navPath);
    if (navEntry) {
      navContent = strFromU8(navEntry.data);
      const navParsed = parseStrictXml(navContent, 'application/xhtml+xml');
      navWellFormed = navParsed.isWellFormed;
      navXmlError = navParsed.error;
    } else {
      navWellFormed = false;
      navXmlError = `Navigation document missing from archive: ${navPath}`;
    }
  }

  // Collect stylesheets (manifest text/css + linked stylesheets + any extra .css files)
  const seenCss = new Set<string>();
  const addCssPath = (path: string): void => {
    const cssFile = files.get(path);
    if (cssFile && !seenCss.has(path)) {
      seenCss.add(path);
      stylesheets.push({ path, content: strFromU8(cssFile.data) });
    }
  };
  for (const mItem of manifest) {
    if (mItem.mediaType === 'text/css' || mItem.path.toLowerCase().endsWith('.css')) {
      addCssPath(mItem.path);
    }
  }
  for (const linkedPath of linkedCssPaths) {
    addCssPath(linkedPath);
  }
  for (const path of files.keys()) {
    if (path.toLowerCase().endsWith('.css')) {
      addCssPath(path);
    }
  }

  return {
    fileName,
    totalByteSize,
    isDemoBook,
    version,
    isEpub3,
    layout,
    opfPath,
    opfDir,
    navPath,
    metadata,
    a11y,
    ocf,
    manifest,
    spine,
    images,
    stylesheets,
    files,
    opfWellFormed: opfParsed.isWellFormed,
    opfXmlError: opfParsed.error,
    navWellFormed,
    navXmlError,
    opfContent,
    navContent,
  };
}

/**
 * Parse raw EPUB ZIP bytes into a structured, strictly XML-validated EpubArchive.
 */
export function parseEpub(
  zipBytes: Uint8Array,
  fileName = 'book.epub',
  options?: { isDemoBook?: boolean },
): EpubArchive {
  const ocf = inspectEpubZipBytes(zipBytes);
  const files = readZipEntries(zipBytes);
  return buildArchiveFromFiles(
    files,
    ocf,
    fileName,
    zipBytes.byteLength,
    Boolean(options?.isDemoBook),
  );
}

/**
 * Serialize an EpubArchive back to strict OCF EPUB 3 ZIP bytes.
 * Synchronizes opfContent, navContent, and all spine document contents before packing.
 */
export function serializeEpub(archive: EpubArchive): Uint8Array {
  const clonedFiles = new Map<string, EpubFileEntry>();
  for (const [path, entry] of archive.files.entries()) {
    clonedFiles.set(path, { ...entry, data: new Uint8Array(entry.data) });
  }

  const putText = (path: string, content: string, mediaType: string): void => {
    const bytes = strToU8(content);
    const existing = clonedFiles.get(path);
    clonedFiles.set(path, {
      path,
      data: bytes,
      size: bytes.byteLength,
      mediaType: existing?.mediaType ?? mediaType,
      compressionMethod: 8,
      entryIndex: existing?.entryIndex ?? clonedFiles.size,
      localHeaderOffset: 0,
      extraFieldLength: 0,
    });
  };

  putText(archive.opfPath, archive.opfContent, 'application/oebps-package+xml');
  if (archive.navPath && archive.navContent !== null) {
    putText(archive.navPath, archive.navContent, 'application/xhtml+xml');
  }
  for (const doc of archive.spine) {
    putText(doc.path, doc.content, doc.mediaType || 'application/xhtml+xml');
  }

  return writeEpubZip(clonedFiles);
}
