import { fmt, getMessages } from '../i18n/index.ts';
import {
  renderArcomDossierHtml,
  renderArcomDossierMarkdown,
  renderAuditReportHtml,
  renderAuditReportMarkdown,
} from '../metadata/index.ts';
import type {
  ArcomDossierInput,
  AuditReport,
  DisplayGuideCard,
  EaaDeclarationStatus,
  EpubArchive,
  LicenseCapabilities,
  LicenseState,
  Locale,
} from '../types/epub.ts';
import {
  badge,
  btn,
  downloadTextFile,
  el,
  field,
  isExternalBaseUrl,
  slugifyFilename,
  withBase,
} from './dom.ts';

function parseSafeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export interface ExportPanelOptions {
  archive: EpubArchive;
  report: AuditReport;
  displayGuide: DisplayGuideCard;
  licenseState: LicenseState;
  licenseCaps: LicenseCapabilities;
  locale: Locale;
  arcomDraft: ArcomDossierInput;
  licenseFeedback: { kind: 'pass' | 'error'; text: string } | null;
  onDownloadEpub: () => void;
  onArcomDraftChange: (next: ArcomDossierInput) => void;
  onActivateLicense: (key: string) => Promise<void>;
  onClearLicense: () => void;
  onAnnounce: (message: string) => void;
}

const STATUSES: EaaDeclarationStatus[] = [
  'compliant',
  'disproportionate-burden',
  'fundamental-alteration',
  'microenterprise-exempt',
];

export function createInitialArcomDraft(archive: EpubArchive): ArcomDossierInput {
  const today = new Date().toISOString().slice(0, 10);
  const exMap: Record<string, EaaDeclarationStatus> = {
    'eaa-disproportionate-burden': 'disproportionate-burden',
    'eaa-fundamental-alteration': 'fundamental-alteration',
    'eaa-microenterprise': 'microenterprise-exempt',
  };
  return {
    publisherName: archive.metadata.publisher || '',
    publisherSiretOrId: '',
    contactEmail: '',
    bookTitle: archive.metadata.title || archive.fileName,
    bookIsbnOrIdentifier: archive.metadata.identifier || '',
    publicationDate: today,
    declarationStatus: (archive.a11y.exemption && exMap[archive.a11y.exemption]) || 'compliant',
    justificationNotes: '',
    evaluatorName: archive.a11y.certifiedBy ?? '',
    evaluationDate: today,
  };
}

