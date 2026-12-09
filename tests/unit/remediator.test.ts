import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { auditEpub } from '../../src/core/auditor';
import { parseEpub, serializeEpub } from '../../src/core/epub-parser';
import {
  applyA11yMetadata,
  applyAltTexts,
  applyMechanicalFixes,
  previewMechanicalFixes,
} from '../../src/core/remediator';
import { createDemoEpubBytes } from '../../src/core/sample-epub';
import { EPUB_MIMETYPE_VALUE, inspectEpubZipBytes } from '../../src/core/zip-io';
import type { A11yMetadata } from '../../src/types/epub';

describe('remediator (non-destructive diffs, XML strictness, zero mechanical errors post-fix)', () => {
  it('previews diffs and reduces all mechanical errors on demo EPUB to 0 without mutating original', () => {
    const demoBytes = createDemoEpubBytes();
    const originalArchive = parseEpub(demoBytes, 'demo-clairepub.epub', { isDemoBook: true });
    const beforeAudit = auditEpub(originalArchive);

    expect(beforeAudit.counts.mechanicalFixable).toBeGreaterThan(0);

    const preview = previewMechanicalFixes(originalArchive);
    expect(preview.canRemediate).toBe(true);
    expect(preview.changes.length).toBeGreaterThanOrEqual(6);
    expect(preview.availableFixIds).toContain('fix-html-lang');
    expect(preview.availableFixIds).toContain('fix-doc-title');
    expect(preview.availableFixIds).toContain('fix-epub-type-aria');
    expect(preview.availableFixIds).toContain('fix-table-headers');
    expect(preview.availableFixIds).toContain('fix-heading-levels');
    expect(preview.availableFixIds).toContain('fix-nav-landmarks');

    // Every preview change provides real line-by-line diff lines
    for (const change of preview.changes) {
      expect(change.diffLines.some((l) => l.type === 'added' || l.type === 'removed')).toBe(true);
    }

    // Apply all mechanical fixes
    const fixResult = applyMechanicalFixes(originalArchive);
    const fixedArchive = fixResult.archive;

    // Original archive must remain completely unmutated
    const recheckOriginal = auditEpub(originalArchive);
    expect(recheckOriginal.counts.mechanicalFixable).toBe(beforeAudit.counts.mechanicalFixable);

    // Re-audit fixed archive: ZERO mechanical issues remain!
    const afterAudit = auditEpub(fixedArchive);
    expect(afterAudit.counts.mechanicalFixable).toBe(0);
    expect(afterAudit.score).toBeGreaterThan(beforeAudit.score);

    const remainingRules = new Set(afterAudit.issues.map((i) => i.ruleId));
    expect(remainingRules.has('lang-html-declared')).toBe(false);
    expect(remainingRules.has('doc-title-present')).toBe(false);
    expect(remainingRules.has('aria-epub-type-role')).toBe(false);
    expect(remainingRules.has('headings-hierarchy')).toBe(false);
    expect(remainingRules.has('table-headers-scope')).toBe(false);
    expect(remainingRules.has('nav-landmarks-present')).toBe(false);

    // Strict XML well-formedness & namespace preservation check
    expect(fixedArchive.opfWellFormed).toBe(true);
    expect(fixedArchive.navWellFormed).toBe(true);
    expect(fixedArchive.navContent).toContain('xmlns:epub="http://www.idpf.org/2007/ops"');
    expect(fixedArchive.navContent).toContain('role="doc-landmarks"');
    expect(fixedArchive.navContent).toContain('role="doc-toc"');

    for (const doc of fixedArchive.spine) {
      expect(doc.isWellFormedXml).toBe(true);
      expect(doc.content).toContain('xmlns="http://www.w3.org/1999/xhtml"');
      expect(doc.content).toContain('xmlns:epub="http://www.idpf.org/2007/ops"');
      expect(doc.content).toContain('lang="fr"');
      expect(doc.content).toContain('xml:lang="fr"');
      expect(doc.title.length).toBeGreaterThan(0);
    }

    // Chapter 1: h3 promoted to h2, roles added
    const ch1 = fixedArchive.spine[0]!;
    expect(ch1.content).toContain('role="doc-chapter"');
    expect(ch1.content).toContain('role="doc-footnote"');
    expect(ch1.content).toContain('<h2>Les piliers techniques');
    expect(ch1.content).not.toContain('<h3>Les piliers techniques');

    // Chapter 2: table promoted to <thead> with <th scope="col">
    const ch2 = fixedArchive.spine[1]!;
    expect(ch2.content).toContain('<thead>');
    expect(ch2.content).toContain('scope="col"');

    // Exported ZIP bytes remain strictly OCF valid and re-parse with 0 mechanical issues
    const exportedBytes = serializeEpub(fixedArchive);
    const ocf = inspectEpubZipBytes(exportedBytes);
    expect(ocf.isStrictOcfValid).toBe(true);

    const reparsed = parseEpub(exportedBytes, 'demo-accessible.epub');
    const reparsedAudit = auditEpub(reparsed);
    expect(reparsedAudit.counts.mechanicalFixable).toBe(0);
  });

  it('supports selective fix application when selectedFixIds is provided', () => {
    const archive = parseEpub(createDemoEpubBytes(), 'demo.epub');
    const result = applyMechanicalFixes(archive, ['fix-html-lang']);
    const afterAudit = auditEpub(result.archive);

    expect(result.appliedFixIds).toEqual(['fix-html-lang']);
    expect(afterAudit.issues.some((i) => i.ruleId === 'lang-html-declared')).toBe(false);
    // Other issues stay untouched
    expect(afterAudit.issues.some((i) => i.ruleId === 'doc-title-present')).toBe(true);
    expect(afterAudit.issues.some((i) => i.ruleId === 'table-headers-scope')).toBe(true);
  });

  it('repairs a broken OCF ZIP (compressed & misplaced mimetype)', () => {
    const demoArchive = parseEpub(createDemoEpubBytes(), 'broken-ocf.epub');
    const zipEntries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
    for (const [path, entry] of demoArchive.files.entries()) {
      if (path === 'mimetype') continue;
      zipEntries[path] = [entry.data, { level: 6 }];
    }
    zipEntries['mimetype'] = [strToU8(EPUB_MIMETYPE_VALUE), { level: 6 }];

    const badZipBytes = zipSync(zipEntries);
    const badArchive = parseEpub(badZipBytes, 'broken-ocf.epub');
    expect(badArchive.ocf.isStrictOcfValid).toBe(false);

    const fixed = applyMechanicalFixes(badArchive, ['fix-ocf-mimetype']);
    expect(fixed.archive.ocf.isStrictOcfValid).toBe(true);
    expect(auditEpub(fixed.archive).issues.some((i) => i.ruleId === 'ocf-mimetype')).toBe(false);
  });

  it('refuses automatic remediation on EPUB 2 and Fixed-Layout books', () => {
    const baseArchive = parseEpub(createDemoEpubBytes(), 'test.epub');
    const fxlOpf = baseArchive.opfContent.replace(
      '</metadata>',
      '  <meta property="rendition:layout">pre-paginated</meta>\n  </metadata>',
    );
    const epub2Opf = baseArchive.opfContent.replace('version="3.0"', 'version="2.0"');

    const fxlArchive = parseEpub(
      serializeEpub({ ...baseArchive, opfContent: fxlOpf }),
      'fxl.epub',
    );
    const epub2Archive = parseEpub(
      serializeEpub({ ...baseArchive, opfContent: epub2Opf }),
      'epub2.epub',
    );

    expect(previewMechanicalFixes(fxlArchive).canRemediate).toBe(false);
    expect(applyMechanicalFixes(fxlArchive).appliedChanges).toHaveLength(0);

    expect(previewMechanicalFixes(epub2Archive).canRemediate).toBe(false);
    expect(applyMechanicalFixes(epub2Archive).appliedChanges).toHaveLength(0);
  });

  it('applies alt-texts and decorative flags while preserving strict XHTML and namespaces', () => {
    const archive = parseEpub(createDemoEpubBytes(), 'demo.epub');

    const schemaImg = archive.images.find((i) => i.src.includes('schema-eaa.svg'))!;
    const fleuronImg = archive.images.find((i) => i.src.includes('fleuron.svg'))!;
    const chartImg = archive.images.find((i) => i.src.includes('courbe-contraste.png'))!;

    const updated = applyAltTexts(archive, [
      {
        documentPath: schemaImg.documentPath,
        imgIndex: schemaImg.imgIndex,
        decorative: false,
        altText: 'Schéma en trois étapes : EPUB 3 structuré, textes alternatifs humains, puis métadonnées ONIX 196.',
      },
      {
        documentPath: fleuronImg.documentPath,
        imgIndex: fleuronImg.imgIndex,
        decorative: true,
        altText: 'ignored when decorative',
      },
      {
        documentPath: chartImg.documentPath,
        imgIndex: chartImg.imgIndex,
        decorative: false,
        altText: 'Histogramme comparant trois ratios de contraste : 2,5:1 insuffisant, 4,5:1 conforme AA et 7,0:1 conforme AAA.',
      },
    ]);

    const afterAudit = auditEpub(updated);
    expect(afterAudit.issues.some((i) => i.ruleId === 'img-alt-missing')).toBe(false);
    expect(afterAudit.issues.some((i) => i.ruleId === 'img-alt-suspect')).toBe(false);

    const updatedFleuron = updated.images.find((i) => i.src.includes('fleuron.svg'))!;
    expect(updatedFleuron.alt).toBe('');
    expect(updatedFleuron.role).toBe('presentation');
    expect(updatedFleuron.isDecorative).toBe(true);

    // Strict XML & namespaces preserved
    for (const doc of updated.spine) {
      expect(doc.isWellFormedXml).toBe(true);
      expect(doc.content).toContain('xmlns:epub="http://www.idpf.org/2007/ops"');
    }
  });

  it('injects schema:* and dcterms:conformsTo metadata into content.opf idempotently', () => {
    const archive = parseEpub(createDemoEpubBytes(), 'demo.epub');
    const a11y: A11yMetadata = {
      accessMode: ['textual', 'visual'],
      accessModeSufficient: ['textual'],
      accessibilityFeature: [
        'structuralNavigation',
        'tableOfContents',
        'alternativeText',
        'readingOrder',
        'displayTransformability',
      ],
      accessibilityHazard: ['none'],
      accessibilitySummary:
        'Ce livre numérique est structuré pour les lecteurs d’écran, avec textes alternatifs et navigation complète.',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.1 Level AA',
      certifiedBy: 'Éditions ClairEPUB',
      certifierCredential: null,
      certifierReport: null,
      exemption: null,
    };

    const once = applyA11yMetadata(archive, a11y);
    const twice = applyA11yMetadata(once, a11y);

    expect(twice.opfWellFormed).toBe(true);
    expect(twice.metadata.title).toBe(archive.metadata.title);
    expect(twice.metadata.language).toEqual(['fr']);
    expect(twice.a11y.accessMode).toEqual(['textual', 'visual']);
    expect(twice.a11y.accessibilityHazard).toEqual(['none']);
    expect(twice.a11y.conformsTo).toBe('EPUB Accessibility 1.1 - WCAG 2.1 Level AA');

    // No duplicate tags on idempotent re-application
    const hazardMatches = twice.opfContent.match(/property="schema:accessibilityHazard"/g) ?? [];
    expect(hazardMatches).toHaveLength(1);

    const report = auditEpub(twice);
    expect(report.issues.some((i) => i.category === 'metadata-schema')).toBe(false);
  });
});
