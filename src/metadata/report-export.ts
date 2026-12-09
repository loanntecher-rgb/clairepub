import type {
  ArcomDossierInput,
  AuditCategory,
  AuditReport,
  DisplayGuideCard,
  EaaDeclarationStatus,
  EpubArchive,
  Locale,
  LocalizedText,
  ManualCheckItem,
} from '../types/epub';

const CATEGORY_LABELS: Record<AuditCategory, LocalizedText> = {
  ocf: { fr: 'OCF & Structure EPUB', en: 'OCF & EPUB Structure' },
  'language-headings': { fr: 'Langue & Hiérarchie des titres', en: 'Language & Headings' },
  'navigation-aria': { fr: 'Navigation & Sémantique ARIA', en: 'Navigation & ARIA Semantics' },
  'media-tables-links': { fr: 'Images, Tableaux & Liens', en: 'Images, Tables & Links' },
  'metadata-schema': { fr: 'Métadonnées Schema.org', en: 'Schema.org Metadata' },
  'contrast-sobriety': { fr: 'Contrastes CSS & Sobriété', en: 'CSS Contrast & Sobriety' },
};

const CATEGORY_ORDER: AuditCategory[] = [
  'ocf',
  'language-headings',
  'navigation-aria',
  'media-tables-links',
  'metadata-schema',
  'contrast-sobriety',
];

const FALLBACK_MANUAL_CHECKS: ManualCheckItem[] = [
  {
    id: 'manual-alt-quality',
    standardRef: 'WCAG 1.1.1 / EPUB A11y 1.1',
    title: {
      fr: 'Pertinence éditoriale des textes alternatifs',
      en: 'Editorial relevance of alternative text',
    },
    description: {
      fr: 'Vérifier que chaque texte alternatif décrit fidèlement l’information utile de l’image dans son contexte, et que les images décoratives sont bien ignorées.',
      en: 'Verify that every alternative text conveys the meaningful information of the image in context and that decorative images are properly marked.',
    },
    verificationMethod: {
      fr: 'Relecture humaine dans l’Atelier Alt-Text ou le CSV auteur.',
      en: 'Human editorial review in the Alt-Text Studio or exported author CSV.',
    },
  },
  {
    id: 'manual-reading-order',
    standardRef: 'WCAG 1.3.2 / EPUB A11y 1.1',
    title: {
      fr: 'Ordre de lecture et restitution au lecteur d’écran',
      en: 'Logical reading order in assistive technologies',
    },
    description: {
      fr: 'Vérifier l’ordre de lecture des chapitres, encadrés, notes de bas de page et tableaux complexes à l’aide d’un lecteur d’écran.',
      en: 'Verify reading order of chapters, sidebars, footnotes, and complex tables using a screen reader.',
    },
    verificationMethod: {
      fr: 'Test de lecture dans Thorium Reader + NVDA / VoiceOver / JAWS.',
      en: 'Reading test in Thorium Reader + NVDA / VoiceOver / JAWS.',
    },
  },
  {
    id: 'manual-epubcheck',
    standardRef: 'EPUB 3.3 / OCF 3.3',
    title: {
      fr: 'Validation technique finale (EPUBCheck & Ace by DAISY)',
      en: 'Final technical validation (EPUBCheck & Ace by DAISY)',
    },
    description: {
      fr: 'Confirmer l’absence d’erreur de schéma EPUB 3.3 avant diffusion aux libraires et distributeurs.',
      en: 'Confirm zero EPUB 3.3 schema errors prior to distribution to retailers and aggregators.',
    },
    verificationMethod: {
      fr: 'Passage final dans EPUBCheck (W3C) et Ace by DAISY.',
      en: 'Final validation run with EPUBCheck (W3C) and Ace by DAISY.',
    },
  },
];

