/**
 * ClairEPUB — Frozen Shared TypeScript Contract
 *
 * Shared by:
 * - dev-core     (src/core/*)
 * - dev-metadata (src/metadata/*, src/worker/*)
 * - dev-ui       (src/i18n/*, src/ui/*)
 *
 * Zero `any`, strictly serializable domain types, exact module contracts at bottom.
 */

export type Locale = 'fr' | 'en';

export type LocalizedText = Record<Locale, string>;

export type EpubVersion = '3.3' | '3.2' | '3.1' | '3.0' | '2.0' | 'unknown';

export type EpubLayout = 'reflowable' | 'pre-paginated';

/**
 * Low-level binary inspection of the EPUB ZIP archive against OCF 3.3 §4.3.
 */
export interface OcfZipInspection {
  hasMimetype: boolean;
  isFirstEntry: boolean;
  isAtOffsetZero: boolean;
  isUncompressed: boolean;
  hasNoExtraField: boolean;
  hasExactContent: boolean;
  actualContent: string | null;
  compressionMethod: number | null;
  extraFieldLength: number | null;
  isStrictOcfValid: boolean;
}

/**
 * Single file inside an EPUB ZIP container.
 */
export interface EpubFileEntry {
  /** Archive-relative path using forward slashes (e.g. "OEBPS/chapter1.xhtml") */
  path: string;
  /** Raw uncompressed bytes */
  data: Uint8Array;
  /** Uncompressed byte length */
  size: number;
  /** MIME type from manifest or inferred from extension */
  mediaType?: string;
  /** ZIP Local File Header compression method (0 = STORE, 8 = DEFLATE) */
  compressionMethod: number;
  /** 0-based order index inside the ZIP archive */
  entryIndex: number;
  /** Byte offset of the Local File Header inside the original ZIP */
  localHeaderOffset: number;
  /** Extra field byte length from the Local File Header */
  extraFieldLength: number;
}

/**
 * OPF manifest item.
 */
export interface ManifestItem {
  id: string;
  href: string;
  /** Archive-relative path resolved against OPF directory */
  path: string;
  mediaType: string;
  properties: string[];
}

/**
 * Ordered XHTML content document from the OPF spine.
 */
export interface SpineDocument {
  id: string;
  /** Archive-relative path resolved against OPF directory */
  path: string;
  /** Raw href attribute from OPF manifest */
  href: string;
  mediaType: string;
  properties: string[];
  linear: boolean;
  spineIndex: number;
  /** Trimmed text of <head><title>, or empty string if absent/blank */
  title: string;
  /** UTF-8 XML source of the document */
  content: string;
  /** True when DOMParser('application/xhtml+xml') produced no parsererror */
  isWellFormedXml: boolean;
  xmlError?: string;
}

/**
 * Accessibility metadata stored in content.opf (schema.org, dcterms, a11y).
 */
export interface A11yMetadata {
  /** e.g. ['textual', 'visual'] */
  accessMode: string[];
  /** e.g. ['textual', 'textual,visual'] */
  accessModeSufficient: string[];
  /** e.g. ['structuralNavigation', 'tableOfContents', 'alternativeText', 'readingOrder', 'displayTransformability'] */
  accessibilityFeature: string[];
  /** e.g. ['none'] or ['noFlashingHazard', 'noMotionSimulationHazard', 'noSoundHazard'] */
  accessibilityHazard: string[];
  /** Human-readable accessibility summary */
  accessibilitySummary: string;
  /** e.g. "EPUB Accessibility 1.1 - WCAG 2.1 Level AA" or standard URI */
  conformsTo: string | null;
  /** Optional a11y:certifiedBy value */
  certifiedBy: string | null;
  /** Optional a11y:certifierCredential value */
  certifierCredential: string | null;
  /** Optional a11y:certifierReport URL */
  certifierReport: string | null;
  /** Optional a11y:exemption token (e.g. "eaa-disproportionate-burden" | "eaa-fundamental-alteration" | "eaa-microenterprise") */
  exemption: string | null;
}

/**
 * Image extracted from a spine XHTML document for auditing and the Alt-Text Studio.
 */
