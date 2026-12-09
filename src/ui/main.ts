/// <reference types="vite/client" />

import './styles.css';

import {
  applyA11yMetadata,
  applyAltTexts,
  applyMechanicalFixes,
  auditEpub,
  createDemoEpubBytes,
  parseEpub,
  previewMechanicalFixes,
  serializeEpub,
} from '../core/index.ts';
import {
  applyDocumentLocale,
  detectInitialLocale,
  fmt,
  getMessages,
  persistLocale,
} from '../i18n/index.ts';
import {
  buildDisplayGuideCard,
  clearStoredLicense,
  getLicenseCapabilities,
  loadStoredLicense,
  saveLicenseKey,
} from '../metadata/index.ts';
import type {
  A11yMetadata,
  AltTextUpdate,
  ArcomDossierInput,
  AuditReport,
  EpubArchive,
  FixId,
  FixPreview,
  LicenseState,
  Locale,
} from '../types/epub.ts';
import { renderAltStudio, syncAltDraftsFromArchive, type AltStudioState } from './alt-studio.ts';
import { renderAuditPanel, type AuditPanelState } from './audit-panel.ts';
import {
  badge,
  BlobUrlTracker,
  btn,
  downloadBinaryFile,
  el,
  isExternalBaseUrl,
  slugifyFilename,
  withBase,
} from './dom.ts';
import { formatDropzoneError, renderDropzone } from './dropzone.ts';
import { createInitialArcomDraft, renderExportPanel } from './export-panel.ts';
import { cloneA11yMetadata, renderMetadataPanel } from './metadata-panel.ts';

type TabId = 'audit' | 'alt-studio' | 'metadata' | 'export';
const TABS: TabId[] = ['audit', 'alt-studio', 'metadata', 'export'];
const blobTracker = new BlobUrlTracker();

const state: {
  locale: Locale;
  isLoading: boolean;
  dropzoneError: string | null;
  archive: EpubArchive | null;
  report: AuditReport | null;
  fixPreview: FixPreview | null;
  activeTab: TabId;
  licenseState: LicenseState;
  licenseFeedback: { kind: 'pass' | 'error'; text: string } | null;
  auditState: AuditPanelState;
  altState: AltStudioState;
  metadataDraft: A11yMetadata | null;
  lastMetadataInjectedMsg: string | null;
  arcomDraft: ArcomDossierInput | null;
} = {
  locale: detectInitialLocale(),
  isLoading: false,
  dropzoneError: null,
  archive: null,
  report: null,
  fixPreview: null,
  activeTab: 'audit',
  licenseState: { tier: 'free', valid: false, key: null, payload: null },
  licenseFeedback: null,
  auditState: { severityFilter: 'all', categoryFilter: 'all', checkedManualIds: new Set(), lastFixFeedback: null },
  altState: { filter: 'all', drafts: new Map(), lastImportResult: null, lastAppliedMessage: null },
  metadataDraft: null,
  lastMetadataInjectedMsg: null,
  arcomDraft: null,
};

let liveEl: HTMLElement | null = null;
let shellEl: HTMLElement | null = null;

function announce(msg: string): void {
  if (!liveEl) return;
  liveEl.textContent = '';
  globalThis.requestAnimationFrame(() => {
    if (liveEl) liveEl.textContent = msg;
  });
}

function setArchive(archive: EpubArchive, reset: boolean): void {
  state.archive = archive;
  state.report = auditEpub(archive);
  state.fixPreview = previewMechanicalFixes(archive);
  if (reset) {
    state.activeTab = 'audit';
    state.auditState = { severityFilter: 'all', categoryFilter: 'all', checkedManualIds: new Set(), lastFixFeedback: null };
    state.altState = { filter: 'all', drafts: new Map(), lastImportResult: null, lastAppliedMessage: null };
    state.metadataDraft = cloneA11yMetadata(archive.a11y);
    state.lastMetadataInjectedMsg = null;
    state.arcomDraft = createInitialArcomDraft(archive);
  }
  syncAltDraftsFromArchive(archive.images, state.altState.drafts, true);
}

function resetToLanding(): void {
  blobTracker.revokeAll();
  state.archive = null;
  state.report = null;
  state.fixPreview = null;
  state.dropzoneError = null;
  state.metadataDraft = null;
  state.arcomDraft = null;
  render();
}

function loadDemo(): void {
  state.isLoading = true;
  state.dropzoneError = null;
  render();
  try {
    const archive = parseEpub(createDemoEpubBytes(), 'clairepub-demo-livre.epub', { isDemoBook: true });
    setArchive(archive, true);
    state.isLoading = false;
    render();
    announce(`${archive.metadata.title} (${state.report?.score ?? 0}/100)`);
    window.scrollTo(0, 0);
    document.getElementById('main-content')?.focus({ preventScroll: true });
  } catch (err) {
    state.isLoading = false;
    state.dropzoneError = formatDropzoneError(state.locale, err instanceof Error ? err.message : String(err));
    render();
  }
}

