import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { auditEpub, AUDIT_RULES } from '../../src/core/auditor';
import { parseEpub } from '../../src/core/epub-parser';
import { createDemoEpubBytes } from '../../src/core/sample-epub';
import { EPUB_MIMETYPE_VALUE, writeEpubZip } from '../../src/core/zip-io';
import type { EpubFileEntry } from '../../src/types/epub';

function buildCustomEpub(overrides: {
  version?: string;
  fixedLayout?: boolean;
  malformedChapter?: boolean;
  fullyCompliant?: boolean;
  badOcf?: boolean;
}): Uint8Array {
  const version = overrides.version ?? '3.0';
  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

  const layoutMeta = overrides.fixedLayout
    ? '<meta property="rendition:layout">pre-paginated</meta>'
    : '';

  const a11yMeta = overrides.fullyCompliant
    ? `
    <meta property="schema:accessMode">textual</meta>
    <meta property="schema:accessModeSufficient">textual</meta>
    <meta property="schema:accessibilityFeature">structuralNavigation</meta>
    <meta property="schema:accessibilityFeature">tableOfContents</meta>
    <meta property="schema:accessibilityHazard">none</meta>
    <meta property="schema:accessibilitySummary">Ouvrage entièrement accessible et conforme WCAG 2.1 AA.</meta>
    <meta property="dcterms:conformsTo">EPUB Accessibility 1.1 - WCAG 2.1 Level AA</meta>`
    : '';

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="${version}" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:test-001</dc:identifier>
    <dc:title>Test Book</dc:title>
    <dc:language>fr</dc:language>
    <meta property="dcterms:modified">2026-12-09T12:00:00Z</meta>
    ${layoutMeta}
    ${a11yMeta}
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>`;

  const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head><title>Navigation</title></head>
<body>
  <nav epub:type="toc" role="doc-toc" id="toc">
    <h1>Table des matières</h1>
    <ol><li><a href="ch1.xhtml">Chapitre 1</a></li></ol>
  </nav>
  <nav epub:type="landmarks" role="doc-landmarks" hidden="hidden">
    <h2>Repères</h2>
    <ol><li><a epub:type="bodymatter" href="ch1.xhtml">Début</a></li></ol>
  </nav>
</body>
</html>`;

  const chapter = overrides.malformedChapter
    ? `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body><p>Unclosed tag</body></html>`
    : `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head><title>Chapitre 1</title></head>
<body>
  <section epub:type="chapter" role="doc-chapter">
    <h1>Chapitre 1</h1>
    <h2>Sous-section</h2>
    <p>Contenu éditorial accessible avec <a href="https://example.org/spec">la spécification W3C complète</a>.</p>
    <table>
      <thead><tr><th scope="col">Critère</th><th scope="col">Statut</th></tr></thead>
      <tbody><tr><td>WCAG AA</td><td>Validé</td></tr></tbody>
    </table>
  </section>
</body>
</html>`;

  const css = `body { color: #111111; background-color: #ffffff; }`;

  if (overrides.badOcf) {
    return zipSync({
      'META-INF/container.xml': [strToU8(containerXml), { level: 6 }],
      mimetype: [strToU8(EPUB_MIMETYPE_VALUE), { level: 6 }],
      'OEBPS/content.opf': [strToU8(opf), { level: 6 }],
      'OEBPS/nav.xhtml': [strToU8(nav), { level: 6 }],
      'OEBPS/ch1.xhtml': [strToU8(chapter), { level: 6 }],
      'OEBPS/style.css': [strToU8(css), { level: 6 }],
    });
  }

  const files = new Map<string, EpubFileEntry>();
  const put = (path: string, text: string, mediaType: string): void => {
    const data = strToU8(text);
    files.set(path, {
      path,
      data,
      size: data.byteLength,
      mediaType,
      compressionMethod: 8,
      entryIndex: files.size,
      localHeaderOffset: 0,
      extraFieldLength: 0,
    });
  };
  put('META-INF/container.xml', containerXml, 'application/xml');
  put('OEBPS/content.opf', opf, 'application/oebps-package+xml');
  put('OEBPS/nav.xhtml', nav, 'application/xhtml+xml');
  put('OEBPS/ch1.xhtml', chapter, 'application/xhtml+xml');
  put('OEBPS/style.css', css, 'text/css');
  return writeEpubZip(files);
}

