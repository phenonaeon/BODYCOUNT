# Cloud harness: dev benches in headless Chromium, WebGPU on SwiftShader, no npm

`tools/cloud/` runs the dev benches (`src/dev/<bench>/index.html`) in a cloud
container that has no npm registry access: no `node_modules`, no Vite. It needs
only `node` (22), `tsc` (any TypeScript 5.x/6.x on PATH, used as a library),
`git` (public GitHub clones) and the preinstalled Playwright + Chromium.

```sh
# pile gate, unattended protocol, freeze tier on
node tools/cloud/run-bench.mjs gate --query "auto=1&freeze=1" --timeout 1800

# boot smoke: does it boot, does a checked step come back clean?
node tools/cloud/run-bench.mjs gate --report none --eval "__gate.stepChecked(60)"

# earth bench smoke, with its debug hook
node tools/cloud/run-bench.mjs earth --eval "__earth.extents.stats" --hold 20

# just serve (open the URL from another tool)
node tools/cloud/run-bench.mjs gate --serve
```

`node tools/cloud/run-bench.mjs --help` lists every option.

## What it does

1. **Dependencies** (`deps.mjs`), into a cache dir outside the repo
   (`--cache`, else `$BODYCOUNT_CLOUD_CACHE`, else `$TMPDIR/bodycount-cloud`):
   - `ext/three-r187`: sparse `git clone` of mrdoob/three.js at tag `r187`
     (`build/` + `examples/jsm/`), matching `three ^0.187.0`.
   - `ext/avbd-030`: sbobyn/three-avbd at `9b9c27b` (0.3.0).
   - `build/avbd-030`: its `tsconfig.lib.json` emitted with `tsc --noCheck`
     (the type packages it names need npm; the emit does not).
   Anything already present is reused, so a cache can be prepared by hand.
2. **Server** (`server.mjs`), a no-npm stand-in for `vite`:
   - `.ts` is transpiled per request with the TypeScript API
     (`transpileModule`: ES2022, ESM kept, `verbatimModuleSyntax`, no type check);
   - relative imports are resolved on disk (extensionless, `.js`→`.ts`, `index.ts`)
     and rewritten to the real file, so `./solver` and `./solver.ts` stay one
     module instance;
   - bare specifiers go through an import map injected into the served HTML:
     `three`, `three/webgpu`, `three/tsl`, `three/addons/*`, `three-avbd`,
     `three-avbd/advanced` (the same files their `package.json` exports name);
   - Vite-isms: `?raw` → module exporting the text, `?url` → module exporting the
     URL, `.json` imports → module exporting the JSON.
   - every transpiled module is mirrored under `<out>/build/` for inspection.
3. **Browser**: Playwright Chromium, headless, `deviceScaleFactor` 1, with
   `--enable-unsafe-webgpu --enable-features=Vulkan --use-vulkan=swiftshader
   --use-webgpu-adapter=swiftshader --use-angle=swiftshader --enable-unsafe-swiftshader
   --disable-gpu-watchdog`. The page is opened at `http://127.0.0.1:<port>/…`
   (a secure context; WebGPU is absent on `about:blank`). An init script wraps
   `GPUAdapter.requestDevice` so device loss and uncaptured WebGPU errors always
   reach the console and `result.gpu`.
4. **Run**: wait for the bench's ready global (`__gate`, `__earth`) or its boot
   error global; await each `--eval` in order; screenshot `boot.png`; poll the
   report global (`__gateReport` for the gate) until `.done`, printing
   `--progress` every 60 s; run `--after` expressions; screenshot `final.png`.
5. **Output** (`--out`, default `<cache>/runs/<bench>-<stamp>/`):
   `result.json` (adapter, boot error, evals, report, page errors, console
   errors, failed requests, device loss, patches, outcome), `console.log`
   (every page console line, timestamped), `browser.log` (browser stderr),
   `boot.png`, `final.png`, `build/` (the served JS).
   Exit code: 0 ok, 1 boot failure / page error / device lost, 2 timeout, 3 harness error.

## Shrinking a bench for SwiftShader

SwiftShader is a CPU rasterizer: the 500-ragdoll gate costs about 1.2–2 s per
step on 4 cores, so a full autorun would take hours. Do not edit the bench;
patch the served copy:

```sh
node tools/cloud/run-bench.mjs gate --query auto=1 --viewport 320x180 --shot-viewport 960x540 \
  --patch "src/dev/gate/main.ts::const GATE_RAGDOLLS = 500;::const GATE_RAGDOLLS = 100;" \
  --patch "src/dev/gate/main.ts::const COMPRESSION_RAGDOLLS = 100;::const COMPRESSION_RAGDOLLS = 20;"
```

A patch is `file::find::replace`, must match exactly once, is logged, and is
recorded in `result.json`. A smaller pile changes what the verdicts mean (pile
height, plateau timing), so report patched runs as such.

## Reading the numbers

- Absolute ms are SwiftShader CPU ms: **not comparable to any GPU**. Compare
  runs made under the same conditions only (freeze on vs off, same patch, same
  viewport, nothing else running on the machine).
- The page keeps rendering every animation frame (ink pipeline included) while
  the autorun steps, and the gate's `msPerStep` waits on the whole queue, so it
  includes some render work. A smaller `--viewport` lowers that share.
- `__gate.timedSteps(n)` after `__gate.pause(true)` gives a quick ms/step probe.

## Pitfalls found

- Without `--use-angle=swiftshader` the compositor cannot back a WebGPU canvas
  (`Could not find SharedImageBackingFactory … WebgpuSwapChainTexture`) and the
  first present loses the device (`A valid external Instance reference no longer
  exists`). Compute-only pages work without it, which hides the problem.
- The gate sets `__gateBootError` after `__gate` exists (once the first step's
  error scope pops), so the harness reads it again 2 s after boot and at the end.

## First results (2026-11-03, SwiftShader, 4 vCPU; CPU ms, not GPU ms)

- Gate boot (500 ragdolls, unpatched): no `__gateBootError`, `__gate.stepChecked(60)`
  returned `null`, no uncaptured errors, no device loss. Paused `timedSteps`:
  ~1.2–1.4 s/step at 500 ragdolls, ~0.27 s/step at 100 (both while raining).
- Gate `?auto=1`, patched to 100 ragdolls + 20-ragdoll compression wave,
  `--viewport 320x180`: settle PASS (t=22.5), poke PASS, compression FAIL
  (maxSpeed 1.48 > 1; 66.5% of the settled pile set moving). 722 s wall.
- Same with `&freeze=1`: settle PASS (t=11.5), poke PASS, compression PASS
  (all 120 ragdolls frozen; the gate notes frozen bodies do not compress yet).
  294 s wall. msPerStep at t=10: 258 (off, 0 frozen) vs 94 (on, 98 frozen);
  compressing: 375–459 (off) vs 80–151 (on); 80 ms is the floor with
  everything frozen (render + fixed dispatch cost on SwiftShader).
- Earth bench: boots clean, `__earth` present, `extents.stats` =
  `{extents: 60, lines: 60, points: 8761, segments: {coarse: 29606, fine: 29606}}`.
