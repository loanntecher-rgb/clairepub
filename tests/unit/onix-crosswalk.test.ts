import { describe, expect, it } from 'vitest';

import {
  buildOnix196Export,
  createDefaultA11yMetadata,
} from '../../src/metadata/onix-crosswalk';
import type { A11yMetadata } from '../../src/types/epub';

function parseXmlStrict(xml: string): Document {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'application/xml');
  const parserError = doc.querySelector('parsererror');
  expect(parserError).toBeNull();
  return doc;
}

describe('onix-crosswalk', () => {
  it('createDefaultA11yMetadata returns clean, independent default metadata', () => {
    const a = createDefaultA11yMetadata();
    const b = createDefaultA11yMetadata();

    expect(a.accessMode).toEqual(['textual']);
    expect(a.accessModeSufficient).toEqual(['textual']);
    expect(a.accessibilityHazard).toEqual(['none']);
    expect(a.conformsTo).toBeNull();
    expect(a.exemption).toBeNull();

    a.accessibilityFeature.push('MathML');
    expect(b.accessibilityFeature).not.toContain('MathML');
  });

  it('maps EPUB Accessibility 1.1 WCAG 2.1 AA, features, summary, certifier, and hazards to valid ONIX XML + CSV + OPF', () => {
    const metadata: A11yMetadata = {
      accessMode: ['textual', 'visual'],
      accessModeSufficient: ['textual', 'textual,visual'],
      accessibilityFeature: [
        'unlocked',
        'tableOfContents',
        'index',
        'readingOrder',
        'alternativeText',
        'longDescription',
        'MathML',
        'printPageNumbers',
        'pageNavigation',
        'synchronizedAudioText',
        'ttsMarkup',
        'structuralNavigation',
        'ARIA',
        'landmarks',
        'displayTransformability',
        'highContrastDisplay',
      ],
      accessibilityHazard: ['none'],
      accessibilitySummary:
        'Publication EPUB 3 accessible (WCAG 2.1 AA) avec textes alternatifs & navigation <complète>.',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.1 Level AA',
      certifiedBy: 'Éditions Clair & Net',
      certifierCredential: 'https://example.org/certifier',
      certifierReport: 'https://example.org/reports/book-42',
      exemption: null,
    };

    const exported = buildOnix196Export(metadata, 'fr');
    const codeValues = exported.codes.map((c) => c.code);

    expect(exported.warnings).toEqual([]);
    expect(exported.codes.every((c) => c.codelist === '196')).toBe(true);

    // Verify official EDItEUR Codelist 196 codes
    expect(codeValues).toEqual(
      expect.arrayContaining([
        '00', // summary
        '04', // EPUB A11y 1.1
        '10', // unlocked / no RS options disabled
        '11', // tableOfContents
        '12', // index
        '13', // readingOrder
        '14', // alternativeText
        '15', // longDescription
        '17', // MathML
        '19', // printPageNumbers
        '20', // synchronizedAudioText
        '21', // ttsMarkup
        '26', // highContrastDisplay
        '29', // structuralNavigation
        '30', // ARIA
        '32', // landmarks
        '36', // displayTransformability
        '41', // pageNavigation
        '52', // accessModeSufficient=textual
        '81', // WCAG 2.1
        '85', // WCAG AA
        '90', // certifiedBy
        '93', // certifierCredential URL
        '94', // certifierReport URL
      ]),
    );

    // XML must be well-formed and properly escape special chars (&, <, >)
    const xmlDoc = parseXmlStrict(exported.xmlSnippet);
    const features = Array.from(xmlDoc.querySelectorAll('ProductFormFeature'));
    expect(features.length).toBe(exported.codes.length + 1); // +1 for Codelist 143 code 00

    const type09Count = features.filter(
      (f) => f.querySelector('ProductFormFeatureType')?.textContent === '09',
    ).length;
    const type12Nodes = features.filter(
      (f) => f.querySelector('ProductFormFeatureType')?.textContent === '12',
    );
    expect(type09Count).toBe(exported.codes.length);
    expect(type12Nodes.length).toBe(1);
    expect(type12Nodes[0].querySelector('ProductFormFeatureValue')?.textContent).toBe('00');

    const summaryFeature = features.find(
      (f) =>
        f.querySelector('ProductFormFeatureType')?.textContent === '09' &&
        f.querySelector('ProductFormFeatureValue')?.textContent === '00',
    );
    expect(
      summaryFeature?.querySelector('ProductFormFeatureDescription')?.textContent,
    ).toBe(metadata.accessibilitySummary);

    // CSV must start with UTF-8 BOM and contain both 196 and 143 rows
    expect(exported.csvContent.startsWith('\uFEFF')).toBe(true);
    expect(exported.csvContent).toContain('196,09,36,');
    expect(exported.csvContent).toContain('143,12,00,');

    // OPF snippet contains schema:*, dcterms:conformsTo, and a11y:*
    expect(exported.opfMetadataSnippet).toContain(
      '<meta property="schema:accessMode">textual</meta>',
    );
    expect(exported.opfMetadataSnippet).toContain(
      '<meta property="schema:accessibilityFeature">displayTransformability</meta>',
    );
    expect(exported.opfMetadataSnippet).toContain(
      '<meta property="dcterms:conformsTo">EPUB Accessibility 1.1 - WCAG 2.1 Level AA</meta>',
    );
    expect(exported.opfMetadataSnippet).toContain(
      '<link rel="a11y:certifierReport" href="https://example.org/reports/book-42"/>',
    );
  });

  it('supports EPUB A11y 1.0 URI conformsTo, WCAG 2.2 AAA, and EAA exemptions 75/76/77', () => {
    const v10 = buildOnix196Export(
      {
        ...createDefaultA11yMetadata(),
        accessibilitySummary: 'Résumé test.',
        conformsTo: 'http://www.idpf.org/epub/a11y/accessibility-20170105.html#wcag-aa',
      },
      'en',
    );
    expect(v10.codes.map((c) => c.code)).toContain('03');
    expect(v10.opfMetadataSnippet).toContain(
      '<link rel="dcterms:conformsTo" href="http://www.idpf.org/epub/a11y/accessibility-20170105.html#wcag-aa"/>',
    );
    expect(v10.csvContent).toContain('EPUB Accessibility Specification 1.0 AA');

    const aaa = buildOnix196Export({
      ...createDefaultA11yMetadata(),
      accessibilitySummary: 'AAA compliant.',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.2 Level AAA',
    });
    expect(aaa.codes.map((c) => c.code)).toEqual(
      expect.arrayContaining(['04', '82', '86']),
    );

    const exemptMicro = buildOnix196Export({
      ...createDefaultA11yMetadata(),
      accessibilitySummary: 'Micro-entreprise.',
      exemption: 'eaa-microenterprise',
    });
    expect(exemptMicro.codes.map((c) => c.code)).toContain('75');

    const exemptBurden = buildOnix196Export({
      ...createDefaultA11yMetadata(),
      accessibilitySummary: 'Charge disproportionnée.',
      exemption: 'eaa-disproportionate-burden',
    });
    expect(exemptBurden.codes.map((c) => c.code)).toContain('76');

    const exemptAlter = buildOnix196Export({
      ...createDefaultA11yMetadata(),
      accessibilitySummary: 'Modification fondamentale.',
      exemption: 'eaa-fundamental-alteration',
    });
    expect(exemptAlter.codes.map((c) => c.code)).toContain('77');
  });

  it('emits clear warnings on contradictory hazards, conflicting features, and missing summary', () => {
    const broken = buildOnix196Export({
      accessMode: ['textual'],
      accessModeSufficient: ['textual'],
      accessibilityFeature: ['none', 'tableOfContents'],
      accessibilityHazard: ['none', 'flashing'],
      accessibilitySummary: '',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.1 Level AA',
      certifiedBy: null,
      certifierCredential: null,
      certifierReport: 'not-a-valid-url',
      exemption: 'eaa-disproportionate-burden',
    });

    expect(broken.warnings.length).toBeGreaterThanOrEqual(4);
    expect(broken.warnings.some((w) => w.en.includes('Conflicting hazard'))).toBe(true);
    expect(broken.warnings.some((w) => w.en.includes('summary'))).toBe(true);
    expect(
      broken.warnings.some((w) => w.en.includes('Conflicting schema:accessibilityFeature')),
    ).toBe(true);
    expect(
      broken.warnings.some((w) => w.en.includes('both a conformance claim')),
    ).toBe(true);

    // Even with warnings, XML stays strictly well-formed
    const doc = parseXmlStrict(broken.xmlSnippet);
    const hazardValues = Array.from(doc.querySelectorAll('ProductFormFeature'))
      .filter((f) => f.querySelector('ProductFormFeatureType')?.textContent === '12')
      .map((f) => f.querySelector('ProductFormFeatureValue')?.textContent);
    expect(hazardValues).toContain('13'); // flashing
    expect(hazardValues).not.toContain('00'); // none omitted when contradicted
  });
});