export function renderExportPanel(opts: ExportPanelOptions): HTMLElement {
  const {
    archive,
    report,
    displayGuide,
    licenseState,
    licenseCaps,
    locale,
    arcomDraft,
    licenseFeedback,
    onDownloadEpub,
    onArcomDraftChange,
    onActivateLicense,
    onClearLicense,
    onAnnounce,
  } = opts;

  const ex = getMessages(locale).ex;
  const m = getMessages(locale).m;
  const slug = slugifyFilename(archive.metadata.title || archive.fileName);
  const epubName = `${slug}-accessible.epub`;
  const arcom: ArcomDossierInput = { ...arcomDraft };
  const root = el('div', { className: 'stack' });
  const termsHref = withBase(locale === 'en' ? '/en/legal/#terms' : '/legal/#cgv');
  const externalLinkAttrs = isExternalBaseUrl()
    ? { target: '_blank', rel: 'noopener' }
    : {};
  const indieCheckoutUrl = parseSafeHttpsUrl(import.meta.env.VITE_CHECKOUT_INDIE_URL);
  const studioCheckoutUrl = parseSafeHttpsUrl(import.meta.env.VITE_CHECKOUT_STUDIO_URL);

  // 1. Download Accessible EPUB
  const epSec = el(
    'section',
    { className: 'card stack-sm', attrs: { 'aria-labelledby': 'ex-ep-h' } },
    el('h2', { id: 'ex-ep-h', text: ex.epH }),
    el('p', { className: 'small muted', text: ex.epB }),
    el('p', { className: 'small', text: fmt(ex.epSc, { score: report.score, errors: report.counts.errors, warnings: report.counts.warnings }) }),
  );

  if (report.readOnlyMode) {
    epSec.appendChild(el('p', { className: 'callout callout-warning small', text: ex.epRo }));
  } else if (licenseCaps.canExportEpub) {
    epSec.appendChild(
      el(
        'div',
        { className: 'row-wrap' },
        btn(fmt(ex.epBtn, { filename: epubName }), onDownloadEpub, { cls: 'btn-primary', testId: 'download-epub-btn' }),
        archive.isDemoBook ? badge(ex.epDemo, 'pass') : null,
      ),
    );
  } else {
    epSec.appendChild(
      el(
        'div',
        { className: 'callout callout-editorial stack-sm', attrs: { 'data-testid': 'epub-license-notice' } },
        el('h3', { text: ex.pwT }),
        el('p', { className: 'small', text: ex.pwFree }),
        el('p', { className: 'small muted', text: ex.pwOffer }),
        el(
          'div',
          { className: 'row-wrap' },
          btn(ex.pwBtn, () => {
            const inp = document.getElementById('license-key-input');
            inp?.focus();
            inp?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, { cls: 'btn-sm' }),
          el('a', {
            className: 'btn btn-sm',
            text: ex.liTerms,
            attrs: { href: termsHref, 'data-testid': 'paywall-terms-link', ...externalLinkAttrs },
          }),
        ),
      ),
    );
  }
  root.appendChild(epSec);

  // 2. Compliance Reports
  const noRep = !licenseCaps.canExportFullReports;
  root.appendChild(
    el(
      'section',
      { className: 'card stack-sm', attrs: { 'aria-labelledby': 'ex-rp-h' } },
      el('h2', { id: 'ex-rp-h', text: ex.rpH }),
      el('p', { className: 'small muted', text: ex.rpB }),
      el(
        'div',
        { className: 'row-wrap' },
        btn(ex.rpHtml, () => {
          downloadTextFile(renderAuditReportHtml(archive, report, displayGuide, locale), `${slug}-rapport-accessibilite.html`, 'text/html;charset=utf-8');
          onAnnounce(fmt(ex.rpDone, { format: 'HTML' }));
        }, { disabled: noRep, testId: 'download-report-html-btn' }),
        btn(ex.rpMd, () => {
          downloadTextFile(renderAuditReportMarkdown(archive, report, displayGuide, locale), `${slug}-rapport-accessibilite.md`, 'text/markdown;charset=utf-8');
          onAnnounce(fmt(ex.rpDone, { format: 'Markdown' }));
        }, { disabled: noRep, testId: 'download-report-md-btn' }),
      ),
      noRep ? el('p', { className: 'small muted', text: ex.rpGate }) : null,
    ),
  );

  // 3. Arcom / EAA Dossier Form
  const mkInput = (id: string, lbl: string, val: string, type: 'text' | 'email' | 'date', set: (v: string) => void) => {
    const inp = el('input', {
      id,
      attrs: { type },
      on: {
        input: () => {
          set(inp.value);
          onArcomDraftChange({ ...arcom });
        },
      },
    });
    inp.value = val;
    return field(id, lbl, inp);
  };

  const stSel = el(
    'select',
    {
      id: 'arcom-status',
      on: {
        change: () => {
          arcom.declarationStatus = stSel.value as EaaDeclarationStatus;
          onArcomDraftChange({ ...arcom });
        },
      },
    },
    ...STATUSES.map((s) => el('option', { text: ex.sts[s], attrs: { value: s, selected: arcom.declarationStatus === s } })),
  );

  const notes = el('textarea', {
    id: 'arcom-notes',
    attrs: { rows: '3' },
    on: {
      input: () => {
        arcom.justificationNotes = notes.value;
        onArcomDraftChange({ ...arcom });
      },
    },
  });
  notes.value = arcom.justificationNotes ?? '';

  const baseName = `${slug}-${locale === 'fr' ? 'fiche-arcom' : 'eaa-declaration'}`;
  root.appendChild(
    el(
      'section',
      { className: 'card stack-sm', attrs: { 'aria-labelledby': 'ex-ar-h' } },
      el('h2', { id: 'ex-ar-h', text: ex.arH }),
      el('p', { className: 'small muted', text: ex.arB }),
      el(
        'div',
        { className: 'form-grid-2' },
        mkInput('arcom-pub', ex.pub, arcom.publisherName, 'text', (v) => { arcom.publisherName = v; }),
        mkInput('arcom-siret', ex.siret, arcom.publisherSiretOrId ?? '', 'text', (v) => { arcom.publisherSiretOrId = v; }),
        mkInput('arcom-mail', ex.mail, arcom.contactEmail, 'email', (v) => { arcom.contactEmail = v; }),
        mkInput('arcom-title', ex.bTit, arcom.bookTitle, 'text', (v) => { arcom.bookTitle = v; }),
        mkInput('arcom-isbn', ex.isbn, arcom.bookIsbnOrIdentifier, 'text', (v) => { arcom.bookIsbnOrIdentifier = v; }),
        mkInput('arcom-pdate', ex.pDate, arcom.publicationDate, 'date', (v) => { arcom.publicationDate = v; }),
        mkInput('arcom-evn', ex.evN, arcom.evaluatorName ?? '', 'text', (v) => { arcom.evaluatorName = v; }),
        mkInput('arcom-evd', ex.evD, arcom.evaluationDate ?? '', 'date', (v) => { arcom.evaluationDate = v; }),
      ),
      field('arcom-status', ex.stat, stSel),
      field('arcom-notes', ex.notes, notes),
      el(
        'div',
        { className: 'row-wrap' },
        btn(ex.arHtml, () => {
          downloadTextFile(renderArcomDossierHtml(arcom, archive, report, locale), `${baseName}.html`, 'text/html;charset=utf-8');
          onAnnounce(fmt(ex.arDone, { format: 'HTML' }));
        }, { cls: 'btn-primary', disabled: noRep, testId: 'download-arcom-html-btn' }),
        btn(ex.arMd, () => {
          downloadTextFile(renderArcomDossierMarkdown(arcom, archive, report, locale), `${baseName}.md`, 'text/markdown;charset=utf-8');
          onAnnounce(fmt(ex.arDone, { format: 'Markdown' }));
        }, { disabled: noRep, testId: 'download-arcom-md-btn' }),
      ),
      noRep ? el('p', { className: 'small muted', text: ex.rpGate }) : null,
    ),
  );

  // 4. Offline Ed25519 License
  const licSec = el(
    'section',
    { id: 'license-section', className: 'card stack-sm', attrs: { 'aria-labelledby': 'ex-li-h' } },
    el('h2', { id: 'ex-li-h', text: ex.liH }),
    el('p', { className: 'small muted', text: ex.liB }),
  );

  if (licenseState.valid && licenseState.tier !== 'free' && licenseState.payload) {
    const p = licenseState.payload;
    const dl = el(
      'dl',
      { className: 'license-dl' },
      el('dt', { text: ex.liTier }),
      el('dd', { text: licenseState.tier === 'studio' ? m.studio : m.indie }),
      el('dt', { text: ex.liSeats }),
      el('dd', { text: String(p.seats) }),
      el('dt', { text: ex.liDate }),
      el('dd', { text: p.issuedAt }),
      el('dt', { text: ex.liId }),
      el('dd', undefined, el('code', { text: p.id })),
      p.holder ? el('dt', { text: ex.liHold }) : null,
      p.holder ? el('dd', { text: p.holder }) : null,
    );
    licSec.appendChild(
      el(
        'div',
        { className: 'callout callout-pass', attrs: { 'data-testid': 'license-active-card' } },
        el('h3', { text: `✓ ${ex.liAct}` }),
        dl,
        btn(ex.liClr, onClearLicense, { cls: 'btn-sm', testId: 'clear-license-btn' }),
      ),
    );
  } else {
    licSec.appendChild(
      el('div', { className: 'callout callout-editorial small' }, el('strong', { text: ex.liFree }), el('p', { text: ex.liFreeB })),
    );
  }

  licSec.appendChild(
    el(
      'div',
      { className: 'row-wrap' },
      indieCheckoutUrl
        ? el('a', {
            className: 'btn btn-sm btn-primary',
            text: ex.liBuyIndie,
            attrs: { href: indieCheckoutUrl, target: '_blank', rel: 'noopener noreferrer', 'data-testid': 'checkout-indie-link' },
          })
        : null,
      studioCheckoutUrl
        ? el('a', {
            className: 'btn btn-sm',
            text: ex.liBuyStudio,
            attrs: { href: studioCheckoutUrl, target: '_blank', rel: 'noopener noreferrer', 'data-testid': 'checkout-studio-link' },
          })
        : null,
      el('a', {
        className: 'btn btn-sm',
        text: ex.liTerms,
        attrs: { href: termsHref, 'data-testid': 'license-terms-link', ...externalLinkAttrs },
      }),
    ),
  );

  const keyInput = el('input', {
    id: 'license-key-input',
    attrs: { type: 'text', placeholder: ex.liPh, autocomplete: 'off', spellcheck: 'false' },
  });
  const submitBtn = btn(ex.liGo, undefined, { cls: 'btn-primary', type: 'submit', testId: 'activate-license-btn' });

  licSec.appendChild(
    el(
      'form',
      {
        className: 'stack-sm',
        on: {
          submit: async (e) => {
            e.preventDefault();
            const raw = keyInput.value.trim();
            if (!raw) return;
            submitBtn.disabled = true;
            try {
              await onActivateLicense(raw);
            } finally {
              submitBtn.disabled = false;
            }
          },
        },
      },
      field('license-key-input', ex.liKey, keyInput),
      el('div', undefined, submitBtn),
    ),
  );

  if (licenseFeedback) {
    licSec.appendChild(
      el('p', {
        className: licenseFeedback.kind === 'pass' ? 'callout callout-pass small' : 'callout callout-error small',
        text: licenseFeedback.text,
        attrs: { role: licenseFeedback.kind === 'error' ? 'alert' : 'status', 'data-testid': 'license-feedback' },
      }),
    );
  }
  root.appendChild(licSec);

  return root;
}
