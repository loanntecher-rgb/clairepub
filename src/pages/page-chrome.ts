/// <reference types="vite/client" />

import '../ui/styles.css';

import type { Locale } from '../types/epub.ts';
import { el, isExternalBaseUrl, withBase } from '../ui/dom.ts';

export type PageKey = 'onix' | 'eaa' | 'legal' | 'not-found';
type BilingualPageKey = Exclude<PageKey, 'not-found'>;

const LOCALE_STORAGE_KEY = 'clairepub_locale';

export const PAGE_ROUTES: Record<BilingualPageKey, Record<Locale, string>> = {
  onix: {
    fr: '/onix-196/',
    en: '/en/onix-196/',
  },
  eaa: {
    fr: '/verificateur-epub-eaa/',
    en: '/en/epub-accessibility-checker/',
  },
  legal: {
    fr: '/legal/',
    en: '/en/legal/',
  },
};

const CHROME_COPY = {
  fr: {
    tagline: 'Atelier local EPUB 3, Alt-Text & ONIX 196',
    privacy: '0 octet envoyé · 100 % local',
    navAria: 'Navigation principale',
    footNavAria: 'Liens du site',
    langAria: 'Choisir la langue',
    home: 'Atelier EPUB',
    onix: 'Générateur ONIX 196',
    eaa: 'Guide EAA 22 règles',
    legal: 'Légal & Rétractation',
    legalFull: 'Mentions légales, CGV & Rétractation',
    footLine:
      'ClairEPUB · 100 % local (0 octet envoyé, 0 cookie, 0 IA générative) · EPUB A11y · ONIX 196 · Qualebook',
  },
  en: {
    tagline: 'Local EPUB 3, Alt-Text & ONIX 196 Workbench',
    privacy: '0 bytes uploaded · 100% local',
    navAria: 'Primary navigation',
    footNavAria: 'Site links',
    langAria: 'Choose language',
    home: 'EPUB Workbench',
    onix: 'ONIX 196 Generator',
    eaa: 'EAA 22-Rule Guide',
    legal: 'Legal & Withdrawal',
    legalFull: 'Legal Notice, Terms & Withdrawal',
    footLine:
      'ClairEPUB · 100% local (0 bytes uploaded, 0 cookies, 0 generative AI) · EPUB A11y · ONIX 196 · Qualebook',
  },
} as const;

