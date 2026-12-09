import type {
  A11yMetadata,
  Locale,
  LocalizedText,
  OnixCodeEntry,
  OnixExport,
} from '../types/epub';

const UTF8_BOM = '\uFEFF';
const CRLF = '\r\n';

interface Onix196Def {
  code: string;
  label: LocalizedText;
}

interface Onix143Entry {
  code: string;
  label: LocalizedText;
  sourceSchemaValue: string;
}

/**
 * Official EDItEUR ONIX Codelist 196 (E-publication Accessibility Details)
 * definitions aligned with the W3C Digital Publishing Accessibility Metadata Crosswalk.
 */
const CODELIST_196_DEFS: Record<string, Onix196Def> = {
  '00': {
    code: '00',
    label: {
      fr: "Résumé d'accessibilité",
      en: 'Accessibility summary',
    },
  },
  '01': {
    code: '01',
    label: {
      fr: 'Schéma de conformité LIA',
      en: 'LIA Compliance Scheme',
    },
  },
  '02': {
    code: '02',
    label: {
      fr: 'EPUB Accessibility 1.0 – WCAG niveau A',
      en: 'EPUB Accessibility Specification 1.0 A',
    },
  },
  '03': {
    code: '03',
    label: {
      fr: 'EPUB Accessibility 1.0 – WCAG niveau AA',
      en: 'EPUB Accessibility Specification 1.0 AA',
    },
  },
  '04': {
    code: '04',
    label: {
      fr: 'Spécification EPUB Accessibility 1.1',
      en: 'EPUB Accessibility Specification 1.1',
    },
  },
  '08': {
    code: '08',
    label: {
      fr: 'Accessibilité inconnue',
      en: 'Unknown accessibility',
    },
  },
  '09': {
    code: '09',
    label: {
      fr: 'Inaccessible ou accessibilité connue comme limitée',
      en: 'Inaccessible, or known limited accessibility',
    },
  },
  '10': {
    code: '10',
    label: {
      fr: "Aucune fonction d'accessibilité du système de lecture désactivée",
      en: 'No reading system accessibility options actively disabled',
    },
  },
  '11': {
    code: '11',
    label: {
      fr: 'Navigation par table des matières',
      en: 'Table of contents navigation',
    },
  },
  '12': {
    code: '12',
    label: {
      fr: 'Navigation par index',
      en: 'Index navigation',
    },
  },
  '13': {
    code: '13',
    label: {
      fr: 'Ordre de lecture logique unique',
      en: 'Single logical reading order',
    },
  },
  '14': {
    code: '14',
    label: {
      fr: 'Descriptions textuelles alternatives courtes',
      en: 'Short alternative textual descriptions',
    },
  },
  '15': {
    code: '15',
    label: {
      fr: 'Descriptions textuelles alternatives longues',
      en: 'Full alternative textual descriptions',
    },
  },
  '16': {
    code: '16',
    label: {
      fr: 'Données visuelles également disponibles sous forme non graphique',
      en: 'Visualised data also available as non-graphical data',
    },
  },
  '17': {
    code: '17',
    label: {
      fr: 'Contenu mathématique accessible (MathML)',
      en: 'Accessible math content as MathML',
    },
  },
  '18': {
    code: '18',
    label: {
      fr: 'Contenu chimique accessible (ChemML)',
      en: 'Accessible chemistry content as ChemML',
    },
  },
  '19': {
    code: '19',
    label: {
      fr: "Pagination équivalente à l'édition imprimée",
      en: 'Print-equivalent page numbering',
    },
  },
  '20': {
    code: '20',
    label: {
      fr: 'Audio préenregistré synchronisé avec le texte',
      en: 'Synchronised pre-recorded audio',
    },
  },
  '21': {
    code: '21',
    label: {
      fr: 'Indications pour la synthèse vocale (TTS)',
      en: 'Text-to-speech hinting provided',
    },
  },
  '22': {
    code: '22',
    label: {
      fr: 'Balisage linguistique fourni',
      en: 'Language tagging provided',
    },
  },
  '24': {
    code: '24',
    label: {
      fr: 'Lisibilité adaptée à la dyslexie',
      en: 'Dyslexia readability',
    },
  },
  '25': {
    code: '25',
    label: {
      fr: "La couleur n'est pas le seul moyen de transmettre l'information",
      en: 'Use of color is not sole means of conveying information',
    },
  },
  '26': {
    code: '26',
    label: {
      fr: 'Contraste élevé entre le texte et le fond',
      en: 'Use of high contrast between text and background color',
    },
  },
  '27': {
    code: '27',
    label: {
      fr: 'Contraste élevé entre la voix et le fond sonore',
      en: 'Use of high contrast between foreground and background audio',
    },
  },
  '29': {
    code: '29',
    label: {
      fr: 'Navigation structurelle suivant / précédent',
      en: 'Next / Previous structural navigation',
    },
  },
  '30': {
    code: '30',
    label: {
      fr: 'Rôles ARIA fournis',
      en: 'ARIA roles provided',
    },
  },
  '31': {
    code: '31',
    label: {
      fr: 'Contrôles interactifs accessibles',
      en: 'Accessible controls provided',
    },
  },
  '32': {
    code: '32',
    label: {
      fr: 'Navigation par repères (landmarks)',
      en: 'Landmark navigation',
    },
  },
  '35': {
    code: '35',
    label: {
      fr: 'Contenu mathématique accessible (LaTeX)',
      en: 'Accessible math content (as LaTeX)',
    },
  },
  '36': {
    code: '36',
    label: {
      fr: 'Tout le contenu textuel peut être modifié',
      en: 'All textual content can be modified',
    },
  },
  '37': {
    code: '37',
    label: {
      fr: 'Contraste ultra-élevé entre le texte et le fond',
      en: 'Use of ultra-high contrast between text foreground and background',
    },
  },
  '38': {
    code: '38',
    label: {
      fr: 'Termes inhabituels ou abréviations expliqués',
      en: 'Unusual words or abbreviations explained',
    },
  },
  '40': {
    code: '40',
    label: {
      fr: 'Intitulés de liens explicites',
      en: 'Link purposes clear',
    },
  },
  '41': {
    code: '41',
    label: {
      fr: 'Navigation par liste de pages (page-list)',
      en: 'Page list navigation',
    },
  },
  '51': {
    code: '51',
    label: {
      fr: 'Tout le contenu non décoratif est accessible en audio préenregistré',
      en: 'All non-decorative content supports reading via pre-recorded audio',
    },
  },
  '52': {
    code: '52',
    label: {
      fr: 'Tout le contenu non décoratif est lisible sans la vue',
      en: 'All non-decorative content supports reading without sight',
    },
  },
  '53': {
    code: '53',
    label: {
      fr: 'Contenu mathématique décrit textuellement',
      en: 'Described math content',
    },
  },
  '54': {
    code: '54',
    label: {
      fr: 'Contenu chimique accessible (LaTeX)',
      en: 'Accessible chemistry content (as LaTeX)',
    },
  },
  '75': {
    code: '75',
    label: {
      fr: 'Exception EAA 1 – Micro-entreprises',
      en: 'EAA exception 1 – Micro-enterprises',
    },
  },
  '76': {
    code: '76',
    label: {
      fr: 'Exception EAA 2 – Charge disproportionnée',
      en: 'EAA exception 2 – Disproportionate burden',
    },
  },
  '77': {
    code: '77',
    label: {
      fr: 'Exception EAA 3 – Modification fondamentale',
      en: 'EAA exception 3 – Fundamental modification',
    },
  },
  '80': {
    code: '80',
    label: {
      fr: 'WCAG v2.0',
      en: 'WCAG v2.0',
    },
  },
  '81': {
    code: '81',
    label: {
      fr: 'WCAG v2.1',
      en: 'WCAG v2.1',
    },
  },
  '82': {
    code: '82',
    label: {
      fr: 'WCAG v2.2',
      en: 'WCAG v2.2',
    },
  },
  '84': {
    code: '84',
    label: {
      fr: 'WCAG niveau A',
      en: 'WCAG level A',
    },
  },
  '85': {
    code: '85',
    label: {
      fr: 'WCAG niveau AA',
      en: 'WCAG level AA',
    },
  },
  '86': {
    code: '86',
    label: {
      fr: 'WCAG niveau AAA',
      en: 'WCAG level AAA',
    },
  },
  '88': {
    code: '88',
    label: {
      fr: 'Organisme accréditeur du certificateur (nom)',
      en: 'Certifier credentialled by (name)',
    },
  },
  '90': {
    code: '90',
    label: {
      fr: 'Conformité certifiée ou évaluée par (nom)',
      en: 'Compliance certification by (name)',
    },
  },
  '93': {
    code: '93',
    label: {
      fr: 'Conformité certifiée ou évaluée par (URL)',
      en: 'Compliance certification by (URL)',
    },
  },
  '94': {
    code: '94',
    label: {
      fr: "Page web détaillée d'information sur la conformité",
      en: 'Compliance web page for detailed accessibility information',
    },
  },
};