async function loadFile(file: File): Promise<void> {
  if (!file.name.toLowerCase().endsWith('.epub')) {
    state.dropzoneError = getMessages(state.locale).dz.notEpub;
    render();
    return;
  }
  state.isLoading = true;
  state.dropzoneError = null;
  render();
  try {
    const archive = parseEpub(new Uint8Array(await file.arrayBuffer()), file.name, { isDemoBook: false });
    setArchive(archive, true);
    state.isLoading = false;
    render();
    announce(`${archive.metadata.title || file.name} (${state.report?.score ?? 0}/100)`);
    window.scrollTo(0, 0);
    document.getElementById('main-content')?.focus({ preventScroll: true });
  } catch (err) {
    state.isLoading = false;
    state.dropzoneError = formatDropzoneError(state.locale, err instanceof Error ? err.message : String(err));
    render();
  }
}

function applyFixes(ids: FixId[]): void {
  if (!state.archive || !state.report) return;
  const before = state.report.score;
  const res = applyMechanicalFixes(state.archive, ids);
  setArchive(res.archive, false);
  const msg = fmt(getMessages(state.locale).au.applied, {
    count: res.appliedChanges.length,
    before,
    after: state.report.score,
  });
  state.auditState.lastFixFeedback = msg;
  render();
  announce(msg);
}

function applyAlts(updates: AltTextUpdate[]): void {
  if (!state.archive) return;
  setArchive(applyAltTexts(state.archive, updates), false);
  const msg = fmt(getMessages(state.locale).al.applied, { score: state.report?.score ?? 0 });
  state.altState.lastAppliedMessage = msg;
  render();
  announce(msg);
}

function injectMeta(meta: A11yMetadata): void {
  if (!state.archive) return;
  state.metadataDraft = cloneA11yMetadata(meta);
  setArchive(applyA11yMetadata(state.archive, meta), false);
  const msg = fmt(getMessages(state.locale).md.injected, { score: state.report?.score ?? 0 });
  state.lastMetadataInjectedMsg = msg;
  render();
  announce(msg);
}

function downloadEpub(): void {
  if (!state.archive) return;
  const slug = slugifyFilename(state.archive.metadata.title || state.archive.fileName);
  const filename = `${slug}-accessible.epub`;
  downloadBinaryFile(serializeEpub(state.archive), filename, 'application/epub+zip');
  announce(fmt(getMessages(state.locale).ex.epDone, { filename }));
}

async function activateLicense(rawKey: string): Promise<void> {
  const dict = getMessages(state.locale);
  const next = await saveLicenseKey(rawKey);
  state.licenseState = next;
  if (next.valid && next.tier !== 'free') {
    const tier = next.tier === 'studio' ? dict.m.studio : dict.m.indie;
    const text = fmt(dict.ex.liOk, { tier });
    state.licenseFeedback = { kind: 'pass', text };
    render();
    announce(text);
  } else {
    const text = dict.ex.liErr[next.error ?? 'unknown'] ?? dict.ex.liErr.unknown;
    state.licenseFeedback = { kind: 'error', text };
    render();
    announce(text);
  }
}

function clearLicense(): void {
  state.licenseState = clearStoredLicense();
  const text = getMessages(state.locale).ex.liDel;
  state.licenseFeedback = { kind: 'pass', text };
  render();
  announce(text);
}

function switchTab(next: TabId, focusTab = false): void {
  if (state.activeTab === 'alt-studio' && next !== 'alt-studio') blobTracker.revokeAll();
  state.activeTab = next;
  render();
  if (focusTab) document.getElementById(`tab-${next}`)?.focus();
}

function setLocale(next: Locale): void {
  if (state.locale === next) return;
  state.locale = next;
  persistLocale(next);
  render();
}

