import { fmt, formatBytes, getMessages, pickText } from '../i18n/index.ts';
import type {
  AuditCategory,
  AuditIssue,
  AuditReport,
  DiffLine,
  EpubArchive,
  FixChange,
  FixId,
  FixPreview,
  Locale,
} from '../types/epub.ts';
import { badge, btn, el } from './dom.ts';

export type SeverityFilter = 'all' | 'error' | 'warning' | 'info';
export type CategoryFilter = 'all' | AuditCategory;

export interface AuditPanelState {
  severityFilter: SeverityFilter;
  categoryFilter: CategoryFilter;
  checkedManualIds: Set<string>;
  lastFixFeedback: string | null;
}

export interface AuditPanelOptions {
  archive: EpubArchive;
  report: AuditReport;
  fixPreview: FixPreview;
  locale: Locale;
  state: AuditPanelState;
  onStateChange: () => void;
  onApplyFixes: (selectedFixIds: FixId[]) => void;
  onNavigateTab: (tab: 'alt-studio' | 'metadata') => void;
}

interface GroupedFix {
  fixId: FixId;
  title: FixChange['title'];
  summary: FixChange['summary'];
  defaultEnabled: boolean;
  changes: FixChange[];
  lines: number;
}

function groupFixes(changes: FixChange[]): GroupedFix[] {
  const map = new Map<FixId, GroupedFix>();
  for (const c of changes) {
    const g = map.get(c.fixId);
    if (g) {
      g.changes.push(c);
      g.lines += c.diffLines.length;
      if (c.defaultEnabled) g.defaultEnabled = true;
    } else {
      map.set(c.fixId, {
        fixId: c.fixId,
        title: c.title,
        summary: c.summary,
        defaultEnabled: c.defaultEnabled,
        changes: [c],
        lines: c.diffLines.length,
      });
    }
  }
  return Array.from(map.values());
}

function diffRow(line: DiffLine): HTMLElement {
  const prefix = line.type === 'removed' ? '−' : line.type === 'added' ? '+' : ' ';
  const cls =
    line.type === 'removed'
      ? 'diff-line diff-line-removed'
      : line.type === 'added'
        ? 'diff-line diff-line-added'
        : 'diff-line';
  return el(
    'div',
    { className: cls },
    el('span', { className: 'diff-ln', text: line.lineNumberBefore ? String(line.lineNumberBefore) : '', attrs: { 'aria-hidden': 'true' } }),
    el('span', { className: 'diff-ln', text: line.lineNumberAfter ? String(line.lineNumberAfter) : '', attrs: { 'aria-hidden': 'true' } }),
    el('span', { text: prefix, attrs: { 'aria-hidden': 'true' } }),
    el('span', { text: line.text }),
  );
}

function sevBadge(sev: AuditIssue['severity'] | 'pass' | 'fail', locale: Locale): HTMLElement {
  const au = getMessages(locale).au;
  if (sev === 'error' || sev === 'fail') return badge(`✕ ${au.sErr}`, 'error');
  if (sev === 'warning') return badge(`! ${au.sWarn}`, 'warning');
  if (sev === 'info') return badge(`i ${au.sInfo}`, 'info');
  return badge(`✓ ${au.sPass}`, 'pass');
}

