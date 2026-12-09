import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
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
