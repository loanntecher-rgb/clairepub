import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { auditEpub } from '../../src/core/auditor';
import {
  parseEpub,
  parseStrictXml,
  resolveArchivePath,
  resolveRelativePath,
  serializeEpub,
} from '../../src/core/epub-parser';
import {
  applyMechanicalFixes,
  previewMechanicalFixes,
  serializeXmlDocument,
} from '../../src/core/remediator';
import { inspectEpubZipBytes, writeEpubZip } from '../../src/core/zip-io';
import type { EpubFileEntry } from '../../src/types/epub';

/**
 * Minimal valid 1x1 RGB PNG (69 bytes) for lightweight synthetic EPUB images.
 */
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

const TINY_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 16" width="80" height="16">
  <line x1="4" y1="8" x2="76" y2="8" stroke="#1b365d" stroke-width="2"/>
</svg>
`;

interface CorpusFileSpec {
  path: string;
  content: string | Uint8Array;
  mediaType: string;
}

function buildEpubFromEntries(entries: CorpusFileSpec[]): Uint8Array {
  const files = new Map<string, EpubFileEntry>();
  for (const item of entries) {
    const data = typeof item.content === 'string' ? strToU8(item.content) : new Uint8Array(item.content);
    files.set(item.path, {
      path: item.path,
      data,
      size: data.byteLength,
      mediaType: item.mediaType,
      compressionMethod: 8,
      entryIndex: files.size,
      localHeaderOffset: 0,
      extraFieldLength: 0,
    });
  }
  return writeEpubZip(files);
}

function makeContainerXml(opfFullPath: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="${opfFullPath}" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;
}

describe('multi-tool EPUB 3 corpus, robust path resolution, and readable XML diffs', () => {
  /* ========================================================================
   * Profil 1 — Calibre
   * ======================================================================== */
  it('Profil 1 — Calibre: audits, auto-remediates all mechanical errors, and re-imports cleanly', () => {
    const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uuid_id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uuid_id">urn:uuid:calibre-corpus-001</dc:identifier>
    <dc:title>Essai converti par Calibre</dc:title>
    <dc:creator>Autrice Calibre</dc:creator>
    <dc:language>fr</dc:language>
    <meta property="dcterms:modified">2026-12-09T12:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="titlepage" href="titlepage.xhtml" media-type="application/xhtml+xml"/>
    <item id="html1" href="index_split_000.html" media-type="application/xhtml+xml"/>
    <item id="css" href="stylesheet.css" media-type="text/css"/>
    <item id="toc" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav"/>
  </manifest>
  <spine>
    <itemref idref="titlepage"/>
    <itemref idref="html1"/>
  </spine>
</package>
`;

    const titlepage = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <title></title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <section epub:type="titlepage">
    <h1>Essai converti par Calibre</h1>
    <p>Page de titre générée par Calibre.</p>
  </section>
</body>
</html>
`;

    const split000 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <title>   </title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <section epub:type="chapter" id="calibre_pb_0">
    <h1>Chapitre premier — L’atelier</h1>
    <p>Texte converti automatiquement depuis un manuscrit éditorial.</p>
  </section>
</body>
</html>
`;

    const tocXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <title>Table des matières</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table des matières</h1>
    <ol>
      <li><a href="titlepage.xhtml">Couverture et titre</a></li>
      <li><a href="index_split_000.html#calibre_pb_0">Chapitre premier — L’atelier</a></li>
    </ol>
  </nav>
