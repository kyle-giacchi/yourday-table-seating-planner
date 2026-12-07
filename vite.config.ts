import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { createHash } from 'crypto';
import type { Plugin } from 'vite';

// Emits dist/sw.js from scripts/sw.js with every built file (incl. lazy page chunks) precached,
// so the app works offline even for pages the user hasn't opened yet.
const pwaPrecache = (): Plugin => ({
  name: 'pwa-precache',
  apply: 'build',
  generateBundle(_options, bundle) {
    const fonts = fs.readdirSync('public/fonts').map((f) => `/fonts/${f}`);
    const files = ['/', ...Object.keys(bundle).map((f) => `/${f}`), ...fonts, '/favicon.svg'];
    const buildId = createHash('sha256').update(files.join()).digest('hex').slice(0, 12);
    const source = fs
      .readFileSync('scripts/sw.js', 'utf-8')
      .replace('__BUILD_ID__', buildId)
      .replace('__PRECACHE__', JSON.stringify(files));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: '::',
    port: 8080,
  },
  plugins: [react(), pwaPrecache()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  oxc: {
    drop: mode === 'production' ? ['debugger'] : [],
    pure:
      mode === 'production' ? ['console.log', 'console.debug', 'console.info', 'console.warn'] : [],
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react-router') || id.includes('node_modules/@remix-run')) {
            return 'router';
          }
          if (id.includes('node_modules/@radix-ui') || id.includes('node_modules/radix-ui')) {
            return 'ui';
          }
          if (id.includes('node_modules/papaparse')) {
            return 'fileparse';
          }
          return undefined;
        },
        assetFileNames: 'assets/[name]-[hash][extname]',
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
      },
    },
    chunkSizeWarningLimit: 1000,
    outDir: 'dist',
  },
}));
