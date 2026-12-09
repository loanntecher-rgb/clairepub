import type { Locale, LocalizedText } from '../types/epub.ts';
import { en } from './en.ts';
import { fr, type Messages } from './fr.ts';

export type { Messages };

const STORAGE_KEY = 'clairepub_locale';
const DICTS: Record<Locale, Messages> = { fr, en };

export function detectInitialLocale(): Locale {
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    // Ignore storage restriction.
  }
  return (globalThis.navigator?.language ?? 'fr').toLowerCase().startsWith('en') ? 'en' : 'fr';
}

export function applyDocumentLocale(locale: Locale): void {
  const dict = DICTS[locale];
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
    document.title = dict.m.title;
    const skip = document.getElementById('skip-link');
    if (skip) skip.textContent = dict.m.skip;
  }
}

export function persistLocale(locale: Locale): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, locale);
  } catch {
    // Ignore storage write failure.
  }
  applyDocumentLocale(locale);
}

export function getMessages(locale: Locale): Messages {
  return DICTS[locale];
}

export function pickText(text: LocalizedText, locale: Locale): string {
  return text[locale] || text.fr || text.en;
}

export function fmt(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export function formatBytes(bytes: number, locale: Locale): string {
  if (!Number.isFinite(bytes) || bytes < 0) return locale === 'fr' ? '0 o' : '0 B';
  if (bytes < 1024) return locale === 'fr' ? `${bytes} o` : `${bytes} B`;
  const dot = locale === 'fr' ? ',' : '.';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace('.', dot)} ${locale === 'fr' ? 'Ko' : 'KB'}`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', dot)} ${locale === 'fr' ? 'Mo' : 'MB'}`;
}
