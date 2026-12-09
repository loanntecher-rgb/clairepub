import { strFromU8 } from 'fflate';
import type {
  AuditCategory,
  AuditCategorySummary,
  AuditIssue,
  AuditReport,
  AuditRuleId,
  EpubArchive,
  LocalizedText,
  ManualCheckItem,
  RuleSummary,
} from '../types/epub';
import { analyzeCssContrast } from './contrast';
import { getEpubType, getXmlLang, parseStrictXml, XHTML_NS } from './epub-parser';

/**
 * Standard EPUB 3 `epub:type` to DPUB-ARIA `role` mapping.
 */
export const DPUB_ARIA_MAP: Record<string, string> = {
  chapter: 'doc-chapter',
  footnote: 'doc-footnote',
  endnotes: 'doc-endnotes',
  toc: 'doc-toc',
  bibliography: 'doc-bibliography',
  glossary: 'doc-glossary',
  epigraph: 'doc-epigraph',
  part: 'doc-part',
  pagebreak: 'doc-pagebreak',
};

/** 500 KiB sobriety threshold for individual raster/media images (Qualebook eco-design) */
export const HEAVY_IMAGE_THRESHOLD_BYTES = 500 * 1024;

const BCP47_REGEX = /^[a-zA-Z]{2,3}(?:-[a-zA-Z]{4})?(?:-(?:[a-zA-Z]{2}|\d{3}))?(?:-[a-zA-Z0-9]{4,8})*$/;

const GENERIC_LINK_LABELS = new Set([
  'cliquez ici',
  'cliquer ici',
  'ici',
  'en savoir plus',
  'lire la suite',
  'voir plus',
  'voir ici',
  'lien',
  'ce lien',
  'click here',
  'here',
  'read more',
  'learn more',
  'more',
  'more info',
  'link',
  'this link',
]);

interface RuleDefinition {
  ruleId: AuditRuleId;
  category: AuditCategory;
  weight: number;
  standardRef: string;
  title: LocalizedText;
}

/**
 * All 22 deterministic rules across 6 categories (4 + 4 + 4 + 4 + 4 + 2 = 22).
 */
export const AUDIT_RULES: readonly RuleDefinition[] = [
  // 1. OCF & Structure (4)
  {
    ruleId: 'ocf-mimetype',
    category: 'ocf',
    weight: 6,
    standardRef: 'EPUB OCF 3.3 §4.3',
    title: {
      fr: 'Entrée ZIP mimetype conforme OCF (offset 0, non compressée)',
      en: 'OCF-compliant ZIP mimetype entry (offset 0, uncompressed)',
    },
  },
  {
    ruleId: 'ocf-epub-version',
    category: 'ocf',
    weight: 5,
    standardRef: 'EPUB 3.3 / EPUB A11y 1.1',
    title: {
      fr: 'Format EPUB 3 requis pour la remédiation',
      en: 'EPUB 3 format required for remediation',
    },
  },
  {
    ruleId: 'ocf-fixed-layout',
    category: 'ocf',
    weight: 5,
    standardRef: 'EPUB A11y 1.1 / EAA',
    title: {
      fr: 'Mise en page adaptable (Reflowable vs Fixed-Layout)',
      en: 'Reflowable layout (Reflowable vs Fixed-Layout)',
    },
  },
  {
    ruleId: 'ocf-xml-wellformed',
    category: 'ocf',
    weight: 7,
    standardRef: 'EPUB 3.3 Core / XML 1.0',
    title: {
      fr: 'Validité XML stricte (container, OPF, NAV, XHTML)',
      en: 'Strict XML well-formedness (container, OPF, NAV, XHTML)',
    },
  },

  // 2. Language & Headings (4)
  {
    ruleId: 'lang-opf-declared',
    category: 'language-headings',
    weight: 5,
    standardRef: 'WCAG 2.1 SC 3.1.1 / EPUB 3.3',
    title: {
      fr: 'Langue principale dc:language déclarée dans content.opf',
      en: 'Primary dc:language declared in content.opf',
    },
  },
  {
    ruleId: 'lang-html-declared',
    category: 'language-headings',
    weight: 5,
    standardRef: 'WCAG 2.1 SC 3.1.1 / EPUB A11y 1.1',
    title: {
      fr: 'Attributs lang et xml:lang présents sur <html>',
      en: 'lang and xml:lang attributes present on <html>',
    },
  },
  {
    ruleId: 'doc-title-present',
    category: 'language-headings',
    weight: 4,
    standardRef: 'WCAG 2.1 SC 2.4.2',
    title: {
      fr: 'Balise <title> non vide sur chaque document du spine',
      en: 'Non-empty <title> in every spine document',
    },
  },
  {
    ruleId: 'headings-hierarchy',
    category: 'language-headings',
    weight: 5,
    standardRef: 'WCAG 2.1 SC 1.3.1 / 2.4.6',
    title: {
      fr: 'Hiérarchie des titres h1–h6 sans saut de niveau',
      en: 'Heading hierarchy h1–h6 without skipped levels',
    },
  },

  // 3. Navigation & DPUB-ARIA (4)
  {
    ruleId: 'nav-toc-present',
    category: 'navigation-aria',
    weight: 6,
    standardRef: 'EPUB 3.3 Navigation / WCAG 2.4.5',
    title: {
      fr: 'Document de navigation nav.xhtml avec table des matières (toc)',
      en: 'Navigation document nav.xhtml with table of contents (toc)',
    },
  },
  {
    ruleId: 'nav-landmarks-present',
    category: 'navigation-aria',
    weight: 4,
    standardRef: 'EPUB A11y 1.1 / Qualebook',
    title: {
      fr: 'Repères de navigation (landmarks) présents dans nav.xhtml',
      en: 'Navigation landmarks present in nav.xhtml',
    },
  },
  {
    ruleId: 'nav-pagelist-recommended',
    category: 'navigation-aria',
    weight: 0, // Informational recommendation when print pagination exists
    standardRef: 'EPUB A11y 1.1 (Page Navigation)',
    title: {
      fr: 'Liste des pages (page-list) si édition imprimée de référence',
      en: 'Page list (page-list) recommended if print counterpart exists',
    },
  },
  {
    ruleId: 'aria-epub-type-role',
    category: 'navigation-aria',
    weight: 5,
    standardRef: 'DPUB-ARIA 1.0 / EPUB A11y 1.1',
    title: {
      fr: 'Correspondance epub:type ↔ attribut role DPUB-ARIA',
      en: 'epub:type ↔ DPUB-ARIA role correspondence',
    },
  },

  // 4. Images, Tables & Links (4)
  {
    ruleId: 'img-alt-missing',
    category: 'media-tables-links',
    weight: 7,
    standardRef: 'WCAG 2.1 SC 1.1.1',
    title: {
      fr: 'Attribut alt présent sur toutes les images',
      en: 'alt attribute present on all images',
    },
  },
  {
    ruleId: 'img-alt-suspect',
    category: 'media-tables-links',
    weight: 4,
    standardRef: 'WCAG 2.1 SC 1.1.1 / Qualebook',
    title: {
      fr: 'Qualité des alt (aucun nom de fichier, images décoratives marquées)',
      en: 'Alt text quality (no filenames, decorative images explicitly marked)',
    },
  },
  {
    ruleId: 'table-headers-scope',
    category: 'media-tables-links',
    weight: 5,
    standardRef: 'WCAG 2.1 SC 1.3.1',
    title: {
      fr: 'Tableaux de données structurés avec <th scope>',
      en: 'Data tables structured with <th scope> headers',
    },
  },
  {
    ruleId: 'links-meaningful-text',
    category: 'media-tables-links',
    weight: 4,
    standardRef: 'WCAG 2.1 SC 2.4.4',
    title: {
      fr: 'Intitulés de liens explicites (ni vides, ni génériques)',
      en: 'Meaningful link labels (no empty or generic links)',
    },
  },

  // 5. Schema.org Accessibility Metadata (4)
  {
    ruleId: 'meta-access-mode',
    category: 'metadata-schema',
    weight: 4,
    standardRef: 'EPUB A11y 1.1 (Discovery)',
    title: {
      fr: 'Métadonnées schema:accessMode et schema:accessModeSufficient',
      en: 'schema:accessMode and schema:accessModeSufficient metadata',
    },
  },
  {
    ruleId: 'meta-accessibility-feature',
    category: 'metadata-schema',
    weight: 4,
    standardRef: 'EPUB A11y 1.1 (Discovery)',
    title: {
      fr: 'Métadonnée schema:accessibilityFeature déclarée',
      en: 'schema:accessibilityFeature metadata declared',
    },
  },
  {
    ruleId: 'meta-accessibility-hazard',
    category: 'metadata-schema',
    weight: 4,
    standardRef: 'EPUB A11y 1.1 (Discovery)',
    title: {
      fr: 'Métadonnée schema:accessibilityHazard déclarée',
      en: 'schema:accessibilityHazard metadata declared',
    },
  },
  {
    ruleId: 'meta-summary-conforms',
    category: 'metadata-schema',
    weight: 4,
    standardRef: 'EPUB A11y 1.1 / EAA',
    title: {
      fr: 'Résumé schema:accessibilitySummary et déclaration dcterms:conformsTo',
      en: 'schema:accessibilitySummary and dcterms:conformsTo declaration',
    },
  },

  // 6. CSS Contrast & Qualebook Sobriety (2)
  {
    ruleId: 'css-color-contrast',
    category: 'contrast-sobriety',
    weight: 5,
    standardRef: 'WCAG 2.1 SC 1.4.3',
    title: {
      fr: 'Contrastes CSS conformes WCAG AA (4,5:1 normal / 3:1 titres)',
      en: 'CSS color contrast meets WCAG AA (4.5:1 normal / 3:1 large text)',
    },
  },
  {
    ruleId: 'sobriety-asset-weight',
    category: 'contrast-sobriety',
    weight: 2,
    standardRef: 'Qualebook Eco-conception',
    title: {
      fr: 'Sobriété des médias (images ≤ 500 Ko et poids global maîtrisé)',
      en: 'Media sobriety (images ≤ 500 KB and controlled archive weight)',
    },
  },
] as const;

