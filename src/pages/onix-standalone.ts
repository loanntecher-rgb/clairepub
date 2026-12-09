import { buildDisplayGuideCard } from '../metadata/display-guide.ts';
import { buildOnix196Export, createDefaultA11yMetadata } from '../metadata/onix-crosswalk.ts';
import type { A11yMetadata, Locale, LocalizedText } from '../types/epub.ts';
import {
  badge,
  btn,
  copyToClipboard,
  downloadTextFile,
  el,
  field,
  slugifyFilename,
} from '../ui/dom.ts';
import { detectPageLocale, mountPageChrome } from './page-chrome.ts';

type PresetId = 'novel' | 'illustrated' | 'academic';

const ACCESS_MODES = ['textual', 'visual', 'auditory', 'tactile'] as const;
const ACCESS_SUFFICIENT = ['textual', 'textual,visual', 'visual', 'auditory'] as const;
const FEATURES = [
  'structuralNavigation',
  'tableOfContents',
  'readingOrder',
  'alternativeText',
  'longDescription',
  'displayTransformability',
  'unlocked',
  'ARIA',
  'landmarks',
  'printPageNumbers',
  'pageNavigation',
  'highContrastDisplay',
  'languageTagging',
  'MathML',
  'synchronizedAudioText',
  'index',
  'bookmarks',
] as const;

const HAZARDS = [
  'none',
  'noFlashingHazard',
  'noMotionSimulationHazard',
  'noSoundHazard',
  'flashing',
  'motionSimulation',
  'sound',
  'unknown',
] as const;

const CONFORMS: Array<[string, string]> = [
  ['', ''],
  ['EPUB Accessibility 1.1 - WCAG 2.1 Level AA', 'EPUB Accessibility 1.1 — WCAG 2.1 AA (EAA)'],
  ['EPUB Accessibility 1.1 - WCAG 2.1 Level A', 'EPUB Accessibility 1.1 — WCAG 2.1 A'],
  ['EPUB Accessibility 1.1 - WCAG 2.1 Level AAA', 'EPUB Accessibility 1.1 — WCAG 2.1 AAA'],
  ['EPUB Accessibility 1.1 - WCAG 2.2 Level AA', 'EPUB Accessibility 1.1 — WCAG 2.2 AA'],
];

const EXEMPTIONS = [
  '',
  'eaa-microenterprise',
  'eaa-disproportionate-burden',
  'eaa-fundamental-alteration',
] as const;

