import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

const DIST_DIR = join(process.cwd(), 'dist');

interface MpaRouteBudget {
  route: string;
  distHtml: string;
  maxGzipKiB: number;
}

const MPA_ROUTES: MpaRouteBudget[] = [
  { route: '/', distHtml: 'index.html', maxGzipKiB: 95 },
  { route: '/404.html', distHtml: '404.html', maxGzipKiB: 50 },
  { route: '/onix-196/', distHtml: 'onix-196/index.html', maxGzipKiB: 50 },
  { route: '/en/onix-196/', distHtml: 'en/onix-196/index.html', maxGzipKiB: 50 },
  { route: '/verificateur-epub-eaa/', distHtml: 'verificateur-epub-eaa/index.html', maxGzipKiB: 50 },
  { route: '/en/epub-accessibility-checker/', distHtml: 'en/epub-accessibility-checker/index.html', maxGzipKiB: 50 },
  { route: '/legal/', distHtml: 'legal/index.html', maxGzipKiB: 50 },
  { route: '/en/legal/', distHtml: 'en/legal/index.html', maxGzipKiB: 50 },
];

const TOTAL_DIST_MAX_GZIP_KIB = 160;
const LANDING_MAX_DOM_NODES = 150;
const MAX_SAME_ORIGIN_REQUESTS = 6;

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(fullPath));
    } else {
      out.push(fullPath);
    }
  }
  return out;
}

function isHttpUrl(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://');
}

function extractReferencedAssets(htmlContent: string): string[] {
  const refs = new Set<string>();
  for (const match of htmlContent.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g)) {
    const raw = match[1]!;
    const idx = raw.indexOf('/assets/');
    refs.add(idx >= 0 ? raw.slice(idx + 1) : raw.replace(/^\/+/, ''));
  }
  return [...refs];
}

function gzipByteLength(absPath: string): number {
  return gzipSync(readFileSync(absPath), { level: 9 }).byteLength;
}