export function renderAuditPanel(opts: AuditPanelOptions): HTMLElement {
  const { archive, report, fixPreview, locale, state, onStateChange, onApplyFixes, onNavigateTab } = opts;
  const au = getMessages(locale).au;
  const root = el('div', { className: 'stack' });

  // 1. Read-only warning banner
  if (report.readOnlyMode) {
    root.appendChild(
      el(
        'section',
        { className: 'callout callout-warning', attrs: { role: 'region', 'aria-labelledby': 'ro-title' } },
        el('h2', { id: 'ro-title', text: au.roT }),
        el('p', { className: 'small', text: au.roB }),
        report.readOnlyReasons.length > 0
          ? el('ul', { className: 'small' }, ...report.readOnlyReasons.map((r) => el('li', { text: pickText(r, locale) })))
          : null,
      ),
    );
  }

  // 2. KPI Summary
  const ecoVar =
    report.sobriety.ecoGrade === 'A'
      ? 'pass'
      : report.sobriety.ecoGrade === 'B'
        ? 'info'
        : report.sobriety.ecoGrade === 'C'
          ? 'warning'
          : 'error';
  const fill = el('div', { className: 'progress-fill' });
  fill.style.width = `${Math.max(0, Math.min(100, report.score))}%`;

  root.appendChild(
    el(
      'section',
      { className: 'kpi-grid', attrs: { 'aria-label': au.score } },
      el(
        'div',
        { className: 'kpi-card', attrs: { 'data-testid': 'audit-score-card' } },
        el('div', { className: 'kpi-label', text: au.score }),
        el('div', { className: 'kpi-value', text: `${report.score} / 100` }),
        el(
          'div',
          {
            className: 'progress-track',
            attrs: { role: 'progressbar', 'aria-label': au.score, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(report.score) },
          },
          fill,
        ),
        el('p', { className: 'small muted', text: `${au.passed} : ${report.passedRules}/${report.totalRules}` }),
      ),
      el(
        'div',
        { className: 'kpi-card' },
        el('div', { className: 'kpi-label', text: au.issH }),
        el(
          'div',
          { className: 'row-wrap' },
          badge(`${report.counts.errors} ${au.err.toLowerCase()}`, report.counts.errors > 0 ? 'error' : 'pass'),
          badge(`${report.counts.warnings} ${au.warn.toLowerCase()}`, report.counts.warnings > 0 ? 'warning' : 'neutral'),
          badge(`${report.counts.infos} ${au.info.toLowerCase()}`, 'info'),
        ),
        el('p', { className: 'small muted', text: `${au.fixable} : ${report.counts.mechanicalFixable}` }),
      ),
      el(
        'div',
        { className: 'kpi-card' },
        el('div', { className: 'kpi-label', text: au.sob }),
        el(
          'div',
          { className: 'row-wrap' },
          badge(`${au.grade} ${report.sobriety.ecoGrade}`, ecoVar),
          el('span', { className: 'small', text: fmt(au.weight, { size: formatBytes(report.sobriety.totalByteSize, locale) }) }),
        ),
        el('p', { className: 'small muted', text: fmt(au.imgs, { count: report.sobriety.imageCount }) }),
        report.sobriety.heavyImages.length > 0
          ? el('p', { className: 'small', text: fmt(au.heavy, { count: report.sobriety.heavyImages.length }) })
          : null,
      ),
      el(
        'div',
        { className: 'kpi-card' },
        el('div', { className: 'kpi-label', text: au.ver }),
        el('div', { className: 'kpi-value', text: archive.version }),
        el('p', { className: 'small muted', text: archive.layout === 'pre-paginated' ? au.fxl : au.reflow }),
        el('p', { className: 'small muted', text: `${au.langs} : ${archive.metadata.language.join(', ') || au.noLang}` }),
      ),
    ),
  );

  if (state.lastFixFeedback) {
    root.appendChild(
      el('div', {
        className: 'callout callout-pass small',
        text: state.lastFixFeedback,
        attrs: { role: 'status', 'data-testid': 'fix-applied-banner' },
      }),
    );
  }

  // 3. Mechanical Remediator
  const remSec = el(
    'section',
    { id: 'mechanical-remediator', className: 'card stack-sm', attrs: { 'aria-labelledby': 'rem-h' } },
    el('h2', { id: 'rem-h', text: au.remH }),
    el('p', { className: 'small muted', text: au.remB }),
  );

  if (!fixPreview.canRemediate) {
    remSec.appendChild(
      el('p', {
        className: 'callout callout-warning small',
        text: fixPreview.blockedReason ? pickText(fixPreview.blockedReason, locale) : au.remBlock,
      }),
    );
  } else if (fixPreview.changes.length === 0) {
    remSec.appendChild(
      el('p', { className: 'callout callout-pass small', text: `✓ ${au.remEmpty}`, attrs: { 'data-testid': 'no-mechanical-fixes' } }),
    );
  } else {
    const groups = groupFixes(fixPreview.changes);
    const selected = new Set<FixId>(groups.filter((g) => g.defaultEnabled).map((g) => g.fixId));
    const cbs: Array<{ id: FixId; input: HTMLInputElement }> = [];

    const applyBtn = btn(fmt(au.apply, { count: selected.size }), () => {
      if (selected.size > 0) onApplyFixes(Array.from(selected));
    }, { cls: 'btn-primary', disabled: selected.size === 0, testId: 'apply-fixes-btn' });

    const sync = () => {
      applyBtn.textContent = fmt(au.apply, { count: selected.size });
      applyBtn.disabled = selected.size === 0;
    };

    const setAll = (on: boolean) => {
      for (const c of cbs) {
        c.input.checked = on;
        if (on) selected.add(c.id);
        else selected.delete(c.id);
      }
      sync();
    };

    remSec.appendChild(
      el(
        'div',
        { className: 'row-wrap' },
        applyBtn,
        btn(au.allSel, () => setAll(true), { cls: 'btn-sm' }),
        btn(au.noneSel, () => setAll(false), { cls: 'btn-sm' }),
      ),
    );

    const fixList = el('div', { className: 'stack-sm' });
    groups.forEach((g, idx) => {
      const cbId = `fix-cb-${g.fixId}`;
      const cb = el('input', {
        id: cbId,
        attrs: { type: 'checkbox', checked: g.defaultEnabled },
        on: {
          change: () => {
            if (cb.checked) selected.add(g.fixId);
            else selected.delete(g.fixId);
            sync();
          },
        },
      });
      cbs.push({ id: g.fixId, input: cb });

      fixList.appendChild(
        el(
          'article',
          { className: 'fix-item' },
          el(
            'label',
            { className: 'fix-checkbox-label', attrs: { for: cbId } },
            cb,
            el('span', undefined, pickText(g.title, locale), ' ', badge(fmt(au.files, { count: g.changes.length }))),
          ),
          el('p', { className: 'small muted', text: pickText(g.summary, locale) }),
          el(
            'details',
            { className: 'diff-details', attrs: { open: idx < 2 } },
            el('summary', { text: fmt(au.diff, { lines: g.lines }) }),
            ...g.changes.map((ch) =>
              el(
                'div',
                { className: 'diff-block', attrs: { tabindex: '0', 'aria-label': `${pickText(g.title, locale)} — ${ch.filePath}` } },
                el('div', { className: 'diff-file-label', text: ch.filePath }),
                ...ch.diffLines.map(diffRow),
              ),
            ),
          ),
        ),
      );
    });
    remSec.appendChild(fixList);
  }
  root.appendChild(remSec);

  // 4. Issues & 22 Rules
  const issSec = el(
    'section',
    { className: 'card stack-sm', attrs: { 'aria-labelledby': 'iss-h' } },
    el('h2', { id: 'iss-h', text: au.issH }),
  );

  const sevs: Array<[SeverityFilter, string]> = [
    ['all', `${au.all} (${report.issues.length})`],
    ['error', `${au.err} (${report.counts.errors})`],
    ['warning', `${au.warn} (${report.counts.warnings})`],
    ['info', `${au.info} (${report.counts.infos})`],
  ];

  const catSel = el(
    'select',
    {
      id: 'audit-cat-filter',
      attrs: { 'aria-label': au.fCat },
      on: {
        change: () => {
          state.categoryFilter = catSel.value as CategoryFilter;
          onStateChange();
        },
      },
    },
    ...(Object.entries(au.cats) as Array<[CategoryFilter, string]>).map(([val, lbl]) =>
      el('option', { text: lbl, attrs: { value: val, selected: state.categoryFilter === val } }),
    ),
  );

  issSec.appendChild(
    el(
      'div',
      { className: 'filter-bar' },
      el(
        'div',
        { className: 'filter-pills', attrs: { role: 'group', 'aria-label': au.fSev } },
        ...sevs.map(([v, lbl]) =>
          el('button', {
            className: 'pill-btn',
            text: lbl,
            attrs: { type: 'button', 'aria-pressed': String(state.severityFilter === v) },
            on: {
              click: () => {
                state.severityFilter = v;
                onStateChange();
              },
            },
          }),
        ),
      ),
      el('div', undefined, catSel),
    ),
  );

  const filtered = report.issues.filter(
    (i) =>
      (state.severityFilter === 'all' || i.severity === state.severityFilter) &&
      (state.categoryFilter === 'all' || i.category === state.categoryFilter),
  );

  if (filtered.length === 0) {
    issSec.appendChild(el('p', { className: 'muted small', text: au.noIss }));
  } else {
    issSec.appendChild(
      el(
        'div',
        { className: 'stack-sm' },
        ...filtered.map((iss) => {
          const acts = el('div', { className: 'row-wrap' });
          if (iss.fixableBy && !report.readOnlyMode) {
            acts.appendChild(el('a', { className: 'btn btn-sm btn-link', text: au.fixTag, attrs: { href: '#mechanical-remediator' } }));
          }
          if (iss.studioTarget === 'alt-studio') {
            acts.appendChild(btn(au.goAlt, () => onNavigateTab('alt-studio'), { cls: 'btn-sm' }));
          } else if (iss.studioTarget === 'metadata-panel') {
            acts.appendChild(btn(au.goMeta, () => onNavigateTab('metadata'), { cls: 'btn-sm' }));
          }
          return el(
            'article',
            { className: 'issue-card' },
            el(
              'div',
              { className: 'issue-header' },
              sevBadge(iss.severity, locale),
              el('h3', { text: pickText(iss.title, locale) }),
              badge(iss.standardRef),
              iss.filePath ? el('code', { text: iss.filePath }) : null,
            ),
            el('p', { className: 'small', text: pickText(iss.message, locale) }),
            iss.excerpt ? el('pre', { className: 'code-excerpt', text: iss.excerpt, attrs: { tabindex: '0' } }) : null,
            el('p', { className: 'small muted' }, el('strong', { text: `${au.rec} : ` }), pickText(iss.recommendation, locale)),
            acts.childNodes.length > 0 ? acts : null,
          );
        }),
      ),
    );
  }

  const matrixTitle = fmt(au.matrix, { passed: report.passedRules });
  issSec.appendChild(
    el(
      'details',
      { className: 'diff-details' },
      el('summary', { text: matrixTitle }),
      el(
        'div',
        { className: 'table-scroll', attrs: { tabindex: '0', 'aria-label': matrixTitle } },
        el(
          'table',
          { className: 'rules-table' },
          el(
            'thead',
            undefined,
            el(
              'tr',
              undefined,
              el('th', { attrs: { scope: 'col' }, text: au.colSt }),
              el('th', { attrs: { scope: 'col' }, text: au.colRule }),
              el('th', { attrs: { scope: 'col' }, text: au.colRef }),
              el('th', { attrs: { scope: 'col' }, text: au.colN }),
            ),
          ),
          el(
            'tbody',
            undefined,
            ...report.ruleSummaries.map((r) =>
              el(
                'tr',
                undefined,
                el('td', undefined, sevBadge(r.status, locale)),
                el('td', { text: pickText(r.title, locale) }),
                el('td', undefined, el('code', { text: r.standardRef })),
                el('td', { text: String(r.issueCount) }),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  root.appendChild(issSec);

  // 5. Mandatory Human Verifications
  root.appendChild(
    el(
      'section',
      { className: 'callout callout-editorial', attrs: { 'aria-labelledby': 'man-h' } },
      el('h2', { id: 'man-h', text: au.manH }),
      el('p', { className: 'small muted', text: au.manB }),
      el(
        'ul',
        { className: 'manual-list' },
        ...report.manualChecksRequired.map((item) => {
          const cb = el('input', {
            id: `man-${item.id}`,
            attrs: {
              type: 'checkbox',
              checked: state.checkedManualIds.has(item.id),
              'aria-label': `${au.manAria}: ${pickText(item.title, locale)}`,
            },
            on: {
              change: () => {
                if (cb.checked) state.checkedManualIds.add(item.id);
                else state.checkedManualIds.delete(item.id);
              },
            },
          });
          return el(
            'li',
            { className: 'manual-item' },
            cb,
            el(
              'div',
              undefined,
              el('div', { className: 'row-wrap' }, el('strong', { text: pickText(item.title, locale) }), badge(item.standardRef)),
              el('p', { className: 'small', text: pickText(item.description, locale) }),
              el('p', { className: 'small muted' }, el('strong', { text: `${au.manHow} : ` }), pickText(item.verificationMethod, locale)),
            ),
          );
        }),
      ),
    ),
  );

  return root;
}
