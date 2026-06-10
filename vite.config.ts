import { defineConfig } from 'vite';

// BODYCOUNT — Vite config
// Notes:
//   * `assetsInlineLimit: 0` because every asset (KTX2 textures, glTF, WGSL, foley
//     audio) is large enough that inlining it as base64 would balloon the entry
//     bundle. We want explicit fetches with browser caching.
//   * WASM is needed by Rapier and (later) by the AVBD-WebGPU solver; Vite handles
//     this via dynamic import out of the box.
export default defineConfig({
  build: {
    target: 'es2022',
    sourcemap: true,
    assetsInlineLimit: 0,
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
