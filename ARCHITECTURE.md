# BODYCOUNT — Architecture

Repo layout. Every directory has a single responsibility; cross-cutting code does not exist. If something does not fit, the boundaries are wrong — fix the boundaries before adding the code.

## Top level

- `src/` — application code (TypeScript, GLSL/WGSL/TSL).
- `tools/` — build-time scripts, perf harnesses, data linters. Never imported by the app.
- `tasks/` — `todo.md` (live plan), `lessons.md` (corrections we will not repeat), `decisions.md` (load-bearing technical choices and the *why*).
- `BODYCOUNT-*.md` — source documents. Canonical for the project's data and disposition; the data parser in `src/data/` reads them as ground truth.

## `src/` modules

### `boot/`
WebGPU capability detection and the pre-render handshake. Anything that runs before a scene mounts. No rendering, no physics — just enough to decide whether the rest of the app can run, and to surface a clear message when it cannot.

### `scenes/`
Top-level scene controllers (`reaper`, `earth`, `ground`, `orbital`). Each scene owns its own asset roster, lifecycle, and transition contract. Scenes do not reach into each other's state; transitions go through a single scene-graph orchestrator.

### `render/`
TSL toon node, depth+normal post-process outline, palette texture system, perf HUD, and any other render-pipeline primitive. The cel pipeline is here. Inverted hull is **not** here — it is wrong for our pile (see `BODYCOUNT-technical-deep-dive.md` §4.3).

### `physics/`
Two physics worlds live here:
- `physics/rapier/` — CPU rigid bodies for tombstones, environment, hero ragdoll in flight, camera collider.
- `physics/avbd/` — WebGPU compute solver for the pile and any settled bodies. `solver.ts` (`PileSolver`, `requestSolverDevice`) is the **only** entry point; nothing outside `physics/avbd/` imports `upstream/`. `upstream/` is the vendored `jure/webphysics` @ `96b043c` (MIT, see its `LICENSE.md`), conformed to our strict TS and owned by us (D-017). The renderer must be built on the device from `requestSolverDevice()` (needs 10 storage buffers/stage). WebGPU-only by construction: the broad phase drives the raw `GPUDevice`, so it cannot run under three's WebGL2 fallback.
- Promotion logic between the two worlds lives in `physics/promotion.ts`.

### `camera/`
Reversed-Z depth + camera-relative floating-origin controller (D-015). The orbital→ground transition is here. Eased Bezier paths in (lat, lon, alt, look-at), not linear lerps.

### `data/`
Markdown table parser, typed `EventRecord` types, GPS → ECEF conversion, taxonomy/timeline loaders. The parsed corpus is read-only at runtime; mutation belongs in the source `.md` files.

### `audio/`
Raw Web Audio bus topology (PannerNode, HRTF), impact-bed scaling logic. No Howler (D-016). No drums. No rhythmic cues.

### `assets/`
Compressed runtime assets only: glTF + Draco + KTX2/Basis + meshopt outputs, palette PNGs, foley OGG/MP3. Blender source (`.blend`) lives outside the repo (per `.gitignore`).

### `ui/`
DOM overlay only — timeline scrubber, metadata cards, accessibility surfaces. The 3D scene never reaches into the DOM and the DOM never reaches into the scene; they communicate through a single event bus.

### `dev/`
Development-only pages (e.g. `dev/gate/`, the pile-physics regression harness). Served by `vite dev` at `/src/dev/<name>/index.html`; never an input to the production build (only the root `index.html` is). Held to the same strict typecheck and lint as app code.

### `styles/`
Pre-Reaper boot CSS only. Once the Reaper scene mounts, the canvas owns the visual layer.

## `tools/`

- `tools/data/` — taxonomy/timeline linters, CSV exporters for sanity checks.
- `tools/perf/` — frame-time captures, AVBD reference comparators, tile streaming traces.
- `tools/assets/` — Blender → glTF batch pipelines.

These run via `node` directly or as Vite plugins. They are never imported by `src/`.
