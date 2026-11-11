// BODYCOUNT — boot entry.
//
// Boot sequence:
//   1. Mount canvas + status surfaces.
//   2. Detect WebGPU capability (src/boot/capability.ts) while the app module
//      and the corpus load (code-split, so an unsupported browser never
//      downloads three.js).
//   3. If supported, start the app (src/app/app.ts): the M1 thread, orbit →
//      tombstone → ground → pile → ring → orbit. `?perf=1` shows the perf HUD.
//      URL params are in src/app/params.ts (`?event=bhopal-1984&auto=1` runs
//      the thread unattended and publishes window.__appReport).
//   4. window.__app drives it from a console or a headless harness.
//
// Still to come before the app: the Reaper intro and its shader warm-up
// (todo M2), which will take over step 3's first frames.

import { detectCapability } from './boot/capability.ts';

const canvas = mustElement<HTMLCanvasElement>('#bodycount-canvas');
const bootStatus = mustElement<HTMLDivElement>('#boot-status');
const perfHudElement = mustElement<HTMLDivElement>('#perf-hud');

void boot();

async function boot(): Promise<void> {
  setStatus('booting…');

  // Capability, the app module and the corpus are independent: load in parallel.
  const [capability, appModule, paramsModule, corpusModule] = await Promise.all([
    detectCapability(),
    import('./app/app.ts'),
    import('./app/params.ts'),
    import('./data/load.ts'),
  ]);

  const corpus = corpusModule.loadCorpus();
  console.info(
    `corpus: ${corpus.stats.taxonomyRows.toString()} taxonomy rows, ` +
      `${corpus.stats.timelineRows.toString()} timeline rows`,
  );

  if (capability.kind === 'unsupported') {
    setStatus(`unsupported — ${capability.reason}`, 'warn');
    window.__appBootError = capability.reason;
    return;
  }

  const { info } = capability;
  const gpu = `${info.vendor || 'gpu'} ${info.architecture || ''} ${info.device || ''}`.trim();
  setStatus(`webgpu ok — ${gpu}`);
  // The renderer requests its own device; the probe's is not needed past the check.
  capability.device.destroy();

  const params = paramsModule.parseAppParams(new URLSearchParams(window.location.search));
  try {
    window.__app = await appModule.startApp({ canvas, status: bootStatus, perf: perfHudElement, gpu }, params);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    window.__appBootError = message;
    setStatus(`app failed — ${message}`, 'warn');
    console.error(err);
  }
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