test.describe('ClairEPUB — Sobriété numérique MPA, zéro requête externe & budgets bundle', () => {
  test('dépendance runtime unique : fflate uniquement', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    const runtimeDeps = Object.keys(pkg.dependencies ?? {});
    expect(runtimeDeps).toEqual(['fflate']);
  });

  test('0 requête externe & ≤ 6 requêtes same-origin sur les 7 routes MPA, < 150 nœuds DOM sur / et 0 requête durant tout le cycle EPUB', async ({
    browser,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;

    // 1. Check all 6 static SEO/legal routes in clean contexts
    for (const { route } of MPA_ROUTES.filter((r) => r.route !== '/')) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const routeRequests: string[] = [];

      page.on('request', (req) => {
        const url = req.url();
        if (!isHttpUrl(url)) return;
        routeRequests.push(url);
      });

      try {
        const response = await page.goto(route, { waitUntil: 'networkidle' });
        expect(response?.status(), `HTTP status for ${route}`).toBe(200);
        await page.waitForTimeout(200);

        const externalReqs = routeRequests.filter((u) => new URL(u).origin !== origin);
        expect(externalReqs, `External requests on ${route}`).toEqual([]);
        expect(
          routeRequests.length,
          `Same-origin request count on ${route}: ${routeRequests.join(', ')}`,
        ).toBeLessThanOrEqual(MAX_SAME_ORIGIN_REQUESTS);
      } finally {
        await ctx.close();
      }
    }

    // 2. Check main workbench (/) load, DOM sobriety (< 150 nodes), and zero outgoing requests during full EPUB workflow
    const mainCtx = await browser.newContext();
    const page = await mainCtx.newPage();
    const initialHttpRequests: string[] = [];
    const workflowHttpRequests: string[] = [];
    let trackingWorkflow = false;

    page.on('request', (req) => {
      const url = req.url();
      if (!isHttpUrl(url)) return; // Ignore local in-memory blob:/data: URLs
      if (trackingWorkflow) {
        workflowHttpRequests.push(`${req.method()} ${url}`);
      } else {
        initialHttpRequests.push(url);
      }
    });

    try {
      await page.goto('/', { waitUntil: 'networkidle' });
      await expect(page.getByTestId('load-demo-btn')).toBeVisible();

      // Wait briefly so any post-load SW registration settles before measuring workflow
      await page.waitForTimeout(300);

      const externalInitial = initialHttpRequests.filter((u) => new URL(u).origin !== origin);
      expect(externalInitial).toEqual([]);
      expect(initialHttpRequests.length).toBeLessThanOrEqual(MAX_SAME_ORIGIN_REQUESTS);

      // DOM complexity on landing: < 150 nodes
      const landingDomNodes = await page.evaluate(() => document.querySelectorAll('*').length);
      expect(landingDomNodes).toBeLessThan(LANDING_MAX_DOM_NODES);

      // Zero outgoing network requests during the ENTIRE EPUB workflow
      trackingWorkflow = true;

      // Import demo book -> audit
      await page.getByTestId('load-demo-btn').click();
      await expect(page.getByTestId('book-title')).toBeVisible();

      // Mechanical fixes
      await page.getByTestId('apply-fixes-btn').click();
      await expect(page.getByTestId('no-mechanical-fixes')).toBeVisible();

      // Alt-Text Studio + CSV export + CSV re-import
      await page.getByTestId('tab-alt-studio').click();
      const csvDlPromise = page.waitForEvent('download');
      await page.getByTestId('export-alt-csv-btn').click();
      await csvDlPromise;

      await page.locator('#alt-csv-input').setInputFiles({
        name: 'sobriety-alt.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          '\uFEFFfile,img_index,src,context_before,context_after,decorative,alt_text\r\nOEBPS/text/chapter1.xhtml,0,../images/schema-eaa.svg,"","",false,"Schéma local"\r\n',
          'utf8',
        ),
      });
      await expect(page.getByTestId('csv-import-summary')).toBeVisible();

      // Metadata & ONIX 196 + OPF inject + ONIX CSV export
      await page.getByTestId('tab-metadata').click();
      await page.getByTestId('reset-metadata-btn').click();
      await page.getByTestId('inject-metadata-btn').click();
      await expect(page.getByTestId('metadata-injected-banner')).toBeVisible();

      const onixCsvPromise = page.waitForEvent('download');
      await page.getByTestId('download-onix-csv-btn').click();
      await onixCsvPromise;

      // Export EPUB + HTML report + Arcom HTML
      await page.getByTestId('tab-export').click();
      const epubDlPromise = page.waitForEvent('download');
      await page.getByTestId('download-epub-btn').click();
      await epubDlPromise;

      const repDlPromise = page.waitForEvent('download');
      await page.getByTestId('download-report-html-btn').click();
      await repDlPromise;

      const arcomDlPromise = page.waitForEvent('download');
      await page.getByTestId('download-arcom-html-btn').click();
      await arcomDlPromise;

      expect(workflowHttpRequests).toEqual([]);
    } finally {
      await mainCtx.close();
    }
  });

  test('budgets gzip (niveau 9) par page (< 95 KiB sur /, < 50 KiB sur chaque page SEO/légale), total dist/ < 160 KiB et zéro CDN/webfont/tracker', () => {
    const files = walkFiles(DIST_DIR);
    expect(files.length).toBeGreaterThan(0);

    // 1. Per-page gzip budget (HTML + CSS + JS actually referenced by each MPA entry)
    for (const { route, distHtml, maxGzipKiB } of MPA_ROUTES) {
      const htmlPath = join(DIST_DIR, distHtml);
      const htmlContent = readFileSync(htmlPath, 'utf8');
      const assetRels = extractReferencedAssets(htmlContent);
      expect(assetRels.length, `Expected JS/CSS assets referenced by ${distHtml}`).toBeGreaterThan(0);

      let pageGzBytes = gzipByteLength(htmlPath);
      for (const rel of assetRels) {
        pageGzBytes += gzipByteLength(join(DIST_DIR, rel));
      }

      expect(
        pageGzBytes,
        `Page ${route} (${distHtml}) gzipped payload ${(pageGzBytes / 1024).toFixed(2)} KiB exceeds ${maxGzipKiB} KiB budget`,
      ).toBeLessThan(maxGzipKiB * 1024);
    }

    // 2. Total dist/ gzip budget (< 160 KiB) & zero CDN/webfont/tracker across all built artifacts
    let totalGzipBytes = 0;
    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: 'Google Fonts', regex: /fonts\.(?:googleapis|gstatic)\.com/i },
      { label: 'CDN tiers', regex: /(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh)/i },
      { label: 'Analytics / Trackers', regex: /(?:googletagmanager|google-analytics|plausible\.io|hotjar|segment\.com|mixpanel|sentry\.io|clarity\.ms)/i },
      { label: 'Webfont @font-face', regex: /@font-face\b/i },
    ];

    for (const file of files) {
      const buf = readFileSync(file);
      totalGzipBytes += gzipSync(buf, { level: 9 }).byteLength;

      const rel = relative(DIST_DIR, file);
      if (/\.(?:html|js|css|webmanifest|svg)$/.test(rel)) {
        const content = buf.toString('utf8');
        for (const { label, regex } of forbiddenPatterns) {
          expect(content, `Forbidden ${label} found in dist/${rel}`).not.toMatch(regex);
        }
      }
    }

    expect(
      totalGzipBytes,
      `Total dist/ gzipped size ${(totalGzipBytes / 1024).toFixed(2)} KiB exceeds ${TOTAL_DIST_MAX_GZIP_KIB} KiB budget`,
    ).toBeLessThan(TOTAL_DIST_MAX_GZIP_KIB * 1024);
  });
});
