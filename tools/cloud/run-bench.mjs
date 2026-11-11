#!/usr/bin/env node
// Cloud bench runner: one command that serves a dev bench (src/dev/<bench>/) with
// no npm and no Vite, opens it in headless Chromium with WebGPU on SwiftShader
// (Vulkan on the CPU), and records what happened.
//
//   node tools/cloud/run-bench.mjs gate --query "auto=1&freeze=1" --timeout 1800
//   node tools/cloud/run-bench.mjs earth --eval "__earth.extents.stats"
//
// See tasks/cloud-harness.md. SwiftShader is a CPU rasterizer: absolute ms are
// not comparable to a GPU; compare runs made under the same conditions only.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createBenchServer } from './server.mjs';
import { defaultCacheDir, ensureDeps } from './deps.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const CHROMIUM_ARGS = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan',
  '--use-vulkan=swiftshader',
  '--use-webgpu-adapter=swiftshader',
  // Without ANGLE on SwiftShader the compositor cannot back a WebGPU canvas
  // swap chain ("Could not find SharedImageBackingFactory ... WebgpuSwapChainTexture")
  // and the first present loses the device ("A valid external Instance reference
  // no longer exists"). Compute-only pages work either way.
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  // SwiftShader runs compute on the CPU: one queue submit can take long enough
  // for the GPU watchdog to kill the GPU process (device lost: "A valid external
  // Instance reference no longer exists").
  '--disable-gpu-watchdog',
];

/**
 * Injected before any page script: reports device loss and uncaptured WebGPU
 * errors to the console (the benches do not all listen for them) and counts
 * devices, so a lost device is never silent.
 */
const GPU_PROBE = `(() => {
  if (!('GPUAdapter' in self)) return;
  const orig = GPUAdapter.prototype.requestDevice;
  self.__harnessGpu = { devices: 0, lost: [], uncaptured: [] };
  GPUAdapter.prototype.requestDevice = async function (desc) {
    const device = await orig.call(this, desc);
    const id = ++self.__harnessGpu.devices;
    device.lost.then((info) => {
      self.__harnessGpu.lost.push({ id, reason: info.reason, message: info.message });
      console[info.reason === 'destroyed' ? 'info' : 'error']('[harness-gpu] device ' + id + ' LOST: reason=' + info.reason + ' message=' + info.message);
    });
    device.addEventListener('uncapturederror', (e) => {
      const m = e.error && e.error.message;
      if (self.__harnessGpu.uncaptured.length < 50) self.__harnessGpu.uncaptured.push(m);
      console.error('[harness-gpu] uncaptured ' + (e.error && e.error.constructor.name) + ': ' + m);
    });
    return device;
  };
})();`;

/** Per-bench defaults: globals the page publishes. */
const BENCHES = {
  gate: {
    ready: '__gate',
    bootError: '__gateBootError',
    report: '__gateReport',
    progress: `(() => { const s = window.__gate?.state?.(); if (!s) return null;
      const f = window.__gate.freezeStats?.();
      return { t: s.t, phase: s.phase, ragdolls: s.ragdolls, msPerStep: s.msPerStep, frozen: s.frozenRagdolls,
        settled: s.metrics ? +s.metrics.settledFraction.toFixed(3) : null, maxSpeed: s.metrics ? +s.metrics.maxSpeed.toFixed(2) : null,
        pile: s.metrics ? +s.metrics.pileHeight.toFixed(2) : null, verdicts: s.verdicts, freeze: f && { still: f.still, age: f.age } }; })()`,
  },
  earth: { ready: '__earth', bootError: '__earthBootError', report: null, progress: null },
  ring: { ready: '__ring', bootError: '__ringBootError', report: null, progress: null },
  // Witness and app import Rapier: run them with --url against `vite` (see .github/workflows/cloud-bench.yml).
  witness: { ready: '__witness', bootError: '__witnessBootError', report: '__witnessReport', progress: '(() => window.__witness?.state?.() ?? null)()' },
  'index.html': { ready: '__app', bootError: '__appBootError', report: '__appReport', progress: '(() => window.__app?.state?.() ?? null)()' },
};

