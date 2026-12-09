import type { MetadataModuleContract } from '../types/epub';

import { exportAltTextCsv, importAltTextCsv } from './alt-csv';
import { buildDisplayGuideCard } from './display-guide';
import {
  clearStoredLicense,
  DEFAULT_LICENSE_PUBLIC_KEY_JWK,
  getLicenseCapabilities,
  isPlaceholderLicenseKey,
  loadStoredLicense,
  PLACEHOLDER_LICENSE_PUBLIC_KEY_X,
  saveLicenseKey,
  TRUSTED_LICENSE_PUBLIC_KEYS,
  verifyLicenseKey,
} from './license';
import { buildOnix196Export, createDefaultA11yMetadata } from './onix-crosswalk';
import {
  renderArcomDossierHtml,
  renderArcomDossierMarkdown,
  renderAuditReportHtml,
  renderAuditReportMarkdown,
} from './report-export';

export {
  exportAltTextCsv,
  importAltTextCsv,
  buildOnix196Export,
  createDefaultA11yMetadata,
  buildDisplayGuideCard,
  renderAuditReportHtml,
  renderAuditReportMarkdown,
  renderArcomDossierHtml,
  renderArcomDossierMarkdown,
  verifyLicenseKey,
  loadStoredLicense,
  saveLicenseKey,
  clearStoredLicense,
  getLicenseCapabilities,
  DEFAULT_LICENSE_PUBLIC_KEY_JWK,
  PLACEHOLDER_LICENSE_PUBLIC_KEY_X,
  TRUSTED_LICENSE_PUBLIC_KEYS,
  isPlaceholderLicenseKey,
};

/**
 * Zero-cost compile-time assertion guaranteeing exact conformance with the
 * frozen `MetadataModuleContract` in `src/types/epub.ts`.
 */
type AssertMetadataContract<T extends MetadataModuleContract> = T;

export type _VerifiedMetadataModuleContract = AssertMetadataContract<{
  exportAltTextCsv: typeof exportAltTextCsv;
  importAltTextCsv: typeof importAltTextCsv;
  buildOnix196Export: typeof buildOnix196Export;
  buildDisplayGuideCard: typeof buildDisplayGuideCard;
  renderAuditReportHtml: typeof renderAuditReportHtml;
  renderAuditReportMarkdown: typeof renderAuditReportMarkdown;
  renderArcomDossierHtml: typeof renderArcomDossierHtml;
  renderArcomDossierMarkdown: typeof renderArcomDossierMarkdown;
  verifyLicenseKey: typeof verifyLicenseKey;
  loadStoredLicense: typeof loadStoredLicense;
  saveLicenseKey: typeof saveLicenseKey;
  clearStoredLicense: typeof clearStoredLicense;
  getLicenseCapabilities: typeof getLicenseCapabilities;
  createDefaultA11yMetadata: typeof createDefaultA11yMetadata;
  DEFAULT_LICENSE_PUBLIC_KEY_JWK: typeof DEFAULT_LICENSE_PUBLIC_KEY_JWK;
}>;