const COPY = {
  fr: {
    presetsTitle: 'Préréglages éditoriaux 1-clic (sans EPUB)',
    presetsSub: 'Partez d’un profil réaliste puis ajustez chaque champ — tout se calcule instantanément dans votre navigateur.',
    presets: {
      novel: 'Roman texte reflowable',
      illustrated: 'Essai illustré avec alt-text',
      academic: 'Livre scolaire / scientifique',
    },
    reset: 'Réinitialiser (minimal)',
    formTitle: '1. Questionnaire d’accessibilité (Schema.org & EAA)',
    bookRefLabel: 'Titre ou ISBN-13 (optionnel, pour nommer le fichier CSV)',
    bookRefPh: 'ex. 9782123456789 ou Mon roman',
    amLabel: 'Modes d’accès (schema:accessMode)',
    amsLabel: 'Modes suffisants (schema:accessModeSufficient)',
    featLabel: 'Fonctionnalités d’accessibilité (schema:accessibilityFeature)',
    hazLabel: 'Risques sensoriels (schema:accessibilityHazard → ONIX 143)',
    confLabel: 'Conformité visée (dcterms:conformsTo)',
    confNone: 'Non déclaré',
    exLabel: 'Dérogation EAA (a11y:exemption)',
    sumLabel: 'Résumé en langage clair (schema:accessibilitySummary → code 00)',
    prefillSum: 'Générer un résumé cohérent',
    certSummary: 'Évaluateur / certification (optionnel → codes 88, 90, 93, 94)',
    certBy: 'Évalué ou certifié par (a11y:certifiedBy)',
    certCr: 'Accréditation ou URL certificateur (a11y:certifierCredential)',
    certRp: 'URL du rapport d’accessibilité (a11y:certifierReport)',
    onixTitle: '2. ONIX 3.0 / 3.1 — Codelist 196 & 143',
    onixCodes: '{count} code(s) Codelist 196 généré(s)',
    onixWarn: 'Points d’attention détectés',
    onixXmlLabel: 'Extrait XML <DescriptiveDetail> prêt à coller',
    copyOnix: 'Copier XML ONIX',
    dlCsv: 'Télécharger CSV distributeur',
    opfTitle: '3. Balises Schema.org pour content.opf',
    copyOpf: 'Copier balises OPF',
    dgTitle: '4. Aperçu fiche libraire — W3C Display Guide 2.1',
    copied: 'Copié ✓',
    copyErr: 'Copie bloquée par le navigateur',
    presetLoaded: 'Préréglage « {name} » chargé.',
    csvDownloaded: 'Fichier {name} téléchargé.',
    am: {
      textual: 'Texte',
      visual: 'Visuel (images, schémas)',
      auditory: 'Audio',
      tactile: 'Tactile / braille',
    },
    ams: {
      textual: 'Texte seul suffisant (lisible sans la vue)',
      'textual,visual': 'Texte et visuels nécessaires',
      visual: 'Visuel uniquement',
      auditory: 'Audio seul suffisant',
    },
    feat: {
      structuralNavigation: 'Navigation par titres (code 29)',
      tableOfContents: 'Table des matières (code 11)',
      readingOrder: 'Ordre de lecture logique (code 13)',
      alternativeText: 'Textes alternatifs courts (code 14)',
      longDescription: 'Descriptions longues (code 15)',
      displayTransformability: 'Mise en page adaptable (code 36)',
      unlocked: 'Sans blocage de synthèse vocale / DRM bloquant (code 10)',
      ARIA: 'Rôles DPUB-ARIA (code 30)',
      landmarks: 'Repères structurels landmarks (code 32)',
      printPageNumbers: 'Pagination imprimée équivalente (code 19)',
      pageNavigation: 'Navigation liste de pages (code 41)',
      highContrastDisplay: 'Contrastes élevés WCAG AA (code 26)',
      languageTagging: 'Balisage linguistique (code 22)',
      MathML: 'Formules mathématiques MathML (code 17)',
      synchronizedAudioText: 'Audio synchronisé Media Overlays (code 20)',
      index: 'Index navigable (code 12)',
      bookmarks: 'Signets / repères',
    },
    haz: {
      none: 'Aucun risque sensoriel connu (ONIX 143 → 00)',
      noFlashingHazard: 'Sans flash lumineux (14)',
      noMotionSimulationHazard: 'Sans simulation de mouvement (18)',
      noSoundHazard: 'Sans effet sonore brusque (16)',
      flashing: 'Contient des flashs lumineux (13)',
      motionSimulation: 'Contient des simulations de mouvement (17)',
      sound: 'Contient des effets sonores à risque (15)',
      unknown: 'Risques non évalués (24, 25, 26)',
    },
    ex: {
      '': 'Aucune dérogation',
      'eaa-microenterprise': 'Micro-entreprise (< 10 sal., ≤ 2 M€) — code 75',
      'eaa-disproportionate-burden': 'Charge disproportionnée (5 ans) — code 76',
      'eaa-fundamental-alteration': 'Modification fondamentale — code 77',
    },
    summaryTpl: {
      base: 'Cette publication numérique EPUB 3 respecte une structure accessible.',
      txt: 'L’intégralité du contenu essentiel est lisible en texte, en synthèse vocale ou sur plage braille.',
      alt: 'Les images informatives disposent de textes alternatifs.',
      math: 'Les formules mathématiques sont encodées en MathML accessible.',
      noHaz: 'Aucun risque sensoriel connu (ni flash, ni mouvement, ni son brusque).',
      conf: 'Niveau de conformité visé : {level}.',
    },
  },
  en: {
    presetsTitle: '1-click editorial presets (no EPUB needed)',
    presetsSub: 'Start from a realistic profile and tailor every field — everything computes locally in your browser.',
    presets: {
      novel: 'Reflowable fiction novel',
      illustrated: 'Illustrated non-fiction with alt-text',
      academic: 'Textbook / STEM publication',
    },
    reset: 'Reset (minimal)',
    formTitle: '1. Accessibility questionnaire (Schema.org & EAA)',
    bookRefLabel: 'Title or ISBN-13 (optional, used to name the CSV file)',
    bookRefPh: 'e.g. 9780123456789 or My Novel',
    amLabel: 'Access modes (schema:accessMode)',
    amsLabel: 'Sufficient access modes (schema:accessModeSufficient)',
    featLabel: 'Accessibility features (schema:accessibilityFeature)',
    hazLabel: 'Sensory hazards (schema:accessibilityHazard → ONIX 143)',
    confLabel: 'Target conformance (dcterms:conformsTo)',
    confNone: 'Not declared',
    exLabel: 'EAA exemption (a11y:exemption)',
    sumLabel: 'Plain-language summary (schema:accessibilitySummary → code 00)',
    prefillSum: 'Generate coherent summary',
    certSummary: 'Evaluator / certifier details (optional → codes 88, 90, 93, 94)',
    certBy: 'Evaluated or certified by (a11y:certifiedBy)',
    certCr: 'Certifier credential or URL (a11y:certifierCredential)',
    certRp: 'Accessibility report URL (a11y:certifierReport)',
    onixTitle: '2. ONIX 3.0 / 3.1 — Codelist 196 & 143',
    onixCodes: '{count} Codelist 196 code(s) generated',
    onixWarn: 'Coherence notices',
    onixXmlLabel: 'Ready-to-paste <DescriptiveDetail> ONIX XML',
    copyOnix: 'Copy ONIX XML',
    dlCsv: 'Download distributor CSV',
    opfTitle: '3. Schema.org tags for content.opf',
    copyOpf: 'Copy OPF snippet',
    dgTitle: '4. Bookstore preview — W3C Display Guide 2.1',
    copied: 'Copied ✓',
    copyErr: 'Clipboard blocked by browser',
    presetLoaded: 'Preset "{name}" loaded.',
    csvDownloaded: 'Downloaded {name}.',
    am: {
      textual: 'Textual',
      visual: 'Visual (images, diagrams)',
      auditory: 'Auditory',
      tactile: 'Tactile / braille',
    },
    ams: {
      textual: 'Text alone sufficient (readable without sight)',
      'textual,visual': 'Text and visuals both required',
      visual: 'Visual only',
      auditory: 'Audio alone sufficient',
    },
    feat: {
      structuralNavigation: 'Heading navigation (code 29)',
      tableOfContents: 'Table of contents (code 11)',
      readingOrder: 'Logical reading order (code 13)',
      alternativeText: 'Short alternative text (code 14)',
      longDescription: 'Extended descriptions (code 15)',
      displayTransformability: 'Reflowable / adjustable display (code 36)',
      unlocked: 'No technical lock blocking assistive tech (code 10)',
      ARIA: 'DPUB-ARIA roles (code 30)',
      landmarks: 'Structural landmarks (code 32)',
      printPageNumbers: 'Print-equivalent page numbers (code 19)',
      pageNavigation: 'Page-list navigation (code 41)',
      highContrastDisplay: 'High contrast WCAG AA (code 26)',
      languageTagging: 'Language tagging (code 22)',
      MathML: 'Accessible MathML formulas (code 17)',
      synchronizedAudioText: 'Synchronized audio / Media Overlays (code 20)',
      index: 'Navigable index (code 12)',
      bookmarks: 'Bookmarks',
    },
    haz: {
      none: 'No known sensory hazards (ONIX 143 → 00)',
      noFlashingHazard: 'No flashing hazard (14)',
      noMotionSimulationHazard: 'No motion simulation hazard (18)',
      noSoundHazard: 'No sound hazard (16)',
      flashing: 'Flashing content (13)',
      motionSimulation: 'Motion simulation hazard (17)',
      sound: 'Sound hazard (15)',
      unknown: 'Hazards not evaluated (24, 25, 26)',
    },
    ex: {
      '': 'No exemption',
      'eaa-microenterprise': 'Microenterprise (< 10 staff, ≤ €2M) — code 75',
      'eaa-disproportionate-burden': 'Disproportionate burden (5 years) — code 76',
      'eaa-fundamental-alteration': 'Fundamental alteration — code 77',
    },
    summaryTpl: {
      base: 'This EPUB 3 publication provides structured accessibility features.',
      txt: 'All essential content is readable as text, read-aloud speech, or dynamic braille.',
      alt: 'Informative images include alternative text descriptions.',
      math: 'Mathematical formulas are encoded as accessible MathML.',
      noHaz: 'Confirmed free of flashing, motion simulation, and sound hazards.',
      conf: 'Target conformance: {level}.',
    },
  },
} as const;