const HELP = `usage: node tools/cloud/run-bench.mjs <bench> [options]
  <bench>              a folder under src/dev/ (gate, earth, ink, spike-avbd) or a repo-relative .html path
  --query <qs>         query string for the page, e.g. "auto=1&freeze=1"
  --timeout <s>        whole-run wall budget in seconds (default 900)
  --boot-timeout <s>   how long to wait for the ready global / boot error (default 600)
  --ready <global>     window global that marks a booted page (gate: __gate, earth: __earth)
  --boot-error <g>     window global holding a boot error string (gate: __gateBootError)
  --report <global>    window global polled until it is truthy with .done (gate: __gateReport); "none" to skip
  --eval <expr>        expression awaited in the page after boot; result saved (repeatable, runs in order)
  --after <expr>       like --eval, but runs after the report is done (repeatable)
  --progress <expr>    expression printed every --progress-every seconds while waiting
  --progress-every <s> default 30
  --hold <s>           after boot/evals with no report, keep the page alive this long (default 5)
  --patch <spec>       "path/in/repo.ts::find::replace": exact, single-match source patch applied to
                       the served (scratch) copy only, never the repo (repeatable)
  --viewport <WxH>     default 960x540 (deviceScaleFactor is always 1)
  --shot-viewport <WxH> resize to this before final.png (with a small run --viewport)
  --shot-wait <s>      wait after that resize, for frames to land (default 8)
  --out <dir>          output directory (default <cache>/runs/<bench>-<stamp>)
  --cache <dir>        dependency cache (default $BODYCOUNT_CLOUD_CACHE or $TMPDIR/bodycount-cloud)
  --typescript <dir>   TypeScript package to transpile with (default: found next to tsc)
  --url <origin>       use a running server (e.g. http://localhost:5173 from vite) instead of the
                       built-in one; needed for pages that import Rapier (not on GitHub)
  --serve              only serve (prints the URL) until killed; no browser
  --quiet              do not echo page console lines`;

function parseArgs(argv) {
  const o = { evals: [], after: [], patches: [], positional: [] };
  const multi = { '--eval': 'evals', '--after': 'after', '--patch': 'patches' };
  const flags = new Set(['--serve', '--quiet', '--help', '-h']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags.has(a)) { o[a.replace(/^-+/, '')] = true; continue; }
    if (a.startsWith('--')) {
      const [k, inline] = a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, undefined];
      const v = inline ?? argv[++i];
      if (v === undefined) throw new Error(`${k} needs a value`);
      if (multi[k]) o[multi[k]].push(v);
      else o[k.slice(2).replace(/-([a-z])/g, (_m, c) => c.toUpperCase())] = v;
      continue;
    }
    o.positional.push(a);
  }
  return o;
}

