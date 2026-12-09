import type {
  A11yMetadata,
  DisplayGuideCard,
  DisplayGuideSection,
  LocalizedText,
} from '../types/epub';

type StatementStatus = 'positive' | 'neutral' | 'warning' | 'unknown';

interface GuideStatement {
  label: LocalizedText;
  status: StatementStatus;
  detail?: LocalizedText;
}

function detectConformanceLevel(
  metadata: A11yMetadata,
): DisplayGuideCard['conformanceLevel'] {
  const conformsTo = metadata.conformsTo?.trim() ?? '';
  if (conformsTo.length > 0) {
    if (/\b(?:level|niveau)\s*aaa\b|#wcag-aaa\b/i.test(conformsTo)) {
      return 'aaa';
    }
    if (/\b(?:level|niveau)\s*aa\b|#wcag-aa\b/i.test(conformsTo)) {
      return 'aa';
    }
    if (/\b(?:level|niveau)\s*a\b|#wcag-a\b/i.test(conformsTo)) {
      return 'a';
    }
  }

  if (metadata.exemption && metadata.exemption.trim().length > 0) {
    return 'exempt';
  }

  return 'none';
}

function formatReadableConformanceRef(conformsTo: string): LocalizedText {
  const trimmed = conformsTo.trim();
  if (/accessibility-20170105\.html#wcag-aa\b/i.test(trimmed)) {
    return {
      fr: 'EPUB Accessibility 1.0 – WCAG 2.0 niveau AA',
      en: 'EPUB Accessibility 1.0 – WCAG 2.0 Level AA',
    };
  }
  if (/accessibility-20170105\.html#wcag-a\b/i.test(trimmed)) {
    return {
      fr: 'EPUB Accessibility 1.0 – WCAG 2.0 niveau A',
      en: 'EPUB Accessibility 1.0 – WCAG 2.0 Level A',
    };
  }
  if (/accessibility-20170105\.html#wcag-aaa\b/i.test(trimmed)) {
    return {
      fr: 'EPUB Accessibility 1.0 – WCAG 2.0 niveau AAA',
      en: 'EPUB Accessibility 1.0 – WCAG 2.0 Level AAA',
    };
  }
  return {
    fr: trimmed.replace(/\bLevel\b/g, 'niveau'),
    en: trimmed,
  };
}

/**
 * Translates raw EPUB / Schema.org accessibility metadata into a reader-friendly
 * bookstore card strictly following the W3C Accessibility Metadata Display Guide 2.1
 * (zero raw XML/Schema.org jargon exposed to end users).
 */
