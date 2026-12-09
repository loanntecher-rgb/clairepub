import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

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

const MATRIX: Array<{ locale: 'fr' | 'en'; colorScheme: 'light' | 'dark' }> = [
  { locale: 'fr', colorScheme: 'light' },
  { locale: 'fr', colorScheme: 'dark' },
  { locale: 'en', colorScheme: 'light' },
  { locale: 'en', colorScheme: 'dark' },
];

test.describe('ClairEPUB — Accessibilité WCAG 2.1 AA (@axe-core & clavier)', () => {
  for (const { locale, colorScheme } of MATRIX) {
    test(`0 violation axe-core sur toutes les vues (${locale.toUpperCase()} · ${colorScheme})`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        colorScheme,
        locale: locale === 'fr' ? 'fr-FR' : 'en-US',
      });
      const page = await context.newPage();

      try {
        await page.goto('/');

        // Ensure explicit language state matches matrix
        await page.getByTestId(locale === 'fr' ? 'lang-fr-btn' : 'lang-en-btn').click();
        await expect(page.locator('html')).toHaveAttribute('lang', locale);

        // 1. Landing view
        await expectZeroAxeViolations(page, `landing (${locale}/${colorScheme})`);

        // 2. Audit & Mechanical Fixes view (with demo book)
        await page.getByTestId('load-demo-btn').click();
        await expect(page.getByTestId('book-title')).toBeVisible();
        await expectZeroAxeViolations(page, `audit (${locale}/${colorScheme})`);

        // 3. Alt-Text Studio view
        await page.getByTestId('tab-alt-studio').click();
        await expect(page.locator('img.alt-thumb').first()).toBeVisible();
        await expectZeroAxeViolations(page, `alt-studio (${locale}/${colorScheme})`);

        // 4. Metadata & ONIX 196 view (with populated Display Guide & ONIX preview)
        await page.getByTestId('tab-metadata').click();
        await page.getByTestId('reset-metadata-btn').click();
        await expect(page.getByTestId('display-guide-preview')).toBeVisible();
        await expectZeroAxeViolations(page, `metadata (${locale}/${colorScheme})`);

        // 5. Export, Arcom/EAA & License view
        await page.getByTestId('tab-export').click();
        await expect(page.getByTestId('download-epub-btn')).toBeVisible();
        await expectZeroAxeViolations(page, `export (${locale}/${colorScheme})`);
      } finally {
        await context.close();
      }
    });
  }

  test('navigation clavier réelle : skip-link (Tab) & tablist ARIA (ArrowRight/ArrowLeft/Home/End)', async ({
    page,
  }) => {
    await page.goto('/');

    // Tab from top of page reaches skip-link first
    await page.keyboard.press('Tab');
    const skipLink = page.locator('#skip-link');
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toHaveAttribute('href', '#main-content');

    // Verify skip-link becomes visibly positioned on screen when focused
    const box = await skipLink.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);

    // Load demo book and test ARIA tablist keyboard navigation
    await page.getByTestId('load-demo-btn').click();
    const tabAudit = page.getByTestId('tab-audit');
    const tabAlt = page.getByTestId('tab-alt-studio');
    const tabMeta = page.getByTestId('tab-metadata');
    const tabExport = page.getByTestId('tab-export');

    await tabAudit.focus();
    await expect(tabAudit).toBeFocused();
    await expect(tabAudit).toHaveAttribute('aria-selected', 'true');

    // ArrowRight -> Alt-Text Studio
    await page.keyboard.press('ArrowRight');
    await expect(tabAlt).toBeFocused();
    await expect(tabAlt).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#panel-alt-studio')).toBeVisible();

    // ArrowRight -> Metadata & ONIX 196
    await page.keyboard.press('ArrowRight');
    await expect(tabMeta).toBeFocused();
    await expect(tabMeta).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#panel-metadata')).toBeVisible();

    // ArrowRight -> Export & Arcom
    await page.keyboard.press('ArrowRight');
    await expect(tabExport).toBeFocused();
    await expect(tabExport).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#panel-export')).toBeVisible();

    // ArrowLeft -> back to Metadata
    await page.keyboard.press('ArrowLeft');
    await expect(tabMeta).toBeFocused();
    await expect(tabMeta).toHaveAttribute('aria-selected', 'true');

    // Home -> Audit, End -> Export
    await page.keyboard.press('Home');
    await expect(tabAudit).toBeFocused();
    await expect(tabAudit).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('End');
    await expect(tabExport).toBeFocused();
    await expect(tabExport).toHaveAttribute('aria-selected', 'true');
  });

  test('reflow mobile 375×812 (WCAG 1.4.10) : zéro débordement horizontal sur toutes les vues', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      locale: 'fr-FR',
    });
    const page = await context.newPage();

    const expectNoHorizontalOverflow = async (label: string): Promise<void> => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(dims.scrollWidth, `Horizontal overflow on ${label} (${dims.scrollWidth}px > ${dims.innerWidth}px)`).toBeLessThanOrEqual(
        dims.innerWidth,
      );
    };

    try {
      await page.goto('/');
      await expect(page.getByTestId('load-demo-btn')).toBeVisible();
      await expectNoHorizontalOverflow('landing');

      await page.getByTestId('load-demo-btn').click();
      await expect(page.getByTestId('book-title')).toBeVisible();
      await expectNoHorizontalOverflow('audit');

      // Expand 22-rules table and ensure no page-level overflow
      await page.locator('details summary').last().click();
      await expectNoHorizontalOverflow('audit (22-rules table open)');

      await page.getByTestId('tab-alt-studio').click();
      await expect(page.locator('img.alt-thumb').first()).toBeVisible();
      await expectNoHorizontalOverflow('alt-studio');

      await page.getByTestId('tab-metadata').click();
      await page.getByTestId('reset-metadata-btn').click();
      await expect(page.getByTestId('onix-196-preview')).toBeVisible();
      await expectNoHorizontalOverflow('metadata & ONIX 196');

      await page.getByTestId('tab-export').click();
      await expect(page.getByTestId('download-epub-btn')).toBeVisible();
      await expectNoHorizontalOverflow('export');
    } finally {
      await context.close();
    }
  });
});