/**
 * Schema.org `accessibilityFeature` -> ONIX Codelist 196 code crosswalk.
 */
const FEATURE_TO_ONIX_196: Record<string, string> = {
  none: '09',
  unknown: '08',
  unlocked: '10',
  tableOfContents: '11',
  index: '12',
  readingOrder: '13',
  alternativeText: '14',
  longDescription: '15',
  chartOnVisual: '16',
  visualisedData: '16',
  nonGraphicalData: '16',
  MathML: '17',
  ChemML: '18',
  printPageNumbers: '19',
  pageBreakMarkers: '19',
  synchronizedAudioText: '20',
  ttsMarkup: '21',
  languageTagging: '22',
  dyslexiaReadability: '24',
  colorIndependent: '25',
  highContrastDisplay: '26',
  highContrastAudio: '27',
  structuralNavigation: '29',
  ARIA: '30',
  accessibleControls: '31',
  landmarks: '32',
  latex: '35',
  displayTransformability: '36',
  ultraHighContrast: '37',
  rubyAnnotations: '38',
  unusualWords: '38',
  linkPurpose: '40',
  pageNavigation: '41',
  describedMath: '53',
  'latex-chemistry': '54',
};

/**
 * Valid Schema.org `accessibilityFeature` tokens that have no direct Codelist 196
 * equivalent (mapped to ONIX List 175 or omitted in List 196 per W3C crosswalk).
 */
