import type { Locale } from '../types/epub.ts';
import { btn, copyToClipboard, downloadTextFile, el, field } from '../ui/dom.ts';
import { detectPageLocale, mountPageChrome } from './page-chrome.ts';

const LICENSE_STORAGE_KEY = 'clairepub:license:v1';
const WITHDRAWAL_EMAIL = 'retractation@clairepub.com';

interface WithdrawalRecord {
  refId: string;
  isoTimestamp: string;
  localTimestamp: string;
  fullName: string;
  email: string;
  orderId: string;
  purchaseDate: string;
  planLabel: string;
  reason: string;
}

const COPY = {
  fr: {
    openBtn: 'Résilier / Exercer mon droit de rétractation',
    closeBtn: 'Masquer le formulaire',
    intro:
      'Conformément à la directive (UE) 2023/2673 applicable à compter du 19 juin 2026 (droit de rétractation en ligne), vous pouvez préparer et confirmer ici votre demande de rétractation en 2 étapes, sans justification obligatoire ni création de compte.',
    formTitle: 'Formulaire de rétractation en ligne (14 jours)',
    stepNote:
      'Étape 1 : renseignez votre commande. Étape 2 : cliquez sur « Confirmer ma rétractation » pour générer immédiatement un récépissé horodaté téléchargeable (support durable) et un e-mail pré-rempli.',
    nameLabel: 'Nom et prénom (obligatoire)',
    namePh: 'Ex. Camille Dupont',
    emailLabel: 'Adresse e-mail utilisée lors de la commande (obligatoire)',
    emailPh: 'nom@domaine.fr',
    orderLabel: 'Numéro de commande ou identifiant de licence (obligatoire)',
    orderPh: 'Ex. ORD-2026-0042 ou INDIE-2026-001',
    dateLabel: 'Date d’achat (obligatoire)',
    planLabel: 'Formule concernée',
    plans: {
      indie: 'Licence unique Indépendant — 39 € TTC (1 poste)',
      studio: 'Licence unique Éditeur / Studio — 99 € TTC (5 postes)',
    },
    reasonLabel: 'Motif (facultatif — jamais exigé par la loi)',
    reasonPh: 'Optionnel',
    confirmBtn: 'Confirmer ma rétractation',
    errRequired: 'Veuillez renseigner votre nom, votre e-mail, le numéro de commande et la date d’achat.',
    errEmail: 'Veuillez saisir une adresse e-mail valide.',
    receiptTitle: 'Récépissé de demande de rétractation (support durable)',
    receiptNote:
      `Conservez ce récépissé horodaté et transmettez la notification à ${WITHDRAWAL_EMAIL} via le bouton e-mail pré-rempli ou par copie. Aucune donnée n’a été envoyée à un serveur tiers depuis cette page.`,
    dlTxt: 'Télécharger le récépissé (.txt)',
    dlHtml: 'Télécharger le récépissé (.html imprimable)',
    sendMail: 'Envoyer par e-mail pré-rempli',
    copyText: 'Copier le récépissé',
    copied: 'Copié ✓',
    copyErr: 'Copie bloquée',
    clearKeyNote: 'Une clé de licence locale est actuellement enregistrée dans ce navigateur.',
    clearKeyBtn: 'Supprimer aussi la clé de licence locale',
    keyCleared: 'Clé de licence locale supprimée de ce navigateur.',
    mailSubject: 'Rétractation commande {order} — Réf. {ref}',
    docTitle: 'Récépissé de rétractation ClairEPUB',
    labels: {
      ref: 'Référence',
      dateUtc: 'Horodatage UTC',
      dateLocal: 'Horodatage local',
      recipient: 'Destinataire',
      name: 'Client',
      email: 'E-mail commande',
      order: 'N° commande / licence',
      purchase: 'Date d’achat',
      plan: 'Formule',
      reason: 'Motif (facultatif)',
      none: '(non précisé)',
      declaration:
        'Je notifie par la présente ma rétractation portant sur la commande de licence hors-ligne ClairEPUB mentionnée ci-dessus, conformément au délai légal de 14 jours.',
    },
  },
  en: {
    openBtn: 'Cancel / Exercise Right of Withdrawal',
    closeBtn: 'Hide withdrawal form',
    intro:
      'In compliance with EU Directive (EU) 2023/2673 effective 19 June 2026 (online withdrawal function), you can complete and confirm your 14-day withdrawal notice here in 2 steps, with no mandatory reason and no account required.',
    formTitle: 'Online Withdrawal Form (14-Day Right of Withdrawal)',
    stepNote:
      'Step 1: enter your order details. Step 2: click "Confirm withdrawal" to immediately generate a timestamped durable-medium receipt (.txt / printable .html) and a pre-filled email notice.',
    nameLabel: 'Full name (required)',
    namePh: 'e.g. Alex Martin',
    emailLabel: 'Email address used at checkout (required)',
    emailPh: 'name@example.com',
    orderLabel: 'Order number or license ID (required)',
    orderPh: 'e.g. ORD-2026-0042 or INDIE-2026-001',
    dateLabel: 'Purchase date (required)',
    planLabel: 'Purchased plan',
    plans: {
      indie: 'One-time Indie License — €39 incl. VAT (1 seat)',
      studio: 'One-time Publisher / Studio License — €99 incl. VAT (5 seats)',
    },
    reasonLabel: 'Reason (optional — never required by law)',
    reasonPh: 'Optional',
    confirmBtn: 'Confirm withdrawal',
    errRequired: 'Please enter your full name, email address, order number, and purchase date.',
    errEmail: 'Please enter a valid email address.',
    receiptTitle: 'Withdrawal Acknowledgement Receipt (Durable Medium)',
    receiptNote:
      `Keep this timestamped receipt for your records and transmit the notice to ${WITHDRAWAL_EMAIL} using the pre-filled email button or by copying the text. No data was sent to any third-party server from this page.`,
    dlTxt: 'Download receipt (.txt)',
    dlHtml: 'Download printable receipt (.html)',
    sendMail: 'Send pre-filled email',
    copyText: 'Copy receipt text',
    copied: 'Copied ✓',
    copyErr: 'Copy failed',
    clearKeyNote: 'An offline license key is currently stored in this browser.',
    clearKeyBtn: 'Also remove local license key',
    keyCleared: 'Local license key removed from this browser.',
    mailSubject: 'Withdrawal notice order {order} — Ref. {ref}',
    docTitle: 'ClairEPUB Withdrawal Receipt',
    labels: {
      ref: 'Reference',
      dateUtc: 'UTC timestamp',
      dateLocal: 'Local timestamp',
      recipient: 'Recipient',
      name: 'Customer',
      email: 'Order email',
      order: 'Order / License ID',
      purchase: 'Purchase date',
      plan: 'Plan',
      reason: 'Reason (optional)',
      none: '(not specified)',
      declaration:
        'I hereby give notice that I withdraw from my contract of sale for the ClairEPUB offline license listed above within the 14-day statutory withdrawal period.',
    },
  },
} as const;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function generateRefId(now: Date): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const buf = new Uint8Array(3);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
  } else {
    buf[0] = now.getUTCMilliseconds() & 255;
    buf[1] = now.getUTCSeconds();
    buf[2] = now.getUTCMinutes();
  }
  const hex = Array.from(buf, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `WD-${y}${m}${d}-${hex}`;
}

