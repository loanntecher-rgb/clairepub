import { fmt, getMessages, pickText } from '../i18n/index.ts';
import {
  buildDisplayGuideCard,
  buildOnix196Export,
  createDefaultA11yMetadata,
} from '../metadata/index.ts';
import type { A11yMetadata, EpubArchive, Locale } from '../types/epub.ts';
import { badge, btn, copyToClipboard, downloadTextFile, el, field, slugifyFilename } from './dom.ts';

export interface MetadataPanelOptions {
  archive: EpubArchive;
  draft: A11yMetadata;
  readOnlyMode: boolean;
  locale: Locale;
  lastInjectedMessage: string | null;
  onDraftChange: (next: A11yMetadata) => void;
  onInjectMetadata: (metadata: A11yMetadata) => void;
  onAnnounce: (message: string) => void;
}

const ACCESS_MODES = ['textual', 'visual', 'auditory', 'tactile'] as const;
const ACCESS_SUFFICIENT = ['textual', 'textual,visual', 'visual', 'auditory'] as const;
const FEATURES = [
  'structuralNavigation',
  'tableOfContents',
  'readingOrder',
  'alternativeText',
  'displayTransformability',
  'ARIA',
  'longDescription',
  'printPageNumbers',
  'highContrastDisplay',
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

const EXEMPTIONS: Array<[string, keyof ReturnType<typeof getMessages>['md']['opt']['ex']]> = [
  ['', 'none'],
  ['eaa-microenterprise', 'eaa-microenterprise'],
  ['eaa-disproportionate-burden', 'eaa-disproportionate-burden'],
  ['eaa-fundamental-alteration', 'eaa-fundamental-alteration'],
];

export function cloneA11yMetadata(s: A11yMetadata): A11yMetadata {
  return {
    ...s,
    accessMode: [...s.accessMode],
    accessModeSufficient: [...s.accessModeSufficient],
    accessibilityFeature: [...s.accessibilityFeature],
    accessibilityHazard: [...s.accessibilityHazard],
  };
}

function toggleVal(list: string[], value: string, on: boolean): string[] {
  const next = list.filter((v) => v !== value);
  if (on) next.push(value);
  return next;
}

function updateHazard(cur: string[], val: string, on: boolean): string[] {
  if (!on) return cur.filter((v) => v !== val);
  if (val === 'none' || val === 'unknown') return [val];
  const pairs: Record<string, string> = {
    flashing: 'noFlashingHazard',
    noFlashingHazard: 'flashing',
    motionSimulation: 'noMotionSimulationHazard',
    noMotionSimulationHazard: 'motionSimulation',
    sound: 'noSoundHazard',
    noSoundHazard: 'sound',
  };
  const opposite = pairs[val];
  return [...cur.filter((v) => v !== 'none' && v !== 'unknown' && v !== val && v !== opposite), val];
}

function buildSummary(meta: A11yMetadata, locale: Locale): string {
  const md = getMessages(locale).md;
  const parts = [md.tpl.base];
  if (meta.accessModeSufficient.includes('textual')) parts.push(md.tpl.txt);
  const feats = meta.accessibilityFeature
    .map((k) => (md.opt.feat as Record<string, string>)[k] ?? k)
    .slice(0, 5);
  if (feats.length) parts.push(fmt(md.tpl.feat, { list: feats.join(', ') }));
  const safe =
    meta.accessibilityHazard.includes('none') ||
    (['noFlashingHazard', 'noMotionSimulationHazard', 'noSoundHazard'] as const).every((h) =>
      meta.accessibilityHazard.includes(h),
    );
  if (safe) parts.push(md.tpl.noHaz);
  if (meta.conformsTo) parts.push(fmt(md.tpl.conf, { level: meta.conformsTo }));
  return parts.join(' ');
}

function renderPreview(
  container: HTMLElement,
  archive: EpubArchive,
  draft: A11yMetadata,
  locale: Locale,
  onAnnounce: (m: string) => void,
): void {
  container.replaceChildren();
  const md = getMessages(locale).md;

  // 1. W3C Display Guide 2.1
  const card = buildDisplayGuideCard(draft);
  const lvlVar =
    card.conformanceLevel === 'aa' || card.conformanceLevel === 'aaa'
      ? 'pass'
      : card.conformanceLevel === 'a' || card.conformanceLevel === 'exempt'
        ? 'info'
        : 'warning';

  const dgNode = el(
    'section',
    {
      className: 'display-guide-card',
      attrs: { 'aria-labelledby': 'dg-h', 'data-testid': 'display-guide-preview' },
    },
    el('div', { className: 'row-wrap' }, el('h3', { id: 'dg-h', text: md.dgH }), badge(pickText(card.conformanceBadge, locale), lvlVar)),
    el('p', { text: pickText(card.headline, locale) }),
    card.summary ? el('p', { className: 'small', text: card.summary }) : null,
    ...card.sections.map((sec) =>
      el(
        'div',
        { className: 'dg-section' },
        el('h4', { text: pickText(sec.heading, locale) }),
        el(
          'ul',
          { className: 'dg-list' },
          ...sec.statements.map((st) => {
            const sym = st.status === 'positive' ? '✓' : st.status === 'warning' ? '!' : st.status === 'unknown' ? '?' : '·';
            return el(
              'li',
              { className: 'dg-item' },
              el('span', { text: sym, attrs: { 'aria-hidden': 'true' } }),
              el(
                'span',
                undefined,
                pickText(st.label, locale),
                st.detail ? el('span', { className: 'small muted', text: ` — ${pickText(st.detail, locale)}` }) : null,
              ),
            );
          }),
        ),
      ),
    ),
  );

  // 2. ONIX 196
  const onix = buildOnix196Export(draft, locale);
  const wireCopy = (label: string, payload: string, cls: string, testId?: string) => {
    const b = btn(label, async () => {
      const ok = await copyToClipboard(payload);
      const fb = ok ? md.copied : md.copyErr;
      b.textContent = fb;
      onAnnounce(fb);
      globalThis.setTimeout(() => {
        b.textContent = label;
      }, 2000);
    }, { cls, testId });
    return b;
  };

  const onixNode = el(
    'section',
    { className: 'card stack-sm', attrs: { 'aria-labelledby': 'ox-h', 'data-testid': 'onix-196-preview' } },
    el('h3', { id: 'ox-h', text: md.oxH }),
    onix.warnings.length > 0
      ? el('div', { className: 'callout callout-warning small' }, el('strong', { text: md.oxWarn }), el('ul', undefined, ...onix.warnings.map((w) => el('li', { text: pickText(w, locale) }))))
      : null,
    el(
      'div',
      undefined,
      el('p', { className: 'small muted', text: fmt(md.oxCodes, { count: onix.codes.length }) }),
      el('ul', { className: 'onix-codes-list' }, ...onix.codes.map((c) => el('li', { className: 'badge badge-neutral', text: `${c.code} — ${pickText(c.label, locale)}` }))),
    ),
    el(
      'div',
      undefined,
      el(
        'div',
        { className: 'row-wrap' },
        wireCopy(md.copyOx, onix.xmlSnippet, 'btn-sm btn-primary', 'copy-onix-xml-btn'),
        btn(md.dlCsv, () => {
          const slug = slugifyFilename(archive.metadata.title || archive.fileName);
          downloadTextFile(onix.csvContent, `${slug}-onix196.csv`, 'text/csv;charset=utf-8');
          onAnnounce(`${slug}-onix196.csv`);
        }, { cls: 'btn-sm', testId: 'download-onix-csv-btn' }),
      ),
      el('p', { className: 'small muted', text: md.oxXml }),
      el('pre', { className: 'code-block', text: onix.xmlSnippet, attrs: { tabindex: '0', 'aria-label': md.oxXml } }),
    ),
    el(
      'details',
      { className: 'diff-details' },
      el('summary', { text: md.opfS }),
      el('div', { className: 'stack-sm' }, wireCopy(md.copyOpf, onix.opfMetadataSnippet, 'btn-sm'), el('pre', { className: 'code-block', text: onix.opfMetadataSnippet, attrs: { tabindex: '0', 'aria-label': md.opfS } })),
    ),
  );

  container.append(dgNode, onixNode);
}

export function renderMetadataPanel(opts: MetadataPanelOptions): HTMLElement {
  const { archive, draft, readOnlyMode, locale, lastInjectedMessage, onDraftChange, onInjectMetadata, onAnnounce } = opts;
  const md = getMessages(locale).md;
  let working = cloneA11yMetadata(draft);
  const preview = el('div', { className: 'stack' });

  const commit = () => {
    onDraftChange(cloneA11yMetadata(working));
    renderPreview(preview, archive, working, locale, onAnnounce);
  };
  renderPreview(preview, archive, working, locale, onAnnounce);

  const form = el('form', {
    className: 'card stack-sm',
    attrs: { 'aria-labelledby': 'mf-h' },
    on: {
      submit: (e) => {
        e.preventDefault();
        if (!readOnlyMode) onInjectMetadata(cloneA11yMetadata(working));
      },
    },
  });
  form.appendChild(el('h3', { id: 'mf-h', text: md.formH }));

  const makeCheckGroup = <T extends string>(
    legend: string,
    prefix: string,
    items: readonly T[],
    labels: Record<T, string>,
    getList: () => string[],
    onToggle: (v: T, checked: boolean) => void,
    syncMap?: Map<string, HTMLInputElement>,
  ) =>
    el(
      'fieldset',
      { className: 'form-group' },
      el('legend', { text: legend }),
      el(
        'div',
        { className: 'check-list' },
        ...items.map((v) => {
          const id = `${prefix}-${v.replace(',', '-')}`;
          const cb = el('input', {
            id,
            attrs: { type: 'checkbox', checked: getList().includes(v) },
            on: { change: () => onToggle(v, cb.checked) },
          });
          syncMap?.set(v, cb);
          return el('label', { className: 'check-option', attrs: { for: id } }, cb, el('span', { text: labels[v] }));
        }),
      ),
    );

  form.appendChild(
    makeCheckGroup(md.amL, 'meta-am', ACCESS_MODES, md.opt.am, () => working.accessMode, (v, on) => {
      working.accessMode = toggleVal(working.accessMode, v, on);
      commit();
    }),
  );

  form.appendChild(
    makeCheckGroup(md.amsL, 'meta-ams', ACCESS_SUFFICIENT, md.opt.ams, () => working.accessModeSufficient, (v, on) => {
      working.accessModeSufficient = toggleVal(working.accessModeSufficient, v, on);
      commit();
    }),
  );

  form.appendChild(
    makeCheckGroup(md.featL, 'meta-feat', FEATURES, md.opt.feat, () => working.accessibilityFeature, (v, on) => {
      working.accessibilityFeature = toggleVal(working.accessibilityFeature, v, on);
      commit();
    }),
  );

  const hazMap = new Map<string, HTMLInputElement>();
  form.appendChild(
    makeCheckGroup(md.hazL, 'meta-haz', HAZARDS, md.opt.haz, () => working.accessibilityHazard, (v, on) => {
      working.accessibilityHazard = updateHazard(working.accessibilityHazard, v, on);
      for (const [k, input] of hazMap.entries()) input.checked = working.accessibilityHazard.includes(k);
      commit();
    }, hazMap),
  );

  const conformsSel = el(
    'select',
    {
      id: 'meta-conforms-to',
      on: {
        change: () => {
          working.conformsTo = conformsSel.value || null;
          commit();
        },
      },
    },
    ...CONFORMS.map(([val, lbl]) => el('option', { text: lbl || md.confNone, attrs: { value: val, selected: (working.conformsTo ?? '') === val } })),
  );
  if (working.conformsTo && !CONFORMS.some(([v]) => v === working.conformsTo)) {
    conformsSel.appendChild(el('option', { text: working.conformsTo, attrs: { value: working.conformsTo, selected: true } }));
  }

  const exSel = el(
    'select',
    {
      id: 'meta-exemption',
      on: {
        change: () => {
          working.exemption = exSel.value || null;
          commit();
        },
      },
    },
    ...EXEMPTIONS.map(([val, k]) => el('option', { text: md.opt.ex[k], attrs: { value: val, selected: (working.exemption ?? '') === val } })),
  );

  const sumTa = el('textarea', {
    id: 'meta-summary',
    attrs: { rows: '3' },
    on: {
      input: () => {
        working.accessibilitySummary = sumTa.value;
        commit();
      },
    },
  });
  sumTa.value = working.accessibilitySummary;

  const certBy = el('input', { id: 'meta-cert-by', attrs: { type: 'text' }, on: { input: () => { working.certifiedBy = certBy.value.trim() || null; commit(); } } });
  certBy.value = working.certifiedBy ?? '';
  const certCr = el('input', { id: 'meta-cert-cr', attrs: { type: 'text' }, on: { input: () => { working.certifierCredential = certCr.value.trim() || null; commit(); } } });
  certCr.value = working.certifierCredential ?? '';
  const certRp = el('input', { id: 'meta-cert-rp', attrs: { type: 'url', placeholder: 'https://…' }, on: { input: () => { working.certifierReport = certRp.value.trim() || null; commit(); } } });
  certRp.value = working.certifierReport ?? '';

  form.append(
    field('meta-conforms-to', md.confL, conformsSel),
    field('meta-exemption', md.exL, exSel),
    el(
      'div',
      { className: 'stack-sm' },
      field('meta-summary', md.sumL, sumTa),
      el(
        'div',
        undefined,
        btn(md.prefill, () => {
          working.accessibilitySummary = buildSummary(working, locale);
          sumTa.value = working.accessibilitySummary;
          commit();
        }, { cls: 'btn-sm' }),
      ),
    ),
    el(
      'details',
      { className: 'diff-details' },
      el('summary', { text: md.certS }),
      el('div', { className: 'stack-sm' }, field('meta-cert-by', md.certBy, certBy), field('meta-cert-cr', md.certCr, certCr), field('meta-cert-rp', md.certRp, certRp)),
    ),
    el(
      'div',
      { className: 'row-wrap' },
      btn(md.inject, undefined, { cls: 'btn-primary', type: 'submit', disabled: readOnlyMode, testId: 'inject-metadata-btn' }),
      btn(md.reset, () => {
        working = cloneA11yMetadata(createDefaultA11yMetadata());
        form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((cb) => {
          if (cb.id.startsWith('meta-am-')) cb.checked = working.accessMode.includes(cb.id.slice(8));
          else if (cb.id.startsWith('meta-ams-')) cb.checked = working.accessModeSufficient.includes(cb.id.slice(9).replace('-', ','));
          else if (cb.id.startsWith('meta-feat-')) cb.checked = working.accessibilityFeature.includes(cb.id.slice(10));
          else if (cb.id.startsWith('meta-haz-')) cb.checked = working.accessibilityHazard.includes(cb.id.slice(9));
        });
        conformsSel.value = working.conformsTo ?? '';
        exSel.value = working.exemption ?? '';
        sumTa.value = working.accessibilitySummary;
        certBy.value = working.certifiedBy ?? '';
        certCr.value = working.certifierCredential ?? '';
        certRp.value = working.certifierReport ?? '';
        commit();
      }, { testId: 'reset-metadata-btn' }),
    ),
  );
  if (readOnlyMode) {
    form.appendChild(el('p', { className: 'callout callout-warning small', text: md.ro }));
  }

  return el(
    'div',
    { className: 'stack' },
    el('section', { className: 'card stack-sm', attrs: { 'aria-labelledby': 'meta-h' } }, el('h2', { id: 'meta-h', text: md.h }), el('p', { className: 'small muted', text: md.sub })),
    lastInjectedMessage
      ? el('div', { className: 'callout callout-pass small', text: lastInjectedMessage, attrs: { role: 'status', 'data-testid': 'metadata-injected-banner' } })
      : null,
    el('div', { className: 'metadata-layout' }, form, preview),
  );
}