export function buildDisplayGuideCard(metadata: A11yMetadata): DisplayGuideCard {
  const features = new Set(
    metadata.accessibilityFeature.map((f) => f.trim()).filter((f) => f.length > 0),
  );
  const accessModes = new Set(
    metadata.accessMode.map((m) => m.trim().toLowerCase()).filter((m) => m.length > 0),
  );
  const sufficient = new Set(
    metadata.accessModeSufficient
      .map((m) => m.trim().toLowerCase().replace(/\s+/g, ''))
      .filter((m) => m.length > 0),
  );
  const hazards = new Set(
    metadata.accessibilityHazard.map((h) => h.trim()).filter((h) => h.length > 0),
  );

  const conformanceLevel = detectConformanceLevel(metadata);

  const headlineMap: Record<DisplayGuideCard['conformanceLevel'], LocalizedText> = {
    aaa: {
      fr: "Cette publication dépasse les normes d'accessibilité reconnues",
      en: 'This publication exceeds accepted accessibility standards',
    },
    aa: {
      fr: "Cette publication respecte les normes d'accessibilité reconnues",
      en: 'This publication meets accepted accessibility standards',
    },
    a: {
      fr: "Cette publication répond au niveau minimal d'accessibilité",
      en: 'This publication meets minimum accessibility standards',
    },
    exempt: {
      fr: "Cette publication fait l'objet d'une dérogation légale d'accessibilité",
      en: 'This publication claims a legal accessibility exemption',
    },
    none: {
      fr: "Informations d'accessibilité de la publication",
      en: 'Publication accessibility information',
    },
  };

  const badgeMap: Record<DisplayGuideCard['conformanceLevel'], LocalizedText> = {
    aaa: {
      fr: 'Conforme WCAG AAA',
      en: 'WCAG AAA Compliant',
    },
    aa: {
      fr: 'Conforme WCAG AA',
      en: 'WCAG AA Compliant',
    },
    a: {
      fr: 'Conforme WCAG A',
      en: 'WCAG A Compliant',
    },
    exempt: {
      fr: 'Dérogation EAA déclarée',
      en: 'EAA Exemption Declared',
    },
    none: {
      fr: 'Conformité non déclarée',
      en: 'No Conformance Claimed',
    },
  };

  // 1. Ways of reading (always shown per W3C Display Guide 2.1 §3.1)
  const waysStatements: GuideStatement[] = [];

  // 1a. Visual adjustments
  if (features.has('displayTransformability')) {
    waysStatements.push({
      label: {
        fr: "L'apparence du texte et la mise en page peuvent être modifiées",
        en: 'Appearance can be modified',
      },
      status: 'positive',
      detail: {
        fr: "La police, la taille du texte, les espacements et les couleurs peuvent être adaptés dans l'application de lecture.",
        en: 'Font family, text size, spacing, and foreground/background colors can be adjusted in the reading system.',
      },
    });
  } else if (features.has('none')) {
    waysStatements.push({
      label: {
        fr: "L'apparence du texte ne peut pas être modifiée",
        en: 'Appearance cannot be modified',
      },
      status: 'neutral',
      detail: {
        fr: 'La mise en page reste fixe, mais un zoom peut être proposé par votre application de lecture.',
        en: 'Text and page layout are fixed, though reading systems may still provide zooming options.',
      },
    });
  } else {
    waysStatements.push({
      label: {
        fr: "Aucune information disponible sur l'adaptation visuelle du texte",
        en: 'No information about visual adjustments is available',
      },
      status: 'unknown',
    });
  }

  // 1b. Support for nonvisual reading (read aloud / dynamic braille)
  const allContentTextual =
    sufficient.has('textual') || (accessModes.size === 1 && accessModes.has('textual'));
  const partialTextual =
    accessModes.has('textual') ||
    features.has('alternativeText') ||
    features.has('longDescription');

  if (allContentTextual) {
    waysStatements.push({
      label: {
        fr: 'Lisible en synthèse vocale ou sur plage braille dynamique',
        en: 'Readable in read aloud or dynamic braille',
      },
      status: 'positive',
      detail: {
        fr: 'Tout le contenu essentiel est disponible sous forme de texte exploitable sans la vue.',
        en: 'All essential content can be read as read aloud speech or dynamic braille.',
      },
    });
  } else if (partialTextual) {
    waysStatements.push({
      label: {
        fr: 'Partiellement lisible en synthèse vocale ou en braille dynamique',
        en: 'Not fully readable in read aloud or dynamic braille',
      },
      status: 'neutral',
      detail: {
        fr: 'Certains contenus visuels ou sonores peuvent ne pas disposer de texte équivalent.',
        en: 'Not all content will be readable as read aloud speech or dynamic braille.',
      },
    });
  } else if (accessModes.size > 0) {
    waysStatements.push({
      label: {
        fr: 'Non lisible en synthèse vocale ou en braille dynamique',
        en: 'Not readable in read aloud or dynamic braille',
      },
      status: 'warning',
    });
  } else {
    waysStatements.push({
      label: {
        fr: 'Aucune information disponible sur la lecture non visuelle',
        en: 'No information about nonvisual reading is available',
      },
      status: 'unknown',
    });
  }

  // 1c. Text alternatives for images
  if (features.has('alternativeText') || features.has('longDescription')) {
    waysStatements.push({
      label: {
        fr: 'Inclut des descriptions textuelles pour les images',
        en: 'Has alternative text for images',
      },
      status: 'positive',
      detail: features.has('longDescription')
        ? {
            fr: 'Descriptions courtes et descriptions détaillées pour les illustrations complexes.',
            en: 'Includes both short alternative text and extended descriptions for complex visuals.',
          }
        : undefined,
    });
  }

  // 1d. Prerecorded audio
  if (sufficient.has('auditory') && features.has('synchronizedAudioText')) {
    waysStatements.push({
      label: {
        fr: 'Audio préenregistré synchronisé avec le texte',
        en: 'Prerecorded audio synchronized with text',
      },
      status: 'positive',
    });
  } else if (features.has('synchronizedAudioText')) {
    waysStatements.push({
      label: {
        fr: 'Inclut des passages audio synchronisés avec le texte',
        en: 'Includes prerecorded audio synchronized with text',
      },
      status: 'positive',
    });
  } else if (sufficient.has('auditory')) {
    waysStatements.push({
      label: {
        fr: 'Contenu intégralement disponible en audio préenregistré',
        en: 'All content available as prerecorded audio',
      },
      status: 'positive',
    });
  } else if (accessModes.has('auditory')) {
    waysStatements.push({
      label: {
        fr: 'Contient des extraits audio intégrés',
        en: 'Includes embedded audio clips',
      },
      status: 'neutral',
    });
  }

  // 2. Navigation (W3C Display Guide 2.1 §3.3)
  const navStatements: GuideStatement[] = [];
  if (features.has('tableOfContents')) {
    navStatements.push({
      label: {
        fr: 'Table des matières interactive',
        en: 'Table of contents',
      },
      status: 'positive',
    });
  }
  if (features.has('structuralNavigation')) {
    navStatements.push({
      label: {
        fr: 'Navigation par titres et chapitres',
        en: 'Heading and structural navigation',
      },
      status: 'positive',
    });
  }
  if (features.has('readingOrder')) {
    navStatements.push({
      label: {
        fr: 'Ordre de lecture logique vérifié',
        en: 'Logical reading order',
      },
      status: 'positive',
    });
  }
  if (
    features.has('pageNavigation') ||
    features.has('printPageNumbers') ||
    features.has('pageBreakMarkers')
  ) {
    navStatements.push({
      label: {
        fr: "Pagination équivalente à l'édition imprimée",
        en: 'Page navigation matching print edition',
      },
      status: 'positive',
    });
  }
  if (features.has('index')) {
    navStatements.push({
      label: {
        fr: 'Index navigable',
        en: 'Index navigation',
      },
      status: 'positive',
    });
  }
  if (features.has('landmarks') || features.has('ARIA')) {
    navStatements.push({
      label: {
        fr: 'Repères structurels pour un accès rapide aux sections',
        en: 'Structural landmarks for quick section access',
      },
      status: 'positive',
    });
  }
  if (features.has('bookmarks')) {
    navStatements.push({
      label: {
        fr: 'Signets et repères de lecture',
        en: 'Bookmarks and reading markers',
      },
      status: 'positive',
    });
  }
  if (navStatements.length === 0) {
    navStatements.push({
      label: {
        fr: 'Aucune information de navigation déclarée',
        en: 'No navigation information available',
      },
      status: 'unknown',
    });
  }

  // 3. Rich content (W3C Display Guide 2.1 §3.4)
  const richStatements: GuideStatement[] = [];
  if (features.has('MathML')) {
    richStatements.push({
      label: {
        fr: 'Formules mathématiques accessibles (MathML)',
        en: 'Math formulas in accessible MathML',
      },
      status: 'positive',
    });
  }
  if (features.has('latex')) {
    richStatements.push({
      label: {
        fr: 'Formules mathématiques en notation LaTeX',
        en: 'Math formulas in LaTeX notation',
      },
      status: 'positive',
    });
  }
  if (features.has('describedMath')) {
    richStatements.push({
      label: {
        fr: 'Descriptions textuelles pour les formules mathématiques',
        en: 'Text descriptions for math formulas',
      },
      status: 'positive',
    });
  }
  if (features.has('ChemML') || features.has('latex-chemistry')) {
    richStatements.push({
      label: {
        fr: 'Formules chimiques accessibles',
        en: 'Accessible chemistry formulas',
      },
      status: 'positive',
    });
  }
  if (features.has('longDescription')) {
    richStatements.push({
      label: {
        fr: 'Descriptions détaillées pour les visuels complexes',
        en: 'Extended descriptions for complex visuals',
      },
      status: 'positive',
    });
  }
  if (
    features.has('chartOnVisual') ||
    features.has('visualisedData') ||
    features.has('nonGraphicalData')
  ) {
    richStatements.push({
      label: {
        fr: 'Graphiques et données visuelles disponibles en version textuelle',
        en: 'Charts and visual data also available as non-graphical data',
      },
      status: 'positive',
    });
  }
  if (features.has('closedCaptions') || features.has('openCaptions')) {
    richStatements.push({
      label: {
        fr: 'Sous-titres disponibles pour les vidéos',
        en: 'Captions available for videos',
      },
      status: 'positive',
    });
  }
  if (features.has('transcript')) {
    richStatements.push({
      label: {
        fr: "Transcriptions textuelles pour l'audio et la vidéo",
        en: 'Transcripts available for audio and video',
      },
      status: 'positive',
    });
  }
  if (features.has('audioDescription')) {
    richStatements.push({
      label: {
        fr: 'Audiodescription disponible pour les vidéos',
        en: 'Audio descriptions available for videos',
      },
      status: 'positive',
    });
  }
  if (richStatements.length === 0) {
    richStatements.push({
      label: {
        fr: 'Aucun contenu mathématique, chimique ou multimédia enrichi déclaré',
        en: 'No accessible math, chemistry, or rich media features declared',
      },
      status: 'neutral',
    });
  }

  // 4. Additional accessibility information (W3C Display Guide 2.1 §3.8)
  const additionalStatements: GuideStatement[] = [];
  if (features.has('unlocked')) {
    additionalStatements.push({
      label: {
        fr: "Sans mesure technique bloquant les technologies d'assistance",
        en: 'No technical protection disabling assistive technologies',
      },
      status: 'positive',
    });
  }
  if (features.has('highContrastDisplay')) {
    additionalStatements.push({
      label: {
        fr: "Contraste élevé entre le texte et l'arrière-plan",
        en: 'High contrast between text and background',
      },
      status: 'positive',
    });
  }
  if (features.has('ultraHighContrast')) {
    additionalStatements.push({
      label: {
        fr: "Contraste très élevé entre le texte et l'arrière-plan",
        en: 'Ultra-high contrast between text and background',
      },
      status: 'positive',
    });
  }
  if (features.has('highContrastAudio')) {
    additionalStatements.push({
      label: {
        fr: 'Contraste sonore élevé entre la voix et le fond audio',
        en: 'High contrast between foreground speech and background audio',
      },
      status: 'positive',
    });
  }
  if (features.has('ttsMarkup')) {
    additionalStatements.push({
      label: {
        fr: 'Indications de prononciation pour la synthèse vocale',
        en: 'Pronunciation hints for read aloud speech',
      },
      status: 'positive',
    });
  }
  if (features.has('languageTagging')) {
    additionalStatements.push({
      label: {
        fr: 'Balisage linguistique précisé pour la synthèse vocale',
        en: 'Language tagging provided for accurate speech output',
      },
      status: 'positive',
    });
  }
  if (features.has('dyslexiaReadability')) {
    additionalStatements.push({
      label: {
        fr: 'Mise en forme pensée pour faciliter la lecture en cas de dyslexie',
        en: 'Formatting designed for dyslexia readability',
      },
      status: 'positive',
    });
  }
  if (features.has('colorIndependent')) {
    additionalStatements.push({
      label: {
        fr: "La couleur n'est pas le seul moyen de transmettre l'information",
        en: 'Color is not the sole means of conveying information',
      },
      status: 'positive',
    });
  }
  if (features.has('rubyAnnotations') || features.has('unusualWords')) {
    additionalStatements.push({
      label: {
        fr: 'Annotations phonétiques ou explications de termes inhabituels',
        en: 'Phonetic annotations or explanations of unusual terms',
      },
      status: 'positive',
    });
  }
  if (features.has('largePrint')) {
    additionalStatements.push({
      label: {
        fr: 'Édition conçue en grands caractères',
        en: 'Large print formatting',
      },
      status: 'positive',
    });
  }
  if (features.has('braille')) {
    additionalStatements.push({
      label: {
        fr: 'Contenu préformaté pour la lecture en braille',
        en: 'Preformatted braille content',
      },
      status: 'positive',
    });
  }
  if (additionalStatements.length === 0) {
    additionalStatements.push({
      label: {
        fr: "Aucune fonctionnalité complémentaire d'accessibilité déclarée",
        en: 'No additional accessibility features declared',
      },
      status: 'neutral',
    });
  }

  // 5. Hazards (W3C Display Guide 2.1 §3.5)
  const hazardStatements: GuideStatement[] = [];
  const hasPositiveHazard =
    hazards.has('flashing') || hazards.has('motionSimulation') || hazards.has('sound');
  const hasAllNoHazards =
    hazards.has('noFlashingHazard') &&
    hazards.has('noMotionSimulationHazard') &&
    hazards.has('noSoundHazard');
  const hasAllUnknownHazards =
    hazards.has('unknownFlashingHazard') &&
    hazards.has('unknownMotionSimulationHazard') &&
    hazards.has('unknownSoundHazard');

  if ((hazards.has('none') || hasAllNoHazards) && !hasPositiveHazard && !hazards.has('unknown')) {
    hazardStatements.push({
      label: {
        fr: 'Aucun risque sensoriel connu',
        en: 'No hazards',
      },
      status: 'positive',
      detail: {
        fr: 'Ne contient ni flash lumineux, ni simulation de mouvement, ni effet sonore brusque.',
        en: 'Confirmed free of flashing, motion simulation, and sound hazards.',
      },
    });
  } else if (
    (hazards.has('unknown') || hasAllUnknownHazards) &&
    !hasPositiveHazard &&
    !hazards.has('none')
  ) {
    hazardStatements.push({
      label: {
        fr: 'La présence de risques sensoriels est inconnue',
        en: 'The presence of hazards is unknown',
      },
      status: 'unknown',
    });
  } else if (hazards.size > 0) {
    if (hazards.has('flashing')) {
      hazardStatements.push({
        label: {
          fr: 'Contient des flashs lumineux ou contenus clignotants',
          en: 'Flashing content',
        },
        status: 'warning',
      });
    }
    if (hazards.has('motionSimulation')) {
      hazardStatements.push({
        label: {
          fr: 'Contient des effets de simulation de mouvement',
          en: 'Motion simulation',
        },
        status: 'warning',
      });
    }
    if (hazards.has('sound')) {
      hazardStatements.push({
        label: {
          fr: 'Contient des effets sonores pouvant présenter un risque',
          en: 'Sound hazards',
        },
        status: 'warning',
      });
    }
    if (hazards.has('noFlashingHazard')) {
      hazardStatements.push({
        label: {
          fr: 'Aucun risque de flash lumineux',
          en: 'No flashing hazard',
        },
        status: 'positive',
      });
    }
    if (hazards.has('noMotionSimulationHazard')) {
      hazardStatements.push({
        label: {
          fr: 'Aucun risque de simulation de mouvement',
          en: 'No motion simulation hazard',
        },
        status: 'positive',
      });
    }
    if (hazards.has('noSoundHazard')) {
      hazardStatements.push({
        label: {
          fr: 'Aucun risque sonore',
          en: 'No sound hazard',
        },
        status: 'positive',
      });
    }
    if (hazards.has('unknownFlashingHazard')) {
      hazardStatements.push({
        label: {
          fr: 'Risque de flash lumineux non vérifié',
          en: 'Flashing hazards not known',
        },
        status: 'unknown',
      });
    }
    if (hazards.has('unknownMotionSimulationHazard')) {
      hazardStatements.push({
        label: {
          fr: 'Risque de simulation de mouvement non vérifié',
          en: 'Motion simulation hazards not known',
        },
        status: 'unknown',
      });
    }
    if (hazards.has('unknownSoundHazard')) {
      hazardStatements.push({
        label: {
          fr: 'Risque sonore non vérifié',
          en: 'Sound hazards not known',
        },
        status: 'unknown',
      });
    }
  }

  if (hazardStatements.length === 0) {
    hazardStatements.push({
      label: {
        fr: 'Aucune information disponible sur les risques sensoriels',
        en: 'No hazard information available',
      },
      status: 'unknown',
    });
  }

  // 6. Conformance (always shown per W3C Display Guide 2.1 §3.2)
  const conformanceStatements: GuideStatement[] = [];
  const conformsTo = metadata.conformsTo?.trim() ?? '';
  if (conformanceLevel === 'aaa' || conformanceLevel === 'aa' || conformanceLevel === 'a') {
    conformanceStatements.push({
      label: headlineMap[conformanceLevel],
      status: 'positive',
      detail: conformsTo ? formatReadableConformanceRef(conformsTo) : undefined,
    });
  } else if (conformanceLevel === 'exempt') {
    conformanceStatements.push({
      label: {
        fr: 'Conformité complète non revendiquée (dérogation légale EAA déclarée)',
        en: 'Full conformance not claimed (EAA legal exemption declared)',
      },
      status: 'warning',
    });
  } else {
    conformanceStatements.push({
      label: {
        fr: "Aucune déclaration officielle de conformité d'accessibilité",
        en: 'No accessibility conformance claim provided',
      },
      status: 'unknown',
    });
  }

  const certifiedBy = metadata.certifiedBy?.trim() ?? '';
  if (certifiedBy.length > 0) {
    conformanceStatements.push({
      label: {
        fr: `Évalué ou certifié par : ${certifiedBy}`,
        en: `Evaluated or certified by: ${certifiedBy}`,
      },
      status: 'neutral',
    });
  }

  const certifierCredential = metadata.certifierCredential?.trim() ?? '';
  if (certifierCredential.length > 0) {
    conformanceStatements.push({
      label: {
        fr: `Accréditation de l'évaluateur : ${certifierCredential}`,
        en: `Evaluator credential: ${certifierCredential}`,
      },
      status: 'neutral',
    });
  }

  const certifierReport = metadata.certifierReport?.trim() ?? '';
  if (certifierReport.length > 0) {
    conformanceStatements.push({
      label: {
        fr: `Rapport d'évaluation disponible : ${certifierReport}`,
        en: `Evaluation report available: ${certifierReport}`,
      },
      status: 'neutral',
    });
  }

  // 7. Legal considerations (W3C Display Guide 2.1 §3.7)
  const legalStatements: GuideStatement[] = [];
  const exemption = metadata.exemption?.trim() ?? '';
  if (exemption === 'eaa-microenterprise') {
    legalStatements.push({
      label: {
        fr: "Dérogation micro-entreprise invoquée (Acte européen sur l'accessibilité)",
        en: 'Microenterprise exemption claimed (European Accessibility Act)',
      },
      status: 'warning',
      detail: {
        fr: 'Applicable aux structures de moins de 10 salariés dont le chiffre d’affaires ou bilan annuel n’excède pas 2 M€.',
        en: 'Applies to enterprises with fewer than 10 staff and annual turnover or balance sheet total not exceeding €2M.',
      },
    });
  } else if (exemption === 'eaa-disproportionate-burden') {
    legalStatements.push({
      label: {
        fr: "Dérogation pour charge disproportionnée invoquée (Acte européen sur l'accessibilité)",
        en: 'Disproportionate burden exemption claimed (European Accessibility Act)',
      },
      status: 'warning',
      detail: {
        fr: 'Doit être justifiée, notifiée à l’autorité compétente (Arcom en France) et réévaluée au moins tous les 5 ans.',
        en: 'Must be documented, notified to the competent market authority, and reassessed at least every 5 years.',
      },
    });
  } else if (exemption === 'eaa-fundamental-alteration') {
    legalStatements.push({
      label: {
        fr: "Dérogation pour modification fondamentale invoquée (Acte européen sur l'accessibilité)",
        en: 'Fundamental alteration exemption claimed (European Accessibility Act)',
      },
      status: 'warning',
      detail: {
        fr: 'Doit être justifiée, notifiée à l’autorité compétente (Arcom en France) et réévaluée au moins tous les 5 ans.',
        en: 'Must be documented, notified to the competent market authority, and reassessed at least every 5 years.',
      },
    });
  } else if (exemption.length > 0) {
    legalStatements.push({
      label: {
        fr: "Dérogation légale d'accessibilité déclarée",
        en: 'Legal accessibility exemption claimed',
      },
      status: 'warning',
    });
  } else {
    legalStatements.push({
      label: {
        fr: "Aucune dérogation légale d'accessibilité déclarée",
        en: 'No legal accessibility exemption claimed',
      },
      status: 'neutral',
    });
  }

  const sections: DisplayGuideSection[] = [
    {
      id: 'ways-of-reading',
      heading: { fr: 'Modes de lecture', en: 'Ways of reading' },
      statements: waysStatements,
    },
    {
      id: 'navigation',
      heading: { fr: 'Navigation', en: 'Navigation' },
      statements: navStatements,
    },
    {
      id: 'rich-content',
      heading: { fr: 'Contenus enrichis et médias', en: 'Rich content' },
      statements: richStatements,
    },
    {
      id: 'additional-info',
      heading: {
        fr: 'Informations complémentaires',
        en: 'Additional accessibility information',
      },
      statements: additionalStatements,
    },
    {
      id: 'hazards',
      heading: { fr: 'Risques sensoriels', en: 'Hazards' },
      statements: hazardStatements,
    },
    {
      id: 'conformance',
      heading: { fr: 'Conformité', en: 'Conformance' },
      statements: conformanceStatements,
    },
    {
      id: 'legal',
      heading: { fr: 'Mentions légales et dérogations', en: 'Legal considerations' },
      statements: legalStatements,
    },
  ];

  return {
    headline: headlineMap[conformanceLevel],
    conformanceBadge: badgeMap[conformanceLevel],
    conformanceLevel,
    summary: metadata.accessibilitySummary.trim(),
    sections,
  };
}
