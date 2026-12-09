import { describe, expect, it } from 'vitest';

import { buildDisplayGuideCard } from '../../src/metadata/display-guide';
import type { A11yMetadata, DisplayGuideSectionId } from '../../src/types/epub';

const FORBIDDEN_JARGON = [
  'displayTransformability',
  'accessModeSufficient',
  'structuralNavigation',
  'tableOfContents',
  'readingOrder',
  'alternativeText',
  'longDescription',
  'noFlashingHazard',
  'noMotionSimulationHazard',
  'noSoundHazard',
  'motionSimulation',
  'printPageNumbers',
  'ttsMarkup',
  'eaa-disproportionate-burden',
  'eaa-fundamental-alteration',
  'eaa-microenterprise',
];

function collectAllCardText(card: ReturnType<typeof buildDisplayGuideCard>): string {
  const parts: string[] = [
    card.headline.fr,
    card.headline.en,
    card.conformanceBadge.fr,
    card.conformanceBadge.en,
  ];
  for (const section of card.sections) {
    parts.push(section.heading.fr, section.heading.en);
    for (const st of section.statements) {
      parts.push(st.label.fr, st.label.en);
      if (st.detail) {
        parts.push(st.detail.fr, st.detail.en);
      }
    }
  }
  return parts.join('\n');
}

describe('display-guide (W3C Display Guide 2.1)', () => {
  it('builds all 7 sections in plain bilingual FR/EN with zero raw Schema.org jargon', () => {
    const metadata: A11yMetadata = {
      accessMode: ['textual', 'visual'],
      accessModeSufficient: ['textual'],
      accessibilityFeature: [
        'displayTransformability',
        'alternativeText',
        'longDescription',
        'tableOfContents',
        'structuralNavigation',
        'readingOrder',
        'printPageNumbers',
        'MathML',
        'unlocked',
        'highContrastDisplay',
        'ttsMarkup',
      ],
      accessibilityHazard: ['none'],
      accessibilitySummary: 'Livre entièrement accessible sans risque sensoriel.',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.1 Level AA',
      certifiedBy: 'Studio Editorial Test',
      certifierCredential: null,
      certifierReport: null,
      exemption: null,
    };

    const card = buildDisplayGuideCard(metadata);

    expect(card.conformanceLevel).toBe('aa');
    expect(card.summary).toBe(metadata.accessibilitySummary);

    const sectionIds: DisplayGuideSectionId[] = card.sections.map((s) => s.id);
    expect(sectionIds).toEqual([
      'ways-of-reading',
      'navigation',
      'rich-content',
      'additional-info',
      'hazards',
      'conformance',
      'legal',
    ]);

    const ways = card.sections.find((s) => s.id === 'ways-of-reading');
    expect(ways?.statements.some((st) => st.label.en === 'Appearance can be modified')).toBe(
      true,
    );
    expect(
      ways?.statements.some(
        (st) => st.label.en === 'Readable in read aloud or dynamic braille',
      ),
    ).toBe(true);
    expect(
      ways?.statements.some((st) => st.label.fr.includes('descriptions textuelles')),
    ).toBe(true);

    const hazards = card.sections.find((s) => s.id === 'hazards');
    expect(hazards?.statements[0].status).toBe('positive');
    expect(hazards?.statements[0].label.en).toBe('No hazards');

    // Zero raw XML/Schema.org jargon exposed to end users
    const allText = collectAllCardText(card);
    for (const token of FORBIDDEN_JARGON) {
      expect(allText).not.toContain(token);
    }
  });

  it('correctly classifies AAA, A, exempt, and none conformance badges and hazard warnings', () => {
    const base: A11yMetadata = {
      accessMode: ['textual'],
      accessModeSufficient: ['textual'],
      accessibilityFeature: [],
      accessibilityHazard: ['flashing', 'noSoundHazard', 'unknownMotionSimulationHazard'],
      accessibilitySummary: '',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.2 Level AAA',
      certifiedBy: null,
      certifierCredential: null,
      certifierReport: null,
      exemption: null,
    };

    const aaaCard = buildDisplayGuideCard(base);
    expect(aaaCard.conformanceLevel).toBe('aaa');
    const hazardSection = aaaCard.sections.find((s) => s.id === 'hazards');
    expect(hazardSection?.statements.some((s) => s.status === 'warning')).toBe(true);
    expect(hazardSection?.statements.some((s) => s.status === 'positive')).toBe(true);
    expect(hazardSection?.statements.some((s) => s.status === 'unknown')).toBe(true);

    const aCard = buildDisplayGuideCard({
      ...base,
      conformsTo: 'http://www.idpf.org/epub/a11y/accessibility-20170105.html#wcag-a',
    });
    expect(aCard.conformanceLevel).toBe('a');

    const exemptCard = buildDisplayGuideCard({
      ...base,
      conformsTo: null,
      exemption: 'eaa-disproportionate-burden',
    });
    expect(exemptCard.conformanceLevel).toBe('exempt');
    const legalSection = exemptCard.sections.find((s) => s.id === 'legal');
    expect(legalSection?.statements[0].status).toBe('warning');
    expect(legalSection?.statements[0].label.fr).toContain('charge disproportionnée');
    expect(collectAllCardText(exemptCard)).not.toContain('eaa-disproportionate-burden');

    const noneCard = buildDisplayGuideCard({
      ...base,
      conformsTo: null,
      exemption: null,
      accessibilityHazard: [],
    });
    expect(noneCard.conformanceLevel).toBe('none');
    expect(noneCard.sections.find((s) => s.id === 'hazards')?.statements[0].status).toBe(
      'unknown',
    );
  });
});