function pick(t: LocalizedText, locale: Locale): string {
  return t[locale] || t.fr || t.en;
}

function buildPreset(id: PresetId, locale: Locale): A11yMetadata {
  if (id === 'novel') {
    return {
      accessMode: ['textual'],
      accessModeSufficient: ['textual'],
      accessibilityFeature: [
        'structuralNavigation',
        'tableOfContents',
        'readingOrder',
        'displayTransformability',
        'unlocked',
      ],
      accessibilityHazard: ['none'],
      accessibilitySummary:
        locale === 'fr'
          ? 'Roman EPUB 3 reflowable intégralement lisible en texte, synthèse vocale et plage braille. Navigation par chapitres, mise en page adaptable et aucun risque sensoriel connu.'
          : 'Reflowable EPUB 3 fiction title fully readable in text, read-aloud speech, and dynamic braille. Chapter navigation, adjustable display, and no known sensory hazards.',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.1 Level AA',
      certifiedBy: null,
      certifierCredential: null,
      certifierReport: null,
      exemption: null,
    };
  }
  if (id === 'illustrated') {
    return {
      accessMode: ['textual', 'visual'],
      accessModeSufficient: ['textual'],
      accessibilityFeature: [
        'structuralNavigation',
        'tableOfContents',
        'readingOrder',
        'alternativeText',
        'longDescription',
        'displayTransformability',
        'printPageNumbers',
        'ARIA',
        'unlocked',
      ],
      accessibilityHazard: ['none'],
      accessibilitySummary:
        locale === 'fr'
          ? 'Essai illustré EPUB 3 conforme WCAG 2.1 AA : toutes les illustrations informatives disposent de textes alternatifs et de descriptions longues, avec pagination équivalente à l’édition imprimée.'
          : 'Illustrated EPUB 3 non-fiction meeting WCAG 2.1 AA: all informative figures include short and extended text descriptions, with print-equivalent page numbering.',
      conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.1 Level AA',
      certifiedBy: null,
      certifierCredential: null,
      certifierReport: null,
      exemption: null,
    };
  }
  return {
    accessMode: ['textual', 'visual'],
    accessModeSufficient: ['textual'],
    accessibilityFeature: [
      'structuralNavigation',
      'tableOfContents',
      'readingOrder',
      'alternativeText',
      'longDescription',
      'MathML',
      'printPageNumbers',
      'pageNavigation',
      'index',
      'landmarks',
      'ARIA',
      'displayTransformability',
      'highContrastDisplay',
      'languageTagging',
      'unlocked',
    ],
    accessibilityHazard: ['none'],
    accessibilitySummary:
      locale === 'fr'
        ? 'Ouvrage scolaire / scientifique EPUB 3 accessible : formules en MathML, schémas décrits, index, repères structurels, pagination imprimée et contrastes WCAG 2.1 AA.'
        : 'Accessible STEM / textbook EPUB 3: MathML equations, described diagrams, navigable index, structural landmarks, print page list, and WCAG 2.1 AA contrast.',
    conformsTo: 'EPUB Accessibility 1.1 - WCAG 2.1 Level AA',
    certifiedBy: null,
    certifierCredential: null,
    certifierReport: null,
    exemption: null,
  };
}

