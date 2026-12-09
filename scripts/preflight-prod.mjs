#!/usr/bin/env node
/**
 * ClairEPUB — Production Preflight Check (`npm run check:prod`)
 *
 * Zero-dependency Node.js 22+ verifier validating:
 *   1. Single runtime dependency (`fflate` only) in package.json
 *   2. Required dist/ artifacts (7 MPA routes, 404.html, _headers, PWA & SEO files)
 *   3. Mandatory CSP (`img-src 'self' blob:`) & security/cache headers in dist/_headers
 *   4. Per-page (< 95 KiB `/` and < 50 KiB others) & total dist/ (< 160 KiB) gzip budgets
 *   5. Zero forbidden CDNs, trackers, webfonts, or inline <script> tags in dist/
 *   6. Zero tracked secret files (*.key, *.pem, .dev.vars*, .env*) & no private `d` JWK field
 *   7. Valid JSONC configs in wrangler.jsonc (404-page) & wrangler.webhook.jsonc
 *   8. Clear User-Owned Production Handoff Status (strictly enforced with `--strict-live`)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const STRICT_LIVE = process.argv.includes('--strict-live');

const PLACEHOLDER_KEY_X = 'XPx9fZGBifdvIPsMMJGV9o4wMzYj7B-vNN3JIg7fTUs';

const REQUIRED_MPA_PAGES = [
  { route: '/', html: 'index.html', limitKiB: 95 },
  { route: '/404.html', html: '404.html', limitKiB: 50 },
  { route: '/onix-196/', html: 'onix-196/index.html', limitKiB: 50 },
  { route: '/en/onix-196/', html: 'en/onix-196/index.html', limitKiB: 50 },
  { route: '/verificateur-epub-eaa/', html: 'verificateur-epub-eaa/index.html', limitKiB: 50 },
  { route: '/en/epub-accessibility-checker/', html: 'en/epub-accessibility-checker/index.html', limitKiB: 50 },
  { route: '/legal/', html: 'legal/index.html', limitKiB: 50 },
  { route: '/en/legal/', html: 'en/legal/index.html', limitKiB: 50 },
];

const REQUIRED_STATIC_FILES = [
  '_headers',
  'robots.txt',
  'sitemap.xml',
  'manifest.webmanifest',
  'sw.js',
  'favicon.svg',
];

const TOTAL_DIST_LIMIT_KIB = 160;

const errors = [];
const warnings = [];

function pass(msg) {
  console.log(`[PASS] ${msg}`);
}

function fail(msg) {
  console.error(`[FAIL] ${msg}`);
  errors.push(msg);
}

function warnUser(msg) {
  console.log(`[USER ACTION REQUIRED] ${msg}`);
  warnings.push(msg);
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function gzipSize(absPath) {
  return zlib.gzipSync(fs.readFileSync(absPath), { level: 9 }).byteLength;
}

function stripJsoncComments(raw) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < raw.length && raw[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function parseJsoncFile(relPath) {
  const abs = path.join(ROOT, relPath);
  if (!fs.existsSync(abs)) {
    fail(`Missing required config file: ${relPath}`);
    return null;
  }
  try {
    const cleaned = stripJsoncComments(fs.readFileSync(abs, 'utf8'));
    return JSON.parse(cleaned);
  } catch (err) {
    fail(`Invalid JSONC in ${relPath}: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

console.log('=== ClairEPUB Production Preflight Check ===');

// 1. Single runtime dependency check
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const runtimeDeps = Object.keys(pkg.dependencies ?? {});
if (runtimeDeps.length === 1 && runtimeDeps[0] === 'fflate') {
  pass('Runtime dependency check: sole dependency is "fflate".');
} else {
  fail(`Expected ["fflate"] as sole runtime dependency, got ${JSON.stringify(runtimeDeps)}.`);
}

// 2. Wrangler JSONC config validation
const wranglerStatic = parseJsoncFile('wrangler.jsonc');
if (wranglerStatic) {
  if (wranglerStatic.assets?.directory === './dist' && wranglerStatic.assets?.not_found_handling === '404-page') {
    pass('wrangler.jsonc parsed cleanly (directory="./dist", not_found_handling="404-page").');
  } else {
    fail(`wrangler.jsonc must configure assets.directory="./dist" and assets.not_found_handling="404-page".`);
  }
}

const wranglerWebhook = parseJsoncFile('wrangler.webhook.jsonc');
if (wranglerWebhook) {
  if (wranglerWebhook.main === 'src/worker/license-webhook.ts' && wranglerWebhook.name) {
    pass(`wrangler.webhook.jsonc parsed cleanly (name="${wranglerWebhook.name}", main="${wranglerWebhook.main}").`);
  } else {
    fail('wrangler.webhook.jsonc must specify "name" and "main": "src/worker/license-webhook.ts".');
  }
}

// 3. dist/ completeness, _headers, gzip budgets & zero forbidden content
if (!fs.existsSync(DIST_DIR)) {
  fail('dist/ directory not found. Run `npm run build` before `npm run check:prod`.');
} else {
  let missingArtifacts = false;
  for (const page of REQUIRED_MPA_PAGES) {
    if (!fs.existsSync(path.join(DIST_DIR, page.html))) {
      fail(`Missing built MPA page: dist/${page.html}`);
      missingArtifacts = true;
    }
  }
  for (const rel of REQUIRED_STATIC_FILES) {
    if (!fs.existsSync(path.join(DIST_DIR, rel))) {
      fail(`Missing required static asset: dist/${rel}`);
      missingArtifacts = true;
    }
  }
  if (!missingArtifacts) {
    pass(`All ${REQUIRED_MPA_PAGES.length} MPA HTML pages and ${REQUIRED_STATIC_FILES.length} static assets exist in dist/.`);
  }

  // 3a. Validate dist/_headers security & cache directives
  const headersPath = path.join(DIST_DIR, '_headers');
  if (fs.existsSync(headersPath)) {
    const headersText = fs.readFileSync(headersPath, 'utf8');
    const mandatorySnippets = [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' blob:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      'X-Content-Type-Options: nosniff',
      'X-Frame-Options: DENY',
      'Referrer-Policy: no-referrer',
      'Permissions-Policy:',
      'Cross-Origin-Opener-Policy: same-origin',
      '/assets/*',
      'immutable',
      '/sw.js',
      'no-cache',
    ];
    const missingDirectives = mandatorySnippets.filter((s) => !headersText.includes(s));
    const forbiddenHeaderSnippets = ["'unsafe-inline'", "'unsafe-eval'"];
    const forbiddenFound = forbiddenHeaderSnippets.filter((s) =>
      headersText.toLowerCase().includes(s),
    );
    if (missingDirectives.length === 0 && forbiddenFound.length === 0) {
      pass('dist/_headers includes strict CSP (with img-src blob:, no unsafe-inline/unsafe-eval), security headers, and cache rules.');
    } else {
      if (missingDirectives.length > 0) {
        fail(`dist/_headers missing mandatory directive(s): ${missingDirectives.join(', ')}`);
      }
      if (forbiddenFound.length > 0) {
        fail(`dist/_headers contains forbidden CSP directive(s): ${forbiddenFound.join(', ')}`);
      }
    }
  }

  // 3b. Per-page gzip budgets
  let budgetOk = true;
  for (const page of REQUIRED_MPA_PAGES) {
    const htmlPath = path.join(DIST_DIR, page.html);
    if (!fs.existsSync(htmlPath)) continue;
    const htmlContent = fs.readFileSync(htmlPath, 'utf8');
    const refs = [
      ...new Set(
        [...htmlContent.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)]
          .map((m) => m[1])
          .filter((u) => !/^https?:\/\//i.test(u))
          .map((u) => {
            const idx = u.indexOf('assets/');
            return idx >= 0 ? u.slice(idx) : u.replace(/^\/+/, '');
          }),
      ),
    ];
    let pageGz = gzipSize(htmlPath);
    for (const rel of refs) {
      const refPath = path.join(DIST_DIR, rel);
      if (!fs.existsSync(refPath)) {
        fail(`Broken asset reference "${rel}" in dist/${page.html}`);
        budgetOk = false;
      } else {
        pageGz += gzipSize(refPath);
      }
    }
    const kib = (pageGz / 1024).toFixed(2);
    if (pageGz >= page.limitKiB * 1024) {
      fail(`Page ${page.route} exceeds ${page.limitKiB} KiB gz budget (${kib} KiB).`);
      budgetOk = false;
    } else {
      console.log(`  [budget] ${page.route.padEnd(32)} ${kib.padStart(6)} KiB gz / ${page.limitKiB} KiB`);
    }
  }

  // 3c. Total dist/ gzip budget + zero forbidden CDNs/trackers/inline scripts/styles
  const allDistFiles = walkFiles(DIST_DIR);
  let totalGz = 0;
  const forbiddenPatterns = [
    { label: 'Google Fonts', regex: /fonts\.(?:googleapis|gstatic)\.com/i },
    { label: 'Third-party CDN', regex: /(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh)/i },
    { label: 'Tracker / Analytics', regex: /(?:googletagmanager|google-analytics|plausible\.io|hotjar|segment\.com|mixpanel|sentry\.io|clarity\.ms)/i },
    { label: 'Webfont @font-face', regex: /@font-face\b/i },
  ];

  let hygieneOk = true;
  for (const file of allDistFiles) {
    const buf = fs.readFileSync(file);
    totalGz += zlib.gzipSync(buf, { level: 9 }).byteLength;
    const rel = path.relative(DIST_DIR, file);
    if (/\.(?:html|js|css|webmanifest|svg)$/.test(rel)) {
      const content = buf.toString('utf8');
      for (const { label, regex } of forbiddenPatterns) {
        if (regex.test(content)) {
          fail(`Forbidden ${label} detected in dist/${rel}`);
          hygieneOk = false;
        }
      }
    }
    if (rel.endsWith('.html')) {
      const html = buf.toString('utf8');
      if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) {
        fail(`Inline <script> tag detected in dist/${rel} (violates strict CSP script-src 'self').`);
        hygieneOk = false;
      }
      if (/<style\b/i.test(html)) {
        fail(`Inline <style> tag detected in dist/${rel} (violates strict CSP style-src 'self').`);
        hygieneOk = false;
      }
    }
  }

  const totalKiB = (totalGz / 1024).toFixed(2);
  if (totalGz >= TOTAL_DIST_LIMIT_KIB * 1024) {
    fail(`Total dist/ gzipped size ${totalKiB} KiB exceeds ${TOTAL_DIST_LIMIT_KIB} KiB budget.`);
    budgetOk = false;
  } else {
    console.log(`  [budget] TOTAL dist/ (${allDistFiles.length} files)${' '.repeat(8)} ${totalKiB.padStart(6)} KiB gz / ${TOTAL_DIST_LIMIT_KIB} KiB`);
  }

  if (budgetOk) {
    pass(`Gzip budgets verified (total ${totalKiB} KiB / ${TOTAL_DIST_LIMIT_KIB} KiB).`);
  }
  if (hygieneOk) {
    pass('Zero forbidden CDNs, trackers, webfonts, inline <script>, or inline <style> tags in dist/.');
  }
}

// 4. Secret leak check (tracked files & src/metadata/license.ts private `d` field)
const licenseTsPath = path.join(ROOT, 'src/metadata/license.ts');
const licenseTs = fs.readFileSync(licenseTsPath, 'utf8');
if (/["']?d["']?\s*:\s*['"][A-Za-z0-9_-]{20,}['"]/.test(licenseTs)) {
  fail('Private JWK field "d" detected in src/metadata/license.ts! NEVER embed a private key in client code.');
} else {
  pass('No Ed25519 private key ("d" field) found in src/metadata/license.ts.');
}

if (fs.existsSync(path.join(ROOT, '.git'))) {
  try {
    const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean);
    const forbiddenTracked = tracked.filter((f) =>
      /(?:^|\/)(?:\.dev\.vars(?:\..*)?|\.env(?:\..*)?|.*\.(?:key|pem)|.*\.private\.json)$/.test(f),
    );
    if (forbiddenTracked.length > 0) {
      fail(`Forbidden secret file(s) tracked in Git: ${forbiddenTracked.join(', ')}`);
    } else {
      pass('Zero secret files (*.key, *.pem, *.private.json, .env*, .dev.vars*) tracked in Git.');
    }
  } catch (err) {
    fail(`Unable to inspect git ls-files: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// 5. User-Owned Production Handoff Status
console.log('\n=== User-Owned Production Handoff Status ===');

const defaultJwkBlock =
  licenseTs.match(/export const DEFAULT_LICENSE_PUBLIC_KEY_JWK[\s\S]*?\};/)?.[0] ?? '';
const isPlaceholderKeyActive =
  defaultJwkBlock.includes('PLACEHOLDER_LICENSE_PUBLIC_KEY_X') ||
  defaultJwkBlock.includes(PLACEHOLDER_KEY_X);

if (isPlaceholderKeyActive) {
  warnUser(
    'Ed25519 public key in src/metadata/license.ts is still the dev placeholder. Run `node scripts/keygen-license.mjs generate --out-private ~/clairepub-ed25519.key --out-public /tmp/public-jwk.json` on your machine and replace DEFAULT_LICENSE_PUBLIC_KEY_JWK before selling licenses.',
  );
} else {
  console.log('[LIVE READY] Custom Ed25519 public key configured in src/metadata/license.ts.');
}

const legalFr = fs.readFileSync(path.join(ROOT, 'legal/index.html'), 'utf8');
const legalEn = fs.readFileSync(path.join(ROOT, 'en/legal/index.html'), 'utf8');
const legalPendingFr =
  /immatriculation d[ée]finitive|avant ouverture des ventes commerciales|en cours d[’']immatriculation/i.test(
    legalFr,
  );
const legalPendingEn =
  /upon formal registration prior to|before commercial sales open|registration pending/i.test(
    legalEn,
  );

if (legalPendingFr || legalPendingEn) {
  warnUser(
    'Legal notice in legal/index.html & en/legal/index.html still contains pre-registration EI/SIRET text. Fill your real legal name, EI/SIRET, address, and routed support emails before opening commercial sales.',
  );
} else {
  console.log('[LIVE READY] Legal publisher identity populated in legal/index.html & en/legal/index.html.');
}

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const canonicalMatch = indexHtml.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i);
const canonicalUrl = canonicalMatch?.[1] ?? '(not found)';
const withdrawalTs = fs.readFileSync(path.join(ROOT, 'src/pages/legal-withdrawal.ts'), 'utf8');
const withdrawalEmail =
  withdrawalTs.match(/const WITHDRAWAL_EMAIL\s*=\s*['"]([^'"]+)['"]/)?.[1] ?? '(not found)';
console.log(`[INFO] Active canonical URL: ${canonicalUrl}`);
console.log(`[INFO] Active withdrawal email: ${withdrawalEmail}`);

if (errors.length > 0) {
  console.error(`\nPreflight FAILED with ${errors.length} engineering error(s).`);
  process.exit(1);
}

if (STRICT_LIVE && warnings.length > 0) {
  console.error(
    `\nPreflight --strict-live FAILED: ${warnings.length} user-owned production item(s) still pending.`,
  );
  process.exit(1);
}

console.log(
  `\nPreflight PASSED (${warnings.length} user-owned item(s) pending before live commercial sales).`,
);
