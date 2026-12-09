import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

function isHttpUrl(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://');
}

async function expectZeroAxeViolations(page: Page, contextLabel: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  expect(
    results.violations,
    `Axe violations found on ${contextLabel}:\n${JSON.stringify(
      results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => ({ target: n.target, failureSummary: n.failureSummary })),
      })),
      null,
      2,
    )}`,
  ).toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    dims.scrollWidth,
    `Horizontal overflow on ${contextLabel} (${dims.scrollWidth}px > ${dims.innerWidth}px)`,
  ).toBeLessThanOrEqual(dims.innerWidth);
}

const ONIX_ROUTES: Array<{ route: string; locale: 'fr' | 'en'; expectedConformanceText: string }> = [
  { route: '/onix-196/', locale: 'fr', expectedConformanceText: 'Conforme WCAG AA' },
  { route: '/en/onix-196/', locale: 'en', expectedConformanceText: 'WCAG AA' },
];

const EAA_ROUTES: Array<{ route: string; locale: 'fr' | 'en' }> = [
  { route: '/verificateur-epub-eaa/', locale: 'fr' },
  { route: '/en/epub-accessibility-checker/', locale: 'en' },
];

const LEGAL_ROUTES: Array<{ route: string; locale: 'fr' | 'en' }> = [
  { route: '/legal/', locale: 'fr' },
  { route: '/en/legal/', locale: 'en' },
];