/**
 * Strict HTML entity escaping (anti-XSS) for all dynamic values interpolated into HTML.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeMdInline(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}

function formatByteSize(bytes: number, locale: Locale): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return locale === 'fr' ? '0 o' : '0 B';
  }
  if (bytes < 1024) {
    return locale === 'fr' ? `${Math.round(bytes)} o` : `${Math.round(bytes)} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return locale === 'fr'
      ? `${kb.toFixed(1).replace('.', ',')} Ko`
      : `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  return locale === 'fr'
    ? `${mb.toFixed(2).replace('.', ',')} Mo`
    : `${mb.toFixed(2)} MB`;
}

function formatDate(isoOrDate: string | undefined, locale: Locale): string {
  const raw = (isoOrDate ?? '').trim();
  if (!raw) {
    return locale === 'fr' ? 'Non renseignée' : 'Not provided';
  }
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) {
    return raw;
  }
  const date = new Date(parsed);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return locale === 'fr' ? `${day}/${month}/${year}` : `${year}-${month}-${day}`;
}

function computeFiveYearReassessmentDate(
  isoOrDate: string | undefined,
  locale: Locale,
): string {
  const raw = (isoOrDate ?? '').trim();
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) {
    return locale === 'fr'
      ? 'Au plus tard 5 ans après la date d’évaluation'
      : 'No later than 5 years after the evaluation date';
  }
  const date = new Date(parsed);
  date.setUTCFullYear(date.getUTCFullYear() + 5);
  return formatDate(date.toISOString(), locale);
}

const PRINT_STYLES = `
:root {
  color-scheme: light;
  --bg: #ffffff;
  --surface: #faf9f5;
  --ink: #16181d;
  --muted: #4a505c;
  --border: #d8d3c8;
  --accent: #165b45;
  --accent-bg: #edf5f1;
  --error: #9b1c1c;
  --error-bg: #fdf2f2;
  --warn: #854d0e;
  --warn-bg: #fefce8;
  --info: #1e429f;
  --info-bg: #eff6ff;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 2rem 1.5rem;
  background: var(--bg);
  color: var(--ink);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  line-height: 1.55;
  font-size: 15px;
}
main {
  max-width: 920px;
  margin: 0 auto;
}
h1, h2, h3 {
  font-family: Georgia, "Times New Roman", serif;
  color: var(--ink);
  line-height: 1.25;
}
h1 { font-size: 1.85rem; margin: 0 0 0.5rem; }
h2 {
  font-size: 1.3rem;
  margin: 2rem 0 0.75rem;
  padding-bottom: 0.35rem;
  border-bottom: 2px solid var(--border);
}
h3 { font-size: 1.05rem; margin: 1.25rem 0 0.5rem; }
p { margin: 0.45rem 0; }
.meta-bar {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0.75rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 1rem;
  margin: 1rem 0 1.25rem;
}
.meta-item strong { display: block; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.03em; color: var(--muted); }
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
  gap: 0.75rem;
  margin: 1rem 0 1.5rem;
}
.kpi {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 0.75rem 0.9rem;
  background: var(--surface);
}
.kpi-value { font-size: 1.45rem; font-weight: 700; color: var(--accent); }
.kpi-label { font-size: 0.82rem; color: var(--muted); }
.notice {
  border-left: 4px solid var(--accent);
  background: var(--accent-bg);
  padding: 0.85rem 1rem;
  margin: 1rem 0;
  border-radius: 0 6px 6px 0;
}
.notice-warn {
  border-left-color: var(--warn);
  background: var(--warn-bg);
}
.badge {
  display: inline-block;
  font-size: 0.78rem;
  font-weight: 600;
  padding: 0.15rem 0.5rem;
  border-radius: 4px;
  border: 1px solid transparent;
}
.badge-pass, .badge-positive { background: var(--accent-bg); color: var(--accent); border-color: #b7d7c9; }
.badge-fail, .badge-error { background: var(--error-bg); color: var(--error); border-color: #f3c4c4; }
.badge-warning { background: var(--warn-bg); color: var(--warn); border-color: #ecd99a; }
.badge-info, .badge-neutral { background: var(--info-bg); color: var(--info); border-color: #c3dafe; }
.badge-unknown { background: #f3f4f6; color: #374151; border-color: #d1d5db; }
table {
  width: 100%;
  border-collapse: collapse;
  margin: 0.75rem 0 1.25rem;
  font-size: 0.92rem;
}
th, td {
  text-align: left;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border);
  vertical-align: top;
}
th {
  background: var(--surface);
  font-weight: 600;
}
.card {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 0.85rem 1rem;
  margin: 0.75rem 0;
  background: #fff;
  break-inside: avoid;
}
.manual-box {
  border: 2px solid var(--accent);
  border-radius: 6px;
  padding: 1rem 1.15rem;
  margin: 1rem 0;
  background: #fff;
}
.manual-item {
  padding: 0.65rem 0;
  border-bottom: 1px solid var(--border);
  break-inside: avoid;
}
.manual-item:last-child { border-bottom: none; }
code, pre {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.86rem;
}
pre {
  background: var(--surface);
  border: 1px solid var(--border);
  padding: 0.5rem 0.65rem;
  border-radius: 4px;
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-word;
}
footer {
  margin-top: 2.5rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--border);
  font-size: 0.82rem;
  color: var(--muted);
}
@media print {
  body { padding: 0; font-size: 11pt; }
  main { max-width: none; }
  h2 { break-after: avoid; }
  tr, .card, .notice, .manual-item { break-inside: avoid; }
  .part-b { break-before: page; }
  @page { margin: 16mm; }
}
`.trim();

function statusLabel(
  status: 'pass' | 'fail' | 'warning' | 'info' | 'error',
  locale: Locale,
): string {
  const labels: Record<typeof status, LocalizedText> = {
    pass: { fr: 'Conforme', en: 'Pass' },
    fail: { fr: 'Non conforme', en: 'Fail' },
    error: { fr: 'Erreur', en: 'Error' },
    warning: { fr: 'Avertissement', en: 'Warning' },
    info: { fr: 'Information', en: 'Info' },
  };
  return labels[status][locale];
}

function guideStatusLabel(
  status: 'positive' | 'neutral' | 'warning' | 'unknown',
  locale: Locale,
): string {
  const labels: Record<typeof status, LocalizedText> = {
    positive: { fr: 'Oui', en: 'Yes' },
    neutral: { fr: 'Info', en: 'Info' },
    warning: { fr: 'Attention', en: 'Warning' },
    unknown: { fr: 'Non renseigné', en: 'Unknown' },
  };
  return labels[status][locale];
}

/**
 * Renders a standalone, print-ready HTML5 accessibility audit report with zero
 * external resources and strict HTML escaping, clearly separating Part A
 * (automated checks) and Part B (mandatory human verifications).
 */
