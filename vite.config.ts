import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

import { METHODOLOGY_PAGE } from './src/pages/methodology/route.ts';

const fromRoot = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));

// BODYCOUNT — Vite config
// Notes:
//   * `assetsInlineLimit: 0` because every asset (KTX2 textures, glTF, WGSL, foley
//     audio) is large enough that inlining it as base64 would balloon the entry
//     bundle. We want explicit fetches with browser caching.
//   * WASM is needed by Rapier and (later) by the AVBD-WebGPU solver; Vite handles
//     this via dynamic import out of the box.
//   * Multi-page build (D-023): the app entry plus the methodology page. Each
//     HTML input keeps its root-relative path in dist/, so links are the same
//     in dev and build. Dev benches stay dev-only; the gate has its own build
//     (`npm run gate:build`, which does not read this file).
export default defineConfig({
  build: {
    target: 'es2022',
    sourcemap: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: fromRoot('index.html'),
        methodology: fromRoot(METHODOLOGY_PAGE),
      },
    },
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 5174,
    strictPort: true,
  },
});