function createBrandMark(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const s = (tag: string, attrs: Record<string, string>) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const svg = s('svg', { viewBox: '0 0 64 64', width: '32', height: '32', class: 'brand-mark', 'aria-hidden': 'true' }) as SVGSVGElement;
  svg.append(
    s('rect', { width: '64', height: '64', rx: '14', fill: '#165B45' }),
    s('path', { d: 'M14 20.5c5.5-2 12-1.5 18 2.5 6-4 12.5-4.5 18-2.5v25c-5.5-2-12-1.5-18 2.5-6-4-12.5-4.5-18-2.5z', fill: '#FAF9F5' }),
    s('path', { d: 'M32 23v25', stroke: '#165B45', 'stroke-width': '2.5', 'stroke-linecap': 'round' }),
    s('path', { d: 'M20 28.5h7M20 34h7M37 30.5l3 3 6-6.5', fill: 'none', stroke: '#165B45', 'stroke-width': '2.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  );
  return svg;
}

function renderHeader(): HTMLElement {
  const m = getMessages(state.locale).m;
  const licLbl =
    state.licenseState.valid && state.licenseState.tier === 'studio'
      ? m.studio
      : state.licenseState.valid && state.licenseState.tier === 'indie'
        ? m.indie
        : m.free;

  return el(
    'header',
    { className: 'app-header' },
    el(
      'div',
      { className: 'header-inner' },
      el(
        'div',
        { className: 'brand-group' },
        createBrandMark(),
        el('div', undefined, el('span', { className: 'brand-name', text: 'ClairEPUB' }), el('span', { className: 'brand-tagline', text: m.tag })),
      ),
      el(
        'div',
        { className: 'header-actions' },
        el('span', { className: 'privacy-pill', text: m.priv, attrs: { 'data-testid': 'privacy-badge' } }),
        state.archive ? btn(licLbl, () => switchTab('export', true), { cls: 'btn-sm' }) : null,
        state.archive ? btn(m.openOther, resetToLanding, { cls: 'btn-sm', testId: 'open-another-btn' }) : null,
        el(
          'div',
          { className: 'lang-switch', attrs: { role: 'group', 'aria-label': m.lang } },
          el('button', {
            className: 'lang-btn',
            text: 'FR',
            attrs: { type: 'button', 'aria-pressed': String(state.locale === 'fr'), 'data-testid': 'lang-fr-btn' },
            on: { click: () => setLocale('fr') },
          }),
          el('button', {
            className: 'lang-btn',
            text: 'EN',
            attrs: { type: 'button', 'aria-pressed': String(state.locale === 'en'), 'data-testid': 'lang-en-btn' },
            on: { click: () => setLocale('en') },
          }),
        ),
      ),
    ),
  );
}

function renderWorkbench(): HTMLElement {
  const { archive, report, fixPreview } = state;
  if (!archive || !report || !fixPreview) return el('div');

  const d = getMessages(state.locale);
  const caps = getLicenseCapabilities(state.licenseState, archive.isDemoBook);
  const pendingAlt = archive.images.filter((i) => !i.isDecorative && (!i.alt?.trim() || i.isSuspectAlt)).length;

  const bookBar = el(
    'div',
    { className: 'book-bar' },
    el(
      'div',
      undefined,
      el('h1', { text: archive.metadata.title || archive.fileName, attrs: { 'data-testid': 'book-title' } }),
      el(
        'div',
        { className: 'row-wrap' },
        archive.isDemoBook ? badge(d.m.demo, 'pass') : null,
        badge(`EPUB ${archive.version}`),
        badge(archive.layout === 'pre-paginated' ? d.au.fxl : d.au.reflow, archive.layout === 'pre-paginated' ? 'warning' : 'neutral'),
        badge(`${report.score}/100`, 'info'),
        el('code', { text: archive.fileName }),
      ),
    ),
  );

  const tabMeta: Array<[TabId, string, number?]> = [
    ['audit', d.tabs.audit, report.counts.errors],
    ['alt-studio', d.tabs.alt, pendingAlt],
    ['metadata', d.tabs.meta],
    ['export', d.tabs.exp],
  ];

  const tablist = el(
    'div',
    { className: 'tablist', attrs: { role: 'tablist', 'aria-label': d.tabs.aria } },
    ...tabMeta.map(([id, label, count]) => {
      const sel = state.activeTab === id;
      return el(
        'button',
        {
          id: `tab-${id}`,
          className: 'tab-btn',
          attrs: {
            type: 'button',
            role: 'tab',
            'aria-selected': String(sel),
            'aria-controls': `panel-${id}`,
            tabindex: sel ? '0' : '-1',
            'data-testid': `tab-${id}`,
          },
          on: {
            click: () => switchTab(id),
            keydown: (e) => {
              const i = TABS.indexOf(id);
              let next = -1;
              if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
              else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
              else if (e.key === 'Home') next = 0;
              else if (e.key === 'End') next = TABS.length - 1;
              if (next >= 0) {
                e.preventDefault();
                switchTab(TABS[next], true);
              }
            },
          },
        },
        label,
        count ? badge(String(count), 'error') : null,
      );
    }),
  );

  let panelBody: HTMLElement;
  if (state.activeTab === 'audit') {
    panelBody = renderAuditPanel({
      archive,
      report,
      fixPreview,
      locale: state.locale,
      state: state.auditState,
      onStateChange: render,
      onApplyFixes: applyFixes,
      onNavigateTab: (t) => switchTab(t, true),
    });
  } else if (state.activeTab === 'alt-studio') {
    panelBody = renderAltStudio({
      archive,
      readOnlyMode: report.readOnlyMode,
      locale: state.locale,
      licenseCaps: caps,
      blobTracker,
      state: state.altState,
      onStateChange: render,
      onApplyAltTexts: applyAlts,
      onNavigateLicense: () => switchTab('export', true),
      onAnnounce: announce,
    });
  } else if (state.activeTab === 'metadata') {
    panelBody = renderMetadataPanel({
      archive,
      draft: state.metadataDraft ?? cloneA11yMetadata(archive.a11y),
      readOnlyMode: report.readOnlyMode,
      locale: state.locale,
      lastInjectedMessage: state.lastMetadataInjectedMsg,
      onDraftChange: (next) => { state.metadataDraft = next; },
      onInjectMetadata: injectMeta,
      onAnnounce: announce,
    });
  } else {
    const arcomDraft = state.arcomDraft ?? createInitialArcomDraft(archive);
    state.arcomDraft = arcomDraft;
    panelBody = renderExportPanel({
      archive,
      report,
      displayGuide: buildDisplayGuideCard(state.metadataDraft ?? archive.a11y),
      licenseState: state.licenseState,
      licenseCaps: caps,
      locale: state.locale,
      arcomDraft,
      licenseFeedback: state.licenseFeedback,
      onDownloadEpub: downloadEpub,
      onArcomDraftChange: (next) => { state.arcomDraft = next; },
      onActivateLicense: activateLicense,
      onClearLicense: clearLicense,
      onAnnounce: announce,
    });
  }

  return el(
    'div',
    undefined,
    bookBar,
    tablist,
    el('div', { id: `panel-${state.activeTab}`, attrs: { role: 'tabpanel', 'aria-labelledby': `tab-${state.activeTab}`, tabindex: '0' } }, panelBody),
  );
}

function renderFooter(): HTMLElement {
  const m = getMessages(state.locale).m;
  const isEn = state.locale === 'en';
  const externalLinkAttrs = isExternalBaseUrl()
    ? { target: '_blank', rel: 'noopener' }
    : {};
  return el(
    'footer',
    { className: 'app-footer' },
    el(
      'div',
      { className: 'footer-inner' },
      el(
        'nav',
        { className: 'footer-nav', attrs: { 'aria-label': m.footNavAria, 'data-testid': 'footer-nav' } },
        el('a', {
          className: 'footer-link',
          text: m.navHome,
          attrs: { href: withBase('/'), 'aria-current': 'page', 'data-testid': 'footer-home-link', ...externalLinkAttrs },
        }),
        el('a', {
          className: 'footer-link',
          text: m.navOnix,
          attrs: {
            href: withBase(isEn ? '/en/onix-196/' : '/onix-196/'),
            'data-testid': 'footer-onix-link',
            ...externalLinkAttrs,
          },
        }),
        el('a', {
          className: 'footer-link',
          text: m.navEaa,
          attrs: {
            href: withBase(isEn ? '/en/epub-accessibility-checker/' : '/verificateur-epub-eaa/'),
            'data-testid': 'footer-eaa-link',
            ...externalLinkAttrs,
          },
        }),
        el('a', {
          className: 'footer-link',
          text: m.navLegal,
          attrs: {
            href: withBase(isEn ? '/en/legal/' : '/legal/'),
            'data-testid': 'footer-legal-link',
            ...externalLinkAttrs,
          },
        }),
      ),
      el('p', { className: 'footer-meta', text: m.foot }),
    ),
  );
}

function render(): void {
  if (!shellEl) return;
  const content = state.archive
    ? renderWorkbench()
    : renderDropzone({
        locale: state.locale,
        isLoading: state.isLoading,
        errorMessage: state.dropzoneError,
        onSelectFile: (f) => { void loadFile(f); },
        onLoadDemo: loadDemo,
      });

  shellEl.replaceChildren(
    renderHeader(),
    el('main', { id: 'main-content', className: 'app-main', attrs: { tabindex: '-1' } }, content),
    renderFooter(),
  );
}

async function bootstrap(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  applyDocumentLocale(state.locale);

  shellEl = el('div', { id: 'app-shell' });
  liveEl = el('div', { id: 'live-announcer', className: 'sr-only', attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' } });
  root.replaceChildren(shellEl, liveEl);
  render();

  window.addEventListener('beforeunload', () => blobTracker.revokeAll());

  try {
    state.licenseState = await loadStoredLicense();
    render();
  } catch {
    // Keep default free tier if Web Crypto / storage unavailable.
  }

  if (
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    /^https?:$/.test(window.location.protocol)
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(withBase('/sw.js')).catch(() => {});
    });
  }
}

void bootstrap();