export function renderAuditReportHtml(
  archive: EpubArchive,
  report: AuditReport,
  displayGuide: DisplayGuideCard,
  locale: Locale,
): string {
  const isFr = locale === 'fr';
  const title = archive.metadata.title.trim() || archive.fileName;
  const creators =
    archive.metadata.creator.filter((c) => c.trim().length > 0).join(', ') ||
    (isFr ? 'Non renseigné' : 'Not specified');
  const languages =
    archive.metadata.language.filter((l) => l.trim().length > 0).join(', ') ||
    (isFr ? 'Non déclarée' : 'Undeclared');
  const manualChecks =
    report.manualChecksRequired.length > 0
      ? report.manualChecksRequired
      : FALLBACK_MANUAL_CHECKS;

  const readOnlyHtml = report.readOnlyMode
    ? `<section class="notice notice-warn" role="note">
        <strong>${escapeHtml(
          isFr
            ? 'Mode diagnostic lecture seule activé'
            : 'Read-only diagnostic mode enabled',
        )}</strong>
        <ul>
          ${report.readOnlyReasons
            .map((r) => `<li>${escapeHtml(r[locale])}</li>`)
            .join('\n          ')}
        </ul>
      </section>`
    : '';

  const categoryRowsHtml = CATEGORY_ORDER.map((cat) => {
    const summary = report.categories[cat];
    return `<tr>
        <td>${escapeHtml(CATEGORY_LABELS[cat][locale])}</td>
        <td>${summary.passedRules} / ${summary.totalRules}</td>
        <td>${summary.errors}</td>
        <td>${summary.warnings}</td>
        <td>${summary.infos}</td>
      </tr>`;
  }).join('\n      ');

  const rulesRowsHtml = report.ruleSummaries
    .map(
      (rule) => `<tr>
        <td><code>${escapeHtml(rule.ruleId)}</code></td>
        <td>${escapeHtml(rule.title[locale])}</td>
        <td>${escapeHtml(rule.standardRef)}</td>
        <td><span class="badge badge-${escapeHtml(rule.status)}">${escapeHtml(
          statusLabel(rule.status, locale),
        )}</span></td>
        <td>${rule.issueCount}</td>
      </tr>`,
    )
    .join('\n      ');

  const issuesHtml =
    report.issues.length === 0
      ? `<p class="notice">${escapeHtml(
          isFr
            ? 'Aucune anomalie détectée lors des contrôles automatisés.'
            : 'No issues detected during automated checks.',
        )}</p>`
      : report.issues
          .map(
            (issue) => `<article class="card">
        <div>
          <span class="badge badge-${escapeHtml(issue.severity)}">${escapeHtml(
            statusLabel(issue.severity, locale),
          )}</span>
          <strong>${escapeHtml(issue.title[locale])}</strong>
          <span> — <code>${escapeHtml(issue.ruleId)}</code> (${escapeHtml(
            issue.standardRef,
          )})</span>
        </div>
        <p>${escapeHtml(issue.message[locale])}</p>
        ${
          issue.filePath
            ? `<p><strong>${escapeHtml(isFr ? 'Fichier' : 'File')} :</strong> <code>${escapeHtml(
                issue.filePath,
              )}</code></p>`
            : ''
        }
        ${issue.excerpt ? `<pre>${escapeHtml(issue.excerpt)}</pre>` : ''}
        <p><strong>${escapeHtml(
          isFr ? 'Recommandation' : 'Recommendation',
        )} :</strong> ${escapeHtml(issue.recommendation[locale])}</p>
      </article>`,
          )
          .join('\n      ');

  const heavyImagesHtml =
    report.sobriety.heavyImages.length > 0
      ? `<h3>${escapeHtml(
          isFr ? 'Images lourdes (> 500 Ko — Qualebook)' : 'Heavy Images (> 500 KB — Qualebook)',
        )}</h3>
        <ul>
          ${report.sobriety.heavyImages
            .map(
              (img) =>
                `<li><code>${escapeHtml(img.path)}</code> — ${escapeHtml(
                  formatByteSize(img.byteSize, locale),
                )}</li>`,
            )
            .join('\n          ')}
        </ul>`
      : '';

  const manualChecksHtml = manualChecks
    .map(
      (check) => `<div class="manual-item">
        <div><strong>☐ ${escapeHtml(check.title[locale])}</strong> <span class="badge badge-info">${escapeHtml(
          check.standardRef,
        )}</span></div>
        <p>${escapeHtml(check.description[locale])}</p>
        <p><em>${escapeHtml(
          isFr ? 'Méthode de vérification' : 'Verification method',
        )} : ${escapeHtml(check.verificationMethod[locale])}</em></p>
      </div>`,
    )
    .join('\n      ');

  const displayGuideSectionsHtml = displayGuide.sections
    .map(
      (section) => `<div class="card">
        <h3>${escapeHtml(section.heading[locale])}</h3>
        <ul>
          ${section.statements
            .map(
              (st) => `<li>
            <span class="badge badge-${escapeHtml(st.status)}">${escapeHtml(
              guideStatusLabel(st.status, locale),
            )}</span>
            <strong>${escapeHtml(st.label[locale])}</strong>${
              st.detail ? ` — ${escapeHtml(st.detail[locale])}` : ''
            }
          </li>`,
            )
            .join('\n          ')}
        </ul>
      </div>`,
    )
    .join('\n      ');

  const docTitle = isFr
    ? `Rapport d'audit d'accessibilité EPUB — ${title}`
    : `EPUB Accessibility Audit Report — ${title}`;

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(docTitle)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <main>
    <header>
      <h1>${escapeHtml(
        isFr ? "Rapport d'audit d'accessibilité EPUB" : 'EPUB Accessibility Audit Report',
      )}</h1>
      <p>${escapeHtml(title)}</p>
    </header>

    <section class="meta-bar" aria-label="${escapeHtml(
      isFr ? 'Informations sur la publication' : 'Publication details',
    )}">
      <div class="meta-item"><strong>${escapeHtml(isFr ? 'Fichier' : 'File')}</strong><code>${escapeHtml(
        archive.fileName,
      )}</code></div>
      <div class="meta-item"><strong>${escapeHtml(isFr ? 'Auteur(s)' : 'Creator(s)')}</strong>${escapeHtml(
        creators,
      )}</div>
      <div class="meta-item"><strong>${escapeHtml(isFr ? 'Identifiant' : 'Identifier')}</strong>${escapeHtml(
        archive.metadata.identifier || (isFr ? 'Non renseigné' : 'Not provided'),
      )}</div>
      <div class="meta-item"><strong>${escapeHtml(isFr ? 'Langue(s)' : 'Language(s)')}</strong>${escapeHtml(
        languages,
      )}</div>
      <div class="meta-item"><strong>${escapeHtml(isFr ? 'Format EPUB' : 'EPUB Format')}</strong>EPUB ${escapeHtml(
        archive.version,
      )} (${escapeHtml(archive.layout)})</div>
      <div class="meta-item"><strong>${escapeHtml(isFr ? "Date d'audit" : 'Audit date')}</strong>${escapeHtml(
        formatDate(report.auditedAt, locale),
      )}</div>
    </section>

    <section class="kpi-grid" aria-label="${escapeHtml(
      isFr ? 'Indicateurs clés' : 'Key metrics',
    )}">
      <div class="kpi"><div class="kpi-value">${report.score} / 100</div><div class="kpi-label">${escapeHtml(
        isFr ? 'Score automatisé' : 'Automated score',
      )}</div></div>
      <div class="kpi"><div class="kpi-value">${report.passedRules} / ${report.totalRules}</div><div class="kpi-label">${escapeHtml(
        isFr ? 'Règles validées' : 'Rules passed',
      )}</div></div>
      <div class="kpi"><div class="kpi-value">${report.counts.errors}</div><div class="kpi-label">${escapeHtml(
        isFr ? 'Erreurs' : 'Errors',
      )}</div></div>
      <div class="kpi"><div class="kpi-value">${report.counts.warnings}</div><div class="kpi-label">${escapeHtml(
        isFr ? 'Avertissements' : 'Warnings',
      )}</div></div>
      <div class="kpi"><div class="kpi-value">${escapeHtml(report.sobriety.ecoGrade)}</div><div class="kpi-label">${escapeHtml(
        isFr ? 'Sobriété Qualebook' : 'Qualebook sobriety',
      )} (${escapeHtml(formatByteSize(report.sobriety.totalByteSize, locale))})</div></div>
    </section>

    <section class="notice" role="note">
      <strong>${escapeHtml(
        isFr ? 'Transparence méthodologique & confidentialité' : 'Methodological transparency & privacy',
      )}</strong>
      <p>${escapeHtml(
        isFr
          ? 'Cet audit a été exécuté 100 % localement dans le navigateur par ClairEPUB (0 octet envoyé sur un serveur, aucune IA générative). Les contrôles automatisés (Partie A) ne remplacent ni les vérifications humaines obligatoires (Partie B), ni la validation finale par EPUBCheck / lecteur d’écran (Thorium Reader, NVDA, VoiceOver), ni une certification juridique.'
          : 'This audit ran 100% locally in the browser via ClairEPUB (0 bytes uploaded, zero generative AI). Automated checks (Part A) do not replace mandatory human verifications (Part B), final validation with EPUBCheck / screen readers (Thorium Reader, NVDA, VoiceOver), or formal legal certification.',
      )}</p>
    </section>

    ${readOnlyHtml}

    <section>
      <h2>${escapeHtml(
        isFr
          ? `Partie A — Contrôles automatisés (${report.totalRules} règles déterministes)`
          : `Part A — Automated Checks (${report.totalRules} Deterministic Rules)`,
      )}</h2>

      <h3>${escapeHtml(isFr ? 'Synthèse par catégorie' : 'Summary by category')}</h3>
      <table>
        <thead>
          <tr>
            <th>${escapeHtml(isFr ? 'Catégorie' : 'Category')}</th>
            <th>${escapeHtml(isFr ? 'Règles validées' : 'Passed rules')}</th>
            <th>${escapeHtml(isFr ? 'Erreurs' : 'Errors')}</th>
            <th>${escapeHtml(isFr ? 'Avertissements' : 'Warnings')}</th>
            <th>${escapeHtml(isFr ? 'Infos' : 'Infos')}</th>
          </tr>
        </thead>
        <tbody>
          ${categoryRowsHtml}
        </tbody>
      </table>

      <h3>${escapeHtml(isFr ? 'Détail des 22 règles' : 'Detailed rule results')}</h3>
      <table>
        <thead>
          <tr>
            <th>${escapeHtml(isFr ? 'Règle' : 'Rule')}</th>
            <th>${escapeHtml(isFr ? 'Contrôle' : 'Check')}</th>
            <th>${escapeHtml(isFr ? 'Référence' : 'Standard')}</th>
            <th>${escapeHtml(isFr ? 'Statut' : 'Status')}</th>
            <th>${escapeHtml(isFr ? 'Occurrences' : 'Issues')}</th>
          </tr>
        </thead>
        <tbody>
          ${rulesRowsHtml}
        </tbody>
      </table>

      <h3>${escapeHtml(isFr ? 'Anomalies détectées' : 'Detected findings')} (${report.issues.length})</h3>
      ${issuesHtml}
      ${heavyImagesHtml}
    </section>

    <section class="part-b">
      <h2>${escapeHtml(
        isFr
          ? 'Partie B — Checklist de vérifications humaines obligatoires'
          : 'Part B — Mandatory Human Verification Checklist',
      )}</h2>
      <p>${escapeHtml(
        isFr
          ? 'Les points suivants ne peuvent pas être garantis par une analyse automatisée et doivent impérativement être vérifiés par un humain avant toute déclaration de conformité.'
          : 'The following items cannot be guaranteed by automated analysis and must be verified by a human reviewer prior to claiming conformance.',
      )}</p>
      <div class="manual-box">
        ${manualChecksHtml}
      </div>
    </section>

    <section>
      <h2>${escapeHtml(
        isFr
          ? 'Partie C — Aperçu fiche libraire (W3C Display Guide 2.1)'
          : 'Part C — Bookstore Accessibility Preview (W3C Display Guide 2.1)',
      )}</h2>
      <p><span class="badge badge-info">${escapeHtml(
        displayGuide.conformanceBadge[locale],
      )}</span> <strong>${escapeHtml(displayGuide.headline[locale])}</strong></p>
      ${
        displayGuide.summary
          ? `<p><strong>${escapeHtml(
              isFr ? "Résumé d'accessibilité" : 'Accessibility summary',
            )} :</strong> ${escapeHtml(displayGuide.summary)}</p>`
          : ''
      }
      ${displayGuideSectionsHtml}
    </section>

    <footer>
      ${escapeHtml(
        isFr
          ? 'Généré localement par ClairEPUB — 0 octet envoyé, 100 % déterministe.'
          : 'Generated locally by ClairEPUB — 0 bytes uploaded, 100% deterministic.',
      )}
    </footer>
  </main>