export interface ImageAltItem {
  /** Stable unique identifier: `${documentPath}#${imgIndex}` */
  id: string;
  /** Archive-relative path of the containing XHTML document (CSV column: file) */
  documentPath: string;
  /** Title of the containing chapter/document */
  documentTitle: string;
  /** 0-based index of this <img> in documentPath (CSV column: img_index) */
  imgIndex: number;
  /** Original src attribute value from <img> (CSV column: src) */
  src: string;
  /** Archive-relative path of the referenced image file, or null if external/missing */
  resolvedPath: string | null;
  /** Image MIME media type (e.g. "image/png", "image/svg+xml") */
  mediaType: string;
  /** File byte size in archive (0 if unresolved) */
  byteSize: number;
  /** Raw image bytes for local Blob URL preview (null if unresolved) */
  data: Uint8Array | null;
  /** Current alt attribute value, or null if the attribute is missing */
  alt: string | null;
  /** True when the <img> element has an explicit alt attribute */
  hasAltAttribute: boolean;
  /** Current role attribute value (e.g. "presentation", "none"), or null */
  role: string | null;
  /** True when marked decorative (alt="" with role="presentation" or role="none") */
  isDecorative: boolean;
  /** True when alt text looks like a filename/placeholder (e.g. "photo.png", "image1") */
  isSuspectAlt: boolean;
  /** Surrounding text immediately before the image (CSV column: context_before) */
  contextBefore: string;
  /** Surrounding text immediately after the image (CSV column: context_after) */
  contextAfter: string;
  /** Declared width attribute if numeric */
  width: number | null;
  /** Declared height attribute if numeric */
  height: number | null;
}

/**
 * Single alt-text update applied back into an XHTML spine document.
 */
export interface AltTextUpdate {
  documentPath: string;
  imgIndex: number;
  /** Optional src verification hint */
  src?: string;
  /** True sets alt="" and role="presentation" */
  decorative: boolean;
  /** Human-authored alternative text (forced to "" when decorative is true) */
  altText: string;
}

/**
 * Result of importing an author-edited Alt-Text CSV file.
 */
export interface AltCsvImportResult {
  updates: AltTextUpdate[];
  matchedCount: number;
  updatedCount: number;
  unchangedCount: number;
  ignoredCount: number;
  warnings: string[];
}

/**
 * Parsed in-memory representation of an EPUB archive.
 */
export interface EpubArchive {
  fileName: string;
  totalByteSize: number;
  /** True for the built-in demo book (full features unlocked without license) */
  isDemoBook: boolean;
  version: EpubVersion;
  isEpub3: boolean;
  layout: EpubLayout;
  opfPath: string;
  /** Directory prefix of OPF with trailing "/" (or "" if at archive root) */
  opfDir: string;
  navPath: string | null;
  metadata: {
    title: string;
    creator: string[];
    language: string[];
    identifier: string;
    publisher: string;
    modified: string;
    rights: string;
  };
  a11y: A11yMetadata;
  ocf: OcfZipInspection;
  manifest: ManifestItem[];
  spine: SpineDocument[];
  images: ImageAltItem[];
  stylesheets: Array<{ path: string; content: string }>;
  files: Map<string, EpubFileEntry>;
  opfWellFormed: boolean;
  opfXmlError?: string;
  navWellFormed: boolean;
  navXmlError?: string;
  opfContent: string;
  navContent: string | null;
}

/* ==========================================================================
 * Audit Engine Types (22 Deterministic Rules across 6 Categories)
 * ========================================================================== */

export type AuditSeverity = 'error' | 'warning' | 'info' | 'pass';

export type AuditCategory =
  | 'ocf'
  | 'language-headings'
  | 'navigation-aria'
  | 'media-tables-links'
  | 'metadata-schema'
  | 'contrast-sobriety';

export type AuditRuleId =
  // 1. OCF & Structure (4)
  | 'ocf-mimetype'
  | 'ocf-epub-version'
  | 'ocf-fixed-layout'
  | 'ocf-xml-wellformed'
  // 2. Language & Headings (4)
  | 'lang-opf-declared'
  | 'lang-html-declared'
  | 'doc-title-present'
  | 'headings-hierarchy'
  // 3. Navigation & DPUB-ARIA (4)
  | 'nav-toc-present'
  | 'nav-landmarks-present'
  | 'nav-pagelist-recommended'
  | 'aria-epub-type-role'
  // 4. Images, Tables & Links (4)
  | 'img-alt-missing'
  | 'img-alt-suspect'
  | 'table-headers-scope'
  | 'links-meaningful-text'
  // 5. Schema.org Accessibility Metadata (4)
  | 'meta-access-mode'
  | 'meta-accessibility-feature'
  | 'meta-accessibility-hazard'
  | 'meta-summary-conforms'
  // 6. CSS Contrast & Qualebook Sobriety (2)
  | 'css-color-contrast'
  | 'sobriety-asset-weight';

export type FixId =
  | 'fix-ocf-mimetype'
  | 'fix-html-lang'
  | 'fix-doc-title'
  | 'fix-epub-type-aria'
  | 'fix-table-headers'
  | 'fix-heading-levels'
  | 'fix-nav-landmarks';