function parsePatch(spec) {
  const parts = spec.split('::');
  if (parts.length !== 3) throw new Error(`--patch wants "file::find::replace", got ${JSON.stringify(spec)}`);
  return { file: parts[0], find: parts[1], replace: parts[2] };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms, what) => {
  let timer;
  return Promise.race([
    p,
    new Promise((_r, reject) => { timer = setTimeout(() => reject(new Error(`${what} timed out after ${(ms / 1000).toFixed(0)}s`)), ms); }),
  ]).finally(() => clearTimeout(timer));
};

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || o.h || o.positional.length !== 1) {
    console.log(HELP);
    process.exit(o.help || o.h ? 0 : 64);
  }
  const bench = o.positional[0];
  const defaults = BENCHES[bench] ?? { ready: null, bootError: null, report: null, progress: null };
  const pagePath = bench.endsWith('.html') ? bench : `src/dev/${bench}/index.html`;
  if (!fs.existsSync(path.join(ROOT, pagePath))) throw new Error(`no such bench page: ${pagePath}`);
  const benchName = bench.endsWith('.html') ? path.basename(path.dirname(bench)) : bench;

  const ready = o.ready ?? defaults.ready;
  const bootErrorGlobal = o.bootError ?? defaults.bootError;
  const reportGlobal = o.report === 'none' ? null : (o.report ?? defaults.report);
  const progressExpr = o.progress ?? defaults.progress;
  const progressEvery = Number(o.progressEvery ?? 30) * 1000;
  const timeoutMs = Number(o.timeout ?? 900) * 1000;
  const bootTimeoutMs = Number(o.bootTimeout ?? 600) * 1000;
  const holdMs = Number(o.hold ?? 5) * 1000;
  const [vw, vh] = (o.viewport ?? '960x540').split('x').map(Number);
  const patches = o.patches.map(parsePatch);
  const query = (o.query ?? '').replace(/^\?/, '');

  const cache = path.resolve(o.cache ?? defaultCacheDir());
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace(/Z$/, '');
  const outDir = path.resolve(o.out ?? path.join(cache, 'runs', `${benchName}-${stamp}`));
  fs.mkdirSync(outDir, { recursive: true });
  const consolePath = path.join(outDir, 'console.log');
  const consoleFile = fs.createWriteStream(consolePath);
  const t0 = Date.now();
  const stampLine = (s) => `[+${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`;
  const log = (s) => { const line = stampLine(s); consoleFile.write(line + '\n'); console.log(line); };

  // `--url <origin>`: use an already-running server (e.g. `vite` in CI, where npm
  // supplies every package, Rapier included) instead of the built-in one.
  let url;
  let srv = null;
  if (o.url) {
    if (patches.length) throw new Error('--patch needs the built-in server (no --url)');
    url = `${o.url.replace(/\/$/, '')}/${pagePath}${query ? `?${query}` : ''}`;
  } else {
    const { threeDir, avbdDir } = ensureDeps(cache, { log });
    srv = createBenchServer({
      root: ROOT, threeDir, avbdDir, patches, log, typescript: o.typescript,
      outDir: path.join(outDir, 'build'),
    });
    const port = await srv.listen(Number(o.port ?? 0));
    // 127.0.0.1 is a secure context, which WebGPU requires (about:blank has no navigator.gpu).
    url = `http://127.0.0.1:${port}/${pagePath}${query ? `?${query}` : ''}`;
  }
  for (const p of patches) log(`[harness] PATCH (scratch copy only) ${p.file}: ${JSON.stringify(p.find)} -> ${JSON.stringify(p.replace)}`);
  if (o.serve) {
    log(`[harness] serving ${url} (Ctrl-C to stop)`);
    return;
  }

  const result = {
    bench: benchName, page: pagePath, query, url, startedAt: new Date(t0).toISOString(),
    renderer: 'headless Chromium, WebGPU on SwiftShader (CPU): absolute timings are not GPU timings',
    chromiumArgs: CHROMIUM_ARGS, viewport: { width: vw, height: vh, deviceScaleFactor: 1 },
    patches, adapter: null, booted: false, bootMs: null, bootError: null, evals: [], after: [],
    report: null, reportDone: false, timedOut: false, pageErrors: [], consoleErrors: [], failedRequests: [],
    screenshots: [], wallMs: null, outcome: null,
  };
  const writeResult = () => fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 2));

  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright');
  const browserLog = fs.createWriteStream(path.join(outDir, 'browser.log'));
  const browser = await chromium.launch({
    headless: true,
    args: CHROMIUM_ARGS,
    // Browser/GPU process stderr (GPU crashes, Dawn messages) goes to browser.log.
    logger: { isEnabled: (name) => name === 'browser', log: (_n, _s, msg) => { browserLog.write(stampLine(String(msg)) + '\n'); } },
  });
  let exitCode = 0;
  try {
    const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
    await context.addInitScript(GPU_PROBE);
    const page = await context.newPage();
    page.on('console', (msg) => {
      const text = msg.text();
      const line = stampLine(`[${msg.type()}] ${text}`);
      consoleFile.write(line + '\n');
      if (!o.quiet) console.log(line);
      if (msg.type() === 'error') result.consoleErrors.push(text);
    });
    page.on('pageerror', (err) => {
      const text = `${err.name}: ${err.message}${err.stack && !err.stack.startsWith(err.name) ? `\n${err.stack}` : err.stack ? `\n${err.stack.split('\n').slice(1).join('\n')}` : ''}`;
      result.pageErrors.push(text);
      log(`[pageerror] ${text}`);
    });
    page.on('requestfailed', (req) => {
      result.failedRequests.push(`${req.url()} ${req.failure()?.errorText ?? ''}`);
      log(`[requestfailed] ${req.url()} ${req.failure()?.errorText ?? ''}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) { result.failedRequests.push(`${res.status()} ${res.url()}`); log(`[http ${res.status()}] ${res.url()}`); }
    });
    page.on('crash', () => { result.pageErrors.push('page crashed'); log('[crash] page crashed'); });

    const shot = async (name) => {
      const file = path.join(outDir, name);
      try {
        await withTimeout(page.screenshot({ path: file, timeout: 120_000 }), 150_000, `screenshot ${name}`);
        result.screenshots.push(file);
        log(`[harness] screenshot ${file}`);
      } catch (err) { log(`[harness] screenshot ${name} failed: ${err.message}`); }
    };
    const evaluate = (expr, ms) => withTimeout(page.evaluate(async (e) => {
      const v = await (0, eval)(e);
      try { return JSON.parse(JSON.stringify(v ?? null)); } catch { return String(v); }
    }, expr), ms, `evaluate ${expr.slice(0, 60)}`);
    const remaining = () => timeoutMs - (Date.now() - t0);

    log(`[harness] opening ${url}`);
    await page.goto(url, { waitUntil: 'load', timeout: Math.min(remaining(), 300_000) });
    result.adapter = await evaluate(`(async () => { const a = await navigator.gpu?.requestAdapter(); if (!a) return null;
      const i = a.info ?? {}; return { vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description,
      features: [...a.features].sort(), maxStorageBuffersPerShaderStage: a.limits.maxStorageBuffersPerShaderStage,
      maxBufferSize: a.limits.maxBufferSize }; })()`, 60_000).catch((e) => `adapter query failed: ${e.message}`);
    log(`[harness] adapter ${JSON.stringify(result.adapter)}`);

    // Boot: the ready global appears, or the boot-error global, or a page error.
    const bootDeadline = Date.now() + Math.min(bootTimeoutMs, remaining());
    const bootStart = Date.now();
    let lastProgress = 0;
    while (Date.now() < bootDeadline) {
      const st = await evaluate(`({ ready: ${ready ? `!!window[${JSON.stringify(ready)}]` : 'true'},
        bootError: ${bootErrorGlobal ? `window[${JSON.stringify(bootErrorGlobal)}] ?? null` : 'null'} })`, 120_000).catch(() => null);
      if (st?.bootError) { result.bootError = st.bootError; break; }
      if (st?.ready) { result.booted = true; break; }
      if (result.pageErrors.length) break;
      if (Date.now() - lastProgress > progressEvery) { lastProgress = Date.now(); log(`[harness] waiting for boot (${ready})...`); }
      await sleep(1000);
    }
    result.bootMs = Date.now() - bootStart;
    // A boot error can be set just after the ready global (the gate traps the first step).
    if (result.booted && bootErrorGlobal) {
      await sleep(2000);
      result.bootError = await evaluate(`window[${JSON.stringify(bootErrorGlobal)}] ?? null`, 600_000).catch(() => null);
    }
    log(`[harness] boot: ${result.booted ? 'ready' : 'NOT ready'} after ${(result.bootMs / 1000).toFixed(1)}s; bootError=${JSON.stringify(result.bootError)}`);
    writeResult();

    if (result.booted) {
      for (const expr of o.evals) {
        const s = Date.now();
        try {
          const value = await evaluate(expr, Math.max(remaining(), 1000));
          result.evals.push({ expr, value, ms: Date.now() - s });
          log(`[harness] eval ${expr} => ${JSON.stringify(value)} (${((Date.now() - s) / 1000).toFixed(1)}s)`);
        } catch (err) {
          result.evals.push({ expr, error: String(err.message ?? err), ms: Date.now() - s });
          log(`[harness] eval ${expr} threw ${err.message}`);
        }
        writeResult();
      }
      await shot('boot.png');

      if (reportGlobal) {
        lastProgress = Date.now();
        while (remaining() > 0) {
          const rep = await evaluate(`window[${JSON.stringify(reportGlobal)}] ?? null`, Math.max(Math.min(remaining(), 300_000), 1000)).catch(() => null);
          if (rep && rep.done) { result.report = rep; result.reportDone = true; break; }
          if (result.pageErrors.length && o.stopOnPageError !== 'no') break;
          if (progressExpr && Date.now() - lastProgress > progressEvery) {
            lastProgress = Date.now();
            const p = await evaluate(progressExpr, 300_000).catch((e) => `progress failed: ${e.message}`);
            log(`[progress] ${JSON.stringify(p)}`);
          }
          await sleep(2000);
        }
        if (!result.reportDone) {
          result.timedOut = remaining() <= 0;
          // Keep what the bench has so far, for a partial picture.
          if (progressExpr) result.partial = await evaluate(progressExpr, 120_000).catch(() => null);
          log(result.timedOut
            ? `[harness] TIMEOUT: ${reportGlobal} not done after ${(timeoutMs / 1000).toFixed(0)}s`
            : `[harness] stopped waiting for ${reportGlobal}: page error`);
        } else {
          log(`[harness] report done: ${JSON.stringify(result.report.verdicts ?? null)}`);
        }
      } else {
        await sleep(Math.min(holdMs, Math.max(remaining(), 0)));
      }

      for (const expr of o.after) {
        const s = Date.now();
        try {
          const value = await evaluate(expr, 600_000);
          result.after.push({ expr, value, ms: Date.now() - s });
          log(`[harness] after ${expr} => ${JSON.stringify(value)}`);
        } catch (err) {
          result.after.push({ expr, error: String(err.message ?? err), ms: Date.now() - s });
        }
      }
    }
    // Re-read the boot error: a bench can set it after its ready global (the gate
    // sets __gateBootError once the first step's error scope pops).
    if (result.booted && bootErrorGlobal && !result.bootError) {
      result.bootError = await evaluate(`window[${JSON.stringify(bootErrorGlobal)}] ?? null`, 120_000).catch(() => null);
      if (result.bootError) log(`[harness] late boot error: ${result.bootError}`);
    }
    if (o.shotViewport) {
      // A small run viewport keeps rendering cheap; enlarge only for the last picture.
      const [sw, sh] = o.shotViewport.split('x').map(Number);
      await page.setViewportSize({ width: sw, height: sh }).catch(() => {});
      await sleep(Number(o.shotWait ?? 8) * 1000);
    }
    await shot('final.png');
    result.gpu = await evaluate('window.__harnessGpu ?? null', 30_000).catch(() => null);

    // A device the page destroyed itself (the app's capability probe does) is not a loss.
    const lost = (result.gpu?.lost ?? []).some((l) => l.reason !== 'destroyed');
    if (!result.booted || result.bootError) { result.outcome = 'boot-failed'; exitCode = 1; }
    else if (result.pageErrors.length || lost) { result.outcome = lost ? 'device-lost' : 'page-error'; exitCode = 1; }
    else if (result.timedOut) { result.outcome = 'timeout'; exitCode = 2; }
    else result.outcome = 'ok';
  } catch (err) {
    result.outcome = `harness-error: ${err.message}`;
    log(`[harness] ERROR ${err.stack ?? err}`);
    exitCode = 3;
  } finally {
    const unused = srv ? srv.unusedPatches() : [];
    if (unused.length) { result.unusedPatches = unused; log(`[harness] WARNING: patches never applied: ${JSON.stringify(unused)}`); }
    result.wallMs = Date.now() - t0;
    writeResult();
    await browser.close().catch(() => {});
    if (srv) await srv.close();
    log(`[harness] ${result.outcome}; wrote ${path.join(outDir, 'result.json')} and ${consolePath}`);
    await Promise.all([new Promise((r) => consoleFile.end(r)), new Promise((r) => browserLog.end(r))]);
  }
  // Leftover page handles must not keep a finished run alive.
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err.stack ?? err);
  process.exit(3);
});