const VALID_NON_196_FEATURES = new Set([
  'annotations',
  'audioDescription',
  'bookmarks',
  'braille',
  'closedCaptions',
  'fullRubyAnnotations',
  'horizontalWriting',
  'largePrint',
  'openCaptions',
  'signLanguage',
  'tactileGraphic',
  'tactileObject',
  'timingControl',
  'transcript',
  'verticalWriting',
  'withAdditionalWordSegmentation',
  'withoutAdditionalWordSegmentation',
]);

/**
 * Official EDItEUR ONIX Codelist 143 (US CPSIA or other international hazard warning)
 * codes carried via `<ProductFormFeatureType>12</ProductFormFeatureType>`.
 */
const CODELIST_143_HAZARDS: Record<string, { code: string; label: LocalizedText }> = {
  none: {
    code: '00',
    label: {
      fr: 'Aucun risque sensoriel connu',
      en: 'No known hazards or warnings',
    },
  },
  flashing: {
    code: '13',
    label: {
      fr: 'Risque de flashs lumineux / clignotement',
      en: 'Flashing hazard',
    },
  },
  noFlashingHazard: {
    code: '14',
    label: {
      fr: 'Aucun risque de flashs lumineux',
      en: 'No flashing hazard warning necessary',
    },
  },
  sound: {
    code: '15',
    label: {
      fr: 'Risque sonore',
      en: 'Sound hazard',
    },
  },
  noSoundHazard: {
    code: '16',
    label: {
      fr: 'Aucun risque sonore',
      en: 'No sound hazard warning necessary',
    },
  },
  motionSimulation: {
    code: '17',
    label: {
      fr: 'Risque de simulation de mouvement',
      en: 'Motion simulation hazard',
    },
  },
  noMotionSimulationHazard: {
    code: '18',
    label: {
      fr: 'Aucun risque de simulation de mouvement',
      en: 'No motion simulation hazard warning necessary',
    },
  },
  unknownFlashingHazard: {
    code: '24',
    label: {
      fr: 'Risque de flashs lumineux inconnu',
      en: 'Flashing risk unknown',
    },
  },
  unknownSoundHazard: {
    code: '25',
    label: {
      fr: 'Risque sonore inconnu',
      en: 'Sound risk unknown',
    },
  },
  unknownMotionSimulationHazard: {
    code: '26',
    label: {
      fr: 'Risque de simulation de mouvement inconnu',
      en: 'Motion simulation risk unknown',
    },
  },
};