test.describe('ClairEPUB — Pages MPA SEO, ONIX 196 autonome, Guide EAA & Légal/Rétractation', () => {
  for (const { route, locale, expectedConformanceText } of ONIX_ROUTES) {
    test(`ONIX 196 autonome (${route}) : préréglages 1-clic, Display Guide 2.1, XML ONIX 196, CSV, OPF, 0 externe & 0 erreur`, async ({
      page,
      baseURL,
    }) => {
      const origin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;
      const externalReqs: string[] = [];
      const consoleErrors: string[] = [];

      page.on('request', (req) => {
        const url = req.url();
        if (isHttpUrl(url) && new URL(url).origin !== origin) externalReqs.push(url);
      });
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => consoleErrors.push(err.message));

      const response = await page.goto(route, { waitUntil: 'networkidle' });
      expect(response?.status()).toBe(200);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('h1')).toHaveCount(1);

      // Default novel preset active
      const onixXml = page.getByTestId('standalone-onix-xml');
      const opfSnippet = page.getByTestId('standalone-opf-snippet');
      const displayGuide = page.getByTestId('standalone-display-guide');

      await expect(onixXml).toContainText('<ProductFormFeatureType>09</ProductFormFeatureType>');
      await expect(onixXml).toContainText('<ProductFormFeatureType>12</ProductFormFeatureType>');
      await expect(opfSnippet).toContainText('schema:accessMode');
      await expect(opfSnippet).toContainText('dcterms:conformsTo');
      await expect(displayGuide).toContainText(expectedConformanceText);

      // Click 1-click preset "illustrated" -> adds alternativeText (code 14) and longDescription (code 15)
      await page.getByTestId('preset-illustrated').click();
      await expect(page.getByTestId('preset-illustrated')).toHaveAttribute('aria-pressed', 'true');
      await expect(onixXml).toContainText('<ProductFormFeatureValue>14</ProductFormFeatureValue>');
      await expect(onixXml).toContainText('<ProductFormFeatureValue>15</ProductFormFeatureValue>');
      await expect(opfSnippet).toContainText('alternativeText');

      // Click 1-click preset "academic" -> adds MathML (code 17) & printPageNumbers (code 19)
      await page.getByTestId('preset-academic').click();
      await expect(page.getByTestId('preset-academic')).toHaveAttribute('aria-pressed', 'true');
      await expect(onixXml).toContainText('<ProductFormFeatureValue>17</ProductFormFeatureValue>');
      await expect(onixXml).toContainText('<ProductFormFeatureValue>19</ProductFormFeatureValue>');
      await expect(opfSnippet).toContainText('<meta property="schema:accessibilityFeature">MathML</meta>');
      await expect(displayGuide).toContainText(/MathML/i);

      // Live toggle checkbox updates ONIX XML and OPF in real time
      await page.locator('#ox-feat-MathML').uncheck();
      await expect(onixXml).not.toContainText('<ProductFormFeatureValue>17</ProductFormFeatureValue>');
      await expect(opfSnippet).not.toContainText('<meta property="schema:accessibilityFeature">MathML</meta>');

      // Custom title/ISBN ref -> Download distributor CSV
      await page.locator('#onix-book-ref').fill('9782123456789');
      const csvPromise = page.waitForEvent('download');
      await page.getByTestId('standalone-download-csv').click();
      const csvDl = await csvPromise;
      expect(csvDl.suggestedFilename()).toBe('9782123456789-onix196.csv');
      const csvText = await readFile((await csvDl.path())!, 'utf8');
      expect(csvText).toContain('09');
      expect(csvText).toContain('196');

      expect(externalReqs).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test(`ONIX 196 autonome (${route}) : 0 violation @axe-core (clair + sombre) & 0 débordement mobile 375 px`, async ({
      browser,
    }) => {
      for (const colorScheme of ['light', 'dark'] as const) {
        const ctx = await browser.newContext({
          colorScheme,
          locale: locale === 'fr' ? 'fr-FR' : 'en-US',
        });
        const page = await ctx.newPage();
        try {
          await page.goto(route, { waitUntil: 'networkidle' });
          await expect(page.getByTestId('standalone-onix-xml')).toBeVisible();
          await expectZeroAxeViolations(page, `${route} (${colorScheme})`);
        } finally {
          await ctx.close();
        }
      }

      const mobCtx = await browser.newContext({
        viewport: { width: 375, height: 812 },
        locale: locale === 'fr' ? 'fr-FR' : 'en-US',
      });
      const mobPage = await mobCtx.newPage();
      try {
        await mobPage.goto(route, { waitUntil: 'networkidle' });
        await expect(mobPage.getByTestId('standalone-onix-xml')).toBeVisible();
        await expectNoHorizontalOverflow(mobPage, `${route} mobile 375px`);
      } finally {
        await mobCtx.close();
      }
    });
  }

  for (const { route, locale } of EAA_ROUTES) {
    test(`Guide EAA 22 règles (${route}) : 1 seul <h1>, liens atelier, 0 externe, 0 erreur, @axe-core (clair + sombre) & mobile 375 px`, async ({
      browser,
      baseURL,
    }) => {
      const origin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;

      for (const colorScheme of ['light', 'dark'] as const) {
        const ctx = await browser.newContext({
          colorScheme,
          locale: locale === 'fr' ? 'fr-FR' : 'en-US',
        });
        const page = await ctx.newPage();
        const externalReqs: string[] = [];
        const consoleErrors: string[] = [];

        page.on('request', (req) => {
          const url = req.url();
          if (isHttpUrl(url) && new URL(url).origin !== origin) externalReqs.push(url);
        });
        page.on('console', (msg) => {
          if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('pageerror', (err) => consoleErrors.push(err.message));

        try {
          const response = await page.goto(route, { waitUntil: 'networkidle' });
          expect(response?.status()).toBe(200);
          await expect(page.locator('html')).toHaveAttribute('lang', locale);
          await expect(page.locator('h1')).toHaveCount(1);
          await expect(page.getByTestId('eaa-rules-table').locator('tbody tr')).toHaveCount(22);

          const cta = page.getByTestId('eaa-open-workbench');
          await expect(cta).toBeVisible();
          await expect(cta).toHaveAttribute('href', '/');

          await expectZeroAxeViolations(page, `${route} (${colorScheme})`);
          expect(externalReqs).toEqual([]);
          expect(consoleErrors).toEqual([]);

          if (colorScheme === 'light') {
            await cta.click();
            await page.waitForURL((u) => u.pathname === '/');
            await expect(page.getByTestId('load-demo-btn')).toBeVisible();
          }
        } finally {
          await ctx.close();
        }
      }

      const mobCtx = await browser.newContext({
        viewport: { width: 375, height: 812 },
        locale: locale === 'fr' ? 'fr-FR' : 'en-US',
      });
      const mobPage = await mobCtx.newPage();
      try {
        await mobPage.goto(route, { waitUntil: 'networkidle' });
        await expect(mobPage.locator('h1')).toHaveCount(1);
        await expectNoHorizontalOverflow(mobPage, `${route} mobile 375px`);
      } finally {
        await mobCtx.close();
      }
    });
  }

  for (const { route, locale } of LEGAL_ROUTES) {
    test(`Page légale & rétractation 19 juin 2026 (${route}) : parcours 2 étapes, récépissé horodaté, mailto:, 0 externe, @axe-core (clair + sombre) & mobile 375 px`, async ({
      browser,
      baseURL,
    }) => {
      const origin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;

      for (const colorScheme of ['light', 'dark'] as const) {
        const ctx = await browser.newContext({
          colorScheme,
          locale: locale === 'fr' ? 'fr-FR' : 'en-US',
        });
        const page = await ctx.newPage();
        const externalReqs: string[] = [];
        const consoleErrors: string[] = [];

        page.on('request', (req) => {
          const url = req.url();
          if (isHttpUrl(url) && new URL(url).origin !== origin) externalReqs.push(url);
        });
        page.on('console', (msg) => {
          if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('pageerror', (err) => consoleErrors.push(err.message));

        try {
          const response = await page.goto(route, { waitUntil: 'networkidle' });
          expect(response?.status()).toBe(200);
          await expect(page.locator('html')).toHaveAttribute('lang', locale);
          await expect(page.locator('h1')).toHaveCount(1);

          // Accessibility check in initial collapsed state
          await expectZeroAxeViolations(page, `${route} initial (${colorScheme})`);

          // Step 1: click online withdrawal button -> opens form
          const openBtn = page.getByTestId('withdrawal-open-btn');
          await expect(openBtn).toHaveAttribute('aria-expanded', 'false');
          await openBtn.click();
          await expect(openBtn).toHaveAttribute('aria-expanded', 'true');
          await expect(page.getByTestId('withdrawal-form')).toBeVisible();

          // Empty submission shows accessible alert
          await page.getByTestId('withdrawal-confirm-btn').click();
          await expect(page.getByTestId('withdrawal-error')).toBeVisible();
          await expect(page.getByTestId('withdrawal-error')).toHaveAttribute('role', 'alert');

          // Fill order details & Step 2 confirm
          await page.locator('#wd-name').fill('Camille Dupont');
          await page.locator('#wd-email').fill('camille.dupont@example.org');
          await page.locator('#wd-order').fill('ORD-2026-0042');
          await page.locator('#wd-date').fill('2026-06-20');
          await page.locator('#wd-plan').selectOption('studio');
          await page.locator('#wd-reason').fill('Changement de calendrier éditorial');

          await page.getByTestId('withdrawal-confirm-btn').click();

          // Receipt box rendered with reference + timestamp + mailto: link
          const receiptBox = page.getByTestId('withdrawal-receipt');
          await expect(receiptBox).toBeVisible();
          await expect(receiptBox).toContainText(/WD-\d{8}-[0-9A-F]{6}/);
          await expect(receiptBox).toContainText('ORD-2026-0042');
          await expect(receiptBox).toContainText('Camille Dupont');

          const mailtoLink = page.getByTestId('withdrawal-mailto');
          await expect(mailtoLink).toBeVisible();
          const mailtoHref = await mailtoLink.getAttribute('href');
          expect(mailtoHref).toMatch(/^mailto:retractation@clairepub\.com\?subject=/);
          expect(mailtoHref).toContain('ORD-2026-0042');

          // Accessibility check WITH open form + receipt visible (both light & dark)
          await expectZeroAxeViolations(page, `${route} receipt (${colorScheme})`);

          // Download timestamped receipts (.txt & printable .html) in light run
          if (colorScheme === 'light') {
            const txtPromise = page.waitForEvent('download');
            await page.getByTestId('withdrawal-dl-txt').click();
            const txtDl = await txtPromise;
            expect(txtDl.suggestedFilename()).toMatch(/^clairepub-WD-\d{8}-[0-9A-F]{6}\.txt$/);
            const txtContent = await readFile((await txtDl.path())!, 'utf8');
            expect(txtContent).toContain('ORD-2026-0042');
            expect(txtContent).toContain('Camille Dupont');
            expect(txtContent).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

            const htmlPromise = page.waitForEvent('download');
            await page.getByTestId('withdrawal-dl-html').click();
            const htmlDl = await htmlPromise;
            expect(htmlDl.suggestedFilename()).toMatch(/^clairepub-WD-\d{8}-[0-9A-F]{6}\.html$/);
            const htmlContent = await readFile((await htmlDl.path())!, 'utf8');
            expect(htmlContent).toMatch(/<!doctype html>/i);
            expect(htmlContent).toContain('ORD-2026-0042');
          }

          expect(externalReqs).toEqual([]);
          expect(consoleErrors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }

      const mobCtx = await browser.newContext({
        viewport: { width: 375, height: 812 },
        locale: locale === 'fr' ? 'fr-FR' : 'en-US',
      });
      const mobPage = await mobCtx.newPage();
      try {
        await mobPage.goto(route, { waitUntil: 'networkidle' });
        await mobPage.getByTestId('withdrawal-open-btn').click();
        await expectNoHorizontalOverflow(mobPage, `${route} mobile 375px`);
      } finally {
        await mobCtx.close();
      }
    });
  }

  test('navigation footer depuis / (FR & EN) vers toutes les routes statiques correspondantes', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    // FR footer links
    await page.getByTestId('lang-fr-btn').click();
    await expect(page.getByTestId('footer-home-link')).toHaveAttribute('href', '/');
    await expect(page.getByTestId('footer-onix-link')).toHaveAttribute('href', '/onix-196/');
    await expect(page.getByTestId('footer-eaa-link')).toHaveAttribute('href', '/verificateur-epub-eaa/');
    await expect(page.getByTestId('footer-legal-link')).toHaveAttribute('href', '/legal/');

    // Follow FR footer link to /onix-196/
    await page.getByTestId('footer-onix-link').click();
    await page.waitForURL('**/onix-196/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByTestId('standalone-onix-xml')).toBeVisible();

    // Return to / and switch to EN
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByTestId('lang-en-btn').click();
    await expect(page.getByTestId('footer-home-link')).toHaveAttribute('href', '/');
    await expect(page.getByTestId('footer-onix-link')).toHaveAttribute('href', '/en/onix-196/');
    await expect(page.getByTestId('footer-eaa-link')).toHaveAttribute('href', '/en/epub-accessibility-checker/');
    await expect(page.getByTestId('footer-legal-link')).toHaveAttribute('href', '/en/legal/');

    // Follow EN footer link to /en/legal/
    await page.getByTestId('footer-legal-link').click();
    await page.waitForURL('**/en/legal/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('withdrawal-open-btn')).toBeVisible();
  });

  test('/404.html — page 404 bilingue FR/EN accessible (@axe-core clair & sombre, mobile 375px, 0 requête externe)', async ({
    browser,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;

    for (const colorScheme of ['light', 'dark'] as const) {
      const ctx = await browser.newContext({ colorScheme, locale: 'fr-FR' });
      const page = await ctx.newPage();
      const externalReqs: string[] = [];
      const consoleErrors: string[] = [];

      page.on('request', (req) => {
        const url = req.url();
        if (url.startsWith('http') && new URL(url).origin !== origin) {
          externalReqs.push(url);
        }
      });
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => consoleErrors.push(err.message));

      try {
        const res = await page.goto('/404.html', { waitUntil: 'networkidle' });
        expect(res?.status()).toBe(200);
        await expect(page.locator('h1')).toContainText('404');
        await expect(page.getByTestId('not-found-home-fr')).toHaveAttribute('href', '/');
        await expect(page.getByTestId('not-found-onix-fr')).toHaveAttribute('href', '/onix-196/');
        await expect(page.locator('main a[href="/verificateur-epub-eaa/"]')).toBeVisible();
        await expect(page.locator('main a[href="/legal/"]')).toBeVisible();
        await expect(page.locator('main a[href="/en/onix-196/"]')).toBeVisible();
        await expect(page.locator('main a[href="/en/epub-accessibility-checker/"]')).toBeVisible();
        await expect(page.locator('main a[href="/en/legal/"]')).toBeVisible();

        await expectZeroAxeViolations(page, `/404.html (${colorScheme})`);
        expect(externalReqs).toEqual([]);
        expect(consoleErrors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }

    const mobCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
      locale: 'fr-FR',
    });
    const mobPage = await mobCtx.newPage();
    try {
      await mobPage.goto('/404.html', { waitUntil: 'networkidle' });
      await expectNoHorizontalOverflow(mobPage, '/404.html mobile 375px');
    } finally {
      await mobCtx.close();
    }
  });
});