export interface AuditIssue {
  id: string;
  ruleId: AuditRuleId;
  category: AuditCategory;
  severity: Exclude<AuditSeverity, 'pass'>;
  standardRef: string;
  title: LocalizedText;
  message: LocalizedText;
  recommendation: LocalizedText;
  filePath?: string;
  excerpt?: string;
  fixableBy?: FixId;
  studioTarget?: 'alt-studio' | 'metadata-panel';
}

export interface RuleSummary {
  ruleId: AuditRuleId;
  category: AuditCategory;
  status: 'pass' | 'fail' | 'warning' | 'info';
  issueCount: number;
  title: LocalizedText;
  standardRef: string;
}

export interface ManualCheckItem {
  id: string;
  standardRef: string;
  title: LocalizedText;
  description: LocalizedText;
  verificationMethod: LocalizedText;
}

export interface AuditCategorySummary {
  totalRules: number;
  passedRules: number;
  errors: number;
  warnings: number;
  infos: number;
}

export interface AuditReport {
  /** 0..100 deterministic score */
  score: number;
  /** Always 22 */
  totalRules: number;
  passedRules: number;
  issues: AuditIssue[];
  ruleSummaries: RuleSummary[];
  counts: {
    errors: number;
    warnings: number;
    infos: number;
    mechanicalFixable: number;
  };
  categories: Record<AuditCategory, AuditCategorySummary>;
  /** True for EPUB 2 or Fixed-Layout: automatic remediation disabled */
  readOnlyMode: boolean;
  readOnlyReasons: LocalizedText[];
  sobriety: {
    totalByteSize: number;
    imageCount: number;
    heavyImages: Array<{ path: string; byteSize: number }>;
    ecoGrade: 'A' | 'B' | 'C' | 'D';
  };
  /** Explicit mandatory human verifications (separate from automated checks) */
  manualChecksRequired: ManualCheckItem[];
  auditedAt: string;
}

/* ==========================================================================
 * CSS Contrast Analyzer Types
 * ========================================================================== */

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface CssContrastFinding {
  filePath: string;
  selector: string;
  color: string;
  backgroundColor: string;
  ratio: number;
  requiredRatio: number;
  isLargeText: boolean;
  passes: boolean;
}

/* ==========================================================================
 * Mechanical Remediator & Diff Types
 * ========================================================================== */

export interface DiffLine {
  type: 'context' | 'removed' | 'added';
  lineNumberBefore?: number;
  lineNumberAfter?: number;
  text: string;
}

export interface FixChange {
  fixId: FixId;
  filePath: string;
  title: LocalizedText;
  summary: LocalizedText;
  /** Whether checked by default in the preview UI */
  defaultEnabled: boolean;
  before: string;
  after: string;
  diffLines: DiffLine[];
}

export interface FixPreview {
  canRemediate: boolean;
  blockedReason?: LocalizedText;
  changes: FixChange[];
  availableFixIds: FixId[];
}

export interface FixResult {
  /** Cloned archive with fixes applied; input archive is never mutated */
  archive: EpubArchive;
  appliedChanges: FixChange[];
  appliedFixIds: FixId[];
}

/* ==========================================================================
 * ONIX 3.0/3.1 Codelist 196 & W3C Display Guide 2.1 Types
 * ========================================================================== */

export interface OnixCodeEntry {
  /** 2-digit ONIX Codelist 196 code (e.g. "00", "03", "10", "14", "15") */
  code: string;
  codelist: '196';
  label: LocalizedText;
  sourceSchemaValue?: string;
  description?: string;
}

export interface OnixExport {
  codes: OnixCodeEntry[];
  /** Ready-to-paste ONIX 3.0/3.1 XML <ProductFormFeature> fragment */
  xmlSnippet: string;
  /** Distributor-ready CSV (UTF-8 BOM) */
  csvContent: string;
  /** Ready-to-inject OPF <meta property="schema:*"> / dcterms:conformsTo snippet */
  opfMetadataSnippet: string;
  warnings: LocalizedText[];
}

export type DisplayGuideSectionId =
  | 'ways-of-reading'
  | 'navigation'
  | 'rich-content'
  | 'additional-info'
  | 'hazards'
  | 'conformance'
  | 'legal';

export interface DisplayGuideSection {
  id: DisplayGuideSectionId;
  heading: LocalizedText;
  statements: Array<{
    label: LocalizedText;
    status: 'positive' | 'neutral' | 'warning' | 'unknown';
    detail?: LocalizedText;
  }>;
}

export interface DisplayGuideCard {
  headline: LocalizedText;
  conformanceBadge: LocalizedText;
  conformanceLevel: 'aa' | 'aaa' | 'a' | 'none' | 'exempt';
  summary: string;
  sections: DisplayGuideSection[];
}

