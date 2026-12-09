import type { CoreModuleContract } from '../types/epub';
import { auditEpub, AUDIT_RULES, DPUB_ARIA_MAP, HEAVY_IMAGE_THRESHOLD_BYTES } from './auditor';
import { analyzeCssContrast, computeContrastRatio, parseCssColor, relativeLuminance } from './contrast';
import {
  buildArchiveFromFiles,
  computeRelativeHref,
  isSuspectAltText,
  parseEpub,
  parseStrictXml,
  resolveRelativePath,
  serializeEpub,
  serializeStrictXml,
} from './epub-parser';
import {
  applyA11yMetadata,
  applyAltTexts,
  applyMechanicalFixes,
  computeLineDiff,
  previewMechanicalFixes,
} from './remediator';
import { createDemoEpubBytes } from './sample-epub';
import {
  EPUB_MIMETYPE_BYTES,
  EPUB_MIMETYPE_VALUE,
  inferMediaType,
  inspectEpubZipBytes,
  normalizeZipPath,
  readZipEntries,
  writeEpubZip,
} from './zip-io';

export {
  inspectEpubZipBytes,
  readZipEntries,
  writeEpubZip,
  EPUB_MIMETYPE_VALUE,
  EPUB_MIMETYPE_BYTES,
  normalizeZipPath,
  inferMediaType,
  parseEpub,
  serializeEpub,
  parseStrictXml,
  serializeStrictXml,
  buildArchiveFromFiles,
  resolveRelativePath,
  computeRelativeHref,
  isSuspectAltText,
  auditEpub,
  AUDIT_RULES,
  DPUB_ARIA_MAP,
  HEAVY_IMAGE_THRESHOLD_BYTES,
  previewMechanicalFixes,
  applyMechanicalFixes,
  applyAltTexts,
  applyA11yMetadata,
  computeLineDiff,
  createDemoEpubBytes,
  parseCssColor,
  relativeLuminance,
  computeContrastRatio,
  analyzeCssContrast,
};

/**
 * Compile-time assertion ensuring src/core/index.ts fulfills CoreModuleContract exactly.
 */
export const coreModule: CoreModuleContract = {
  inspectEpubZipBytes,
  readZipEntries,
  writeEpubZip,
  parseEpub,
  serializeEpub,
  auditEpub,
  previewMechanicalFixes,
  applyMechanicalFixes,
  applyAltTexts,
  applyA11yMetadata,
  createDemoEpubBytes,
  parseCssColor,
  computeContrastRatio,
  analyzeCssContrast,
};