const MANUAL_CHECKS: ManualCheckItem[] = [
  {
    id: 'manual-alt-relevance',
    standardRef: 'WCAG 2.1 SC 1.1.1',
    title: {
      fr: 'Pertinence éditoriale des textes alternatifs',
      en: 'Editorial accuracy of alternative texts',
    },
    description: {
      fr: 'Vérifier que chaque texte alternatif décrit fidèlement l’information véhiculée par l’image (graphiques, cartes, schémas) et que les images marquées décoratives ne portent aucune information utile.',
      en: 'Verify that every alt text accurately conveys the information shown in the image (charts, maps, diagrams) and that images marked decorative carry no essential meaning.',
    },
    verificationMethod: {
      fr: 'Relecture humaine dans l’Atelier Alt-Text ou via le fichier CSV auteur.',
      en: 'Human review inside the Alt-Text Studio or via the exported author CSV.',
    },
  },
  {
    id: 'manual-reading-order',
    standardRef: 'WCAG 2.1 SC 1.3.2',
    title: {
      fr: 'Ordre logique de lecture et notes de bas de page',
      en: 'Logical reading order and footnote navigation',
    },
    description: {
      fr: 'Écouter les chapitres clés, encadrés et renvois de notes avec un lecteur d’écran (NVDA, VoiceOver ou Thorium Reader) pour confirmer que l’ordre vocalisé correspond au sens éditorial.',
      en: 'Listen to key chapters, sidebars, and footnote links with a screen reader (NVDA, VoiceOver, or Thorium Reader) to confirm the spoken order matches editorial intent.',
    },
    verificationMethod: {
      fr: 'Test manuel dans Thorium Reader + NVDA / VoiceOver.',
      en: 'Manual test in Thorium Reader + NVDA / VoiceOver.',
    },
  },
  {
    id: 'manual-lang-changes',
    standardRef: 'WCAG 2.1 SC 3.1.2',
    title: {
      fr: 'Changements de langue en cours de texte',
      en: 'Inline language shifts within passages',
    },
    description: {
      fr: 'S’assurer que les citations ou expressions en langue étrangère portent un attribut lang/xml:lang sur l’élément englobant (<span>, <blockquote>) afin d’éviter une prononciation erronée.',
      en: 'Ensure foreign-language quotes or phrases carry lang/xml:lang attributes on their enclosing element (<span>, <blockquote>) for accurate speech synthesis.',
    },
    verificationMethod: {
      fr: 'Relecture éditoriale ciblée des citations étrangères.',
      en: 'Targeted editorial review of foreign-language excerpts.',
    },
  },
  {
    id: 'manual-visual-reflow-contrast',
    standardRef: 'WCAG 2.1 SC 1.4.3 / 1.4.4 / 1.4.12',
    title: {
      fr: 'Contrastes sur images, mode nuit et agrandissement du texte',
      en: 'Text-over-image contrast, night mode, and text resizing',
    },
    description: {
      fr: 'Contrôler les textes incrustés dans des images (non mesurables par CSS) et vérifier la lisibilité en mode sombre, sépia et zoom 200 % dans une liseuse conforme.',
      en: 'Inspect text embedded inside images (not detectable via CSS) and verify legibility in dark mode, sepia mode, and 200% zoom in a compliant reader.',
    },
    verificationMethod: {
      fr: 'Inspection visuelle dans Thorium Reader / Apple Books (thèmes clair, sépia, nuit).',
      en: 'Visual inspection in Thorium Reader / Apple Books (light, sepia, dark themes).',
    },
  },
  {
    id: 'manual-epubcheck-final',
    standardRef: 'EPUB 3.3 / EPUBCheck / Ace by DAISY',
    title: {
      fr: 'Validation technique finale avant diffusion libraire',
      en: 'Final technical validation prior to retail distribution',
    },
    description: {
      fr: 'Passer le fichier *-accessible.epub final dans EPUBCheck (et Ace by DAISY si disponible) avant livraison distributeur. ClairEPUB est un atelier technique et ne délivre pas de certification juridique.',
      en: 'Run the final *-accessible.epub through EPUBCheck (and Ace by DAISY if available) before distributor delivery. ClairEPUB is a technical workbench and does not issue legal certification.',
    },
    verificationMethod: {
      fr: 'Commande `epubcheck livre-accessible.epub` ou contrôle Ace by DAISY.',
      en: 'Run `epubcheck book-accessible.epub` or Ace by DAISY check.',
    },
  },
];

function getRuleDef(ruleId: AuditRuleId): RuleDefinition {
  const found = AUDIT_RULES.find((r) => r.ruleId === ruleId);
  if (!found) {
    throw new Error(`Unknown audit rule id: ${ruleId}`);
  }
  return found;
}

function getElements(root: Document | Element, localName: string): Element[] {
  const list = root.getElementsByTagNameNS('*', localName);
  const out: Element[] = [];
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (el) out.push(el);
  }
  return out;
}

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function getLinkAccessibleName(anchor: Element): string {
  const ariaLabel = normalizeWhitespace(anchor.getAttribute('aria-label') ?? '');
  if (ariaLabel) return ariaLabel;

  const text = normalizeWhitespace(anchor.textContent ?? '');
  if (text) return text;

  const imgs = getElements(anchor, 'img');
  for (const img of imgs) {
    const alt = normalizeWhitespace(img.getAttribute('alt') ?? '');
    if (alt) return alt;
  }

  const titles = getElements(anchor, 'title');
  for (const t of titles) {
    const tt = normalizeWhitespace(t.textContent ?? '');
    if (tt) return tt;
  }

  return '';
}