export function detectPageLocale(): Locale {
  return document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

function saveLocalePreference(locale: Locale): void {
  try {
    globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore restricted storage environments.
  }
}

export function createBrandMarkSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const s = (tag: string, attrs: Record<string, string>) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const svg = s('svg', {
    viewBox: '0 0 64 64',
    width: '32',
    height: '32',
    class: 'brand-mark',
    'aria-hidden': 'true',
  }) as SVGSVGElement;
  svg.append(
    s('rect', { width: '64', height: '64', rx: '14', fill: '#165B45' }),
    s('path', {
      d: 'M14 20.5c5.5-2 12-1.5 18 2.5 6-4 12.5-4.5 18-2.5v25c-5.5-2-12-1.5-18 2.5-6-4-12.5-4.5-18-2.5z',
      fill: '#FAF9F5',
    }),
    s('path', {
      d: 'M32 23v25',
      stroke: '#165B45',
      'stroke-width': '2.5',
      'stroke-linecap': 'round',
    }),
    s('path', {
      d: 'M20 28.5h7M20 34h7M37 30.5l3 3 6-6.5',
      fill: 'none',
      stroke: '#165B45',
      'stroke-width': '2.6',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  return svg;
}

export function mountPageChrome(opts: { page: PageKey; locale?: Locale }): Locale {
  const locale: Locale = opts.locale ?? detectPageLocale();
  const c = CHROME_COPY[locale];
  const externalLinkAttrs = isExternalBaseUrl()
    ? { target: '_blank', rel: 'noopener' }
    : {};

  const headerSlot = document.getElementById('site-header');
  if (headerSlot) {
    const navItems: Array<{ href: string; label: string; current: boolean; testId: string }> = [
      { href: withBase('/'), label: c.home, current: false, testId: 'nav-home' },
      { href: withBase(PAGE_ROUTES.onix[locale]), label: c.onix, current: opts.page === 'onix', testId: 'nav-onix' },
      { href: withBase(PAGE_ROUTES.eaa[locale]), label: c.eaa, current: opts.page === 'eaa', testId: 'nav-eaa' },
      { href: withBase(PAGE_ROUTES.legal[locale]), label: c.legal, current: opts.page === 'legal', testId: 'nav-legal' },
    ];

    const brandLink = el(
      'a',
      {
        className: 'brand-link',
        attrs: { href: withBase('/'), ...externalLinkAttrs },
        on: { click: () => saveLocalePreference(locale) },
      },
      createBrandMarkSvg(),
      el(
        'span',
        undefined,
        el('span', { className: 'brand-name', text: 'ClairEPUB' }),
        el('span', { className: 'brand-tagline', text: c.tagline }),
      ),
    );

    const nav = el(
      'nav',
      { className: 'site-nav', attrs: { 'aria-label': c.navAria } },
      ...navItems.map((item) =>
        el('a', {
          className: 'nav-link',
          text: item.label,
          attrs: {
            href: item.href,
            'aria-current': item.current ? 'page' : undefined,
            'data-testid': item.testId,
            ...externalLinkAttrs,
          },
          on: item.testId === 'nav-home' ? { click: () => saveLocalePreference(locale) } : undefined,
        }),
      ),
    );

    const langSwitch =
      opts.page !== 'not-found'
        ? el(
            'div',
            { className: 'lang-switch', attrs: { role: 'group', 'aria-label': c.langAria } },
            el('a', {
              className: 'lang-btn',
              text: 'FR',
              attrs: {
                href: withBase(PAGE_ROUTES[opts.page].fr),
                hreflang: 'fr',
                'aria-current': locale === 'fr' ? 'true' : undefined,
                'data-testid': 'lang-fr-link',
                ...externalLinkAttrs,
              },
              on: { click: () => saveLocalePreference('fr') },
            }),
            el('a', {
              className: 'lang-btn',
              text: 'EN',
              attrs: {
                href: withBase(PAGE_ROUTES[opts.page].en),
                hreflang: 'en',
                'aria-current': locale === 'en' ? 'true' : undefined,
                'data-testid': 'lang-en-link',
                ...externalLinkAttrs,
              },
              on: { click: () => saveLocalePreference('en') },
            }),
          )
        : null;

    headerSlot.className = 'app-header';
    headerSlot.replaceChildren(
      el(
        'div',
        { className: 'header-inner' },
        brandLink,
        el(
          'div',
          { className: 'header-actions' },
          el('span', {
            className: 'privacy-pill',
            text: c.privacy,
            attrs: { 'data-testid': 'privacy-badge' },
          }),
          langSwitch,
        ),
      ),
      el('div', { className: 'header-nav-bar' }, nav),
    );
  }

  const footerSlot = document.getElementById('site-footer');
  if (footerSlot) {
    footerSlot.className = 'app-footer';
    footerSlot.replaceChildren(
      el(
        'div',
        { className: 'footer-inner' },
        el(
          'nav',
          { className: 'footer-nav', attrs: { 'aria-label': c.footNavAria, 'data-testid': 'footer-nav' } },
          el('a', {
            className: 'footer-link',
            text: c.home,
            attrs: { href: withBase('/'), ...externalLinkAttrs },
            on: { click: () => saveLocalePreference(locale) },
          }),
          el('a', {
            className: 'footer-link',
            text: c.onix,
            attrs: {
              href: withBase(PAGE_ROUTES.onix[locale]),
              'aria-current': opts.page === 'onix' ? 'page' : undefined,
              ...externalLinkAttrs,
            },
          }),
          el('a', {
            className: 'footer-link',
            text: c.eaa,
            attrs: {
              href: withBase(PAGE_ROUTES.eaa[locale]),
              'aria-current': opts.page === 'eaa' ? 'page' : undefined,
              ...externalLinkAttrs,
            },
          }),
          el('a', {
            className: 'footer-link',
            text: c.legalFull,
            attrs: {
              href: withBase(PAGE_ROUTES.legal[locale]),
              'aria-current': opts.page === 'legal' ? 'page' : undefined,
              ...externalLinkAttrs,
            },
          }),
        ),
        el('p', { className: 'footer-meta', text: c.footLine }),
      ),
    );
  }

  // Persist locale when user clicks any CTA pointing back to the main workbench.
  document.querySelectorAll<HTMLAnchorElement>('a[data-sync-locale="true"]').forEach((anchor) => {
    anchor.addEventListener('click', () => saveLocalePreference(locale));
  });

  if (
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    /^https?:$/.test(window.location.protocol)
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(withBase('/sw.js')).catch(() => {});
    });
  }

  return locale;
}

// Auto-mount on static guide & 404 pages that only include page-chrome.ts
if (typeof document !== 'undefined') {
  const autoPage = document.body?.dataset?.autoChrome;
  if (autoPage === 'eaa' || autoPage === 'onix' || autoPage === 'legal' || autoPage === 'not-found') {
    mountPageChrome({ page: autoPage });
  }
}