function formatReceiptText(rec: WithdrawalRecord, locale: Locale): string {
  const l = COPY[locale].labels;
  return [
    COPY[locale].docTitle.toUpperCase(),
    '============================================================',
    `${l.ref}: ${rec.refId}`,
    `${l.dateUtc}: ${rec.isoTimestamp}`,
    `${l.dateLocal}: ${rec.localTimestamp}`,
    `${l.recipient}: ClairEPUB <${WITHDRAWAL_EMAIL}>`,
    '------------------------------------------------------------',
    `${l.name}: ${rec.fullName}`,
    `${l.email}: ${rec.email}`,
    `${l.order}: ${rec.orderId}`,
    `${l.purchase}: ${rec.purchaseDate}`,
    `${l.plan}: ${rec.planLabel}`,
    `${l.reason}: ${rec.reason || l.none}`,
    '------------------------------------------------------------',
    l.declaration,
    '',
  ].join('\n');
}

function formatReceiptHtml(rec: WithdrawalRecord, locale: Locale): string {
  const l = COPY[locale].labels;
  const rows: Array<[string, string]> = [
    [l.ref, rec.refId],
    [l.dateUtc, rec.isoTimestamp],
    [l.dateLocal, rec.localTimestamp],
    [l.recipient, `ClairEPUB <${WITHDRAWAL_EMAIL}>`],
    [l.name, rec.fullName],
    [l.email, rec.email],
    [l.order, rec.orderId],
    [l.purchase, rec.purchaseDate],
    [l.plan, rec.planLabel],
    [l.reason, rec.reason || l.none],
  ];
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(COPY[locale].docTitle)} — ${escapeHtml(rec.refId)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #16181d; background: #fff; max-width: 720px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.55; }
  h1 { font-family: Georgia, serif; font-size: 1.5rem; border-bottom: 2px solid #165b45; padding-bottom: 0.45rem; }
  table { width: 100%; border-collapse: collapse; margin: 1.2rem 0; }
  th, td { text-align: left; padding: 0.5rem 0.65rem; border-bottom: 1px solid #ddd8ce; vertical-align: top; }
  th { width: 34%; color: #464a54; font-weight: 600; }
  .decl { background: #f3f0e8; border-left: 4px solid #165b45; padding: 0.85rem 1rem; border-radius: 4px; }
</style>
</head>
<body>
  <h1>${escapeHtml(COPY[locale].docTitle)}</h1>
  <table>
    <tbody>
      ${rows.map(([k, v]) => `<tr><th scope="row">${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('\n      ')}
    </tbody>
  </table>
  <p class="decl">${escapeHtml(l.declaration)}</p>
</body>
</html>
`;
}

function hasStoredLicenseKey(): boolean {
  try {
    return Boolean(globalThis.localStorage?.getItem(LICENSE_STORAGE_KEY));
  } catch {
    return false;
  }
}

function bootstrapLegalWithdrawal(): void {
  const locale = mountPageChrome({ page: 'legal', locale: detectPageLocale() });
  const root = document.getElementById('withdrawal-widget');
  if (!root) return;

  const c = COPY[locale];
  let isOpen = window.location.hash === '#retractation' || window.location.hash === '#withdrawal';
  let errorText: string | null = null;
  let receipt: WithdrawalRecord | null = null;
  let keyClearedMsg: string | null = null;

  const live = el('div', {
    className: 'sr-only',
    attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
  const announce = (msg: string) => {
    live.textContent = '';
    globalThis.requestAnimationFrame(() => {
      live.textContent = msg;
    });
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const nameInput = el('input', {
    id: 'wd-name',
    attrs: { type: 'text', required: true, autocomplete: 'name', placeholder: c.namePh },
  });
  const emailInput = el('input', {
    id: 'wd-email',
    attrs: { type: 'email', required: true, autocomplete: 'email', placeholder: c.emailPh },
  });
  const orderInput = el('input', {
    id: 'wd-order',
    attrs: { type: 'text', required: true, placeholder: c.orderPh },
  });
  const dateInput = el('input', {
    id: 'wd-date',
    attrs: { type: 'date', required: true, max: todayIso },
  });
  dateInput.value = todayIso;

  const planSelect = el(
    'select',
    { id: 'wd-plan' },
    el('option', { text: c.plans.indie, attrs: { value: 'indie' } }),
    el('option', { text: c.plans.studio, attrs: { value: 'studio' } }),
  );

  const reasonInput = el('textarea', {
    id: 'wd-reason',
    attrs: { rows: '2', placeholder: c.reasonPh },
  });

  const renderWidget = () => {
    const toggleBtn = btn(
      isOpen ? c.closeBtn : c.openBtn,
      () => {
        isOpen = !isOpen;
        errorText = null;
        renderWidget();
        if (isOpen) {
          nameInput.focus();
        }
      },
      {
        cls: isOpen ? 'btn-sm' : 'btn-primary',
        testId: 'withdrawal-open-btn',
      },
    );
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
    toggleBtn.setAttribute('aria-controls', 'withdrawal-form-panel');

    const formPanel = isOpen
      ? el(
          'form',
          {
            id: 'withdrawal-form-panel',
            className: 'withdrawal-form stack-sm',
            attrs: { novalidate: true, 'data-testid': 'withdrawal-form' },
            on: {
              submit: (e) => {
                e.preventDefault();
                const fullName = nameInput.value.trim();
                const email = emailInput.value.trim();
                const orderId = orderInput.value.trim();
                const purchaseDate = dateInput.value.trim();
                if (!fullName || !email || !orderId || !purchaseDate) {
                  errorText = c.errRequired;
                  renderWidget();
                  announce(errorText);
                  return;
                }
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                  errorText = c.errEmail;
                  renderWidget();
                  announce(errorText);
                  return;
                }
                const now = new Date();
                const planKey = planSelect.value === 'studio' ? 'studio' : 'indie';
                errorText = null;
                receipt = {
                  refId: generateRefId(now),
                  isoTimestamp: now.toISOString(),
                  localTimestamp: now.toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB', {
                    dateStyle: 'long',
                    timeStyle: 'medium',
                  }),
                  fullName,
                  email,
                  orderId,
                  purchaseDate,
                  planLabel: c.plans[planKey],
                  reason: reasonInput.value.trim(),
                };
                renderWidget();
                announce(`${c.receiptTitle} (${receipt.refId})`);
                document.getElementById('withdrawal-receipt-box')?.focus();
              },
            },
          },
          el('h3', { text: c.formTitle }),
          el('p', { className: 'small muted', text: c.stepNote }),
          errorText
            ? el('p', {
                className: 'callout callout-error small',
                text: errorText,
                attrs: { role: 'alert', 'data-testid': 'withdrawal-error' },
              })
            : null,
          el(
            'div',
            { className: 'form-grid-2' },
            field('wd-name', c.nameLabel, nameInput),
            field('wd-email', c.emailLabel, emailInput),
            field('wd-order', c.orderLabel, orderInput),
            field('wd-date', c.dateLabel, dateInput),
          ),
          field('wd-plan', c.planLabel, planSelect),
          field('wd-reason', c.reasonLabel, reasonInput),
          el(
            'div',
            { className: 'row-wrap' },
            btn(c.confirmBtn, undefined, {
              cls: 'btn-primary',
              type: 'submit',
              testId: 'withdrawal-confirm-btn',
            }),
          ),
        )
      : null;

    let receiptBox: HTMLElement | null = null;
    if (receipt) {
      const current = receipt;
      const txtContent = formatReceiptText(current, locale);
      const htmlContent = formatReceiptHtml(current, locale);
      const subject = c.mailSubject
        .replace('{order}', current.orderId)
        .replace('{ref}', current.refId);
      const mailtoHref = `mailto:${WITHDRAWAL_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(txtContent)}`;

      const copyBtn = btn(
        c.copyText,
        async () => {
          const ok = await copyToClipboard(txtContent);
          const fb = ok ? c.copied : c.copyErr;
          copyBtn.textContent = fb;
          announce(fb);
          globalThis.setTimeout(() => {
            copyBtn.textContent = c.copyText;
          }, 2000);
        },
        { cls: 'btn-sm', testId: 'withdrawal-copy-btn' },
      );

      receiptBox = el(
        'section',
        {
          id: 'withdrawal-receipt-box',
          className: 'receipt-box stack-sm',
          attrs: {
            role: 'status',
            tabindex: '-1',
            'aria-labelledby': 'wd-receipt-h',
            'data-testid': 'withdrawal-receipt',
          },
        },
        el('h3', { id: 'wd-receipt-h', text: `${c.receiptTitle} — ${current.refId}` }),
        el('p', { className: 'small', text: c.receiptNote }),
        el('pre', { className: 'code-block', text: txtContent, attrs: { tabindex: '0' } }),
        el(
          'div',
          { className: 'row-wrap' },
          btn(
            c.dlTxt,
            () => {
              downloadTextFile(txtContent, `clairepub-${current.refId}.txt`, 'text/plain;charset=utf-8');
            },
            { cls: 'btn-sm btn-primary', testId: 'withdrawal-dl-txt' },
          ),
          btn(
            c.dlHtml,
            () => {
              downloadTextFile(htmlContent, `clairepub-${current.refId}.html`, 'text/html;charset=utf-8');
            },
            { cls: 'btn-sm', testId: 'withdrawal-dl-html' },
          ),
          el('a', {
            className: 'btn btn-sm',
            text: c.sendMail,
            attrs: { href: mailtoHref, 'data-testid': 'withdrawal-mailto' },
          }),
          copyBtn,
        ),
        hasStoredLicenseKey()
          ? el(
              'div',
              { className: 'row-wrap' },
              el('span', { className: 'small muted', text: c.clearKeyNote }),
              btn(
                c.clearKeyBtn,
                () => {
                  try {
                    globalThis.localStorage?.removeItem(LICENSE_STORAGE_KEY);
                  } catch {
                    // Ignore storage error.
                  }
                  keyClearedMsg = c.keyCleared;
                  renderWidget();
                  announce(c.keyCleared);
                },
                { cls: 'btn-sm', testId: 'withdrawal-clear-license-btn' },
              ),
            )
          : null,
        keyClearedMsg
          ? el('p', { className: 'callout callout-pass small', text: keyClearedMsg })
          : null,
      );
    }

    root.replaceChildren(
      live,
      el(
        'div',
        { className: 'withdrawal-card stack-sm' },
        el('p', { className: 'small', text: c.intro }),
        el('div', { className: 'row-wrap' }, toggleBtn),
        formPanel,
        receiptBox,
      ),
    );
  };

  const openFromHash = () => {
    const hash = window.location.hash;
    if (hash === '#retractation' || hash === '#withdrawal') {
      if (!isOpen) {
        isOpen = true;
        errorText = null;
        renderWidget();
      }
      nameInput.focus();
    }
  };

  window.addEventListener('hashchange', openFromHash);

  renderWidget();
}

bootstrapLegalWithdrawal();