function cloneMeta(m: A11yMetadata): A11yMetadata {
  return {
    ...m,
    accessMode: [...m.accessMode],
    accessModeSufficient: [...m.accessModeSufficient],
    accessibilityFeature: [...m.accessibilityFeature],
    accessibilityHazard: [...m.accessibilityHazard],
  };
}

function toggleList(list: string[], value: string, checked: boolean): string[] {
  const next = list.filter((item) => item !== value);
  if (checked) next.push(value);
  return next;
}

function updateHazards(current: string[], value: string, checked: boolean): string[] {
  if (!checked) return current.filter((h) => h !== value);
  if (value === 'none' || value === 'unknown') return [value];
  const opposite: Record<string, string> = {
    flashing: 'noFlashingHazard',
    noFlashingHazard: 'flashing',
    motionSimulation: 'noMotionSimulationHazard',
    noMotionSimulationHazard: 'motionSimulation',
    sound: 'noSoundHazard',
    noSoundHazard: 'sound',
  };
  const opp = opposite[value];
  return [
    ...current.filter((h) => h !== 'none' && h !== 'unknown' && h !== value && h !== opp),
    value,
  ];
}

function composeSummary(meta: A11yMetadata, locale: Locale): string {
  const t = COPY[locale].summaryTpl;
  const parts: string[] = [t.base];
  if (meta.accessModeSufficient.includes('textual')) parts.push(t.txt);
  if (meta.accessibilityFeature.includes('alternativeText')) parts.push(t.alt);
  if (meta.accessibilityFeature.includes('MathML')) parts.push(t.math);
  const safe =
    meta.accessibilityHazard.includes('none') ||
    (['noFlashingHazard', 'noMotionSimulationHazard', 'noSoundHazard'] as const).every((h) =>
      meta.accessibilityHazard.includes(h),
    );
  if (safe) parts.push(t.noHaz);
  if (meta.conformsTo) parts.push(t.conf.replace('{level}', meta.conformsTo));
  return parts.join(' ');
}