</body>
</html>
`;

    const css = `body { color: #1a1a1a; background-color: #ffffff; font-family: serif; }`;

    const bytes = buildEpubFromEntries([
      { path: 'META-INF/container.xml', content: makeContainerXml('content.opf'), mediaType: 'application/xml' },
      { path: 'content.opf', content: opf, mediaType: 'application/oebps-package+xml' },
      { path: 'titlepage.xhtml', content: titlepage, mediaType: 'application/xhtml+xml' },
      { path: 'index_split_000.html', content: split000, mediaType: 'application/xhtml+xml' },
      { path: 'toc.xhtml', content: tocXhtml, mediaType: 'application/xhtml+xml' },
      { path: 'stylesheet.css', content: css, mediaType: 'text/css' },
    ]);

    const archive = parseEpub(bytes, 'calibre-book.epub');
    expect(archive.opfPath).toBe('content.opf');
    expect(archive.opfDir).toBe('');
    expect(archive.navPath).toBe('toc.xhtml');
    expect(archive.spine).toHaveLength(2);
    expect(archive.stylesheets).toHaveLength(1);

    const beforeAudit = auditEpub(archive);
    expect(beforeAudit.readOnlyMode).toBe(false);
    const beforeRules = new Set(beforeAudit.issues.map((i) => i.ruleId));
    expect(beforeRules.has('lang-opf-declared')).toBe(false);
    expect(beforeRules.has('lang-html-declared')).toBe(true);
    expect(beforeRules.has('doc-title-present')).toBe(true);
    expect(beforeRules.has('aria-epub-type-role')).toBe(true);
    expect(beforeRules.has('nav-landmarks-present')).toBe(true);
    expect(beforeAudit.counts.mechanicalFixable).toBeGreaterThan(0);

    // One-click mechanical remediation
    const fixResult = applyMechanicalFixes(archive);
    const fixedAudit = auditEpub(fixResult.archive);
    expect(fixedAudit.counts.mechanicalFixable).toBe(0);
    expect(fixedAudit.score).toBeGreaterThan(beforeAudit.score);

    const fixedChapter = fixResult.archive.spine.find((d) => d.path === 'index_split_000.html')!;
    expect(fixedChapter.isWellFormedXml).toBe(true);
    expect(fixedChapter.title).toBe('Chapitre premier — L’atelier');
    expect(fixedChapter.content).toContain('lang="fr"');
    expect(fixedChapter.content).toContain('xml:lang="fr"');
    expect(fixedChapter.content).toContain('role="doc-chapter"');

    // Clean re-export & re-import round-trip
    const exportedBytes = serializeEpub(fixResult.archive);
    expect(inspectEpubZipBytes(exportedBytes).isStrictOcfValid).toBe(true);

    const reimported = parseEpub(exportedBytes, 'calibre-book-accessible.epub');
    const reimportedAudit = auditEpub(reimported);
    expect(reimported.opfWellFormed).toBe(true);
    expect(reimported.navWellFormed).toBe(true);
    expect(reimported.spine.every((d) => d.isWellFormedXml)).toBe(true);
    expect(reimportedAudit.counts.mechanicalFixable).toBe(0);
  });

  /* ========================================================================
   * Profil 2 — Word / LibreOffice
   * ======================================================================== */
  it('Profil 2 — Word / LibreOffice: detects table, heading skip, missing alt, low contrast CSS, and preserves table data', () => {
    const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="doc-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="doc-id">urn:uuid:libreoffice-corpus-002</dc:identifier>
    <dc:title>Rapport LibreOffice</dc:title>
    <dc:creator>Service Éditorial</dc:creator>
    <dc:language>fr</dc:language>
    <meta property="dcterms:modified">2026-12-09T12:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="sec1" href="Text/section1.xhtml" media-type="application/xhtml+xml"/>
    <item id="styles" href="Styles/styles.css" media-type="text/css"/>
    <item id="fig1" href="Images/fig1.png" media-type="image/png"/>
  </manifest>
  <spine>
    <itemref idref="sec1"/>
  </spine>
</package>
`;

    const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head>
  <title>Sommaire</title>
</head>
<body>
  <nav epub:type="toc" role="doc-toc" id="toc">
    <h1>Sommaire</h1>
    <ol>
      <li><a href="Text/section1.xhtml">Section 1 — Indicateurs</a></li>
    </ol>
  </nav>
  <nav epub:type="landmarks" role="doc-landmarks" hidden="hidden">
    <h2>Repères</h2>
    <ol>
      <li><a epub:type="bodymatter" href="Text/section1.xhtml">Début</a></li>
    </ol>
  </nav>
</body>
</html>
`;

    const section1 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head>
  <title>Section 1 — Indicateurs</title>
  <link rel="stylesheet" type="text/css" href="../Styles/styles.css"/>
</head>
<body>
  <h1>Section 1 — Indicateurs annuels</h1>
  <p>Exporté depuis LibreOffice Writer.</p>
  <h3>Détail trimestriel</h3>
  <figure>
    <img src="../Images/fig1.png" width="120" height="80"/>
    <figcaption>Évolution des ventes numériques.</figcaption>
  </figure>
  <table>
    <tbody>
      <tr>
        <td>Trimestre</td>
        <td>Titres accessibles</td>
        <td>Taux</td>
      </tr>
      <tr>
        <td>T1 2026</td>
        <td>48</td>
        <td>82 %</td>
      </tr>
      <tr>
        <td>T2 2026</td>
        <td>64</td>
        <td>94 %</td>
      </tr>
    </tbody>
  </table>
</body>
</html>
`;

    const stylesCss = `body { color: #1b1b1b; background-color: #ffffff; }
.caption-muted { color: #b0b0b0; background-color: #ffffff; font-size: 0.9em; }
`;

    const bytes = buildEpubFromEntries([
      { path: 'META-INF/container.xml', content: makeContainerXml('EPUB/package.opf'), mediaType: 'application/xml' },
      { path: 'EPUB/package.opf', content: opf, mediaType: 'application/oebps-package+xml' },
      { path: 'EPUB/nav.xhtml', content: nav, mediaType: 'application/xhtml+xml' },
      { path: 'EPUB/Text/section1.xhtml', content: section1, mediaType: 'application/xhtml+xml' },
      { path: 'EPUB/Styles/styles.css', content: stylesCss, mediaType: 'text/css' },
      { path: 'EPUB/Images/fig1.png', content: TINY_PNG, mediaType: 'image/png' },
    ]);

    const archive = parseEpub(bytes, 'libreoffice-report.epub');
    expect(archive.opfPath).toBe('EPUB/package.opf');
    expect(archive.opfDir).toBe('EPUB/');
    expect(archive.stylesheets.map((s) => s.path)).toContain('EPUB/Styles/styles.css');
    expect(archive.images).toHaveLength(1);
    expect(archive.images[0]?.resolvedPath).toBe('EPUB/Images/fig1.png');
    expect(archive.images[0]?.data).not.toBeNull();

    const beforeAudit = auditEpub(archive);
    const beforeRules = new Set(beforeAudit.issues.map((i) => i.ruleId));
    expect(beforeRules.has('table-headers-scope')).toBe(true);
    expect(beforeRules.has('headings-hierarchy')).toBe(true);
    expect(beforeRules.has('img-alt-missing')).toBe(true);
    expect(beforeRules.has('css-color-contrast')).toBe(true);

    // Apply mechanical fixes (table headers + heading level normalization)
    const fixResult = applyMechanicalFixes(archive);
    expect(fixResult.appliedFixIds).toContain('fix-table-headers');
    expect(fixResult.appliedFixIds).toContain('fix-heading-levels');

    const afterAudit = auditEpub(fixResult.archive);
    expect(afterAudit.counts.mechanicalFixable).toBe(0);
    expect(afterAudit.issues.some((i) => i.ruleId === 'table-headers-scope')).toBe(false);
    expect(afterAudit.issues.some((i) => i.ruleId === 'headings-hierarchy')).toBe(false);
    // Editorial / design checks remain honestly flagged (not silently masked)
    expect(afterAudit.issues.some((i) => i.ruleId === 'img-alt-missing')).toBe(true);
    expect(afterAudit.issues.some((i) => i.ruleId === 'css-color-contrast')).toBe(true);

    // Verify table structure & data preservation
    const fixedDoc = fixResult.archive.spine[0]!;
    expect(fixedDoc.isWellFormedXml).toBe(true);
    const parsedFixed = parseStrictXml(fixedDoc.content, 'application/xhtml+xml');
    expect(parsedFixed.isWellFormed).toBe(true);
    const ths = Array.from(parsedFixed.doc.getElementsByTagNameNS('*', 'th'));
    const tds = Array.from(parsedFixed.doc.getElementsByTagNameNS('*', 'td'));
    expect(ths).toHaveLength(3);
    expect(ths.map((el) => el.textContent?.trim())).toEqual(['Trimestre', 'Titres accessibles', 'Taux']);
    expect(ths.every((el) => el.getAttribute('scope') === 'col')).toBe(true);
    expect(tds).toHaveLength(6);
    expect(tds.map((el) => el.textContent?.trim())).toEqual([
      'T1 2026',
      '48',
      '82 %',
      'T2 2026',
      '64',
      '94 %',
    ]);
    expect(fixedDoc.content).toContain('<h2>Détail trimestriel</h2>');
  });

  /* ========================================================================
   * Profil 3 — InDesign
   * ======================================================================== */
  it('Profil 3 — InDesign: resolves %20 paths and ../Styles CSS, preserves xmlns:epub, and adds doc-footnote / doc-pagebreak roles', () => {
    const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="indesign-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="indesign-id">urn:uuid:indesign-corpus-003</dc:identifier>
    <dc:title>Maquette InDesign</dc:title>
    <dc:creator>Studio PAO</dc:creator>
    <dc:language>fr</dc:language>
    <meta property="dcterms:modified">2026-12-09T12:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="Text/Chapitre%201.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="Styles/idGeneratedStyles.css" media-type="text/css"/>
    <item id="img1" href="Images/Schema%201.png" media-type="image/png"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>
`;

    const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head>
  <title>Table des matières</title>
  <link rel="stylesheet" type="text/css" href="Styles/idGeneratedStyles.css"/>
</head>
<body>
  <nav epub:type="toc" role="doc-toc" id="toc">
    <h1>Table des matières</h1>
    <ol>
      <li><a href="Text/Chapitre%201.xhtml#ch1">Chapitre 1 — Composition PAO</a></li>
    </ol>
  </nav>
</body>
</html>
`;

    const chapter1 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head>
  <title>Chapitre 1 — Composition PAO</title>
  <link rel="stylesheet" type="text/css" href="../Styles/idGeneratedStyles.css"/>
</head>
<body>
  <section epub:type="chapter" id="ch1">
    <span id="page14" epub:type="pagebreak" title="14"/>
    <h1>Chapitre 1 — Composition PAO</h1>
    <p>Schéma exporté depuis Adobe InDesign avec espace encodé dans les noms de fichiers<a epub:type="noteref" href="#fn-1">1</a>.</p>
    <figure>
      <img src="../Images/Schema%201.png?v=1#top" alt="Diagramme du flux éditorial InDesign vers EPUB 3" width="300" height="180"/>
      <figcaption>Flux de production PAO.</figcaption>
    </figure>
    <aside epub:type="footnote" id="fn-1">
      <p>Note 1 : balisage natif InDesign sans attribut role DPUB-ARIA.</p>
    </aside>
  </section>
</body>
</html>
`;

    const idCss = `body { color: #141414; background-color: #ffffff; }
p.Basic-Paragraph { margin: 0 0 0.8em 0; }
`;

    const bytes = buildEpubFromEntries([
      { path: 'META-INF/container.xml', content: makeContainerXml('OEBPS/content.opf'), mediaType: 'application/xml' },
      { path: 'OEBPS/content.opf', content: opf, mediaType: 'application/oebps-package+xml' },
      { path: 'OEBPS/nav.xhtml', content: nav, mediaType: 'application/xhtml+xml' },
      // Real ZIP archive stores decoded spaces while OPF/XHTML encode them as %20
      { path: 'OEBPS/Text/Chapitre 1.xhtml', content: chapter1, mediaType: 'application/xhtml+xml' },
      { path: 'OEBPS/Styles/idGeneratedStyles.css', content: idCss, mediaType: 'text/css' },
      { path: 'OEBPS/Images/Schema 1.png', content: TINY_PNG, mediaType: 'image/png' },
    ]);

    const archive = parseEpub(bytes, 'indesign-export.epub');
    expect(archive.spine).toHaveLength(1);
    expect(archive.spine[0]?.path).toBe('OEBPS/Text/Chapitre 1.xhtml');
    expect(archive.spine[0]?.isWellFormedXml).toBe(true);

    // Parser resolves %20 image & ../Styles/idGeneratedStyles.css
    expect(archive.images).toHaveLength(1);
    expect(archive.images[0]?.resolvedPath).toBe('OEBPS/Images/Schema 1.png');
    expect(archive.images[0]?.data).not.toBeNull();
    expect(archive.images[0]?.byteSize).toBe(TINY_PNG.byteLength);
    expect(archive.stylesheets.map((s) => s.path)).toContain('OEBPS/Styles/idGeneratedStyles.css');

    // Audit detects missing DPUB-ARIA roles (chapter, footnote, pagebreak)
    const beforeAudit = auditEpub(archive);
    const ariaIssues = beforeAudit.issues.filter((i) => i.ruleId === 'aria-epub-type-role');
    expect(ariaIssues).toHaveLength(3);

    // Remediate mechanically
    const fixResult = applyMechanicalFixes(archive);
    const fixedChapter = fixResult.archive.spine[0]!;
    expect(fixedChapter.isWellFormedXml).toBe(true);
    expect(fixedChapter.content).toContain('xmlns="http://www.w3.org/1999/xhtml"');
    expect(fixedChapter.content).toContain('xmlns:epub="http://www.idpf.org/2007/ops"');
    expect(fixedChapter.content).toContain('role="doc-chapter"');
    expect(fixedChapter.content).toContain('role="doc-footnote"');
    expect(fixedChapter.content).toContain('role="doc-pagebreak"');
    // Paths intact (not broken by serialization)
    expect(fixedChapter.content).toContain('src="../Images/Schema%201.png?v=1#top"');
    expect(fixedChapter.content).toContain('href="../Styles/idGeneratedStyles.css"');

    // Landmarks added in nav.xhtml use properly encoded relative href
    expect(fixResult.archive.navWellFormed).toBe(true);
    expect(fixResult.archive.navContent).toContain('href="Text/Chapitre%201.xhtml"');

    // Re-serialize & re-parse: 0 mechanical errors and image still resolves
    const repacked = serializeEpub(fixResult.archive);
    const reparsed = parseEpub(repacked, 'indesign-accessible.epub');
    expect(reparsed.images[0]?.resolvedPath).toBe('OEBPS/Images/Schema 1.png');
    expect(reparsed.images[0]?.byteSize).toBe(TINY_PNG.byteLength);
    expect(auditEpub(reparsed).counts.mechanicalFixable).toBe(0);
  });

  /* ========================================================================
   * Profil 4 — EPUB 2.0 classique
   * ======================================================================== */
  it('Profil 4 — EPUB 2.0 classique: enforces readOnlyMode, blocks remediation, and performs zero mutation', () => {
    const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:identifier id="BookId">urn:isbn:9782000000001</dc:identifier>
    <dc:title>Roman EPUB 2 Classique</dc:title>
    <dc:creator>Auteur Classique</dc:creator>
    <dc:language>fr</dc:language>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="ch1" href="Text/chap1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="ch1"/>
  </spine>
</package>
`;

    const tocNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="urn:isbn:9782000000001"/>
  </head>
  <docTitle><text>Roman EPUB 2 Classique</text></docTitle>
  <navMap>
    <navPoint id="np1" playOrder="1">
      <navLabel><text>Chapitre 1</text></navLabel>
      <content src="Text/chap1.xhtml"/>
    </navPoint>
  </navMap>
</ncx>
`;

    const ch1 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <title></title>
</head>
<body>
  <h1>Chapitre 1</h1>
  <h3>Sous-titre sauté</h3>
  <p>Texte ancien format EPUB 2.0 sans nav.xhtml.</p>
</body>
</html>
`;

    const bytes = buildEpubFromEntries([
      { path: 'META-INF/container.xml', content: makeContainerXml('OPS/content.opf'), mediaType: 'application/xml' },
      { path: 'OPS/content.opf', content: opf, mediaType: 'application/oebps-package+xml' },
      { path: 'OPS/toc.ncx', content: tocNcx, mediaType: 'application/x-dtbncx+xml' },
      { path: 'OPS/Text/chap1.xhtml', content: ch1, mediaType: 'application/xhtml+xml' },
    ]);

    const archive = parseEpub(bytes, 'legacy-epub2.epub');
    expect(archive.version).toBe('2.0');
    expect(archive.isEpub3).toBe(false);
    expect(archive.navPath).toBeNull();
    expect(archive.opfDir).toBe('OPS/');

    const report = auditEpub(archive);
    expect(report.readOnlyMode).toBe(true);
    expect(report.readOnlyReasons.length).toBeGreaterThanOrEqual(1);
    expect(report.counts.mechanicalFixable).toBe(0);
    expect(report.issues.some((i) => i.ruleId === 'ocf-epub-version')).toBe(true);

    const preview = previewMechanicalFixes(archive);
    expect(preview.canRemediate).toBe(false);
    expect(preview.blockedReason?.fr).toContain('EPUB 2.0');
    expect(preview.changes).toHaveLength(0);

    const result = applyMechanicalFixes(archive);
    expect(result.appliedChanges).toHaveLength(0);
    expect(result.appliedFixIds).toHaveLength(0);
    expect(result.archive.spine[0]?.content).toBe(archive.spine[0]?.content);
    expect(result.archive.opfContent).toBe(archive.opfContent);
  });

  /* ========================================================================
   * Profil 5 — EPUB 3 Fixed-Layout (FXL)
   * ======================================================================== */
  it('Profil 5 — EPUB 3 Fixed-Layout (FXL): detects pre-paginated layout, enforces readOnlyMode, and blocks fixes honestly', () => {
    const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="fxl-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="fxl-id">urn:uuid:fxl-corpus-005</dc:identifier>
    <dc:title>Album Illustré FXL</dc:title>
    <dc:creator>Illustratrice</dc:creator>
    <dc:language>fr</dc:language>
    <meta property="dcterms:modified">2026-12-09T12:00:00Z</meta>
    <meta property="rendition:layout">pre-paginated</meta>
    <meta property="rendition:orientation">landscape</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="p1" href="page1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="p1"/>
  </spine>
</package>
`;

    const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Planche</title></head>
<body>
  <nav epub:type="toc"><ol><li><a href="page1.xhtml">Planche 1</a></li></ol></nav>
</body>
</html>
`;

    const page1 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta name="viewport" content="width=1200, height=900"/>
  <title></title>
</head>
<body>
  <h1>Planche 1</h1>
</body>
</html>
`;

    const bytes = buildEpubFromEntries([
      { path: 'META-INF/container.xml', content: makeContainerXml('OEBPS/content.opf'), mediaType: 'application/xml' },
      { path: 'OEBPS/content.opf', content: opf, mediaType: 'application/oebps-package+xml' },
      { path: 'OEBPS/nav.xhtml', content: nav, mediaType: 'application/xhtml+xml' },
      { path: 'OEBPS/page1.xhtml', content: page1, mediaType: 'application/xhtml+xml' },
    ]);

    const archive = parseEpub(bytes, 'album-fxl.epub');
    expect(archive.isEpub3).toBe(true);
    expect(archive.layout).toBe('pre-paginated');

    const report = auditEpub(archive);
    expect(report.readOnlyMode).toBe(true);
    expect(report.counts.mechanicalFixable).toBe(0);
    expect(report.issues.some((i) => i.ruleId === 'ocf-fixed-layout')).toBe(true);

    const preview = previewMechanicalFixes(archive);
    expect(preview.canRemediate).toBe(false);
    expect(preview.blockedReason?.fr).toContain('Fixed-Layout');
    expect(preview.changes).toHaveLength(0);

    const result = applyMechanicalFixes(archive);
    expect(result.appliedChanges).toHaveLength(0);
    expect(result.archive.spine[0]?.content).toBe(archive.spine[0]?.content);
  });

  /* ========================================================================
   * Profil 6 — EPUB 3 exemplaire (100/100, 0 error, 0 warning, 0 false positive)
   * ======================================================================== */
  it('Profil 6 — EPUB 3 exemplaire: achieves 100/100 with 0 errors, 0 warnings, and 0 false positives', () => {
    const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.3" unique-identifier="pub-id" xml:lang="fr">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">urn:uuid:exemplary-corpus-006</dc:identifier>
    <dc:title>Manuel Exemplaire Accessible</dc:title>
    <dc:creator>Éditions Exemplaires</dc:creator>
    <dc:language>fr</dc:language>
    <dc:publisher>Éditions Exemplaires</dc:publisher>
    <meta property="dcterms:modified">2026-12-09T12:00:00Z</meta>
    <meta property="schema:accessMode">textual</meta>
    <meta property="schema:accessMode">visual</meta>
    <meta property="schema:accessModeSufficient">textual</meta>
    <meta property="schema:accessibilityFeature">structuralNavigation</meta>
    <meta property="schema:accessibilityFeature">tableOfContents</meta>
    <meta property="schema:accessibilityFeature">alternativeText</meta>
    <meta property="schema:accessibilityFeature">printPageNumbers</meta>
    <meta property="schema:accessibilityFeature">readingOrder</meta>
    <meta property="schema:accessibilityFeature">displayTransformability</meta>
    <meta property="schema:accessibilityHazard">none</meta>
    <meta property="schema:accessibilitySummary">Cet ouvrage EPUB 3.3 respecte intégralement WCAG 2.1 AA, inclut des textes alternatifs descriptifs, des tableaux structurés, des repères et une liste des pages imprimées.</meta>
    <meta property="dcterms:conformsTo">EPUB Accessibility 1.1 - WCAG 2.1 Level AA</meta>
    <meta property="a11y:certifiedBy">Éditions Exemplaires</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="Text/chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="Styles/main.css" media-type="text/css"/>
    <item id="img-diagram" href="Images/diagram.png" media-type="image/png"/>
    <item id="img-ornament" href="Images/ornament.svg" media-type="image/svg+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>
`;

    const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head>
  <meta charset="utf-8"/>
  <title>Navigation</title>
  <link rel="stylesheet" type="text/css" href="Styles/main.css"/>
</head>
<body>
  <nav epub:type="toc" role="doc-toc" id="toc">
    <h1>Table des matières</h1>
    <ol>
      <li><a href="Text/chapter1.xhtml">Chapitre 1 — Principes d’accessibilité</a></li>
    </ol>
  </nav>
  <nav epub:type="landmarks" role="doc-landmarks" hidden="hidden">
    <h2>Repères</h2>
    <ol>
      <li><a epub:type="toc" href="#toc">Table des matières</a></li>
      <li><a epub:type="bodymatter" href="Text/chapter1.xhtml">Début du contenu</a></li>
    </ol>
  </nav>
  <nav epub:type="page-list" role="doc-pagelist" hidden="hidden">
    <h2>Liste des pages</h2>
    <ol>
      <li><a href="Text/chapter1.xhtml#page-1">1</a></li>
    </ol>
  </nav>
</body>
</html>
`;

    const chapter1 = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head>
  <meta charset="utf-8"/>
  <title>Chapitre 1 — Principes d’accessibilité</title>
  <link rel="stylesheet" type="text/css" href="../Styles/main.css"/>
</head>
<body>
  <section epub:type="chapter" role="doc-chapter" id="chap-1">
    <span id="page-1" epub:type="pagebreak" role="doc-pagebreak" aria-label="Page 1"/>
    <h1>Chapitre 1 — Principes d’accessibilité</h1>
    <p>Un livre numérique nativement accessible garantit la lecture vocale, le zoom fluide et la navigation structurée.</p>

    <h2>Illustration informative et ornement décoratif</h2>
    <figure>
      <img src="../Images/diagram.png" alt="Schéma synthétique des quatre principes WCAG : perceptible, utilisable, compréhensible et robuste." width="320" height="160"/>
      <figcaption>Les quatre principes WCAG 2.1.</figcaption>
    </figure>
    <p class="divider"><img src="../Images/ornament.svg" alt="" role="presentation" width="80" height="16"/></p>

    <h2>Tableau de synthèse</h2>
    <table>
      <thead>
        <tr>
          <th scope="col">Principe</th>
          <th scope="col">Critère clé</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Perceptible</td>
          <td>Textes alternatifs et contrastes ≥ 4,5:1</td>
        </tr>
        <tr>
          <td>Utilisable</td>
          <td>Navigation par titres, repères et liste des pages</td>
        </tr>
      </tbody>
    </table>

    <p>Consulter la <a href="https://www.w3.org/TR/epub-a11y-11/">recommandation W3C EPUB Accessibility 1.1</a> pour les détails normatifs.</p>
  </section>
</body>
</html>
`;

    // AAA contrast (>= 7:1): #111111 on #ffffff = 18.88:1, #0b2545 on #ffffff = 15.17:1
    const mainCss = `body {
  color: #111111;
  background-color: #ffffff;
  line-height: 1.6;
}
h1, h2 {
  color: #0b2545;
  background-color: #ffffff;
}
`;

    const bytes = buildEpubFromEntries([
      { path: 'META-INF/container.xml', content: makeContainerXml('OPS/content.opf'), mediaType: 'application/xml' },
      { path: 'OPS/content.opf', content: opf, mediaType: 'application/oebps-package+xml' },
      { path: 'OPS/nav.xhtml', content: nav, mediaType: 'application/xhtml+xml' },
      { path: 'OPS/Text/chapter1.xhtml', content: chapter1, mediaType: 'application/xhtml+xml' },
      { path: 'OPS/Styles/main.css', content: mainCss, mediaType: 'text/css' },
      { path: 'OPS/Images/diagram.png', content: TINY_PNG, mediaType: 'image/png' },
      { path: 'OPS/Images/ornament.svg', content: TINY_SVG, mediaType: 'image/svg+xml' },
    ]);

    const archive = parseEpub(bytes, 'exemplary-epub3.epub');
    const report = auditEpub(archive);

    expect(archive.ocf.isStrictOcfValid).toBe(true);
    expect(archive.version).toBe('3.3');
    expect(archive.images).toHaveLength(2);
    expect(archive.images.every((img) => img.data !== null)).toBe(true);
    expect(report.readOnlyMode).toBe(false);
    expect(report.score).toBe(100);
    expect(report.passedRules).toBe(22);
    expect(report.counts.errors).toBe(0);
    expect(report.counts.warnings).toBe(0);
    expect(report.counts.infos).toBe(0);
    expect(report.counts.mechanicalFixable).toBe(0);
    expect(report.issues).toHaveLength(0);
    expect(report.sobriety.ecoGrade).toBe('A');
  });

  /* ========================================================================
   * Path resolution hardening (encoded, raw fallback, malformed %, queries/fragments)
   * ======================================================================== */
  it('resolves encoded, unencoded, malformed-percent, relative, fragment, and query EPUB paths safely', () => {
    expect(resolveRelativePath('OEBPS/Text/', '../Images/Schema%201.png')).toBe('OEBPS/Images/Schema 1.png');
    expect(resolveRelativePath('OEBPS/Text/', '../Styles/main.css?v=2#section')).toBe('OEBPS/Styles/main.css');
    expect(resolveRelativePath('OPS/Text/', '../Images/100%bad%zz.png')).toBe('OPS/Images/100%bad%zz.png');
    expect(resolveRelativePath('', 'Text/Chapitre%201.xhtml#p1')).toBe('Text/Chapitre 1.xhtml');
    expect(resolveRelativePath('EPUB/', '#only-fragment')).toBe('');

    const fileMap = new Map<string, EpubFileEntry>();
    const put = (path: string): void => {
      fileMap.set(path, {
        path,
        data: new Uint8Array([1, 2, 3]),
        size: 3,
        compressionMethod: 8,
        entryIndex: fileMap.size,
        localHeaderOffset: 0,
        extraFieldLength: 0,
      });
    };

    put('OEBPS/Images/figure A.png');
    put('OEBPS/Images/literal%20B.png');
    put('OEBPS/Images/100%raw.png');
    put('Styles/main.css');

    // Encoded href -> decoded ZIP entry
    expect(resolveArchivePath(fileMap, 'OEBPS/Text/', '../Images/figure%20A.png#zoom=1')).toBe(
      'OEBPS/Images/figure A.png',
    );
    // Encoded href -> literal %20 ZIP entry fallback
    expect(resolveArchivePath(fileMap, 'OEBPS/Text/', '../Images/literal%20B.png')).toBe(
      'OEBPS/Images/literal%20B.png',
    );
    // Unencoded href -> literal %20 ZIP entry via decoded index fallback
    expect(resolveArchivePath(fileMap, 'OEBPS/Text/', '../Images/literal B.png')).toBe(
      'OEBPS/Images/literal%20B.png',
    );
    // Malformed % sequence -> try/catch safe raw fallback
    expect(resolveArchivePath(fileMap, 'OEBPS/Text/', '../Images/100%raw.png?cache=1')).toBe(
      'OEBPS/Images/100%raw.png',
    );
    // Root-level OPF relative path
    expect(resolveArchivePath(fileMap, 'Text/', '../Styles/main.css')).toBe('Styles/main.css');
  });

  /* ========================================================================
   * Readable XML serialization in diffs (newlines after <?xml?> & <!DOCTYPE>)
   * ======================================================================== */
  it('serializes XML/XHTML with clean newlines after <?xml?> and <!DOCTYPE> and zero noisy prolog diff lines', () => {
    const source = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head>
  <title>Chapitre test</title>
</head>
<body>
  <section epub:type="chapter" role="doc-chapter">
    <h1>Titre principal</h1>
    <h3>Sous-titre sauté</h3>
    <p>Paragraphe de test.</p>
  </section>
</body>
</html>
`;

    const parsed = parseStrictXml(source, 'application/xhtml+xml');
    expect(parsed.isWellFormed).toBe(true);

    const serialized = serializeXmlDocument(parsed.doc, source);
    const lines = serialized.split('\n');
    expect(lines[0]).toBe('<?xml version="1.0" encoding="UTF-8"?>');
    expect(lines[1]).toBe('<!DOCTYPE html>');
    expect(lines[2]).toContain('<html ');
    expect(lines[2]).toContain('xmlns="http://www.w3.org/1999/xhtml"');
    expect(lines[2]).toContain('xmlns:epub="http://www.idpf.org/2007/ops"');
    expect(parseStrictXml(serialized, 'application/xhtml+xml').isWellFormed).toBe(true);

    // Also verify preview diff for a body-only fix (fix-heading-levels) has ZERO prolog diff noise
    const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:diff-test</dc:identifier>
    <dc:title>Test Diff</dc:title>
    <dc:language>fr</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="ch1"/></spine>
</package>
`;
    const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head><title>Nav</title></head>
<body>
  <nav epub:type="toc" role="doc-toc"><ol><li><a href="ch1.xhtml">Ch 1</a></li></ol></nav>
  <nav epub:type="landmarks" role="doc-landmarks"><ol><li><a epub:type="bodymatter" href="ch1.xhtml">Start</a></li></ol></nav>
</body>
</html>
`;

    const archive = parseEpub(
      buildEpubFromEntries([
        { path: 'META-INF/container.xml', content: makeContainerXml('OEBPS/content.opf'), mediaType: 'application/xml' },
        { path: 'OEBPS/content.opf', content: opf, mediaType: 'application/oebps-package+xml' },
        { path: 'OEBPS/nav.xhtml', content: nav, mediaType: 'application/xhtml+xml' },
        { path: 'OEBPS/ch1.xhtml', content: source, mediaType: 'application/xhtml+xml' },
      ]),
      'diff-test.epub',
    );

    const preview = previewMechanicalFixes(archive);
    const headingChange = preview.changes.find((c) => c.fixId === 'fix-heading-levels');
    expect(headingChange).toBeDefined();
    const changedLines = headingChange!.diffLines.filter((l) => l.type !== 'context');
    // Prolog lines (<?xml?>, <!DOCTYPE html>, <html ...>) must NOT appear as removed/added noise
    expect(changedLines.some((l) => l.text.includes('<?xml'))).toBe(false);
    expect(changedLines.some((l) => l.text.includes('<!DOCTYPE'))).toBe(false);
    expect(changedLines.some((l) => l.text.includes('<html'))).toBe(false);
    expect(changedLines.some((l) => l.type === 'removed' && l.text.includes('<h3>'))).toBe(true);
    expect(changedLines.some((l) => l.type === 'added' && l.text.includes('<h2>'))).toBe(true);
  });
});
