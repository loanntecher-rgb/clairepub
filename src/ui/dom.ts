/**
 * Safe zero-innerHTML DOM builders, file download helpers, and Blob URL tracker.
 */

export function getBaseUrl(): string {
  const rawBase = import.meta.env.BASE_URL || '/';
  return rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
}

export function isExternalBaseUrl(): boolean {
  return /^https?:\/\//i.test(getBaseUrl());
}

export function withBase(routePath: string): string {
  const base = getBaseUrl();
  const clean = routePath.replace(/^\/+/, '');
  return `${base}${clean}`;
}

export type DomChild = Node | string | number | null | undefined | false;

export interface ElementOptions {
  className?: string;
  id?: string;
  text?: string;
  attrs?: Record<string, string | boolean | null | undefined>;
  on?: Partial<{
    [K in keyof HTMLElementEventMap]: (event: HTMLElementEventMap[K]) => void;
  }>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options?: ElementOptions,
  ...children: DomChild[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options) {
    if (options.className) node.className = options.className;
    if (options.id) node.id = options.id;
    if (options.text !== undefined) node.textContent = options.text;
    if (options.attrs) {
      for (const [k, v] of Object.entries(options.attrs)) {
        if (v !== undefined && v !== null && v !== false) {
          node.setAttribute(k, v === true ? '' : v);
        }
      }
    }
    if (options.on) {
      for (const [ev, fn] of Object.entries(options.on)) {
        if (typeof fn === 'function') node.addEventListener(ev, fn as EventListener);
      }
    }
  }
  for (const child of children) {
    if (child !== null && child !== undefined && child !== false) {
      node.appendChild(
        typeof child === 'string' || typeof child === 'number'
          ? document.createTextNode(String(child))
          : child,
      );
    }
  }
  return node;
}

export function btn(
  text: string,
  onClick?: () => void,
  opts?: { cls?: string; type?: 'button' | 'submit'; disabled?: boolean; testId?: string },
): HTMLButtonElement {
  return el('button', {
    className: opts?.cls ? `btn ${opts.cls}` : 'btn',
    text,
    attrs: { type: opts?.type ?? 'button', disabled: opts?.disabled, 'data-testid': opts?.testId },
    on: onClick ? { click: onClick } : undefined,
  });
}

export function badge(
  text: string,
  variant: 'error' | 'warning' | 'info' | 'pass' | 'neutral' = 'neutral',
): HTMLSpanElement {
  return el('span', { className: `badge badge-${variant}`, text });
}

export function field(id: string, labelText: string, control: HTMLElement): HTMLDivElement {
  return el('div', { className: 'field' }, el('label', { attrs: { for: id }, text: labelText }), control);
}

export function slugifyFilename(raw: string, fallback = 'livre'): string {
  return (
    raw
      .replace(/\.epub$/i, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || fallback
  );
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = el('a', { attrs: { href: url, download: filename, rel: 'noopener' } });
  document.body.appendChild(a);
  a.click();
  a.remove();
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  downloadBlob(new Blob([content], { type: mimeType }), filename);
}

export function downloadBinaryFile(bytes: Uint8Array, filename: string, mimeType: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  downloadBlob(new Blob([copy.buffer], { type: mimeType }), filename);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await globalThis.navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export class BlobUrlTracker {
  private readonly urls = new Set<string>();

  create(bytes: Uint8Array, mimeType: string): string {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const url = URL.createObjectURL(new Blob([copy.buffer], { type: mimeType }));
    this.urls.add(url);
    return url;
  }

  revokeAll(): void {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls.clear();
  }
}