function bootstrapOnixStandalone(): void {
  const locale = mountPageChrome({ page: 'onix', locale: detectPageLocale() });
  const root = document.getElementById('onix-app');
  if (!root) return;

  const c = COPY[locale];
  let working: A11yMetadata = buildPreset('novel', locale);
  let activePreset: PresetId | null = 'novel';
  let bookRef = '';

  const live = el('div', {
    className: 'sr-only',
    attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
  const announce = (msg: string) => {
    live.textContent = '';
    globalThis.requestAnimationFrame(() => {
      live.textContent = msg;
    });
  };

  const outputsWrap = el('div', { className: 'stack' });
  const presetButtons = new Map<PresetId, HTMLButtonElement>();
  const checkboxInputs = new Map<string, HTMLInputElement>();

  let conformsSel: HTMLSelectElement;
  let exSel: HTMLSelectElement;
  let sumTa: HTMLTextAreaElement;
  let certByInput: HTMLInputElement;
  let certCrInput: HTMLInputElement;
  let certRpInput: HTMLInputElement;

  const syncFormInputs = () => {
    for (const [key, cb] of checkboxInputs.entries()) {
      if (key.startsWith('am:')) cb.checked = working.accessMode.includes(key.slice(3));
      else if (key.startsWith('ams:')) cb.checked = working.accessModeSufficient.includes(key.slice(4));
      else if (key.startsWith('feat:')) cb.checked = working.accessibilityFeature.includes(key.slice(5));
      else if (key.startsWith('haz:')) cb.checked = working.accessibilityHazard.includes(key.slice(4));
    }
    conformsSel.value = working.conformsTo ?? '';
    exSel.value = working.exemption ?? '';
    sumTa.value = working.accessibilitySummary;
    certByInput.value = working.certifiedBy ?? '';
    certCrInput.value = working.certifierCredential ?? '';
    certRpInput.value = working.certifierReport ?? '';
    for (const [pid, b] of presetButtons.entries()) {
      b.setAttribute('aria-pressed', String(activePreset === pid));
    }
  };

  const renderOutputs = () => {
    const onix = buildOnix196Export(working, locale);
    const card = buildDisplayGuideCard(working);

    const makeCopyBtn = (label: string, payload: string, cls: string, testId: string) => {
      const b = btn(
        label,
        async () => {
          const ok = await copyToClipboard(payload);
          const fb = ok ? c.copied : c.copyErr;
          b.textContent = fb;
          announce(fb);
          globalThis.setTimeout(() => {
            b.textContent = label;
          }, 2000);
        },
        { cls, testId },
      );
      return b;
    };

    const onixSection = el(
      'section',
      {
        className: 'card stack-sm',
        attrs: { 'aria-labelledby': 'onix-out-h', 'data-testid': 'onix-standalone-output' },
      },
      el('h2', { id: 'onix-out-h', text: c.onixTitle }),
      onix.warnings.length > 0
        ? el(
            'div',
            { className: 'callout callout-warning small', attrs: { role: 'status' } },
            el('strong', { text: c.onixWarn }),
            el('ul', { className: 'compact-list' }, ...onix.warnings.map((w) => el('li', { text: pick(w, locale) }))),
          )
        : null,
      el('p', {
        className: 'small muted',
        text: c.onixCodes.replace('{count}', String(onix.codes.length)),
      }),
      el(
        'ul',
        { className: 'onix-codes-list', attrs: { 'data-testid': 'standalone-onix-codes' } },
        ...onix.codes.map((entry) =>
          el('li', {
            className: 'badge badge-neutral',
            text: `${entry.code} — ${pick(entry.label, locale)}`,
          }),
        ),
      ),
      el(
        'div',
        { className: 'row-wrap' },
        makeCopyBtn(c.copyOnix, onix.xmlSnippet, 'btn-sm btn-primary', 'standalone-copy-onix'),
        btn(
          c.dlCsv,
          () => {
            const slug = slugifyFilename(bookRef || 'clairepub', 'clairepub');
            const filename = `${slug}-onix196.csv`;
            downloadTextFile(onix.csvContent, filename, 'text/csv;charset=utf-8');
            announce(c.csvDownloaded.replace('{name}', filename));
          },
          { cls: 'btn-sm', testId: 'standalone-download-csv' },
        ),
      ),
      el('p', { className: 'small muted', text: c.onixXmlLabel }),
      el('pre', {
        className: 'code-block',
        text: onix.xmlSnippet,
        attrs: { tabindex: '0', 'aria-label': c.onixXmlLabel, 'data-testid': 'standalone-onix-xml' },
      }),
    );

    const opfSection = el(
      'section',
      {
        className: 'card stack-sm',
        attrs: { 'aria-labelledby': 'opf-out-h', 'data-testid': 'opf-standalone-output' },
      },
      el('h2', { id: 'opf-out-h', text: c.opfTitle }),
      el(
        'div',
        { className: 'row-wrap' },
        makeCopyBtn(c.copyOpf, onix.opfMetadataSnippet, 'btn-sm', 'standalone-copy-opf'),
      ),
      el('pre', {
        className: 'code-block',
        text: onix.opfMetadataSnippet,
        attrs: { tabindex: '0', 'aria-label': c.opfTitle, 'data-testid': 'standalone-opf-snippet' },
      }),
    );

    const lvlVar =
      card.conformanceLevel === 'aa' || card.conformanceLevel === 'aaa'
        ? 'pass'
        : card.conformanceLevel === 'a' || card.conformanceLevel === 'exempt'
          ? 'info'
          : 'warning';

    const dgSection = el(
      'section',
      {
        className: 'display-guide-card',
        attrs: { 'aria-labelledby': 'dg-out-h', 'data-testid': 'standalone-display-guide' },
      },
      el(
        'div',
        { className: 'row-wrap' },
        el('h2', { id: 'dg-out-h', text: c.dgTitle }),
        badge(pick(card.conformanceBadge, locale), lvlVar),
      ),
      el('p', { text: pick(card.headline, locale) }),
      card.summary ? el('p', { className: 'small', text: card.summary }) : null,
      ...card.sections.map((sec) =>
        el(
          'div',
          { className: 'dg-section' },
          el('h3', { className: 'dg-subhead', text: pick(sec.heading, locale) }),
          el(
            'ul',
            { className: 'dg-list' },
            ...sec.statements.map((st) => {
              const sym =
                st.status === 'positive'
                  ? '✓'
                  : st.status === 'warning'
                    ? '!'
                    : st.status === 'unknown'
                      ? '?'
                      : '·';
              return el(
                'li',
                { className: 'dg-item' },
                el('span', { text: sym, attrs: { 'aria-hidden': 'true' } }),
                el(
                  'span',
                  undefined,
                  pick(st.label, locale),
                  st.detail
                    ? el('span', { className: 'small muted', text: ` — ${pick(st.detail, locale)}` })
                    : null,
                ),
              );
            }),
          ),
        ),
      ),
    );

    outputsWrap.replaceChildren(onixSection, opfSection, dgSection);
  };

  // Presets bar
  const presetOrder: PresetId[] = ['novel', 'illustrated', 'academic'];
  const presetBar = el(
    'section',
    { className: 'card stack-sm', attrs: { 'aria-labelledby': 'presets-h' } },
    el('h2', { id: 'presets-h', text: c.presetsTitle }),
    el('p', { className: 'small muted', text: c.presetsSub }),
    el(
      'div',
      { className: 'preset-bar' },
      ...presetOrder.map((pid) => {
        const b = el('button', {
          className: 'pill-btn',
          text: c.presets[pid],
          attrs: {
            type: 'button',
            'aria-pressed': String(activePreset === pid),
            'data-testid': `preset-${pid}`,
          },
          on: {
            click: () => {
              working = buildPreset(pid, locale);
              activePreset = pid;
              syncFormInputs();
              renderOutputs();
              announce(c.presetLoaded.replace('{name}', c.presets[pid]));
            },
          },
        });
        presetButtons.set(pid, b);
        return b;
      }),
      btn(
        c.reset,
        () => {
          working = cloneMeta(createDefaultA11yMetadata());
          activePreset = null;
          syncFormInputs();
          renderOutputs();
        },
        { cls: 'btn-sm', testId: 'standalone-reset-btn' },
      ),
    ),
  );

  // Guided form
  const form = el('form', {
    className: 'card stack-sm',
    attrs: { 'aria-labelledby': 'onix-form-h' },
    on: { submit: (e) => e.preventDefault() },
  });
  form.appendChild(el('h2', { id: 'onix-form-h', text: c.formTitle }));

  const bookRefInput = el('input', {
    id: 'onix-book-ref',
    attrs: { type: 'text', placeholder: c.bookRefPh },
    on: {
      input: () => {
        bookRef = bookRefInput.value.trim();
      },
    },
  });
  form.appendChild(field('onix-book-ref', c.bookRefLabel, bookRefInput));

  const makeCheckGroup = <T extends string>(
    legend: string,
    keyPrefix: string,
    items: readonly T[],
    labels: Record<T, string>,
    isChecked: (v: T) => boolean,
    onChange: (v: T, checked: boolean) => void,
  ) =>
    el(
      'fieldset',
      { className: 'form-group' },
      el('legend', { text: legend }),
      el(
        'div',
        { className: 'check-list' },
        ...items.map((v) => {
          const id = `ox-${keyPrefix}-${v.replace(',', '-')}`;
          const cb = el('input', {
            id,
            attrs: { type: 'checkbox', checked: isChecked(v) },
            on: {
              change: () => {
                activePreset = null;
                onChange(v, cb.checked);
                for (const b of presetButtons.values()) b.setAttribute('aria-pressed', 'false');
                renderOutputs();
              },
            },
          });
          checkboxInputs.set(`${keyPrefix}:${v}`, cb);
          return el('label', { className: 'check-option', attrs: { for: id } }, cb, el('span', { text: labels[v] }));
        }),
      ),
    );

  form.append(
    makeCheckGroup(c.amLabel, 'am', ACCESS_MODES, c.am, (v) => working.accessMode.includes(v), (v, on) => {
      working.accessMode = toggleList(working.accessMode, v, on);
    }),
    makeCheckGroup(
      c.amsLabel,
      'ams',
      ACCESS_SUFFICIENT,
      c.ams,
      (v) => working.accessModeSufficient.includes(v),
      (v, on) => {
        working.accessModeSufficient = toggleList(working.accessModeSufficient, v, on);
      },
    ),
    makeCheckGroup(
      c.featLabel,
      'feat',
      FEATURES,
      c.feat,
      (v) => working.accessibilityFeature.includes(v),
      (v, on) => {
        working.accessibilityFeature = toggleList(working.accessibilityFeature, v, on);
      },
    ),
    makeCheckGroup(
      c.hazLabel,
      'haz',
      HAZARDS,
      c.haz,
      (v) => working.accessibilityHazard.includes(v),
      (v, on) => {
        working.accessibilityHazard = updateHazards(working.accessibilityHazard, v, on);
        for (const h of HAZARDS) {
          const input = checkboxInputs.get(`haz:${h}`);
          if (input) input.checked = working.accessibilityHazard.includes(h);
        }
      },
    ),
  );

  conformsSel = el(
    'select',
    {
      id: 'ox-conforms',
      on: {
        change: () => {
          activePreset = null;
          working.conformsTo = conformsSel.value || null;
          for (const b of presetButtons.values()) b.setAttribute('aria-pressed', 'false');
          renderOutputs();
        },
      },
    },
    ...CONFORMS.map(([val, lbl]) =>
      el('option', { text: lbl || c.confNone, attrs: { value: val, selected: (working.conformsTo ?? '') === val } }),
    ),
  );

  exSel = el(
    'select',
    {
      id: 'ox-exemption',
      on: {
        change: () => {
          activePreset = null;
          working.exemption = exSel.value || null;
          for (const b of presetButtons.values()) b.setAttribute('aria-pressed', 'false');
          renderOutputs();
        },
      },
    },
    ...EXEMPTIONS.map((val) =>
      el('option', { text: c.ex[val], attrs: { value: val, selected: (working.exemption ?? '') === val } }),
    ),
  );

  sumTa = el('textarea', {
    id: 'ox-summary',
    attrs: { rows: '3' },
    on: {
      input: () => {
        working.accessibilitySummary = sumTa.value;
        renderOutputs();
      },
    },
  });
  sumTa.value = working.accessibilitySummary;

  certByInput = el('input', {
    id: 'ox-cert-by',
    attrs: { type: 'text' },
    on: {
      input: () => {
        working.certifiedBy = certByInput.value.trim() || null;
        renderOutputs();
      },
    },
  });

  certCrInput = el('input', {
    id: 'ox-cert-cr',
    attrs: { type: 'text' },
    on: {
      input: () => {
        working.certifierCredential = certCrInput.value.trim() || null;
        renderOutputs();
      },
    },
  });

  certRpInput = el('input', {
    id: 'ox-cert-rp',
    attrs: { type: 'url', placeholder: 'https://…' },
    on: {
      input: () => {
        working.certifierReport = certRpInput.value.trim() || null;
        renderOutputs();
      },
    },
  });

  form.append(
    field('ox-conforms', c.confLabel, conformsSel),
    field('ox-exemption', c.exLabel, exSel),
    el(
      'div',
      { className: 'stack-sm' },
      field('ox-summary', c.sumLabel, sumTa),
      el(
        'div',
        undefined,
        btn(
          c.prefillSum,
          () => {
            working.accessibilitySummary = composeSummary(working, locale);
            sumTa.value = working.accessibilitySummary;
            renderOutputs();
          },
          { cls: 'btn-sm', testId: 'standalone-prefill-summary' },
        ),
      ),
    ),
    el(
      'details',
      { className: 'diff-details' },
      el('summary', { text: c.certSummary }),
      el(
        'div',
        { className: 'stack-sm' },
        field('ox-cert-by', c.certBy, certByInput),
        field('ox-cert-cr', c.certCr, certCrInput),
        field('ox-cert-rp', c.certRp, certRpInput),
      ),
    ),
  );

  renderOutputs();
  root.replaceChildren(
    live,
    el('div', { className: 'stack' }, presetBar, el('div', { className: 'metadata-layout' }, form, outputsWrap)),
  );
}

bootstrapOnixStandalone();
