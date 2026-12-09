import { describe, expect, it } from 'vitest';

import { buildDisplayGuideCard } from '../../src/metadata/display-guide';
import { createDefaultA11yMetadata } from '../../src/metadata/onix-crosswalk';
import {
  renderArcomDossierHtml,
  renderArcomDossierMarkdown,
  renderAuditReportHtml,
  renderAuditReportMarkdown,
} from '../../src/metadata/report-export';
import type {
  ArcomDossierInput,
  AuditReport,
  EaaDeclarationStatus,
  EpubArchive,
} from '../../src/types/epub';

function makeFixtureArchive(title = 'Les Cahiers Clairs'): EpubArchive {
  return {
    fileName: 'les-cahiers-clairs.epub',
    totalByteSize: 642_000,
    isDemoBook: true,
    version: '3.3',
    isEpub3: true,
    layout: 'reflowable',
    opfPath: 'OEBPS/content.opf',
    opfDir: 'OEBPS/',
    navPath: 'OEBPS/nav.xhtml',
    metadata: {
      title,
      creator: ['Camille Laurent'],
      language: ['fr'],
      identifier: 'urn:isbn:9782123456789',
      publisher: 'Éditions Claires',
      modified: '2026-12-09T12:00:00Z',
      rights: 'Tous droits réservés',
    },
    a11y: {
      ...createDefaultA11yMetadata(),
      accessibilitySummary: 'Ouvrage EPUB 3 testable.',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.1 Level AA',
    },
    ocf: {
      hasMimetype: true,
      isFirstEntry: true,
      isAtOffsetZero: true,
      isUncompressed: true,
      hasNoExtraField: true,
      hasExactContent: true,
      actualContent: 'application/epub+zip',
      compressionMethod: 0,
      extraFieldLength: 0,
      isStrictOcfValid: true,
    },
    manifest: [],
    spine: [],
    images: [],
    stylesheets: [],
    files: new Map(),
    opfWellFormed: true,
    navWellFormed: true,
    opfContent: '<package/>',
    navContent: '<html/>',
  };
}

function makeFixtureReport(excerpt = '<img src="fig1.png"/>'): AuditReport {
  return {
    score: 86,
    totalRules: 22,
    passedRules: 19,
    issues: [
      {
        id: 'issue-1',
        ruleId: 'img-alt-missing',
        category: 'media-tables-links',
        severity: 'error',
        standardRef: 'WCAG 1.1.1',
        title: { fr: 'Texte alternatif manquant', en: 'Missing alternative text' },
        message: {
          fr: 'Une image ne possède pas d’attribut alt.',
          en: 'An image is missing an alt attribute.',
        },
        recommendation: {
          fr: 'Renseignez un texte alternatif dans l’Atelier Alt-Text.',
          en: 'Provide alternative text in the Alt-Text Studio.',
        },
        filePath: 'OEBPS/ch1.xhtml',
        excerpt,
        studioTarget: 'alt-studio',
      },
    ],
    ruleSummaries: [
      {
        ruleId: 'ocf-mimetype',
        category: 'ocf',
        status: 'pass',
        issueCount: 0,
        title: { fr: 'Mimetype OCF strict', en: 'Strict OCF mimetype' },
        standardRef: 'OCF 3.3 §4.3',
      },
      {
        ruleId: 'img-alt-missing',
        category: 'media-tables-links',
        status: 'fail',
        issueCount: 1,
        title: { fr: 'Attribut alt présent', en: 'Image alt attribute present' },
        standardRef: 'WCAG 1.1.1',
      },
    ],
    counts: {
      errors: 1,
      warnings: 1,
      infos: 1,
      mechanicalFixable: 0,
    },
    categories: {
      ocf: { totalRules: 4, passedRules: 4, errors: 0, warnings: 0, infos: 0 },
      'language-headings': { totalRules: 4, passedRules: 4, errors: 0, warnings: 0, infos: 0 },
      'navigation-aria': { totalRules: 4, passedRules: 3, errors: 0, warnings: 0, infos: 1 },
      'media-tables-links': { totalRules: 4, passedRules: 3, errors: 1, warnings: 0, infos: 0 },
      'metadata-schema': { totalRules: 4, passedRules: 4, errors: 0, warnings: 0, infos: 0 },
      'contrast-sobriety': { totalRules: 2, passedRules: 1, errors: 0, warnings: 1, infos: 0 },
    },
    readOnlyMode: false,
    readOnlyReasons: [],
    sobriety: {
      totalByteSize: 642_000,
      imageCount: 2,
      heavyImages: [{ path: 'OEBPS/images/cover-raw.png', byteSize: 560_000 }],
      ecoGrade: 'B',
    },
    manualChecksRequired: [
      {
        id: 'human-alt',
        standardRef: 'WCAG 1.1.1',
        title: {
          fr: 'Relecture humaine des textes alternatifs',
          en: 'Human review of alternative text',
        },
        description: {
          fr: 'Vérifier la pertinence éditoriale des descriptions.',
          en: 'Verify editorial quality of image descriptions.',
        },
        verificationMethod: {
          fr: 'Atelier Alt-Text ou CSV auteur.',
          en: 'Alt-Text Studio or author CSV.',
        },
      },
    ],
    auditedAt: '2026-12-09T12:00:00Z',
  };
}

