import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function normalizeBase(raw?: string): string {
  if (!raw || raw === '/') return '/';
  if (/^https?:\/\//i.test(raw)) return raw.endsWith('/') ? raw : `${raw}/`;
  const trimmed = raw.replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}

function subpathHtmlLinksPlugin(base: string): Plugin {
  return {
    name: 'clairepub-subpath-html-links',
    transformIndexHtml(html) {
      if (base === '/') return html;
      const normalizedBase = base.endsWith('/') ? base : `${base}/`;
      return html
        .replace(/\bhref="\/"/g, `href="${normalizedBase}"`)
        .replace(
          /\bhref="\/((?:onix-196|en|verificateur-epub-eaa|legal|favicon\.svg|manifest\.webmanifest)(?:\/[^"]*)?)"/g,
          (_match, target: string) => `href="${normalizedBase}${target}"`,
        );
    },
  };
}

const BASE_PATH = normalizeBase(process.env.VITE_BASE_PATH);

export default defineConfig({
  base: BASE_PATH,
  plugins: [subpathHtmlLinksPlugin(BASE_PATH)],
  build: {
    outDir: 'dist',
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: false,
    cssMinify: true,
    reportCompressedSize: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        notFound: resolve(__dirname, '404.html'),
        onixFr: resolve(__dirname, 'onix-196/index.html'),
        onixEn: resolve(__dirname, 'en/onix-196/index.html'),
        eaaFr: resolve(__dirname, 'verificateur-epub-eaa/index.html'),
        eaaEn: resolve(__dirname, 'en/epub-accessibility-checker/index.html'),
        legalFr: resolve(__dirname, 'legal/index.html'),
        legalEn: resolve(__dirname, 'en/legal/index.html'),
      },
      output: {
        manualChunks(id) {
          if (
            id.includes('/src/metadata/onix-crosswalk.ts') ||
            id.includes('/src/metadata/display-guide.ts')
          ) {
            return 'onix-metadata';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