const EXEMPTION_TO_ONIX_196: Record<string, string> = {
  'eaa-microenterprise': '75',
  'eaa-disproportionate-burden': '76',
  'eaa-fundamental-alteration': '77',
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvField(value: string): string {
  const needsQuotes =
    value.includes(',') ||
    value.includes(';') ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r');
  if (!needsQuotes) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

/**
 * Returns clean, coherent, honest default EPUB accessibility metadata.
 * Does not claim WCAG conformance or invent a summary before editorial review.
 */
export function createDefaultA11yMetadata(): A11yMetadata {
  return {
    accessMode: ['textual'],
    accessModeSufficient: ['textual'],
    accessibilityFeature: [
      'structuralNavigation',
      'tableOfContents',
      'readingOrder',
      'displayTransformability',
    ],
    accessibilityHazard: ['none'],
    accessibilitySummary: '',
    conformsTo: null,
    certifiedBy: null,
    certifierCredential: null,
    certifierReport: null,
    exemption: null,
  };
}

/**
 * Parses `dcterms:conformsTo` strings or URIs into official ONIX Codelist 196 codes.
 */
function mapConformanceToOnix196(
  conformsTo: string,
  addCode: (code: string, sourceSchemaValue: string, description?: string) => void,
  warnings: LocalizedText[],
): void {
  const trimmed = conformsTo.trim();
  const lower = trimmed.toLowerCase();

  let matched = false;

  // EPUB Accessibility 1.0 URIs or strings
  if (
    lower.includes('accessibility-20170105.html#wcag-aaa') ||
    /epub\s*accessibility\s*1\.0\b.*\baaa\b/i.test(trimmed)
  ) {
    addCode('80', trimmed);
    addCode('86', trimmed);
    matched = true;
  } else if (
    lower.includes('accessibility-20170105.html#wcag-aa') ||
    /epub\s*accessibility\s*1\.0\b.*\baa\b/i.test(trimmed)
  ) {
    addCode('03', trimmed);
    matched = true;
  } else if (
    lower.includes('accessibility-20170105.html#wcag-a') ||
    /epub\s*accessibility\s*1\.0\b.*\blevel\s*a\b/i.test(trimmed)
  ) {
    addCode('02', trimmed);
    matched = true;
  } else {
    // EPUB Accessibility 1.1 / 1.2
    if (/epub\s*accessibility\s*1\.[12]/i.test(trimmed)) {
      addCode('04', trimmed);
      matched = true;
    }

    // LIA Compliance Scheme
    if (/\blia\b/i.test(trimmed)) {
      addCode('01', trimmed);
      matched = true;
    }

    // WCAG version
    if (/wcag\s*2\.2/i.test(trimmed)) {
      addCode('82', trimmed);
      matched = true;
    } else if (/wcag\s*2\.1/i.test(trimmed)) {
      addCode('81', trimmed);
      matched = true;
    } else if (/wcag\s*2\.0/i.test(trimmed)) {
      addCode('80', trimmed);
      matched = true;
    }

    // WCAG conformance level (check AAA -> AA -> A)
    if (/\b(?:level|niveau)\s*aaa\b|#wcag-aaa\b/i.test(trimmed)) {
      addCode('86', trimmed);
      matched = true;
    } else if (/\b(?:level|niveau)\s*aa\b|#wcag-aa\b/i.test(trimmed)) {
      addCode('85', trimmed);
      matched = true;
    } else if (/\b(?:level|niveau)\s*a\b|#wcag-a\b/i.test(trimmed)) {
      addCode('84', trimmed);
      matched = true;
    }
  }

  if (!matched) {
    warnings.push({
      fr: `La déclaration dcterms:conformsTo « ${trimmed} » ne correspond à aucun profil ONIX 196 reconnu.`,
      en: `The dcterms:conformsTo declaration "${trimmed}" does not match a recognized ONIX 196 conformance profile.`,
    });
  }
}

/**
 * Validates and maps `schema:accessibilityHazard` values to ONIX Codelist 143 entries.
 */
function mapHazardsToOnix143(
  rawHazards: string[],
  warnings: LocalizedText[],
): Onix143Entry[] {
  const hazards = rawHazards.map((h) => h.trim()).filter((h) => h.length > 0);
  const hazardSet = new Set(hazards);

  if (hazards.length === 0) {
    warnings.push({
      fr: 'Aucun statut de risque sensoriel (schema:accessibilityHazard) déclaré.',
      en: 'No sensory hazard declaration (schema:accessibilityHazard) provided.',
    });
    return [];
  }

  const positiveHazards = ['flashing', 'motionSimulation', 'sound'].filter((h) =>
    hazardSet.has(h),
  );
  const unknownPerType = [
    'unknownFlashingHazard',
    'unknownMotionSimulationHazard',
    'unknownSoundHazard',
  ].filter((h) => hazardSet.has(h));
  const negativePerType = [
    'noFlashingHazard',
    'noMotionSimulationHazard',
    'noSoundHazard',
  ].filter((h) => hazardSet.has(h));

  // Detect contradictions
  if (hazardSet.has('none') && (positiveHazards.length > 0 || hazardSet.has('unknown') || unknownPerType.length > 0)) {
    warnings.push({
      fr: 'Contradiction dans les risques sensoriels : « none » ne peut pas coexister avec un risque déclaré ou un statut inconnu.',
      en: 'Conflicting hazard metadata: "none" cannot be combined with declared hazards or unknown status.',
    });
  }

  if (
    hazardSet.has('unknown') &&
    (positiveHazards.length > 0 || negativePerType.length > 0)
  ) {
    warnings.push({
      fr: 'Contradiction dans les risques sensoriels : « unknown » ne peut pas coexister avec des déclarations explicites de présence ou d’absence de risque.',
      en: 'Conflicting hazard metadata: "unknown" cannot be combined with explicit hazard or no-hazard declarations.',
    });
  }

  if (hazardSet.has('flashing') && (hazardSet.has('noFlashingHazard') || hazardSet.has('unknownFlashingHazard'))) {
    warnings.push({
      fr: 'Contradiction sur le risque de flashs lumineux (flashing vs noFlashingHazard / unknownFlashingHazard).',
      en: 'Conflicting flashing hazard declarations (flashing vs noFlashingHazard / unknownFlashingHazard).',
    });
  }
  if (
    hazardSet.has('motionSimulation') &&
    (hazardSet.has('noMotionSimulationHazard') || hazardSet.has('unknownMotionSimulationHazard'))
  ) {
    warnings.push({
      fr: 'Contradiction sur le risque de simulation de mouvement (motionSimulation vs noMotionSimulationHazard / unknownMotionSimulationHazard).',
      en: 'Conflicting motion simulation hazard declarations (motionSimulation vs noMotionSimulationHazard / unknownMotionSimulationHazard).',
    });
  }
  if (hazardSet.has('sound') && (hazardSet.has('noSoundHazard') || hazardSet.has('unknownSoundHazard'))) {
    warnings.push({
      fr: 'Contradiction sur le risque sonore (sound vs noSoundHazard / unknownSoundHazard).',
      en: 'Conflicting sound hazard declarations (sound vs noSoundHazard / unknownSoundHazard).',
    });
  }

  const entries: Onix143Entry[] = [];
  const emitted = new Set<string>();

  const pushHazard = (key: string, sourceSchemaValue: string): void => {
    const def = CODELIST_143_HAZARDS[key];
    if (!def || emitted.has(def.code)) {
      return;
    }
    emitted.add(def.code);
    entries.push({
      code: def.code,
      label: def.label,
      sourceSchemaValue,
    });
  };

  const hasAllThreeNoHazards =
    hazardSet.has('noFlashingHazard') &&
    hazardSet.has('noMotionSimulationHazard') &&
    hazardSet.has('noSoundHazard');

  const isCleanNoHazards =
    (hazardSet.has('none') || hasAllThreeNoHazards) &&
    positiveHazards.length === 0 &&
    !hazardSet.has('unknown') &&
    unknownPerType.length === 0;

  if (isCleanNoHazards) {
    pushHazard(
      'none',
      hazardSet.has('none')
        ? 'schema:accessibilityHazard=none'
        : 'schema:accessibilityHazard=noFlashingHazard,noMotionSimulationHazard,noSoundHazard',
    );
    return entries;
  }

  for (const token of hazards) {
    if (token === 'unknown') {
      pushHazard('unknownFlashingHazard', 'schema:accessibilityHazard=unknown');
      pushHazard('unknownSoundHazard', 'schema:accessibilityHazard=unknown');
      pushHazard('unknownMotionSimulationHazard', 'schema:accessibilityHazard=unknown');
    } else if (token === 'none') {
      // Skip emitting 00 when contradicted by positive/unknown hazards
      if (positiveHazards.length === 0 && unknownPerType.length === 0) {
        pushHazard('none', 'schema:accessibilityHazard=none');
      }
    } else if (token in CODELIST_143_HAZARDS) {
      pushHazard(token, `schema:accessibilityHazard=${token}`);
    } else {
      warnings.push({
        fr: `Valeur schema:accessibilityHazard non reconnue : « ${token} ».`,
        en: `Unrecognized schema:accessibilityHazard value: "${token}".`,
      });
    }
  }

  entries.sort((a, b) => Number(a.code) - Number(b.code));
  return entries;
}

/**
 * Generates an official W3C / EDItEUR Schema.org ↔ ONIX 3.0/3.1 Codelist 196
 * (plus Codelist 143 hazards) crosswalk export: structured codes, valid indented
 * ONIX XML snippet, distributor CSV (UTF-8 BOM), OPF metadata snippet, and warnings.
 */
export function buildOnix196Export(
  metadata: A11yMetadata,
  locale: Locale = 'fr',
): OnixExport {
  const warnings: LocalizedText[] = [];
  const codeMap = new Map<string, OnixCodeEntry>();

  const addCode = (
    code: string,
    sourceSchemaValue?: string,
    description?: string,
  ): void => {
    const def = CODELIST_196_DEFS[code];
    if (!def) {
      return;
    }
    const existing = codeMap.get(code);
    if (existing) {
      if (
        sourceSchemaValue &&
        existing.sourceSchemaValue &&
        !existing.sourceSchemaValue.includes(sourceSchemaValue)
      ) {
        existing.sourceSchemaValue = `${existing.sourceSchemaValue}, ${sourceSchemaValue}`;
      }
      if (description && !existing.description) {
        existing.description = description;
      }
      return;
    }

    const entry: OnixCodeEntry = {
      code: def.code,
      codelist: '196',
      label: def.label,
    };
    if (sourceSchemaValue) {
      entry.sourceSchemaValue = sourceSchemaValue;
    }
    if (description) {
      entry.description = description;
    }
    codeMap.set(code, entry);
  };

  // 1. Accessibility summary -> Code 00
  const trimmedSummary = metadata.accessibilitySummary.trim();
  if (trimmedSummary.length > 0) {
    addCode('00', 'schema:accessibilitySummary', trimmedSummary);
  } else {
    warnings.push({
      fr: "Le résumé d'accessibilité (schema:accessibilitySummary) est vide : il est recommandé d'ajouter un résumé clair destiné aux lecteurs.",
      en: 'Accessibility summary (schema:accessibilitySummary) is empty; adding a plain-language summary for readers is recommended.',
    });
  }

  // 2. Access modes & accessModeSufficient -> Codes 51 / 52
  const cleanAccessModes = metadata.accessMode
    .map((m) => m.trim())
    .filter((m) => m.length > 0);
  const cleanSufficient = metadata.accessModeSufficient
    .map((m) => m.trim())
    .filter((m) => m.length > 0);

  if (cleanAccessModes.length === 0) {
    warnings.push({
      fr: "Aucun mode d'accès (schema:accessMode) déclaré.",
      en: 'No access mode (schema:accessMode) declared.',
    });
  }
  if (cleanSufficient.length === 0) {
    warnings.push({
      fr: "Aucun mode d'accès suffisant (schema:accessModeSufficient) déclaré.",
      en: 'No sufficient access mode (schema:accessModeSufficient) declared.',
    });
  }

  for (const sufficient of cleanSufficient) {
    const normalized = sufficient.toLowerCase().replace(/\s+/g, '');
    if (normalized === 'textual') {
      addCode('52', 'schema:accessModeSufficient=textual');
    } else if (normalized === 'auditory') {
      addCode('51', 'schema:accessModeSufficient=auditory');
    }
  }

  // 3. Conformance (dcterms:conformsTo) -> Codes 01/02/03/04 + 80/81/82 + 84/85/86
  const conformsTo = metadata.conformsTo?.trim() ?? '';
  if (conformsTo.length > 0) {
    mapConformanceToOnix196(conformsTo, addCode, warnings);
  }

  // 4. EAA Exemption (a11y:exemption) -> Codes 75/76/77
  const exemption = metadata.exemption?.trim() ?? '';
  if (exemption.length > 0) {
    const exemptionCode = EXEMPTION_TO_ONIX_196[exemption];
    if (exemptionCode) {
      addCode(exemptionCode, `a11y:exemption=${exemption}`);
    } else {
      warnings.push({
        fr: `Valeur a11y:exemption non reconnue : « ${exemption} ».`,
        en: `Unrecognized a11y:exemption value: "${exemption}".`,
      });
    }
  }

  if (conformsTo.length > 0 && exemption.length > 0) {
    warnings.push({
      fr: 'Attention : une déclaration de conformité (dcterms:conformsTo) et une dérogation EAA (a11y:exemption) sont déclarées simultanément.',
      en: 'Warning: both a conformance claim (dcterms:conformsTo) and an EAA exemption (a11y:exemption) are declared simultaneously.',
    });
  }

  // 5. Accessibility features -> Codelist 196 codes
  const cleanFeatures = metadata.accessibilityFeature
    .map((f) => f.trim())
    .filter((f) => f.length > 0);
  const featureSet = new Set(cleanFeatures);

  if (featureSet.has('none') && featureSet.size > 1) {
    warnings.push({
      fr: 'Contradiction dans schema:accessibilityFeature : « none » ne doit pas être combiné avec d’autres fonctionnalités.',
      en: 'Conflicting schema:accessibilityFeature metadata: "none" must not be combined with other accessibility features.',
    });
  }

  for (const feature of cleanFeatures) {
    const mappedCode = FEATURE_TO_ONIX_196[feature];
    if (mappedCode) {
      addCode(mappedCode, `schema:accessibilityFeature=${feature}`);
    } else if (!VALID_NON_196_FEATURES.has(feature)) {
      warnings.push({
        fr: `Fonctionnalité schema:accessibilityFeature non mappée en ONIX 196 : « ${feature} ».`,
        en: `Unmapped schema:accessibilityFeature token for ONIX 196: "${feature}".`,
      });
    }
  }

  // 6. Certification / evaluation metadata -> Codes 88, 90, 93, 94
  const certifiedBy = metadata.certifiedBy?.trim() ?? '';
  if (certifiedBy.length > 0) {
    addCode('90', 'a11y:certifiedBy', certifiedBy);
  }

  const certifierCredential = metadata.certifierCredential?.trim() ?? '';
  if (certifierCredential.length > 0) {
    if (isHttpUrl(certifierCredential)) {
      addCode('93', 'a11y:certifierCredential', certifierCredential);
    } else {
      addCode('88', 'a11y:certifierCredential', certifierCredential);
    }
  }

  const certifierReport = metadata.certifierReport?.trim() ?? '';
  if (certifierReport.length > 0) {
    if (!isHttpUrl(certifierReport)) {
      warnings.push({
        fr: `L'URL du rapport d'accessibilité (a11y:certifierReport) doit commencer par https:// ou http:// : « ${certifierReport} ».`,
        en: `The accessibility report URL (a11y:certifierReport) should start with https:// or http://: "${certifierReport}".`,
      });
    }
    addCode('94', 'a11y:certifierReport', certifierReport);
  }

  // Sort Codelist 196 codes ascending by numeric code
  const codes = Array.from(codeMap.values()).sort(
    (a, b) => Number(a.code) - Number(b.code),
  );

  // 7. Hazards -> ONIX Codelist 143 (ProductFormFeatureType = 12)
  const hazardEntries = mapHazardsToOnix143(metadata.accessibilityHazard, warnings);

  // 8. Build valid indented ONIX 3.0/3.1 XML snippet
  const xmlLines: string[] = ['<DescriptiveDetail>'];
  if (codes.length > 0) {
    xmlLines.push(
      '  <!-- ONIX 3.0/3.1 E-publication Accessibility Details (ProductFormFeatureType 09 = Codelist 196) -->',
    );
    for (const entry of codes) {
      xmlLines.push('  <ProductFormFeature>');
      xmlLines.push('    <ProductFormFeatureType>09</ProductFormFeatureType>');
      xmlLines.push(`    <ProductFormFeatureValue>${escapeXml(entry.code)}</ProductFormFeatureValue>`);
      if (entry.description) {
        xmlLines.push(
          `    <ProductFormFeatureDescription>${escapeXml(entry.description)}</ProductFormFeatureDescription>`,
        );
      }
      xmlLines.push('  </ProductFormFeature>');
    }
  }

  if (hazardEntries.length > 0) {
    xmlLines.push(
      '  <!-- ONIX 3.0/3.1 Accessibility Hazards (ProductFormFeatureType 12 = Codelist 143) -->',
    );
    for (const hazard of hazardEntries) {
      xmlLines.push('  <ProductFormFeature>');
      xmlLines.push('    <ProductFormFeatureType>12</ProductFormFeatureType>');
      xmlLines.push(`    <ProductFormFeatureValue>${escapeXml(hazard.code)}</ProductFormFeatureValue>`);
      xmlLines.push('  </ProductFormFeature>');
    }
  }
  xmlLines.push('</DescriptiveDetail>');
  const xmlSnippet = xmlLines.join('\n');

  // 9. Build distributor CSV (UTF-8 BOM)
  const csvLines: string[] = [
    'codelist,feature_type,code,label,source_schema,description',
  ];
  for (const entry of codes) {
    csvLines.push(
      [
        '196',
        '09',
        entry.code,
        escapeCsvField(entry.label[locale]),
        escapeCsvField(entry.sourceSchemaValue ?? ''),
        escapeCsvField(entry.description ?? ''),
      ].join(','),
    );
  }
  for (const hazard of hazardEntries) {
    csvLines.push(
      [
        '143',
        '12',
        hazard.code,
        escapeCsvField(hazard.label[locale]),
        escapeCsvField(hazard.sourceSchemaValue),
        '',
      ].join(','),
    );
  }
  const csvContent = UTF8_BOM + csvLines.join(CRLF) + CRLF;

  // 10. Build OPF metadata snippet (<meta property="schema:*"> + dcterms:conformsTo + a11y:*)
  const opfLines: string[] = [];
  for (const mode of cleanAccessModes) {
    opfLines.push(`<meta property="schema:accessMode">${escapeXml(mode)}</meta>`);
  }
  for (const sufficient of cleanSufficient) {
    opfLines.push(
      `<meta property="schema:accessModeSufficient">${escapeXml(sufficient)}</meta>`,
    );
  }
  for (const feature of cleanFeatures) {
    opfLines.push(
      `<meta property="schema:accessibilityFeature">${escapeXml(feature)}</meta>`,
    );
  }
  for (const hazard of metadata.accessibilityHazard
    .map((h) => h.trim())
    .filter((h) => h.length > 0)) {
    opfLines.push(
      `<meta property="schema:accessibilityHazard">${escapeXml(hazard)}</meta>`,
    );
  }
  if (trimmedSummary.length > 0) {
    opfLines.push(
      `<meta property="schema:accessibilitySummary">${escapeXml(trimmedSummary)}</meta>`,
    );
  }
  if (conformsTo.length > 0) {
    if (isHttpUrl(conformsTo)) {
      opfLines.push(`<link rel="dcterms:conformsTo" href="${escapeXml(conformsTo)}"/>`);
    } else {
      opfLines.push(`<meta property="dcterms:conformsTo">${escapeXml(conformsTo)}</meta>`);
    }
  }
  if (certifiedBy.length > 0) {
    opfLines.push(`<meta property="a11y:certifiedBy">${escapeXml(certifiedBy)}</meta>`);
  }
  if (certifierCredential.length > 0) {
    if (isHttpUrl(certifierCredential)) {
      opfLines.push(
        `<link rel="a11y:certifierCredential" href="${escapeXml(certifierCredential)}"/>`,
      );
    } else {
      opfLines.push(
        `<meta property="a11y:certifierCredential">${escapeXml(certifierCredential)}</meta>`,
      );
    }
  }
  if (certifierReport.length > 0) {
    opfLines.push(`<link rel="a11y:certifierReport" href="${escapeXml(certifierReport)}"/>`);
  }
  if (exemption.length > 0) {
    opfLines.push(`<meta property="a11y:exemption">${escapeXml(exemption)}</meta>`);
  }
  const opfMetadataSnippet = opfLines.join('\n');

  return {
    codes,
    xmlSnippet,
    csvContent,
    opfMetadataSnippet,
    warnings,
  };
}
