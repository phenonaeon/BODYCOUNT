// BODYCOUNT — boot entry.
//
// Phase 0 boot sequence:
//   1. Mount canvas + status surfaces.
//   2. Detect WebGPU capability (src/boot/capability.ts).
//   3. If supported, attach a frame-time HUD when `?perf=1` is in the URL.
//   4. Start a no-op rAF loop so the HUD has something to measure.
//
// Subsequent phases attach: shader pre-warm during the Reaper intro
// (tasks/todo.md §1.C.7), the cel pipeline (§1.A), 3D Tiles Earth (§1.B), etc.

import { detectCapability } from './boot/capability.ts';
import { PerfHud } from './render/perf-hud.ts';

const canvas = mustElement<HTMLCanvasElement>('#bodycount-canvas');
const bootStatus = mustElement<HTMLDivElement>('#boot-status');
const perfHudElement = mustElement<HTMLDivElement>('#perf-hud');

void boot();

async function boot(): Promise<void> {
  setStatus('booting…');

  // Corpus parsing and WebGPU detection are independent — kick both off in
  // parallel and code-split the corpus into its own chunk so the boot bundle
  // stays small. The markdown source is bundled via Vite ?raw inside the
  // dynamic import target, not the entry chunk.
  const [capability, corpusModule] = await Promise.all([
    detectCapability(),
    import('./data/load.ts'),
  ]);

  const corpus = corpusModule.loadCorpus();
  console.info(
    `corpus: ${corpus.stats.taxonomyRows.toString()} taxonomy rows, ` +
      `${corpus.stats.timelineRows.toString()} timeline rows`,
  );

  if (capability.kind === 'unsupported') {
    setStatus(`unsupported — ${capability.reason}`, 'warn');
    return;
  }

  const { info } = capability;
  setStatus(
    `webgpu ok — ${info.vendor || 'gpu'} ${info.architecture || ''} ${info.device || ''}`.trim(),
  );

  // Suppress unused-var lint until the renderer wires the device in §1.A.
  void capability.device;

  const perfEnabled = new URLSearchParams(window.location.search).get('perf') === '1';
  const hud = new PerfHud(perfHudElement);
  if (perfEnabled) hud.enable();

  resizeCanvasToDisplaySize(canvas);
  window.addEventListener('resize', () => resizeCanvasToDisplaySize(canvas));

  // No-op render loop; replaced by the Reaper scene in §1.C.
  const tick = (now: number): void => {
    hud.tick(now);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function setStatus(message: string, state: 'info' | 'warn' = 'info'): void {
  bootStatus.textContent = message;
  bootStatus.dataset.state = state;
}

function mustElement<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (el === null) {
    throw new Error(`boot: required element ${selector} not found in index.html`);
  }
  return el;
}

function resizeCanvasToDisplaySize(target: HTMLCanvasElement): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.floor(target.clientWidth * dpr);
  const height = Math.floor(target.clientHeight * dpr);
  if (target.width !== width || target.height !== height) {
    target.width = width;
    target.height = height;
  }
}
