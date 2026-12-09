import { fmt, formatBytes, getMessages } from '../i18n/index.ts';
import { exportAltTextCsv, importAltTextCsv } from '../metadata/index.ts';
import type {
  AltCsvImportResult,
  AltTextUpdate,
  EpubArchive,
  ImageAltItem,
  LicenseCapabilities,
  Locale,
} from '../types/epub.ts';
import { badge, btn, type BlobUrlTracker, downloadTextFile, el, field, slugifyFilename } from './dom.ts';

export type AltFilter = 'all' | 'pending' | 'decorative' | 'heavy';

export interface AltDraftEntry {
  decorative: boolean;
  altText: string;
}

export interface AltStudioState {
  filter: AltFilter;
  drafts: Map<string, AltDraftEntry>;
  lastImportResult: AltCsvImportResult | null;
  lastAppliedMessage: string | null;
}

export interface AltStudioOptions {
  archive: EpubArchive;
  readOnlyMode: boolean;
  locale: Locale;
  licenseCaps: LicenseCapabilities;
  blobTracker: BlobUrlTracker;
  state: AltStudioState;
  onStateChange: () => void;
  onApplyAltTexts: (updates: AltTextUpdate[]) => void;
  onNavigateLicense: () => void;
  onAnnounce: (message: string) => void;
}

const HEAVY_BYTES = 500 * 1024;

export function syncAltDraftsFromArchive(
  images: ImageAltItem[],
  drafts: Map<string, AltDraftEntry>,
  overwrite: boolean,
): void {
  for (const img of images) {
    if (!overwrite && drafts.has(img.id)) continue;
    drafts.set(img.id, { decorative: img.isDecorative, altText: img.isDecorative ? '' : (img.alt ?? '') });
  }
}

function getDraft(item: ImageAltItem, drafts: Map<string, AltDraftEntry>): AltDraftEntry {
  return drafts.get(item.id) ?? { decorative: item.isDecorative, altText: item.isDecorative ? '' : (item.alt ?? '') };
}

function isDone(item: ImageAltItem, entry: AltDraftEntry): boolean {
  if (entry.decorative) return true;
  const trimmed = entry.altText.trim();
  if (!trimmed) return false;
  return !(trimmed === (item.alt ?? '').trim() && item.isSuspectAlt);
}

