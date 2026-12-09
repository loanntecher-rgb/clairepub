import { fmt, getMessages } from '../i18n/index.ts';
import type { Locale } from '../types/epub.ts';
import { btn, el, isExternalBaseUrl, withBase } from './dom.ts';

export interface DropzoneOptions {
  locale: Locale;
  isLoading: boolean;
  errorMessage: string | null;
  onSelectFile: (file: File) => void;
  onLoadDemo: () => void;
}

export function renderDropzone(opts: DropzoneOptions): HTMLElement {
  const { locale, isLoading, errorMessage, onSelectFile, onLoadDemo } = opts;
  const dz = getMessages(locale).dz;

  const fileInput = el('input', {
    id: 'epub-file-input',
    className: 'sr-only',
    attrs: { type: 'file', accept: '.epub,application/epub+zip', 'aria-label': dz.pick },
    on: {
      change: (e) => {
        const input = e.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (file) onSelectFile(file);
        input.value = '';
      },
    },
  });

  const dropBox = el(
    'section',
    {
      className: 'dropzone-box',
      attrs: { 'aria-labelledby': 'dropzone-heading', 'data-testid': 'epub-dropzone' },
      on: {
        dragover: (e) => {
          e.preventDefault();
          dropBox.classList.add('is-dragover');
        },
        dragleave: () => dropBox.classList.remove('is-dragover'),
        drop: (e) => {
          e.preventDefault();
          dropBox.classList.remove('is-dragover');
          const file = e.dataTransfer?.files?.[0];
          if (file) onSelectFile(file);
        },
      },
    },
    el('h2', { id: 'dropzone-heading', text: dz.h2 }),
    el('p', { className: 'muted small', text: dz.prompt }),
    fileInput,
    el(
      'div',
      { className: 'dropzone-actions' },
      btn(dz.demo, onLoadDemo, { cls: 'btn-primary', disabled: isLoading, testId: 'load-demo-btn' }),
      btn(dz.pick, () => fileInput.click(), { disabled: isLoading, testId: 'choose-epub-btn' }),
    ),
    el('p', { className: 'muted small', text: dz.demoHint }),
    isLoading
      ? el('p', { className: 'callout callout-info small', text: dz.loading, attrs: { role: 'status' } })
      : null,
    errorMessage
      ? el('p', { className: 'callout callout-error small', text: errorMessage, attrs: { role: 'alert' } })
      : null,
  );

  const pillars: Array<[string, string]> = [
    [dz.p1t, dz.p1b],
    [dz.p2t, dz.p2b],
    [dz.p3t, dz.p3b],
  ];

  const onixHref = withBase(locale === 'en' ? '/en/onix-196/' : '/onix-196/');
  const eaaHref = withBase(locale === 'en' ? '/en/epub-accessibility-checker/' : '/verificateur-epub-eaa/');
  const externalLinkAttrs = isExternalBaseUrl()
    ? { target: '_blank', rel: 'noopener' }
    : {};

  const quickLinks = el(
    'nav',
    {
      className: 'quick-links-bar',
      attrs: { 'aria-label': dz.toolsAria, 'data-testid': 'landing-quick-links' },
    },
    el('span', { className: 'small muted', text: dz.toolsLabel }),
    el('a', {
      className: 'quick-link',
      text: dz.toolOnix,
      attrs: { href: onixHref, 'data-testid': 'landing-onix-link', ...externalLinkAttrs },
    }),
    el('a', {
      className: 'quick-link',
      text: dz.toolEaa,
      attrs: { href: eaaHref, 'data-testid': 'landing-eaa-link', ...externalLinkAttrs },
    }),
  );

  return el(
    'div',
    { className: 'stack' },
    el(
      'section',
      { className: 'hero-section', attrs: { 'aria-labelledby': 'hero-title' } },
      el('h1', { id: 'hero-title', text: dz.h1 }),
      el('p', { className: 'hero-lead', text: dz.sub }),
    ),
    dropBox,
    quickLinks,
    el(
      'section',
      { className: 'stack-sm', attrs: { 'aria-labelledby': 'trust-h' } },
      el('h2', { id: 'trust-h', text: dz.trustH2 }),
      el(
        'div',
        { className: 'pillars-grid' },
        ...pillars.map(([t, b]) =>
          el('article', { className: 'card' }, el('h3', { text: t }), el('p', { className: 'small muted', text: b })),
        ),
      ),
    ),
    el(
      'section',
      { className: 'stack-sm', attrs: { 'aria-labelledby': 'price-h' } },
      el('h2', { id: 'price-h', text: dz.priceH2 }),
      el(
        'div',
        { className: 'pricing-band' },
        el('div', undefined, el('h3', { text: dz.freeT }), el('p', { className: 'small muted', text: dz.freeB })),
        el('div', undefined, el('h3', { text: dz.paidT }), el('p', { className: 'small muted', text: dz.paidB })),
      ),
    ),
  );
}

export function formatDropzoneError(locale: Locale, reason: string): string {
  return fmt(getMessages(locale).dz.parseErr, { reason });
}