function isImagePath(path: string, mediaType?: string): boolean {
  if (mediaType && mediaType.toLowerCase().startsWith('image/')) return true;
  return /\.(?:png|jpe?g|gif|webp|svg|bmp|tiff?|avif)$/i.test(path);
}

/**
 * Run all 22 deterministic EPUB 3 accessibility, OCF, metadata, contrast, and sobriety rules.
 */
export function auditEpub(archive: EpubArchive): AuditReport {
  const issues: AuditIssue[] = [];
  let issueSeq = 0;

  const readOnlyReasons: LocalizedText[] = [];
  if (!archive.isEpub3) {
    readOnlyReasons.push({
      fr: `Format EPUB ${archive.version === 'unknown' ? 'non reconnu' : archive.version} détecté : l’audit fonctionne en lecture seule. La réparation automatique v1 cible exclusivement les EPUB 3 adaptables (reflowables).`,
      en: `EPUB ${archive.version === 'unknown' ? 'unknown' : archive.version} detected: diagnostics run in read-only mode. v1 automatic remediation exclusively targets reflowable EPUB 3 files.`,
    });
  }
  if (archive.layout === 'pre-paginated') {
    readOnlyReasons.push({
      fr: 'Mise en page fixe (Fixed-Layout / pre-paginated) détectée : l’audit fonctionne en lecture seule. La réparation automatique v1 cible les EPUB 3 adaptables (reflowables).',
      en: 'Fixed-Layout (pre-paginated) detected: diagnostics run in read-only mode. v1 automatic remediation targets reflowable EPUB 3 files.',
    });
  }
  const readOnlyMode = readOnlyReasons.length > 0;

  const pushIssue = (params: Omit<AuditIssue, 'id' | 'category' | 'standardRef'>): void => {
    const def = getRuleDef(params.ruleId);
    const fixableBy = readOnlyMode ? undefined : params.fixableBy;
    issues.push({
      id: `${params.ruleId}:${params.filePath ?? 'archive'}:${issueSeq++}`,
      category: def.category,
      standardRef: def.standardRef,
      ...params,
      fixableBy,
    });
  };

  /* ------------------------------------------------------------------------
   * Category 1: OCF & Structure (4 rules)
   * ------------------------------------------------------------------------ */

  // Rule 1: ocf-mimetype
  if (!archive.ocf.isStrictOcfValid) {
    const reasonsFr: string[] = [];
    const reasonsEn: string[] = [];
    if (!archive.ocf.hasMimetype) {
      reasonsFr.push('fichier mimetype absent');
      reasonsEn.push('mimetype file is missing');
    } else {
      if (!archive.ocf.isFirstEntry || !archive.ocf.isAtOffsetZero) {
        reasonsFr.push('mimetype n’est pas en 1re position à l’offset 0');
        reasonsEn.push('mimetype is not the first ZIP entry at byte offset 0');
      }
      if (!archive.ocf.isUncompressed) {
        reasonsFr.push(`mimetype est compressé (méthode ${archive.ocf.compressionMethod ?? '?'}) au lieu de STORE (0)`);
        reasonsEn.push(`mimetype is compressed (method ${archive.ocf.compressionMethod ?? '?'}) instead of STORE (0)`);
      }
      if (!archive.ocf.hasNoExtraField) {
        reasonsFr.push(`champ extra non vide (${archive.ocf.extraFieldLength} octets)`);
        reasonsEn.push(`non-empty ZIP extra field (${archive.ocf.extraFieldLength} bytes)`);
      }
      if (!archive.ocf.hasExactContent) {
        reasonsFr.push('contenu différent des 20 octets exacts "application/epub+zip"');
        reasonsEn.push('content differs from exact 20-byte "application/epub+zip"');
      }
    }

    pushIssue({
      ruleId: 'ocf-mimetype',
      severity: 'error',
      filePath: 'mimetype',
      title: {
        fr: 'Structure ZIP OCF non conforme (mimetype)',
        en: 'Non-compliant OCF ZIP structure (mimetype)',
      },
      message: {
        fr: `Le conteneur ZIP ne respecte pas OCF 3.3 §4.3 : ${reasonsFr.join(' ; ')}.`,
        en: `ZIP container violates OCF 3.3 §4.3: ${reasonsEn.join('; ')}.`,
      },
      recommendation: {
        fr: 'Réécrire l’archive avec mimetype en 1re entrée non compressée (STORE), sans champ extra et sans retour à la ligne.',
        en: 'Rewrite the archive with mimetype as the first uncompressed (STORE) entry, no extra field, and no trailing newline.',
      },
      fixableBy: 'fix-ocf-mimetype',
    });
  }

  // Rule 2: ocf-epub-version
  if (!archive.isEpub3) {
    pushIssue({
      ruleId: 'ocf-epub-version',
      severity: 'warning',
      filePath: archive.opfPath,
      title: {
        fr: `EPUB ${archive.version} détecté (mode lecture seule)`,
        en: `EPUB ${archive.version} detected (read-only mode)`,
      },
      message: {
        fr: `Ce livre déclare la version "${archive.version}". Les exigences d’accessibilité EAA / EPUB A11y 1.1 reposent sur EPUB 3 (navigation HTML5, sémantique ARIA, métadonnées schema.org).`,
        en: `This book declares version "${archive.version}". EAA / EPUB A11y 1.1 accessibility standards rely on EPUB 3 (HTML5 navigation, ARIA semantics, schema.org metadata).`,
      },
      recommendation: {
        fr: 'Convertir d’abord la source vers EPUB 3 (via InDesign, Sigil ou Pandoc) puis relancer ClairEPUB pour la remédiation.',
        en: 'Upgrade the publication to EPUB 3 first (via InDesign, Sigil, or Pandoc) before running remediation in ClairEPUB.',
      },
    });
  }

  // Rule 3: ocf-fixed-layout
  if (archive.layout === 'pre-paginated') {
    pushIssue({
      ruleId: 'ocf-fixed-layout',
      severity: 'warning',
      filePath: archive.opfPath,
      title: {
        fr: 'EPUB à mise en page fixe (Fixed-Layout) détecté',
        en: 'Fixed-Layout (pre-paginated) EPUB detected',
      },
      message: {
        fr: 'Le livre déclare rendition:layout=pre-paginated. La mise en page fixe empêche le réarrangement du texte et l’agrandissement fluide ; la réparation automatique v1 est désactivée.',
        en: 'The book declares rendition:layout=pre-paginated. Fixed-layout prevents text reflow and fluid resizing; v1 automatic remediation is disabled.',
      },
      recommendation: {
        fr: 'Privilégier un EPUB 3 adaptable (reflowable) ou documenter une dérogation EAA justifiée si le format fixe est inhérent à l’œuvre (BD, album).',
        en: 'Prefer a reflowable EPUB 3 edition or document a justified EAA exemption when fixed layout is intrinsic to the work (comics, art books).',
      },
    });
  }

  // Rule 4: ocf-xml-wellformed
  const containerEntry = archive.files.get('META-INF/container.xml');
  if (!containerEntry) {
    pushIssue({
      ruleId: 'ocf-xml-wellformed',
      severity: 'error',
      filePath: 'META-INF/container.xml',
      title: {
        fr: 'Fichier META-INF/container.xml manquant',
        en: 'Missing META-INF/container.xml',
      },
      message: {
        fr: 'Le fichier obligatoire META-INF/container.xml est absent de l’archive.',
        en: 'The mandatory META-INF/container.xml file is missing from the archive.',
      },
      recommendation: {
        fr: 'Ajouter un fichier META-INF/container.xml valide pointant vers le document package OPF.',
        en: 'Add a valid META-INF/container.xml pointing to the OPF package document.',
      },
    });
  } else {
    const parsedContainer = parseStrictXml(strFromU8(containerEntry.data), 'application/xml');
    if (!parsedContainer.isWellFormed) {
      pushIssue({
        ruleId: 'ocf-xml-wellformed',
        severity: 'error',
        filePath: 'META-INF/container.xml',
        title: {
          fr: 'XML mal formé dans META-INF/container.xml',
          en: 'Malformed XML in META-INF/container.xml',
        },
        message: {
          fr: `Erreur d’analyse XML stricte : ${parsedContainer.error ?? 'syntaxe invalide'}.`,
          en: `Strict XML parse error: ${parsedContainer.error ?? 'invalid syntax'}.`,
        },
        recommendation: {
          fr: 'Corriger la syntaxe XML de META-INF/container.xml.',
          en: 'Fix XML syntax errors in META-INF/container.xml.',
        },
      });
    }
  }

  if (!archive.opfWellFormed) {
    pushIssue({
      ruleId: 'ocf-xml-wellformed',
      severity: 'error',
      filePath: archive.opfPath,
      title: {
        fr: 'Document OPF XML mal formé',
        en: 'Malformed OPF XML document',
      },
      message: {
        fr: `Impossible d’analyser ${archive.opfPath} en XML strict : ${archive.opfXmlError ?? 'erreur XML'}.`,
        en: `Failed strict XML parsing of ${archive.opfPath}: ${archive.opfXmlError ?? 'XML error'}.`,
      },
      recommendation: {
        fr: 'Corriger les balises ou entités XML invalides dans le fichier OPF.',
        en: 'Repair invalid XML tags or entities in the OPF package file.',
      },
    });
  }

  if (archive.navPath && !archive.navWellFormed) {
    pushIssue({
      ruleId: 'ocf-xml-wellformed',
      severity: 'error',
      filePath: archive.navPath,
      title: {
        fr: 'Document de navigation XHTML mal formé',
        en: 'Malformed XHTML navigation document',
      },
      message: {
        fr: `Erreur XML stricte dans ${archive.navPath} : ${archive.navXmlError ?? 'syntaxe invalide'}.`,
        en: `Strict XML error in ${archive.navPath}: ${archive.navXmlError ?? 'invalid syntax'}.`,
      },
      recommendation: {
        fr: 'Corriger la conformité XHTML (balises fermées, entités échappées) du document de navigation.',
        en: 'Fix XHTML well-formedness (closed tags, escaped entities) in the navigation document.',
      },
    });
  }

  for (const doc of archive.spine) {
    if (!doc.isWellFormedXml) {
      pushIssue({
        ruleId: 'ocf-xml-wellformed',
        severity: 'error',
        filePath: doc.path,
        title: {
          fr: 'Chapitre XHTML mal formé',
          en: 'Malformed XHTML spine document',
        },
        message: {
          fr: `Erreur XML stricte dans ${doc.path} : ${doc.xmlError ?? 'syntaxe invalide'}.`,
          en: `Strict XML error in ${doc.path}: ${doc.xmlError ?? 'invalid syntax'}.`,
        },
        recommendation: {
          fr: 'Corriger les balises non fermées, attributs sans guillemets ou entités HTML non déclarées.',
          en: 'Fix unclosed tags, unquoted attributes, or undeclared HTML entities.',
        },
      });
    }
  }

  /* ------------------------------------------------------------------------
   * Category 2: Language & Headings (4 rules)
   * ------------------------------------------------------------------------ */

  // Rule 5: lang-opf-declared
  const primaryLang = archive.metadata.language[0]?.trim() ?? '';
  const hasValidOpfLang = primaryLang.length > 0 && BCP47_REGEX.test(primaryLang);
  if (!hasValidOpfLang) {
    pushIssue({
      ruleId: 'lang-opf-declared',
      severity: 'error',
      filePath: archive.opfPath,
      title: {
        fr: 'Langue principale dc:language absente ou invalide',
        en: 'Missing or invalid primary dc:language',
      },
      message: {
        fr: primaryLang
          ? `La valeur dc:language="${primaryLang}" n’est pas un code BCP 47 valide (ex. "fr", "en", "fr-FR").`
          : 'Aucune balise <dc:language> n’est déclarée dans content.opf.',
        en: primaryLang
          ? `dc:language="${primaryLang}" is not a valid BCP 47 language tag (e.g. "fr", "en", "en-US").`
          : 'No <dc:language> element is declared in content.opf.',
      },
      recommendation: {
        fr: 'Déclarer un code langue BCP 47 valide dans <dc:language> (ex. fr ou en).',
        en: 'Declare a valid BCP 47 language tag in <dc:language> (e.g. fr or en).',
      },
    });
  }

  // Parse well-formed documents once for rules 6, 7, 8, 12, 15, 16, 21
  const parsedSpineDocs = archive.spine
    .filter((d) => d.isWellFormedXml)
    .map((doc) => ({ doc, xml: parseStrictXml(doc.content, 'application/xhtml+xml').doc }));

  const navInSpine = archive.navPath !== null && archive.spine.some((s) => s.path === archive.navPath);
  const parsedNavDoc =
    archive.navPath && archive.navContent !== null && archive.navWellFormed
      ? parseStrictXml(archive.navContent, 'application/xhtml+xml').doc
      : null;

  const docsForHtmlChecks: Array<{ path: string; xml: Document; isSpine: boolean }> = [
    ...parsedSpineDocs.map(({ doc, xml }) => ({ path: doc.path, xml, isSpine: true })),
  ];
  if (archive.navPath && parsedNavDoc && !navInSpine) {
    docsForHtmlChecks.push({ path: archive.navPath, xml: parsedNavDoc, isSpine: false });
  }

  // Rule 6: lang-html-declared
  for (const entry of docsForHtmlChecks) {
    const htmlEl = entry.xml.documentElement;
    if (!htmlEl || htmlEl.localName.toLowerCase() !== 'html') continue;
    const langAttr = htmlEl.getAttribute('lang')?.trim() ?? '';
    const xmlLangAttr = getXmlLang(htmlEl) ?? '';

    const missingLang = !langAttr || !xmlLangAttr;
    const mismatch = Boolean(langAttr && xmlLangAttr && langAttr.toLowerCase() !== xmlLangAttr.toLowerCase());

    if (missingLang || mismatch) {
      pushIssue({
        ruleId: 'lang-html-declared',
        severity: 'error',
        filePath: entry.path,
        excerpt: `<html lang="${langAttr}" xml:lang="${xmlLangAttr}">`,
        title: {
          fr: 'Attributs lang / xml:lang absents ou incohérents sur <html>',
          en: 'Missing or mismatched lang / xml:lang on <html>',
        },
        message: {
          fr: mismatch
            ? `Dans ${entry.path}, lang="${langAttr}" diffère de xml:lang="${xmlLangAttr}".`
            : `Dans ${entry.path}, l’élément <html> doit déclarer simultanément lang et xml:lang pour la synthèse vocale.`,
          en: mismatch
            ? `In ${entry.path}, lang="${langAttr}" does not match xml:lang="${xmlLangAttr}".`
            : `In ${entry.path}, the <html> element must declare both lang and xml:lang for screen readers.`,
        },
        recommendation: {
          fr: `Ajouter lang="${primaryLang || 'fr'}" xml:lang="${primaryLang || 'fr'}" sur la balise <html>.`,
          en: `Add lang="${primaryLang || 'en'}" xml:lang="${primaryLang || 'en'}" on the <html> root element.`,
        },
        fixableBy: hasValidOpfLang || langAttr || xmlLangAttr ? 'fix-html-lang' : undefined,
      });
    }
  }

  // Rule 7: doc-title-present
  for (const { doc } of parsedSpineDocs) {
    if (!doc.title.trim()) {
      pushIssue({
        ruleId: 'doc-title-present',
        severity: 'error',
        filePath: doc.path,
        title: {
          fr: 'Balise <title> absente ou vide',
          en: 'Missing or empty <title> element',
        },
        message: {
          fr: `Le document ${doc.path} ne contient pas de titre non vide dans <head><title>.`,
          en: `Document ${doc.path} lacks a non-empty <title> inside <head>.`,
        },
        recommendation: {
          fr: 'Renseigner <title> à partir du premier <h1> du chapitre ou de l’intitulé de la table des matières.',
          en: 'Populate <title> from the chapter’s first <h1> or matching table of contents label.',
        },
        fixableBy: 'fix-doc-title',
      });
    }
  }

  // Rule 8: headings-hierarchy
  for (const { doc, xml } of parsedSpineDocs) {
    const body = xml.getElementsByTagNameNS(XHTML_NS, 'body')[0] ?? xml.getElementsByTagName('body')[0] ?? xml.documentElement;
    if (!body) continue;

    const headings: Array<{ level: number; text: string }> = [];
    const walkHeadings = (node: Node): void => {
      if (node.nodeType === 1) {
        const el = node as Element;
        const match = /^h([1-6])$/i.exec(el.localName);
        if (match && match[1]) {
          headings.push({
            level: Number.parseInt(match[1], 10),
            text: normalizeWhitespace(el.textContent ?? '').slice(0, 60),
          });
        }
      }
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        walkHeadings(child);
      }
    };
    walkHeadings(body);

    let prevLevel = 0;
    for (const h of headings) {
      if (prevLevel > 0 && h.level > prevLevel + 1) {
        pushIssue({
          ruleId: 'headings-hierarchy',
          severity: 'error',
          filePath: doc.path,
          excerpt: `h${prevLevel} → h${h.level}${h.text ? ` ("${h.text}")` : ''}`,
          title: {
            fr: `Saut de niveau de titre détecté (h${prevLevel} → h${h.level})`,
            en: `Skipped heading level detected (h${prevLevel} → h${h.level})`,
          },
          message: {
            fr: `Dans ${doc.path}, un titre <h${h.level}> suit directement un <h${prevLevel}>, ce qui perturbe la navigation par titres au lecteur d’écran.`,
            en: `In ${doc.path}, an <h${h.level}> directly follows an <h${prevLevel}>, disrupting screen reader heading navigation.`,
          },
          recommendation: {
            fr: `Ramener le niveau intermédiaire à <h${prevLevel + 1}> (ou vérifier la structure éditoriale du chapitre).`,
            en: `Normalize the skipped heading to <h${prevLevel + 1}> (or adjust the chapter outline).`,
          },
          fixableBy: 'fix-heading-levels',
        });
      }
      prevLevel = h.level;
    }
  }

  /* ------------------------------------------------------------------------
   * Category 3: Navigation & DPUB-ARIA (4 rules)
   * ------------------------------------------------------------------------ */

  let hasNavToc = false;
  let hasNavLandmarks = false;
  let hasNavPageList = false;

  if (parsedNavDoc) {
    const navElements = getElements(parsedNavDoc, 'nav');
    for (const navEl of navElements) {
      const tokens = (getEpubType(navEl) ?? '').split(/\s+/).filter(Boolean);
      if (tokens.includes('toc')) hasNavToc = true;
      if (tokens.includes('landmarks')) hasNavLandmarks = true;
      if (tokens.includes('page-list')) hasNavPageList = true;
    }
  }

  // Rule 9: nav-toc-present
  if (!archive.navPath || !parsedNavDoc || !hasNavToc) {
    pushIssue({
      ruleId: 'nav-toc-present',
      severity: 'error',
      filePath: archive.navPath ?? archive.opfPath,
      title: {
        fr: 'Table des matières EPUB 3 (<nav epub:type="toc">) absente',
        en: 'Missing EPUB 3 Table of Contents (<nav epub:type="toc">)',
      },
      message: {
        fr: archive.navPath
          ? `Le document de navigation ${archive.navPath} ne contient pas de bloc <nav epub:type="toc">.`
          : 'Aucun item manifest avec properties="nav" n’a été trouvé dans content.opf.',
        en: archive.navPath
          ? `Navigation document ${archive.navPath} does not contain a <nav epub:type="toc"> element.`
          : 'No manifest item with properties="nav" was found in content.opf.',
      },
      recommendation: {
        fr: 'Déclarer un document nav.xhtml dans le manifest avec properties="nav" contenant <nav epub:type="toc" role="doc-toc">.',
        en: 'Declare a nav.xhtml document in the manifest with properties="nav" containing <nav epub:type="toc" role="doc-toc">.',
      },
    });
  }

  // Rule 10: nav-landmarks-present
  if (archive.navPath && parsedNavDoc && !hasNavLandmarks) {
    pushIssue({
      ruleId: 'nav-landmarks-present',
      severity: 'warning',
      filePath: archive.navPath,
      title: {
        fr: 'Bloc <nav epub:type="landmarks"> absent',
        en: 'Missing <nav epub:type="landmarks"> block',
      },
      message: {
        fr: `Le document ${archive.navPath} ne fournit pas de repères (landmarks) permettant aux lecteurs d’accéder directement au début du contenu ou à la table des matières.`,
        en: `Navigation document ${archive.navPath} omits landmarks that let assistive technologies jump directly to start of content or TOC.`,
      },
      recommendation: {
        fr: 'Ajouter un bloc <nav epub:type="landmarks" role="doc-landmarks"> pointant vers la table des matières et le premier chapitre.',
        en: 'Add a <nav epub:type="landmarks" role="doc-landmarks"> block linking to the TOC and start of bodymatter.',
      },
      fixableBy: 'fix-nav-landmarks',
    });
  } else if (!archive.navPath) {
    pushIssue({
      ruleId: 'nav-landmarks-present',
      severity: 'warning',
      filePath: archive.opfPath,
      title: {
        fr: 'Repères de navigation (landmarks) introuvables',
        en: 'Navigation landmarks unavailable',
      },
      message: {
        fr: 'Aucun document de navigation EPUB 3 n’est présent pour déclarer les landmarks.',
        en: 'No EPUB 3 navigation document is present to declare landmarks.',
      },
      recommendation: {
        fr: 'Créer un document nav.xhtml incluant les sections toc et landmarks.',
        en: 'Create a nav.xhtml document including both toc and landmarks sections.',
      },
    });
  }

  // Rule 11: nav-pagelist-recommended (info)
  if (!hasNavPageList) {
    pushIssue({
      ruleId: 'nav-pagelist-recommended',
      severity: 'info',
      filePath: archive.navPath ?? archive.opfPath,
      title: {
        fr: 'Liste des pages (page-list) non détectée (recommandation)',
        en: 'Page list (page-list) not detected (recommendation)',
      },
      message: {
        fr: 'Si cet ouvrage possède un équivalent imprimé de référence (manuel, essai, universitaire), une liste des pages améliore la synchronisation lecteur voyant/non-voyant.',
        en: 'If this book has a print counterpart (textbook, academic, reference), adding a page-list enables page synchronization for print-disabled readers.',
      },
      recommendation: {
        fr: 'Optionnel pour un livre purement numérique ; recommandé avec <nav epub:type="page-list" role="doc-pagelist"> si pagination imprimée.',
        en: 'Optional for born-digital titles; recommended with <nav epub:type="page-list" role="doc-pagelist"> when print pagination exists.',
      },
    });
  }

  // Rule 12: aria-epub-type-role
  for (const entry of docsForHtmlChecks) {
    const allElements = entry.xml.getElementsByTagName('*');
    for (let i = 0; i < allElements.length; i++) {
      const el = allElements[i];
      if (!el) continue;
      // Never require container DPUB-ARIA roles on hyperlinks (e.g. <a epub:type="toc" href="#toc"> inside landmarks)
      if (el.localName.toLowerCase() === 'a' && el.hasAttribute('href')) continue;
      const epubType = getEpubType(el);
      if (!epubType) continue;

      const tokens = epubType.split(/\s+/).filter(Boolean);
      const matchedToken = tokens.find((t) => DPUB_ARIA_MAP[t] !== undefined);
      if (!matchedToken) continue;

      const expectedRole = DPUB_ARIA_MAP[matchedToken]!;
      const existingRoles = (el.getAttribute('role') ?? '').split(/\s+/).filter(Boolean);
      if (!existingRoles.includes(expectedRole)) {
        pushIssue({
          ruleId: 'aria-epub-type-role',
          severity: 'error',
          filePath: entry.path,
          excerpt: `<${el.localName} epub:type="${epubType}"${existingRoles.length ? ` role="${existingRoles.join(' ')}"` : ''}>`,
          title: {
            fr: `Rôle DPUB-ARIA manquant pour epub:type="${matchedToken}"`,
            en: `Missing DPUB-ARIA role for epub:type="${matchedToken}"`,
          },
          message: {
            fr: `Dans ${entry.path}, <${el.localName} epub:type="${epubType}"> ne possède pas role="${expectedRole}". Les lecteurs d’écran ignorent epub:type seul.`,
            en: `In ${entry.path}, <${el.localName} epub:type="${epubType}"> is missing role="${expectedRole}". Screen readers do not expose epub:type alone.`,
          },
          recommendation: {
            fr: `Ajouter l’attribut role="${expectedRole}" sur cet élément.`,
            en: `Add role="${expectedRole}" to this element.`,
          },
          fixableBy: 'fix-epub-type-aria',
        });
      }
    }
  }

  /* ------------------------------------------------------------------------
   * Category 4: Images, Tables & Links (4 rules)
   * ------------------------------------------------------------------------ */

  // Rule 13: img-alt-missing & Rule 14: img-alt-suspect
  for (const img of archive.images) {
    if (!img.hasAltAttribute) {
      pushIssue({
        ruleId: 'img-alt-missing',
        severity: 'error',
        filePath: img.documentPath,
        excerpt: `<img src="${img.src}">`,
        title: {
          fr: `Image sans attribut alt (${img.src})`,
          en: `Image missing alt attribute (${img.src})`,
        },
        message: {
          fr: `Dans ${img.documentPath}, l’image "${img.src}" ne possède aucun attribut alt.`,
          en: `In ${img.documentPath}, image "${img.src}" has no alt attribute.`,
        },
        recommendation: {
          fr: 'Rédiger un texte alternatif pertinent ou marquer l’image comme décorative dans l’Atelier Alt-Text.',
          en: 'Write a meaningful alternative text or mark the image as decorative in the Alt-Text Studio.',
        },
        studioTarget: 'alt-studio',
      });
    } else if (img.isSuspectAlt) {
      pushIssue({
        ruleId: 'img-alt-suspect',
        severity: 'warning',
        filePath: img.documentPath,
        excerpt: `<img src="${img.src}" alt="${img.alt ?? ''}">`,
        title: {
          fr: `Texte alternatif suspect (nom de fichier) : "${img.alt}"`,
          en: `Suspect alt text (filename/placeholder): "${img.alt}"`,
        },
        message: {
          fr: `Dans ${img.documentPath}, l’attribut alt="${img.alt}" ressemble à un nom de fichier ou à un libellé générique inutile pour un lecteur aveugle.`,
          en: `In ${img.documentPath}, alt="${img.alt}" looks like a raw filename or generic placeholder unhelpful to screen reader users.`,
        },
        recommendation: {
          fr: 'Remplacer ce texte par une vraie description éditoriale dans l’Atelier Alt-Text.',
          en: 'Replace this alt text with an editorial description in the Alt-Text Studio.',
        },
        studioTarget: 'alt-studio',
      });
    } else if (img.alt === '' && !img.isDecorative) {
      pushIssue({
        ruleId: 'img-alt-suspect',
        severity: 'warning',
        filePath: img.documentPath,
        excerpt: `<img src="${img.src}" alt="">`,
        title: {
          fr: `Image décorative potentielle non marquée (${img.src})`,
          en: `Potential decorative image not explicitly marked (${img.src})`,
        },
        message: {
          fr: `Dans ${img.documentPath}, "${img.src}" a un alt="" vide sans role="presentation" (ou role="none"). Confirmez son rôle décoratif ou ajoutez un texte alternatif.`,
          en: `In ${img.documentPath}, "${img.src}" has an empty alt="" without role="presentation" (or role="none"). Confirm it is decorative or provide alt text.`,
        },
        recommendation: {
          fr: 'Activer « Image décorative » (alt="" + role="presentation") ou rédiger un alt dans l’Atelier Alt-Text.',
          en: 'Toggle "Decorative image" (alt="" + role="presentation") or author an alt text in the Alt-Text Studio.',
        },
        studioTarget: 'alt-studio',
      });
    }
  }

  // Rule 15: table-headers-scope
  for (const { doc, xml } of parsedSpineDocs) {
    const tables = getElements(xml, 'table');
    tables.forEach((table, tableIdx) => {
      const role = (table.getAttribute('role') ?? '').trim().toLowerCase();
      if (role === 'presentation' || role === 'none') return;

      const ths = getElements(table, 'th');
      const rows = getElements(table, 'tr');

      if (ths.length === 0) {
        const firstRowTds = rows[0] ? getElements(rows[0], 'td') : [];
        const canPromote = rows.length >= 2 && firstRowTds.length > 0;
        pushIssue({
          ruleId: 'table-headers-scope',
          severity: 'error',
          filePath: doc.path,
          excerpt: `<table> #${tableIdx + 1} (${rows.length} rows, 0 <th>)`,
          title: {
            fr: `Tableau sans cellules d’en-tête <th> (tableau #${tableIdx + 1})`,
            en: `Table without <th> header cells (table #${tableIdx + 1})`,
          },
          message: {
            fr: `Dans ${doc.path}, le tableau #${tableIdx + 1} n’utilise aucune cellule <th>, empêchant les lecteurs d’écran d’annoncer les en-têtes de colonnes.`,
            en: `In ${doc.path}, table #${tableIdx + 1} contains no <th> cells, preventing screen readers from announcing column headers.`,
          },
          recommendation: {
            fr: 'Promouvoir la première ligne d’en-têtes en <th scope="col"> dans <thead>.',
            en: 'Promote the first header row to <th scope="col"> inside <thead>.',
          },
          fixableBy: canPromote ? 'fix-table-headers' : undefined,
        });
      } else {
        const missingScope = ths.filter((th) => {
          const scope = (th.getAttribute('scope') ?? '').trim();
          const id = (th.getAttribute('id') ?? '').trim();
          return !scope && !id;
        });
        if (missingScope.length > 0) {
          pushIssue({
            ruleId: 'table-headers-scope',
            severity: 'warning',
            filePath: doc.path,
            excerpt: `<table> #${tableIdx + 1} (${missingScope.length} <th> sans scope)`,
            title: {
              fr: `Cellules <th> sans attribut scope (tableau #${tableIdx + 1})`,
              en: `<th> header cells missing scope attribute (table #${tableIdx + 1})`,
            },
            message: {
              fr: `Dans ${doc.path}, ${missingScope.length} cellule(s) <th> du tableau #${tableIdx + 1} ne déclarent pas scope="col" ou scope="row".`,
              en: `In ${doc.path}, ${missingScope.length} <th> cell(s) in table #${tableIdx + 1} lack scope="col" or scope="row".`,
            },
            recommendation: {
              fr: 'Ajouter scope="col" (ou scope="row") sur chaque cellule d’en-tête <th>.',
              en: 'Add scope="col" (or scope="row") to every <th> header cell.',
            },
            fixableBy: 'fix-table-headers',
          });
        }
      }
    });
  }

  // Rule 16: links-meaningful-text
  for (const { doc, xml } of parsedSpineDocs) {
    const anchors = getElements(xml, 'a');
    for (const anchor of anchors) {
      const href = anchor.getAttribute('href');
      if (href === null) continue; // Named anchor target, not a hyperlink

      const accessibleName = getLinkAccessibleName(anchor);
      if (!accessibleName) {
        pushIssue({
          ruleId: 'links-meaningful-text',
          severity: 'error',
          filePath: doc.path,
          excerpt: `<a href="${href}"></a>`,
          title: {
            fr: 'Lien vide sans intitulé accessible',
            en: 'Empty link without accessible label',
          },
          message: {
            fr: `Dans ${doc.path}, un lien vers "${href}" ne contient aucun texte ni aria-label.`,
            en: `In ${doc.path}, a link to "${href}" has no text content or aria-label.`,
          },
          recommendation: {
            fr: 'Ajouter un libellé décrivant clairement la destination du lien.',
            en: 'Provide descriptive link text identifying the destination.',
          },
        });
        continue;
      }

      const normalizedLower = accessibleName
        .toLowerCase()
        .replace(/[.!?:;»«"'()[\]]+/g, '')
        .trim();
      const isGeneric = GENERIC_LINK_LABELS.has(normalizedLower);
      const isRawUrl = /^(?:https?:\/\/|www\.)\S+$/i.test(accessibleName);

      if (isGeneric || isRawUrl) {
        pushIssue({
          ruleId: 'links-meaningful-text',
          severity: 'warning',
          filePath: doc.path,
          excerpt: `<a href="${href}">${accessibleName}</a>`,
          title: {
            fr: isRawUrl
              ? `Lien avec URL brute comme intitulé : "${accessibleName.slice(0, 48)}"`
              : `Libellé de lien générique : « ${accessibleName} »`,
            en: isRawUrl
              ? `Link uses raw URL as label: "${accessibleName.slice(0, 48)}"`
              : `Generic link label: "${accessibleName}"`,
          },
          message: {
            fr: `Dans ${doc.path}, le lien « ${accessibleName} » n’est pas compréhensible hors contexte dans la liste des liens d’un lecteur d’écran.`,
            en: `In ${doc.path}, the link "${accessibleName}" is not self-explanatory out of context in a screen reader link list.`,
          },
          recommendation: {
            fr: 'Remplacer par un intitulé explicite (ex. « Consulter la spécification W3C EPUB Accessibility 1.1 »).',
            en: 'Replace with a descriptive label (e.g. "Read the W3C EPUB Accessibility 1.1 specification").',
          },
        });
      }
    }
  }

  /* ------------------------------------------------------------------------
   * Category 5: Schema.org Accessibility Metadata (4 rules)
   * ------------------------------------------------------------------------ */

  // Rule 17: meta-access-mode
  if (archive.a11y.accessMode.length === 0 || archive.a11y.accessModeSufficient.length === 0) {
    const missing: string[] = [];
    if (archive.a11y.accessMode.length === 0) missing.push('schema:accessMode');
    if (archive.a11y.accessModeSufficient.length === 0) missing.push('schema:accessModeSufficient');
    pushIssue({
      ruleId: 'meta-access-mode',
      severity: 'error',
      filePath: archive.opfPath,
      title: {
        fr: `Métadonnées manquantes : ${missing.join(', ')}`,
        en: `Missing metadata: ${missing.join(', ')}`,
      },
      message: {
        fr: `content.opf ne déclare pas ${missing.join(' et ')}, requis pour informer les libraires et lecteurs des modes d’accès du livre.`,
        en: `content.opf does not declare ${missing.join(' and ')}, required to inform retailers and readers how the book can be consumed.`,
      },
      recommendation: {
        fr: 'Compléter l’onglet Métadonnées & ONIX 196 pour injecter automatiquement ces balises dans content.opf.',
        en: 'Complete the Metadata & ONIX 196 panel to inject these tags automatically into content.opf.',
      },
      studioTarget: 'metadata-panel',
    });
  }

  // Rule 18: meta-accessibility-feature
  if (archive.a11y.accessibilityFeature.length === 0) {
    pushIssue({
      ruleId: 'meta-accessibility-feature',
      severity: 'error',
      filePath: archive.opfPath,
      title: {
        fr: 'Métadonnée schema:accessibilityFeature absente',
        en: 'Missing schema:accessibilityFeature metadata',
      },
      message: {
        fr: 'Aucune fonctionnalité d’accessibilité (ex. structuralNavigation, tableOfContents, alternativeText, displayTransformability) n’est déclarée dans content.opf.',
        en: 'No accessibility features (e.g. structuralNavigation, tableOfContents, alternativeText, displayTransformability) are declared in content.opf.',
      },
      recommendation: {
        fr: 'Sélectionner les caractéristiques réelles du livre dans l’éditeur de métadonnées.',
        en: 'Select the book’s actual accessibility features in the Metadata editor.',
      },
      studioTarget: 'metadata-panel',
    });
  }

  // Rule 19: meta-accessibility-hazard
  if (archive.a11y.accessibilityHazard.length === 0) {
    pushIssue({
      ruleId: 'meta-accessibility-hazard',
      severity: 'error',
      filePath: archive.opfPath,
      title: {
        fr: 'Métadonnée schema:accessibilityHazard absente',
        en: 'Missing schema:accessibilityHazard metadata',
      },
      message: {
        fr: 'Les risques sensoriels (clignotement, mouvement, son — ou "none") ne sont pas déclarés dans content.opf.',
        en: 'Sensory hazards (flashing, motionSimulation, sound — or "none") are not declared in content.opf.',
      },
      recommendation: {
        fr: 'Déclarer explicitement "none" (ou les risques applicables) dans l’éditeur de métadonnées.',
        en: 'Explicitly declare "none" (or applicable hazards) in the Metadata editor.',
      },
      studioTarget: 'metadata-panel',
    });
  }

  // Rule 20: meta-summary-conforms
  const hasSummary = archive.a11y.accessibilitySummary.trim().length > 0;
  const hasConformsTo = Boolean(archive.a11y.conformsTo && archive.a11y.conformsTo.trim().length > 0);
  if (!hasSummary || !hasConformsTo) {
    const missing: string[] = [];
    if (!hasSummary) missing.push('schema:accessibilitySummary');
    if (!hasConformsTo) missing.push('dcterms:conformsTo');
    pushIssue({
      ruleId: 'meta-summary-conforms',
      severity: !hasSummary && !hasConformsTo ? 'error' : 'warning',
      filePath: archive.opfPath,
      title: {
        fr: `Déclaration incomplète : ${missing.join(', ')}`,
        en: `Incomplete declaration: ${missing.join(', ')}`,
      },
      message: {
        fr: `content.opf ne contient pas ${missing.join(' ni ')}, indispensables pour l’affichage libraire (W3C Display Guide 2.1) et la conformité EAA.`,
        en: `content.opf is missing ${missing.join(' and ')}, needed for bookstore accessibility cards (W3C Display Guide 2.1) and EAA compliance.`,
      },
      recommendation: {
        fr: 'Renseigner le résumé d’accessibilité et le niveau de conformité WCAG dans l’onglet Métadonnées & ONIX 196.',
        en: 'Set the accessibility summary and WCAG conformance level in the Metadata & ONIX 196 tab.',
      },
      studioTarget: 'metadata-panel',
    });
  }

  /* ------------------------------------------------------------------------
   * Category 6: CSS Contrast & Qualebook Sobriety (2 rules)
   * ------------------------------------------------------------------------ */

  // Rule 21: css-color-contrast
  const cssSources: Array<{ path: string; content: string }> = [...archive.stylesheets];
  for (const { doc, xml } of parsedSpineDocs) {
    const styles = getElements(xml, 'style');
    styles.forEach((styleEl, idx) => {
      const css = styleEl.textContent ?? '';
      if (css.trim()) {
        cssSources.push({ path: `${doc.path} (<style> #${idx + 1})`, content: css });
      }
    });
  }

  for (const sheet of cssSources) {
    const findings = analyzeCssContrast(sheet.content, sheet.path);
    for (const f of findings) {
      if (!f.passes) {
        pushIssue({
          ruleId: 'css-color-contrast',
          severity: 'error',
          filePath: f.filePath,
          excerpt: `${f.selector} { color: ${f.color}; background-color: ${f.backgroundColor}; } → ${f.ratio}:1`,
          title: {
            fr: `Contraste CSS insuffisant sur "${f.selector}" (${f.ratio}:1 < ${f.requiredRatio}:1)`,
            en: `Insufficient CSS contrast on "${f.selector}" (${f.ratio}:1 < ${f.requiredRatio}:1)`,
          },
          message: {
            fr: `Dans ${f.filePath}, la paire ${f.color} sur ${f.backgroundColor} atteint un ratio de ${f.ratio}:1, inférieur au seuil WCAG AA de ${f.requiredRatio}:1 (${f.isLargeText ? 'grand texte' : 'texte normal'}).`,
            en: `In ${f.filePath}, ${f.color} on ${f.backgroundColor} has a ratio of ${f.ratio}:1, below the WCAG AA threshold of ${f.requiredRatio}:1 (${f.isLargeText ? 'large text' : 'normal text'}).`,
          },
          recommendation: {
            fr: `Assombrir la couleur de texte ou éclaircir le fond pour atteindre au moins ${f.requiredRatio}:1 (ou éviter de forcer des couleurs fixes afin de préserver les thèmes de liseuse).`,
            en: `Darken text color or lighten background to reach at least ${f.requiredRatio}:1 (or omit hard-coded colors so e-reader themes work cleanly).`,
          },
        });
      }
    }
  }

  // Rule 22: sobriety-asset-weight
  let imageCount = 0;
  const heavyImages: Array<{ path: string; byteSize: number }> = [];
  for (const entry of archive.files.values()) {
    if (isImagePath(entry.path, entry.mediaType)) {
      imageCount++;
      if (entry.size > HEAVY_IMAGE_THRESHOLD_BYTES) {
        heavyImages.push({ path: entry.path, byteSize: entry.size });
        const sizeKb = Math.round(entry.size / 1024);
        pushIssue({
          ruleId: 'sobriety-asset-weight',
          severity: 'warning',
          filePath: entry.path,
          excerpt: `${sizeKb} Ko (> 500 Ko)`,
          title: {
            fr: `Image lourde détectée : ${entry.path} (${sizeKb} Ko)`,
            en: `Heavy image asset detected: ${entry.path} (${sizeKb} KB)`,
          },
          message: {
            fr: `L’image ${entry.path} pèse ${sizeKb} Ko, au-delà du seuil de sobriété Qualebook de 500 Ko par média.`,
            en: `Image ${entry.path} weighs ${sizeKb} KB, exceeding the 500 KB Qualebook sobriety guideline per image asset.`,
          },
          recommendation: {
            fr: 'Compresser ou redimensionner cette image (JPEG/PNG optimisé ou SVG pour les schémas) avant diffusion.',
            en: 'Compress or resize this image (optimized JPEG/PNG or SVG for diagrams) before distribution.',
          },
        });
      }
    }
  }

  const totalByteSize = archive.totalByteSize;
  let ecoGrade: 'A' | 'B' | 'C' | 'D' = 'A';
  if (totalByteSize > 15 * 1024 * 1024) {
    ecoGrade = 'D';
  } else if (totalByteSize > 5 * 1024 * 1024 || heavyImages.length >= 2) {
    ecoGrade = 'C';
  } else if (totalByteSize > 2 * 1024 * 1024 || heavyImages.length === 1) {
    ecoGrade = 'B';
  }

  /* ------------------------------------------------------------------------
   * Build per-rule summaries, category breakdowns, and deterministic score
   * ------------------------------------------------------------------------ */
  const categories: Record<AuditCategory, AuditCategorySummary> = {
    ocf: { totalRules: 0, passedRules: 0, errors: 0, warnings: 0, infos: 0 },
    'language-headings': { totalRules: 0, passedRules: 0, errors: 0, warnings: 0, infos: 0 },
    'navigation-aria': { totalRules: 0, passedRules: 0, errors: 0, warnings: 0, infos: 0 },
    'media-tables-links': { totalRules: 0, passedRules: 0, errors: 0, warnings: 0, infos: 0 },
    'metadata-schema': { totalRules: 0, passedRules: 0, errors: 0, warnings: 0, infos: 0 },
    'contrast-sobriety': { totalRules: 0, passedRules: 0, errors: 0, warnings: 0, infos: 0 },
  };

  let totalWeight = 0;
  let earnedWeight = 0;
  let passedRules = 0;

  const ruleSummaries: RuleSummary[] = AUDIT_RULES.map((def) => {
    const ruleIssues = issues.filter((i) => i.ruleId === def.ruleId);
    const hasError = ruleIssues.some((i) => i.severity === 'error');
    const hasWarning = ruleIssues.some((i) => i.severity === 'warning');
    const hasInfo = ruleIssues.some((i) => i.severity === 'info');

    let status: RuleSummary['status'] = 'pass';
    if (hasError) status = 'fail';
    else if (hasWarning) status = 'warning';
    else if (hasInfo) status = 'info';

    const cat = categories[def.category];
    cat.totalRules++;
    if (status === 'pass') {
      passedRules++;
      cat.passedRules++;
    }

    totalWeight += def.weight;
    if (status === 'pass' || status === 'info') {
      earnedWeight += def.weight;
    } else if (status === 'warning') {
      earnedWeight += def.weight * 0.5;
    }

    return {
      ruleId: def.ruleId,
      category: def.category,
      status,
      issueCount: ruleIssues.length,
      title: def.title,
      standardRef: def.standardRef,
    };
  });

  let errors = 0;
  let warnings = 0;
  let infos = 0;
  let mechanicalFixable = 0;

  for (const issue of issues) {
    const cat = categories[issue.category];
    if (issue.severity === 'error') {
      errors++;
      cat.errors++;
    } else if (issue.severity === 'warning') {
      warnings++;
      cat.warnings++;
    } else {
      infos++;
      cat.infos++;
    }
    if (issue.fixableBy) {
      mechanicalFixable++;
    }
  }

  const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 100;

  return {
    score,
    totalRules: AUDIT_RULES.length,
    passedRules,
    issues,
    ruleSummaries,
    counts: {
      errors,
      warnings,
      infos,
      mechanicalFixable,
    },
    categories,
    readOnlyMode,
    readOnlyReasons,
    sobriety: {
      totalByteSize,
      imageCount,
      heavyImages,
      ecoGrade,
    },
    manualChecksRequired: MANUAL_CHECKS,
    auditedAt: new Date().toISOString(),
  };
}