export function renderAltStudio(opts: AltStudioOptions): HTMLElement {
  const {
    archive,
    readOnlyMode,
    locale,
    licenseCaps,
    blobTracker,
    state,
    onStateChange,
    onApplyAltTexts,
    onNavigateLicense,
    onAnnounce,
  } = opts;

  blobTracker.revokeAll();
  syncAltDraftsFromArchive(archive.images, state.drafts, false);

  const al = getMessages(locale).al;
  const root = el('div', { className: 'stack' });
  const total = archive.images.length;

  const stats = () => {
    let done = 0;
    let pending = 0;
    let decorative = 0;
    let heavy = 0;
    for (const img of archive.images) {
      const e = getDraft(img, state.drafts);
      if (isDone(img, e)) done += 1;
      else pending += 1;
      if (e.decorative) decorative += 1;
      if (img.byteSize > HEAVY_BYTES) heavy += 1;
    }
    return { done, pending, decorative, heavy, percent: total === 0 ? 100 : Math.round((done / total) * 100) };
  };

  const init = stats();
  const progText = el('p', { className: 'small', text: fmt(al.prog, { done: init.done, total, percent: init.percent }) });
  const progFill = el('div', { className: 'progress-fill' });
  progFill.style.width = `${init.percent}%`;
  const progTrack = el(
    'div',
    {
      className: 'progress-track',
      attrs: { role: 'progressbar', 'aria-label': al.h, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(init.percent) },
    },
    progFill,
  );

  const syncProgress = () => {
    const s = stats();
    progText.textContent = fmt(al.prog, { done: s.done, total, percent: s.percent });
    progFill.style.width = `${s.percent}%`;
    progTrack.setAttribute('aria-valuenow', String(s.percent));
  };

  root.appendChild(
    el(
      'section',
      { className: 'card stack-sm', attrs: { 'aria-labelledby': 'alt-h' } },
      el('h2', { id: 'alt-h', text: al.h }),
      el('p', { className: 'small muted', text: al.sub }),
      total > 0 ? el('div', undefined, progText, progTrack) : null,
    ),
  );

  if (state.lastAppliedMessage) {
    root.appendChild(
      el('div', { className: 'callout callout-pass small', text: state.lastAppliedMessage, attrs: { role: 'status', 'data-testid': 'alt-applied-banner' } }),
    );
  }

  // Author CSV Roundtrip
  const csvInput = el('input', {
    id: 'alt-csv-input',
    className: 'sr-only',
    attrs: { type: 'file', accept: '.csv,text/csv', 'aria-label': al.csvImp },
    on: {
      change: async (e) => {
        const input = e.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        const res = importAltTextCsv(await file.text(), archive.images);
        state.lastImportResult = res;
        for (const u of res.updates) {
          const hit = archive.images.find((img) => img.documentPath === u.documentPath && img.imgIndex === u.imgIndex);
          if (hit) state.drafts.set(hit.id, { decorative: u.decorative, altText: u.decorative ? '' : u.altText });
        }
        if (!readOnlyMode && res.updates.length > 0) {
          onApplyAltTexts(res.updates);
        } else {
          onAnnounce(fmt(al.impStat, { matched: res.matchedCount, updated: res.updatedCount, unchanged: res.unchangedCount, ignored: res.ignoredCount }));
          onStateChange();
        }
      },
    },
  });

  const csvDisabled = total === 0 || !licenseCaps.canUseAltStudioExport;
  const csvSec = el(
    'section',
    { className: 'card stack-sm', attrs: { 'aria-labelledby': 'csv-h' } },
    el('h3', { id: 'csv-h', text: al.csvH }),
    csvInput,
    el(
      'div',
      { className: 'row-wrap' },
      btn(al.csvExp, () => {
        const merged: ImageAltItem[] = archive.images.map((img) => {
          const d = getDraft(img, state.drafts);
          return { ...img, isDecorative: d.decorative, alt: d.decorative ? '' : d.altText, hasAltAttribute: d.decorative || d.altText.length > 0, role: d.decorative ? 'presentation' : img.role };
        });
        const slug = slugifyFilename(archive.metadata.title || archive.fileName);
        downloadTextFile(exportAltTextCsv(merged), `${slug}-alt-text.csv`, 'text/csv;charset=utf-8');
        onAnnounce(fmt(al.csvDone, { count: merged.length }));
      }, { cls: 'btn-sm', disabled: csvDisabled, testId: 'export-alt-csv-btn' }),
      btn(al.csvImp, () => csvInput.click(), { cls: 'btn-sm', disabled: csvDisabled, testId: 'import-alt-csv-btn' }),
    ),
    !licenseCaps.canUseAltStudioExport
      ? el('div', { className: 'callout callout-info small' }, el('p', { text: al.csvGate }), btn(al.goLic, onNavigateLicense, { cls: 'btn-sm' }))
      : null,
  );

  if (state.lastImportResult) {
    const r = state.lastImportResult;
    csvSec.appendChild(
      el(
        'div',
        { className: 'callout callout-pass small', attrs: { role: 'status', 'data-testid': 'csv-import-summary' } },
        el('strong', { text: al.impH }),
        el('p', { text: fmt(al.impStat, { matched: r.matchedCount, updated: r.updatedCount, unchanged: r.unchangedCount, ignored: r.ignoredCount }) }),
        readOnlyMode ? el('p', { text: al.impRo }) : null,
        r.warnings.length > 0
          ? el('div', undefined, el('strong', { text: `${al.impWarn} :` }), el('ul', undefined, ...r.warnings.map((w) => el('li', { text: w }))))
          : null,
      ),
    );
  }
  root.appendChild(csvSec);

  if (total === 0) {
    root.appendChild(el('p', { className: 'card muted', text: al.empty }));
    return root;
  }

  const collectUpdates = (): AltTextUpdate[] =>
    archive.images.map((img) => {
      const d = getDraft(img, state.drafts);
      return { documentPath: img.documentPath, imgIndex: img.imgIndex, src: img.src, decorative: d.decorative, altText: d.decorative ? '' : d.altText.trim() };
    });

  const filters: Array<[AltFilter, string]> = [
    ['all', fmt(al.fAll, { count: total })],
    ['pending', fmt(al.fPend, { count: init.pending })],
    ['decorative', fmt(al.fDec, { count: init.decorative })],
    ['heavy', fmt(al.fHeavy, { count: init.heavy })],
  ];

  root.appendChild(
    el(
      'div',
      { className: 'filter-bar' },
      el(
        'div',
        { className: 'filter-pills', attrs: { role: 'group', 'aria-label': al.h } },
        ...filters.map(([v, lbl]) =>
          el('button', {
            className: 'pill-btn',
            text: lbl,
            attrs: { type: 'button', 'aria-pressed': String(state.filter === v) },
            on: {
              click: () => {
                state.filter = v;
                onStateChange();
              },
            },
          }),
        ),
      ),
      btn(al.apply, () => {
        if (!readOnlyMode) onApplyAltTexts(collectUpdates());
      }, { cls: 'btn-primary', disabled: readOnlyMode, testId: 'apply-alt-btn' }),
    ),
  );

  if (readOnlyMode) {
    root.appendChild(el('p', { className: 'callout callout-warning small', text: al.ro }));
  }

  const visible = archive.images.filter((img) => {
    const d = getDraft(img, state.drafts);
    if (state.filter === 'pending') return !isDone(img, d);
    if (state.filter === 'decorative') return d.decorative;
    if (state.filter === 'heavy') return img.byteSize > HEAVY_BYTES;
    return true;
  });

  if (visible.length === 0) {
    root.appendChild(el('p', { className: 'card muted', text: al.noMatch }));
    return root;
  }

  const list = el('div', { className: 'stack-sm' });
  visible.forEach((item, idx) => {
    const entry = getDraft(item, state.drafts);
    const thumb =
      item.data && item.data.byteLength > 0
        ? el('img', {
            className: 'alt-thumb',
            attrs: {
              src: blobTracker.create(item.data, item.mediaType || 'application/octet-stream'),
              alt: entry.decorative ? al.stDec : entry.altText.trim() || item.src,
              loading: 'lazy',
            },
          })
        : el('div', { className: 'alt-thumb-fallback', text: al.noPrev });

    const stBadge = badge('');
    const syncStatus = () => {
      if (entry.decorative) {
        stBadge.className = 'badge badge-info';
        stBadge.textContent = `✓ ${al.stDec}`;
      } else if (!entry.altText.trim()) {
        stBadge.className = 'badge badge-error';
        stBadge.textContent = `✕ ${al.stMiss}`;
      } else if (item.isSuspectAlt && entry.altText.trim() === (item.alt ?? '').trim()) {
        stBadge.className = 'badge badge-warning';
        stBadge.textContent = `! ${al.stSusp}`;
      } else {
        stBadge.className = 'badge badge-pass';
        stBadge.textContent = `✓ ${al.stOk}`;
      }
    };
    syncStatus();

    const decoId = `alt-deco-${idx}`;
    const taId = `alt-text-${idx}`;
    const counter = el('span', { className: 'small muted', text: fmt(al.chars, { count: entry.altText.length }) });

    const ta = el('textarea', {
      id: taId,
      attrs: { placeholder: al.altPh, disabled: entry.decorative || readOnlyMode, rows: '3' },
      on: {
        input: () => {
          entry.altText = ta.value;
          state.drafts.set(item.id, entry);
          counter.textContent = fmt(al.chars, { count: ta.value.length });
          syncStatus();
          syncProgress();
        },
      },
    });
    ta.value = entry.altText;

    const decoCb = el('input', {
      id: decoId,
      attrs: { type: 'checkbox', checked: entry.decorative, disabled: readOnlyMode },
      on: {
        change: () => {
          entry.decorative = decoCb.checked;
          state.drafts.set(item.id, entry);
          ta.disabled = entry.decorative || readOnlyMode;
          syncStatus();
          syncProgress();
        },
      },
    });

    const dims = item.width !== null && item.height !== null ? ` · ${item.width}×${item.height}` : '';
    const ctx =
      item.contextBefore || item.contextAfter
        ? el(
            'div',
            { className: 'context-box' },
            item.contextBefore ? el('p', { className: 'small' }, el('strong', { text: `${al.ctxB} : ` }), item.contextBefore) : null,
            item.contextAfter ? el('p', { className: 'small' }, el('strong', { text: `${al.ctxA} : ` }), item.contextAfter) : null,
          )
        : el('p', { className: 'small muted', text: al.ctxNone });

    list.appendChild(
      el(
        'article',
        { className: 'alt-card', attrs: { 'data-testid': `alt-item-${idx}` } },
        el(
          'div',
          { className: 'alt-thumb-wrap' },
          thumb,
          el('div', { className: 'small muted' }, el('code', { text: item.src })),
          el('div', { className: 'small muted', text: `${al.size} : ${formatBytes(item.byteSize, locale)}${dims}` }),
          item.byteSize > HEAVY_BYTES ? badge(`! ${al.heavy}`, 'warning') : null,
        ),
        el(
          'div',
          { className: 'stack-sm' },
          el('div', { className: 'row-wrap' }, stBadge, el('strong', { text: item.documentTitle || item.documentPath }), el('code', { text: `${item.documentPath}#${item.imgIndex}` })),
          el('div', undefined, el('span', { className: 'small muted', text: al.ctx }), ctx),
          el('label', { className: 'check-option', attrs: { for: decoId } }, decoCb, el('span', { text: al.decLbl })),
          el('div', undefined, field(taId, al.altLbl, ta), counter),
        ),
      ),
    );
  });
  root.appendChild(list);

  if (visible.length > 2) {
    root.appendChild(
      el(
        'div',
        { className: 'row-wrap' },
        btn(al.apply, () => {
          if (!readOnlyMode) onApplyAltTexts(collectUpdates());
        }, { cls: 'btn-primary', disabled: readOnlyMode }),
      ),
    );
  }

  return root;
}
