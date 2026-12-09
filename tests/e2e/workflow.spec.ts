import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { strToU8, unzipSync, zipSync } from 'fflate';

function parseScore(text: string): number {
  const match = text.match(/(\d+)\s*\/\s*100/);
  if (!match) {
    throw new Error(`Could not extract score from: ${text}`);
  }
  return Number.parseInt(match[1]!, 10);
}

function buildSyntheticEpub(opts: {
  title: string;
  version: '2.0' | '3.0';
  fixedLayout?: boolean;
}): Uint8Array {
  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

  const layoutMeta = opts.fixedLayout
    ? '<meta property="rendition:layout">pre-paginated</meta>'
    : '';

  const navManifestItem =
    opts.version === '3.0'
      ? '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
      : '';

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="${opts.version}" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:clairepub-e2e-${opts.version}-${opts.fixedLayout ? 'fxl' : 'reflow'}</dc:identifier>
    <dc:title>${opts.title}</dc:title>
    <dc:language>fr</dc:language>
    ${opts.version === '3.0' ? '<meta property="dcterms:modified">2026-12-09T12:00:00Z</meta>' : ''}
    ${layoutMeta}
  </metadata>
  <manifest>
    ${navManifestItem}
    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
  </spine>
</package>`;

  const nav = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="fr" xml:lang="fr">
<head><title>Sommaire</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Sommaire</h1>
    <ol><li><a href="chapter1.xhtml">Chapitre 1</a></li></ol>
  </nav>
</body>
</html>`;

  const chapter = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title></title></head>
<body>
  <section epub:type="chapter">
    <h1>Chapitre 1</h1>
    <p>Texte éditorial de test pour la validation bout-en-bout ClairEPUB.</p>
  </section>
</body>
</html>`;

  const entries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': [strToU8(containerXml), { level: 6 }],
    'OEBPS/content.opf': [strToU8(opf), { level: 6 }],
    'OEBPS/chapter1.xhtml': [strToU8(chapter), { level: 6 }],
  };
  if (opts.version === '3.0') {
    entries['OEBPS/nav.xhtml'] = [strToU8(nav), { level: 6 }];
  }
  return zipSync(entries);
}

/**
 * Independently inspects raw ZIP Local File Header bytes against EPUB OCF 3.3 §4.3:
 * - PK\x03\x04 signature at byte offset 0
 * - Compression method == 0 (STORE)
 * - Extra field length == 0
 * - First entry filename == "mimetype"
 * - Exact 20-byte ASCII payload "application/epub+zip"
 */
function assertStrictOcfBinary(bytes: Buffer): void {
  expect(bytes.byteLength).toBeGreaterThan(58);
  // Signature PK\x03\x04 at offset 0
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);
  expect(bytes[2]).toBe(0x03);
  expect(bytes[3]).toBe(0x04);

  const compressionMethod = bytes.readUInt16LE(8);
  const compressedSize = bytes.readUInt32LE(18);
  const uncompressedSize = bytes.readUInt32LE(22);
  const fileNameLength = bytes.readUInt16LE(26);
  const extraFieldLength = bytes.readUInt16LE(28);

  expect(compressionMethod).toBe(0);
  expect(fileNameLength).toBe(8);
  expect(extraFieldLength).toBe(0);
  expect(compressedSize).toBe(20);
  expect(uncompressedSize).toBe(20);

  const fileName = bytes.subarray(30, 30 + fileNameLength).toString('ascii');
  expect(fileName).toBe('mimetype');

  const payload = bytes.subarray(38, 38 + 20).toString('ascii');
  expect(payload).toBe('application/epub+zip');

  // Verify the archive decompresses cleanly with expected EPUB files
  const entries = unzipSync(new Uint8Array(bytes));
  expect(entries['mimetype']).toBeDefined();
  expect(entries['META-INF/container.xml']).toBeDefined();
  expect(entries['OEBPS/content.opf']).toBeDefined();
}

test.describe('ClairEPUB — Parcours E2E complet, OCF binaire & cas limites', () => {
  test('parcours complet livre démo : audit, diff, réparations, Alt-Text CSV, ONIX 196, export OCF + ré-import & dossiers', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('load-demo-btn')).toBeVisible();

    // 1. Load 1-click demo book -> >= 12 anomalies detected
    await page.getByTestId('load-demo-btn').click();
    await expect(page.getByTestId('book-title')).toContainText('Édition Numérique Accessible');

    const issueCardsCount = await page.locator('.issue-card').count();
    expect(issueCardsCount).toBeGreaterThanOrEqual(12);

    const scoreBeforeFix = parseScore(await page.getByTestId('audit-score-card').innerText());
    expect(scoreBeforeFix).toBeLessThan(70);

    // Verify before/after Diff preview is visible
    await expect(page.locator('.diff-block').first()).toBeVisible();
    expect(await page.locator('.diff-line-added').count()).toBeGreaterThan(0);

    // Apply all mechanical fixes -> 0 mechanical error remaining & score increases
    await page.getByTestId('apply-fixes-btn').click();
    await expect(page.getByTestId('fix-applied-banner')).toBeVisible();
    await expect(page.getByTestId('no-mechanical-fixes')).toBeVisible();

    const scoreAfterFix = parseScore(await page.getByTestId('audit-score-card').innerText());
    expect(scoreAfterFix).toBeGreaterThan(scoreBeforeFix);

    // 2. Alt-Text Studio tab: thumbnails, CSV export (BOM + headers), CSV re-import + apply
    await page.getByTestId('tab-alt-studio').click();
    const thumbs = page.locator('img.alt-thumb');
    await expect(thumbs).toHaveCount(4);

    for (let i = 0; i < 4; i++) {
      const img = thumbs.nth(i);
      await img.scrollIntoViewIfNeeded();
      await expect
        .poll(async () =>
          img.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0),
        )
        .toBe(true);
    }

    // Download author CSV & inspect UTF-8 BOM + headers
    const csvDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('export-alt-csv-btn').click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toMatch(/-alt-text\.csv$/);
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();

    const csvRaw = await readFile(csvPath!);
    // UTF-8 BOM bytes: EF BB BF
    expect(csvRaw[0]).toBe(0xef);
    expect(csvRaw[1]).toBe(0xbb);
    expect(csvRaw[2]).toBe(0xbf);

    const csvText = csvRaw.toString('utf8');
    expect(csvText.startsWith('\uFEFF')).toBe(true);
    const firstLine = csvText.slice(1).split(/\r?\n/)[0];
    expect(firstLine).toBe('file,img_index,src,context_before,context_after,decorative,alt_text');
    expect(csvText).toContain('schema-eaa.svg');
    expect(csvText).toContain('fleuron.svg');
    expect(csvText).toContain('courbe-contraste.png');
    expect(csvText).toContain('photo-edition-hd.png');

    // Re-import modified CSV with human alt texts + decorative ornament
    const updatedCsv = [
      '\uFEFFfile,img_index,src,context_before,context_after,decorative,alt_text',
      'OEBPS/text/chapter1.xhtml,0,../images/schema-eaa.svg,"","",false,"Schéma en trois étapes : EPUB 3 structuré, textes alternatifs humains et métadonnées ONIX 196."',
      'OEBPS/text/chapter1.xhtml,1,../images/fleuron.svg,"","",true,""',
      'OEBPS/text/chapter2.xhtml,0,../images/courbe-contraste.png,"","",false,"Histogramme comparant les ratios de contraste WCAG : 2,5:1 insuffisant, 4,5:1 AA et 7,0:1 AAA."',
      'OEBPS/text/chapter2.xhtml,1,../images/photo-edition-hd.png,"","",false,"Illustration éditoriale en dégradé bleu et sable utilisée pour illustrer un fichier image non compressé de plus de 500 Ko."',
    ].join('\r\n');

    await page.locator('#alt-csv-input').setInputFiles({
      name: 'auteur-alt-text.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(updatedCsv, 'utf8'),
    });

    await expect(page.getByTestId('csv-import-summary')).toBeVisible();
    await expect(page.getByTestId('alt-applied-banner')).toBeVisible();
    // Explicitly test Apply button too
    await page.getByTestId('apply-alt-btn').click();
    await expect(page.getByTestId('alt-applied-banner')).toBeVisible();
    // Pending alt badge on tab should disappear (0 pending images)
    await expect(page.getByTestId('tab-alt-studio').locator('.badge-error')).toHaveCount(0);

    // Confirm alt errors decreased to 0 on Audit tab
    await page.getByTestId('tab-audit').click();
    const scoreAfterAlt = parseScore(await page.getByTestId('audit-score-card').innerText());
    expect(scoreAfterAlt).toBeGreaterThan(scoreAfterFix);
    await page.locator('#audit-cat-filter').selectOption('media-tables-links');
    // Only generic link warning remains in media-tables-links (no missing/suspect alt)
    await expect(page.locator('.issue-card')).toHaveCount(1);
    await page.locator('#audit-cat-filter').selectOption('all');

    // 3. Metadata & ONIX 196 tab: live Display Guide 2.1 + ONIX 196 XML + inject into OPF
    await page.getByTestId('tab-metadata').click();
    await page.locator('#meta-am-textual').check();
    await page.locator('#meta-am-visual').check();
    await page.locator('#meta-ams-textual').check();
    await page.locator('#meta-feat-structuralNavigation').check();
    await page.locator('#meta-feat-tableOfContents').check();
    await page.locator('#meta-feat-readingOrder').check();
    await page.locator('#meta-feat-alternativeText').check();
    await page.locator('#meta-feat-displayTransformability').check();
    await page.locator('#meta-feat-ARIA').check();
    await page.locator('#meta-haz-none').check();
    await page.locator('#meta-conforms-to').selectOption('EPUB Accessibility 1.1 - WCAG 2.1 Level AA');
    await page
      .locator('#meta-summary')
      .fill(
        'Ouvrage EPUB 3 structuré avec navigation complète, textes alternatifs rédigés et aucun risque sensoriel connu.',
      );

    // Verify real-time Display Guide 2.1 card & ONIX 196 XML updates
    const displayGuide = page.getByTestId('display-guide-preview');
    await expect(displayGuide).toContainText('Conforme WCAG AA');
    await expect(displayGuide).toContainText('WCAG 2.1 niveau AA');
    await expect(displayGuide).toContainText('Ouvrage EPUB 3 structuré');

    const onixPreview = page.getByTestId('onix-196-preview');
    await expect(onixPreview).toContainText('<ProductFormFeatureType>09</ProductFormFeatureType>');
    await expect(onixPreview).toContainText('<ProductFormFeatureValue>04</ProductFormFeatureValue>');
    await expect(onixPreview).toContainText('<ProductFormFeatureValue>81</ProductFormFeatureValue>');
    await expect(onixPreview).toContainText('<ProductFormFeatureValue>85</ProductFormFeatureValue>');
    await expect(onixPreview).toContainText('<ProductFormFeatureType>12</ProductFormFeatureType>');

    // Inject into content.opf -> metadata issues drop to 0
    await page.getByTestId('inject-metadata-btn').click();
    await expect(page.getByTestId('metadata-injected-banner')).toBeVisible();

    await page.getByTestId('tab-audit').click();
    const scoreAfterMeta = parseScore(await page.getByTestId('audit-score-card').innerText());
    expect(scoreAfterMeta).toBeGreaterThan(scoreAfterAlt);
    await page.locator('#audit-cat-filter').selectOption('metadata-schema');
    await expect(page.locator('.issue-card')).toHaveCount(0);
    await page.locator('#audit-cat-filter').selectOption('all');

    // 4. Export & Arcom/EAA tab: download EPUB + inspect OCF binary + reports + Arcom dossier
    await page.getByTestId('tab-export').click();

    const epubDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('download-epub-btn').click();
    const epubDownload = await epubDownloadPromise;
    expect(epubDownload.suggestedFilename()).toMatch(/-accessible\.epub$/);
    const epubPath = await epubDownload.path();
    expect(epubPath).toBeTruthy();

    const exportedEpubBytes = await readFile(epubPath!);
    assertStrictOcfBinary(exportedEpubBytes);

    // Download & check HTML + Markdown audit reports
    const htmlRepPromise = page.waitForEvent('download');
    await page.getByTestId('download-report-html-btn').click();
    const htmlRep = await htmlRepPromise;
    const htmlRepContent = await readFile((await htmlRep.path())!, 'utf8');
    expect(htmlRepContent).toMatch(/<!doctype html>/i);
    expect(htmlRepContent).toContain('Édition Numérique Accessible');
    expect(htmlRepContent).not.toMatch(/<(?:script|link|img)[^>]+https?:\/\//i);

    const mdRepPromise = page.waitForEvent('download');
    await page.getByTestId('download-report-md-btn').click();
    const mdRep = await mdRepPromise;
    const mdRepContent = await readFile((await mdRep.path())!, 'utf8');
    expect(mdRepContent).toContain('Édition Numérique Accessible');
    expect(mdRepContent).toContain('22');

    // Fill Arcom/EAA form & download HTML + Markdown dossiers
    await page.locator('#arcom-pub').fill('Éditions ClairEPUB Test');
    await page.locator('#arcom-siret').fill('12345678900012');
    await page.locator('#arcom-mail').fill('accessibilite@clairepub.example');
    await page.locator('#arcom-notes').fill('Audit technique réalisé localement et revue humaine planifiée.');

    const arcomHtmlPromise = page.waitForEvent('download');
    await page.getByTestId('download-arcom-html-btn').click();
    const arcomHtml = await arcomHtmlPromise;
    const arcomHtmlContent = await readFile((await arcomHtml.path())!, 'utf8');
    expect(arcomHtmlContent).toContain('Éditions ClairEPUB Test');
    expect(arcomHtmlContent).toContain('Arcom');
    expect(arcomHtmlContent).toContain('5 ans');

    const arcomMdPromise = page.waitForEvent('download');
    await page.getByTestId('download-arcom-md-btn').click();
    const arcomMd = await arcomMdPromise;
    const arcomMdContent = await readFile((await arcomMd.path())!, 'utf8');
    expect(arcomMdContent).toContain('Éditions ClairEPUB Test');
    expect(arcomMdContent).toContain('5 ans');

    // 5. Re-import the downloaded *-accessible.epub back into ClairEPUB
    await page.getByTestId('open-another-btn').click();
    await expect(page.getByTestId('epub-dropzone')).toBeVisible();

    await page.locator('#epub-file-input').setInputFiles({
      name: epubDownload.suggestedFilename(),
      mimeType: 'application/epub+zip',
      buffer: exportedEpubBytes,
    });

    await expect(page.getByTestId('book-title')).toContainText('Édition Numérique Accessible');
    // Zero mechanical anomalies remaining
    await expect(page.getByTestId('no-mechanical-fixes')).toBeVisible();
    // Score preserved after roundtrip
    const scoreReimported = parseScore(await page.getByTestId('audit-score-card').innerText());
    expect(scoreReimported).toBe(scoreAfterMeta);

    // Zero OCF / XML errors
    await page.locator('#audit-cat-filter').selectOption('ocf');
    await expect(page.locator('.issue-card')).toHaveCount(0);

    // Zero Schema.org metadata errors
    await page.locator('#audit-cat-filter').selectOption('metadata-schema');
    await expect(page.locator('.issue-card')).toHaveCount(0);

    // Zero pending alt-text errors
    await expect(page.getByTestId('tab-alt-studio').locator('.badge-error')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });

  test('cas limites : EPUB 2 & Fixed-Layout en mode lecture seule honnête', async ({ page }) => {
    await page.goto('/');

    // 1. Synthetic EPUB 2 -> honest read-only banner
    const epub2Bytes = buildSyntheticEpub({ title: 'Archive EPUB 2 Héritée', version: '2.0' });
    await page.locator('#epub-file-input').setInputFiles({
      name: 'legacy-v2.epub',
      mimeType: 'application/epub+zip',
      buffer: Buffer.from(epub2Bytes),
    });

    await expect(page.locator('#ro-title')).toBeVisible();
    await expect(page.locator('#ro-title')).toContainText(/Mode lecture seule/i);
    await expect(page.getByTestId('apply-fixes-btn')).toHaveCount(0);

    // Metadata & ONIX 196 preview remains active in read-only mode
    await page.getByTestId('tab-metadata').click();
    await expect(page.getByTestId('display-guide-preview')).toBeVisible();
    await expect(page.getByTestId('onix-196-preview')).toBeVisible();
    await expect(page.getByTestId('inject-metadata-btn')).toBeDisabled();

    // 2. Synthetic EPUB 3 Fixed-Layout -> honest read-only banner
    await page.getByTestId('open-another-btn').click();
    const fxlBytes = buildSyntheticEpub({
      title: 'Album Illustré Fixed-Layout',
      version: '3.0',
      fixedLayout: true,
    });
    await page.locator('#epub-file-input').setInputFiles({
      name: 'album-fxl.epub',
      mimeType: 'application/epub+zip',
      buffer: Buffer.from(fxlBytes),
    });

    await expect(page.locator('#ro-title')).toBeVisible();
    await expect(page.locator('.book-bar')).toContainText('Fixed-Layout');
    await expect(page.getByTestId('apply-fixes-btn')).toHaveCount(0);
  });

  test('EPUB 3 custom non-démo : audit/ONIX/Display Guide gratuits, licence honnête et rejet clé invalide', async ({
    page,
  }) => {
    await page.goto('/');

    const customEpub3 = buildSyntheticEpub({ title: 'Roman Custom EPUB 3', version: '3.0' });
    await page.locator('#epub-file-input').setInputFiles({
      name: 'roman-custom.epub',
      mimeType: 'application/epub+zip',
      buffer: Buffer.from(customEpub3),
    });

    await expect(page.getByTestId('book-title')).toContainText('Roman Custom EPUB 3');

    // Audit & Diff preview are 100% free
    await expect(page.getByTestId('audit-score-card')).toBeVisible();
    await expect(page.locator('.diff-block').first()).toBeVisible();

    // Display Guide 2.1 & ONIX 196 are 100% free
    await page.getByTestId('tab-metadata').click();
    await page.locator('#meta-am-textual').check();
    await page.locator('#meta-ams-textual').check();
    await page.locator('#meta-haz-none').check();
    await expect(page.getByTestId('display-guide-preview')).toBeVisible();
    await expect(page.getByTestId('onix-196-preview')).toContainText(
      '<ProductFormFeatureType>09</ProductFormFeatureType>',
    );

    // Export tab shows honest license notice (no EPUB download button without license, clear pricing & solidarity 0 €)
    await page.getByTestId('tab-export').click();
    const notice = page.getByTestId('epub-license-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('100 % gratuits à vie');
    await expect(notice).toContainText('39 €');
    await expect(notice).toContainText('99 €');
    await expect(notice).toContainText('0 €');
    await expect(page.getByTestId('download-epub-btn')).toHaveCount(0);

    // Invalid license key is cleanly rejected
    await page.locator('#license-key-input').fill('CLAIR-invalidPayload.invalidSig');
    await page.getByTestId('activate-license-btn').click();
    const feedback = page.getByTestId('license-feedback');
    await expect(feedback).toBeVisible();
    await expect(feedback).toHaveAttribute('role', 'alert');
    await expect(page.getByTestId('download-epub-btn')).toHaveCount(0);
  });
});