/* ==========================================================================
 * Arcom (FR) / EAA (EN) Dossier Types
 * ========================================================================== */

export type EaaDeclarationStatus =
  | 'compliant'
  | 'disproportionate-burden'
  | 'fundamental-alteration'
  | 'microenterprise-exempt';

export interface ArcomDossierInput {
  publisherName: string;
  publisherSiretOrId?: string;
  contactEmail: string;
  bookTitle: string;
  bookIsbnOrIdentifier: string;
  publicationDate: string;
  declarationStatus: EaaDeclarationStatus;
  justificationNotes?: string;
  evaluatorName?: string;
  evaluationDate?: string;
}

/* ==========================================================================
 * Offline Ed25519 License Types
 * ========================================================================== */

export type LicenseTier = 'free' | 'indie' | 'studio';

export interface LicensePayload {
  tier: Exclude<LicenseTier, 'free'>;
  seats: number;
  issuedAt: string;
  id: string;
  holder?: string;
}

export interface LicenseCapabilities {
  canExportEpub: boolean;
  canUseAltStudioExport: boolean;
  canExportFullReports: boolean;
}

export interface LicenseState {
  tier: LicenseTier;
  valid: boolean;
  key: string | null;
  payload: LicensePayload | null;
  error?: 'invalid-format' | 'invalid-signature' | 'malformed-payload' | 'crypto-unavailable';
}

/* ==========================================================================
 * Exact Export Contracts for src/core/index.ts & src/metadata/index.ts
 * ========================================================================== */

/**
 * Required exports from `src/core/index.ts` (owned by dev-core).
 */
export interface CoreModuleContract {
  inspectEpubZipBytes: (zipBytes: Uint8Array) => OcfZipInspection;
  readZipEntries: (zipBytes: Uint8Array) => Map<string, EpubFileEntry>;
  writeEpubZip: (files: Map<string, EpubFileEntry>) => Uint8Array;
  parseEpub: (
    zipBytes: Uint8Array,
    fileName?: string,
    options?: { isDemoBook?: boolean },
  ) => EpubArchive;
  serializeEpub: (archive: EpubArchive) => Uint8Array;
  auditEpub: (archive: EpubArchive) => AuditReport;
  previewMechanicalFixes: (archive: EpubArchive) => FixPreview;
  applyMechanicalFixes: (archive: EpubArchive, selectedFixIds?: FixId[]) => FixResult;
  applyAltTexts: (archive: EpubArchive, updates: AltTextUpdate[]) => EpubArchive;
  applyA11yMetadata: (archive: EpubArchive, metadata: A11yMetadata) => EpubArchive;
  createDemoEpubBytes: () => Uint8Array;
  parseCssColor: (input: string) => RgbaColor | null;
  computeContrastRatio: (fgCssColor: string, bgCssColor: string) => number | null;
  analyzeCssContrast: (cssText: string, filePath?: string) => CssContrastFinding[];
}

/**
 * Required exports from `src/metadata/index.ts` (owned by dev-metadata).
 */
export interface MetadataModuleContract {
  exportAltTextCsv: (images: ImageAltItem[]) => string;
  importAltTextCsv: (csvText: string, images: ImageAltItem[]) => AltCsvImportResult;
  buildOnix196Export: (metadata: A11yMetadata, locale?: Locale) => OnixExport;
  buildDisplayGuideCard: (metadata: A11yMetadata) => DisplayGuideCard;
  renderAuditReportHtml: (
    archive: EpubArchive,
    report: AuditReport,
    displayGuide: DisplayGuideCard,
    locale: Locale,
  ) => string;
  renderAuditReportMarkdown: (
    archive: EpubArchive,
    report: AuditReport,
    displayGuide: DisplayGuideCard,
    locale: Locale,
  ) => string;
  renderArcomDossierHtml: (
    input: ArcomDossierInput,
    archive: EpubArchive,
    report: AuditReport,
    locale: Locale,
  ) => string;
  renderArcomDossierMarkdown: (
    input: ArcomDossierInput,
    archive: EpubArchive,
    report: AuditReport,
    locale: Locale,
  ) => string;
  verifyLicenseKey: (key: string, publicKeyJwk?: JsonWebKey) => Promise<LicenseState>;
  loadStoredLicense: () => Promise<LicenseState>;
  saveLicenseKey: (key: string) => Promise<LicenseState>;
  clearStoredLicense: () => LicenseState;
  getLicenseCapabilities: (state: LicenseState, isDemoBook: boolean) => LicenseCapabilities;
  createDefaultA11yMetadata: () => A11yMetadata;
  DEFAULT_LICENSE_PUBLIC_KEY_JWK: JsonWebKey;
}
