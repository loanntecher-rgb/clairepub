#!/usr/bin/env node
/**
 * ClairEPUB — Self-Contained Offline Interactive HTML Builder
 *
 * Uses Vite's already-installed `esbuild` (zero new dependencies) to bundle
 * the real `src/ui/main.ts` workbench + `src/ui/styles.css` + `public/favicon.svg`
 * into a single self-contained HTML5 file that runs over `file://` or in any
 * browser with 0 external network requests.
 *
 * Usage:
 *   node scripts/build-standalone-html.mjs \
 *     --out /path/to/clairepub-offline.html \
 *     [--base-url https://loanntecher-rgb.github.io/clairepub/]
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import zlib from 'node:zlib';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();
const DEFAULT_BASE_URL = 'https://loanntecher-rgb.github.io/clairepub/';

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const name = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[name] = 'true';
      } else {
        flags[name] = next;
        i += 1;
      }
    }
  }
  return flags;
}

function normalizeBaseUrl(raw) {
  const trimmed = (raw || DEFAULT_BASE_URL).trim();
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

function escapeInlineScript(js) {
  return js.replace(/<\/script/gi, '<\\/script');
}

function escapeInlineStyle(css) {
  return css.replace(/<\/style/gi, '<\\/style');
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  if (flags.help || flags.h || !flags.out) {
    console.log(
      'Usage: node scripts/build-standalone-html.mjs --out <output.html> [--base-url <https://...>]',
    );
    if (!flags.out && !flags.help && !flags.h) {
      process.exit(1);
    }
    return;
  }

  const outPath = path.resolve(flags.out);
  const distDir = path.resolve(ROOT, 'dist');
  if (outPath === distDir || outPath.startsWith(`${distDir}${path.sep}`)) {
    console.error(
      'Error: --out must NOT point inside dist/ (keeps Cloudflare Workers Static Assets gzip budget clean).',
    );
    process.exit(1);
  }

  const baseUrl = normalizeBaseUrl(flags['base-url']);

  const result = await esbuild.build({
    entryPoints: [path.resolve(ROOT, 'src/ui/main.ts')],
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2022',
    write: false,
    outdir: 'standalone',
    define: {
      'import.meta.env.PROD': 'false',
      'import.meta.env.BASE_URL': JSON.stringify(baseUrl),
      'import.meta.env.VITE_CHECKOUT_INDIE_URL': JSON.stringify(
        process.env.VITE_CHECKOUT_INDIE_URL ?? '',
      ),
      'import.meta.env.VITE_CHECKOUT_STUDIO_URL': JSON.stringify(
        process.env.VITE_CHECKOUT_STUDIO_URL ?? '',
      ),
    },
  });

  const jsFile = result.outputFiles.find((f) => f.path.endsWith('.js'));
  const cssFile = result.outputFiles.find((f) => f.path.endsWith('.css'));

  if (!jsFile || !cssFile) {
    console.error('Error: esbuild did not produce both JS and CSS outputs.');
    process.exit(1);
  }

  const faviconSvg = fs.readFileSync(path.resolve(ROOT, 'public/favicon.svg'), 'utf8').trim();
  const faviconDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(faviconSvg)}`;

  const escapedCss = escapeInlineStyle(cssFile.text);
  const escapedJs = escapeInlineScript(jsFile.text);

  const html = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta
      name="description"
      content="ClairEPUB — Atelier local d’accessibilité EPUB 3, textes alternatifs et métadonnées ONIX 196. Version autonome hors-ligne 100 % navigateur, 0 octet envoyé."
    />
    <meta name="theme-color" content="#165B45" />
    <title>ClairEPUB — Atelier local d’accessibilité EPUB 3 &amp; ONIX 196 (Aperçu autonome)</title>
    <link rel="icon" type="image/svg+xml" href="${faviconDataUri}" />
    <style>${escapedCss}</style>
  </head>
  <body>
    <a id="skip-link" href="#main-content" class="skip-link">Aller au contenu principal</a>
    <div id="app"></div>
    <noscript>
      <main id="main-content" class="noscript-notice">
        <h1>ClairEPUB</h1>
        <p>
          ClairEPUB fonctionne 100 % localement dans votre navigateur et nécessite JavaScript pour
          analyser et réparer vos fichiers EPUB sans aucun envoi serveur.
        </p>
      </main>
    </noscript>
    <script>${escapedJs}</script>
  </body>
</html>
`;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');

  const rawBytes = Buffer.byteLength(html, 'utf8');
  const gzBytes = zlib.gzipSync(Buffer.from(html, 'utf8'), { level: 9 }).byteLength;
  console.log(`Built standalone offline HTML: ${outPath}`);
  console.log(
    `  raw=${rawBytes} B (${(rawBytes / 1024).toFixed(2)} KiB)  gz=${gzBytes} B (${(gzBytes / 1024).toFixed(2)} KiB)  companionBase=${baseUrl}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