</body>
</html>`;
}

/**
 * Renders a clean, complete Markdown version of the accessibility audit report,
 * separating Part A (automated checks) and Part B (mandatory human checks).
 */
export function renderAuditReportMarkdown(
  archive: EpubArchive,
  report: AuditReport,
  displayGuide: DisplayGuideCard,
  locale: Locale,
): string {
  const isFr = locale === 'fr';
  const title = archive.metadata.title.trim() || archive.fileName;
  const creators =
    archive.metadata.creator.filter((c) => c.trim().length > 0).join(', ') ||
    (isFr ? 'Non renseigné' : 'Not specified');
  const languages =
    archive.metadata.language.filter((l) => l.trim().length > 0).join(', ') ||
    (isFr ? 'Non déclarée' : 'Undeclared');
  const manualChecks =
    report.manualChecksRequired.length > 0
      ? report.manualChecksRequired
      : FALLBACK_MANUAL_CHECKS;

  const lines: string[] = [];

  lines.push(
    isFr
      ? `# Rapport d'audit d'accessibilité EPUB — ${title}`
      : `# EPUB Accessibility Audit Report — ${title}`,
  );
  lines.push('');
  lines.push(
    isFr
      ? `> **Confidentialité & portée** : Audit exécuté 100 % localement dans le navigateur par ClairEPUB (0 octet envoyé, sans IA générative). Les contrôles automatisés (Partie A) ne remplacent pas les vérifications humaines obligatoires (Partie B) ni EPUBCheck / lecteur d'écran.`
      : `> **Privacy & scope**: Audit executed 100% locally in the browser by ClairEPUB (0 bytes uploaded, no generative AI). Automated checks (Part A) do not replace mandatory human verifications (Part B) or EPUBCheck / screen reader testing.`,
  );
  lines.push('');

  lines.push(isFr ? '## Informations générales' : '## Publication Overview');
  lines.push('');
  lines.push(`- **${isFr ? 'Fichier' : 'File'}** : \`${archive.fileName}\``);
  lines.push(`- **${isFr ? 'Titre' : 'Title'}** : ${title}`);
  lines.push(`- **${isFr ? 'Auteur(s)' : 'Creator(s)'}** : ${creators}`);
  lines.push(
    `- **${isFr ? 'Identifiant' : 'Identifier'}** : ${
      archive.metadata.identifier || (isFr ? 'Non renseigné' : 'Not provided')
    }`,
  );
  lines.push(`- **${isFr ? 'Langue(s)' : 'Language(s)'}** : ${languages}`);
  lines.push(`- **${isFr ? 'Format' : 'Format'}** : EPUB ${archive.version} (${archive.layout})`);
  lines.push(`- **${isFr ? "Date d'audit" : 'Audit date'}** : ${formatDate(report.auditedAt, locale)}`);
  lines.push(`- **${isFr ? 'Score automatisé' : 'Automated score'}** : **${report.score} / 100** (${report.passedRules} / ${report.totalRules})`);
  lines.push(
    `- **${isFr ? 'Anomalies' : 'Findings'}** : ${report.counts.errors} ${
      isFr ? 'erreur(s)' : 'error(s)'
    }, ${report.counts.warnings} ${isFr ? 'avertissement(s)' : 'warning(s)'}, ${
      report.counts.infos
    } info(s)`,
  );
  lines.push(
    `- **${isFr ? 'Sobriété Qualebook' : 'Qualebook sobriety'}** : ${
      report.sobriety.ecoGrade
    } (${formatByteSize(report.sobriety.totalByteSize, locale)}, ${report.sobriety.imageCount} ${
      isFr ? 'image(s)' : 'image(s)'
    })`,
  );

  if (report.readOnlyMode) {
    lines.push('');
    lines.push(
      isFr
        ? '### Avertissement — Mode lecture seule'
        : '### Warning — Read-Only Diagnostic Mode',
    );
    for (const reason of report.readOnlyReasons) {
      lines.push(`- ${reason[locale]}`);
    }
  }

  lines.push('');
  lines.push(
    isFr
      ? `## Partie A — Contrôles automatisés (${report.totalRules} règles)`
      : `## Part A — Automated Checks (${report.totalRules} Rules)`,
  );
  lines.push('');
  lines.push(
    isFr
      ? '| Catégorie | Validées | Erreurs | Avertissements | Infos |'
      : '| Category | Passed | Errors | Warnings | Infos |',
  );
  lines.push('|---|---:|---:|---:|---:|');
  for (const cat of CATEGORY_ORDER) {
    const s = report.categories[cat];
    lines.push(
      `| ${escapeMdInline(CATEGORY_LABELS[cat][locale])} | ${s.passedRules}/${s.totalRules} | ${s.errors} | ${s.warnings} | ${s.infos} |`,
    );
  }

  lines.push('');
  lines.push(isFr ? '### Détail des règles' : '### Rule Breakdown');
  lines.push('');
  lines.push(
    isFr
      ? '| Règle | Contrôle | Référence | Statut | Occurrences |'
      : '| Rule | Check | Standard | Status | Issues |',
  );
  lines.push('|---|---|---|---|---:|');
  for (const rule of report.ruleSummaries) {
    lines.push(
      `| \`${rule.ruleId}\` | ${escapeMdInline(rule.title[locale])} | ${escapeMdInline(
        rule.standardRef,
      )} | ${statusLabel(rule.status, locale)} | ${rule.issueCount} |`,
    );
  }

  lines.push('');
  lines.push(
    isFr
      ? `### Anomalies détectées (${report.issues.length})`
      : `### Detected Findings (${report.issues.length})`,
  );
  lines.push('');
  if (report.issues.length === 0) {
    lines.push(
      isFr
        ? 'Aucune anomalie détectée lors des contrôles automatisés.'
        : 'No issues detected during automated checks.',
    );
  } else {
    for (const issue of report.issues) {
      lines.push(
        `- **[${statusLabel(issue.severity, locale)}]** ${issue.title[locale]} (\`${issue.ruleId}\` · ${issue.standardRef})`,
      );
      lines.push(`  - ${issue.message[locale]}`);
      if (issue.filePath) {
        lines.push(`  - ${isFr ? 'Fichier' : 'File'} : \`${issue.filePath}\``);
      }
      if (issue.excerpt) {
        lines.push(`  - ${isFr ? 'Extrait' : 'Excerpt'} : \`${issue.excerpt.replace(/\r?\n/g, ' ')}\``);
      }
      lines.push(`  - ${isFr ? 'Recommandation' : 'Recommendation'} : ${issue.recommendation[locale]}`);
    }
  }

  if (report.sobriety.heavyImages.length > 0) {
    lines.push('');
    lines.push(
      isFr
        ? '### Images lourdes (> 500 Ko — Qualebook)'
        : '### Heavy Images (> 500 KB — Qualebook)',
    );
    for (const img of report.sobriety.heavyImages) {
      lines.push(`- \`${img.path}\` (${formatByteSize(img.byteSize, locale)})`);
    }
  }

  lines.push('');
  lines.push(
    isFr
      ? '## Partie B — Checklist de vérifications humaines obligatoires'
      : '## Part B — Mandatory Human Verification Checklist',
  );
  lines.push('');
  lines.push(
    isFr
      ? 'Ces vérifications ne peuvent pas être automatisées et doivent être effectuées par un humain avant toute déclaration de conformité :'
      : 'These checks cannot be automated and must be completed by a human reviewer prior to claiming conformance:',
  );
  lines.push('');
  for (const check of manualChecks) {
    lines.push(`- [ ] **${check.title[locale]}** _(${check.standardRef})_`);
    lines.push(`  - ${check.description[locale]}`);
    lines.push(
      `  - *${isFr ? 'Méthode' : 'Method'}* : ${check.verificationMethod[locale]}`,
    );
  }

  lines.push('');
  lines.push(
    isFr
      ? '## Partie C — Aperçu fiche libraire (W3C Display Guide 2.1)'
      : '## Part C — Bookstore Preview (W3C Display Guide 2.1)',
  );
  lines.push('');
  lines.push(`- **${displayGuide.conformanceBadge[locale]}** — ${displayGuide.headline[locale]}`);
  if (displayGuide.summary) {
    lines.push(
      `- **${isFr ? "Résumé d'accessibilité" : 'Accessibility summary'}** : ${displayGuide.summary}`,
    );
  }
  for (const section of displayGuide.sections) {
    lines.push('');
    lines.push(`### ${section.heading[locale]}`);
    for (const st of section.statements) {
      lines.push(
        `- [${guideStatusLabel(st.status, locale)}] **${st.label[locale]}**${
          st.detail ? ` — ${st.detail[locale]}` : ''
        }`,
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

interface DeclarationDetails {
  badge: LocalizedText;
  legalBasis: LocalizedText;
  explanation: LocalizedText;
  obligations: LocalizedText[];
}

const DECLARATION_DETAILS: Record<EaaDeclarationStatus, DeclarationDetails> = {
  compliant: {
    badge: {
      fr: 'Conforme aux exigences d’accessibilité (EAA / WCAG 2.1 AA)',
      en: 'Compliant with Accessibility Requirements (EAA / WCAG 2.1 AA)',
    },
    legalBasis: {
      fr: 'Directive (UE) 2019/882 (Annexe I — Livres numériques), Loi n° 2023-171 (DDADUE, art. 16), Décret n° 2023-778 du 14 août 2023.',
      en: 'Directive (EU) 2019/882 (European Accessibility Act, Annex I — E-books and dedicated software).',
    },
    explanation: {
      fr: "L'éditeur déclare que la présente publication numérique satisfait aux exigences d'accessibilité applicables (EPUB Accessibility 1.1 / WCAG 2.1 niveau AA) sous réserve de la validation des vérifications humaines obligatoires listées ci-dessous.",
      en: 'The publisher declares that this digital publication meets the applicable accessibility requirements (EPUB Accessibility 1.1 / WCAG 2.1 Level AA), subject to completion of the mandatory human verifications listed below.',
    },
    obligations: [
      {
        fr: 'Fournir des métadonnées d’accessibilité exactes dans le fichier EPUB (content.opf) et dans les flux distributeurs (ONIX 3.0/3.1 Codelist 196).',
        en: 'Provide accurate accessibility metadata in both the EPUB package document (content.opf) and supply-chain feeds (ONIX 3.0/3.1 Codelist 196).',
      },
      {
        fr: 'Conserver le présent dossier et les preuves de contrôle en cas de demande de l’Arcom ou d’une autorité nationale de surveillance du marché.',
        en: 'Retain this dossier and supporting audit evidence for inspection by the competent market surveillance authority.',
      },
      {
        fr: 'Réévaluer la conformité lors de toute refonte substantielle du fichier et au minimum tous les 5 ans.',
        en: 'Reassess compliance upon any substantial revision of the publication and at least every 5 years.',
      },
    ],
  },
  'disproportionate-burden': {
    badge: {
      fr: 'Dérogation invoquée — Charge disproportionnée (Art. 14 / Annexe VI EAA)',
      en: 'Exemption Claimed — Disproportionate Burden (EAA Art. 14 / Annex VI)',
    },
    legalBasis: {
      fr: 'Directive (UE) 2019/882 (Art. 14 et Annexe VI — Critères d’évaluation de la charge disproportionnée), Loi DDADUE n° 2023-171, contrôle Arcom.',
      en: 'Directive (EU) 2019/882 (Article 14 & Annex VI — Criteria for Assessment of Disproportionate Burden).',
    },
    explanation: {
      fr: "L'éditeur invoque la dérogation pour charge disproportionnée concernant tout ou partie des exigences d'accessibilité. Cette dérogation repose sur une évaluation documentée du rapport entre les coûts nets de mise en conformité, les ressources globales de l'éditeur et le bénéfice estimé pour les personnes handicapées.",
      en: 'The publisher claims the disproportionate burden exemption for specific accessibility requirements, supported by a documented assessment of net compliance costs relative to overall resources and estimated benefit for persons with disabilities.',
    },
    obligations: [
      {
        fr: 'Notifier officiellement l’autorité compétente (Arcom en France) de l’invocation de cette dérogation et tenir l’évaluation chiffrée à sa disposition pendant 5 ans.',
        en: 'Notify the competent national market surveillance authority of this exemption and keep the documented assessment available for 5 years.',
      },
      {
        fr: 'Réévaluer obligatoirement cette dérogation au moins tous les 5 ans, lors de toute modification du service/catalogue ou à la demande de l’autorité compétente.',
        en: 'Mandatory reassessment at least every 5 years, whenever the service/publication is modified, or upon request by the competent authority.',
      },
      {
        fr: 'Déclarer le code ONIX 196 « 76 » (Exception EAA 2 – Charge disproportionnée) et renseigner un résumé transparent pour les lecteurs.',
        en: 'Declare ONIX Codelist 196 code "76" (EAA exception 2 – Disproportionate burden) and provide a clear summary for readers.',
      },
    ],
  },
  'fundamental-alteration': {
    badge: {
      fr: 'Dérogation invoquée — Modification fondamentale (Art. 14 EAA)',
      en: 'Exemption Claimed — Fundamental Alteration (EAA Art. 14)',
    },
    legalBasis: {
      fr: 'Directive (UE) 2019/882 (Art. 14, par. 1, point a — Modification fondamentale de la nature essentielle du produit), Loi DDADUE n° 2023-171, contrôle Arcom.',
      en: 'Directive (EU) 2019/882 (Article 14(1)(a) — Fundamental Alteration of the Basic Nature of the Publication).',
    },
    explanation: {
      fr: "L'éditeur invoque la dérogation pour modification fondamentale au motif que l'application d'une exigence précise d'accessibilité entraînerait une altération substantielle de la nature fondamentale de l'œuvre (ex. livre d'art expérimental, mise en page graphique indissociable du propos). Les autres exigences d'accessibilité applicables restent mises en œuvre dans toute la mesure du possible.",
      en: 'The publisher claims the fundamental alteration exemption because meeting a specific accessibility requirement would fundamentally alter the basic nature of the work. All other applicable accessibility requirements remain implemented to the greatest extent possible.',
    },
    obligations: [
      {
        fr: 'Documenter précisément quelles exigences provoqueraient une modification fondamentale et informer l’autorité compétente (Arcom en France).',
        en: 'Document specifically which requirements would cause a fundamental alteration and notify the competent market surveillance authority.',
      },
      {
        fr: 'Conserver le justificatif pendant 5 ans et procéder à une réévaluation obligatoire tous les 5 ans (ou lors d’une nouvelle édition).',
        en: 'Retain the documented assessment for 5 years and conduct a mandatory reassessment at least every 5 years (or upon any new edition).',
      },
      {
        fr: 'Déclarer le code ONIX 196 « 77 » (Exception EAA 3 – Modification fondamentale) et indiquer les fonctionnalités accessibles présentes.',
        en: 'Declare ONIX Codelist 196 code "77" (EAA exception 3 – Fundamental modification) and disclose available accessibility features.',
      },
    ],
  },
  'microenterprise-exempt': {
    badge: {
      fr: 'Exemption micro-entreprise (< 10 salariés ET CA/bilan ≤ 2 M€)',
      en: 'Microenterprise Exemption (< 10 Staff AND Turnover/Balance Sheet ≤ €2M)',
    },
    legalBasis: {
      fr: 'Directive (UE) 2019/882 (Art. 4, par. 5 & Art. 14, par. 5 — Exemption des micro-entreprises fournissant des services), Loi DDADUE n° 2023-171.',
      en: 'Directive (EU) 2019/882 (Article 4(5) & Article 14(5) — Microenterprise Exemption for Services).',
    },
    explanation: {
      fr: "L'éditeur déclare relever du statut légal de micro-entreprise (moins de 10 personnes employées et chiffre d'affaires annuel ou total du bilan annuel n'excédant pas 2 millions d'euros). Bien qu'exempté de certaines obligations légales de service, l'éditeur documente ici l'état d'accessibilité de l'ouvrage par transparence envers les lecteurs, librairies et bibliothèques.",
      en: 'The publisher declares microenterprise status (fewer than 10 employees and annual turnover or annual balance sheet total not exceeding €2 million). Although exempt from certain statutory service obligations, the publisher documents the book’s accessibility state here for transparency toward readers, bookstores, and libraries.',
    },
    obligations: [
      {
        fr: 'Vérifier le maintien des seuils légaux de micro-entreprise à chaque exercice et réévaluer le statut au moins tous les 5 ans (ou dès dépassement des seuils).',
        en: 'Verify microenterprise threshold eligibility each fiscal year and reassess at least every 5 years (or immediately if thresholds are exceeded).',
      },
      {
        fr: 'Tenir les justificatifs comptables et d’effectifs à disposition en cas de contrôle de l’autorité compétente (Arcom en France).',
        en: 'Keep staffing and financial eligibility evidence available upon request by the competent market surveillance authority.',
      },
      {
        fr: 'Déclarer le code ONIX 196 « 75 » (Exception EAA 1 – Micro-entreprises) tout en conservant les bonnes pratiques d’accessibilité reconnues par les libraires.',
        en: 'Declare ONIX Codelist 196 code "75" (EAA exception 1 – Micro-enterprises) while maintaining good accessibility practices valued by retailers.',
      },
    ],
  },
};

/**
 * Renders a pre-filled printable HTML5 Arcom (FR) / EAA (EN) compliance or
 * exemption justification dossier with strict HTML escaping and zero external assets.
 */
export function renderArcomDossierHtml(
  input: ArcomDossierInput,
  archive: EpubArchive,
  report: AuditReport,
  locale: Locale,
): string {
  const isFr = locale === 'fr';
  const details = DECLARATION_DETAILS[input.declarationStatus];
  const evalDateRaw = input.evaluationDate?.trim() || report.auditedAt;
  const reassessmentDate = computeFiveYearReassessmentDate(evalDateRaw, locale);
  const manualChecks =
    report.manualChecksRequired.length > 0
      ? report.manualChecksRequired
      : FALLBACK_MANUAL_CHECKS;

  const docTitle = isFr
    ? `Fiche justificative Arcom / EAA — ${input.bookTitle}`
    : `EAA Accessibility Compliance Dossier — ${input.bookTitle}`;

  const notesHtml = input.justificationNotes?.trim()
    ? `<pre>${escapeHtml(input.justificationNotes.trim())}</pre>`
    : `<p><em>${escapeHtml(
        isFr
          ? 'Aucune note complémentaire saisie. Complétez cette rubrique avant archivage ou transmission à l’Arcom (notamment les éléments chiffrés en cas de charge disproportionnée).'
          : 'No additional justification notes entered. Complete this section before archiving or submitting to the competent authority (including cost/benefit figures for disproportionate burden).',
      )}</em></p>`;

  const manualListHtml = manualChecks
    .map(
      (check) =>
        `<li><strong>☐ ${escapeHtml(check.title[locale])}</strong> (${escapeHtml(
          check.standardRef,
        )}) — ${escapeHtml(check.verificationMethod[locale])}</li>`,
    )
    .join('\n        ');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(docTitle)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <main>
    <header>
      <h1>${escapeHtml(
        isFr
          ? "Fiche justificative d'accessibilité numérique (Arcom / EAA)"
          : 'European Accessibility Act (EAA) Compliance & Justification Dossier',
      )}</h1>
      <p><span class="badge ${
        input.declarationStatus === 'compliant' ? 'badge-pass' : 'badge-warning'
      }">${escapeHtml(details.badge[locale])}</span></p>
    </header>

    <section>
      <h2>${escapeHtml(
        isFr ? "1. Identification de l'éditeur et de la publication" : '1. Publisher & Publication Identification',
      )}</h2>
      <table>
        <tbody>
          <tr>
            <th>${escapeHtml(isFr ? 'Maison d’édition / Éditeur' : 'Publisher')}</th>
            <td>${escapeHtml(input.publisherName)}</td>
          </tr>
          <tr>
            <th>${escapeHtml(isFr ? 'SIRET / Identifiant légal' : 'Business Registration / ID')}</th>
            <td>${escapeHtml(
              input.publisherSiretOrId?.trim() || (isFr ? 'Non renseigné' : 'Not provided'),
            )}</td>
          </tr>
          <tr>
            <th>${escapeHtml(isFr ? 'Contact accessibilité' : 'Accessibility Contact')}</th>
            <td>${escapeHtml(input.contactEmail)}</td>
          </tr>
          <tr>
            <th>${escapeHtml(isFr ? 'Titre de la publication' : 'Publication Title')}</th>
            <td>${escapeHtml(input.bookTitle)}</td>
          </tr>
          <tr>
            <th>${escapeHtml(isFr ? 'ISBN / Identifiant' : 'ISBN / Identifier')}</th>
            <td>${escapeHtml(input.bookIsbnOrIdentifier)}</td>
          </tr>
          <tr>
            <th>${escapeHtml(isFr ? 'Date de publication' : 'Publication Date')}</th>
            <td>${escapeHtml(formatDate(input.publicationDate, locale))}</td>
          </tr>
          <tr>
            <th>${escapeHtml(isFr ? 'Fichier technique analysé' : 'Analyzed EPUB File')}</th>
            <td><code>${escapeHtml(archive.fileName)}</code> — EPUB ${escapeHtml(
              archive.version,
            )} (${escapeHtml(archive.layout)})</td>
          </tr>
          <tr>
            <th>${escapeHtml(isFr ? 'Évaluateur' : 'Evaluator')}</th>
            <td>${escapeHtml(
              input.evaluatorName?.trim() || input.publisherName,
            )}</td>
          </tr>
          <tr>
            <th>${escapeHtml(isFr ? "Date d'évaluation" : 'Evaluation Date')}</th>
            <td>${escapeHtml(formatDate(evalDateRaw, locale))}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section>
      <h2>${escapeHtml(
        isFr ? '2. Statut déclaratif et cadre réglementaire' : '2. Declaration Status & Legal Framework',
      )}</h2>
      <p><strong>${escapeHtml(isFr ? 'Base juridique' : 'Legal basis')} :</strong> ${escapeHtml(
        details.legalBasis[locale],
      )}</p>
      <p>${escapeHtml(details.explanation[locale])}</p>

      <h3>${escapeHtml(isFr ? 'Obligations associées' : 'Associated Obligations')}</h3>
      <ul>
        ${details.obligations
          .map((item) => `<li>${escapeHtml(item[locale])}</li>`)
          .join('\n        ')}
      </ul>
    </section>

    <section>
      <h2>${escapeHtml(
        isFr ? "3. Synthèse de l'audit technique automatisé" : '3. Automated Technical Audit Summary',
      )}</h2>
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-value">${report.score} / 100</div><div class="kpi-label">${escapeHtml(
          isFr ? 'Score automatisé' : 'Automated score',
        )}</div></div>
        <div class="kpi"><div class="kpi-value">${report.passedRules} / ${report.totalRules}</div><div class="kpi-label">${escapeHtml(
          isFr ? 'Règles validées' : 'Rules passed',
        )}</div></div>
        <div class="kpi"><div class="kpi-value">${report.counts.errors}</div><div class="kpi-label">${escapeHtml(
          isFr ? 'Erreurs' : 'Errors',
        )}</div></div>
        <div class="kpi"><div class="kpi-value">${report.counts.warnings}</div><div class="kpi-label">${escapeHtml(
          isFr ? 'Avertissements' : 'Warnings',
        )}</div></div>
        <div class="kpi"><div class="kpi-value">${escapeHtml(report.sobriety.ecoGrade)}</div><div class="kpi-label">${escapeHtml(
          isFr ? 'Sobriété Qualebook' : 'Qualebook sobriety',
        )}</div></div>
      </div>
      <h3>${escapeHtml(
        isFr
          ? 'Vérifications humaines obligatoires complémentaires'
          : 'Mandatory Complementary Human Verifications',
      )}</h3>
      <ul>
        ${manualListHtml}
      </ul>
    </section>

    <section>
      <h2>${escapeHtml(
        isFr ? "4. Notes et justifications de l'éditeur" : '4. Publisher Justification Notes',
      )}</h2>
      ${notesHtml}
    </section>

    <section class="notice notice-warn" role="note">
      <h2>${escapeHtml(
        isFr
          ? '5. Rappel légal : réévaluation obligatoire tous les 5 ans & limites'
          : '5. Legal Reminder: Mandatory 5-Year Reassessment & Scope Limits',
      )}</h2>
      <p><strong>${escapeHtml(
        isFr ? 'Échéance de réévaluation quinquennale (5 ans)' : '5-Year Reassessment Deadline',
      )} :</strong> ${escapeHtml(reassessmentDate)}.</p>
      <p>${escapeHtml(
        isFr
          ? 'Conformément à la directive (UE) 2019/882 (EAA) et au droit français (contrôle Arcom), l’évaluation documentée doit être conservée et réévaluée au moins tous les 5 ans, lors de toute modification du service ou de l’édition, ou à la demande de l’autorité compétente.'
          : 'Under Directive (EU) 2019/882 (European Accessibility Act), this documented assessment must be retained and reassessed at least every 5 years, whenever the publication or service changes, or upon request by the competent market surveillance authority.',
      )}</p>
      <p>${escapeHtml(
        isFr
          ? 'Avertissement de transparence : ce dossier est pré-rempli localement par ClairEPUB à partir de contrôles automatisés déterministes (0 octet envoyé, sans IA). Les contrôles automatisés ne suffisent pas à eux seuls à prouver la conformité complète ; ce document ne constitue ni un conseil juridique ni une certification officielle.'
          : 'Transparency notice: this dossier is pre-filled locally by ClairEPUB from deterministic automated checks (0 bytes uploaded, no AI). Automated checks alone cannot prove complete accessibility conformance; this document does not constitute legal advice or official certification.',
      )}</p>
    </section>

    <footer>
      ${escapeHtml(
        isFr
          ? 'Document préparé localement avec ClairEPUB — Responsabilité éditoriale et déclarative de l’éditeur.'
          : 'Document prepared locally with ClairEPUB — Legal and editorial responsibility remains with the publisher.',
      )}
    </footer>
  </main>
</body>
</html>`;
}

/**
 * Renders a Markdown version of the Arcom (FR) / EAA (EN) compliance and
 * exemption justification dossier.
 */
export function renderArcomDossierMarkdown(
  input: ArcomDossierInput,
  archive: EpubArchive,
  report: AuditReport,
  locale: Locale,
): string {
  const isFr = locale === 'fr';
  const details = DECLARATION_DETAILS[input.declarationStatus];
  const evalDateRaw = input.evaluationDate?.trim() || report.auditedAt;
  const reassessmentDate = computeFiveYearReassessmentDate(evalDateRaw, locale);
  const manualChecks =
    report.manualChecksRequired.length > 0
      ? report.manualChecksRequired
      : FALLBACK_MANUAL_CHECKS;

  const lines: string[] = [];

  lines.push(
    isFr
      ? `# Fiche justificative d'accessibilité numérique (Arcom / EAA) — ${input.bookTitle}`
      : `# European Accessibility Act (EAA) Compliance Dossier — ${input.bookTitle}`,
  );
  lines.push('');
  lines.push(`**${details.badge[locale]}**`);
  lines.push('');

  lines.push(
    isFr
      ? "## 1. Identification de l'éditeur et de la publication"
      : '## 1. Publisher & Publication Identification',
  );
  lines.push('');
  lines.push(`- **${isFr ? 'Éditeur' : 'Publisher'}** : ${input.publisherName}`);
  lines.push(
    `- **${isFr ? 'SIRET / Identifiant légal' : 'Business Registration / ID'}** : ${
      input.publisherSiretOrId?.trim() || (isFr ? 'Non renseigné' : 'Not provided')
    }`,
  );
  lines.push(`- **${isFr ? 'Contact accessibilité' : 'Accessibility Contact'}** : ${input.contactEmail}`);
  lines.push(`- **${isFr ? 'Titre' : 'Title'}** : ${input.bookTitle}`);
  lines.push(`- **${isFr ? 'ISBN / Identifiant' : 'ISBN / Identifier'}** : ${input.bookIsbnOrIdentifier}`);
  lines.push(
    `- **${isFr ? 'Date de publication' : 'Publication Date'}** : ${formatDate(
      input.publicationDate,
      locale,
    )}`,
  );
  lines.push(
    `- **${isFr ? 'Fichier EPUB analysé' : 'Analyzed EPUB File'}** : \`${archive.fileName}\` (EPUB ${archive.version}, ${archive.layout})`,
  );
  lines.push(
    `- **${isFr ? 'Évaluateur' : 'Evaluator'}** : ${
      input.evaluatorName?.trim() || input.publisherName
    }`,
  );
  lines.push(
    `- **${isFr ? "Date d'évaluation" : 'Evaluation Date'}** : ${formatDate(evalDateRaw, locale)}`,
  );

  lines.push('');
  lines.push(
    isFr
      ? '## 2. Statut déclaratif et cadre réglementaire'
      : '## 2. Declaration Status & Legal Framework',
  );
  lines.push('');
  lines.push(`- **${isFr ? 'Base juridique' : 'Legal basis'}** : ${details.legalBasis[locale]}`);
  lines.push('');
  lines.push(details.explanation[locale]);
  lines.push('');
  lines.push(isFr ? '### Obligations associées' : '### Associated Obligations');
  for (const obligation of details.obligations) {
    lines.push(`- ${obligation[locale]}`);
  }

  lines.push('');
  lines.push(
    isFr
      ? "## 3. Synthèse de l'audit technique automatisé"
      : '## 3. Automated Technical Audit Summary',
  );
  lines.push('');
  lines.push(
    `- **${isFr ? 'Score automatisé' : 'Automated score'}** : ${report.score} / 100 (${report.passedRules} / ${report.totalRules})`,
  );
  lines.push(
    `- **${isFr ? 'Erreurs / Avertissements / Infos' : 'Errors / Warnings / Infos'}** : ${report.counts.errors} / ${report.counts.warnings} / ${report.counts.infos}`,
  );
  lines.push(
    `- **${isFr ? 'Sobriété Qualebook' : 'Qualebook sobriety'}** : ${
      report.sobriety.ecoGrade
    } (${formatByteSize(report.sobriety.totalByteSize, locale)})`,
  );
  lines.push('');
  lines.push(
    isFr
      ? '### Vérifications humaines obligatoires complémentaires'
      : '### Mandatory Complementary Human Verifications',
  );
  for (const check of manualChecks) {
    lines.push(
      `- [ ] **${check.title[locale]}** (${check.standardRef}) — ${check.verificationMethod[locale]}`,
    );
  }

  lines.push('');
  lines.push(
    isFr
      ? "## 4. Notes et justifications de l'éditeur"
      : '## 4. Publisher Justification Notes',
  );
  lines.push('');
  lines.push(
    input.justificationNotes?.trim() ||
      (isFr
        ? '_Aucune note complémentaire saisie._'
        : '_No additional justification notes entered._'),
  );

  lines.push('');
  lines.push(
    isFr
      ? '## 5. Rappel légal : réévaluation tous les 5 ans & limites des contrôles automatisés'
      : '## 5. Legal Reminder: Mandatory 5-Year Reassessment & Automated Audit Limits',
  );
  lines.push('');
  lines.push(
    `- **${
      isFr ? 'Prochaine réévaluation obligatoire (5 ans)' : 'Mandatory 5-year reassessment deadline'
    }** : ${reassessmentDate}`,
  );
  lines.push(
    isFr
      ? '- Conformément à la directive (UE) 2019/882 (EAA) et au contrôle exercé par l’Arcom en France, cette évaluation doit être conservée et réévaluée au moins tous les 5 ans, lors de toute modification de l’édition ou à la demande de l’autorité compétente.'
      : '- Under Directive (EU) 2019/882 (EAA), this assessment must be retained and reassessed at least every 5 years, upon any modification to the publication/service, or upon request by the competent authority.',
  );
  lines.push(
    isFr
      ? '- **Limites méthodologiques** : Les contrôles automatisés déterministes réalisés localement par ClairEPUB ne suffisent pas à eux seuls à établir la conformité juridique complète et ne constituent ni un avis juridique ni une certification officielle.'
      : '- **Methodological limits**: Deterministic automated checks performed locally by ClairEPUB cannot alone establish complete legal compliance and do not constitute legal advice or official certification.',
  );

  return `${lines.join('\n')}\n`;
}