describe('report-export', () => {
  it('renders standalone print-ready HTML and Markdown audit reports separating Part A and Part B', () => {
    const archive = makeFixtureArchive();
    const report = makeFixtureReport();
    const displayGuide = buildDisplayGuideCard(archive.a11y);

    const htmlFr = renderAuditReportHtml(archive, report, displayGuide, 'fr');
    expect(htmlFr).toContain('<!DOCTYPE html>');
    expect(htmlFr).toContain('<html lang="fr">');
    expect(htmlFr).toContain('@media print');
    expect(htmlFr).toContain('Partie A — Contrôles automatisés (22 règles déterministes)');
    expect(htmlFr).toContain('Partie B — Checklist de vérifications humaines obligatoires');
    expect(htmlFr).toContain('Relecture humaine des textes alternatifs');
    // Zero external resources
    expect(htmlFr).not.toMatch(/<script\b/i);
    expect(htmlFr).not.toMatch(/<link[^>]+href="https?:/i);

    const mdEn = renderAuditReportMarkdown(archive, report, displayGuide, 'en');
    expect(mdEn).toContain('## Part A — Automated Checks (22 Rules)');
    expect(mdEn).toContain('## Part B — Mandatory Human Verification Checklist');
    expect(mdEn).toContain('- [ ] **Human review of alternative text**');
  });

  it('strictly escapes XSS payloads in HTML audit reports and Arcom dossiers', () => {
    const xssTitle = `Livre <script>alert("xss")</script> & "><img src=x onerror=alert(1)>`;
    const xssExcerpt = `<svg onload="alert('boom')">bad</svg>`;
    const archive = makeFixtureArchive(xssTitle);
    archive.metadata.creator = ['<b>Attacker</b>'];
    archive.a11y.accessibilitySummary = `<script>document.cookie</script>`;

    const report = makeFixtureReport(xssExcerpt);
    const displayGuide = buildDisplayGuideCard(archive.a11y);

    const html = renderAuditReportHtml(archive, report, displayGuide, 'fr');
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<svg onload=');
    expect(html).not.toContain('<script>document.cookie</script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;svg onload=&quot;alert(&#39;boom&#39;)&quot;&gt;');

    const dossierInput: ArcomDossierInput = {
      publisherName: `<script>evil()</script> Éditions`,
      publisherSiretOrId: `12345"'><`,
      contactEmail: 'a11y@example.org',
      bookTitle: xssTitle,
      bookIsbnOrIdentifier: '9782123456789',
      publicationDate: '2026-12-09',
      declarationStatus: 'disproportionate-burden',
      justificationNotes: `<img src=x onerror=alert(2)> Justification`,
      evaluationDate: '2026-12-09',
    };

    const dossierHtml = renderArcomDossierHtml(dossierInput, archive, report, 'fr');
    expect(dossierHtml).not.toContain('<script>evil()</script>');
    expect(dossierHtml).not.toContain('<img src=x onerror=alert(2)>');
    expect(dossierHtml).toContain('&lt;script&gt;evil()&lt;/script&gt;');
    expect(dossierHtml).toContain('09/12/2031'); // +5 years reassessment date
  });

  it('renders Arcom (FR) and EAA (EN) dossiers for all 4 declaration statuses with 5-year reminder', () => {
    const archive = makeFixtureArchive();
    const report = makeFixtureReport();
    const statuses: EaaDeclarationStatus[] = [
      'compliant',
      'disproportionate-burden',
      'fundamental-alteration',
      'microenterprise-exempt',
    ];

    for (const status of statuses) {
      const input: ArcomDossierInput = {
        publisherName: 'Éditions Clair',
        publisherSiretOrId: '89234567800019',
        contactEmail: 'accessibilite@editions-clair.fr',
        bookTitle: 'Les Cahiers Clairs',
        bookIsbnOrIdentifier: '978-2-123456-78-9',
        publicationDate: '2026-12-09',
        declarationStatus: status,
        evaluationDate: '2026-12-09',
        justificationNotes: 'Analyse interne documentée.',
      };

      const htmlFr = renderArcomDossierHtml(input, archive, report, 'fr');
      const mdFr = renderArcomDossierMarkdown(input, archive, report, 'fr');
      const mdEn = renderArcomDossierMarkdown(input, archive, report, 'en');

      expect(htmlFr).toContain('Arcom');
      expect(htmlFr).toContain('5 ans');
      expect(htmlFr).toContain('09/12/2031');
      expect(mdFr).toContain('09/12/2031');
      expect(mdEn).toContain('2031-12-09');
      expect(mdEn).toContain('5 years');
    }
  });
});