describe('auditor (22 deterministic rules, EPUB 2 / FXL detection, demo book)', () => {
  it('defines exactly 22 deterministic rules across 6 categories', () => {
    expect(AUDIT_RULES).toHaveLength(22);
    const countsByCat = AUDIT_RULES.reduce<Record<string, number>>((acc, rule) => {
      acc[rule.category] = (acc[rule.category] ?? 0) + 1;
      return acc;
    }, {});
    expect(countsByCat).toEqual({
      ocf: 4,
      'language-headings': 4,
      'navigation-aria': 4,
      'media-tables-links': 4,
      'metadata-schema': 4,
      'contrast-sobriety': 2,
    });
  });

  it('audits the built-in demo EPUB and flags all expected real anomalies', () => {
    const demoBytes = createDemoEpubBytes();
    const archive = parseEpub(demoBytes, 'demo-clairepub.epub', { isDemoBook: true });
    const report = auditEpub(archive);

    expect(archive.ocf.isStrictOcfValid).toBe(true);
    expect(archive.isEpub3).toBe(true);
    expect(archive.layout).toBe('reflowable');
    expect(report.totalRules).toBe(22);
    expect(report.readOnlyMode).toBe(false);
    expect(report.manualChecksRequired.length).toBeGreaterThanOrEqual(4);

    const triggeredRules = new Set(report.issues.map((i) => i.ruleId));
    expect(triggeredRules.has('lang-html-declared')).toBe(true);
    expect(triggeredRules.has('doc-title-present')).toBe(true);
    expect(triggeredRules.has('aria-epub-type-role')).toBe(true);
    expect(triggeredRules.has('headings-hierarchy')).toBe(true);
    expect(triggeredRules.has('nav-landmarks-present')).toBe(true);
    expect(triggeredRules.has('table-headers-scope')).toBe(true);
    expect(triggeredRules.has('img-alt-missing')).toBe(true);
    expect(triggeredRules.has('img-alt-suspect')).toBe(true);
    expect(triggeredRules.has('links-meaningful-text')).toBe(true);
    expect(triggeredRules.has('css-color-contrast')).toBe(true);
    expect(triggeredRules.has('meta-access-mode')).toBe(true);
    expect(triggeredRules.has('meta-accessibility-feature')).toBe(true);
    expect(triggeredRules.has('meta-accessibility-hazard')).toBe(true);
    expect(triggeredRules.has('meta-summary-conforms')).toBe(true);
    expect(triggeredRules.has('sobriety-asset-weight')).toBe(true);

    // Verify demo book extracts all 4 images with surrounding text context
    expect(archive.images).toHaveLength(4);
    expect(report.sobriety.heavyImages).toHaveLength(1);
    expect(report.sobriety.heavyImages[0]?.byteSize).toBeGreaterThan(500 * 1024);
    expect(report.counts.mechanicalFixable).toBeGreaterThan(0);
    expect(report.score).toBeLessThan(70);
  });

  it('detects EPUB 2 and switches honestly to read-only mode', () => {
    const epub2Bytes = buildCustomEpub({ version: '2.0' });
    const archive = parseEpub(epub2Bytes, 'legacy.epub');
    const report = auditEpub(archive);

    expect(archive.version).toBe('2.0');
    expect(archive.isEpub3).toBe(false);
    expect(report.readOnlyMode).toBe(true);
    expect(report.readOnlyReasons.length).toBeGreaterThanOrEqual(1);
    expect(report.counts.mechanicalFixable).toBe(0);
    expect(report.issues.some((i) => i.ruleId === 'ocf-epub-version')).toBe(true);
  });

  it('detects Fixed-Layout (rendition:layout=pre-paginated) and enforces read-only mode', () => {
    const fxlBytes = buildCustomEpub({ fixedLayout: true });
    const archive = parseEpub(fxlBytes, 'comics.epub');
    const report = auditEpub(archive);

    expect(archive.layout).toBe('pre-paginated');
    expect(report.readOnlyMode).toBe(true);
    expect(report.counts.mechanicalFixable).toBe(0);
    expect(report.issues.some((i) => i.ruleId === 'ocf-fixed-layout')).toBe(true);
  });

  it('detects malformed XML in strict XHTML mode and broken OCF mimetype', () => {
    const malformedArchive = parseEpub(buildCustomEpub({ malformedChapter: true }), 'broken.epub');
    const malformedReport = auditEpub(malformedArchive);
    expect(malformedArchive.spine[0]?.isWellFormedXml).toBe(false);
    expect(malformedReport.issues.some((i) => i.ruleId === 'ocf-xml-wellformed')).toBe(true);

    const badOcfArchive = parseEpub(buildCustomEpub({ badOcf: true, fullyCompliant: true }), 'bad-ocf.epub');
    const badOcfReport = auditEpub(badOcfArchive);
    expect(badOcfArchive.ocf.isStrictOcfValid).toBe(false);
    expect(badOcfReport.issues.some((i) => i.ruleId === 'ocf-mimetype' && i.fixableBy === 'fix-ocf-mimetype')).toBe(true);
  });

  it('scores 100/100 on a fully compliant reflowable EPUB 3', () => {
    const cleanArchive = parseEpub(buildCustomEpub({ fullyCompliant: true }), 'clean.epub');
    const report = auditEpub(cleanArchive);

    expect(report.counts.errors).toBe(0);
    expect(report.counts.warnings).toBe(0);
    expect(report.score).toBe(100);
  });
});
