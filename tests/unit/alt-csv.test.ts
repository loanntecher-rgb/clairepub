import { describe, expect, it } from 'vitest';

import {
  ALT_CSV_COLUMNS,
  exportAltTextCsv,
  importAltTextCsv,
} from '../../src/metadata/alt-csv';
import type { ImageAltItem } from '../../src/types/epub';

function makeImage(overrides: Partial<ImageAltItem> = {}): ImageAltItem {
  const documentPath = overrides.documentPath ?? 'OEBPS/ch1.xhtml';
  const imgIndex = overrides.imgIndex ?? 0;
  return {
    id: `${documentPath}#${imgIndex}`,
    documentPath,
    documentTitle: 'Chapitre 1',
    imgIndex,
    src: 'images/fig1.png',
    resolvedPath: 'OEBPS/images/fig1.png',
    mediaType: 'image/png',
    byteSize: 12345,
    data: null,
    alt: null,
    hasAltAttribute: false,
    role: null,
    isDecorative: false,
    isSuspectAlt: false,
    contextBefore: 'Avant la figure.',
    contextAfter: 'Après la figure.',
    width: 600,
    height: 400,
    ...overrides,
  };
}

describe('alt-csv', () => {
  it('exports RFC 4180 CSV with UTF-8 BOM, exact columns, and safe escaping', () => {
    const images: ImageAltItem[] = [
      makeImage({
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 0,
        src: 'images/portrait.jpg',
        contextBefore: '— Bonjour, dit-elle, "regardez cette œuvre" ; puis elle sourit.',
        contextAfter: 'Ligne 1\nLigne 2',
        alt: 'Portrait de l’autrice, "Marie", en 1924',
        hasAltAttribute: true,
      }),
      makeImage({
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 1,
        src: 'images/ornament.svg',
        contextBefore: '- Début de dialogue naturel',
        contextAfter: '=HYPERLINK("https://evil.example","clic")',
        alt: '',
        hasAltAttribute: true,
        isDecorative: true,
        role: 'presentation',
      }),
      makeImage({
        documentPath: 'OEBPS/ch2.xhtml',
        imgIndex: 0,
        src: 'images/chart.png',
        contextBefore: 'Tableau financier',
        contextAfter: '+cmd|" /C calc"!A0',
        alt: '@SUM(A1:A5)',
        hasAltAttribute: true,
      }),
    ];

    const csv = exportAltTextCsv(images);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('\r\n');

    const firstLine = csv.slice(1).split('\r\n')[0];
    expect(firstLine).toBe(ALT_CSV_COLUMNS.join(','));

    // Formula injections are neutralized with leading apostrophe
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.example"",""clic"")"`);
    expect(csv).toContain(`"'+cmd|"" /C calc""!A0"`);
    expect(csv).toContain("'@SUM(A1:A5)");

    // Natural French dashes are preserved without adding apostrophes
    expect(csv).toContain('- Début de dialogue naturel');
    expect(csv).toContain('— Bonjour, dit-elle');
  });

  it('roundtrips exported CSV cleanly with zero changes when untouched', () => {
    const images: ImageAltItem[] = [
      makeImage({
        imgIndex: 0,
        src: 'images/a.png',
        alt: 'Graphique "ventes, 2026"\nLigne deux',
        hasAltAttribute: true,
      }),
      makeImage({
        imgIndex: 1,
        src: 'images/b.png',
        alt: '',
        hasAltAttribute: true,
        isDecorative: true,
        role: 'presentation',
      }),
      makeImage({
        imgIndex: 2,
        src: 'images/c.png',
        alt: null,
        hasAltAttribute: false,
      }),
    ];

    const csv = exportAltTextCsv(images);
    const result = importAltTextCsv(csv, images);

    expect(result.matchedCount).toBe(3);
    expect(result.updatedCount).toBe(0);
    expect(result.unchangedCount).toBe(3);
    expect(result.ignoredCount).toBe(0);
    expect(result.updates).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('imports Excel FR semicolon-delimited CSV with BOM, multiline quotes, and flexible decorative flags', () => {
    const images: ImageAltItem[] = [
      makeImage({
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 0,
        src: 'images/carte.png',
        alt: null,
        hasAltAttribute: false,
      }),
      makeImage({
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 1,
        src: 'images/fleuron.svg',
        alt: 'fleuron.svg',
        hasAltAttribute: true,
        isSuspectAlt: true,
      }),
      makeImage({
        documentPath: 'OEBPS/ch2.xhtml',
        imgIndex: 0,
        src: 'images/bandeau.png',
        alt: null,
        hasAltAttribute: false,
      }),
      makeImage({
        documentPath: 'OEBPS/ch2.xhtml',
        imgIndex: 1,
        src: 'images/schema.png',
        alt: 'Ancien texte',
        hasAltAttribute: true,
      }),
    ];

    const excelFrCsv =
      '\uFEFF' +
      'file;img_index;src;context_before;context_after;decorative;alt_text\r\n' +
      'OEBPS/ch1.xhtml;0;images/carte.png;Avant;Après;non;"Carte de France, ""édition 2026""\r\nAvec légende ; complète"\r\n' +
      'OEBPS/ch1.xhtml;1;images/fleuron.svg;Avant;Après;OUI;Texte ignoré car décoratif\r\n' +
      'OEBPS/ch2.xhtml;0;images/bandeau.png;Avant;Après;x;\r\n' +
      'OEBPS/ch2.xhtml;1;images/schema.png;Avant;Après;0;Ancien texte\r\n';

    const result = importAltTextCsv(excelFrCsv, images);

    expect(result.matchedCount).toBe(4);
    expect(result.updatedCount).toBe(3);
    expect(result.unchangedCount).toBe(1);
    expect(result.ignoredCount).toBe(0);

    expect(result.updates).toEqual([
      {
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 0,
        src: 'images/carte.png',
        decorative: false,
        altText: 'Carte de France, "édition 2026"\nAvec légende ; complète',
      },
      {
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 1,
        src: 'images/fleuron.svg',
        decorative: true,
        altText: '',
      },
      {
        documentPath: 'OEBPS/ch2.xhtml',
        imgIndex: 0,
        src: 'images/bandeau.png',
        decorative: true,
        altText: '',
      },
    ]);

    // Warning emitted when decorative=true also had non-empty alt_text
    expect(result.warnings.some((w) => w.includes('marked decorative'))).toBe(true);
  });

  it('falls back to unique src match and rejects ambiguous or unknown rows safely', () => {
    const images: ImageAltItem[] = [
      makeImage({
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 0,
        src: 'images/unique-photo.jpg',
        alt: null,
      }),
      makeImage({
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 1,
        src: 'images/shared-icon.png',
        alt: null,
      }),
      makeImage({
        documentPath: 'OEBPS/ch2.xhtml',
        imgIndex: 0,
        src: 'images/shared-icon.png',
        alt: null,
      }),
    ];

    const csv = [
      'file,img_index,src,decorative,alt_text',
      ',,images/unique-photo.jpg,false,Photographie d’archive',
      ',,images/shared-icon.png,false,Ambiguë donc ignorée',
      'OEBPS/missing.xhtml,9,images/none.png,false,Introuvable',
    ].join('\n');

    const result = importAltTextCsv(csv, images);

    expect(result.matchedCount).toBe(1);
    expect(result.updatedCount).toBe(1);
    expect(result.ignoredCount).toBe(2);
    expect(result.updates).toEqual([
      {
        documentPath: 'OEBPS/ch1.xhtml',
        imgIndex: 0,
        src: 'images/unique-photo.jpg',
        decorative: false,
        altText: 'Photographie d’archive',
      },
    ]);
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('handles empty CSV and missing headers gracefully', () => {
    const images = [makeImage()];

    const emptyRes = importAltTextCsv('   \n  ', images);
    expect(emptyRes.updates).toEqual([]);
    expect(emptyRes.warnings.length).toBeGreaterThan(0);

    const badHeaderRes = importAltTextCsv('col_a,col_b\n1,2', images);
    expect(badHeaderRes.updates).toEqual([]);
    expect(badHeaderRes.ignoredCount).toBe(1);
    expect(badHeaderRes.warnings.length).toBeGreaterThan(0);
  });
});
