# BODYCOUNT — Build Plan

**Version:** 0.3. Re-planned 2026-09-23 after a 15-week gap and a live SOA survey (`tasks/soa-2026-09-23.md`). v0.2 is in git at `ed87f5b`.
**Governing docs:** `README-First.md`, `BODYCOUNT-design-spec.md`, `BODYCOUNT-style_bible.md`, `BODYCOUNT-technical-deep-dive.md`, the taxonomy and timeline docs, and `tasks/decisions.md` D-001…D-018.

---

## Disposition (unchanged)

- Doctoral-thesis-level work. Efficiency under total rigor. No padding, no shortcuts.
- The pile is the project. Levity is failure. Photorealism is prohibited (D-013).
- The no-80% law governs what **ships**. Gray-box M1 scaffolding is expected.
- Greenlight means style bible §14 average ≥ 4.3, with no sub-4 in silhouette, impact or sincerity.
- The full corpus is mandatory eventually (D-010). Phase 1 = 3 events.
- **Commit at every green checkpoint.** Admin budget ~15% (SANITY.md).

---

## Where things stand (2026-09-23)

- **Phase 0 is done.** Validate, typecheck, lint and build are green. Dependencies are current: three **r186**, rapier **0.20**, vite 8.3, eslint 10.11, 3d-tiles-renderer 0.5.3. Howler was removed (D-016). TypeScript is held at 6.0.3 (see watchlist).
- **The M0 gate is decided: AVBD viable** (D-014). The gate spike is preserved as a patch series in `tools/perf/m0-gate-spike/`, proven to apply cleanly. 1.E.10 (the human watch) is folded into M1.1c by D-021.
- **Cleanup 2026-09-23:**
  - Fixed local lint, which had been broken since June by the vendor clone.
  - Dropped 290 MB of demo video from the clone via sparse checkout.
  - The clone stays disposable until M1.0 vendors the solver.

### What the SOA survey changed

1. **The physics fork is ours alone.** Upstream has been dormant for 5 months. Nothing else offers WebGPU + joints + sleep. Upstream **deliberately removed** a working GPU sleep stage in April, and it is recoverable. → D-017: island sleep, built from that stage.
2. **The r184 toon shading was buggy** (the terminator band moved with the camera). r186 fixes it. Three's stock outline options are all unusable for us. → D-018: custom ink node with an **ID buffer**. The ID buffer is what draws lines between overlapping same-material bodies, the typical case inside a pile.
3. **Log depth costs early-Z** (~50% fps loss reported). → D-015: reversed-Z + camera-relative floating origin.
4. **Audience research raised the stakes on the core premise.** See "Needs your call" below.
5. **Accessibility is the open lane.** Bruno's folio scored 6.6/10 on accessibility at Awwwards. We plan to beat the floor there on purpose.

---

## Design rulings (2026-09-23)

- **Q1 accepted.** Keep 1:1 bodies, framed as scale comprehension. Every site opens with **one identifiable life**, kept apart from the count, and the user can zoom between person and pile. This adds per-event individual sourcing to the Phase 2 journalism layer. Design spec §4 updated.
- **Q2 ruled "both — slightly unreal"** (D-019). Full weight, plus uncanny over-flexible joints: "a visceral play on how flexible the morals were that led there." It needs **joint cone/twist limits set past anatomical range**. Upstream has spherical (unlimited) joints only, so this is new M1.1 work.
- **Q3 accepted.** Source cards with low–high ranges, a methodology page, a corrections log, a short non-blocking content note, and persistent pause/exit/"show as number". This is an M2 requirement; the gray-box card is M1.4.

---

## Phase 1 — milestone ladder

### M0 close-out
- [x] ~~**1.E.10**~~ folded into M1.1c (the look pass on the new solver). Was: 30-second silent watch of a settled pile, on your GPU in a visible tab, via the in-repo gate harness (M1.0). Judge it against D-019: heavy, with uncanny flex, never comic.

### M1 — Thin thread (gray-box, end to end)

**M1.0 Foundations.** Do this first; everything else builds on it.
- [x] **Vendor.** Copied the webphysics `96b043c` solver core into `src/physics/avbd/upstream/` (MIT `LICENSE.md` kept):
  - `ecf2487` is the verbatim copy.
  - `e047e67` conforms it to our strict TS: 158 errors → 0. Fixes were WebGPU type declarations, 59 runtime-inert `!` assertions placed by an AST codemod, and dead-code removal.
  - It compiles on **three r186** without any API fixes; none of the r185/r186 renames appear in the solver core.
- [x] **WebGL2 fallback verdict: impossible by construction, not merely failing.** The broad phase (LBVH builder + OneSweep radix sort) drives the raw `GPUDevice`: 36 `createBuffer`, 20 compute pipelines, 15 raw WGSL modules. Under `forceWebGL` no device exists. The fallback stays Jolt-on-CPU (D-017 §4).
- [x] **Wrapper** `src/physics/avbd/solver.ts`:
  - `PileSolver` and `requestSolverDevice` are the only door into `upstream/`; the boundary is enforced (`grep` clean) and documented in ARCHITECTURE.
  - D-014 defaults are baked in.
  - The device now also requests `subgroups`. Without it the LBVH radix sort silently fell back to a slower path, a regression my first port introduced.
- [x] **Gate harness ported** to `src/dev/gate/` instead of `tools/perf/`, so it gets the strict typecheck and lint as well. It serves at `/src/dev/gate/index.html`, with `?auto=1` for unattended runs. Two June harness flaws fixed:
  - The compression wave spawned ~50 m up.
  - The rain → settling transition waited for max speed < 3 m/s. The no-sleep jitter tail never allows that, so the autorun stalled and poke/compression never ran.
- [x] ~~Full-protocol regression run on the vendored build~~ moot: D-021 replaces the fork. `tools/vendor/` goes with M1.1b.

**M1.1 Solver swap + settle layer (D-021, supersedes the island-sleep plan).** The remaining physics risk. Spike numbers are in tasks/weight-research-2026-11-02.md.
- [x] *(old plan, done on the fork, kept for history)* island sleep, D-019 swing/twist limits, damping. Gate run C on 2026-11-02 showed the limit fix holds, but sleep saves no compute.
- [x] Spike: the gate pile on three-avbd (`src/dev/spike-avbd/`). 1 substep, plastic yield 40: 100% settled at t=9.5, 30–36 ms/step on the laptop vs ~400 ms on the fork.
- [x] **a. Swap.** `PileSolver` wraps three-avbd (pinned version; check 0.4.0 from GitHub against npm's 0.3.0). *Pinned to exactly 0.3.0 on 2026-11-03; the 0.4.0 notes are in research §5.* Port the gate harness and its probes (outliers, settle verdict, poke, compression) to it. Draw through BodyMesh or our toon/ink materials with per-ragdoll ink IDs. Strict typecheck + lint stay green.
  - *Done 2026-11-02 (3df7560).* Gate on the laptop: settle PASS (99.7% settled, max 0.34 m/s, pile 5.3 m), poke PASS, compression PASS; 716 of 4800 limb joints bent >30°.
- [x] **b. Retire the fork.** Delete `src/physics/avbd/upstream/` and `tools/vendor/` (415 MB). The patches stay in git history.
  - *Done 2026-11-03.* `upstream/` and the dead `ragdollLimits.ts` (D-019 now rides on plastic joints) removed; eslint ignore and ARCHITECTURE updated. `tools/vendor/` is gitignored, so delete any local clone by hand.
- [ ] **c. Look pass with the user.** Pick the D-019 yield force under ink (start in 15–40). Damping only if the soft end won't settle. This replaces the old 1.E.10 watch: heavy, uncanny bend, never comic.
- [~] **d. Freeze tier.** Settled ragdolls leave the solver as static records (ID, pose, transform) and render instanced. Freeze rule: below speed for T seconds, or past an age cap. The gate measures solver cost flat as the frozen count grows.
  - *Built 2026-11-03 (cloud, no GPU): code + node test done, GPU verdict open.*
    - `src/physics/avbd/freeze.ts`: `FreezeTracker` (whole ragdoll; every part < `speed` and < `spin` for `hold` s, or `ageCap` s since spawn) and `FrozenRecord` (ID + 10 part poses). `npm run physics:freeze` tests it (in CI).
    - `PileSolver.freeze()` pins bodies with `setFixed(true)`. In 0.3.0, fixed bodies drop out of graph colouring, so they leave the iterative solve but still carry the pile. Broadphase still sees them; M1.1e takes them out entirely. **Not** `setEnabled(false)` (0.4): dispatch stays at the slot high-water mark (research §5).
    - Frozen ragdolls still draw through BodyMesh. The separate instanced draw from records waits for M1.1e, when they leave the solver.
    - Gate: `?freeze=1` (opt-in; the default run is unchanged), with `freezeSpeed/Spin/Hold/Age` overrides. Metrics count frozen bodies at speed 0. HUD shows frozen count / active bodies / step ms. `__gate.freezeStats()`. Every autorun snapshot carries `msPerStep` (GPU-complete) and `frozenRagdolls`, so `__gateReport.log` is the cost-vs-frozen curve.
    - Known side effects with freeze on: frozen bodies do not compress (the compression note says so), and poke can only hit active bodies.
  - **Acceptance (user, GPU):** run `?auto=1` and `?auto=1&freeze=1` and compare `__gateReport.log` msPerStep against frozenRagdolls. Pass = ms/step falls as the frozen count rises, and all three verdicts still pass. If ms/step stays flat, the cost is broadphase or contacts, which moves the work to M1.1e.
  - *Run 2026-11-03 (laptop):* all three verdicts PASS, but **ms/step is flat** (34.3 at 470 of 500 frozen vs 35–39 unfrozen). Cause is not broadphase: step cost on this GPU is dispatch latency, independent of body count (research §6). Freeze stays as the entry to the shell.
- [ ] **e. Active shell over frozen core** (needed before the counts exceed the active budget): the heightfield collider, angle-of-repose relaxation and re-promotion on impact (research §2, §4).
  - *Built 2026-11-03 (309d32c, e82d674; cloud, no GPU): the pure layer is node-tested (`npm run physics:shell`, 56 checks, in CI); the gate wiring has not run.*
    - `src/physics/pile/{heightfield,relax,columns}.ts` and `src/physics/avbd/ragdollShape.ts`. `addRagdollAtPoses` re-adds a ragdoll with explicit joint rests, so it keeps its bend. `PileSolver.remove/place`.
    - Gate `?shell=1` (implies freeze): pinned → shelled (out of the solver, drawn instanced from records) → re-promoted on a predicted impact or an over-steep cell. `?slabs=1` debug-draws the colliders; overrides `shellCell/shellExtent/shellCap/shellSlack/repose`. `__gate.shellStats()`.
    - The colliders are 0.4 m fixed slabs, not columns. three-avbd 0.3.0 cannot resize bodies, and its broadphase cell size is set by the largest bodies once more than 64 are oversized.
    - Untuned defaults: 0.4 m cells, 5 cm step, repose 35° over 0.8 m (no three-avbd figure yet), cap 4 per call.
    - Design and open checks: `tasks/shell-design-2026-11-03.md`.
  - **Acceptance (user, GPU):** compare `?auto=1&shell=1` with `?auto=1&freeze=1`. Pass = ms/step tracks the active shell, not the total, all three verdicts still pass, and slabs/re-promotions read as bodies, not steps.
  - *Run 2026-11-03 (laptop): FAIL, two causes (research §6).*
    1. ~~**Cost: three-avbd 0.3.0's colour cap ratchets**~~ *fixed by D-022 (WGSL patch)*: shell gate now 32–40 ms/step, flat, and completes at t=64.
    2. **Churn: the shell does not converge. NEXT.** *Diagnosed 2026-11-03 (research §7): two loops.*
       - **a. False impacts, fixed:** `predictLanding` free-fell every active body. 95% of predicted impacts (2,979 of 3,122) came from bodies with vy ≈ 0, resting on actives or pinned ragdolls the field does not hold. Now only bodies coming down faster than `fallingSpeed` (1 m/s, the settle bound) are ballistic. Promotions by t=11 dropped from 40 to 12.
       - **b. Lift drops: option 1 (cluster promotion) falsified** (research §7, branch `spike/shell-cluster`): clusters percolate, with 442 of 452 above 64. **Needs your call:** A park the shell for Phase 1 (recommended), B exact local core, or C finer raster.
       - Original finding: 35 of 36 re-promotions were lifted ≥ 0.3 m, and 13 by ≥ 1 m. Ragdolls interleave inside 0.4 m cells, so a re-promoted one overlaps its neighbours' slabs and must be raised to clear them. The drop is a real impact, which promotes more, and churn resumes from t≈20 (ejections to 14.7 m/s).
       - Re-promotions never stop: 464 by t=64, 699 cells still queued, lifts up to 3.3 m.
       - Verdicts with the patch: settle FAIL (max 3.89 m/s), poke PASS, compression FAIL (max 6.22 m/s).
       - Untuned: cell size, repose 35°, the impact rule, and lift. Find which trigger dominates (impact vs over-steep) before tuning.
- **Fail path:** fix the fork per research §1 (per-colour active lists, batched submits).

**M1.2 Cel + ink pipeline (D-018).**
- [x] `MeshToonNodeMaterial` 3-band ramp + palette-texture recolor.
- [x] `RenderPipeline` with `mrt()`: color, packed normal, per-body ID.
- [x] Custom TSL ink node over ID ∪ depth ∪ normal, with depth-scaled width.
- [x] Acceptance: an arm through a torso, and two overlapping same-palette bodies, both draw clean ink lines.

**M1.3 Earth core (D-013, D-015).**
- [x] `tools/earth/` bakes Natural Earth 5.1.2 at 10m/50m/110m into binary line/poly buffers; ink lines via `Line2NodeMaterial` or ribbons.
- [x] Toon globe with a land/ocean mask, atmosphere rim shell and hard terminator.
- [x] Reversed-Z + camera-relative floating origin.
- [ ] Orbital↔ground camera. Spike `GlobeControls` from 3d-tiles-renderer 0.5.3 (works on WebGPU) against our own controller. Keep whichever holds precision at both ends. If ours wins, drop the dependency. *Our own controller is built (M1.3f); the `GlobeControls` spike is still open.*
- **M1.3 runtime plan (2026-10-19; pile physics parked at user request).** Built on a dev bench, `src/dev/earth/`, like the gate and ink benches, then promoted to `src/scenes/earth/`.
  - [x] **a. Decoders.** `src/data/earth/bcvl.ts`: BCVL v1 polylines and the 1-bit mask. Hard-fail on bad magic, version, non-monotonic offsets or a size mismatch. Verified against `manifest.json` counts and the 28.8% land figure.
    - *Done 2026-10-19.* `npm run earth:verify` checks manifest counts, the cos-weighted land area and 10 land/ocean probes. It caught two bake bugs, now fixed (`planarEdges`): the Antarctic cap was ocean, and Chukotka's rows mis-filled. The mask now matches the vector area to 0.05% of the sphere.
  - [x] **b. Precision frame (D-015).** `src/camera/frame.ts`: WGS84 geodetic → ECEF in doubles. Camera fixed at the origin; the world group is re-offset by −cameraECEF every frame. Renderer `reversedDepthBuffer: true`.
    - Boundary test: no vertex jitter or depth fighting at 40,000 km, 100 km, 1 km and 10 m altitude.
    - *Done 2026-10-19.* `src/camera/geodesy.ts` (WGS84, nm round-trip), `floatingOrigin.ts`, and a chunked quadsphere in `src/scenes/earth/quadsphere.ts` (384 chunks, local f32 coordinates).
    - `npm run earth:precision` emulates r186's f32 shader modelView. Chunk-local points under the camera jitter 0.047 px at 1 km, against 0.65 px unchunked. A stage-local object at 10 m: 1e-4 px.
    - Finding: r186's `highPrecision` (CPU modelView) cannot serve `InstancedMesh`, so floating origin plus chunking is the only path for the piles.
    - The globe is not a 10 m surface: its chord sag is 80 m. Ground stages carry their own local origin (M1.5).
  - [x] **c. Toon globe.** WGS84 ellipsoid mesh with the toon ramp. The mask is unpacked to an R8 texture → land/ocean palette from the style bible. Hard terminator from a sun direction. Globe gets its own ink ID, so the limb inks through the D-018 pass.
    - *Done 2026-10-19.* `src/scenes/earth/globe.ts` plus the bench at `/src/dev/earth/`. Geography and orientation were checked visually (India, north up). It draws in 385 draws / 786k tris; nothing is culled beyond the horizon yet.
    - The binary mask stair-stepped at regional zoom (20 km texels). The fill now reads a **coast SDF** baked from the vector coast (4096×2048 R8, 569 KB gzipped). Measured against the true 50m coast it is 0.07 texel at the median and 0.33 at p95 (≈0.7 / 3.3 km).
    - Known: the limb ink is black on near-black space, so it is invisible until the atmosphere rim (e) gives it something to separate.
  - [x] **d. Ink lines.** Coastlines and borders as `Line2NodeMaterial` screen-width lines (present in r186), lifted geometrically above the surface: no `polygonOffset` until r187 (#34606). Swap 110m → 50m by altitude, with no pop.
    - *Done 2026-10-19.* `src/scenes/earth/lines.ts`: lines on the true surface, subdivided to ≤ 5 m chord sag, and chunk-local. 50m uses 384 local origins; 110m (above 8,000 km) uses 6. Orbit costs 397 draws.
    - Lines render as the ink pipeline's `overlay`, composited with a depth tolerance plus a depth-gradient slack. A geometric lift was tried first and showed as parallax at grazing views.
    - **Two latent M1.2 ink bugs, found here and fixed in `render/ink.ts`:**
      - TSL `cameraNear`/`cameraFar` bind to the composite's quad camera, so the depth term was dead (distance ≡ 0) in every bench and gate run.
      - The depth test was a first difference, which fires on grazing ground. It is now a second difference of inverse depth, weighted by step asymmetry.
      - A/B on the ink bench: identical same-ID edge counts and 0 false ink on ground or sphere. The depth term is live for the pile from now on, so 1.E.10 will see it.
    - Known: the 50m coast is coarse below ~50 km altitude. The SDF residual (≤3 km) shows at grazing 1 km views; event-space stages (10m data) own that range.
  - [x] **e. Atmosphere rim.** A flat stylized band shell (fresnel step, palette colour), not scattering. Graphic-dark space, no photo stars (§16).
    - *Done 2026-10-19.* `src/scenes/earth/atmosphere.ts` is an analytic background node with no shell mesh. A ray that misses the planet by less than 223 km (3.5% R) is rim: two hard bands, day or night judged at the graze point. Below the rim height it becomes the sky, fading in from 223 km to 134 km. Space is flat 0x07080c.
    - Fix: the globe ramp is now 4 texels, so its terminator sits at N·L = 0. Three texels had put it at N·L = −1/3, which disagreed with the rim.
  - [x] **f. Minimal orbit controller** so the bench is navigable. Plus horizon culling (globe chunks and 50m line buckets). The `GlobeControls` spike stays the separate item below.
  - **Acceptance:**
    - `/src/dev/earth/` renders an inked toon Earth that passes §16, with no photoreal layer.
    - 50m coasts are crisp at regional zoom, with b's four altitudes clean.
    - fps and draw calls are recorded on the perf HUD.
    - *Status 2026-10-19:* typecheck, lint, `earth:verify` and `earth:precision` all green. Draws/tris measured per view with horizon culling, pixel-identical to unculled:

      | View | Draws | Tris |
      |---|---|---|
      | Orbit 20,000 km | 189 | 592k |
      | Swap edge 7,900 km | 274 | 547k |
      | Limb 2,000 km | 41 | 79k |
      | Regional 1,500 km | 18 | 30k |
      | 50 km | 10 | 17k |
      | 1 km | 6 | 10k |

    - **Open:** fps / p95 need a visible tab. The bench HUD shows ms avg/p95, and hidden panes throttle. The §16 look also needs your eye (the user's).
    - Strict typecheck and lint stay green.

**M1.4 Tombstones + source cards.**
- [x] GPS → ECEF placement.
- [x] Instanced tombstones with pulse rate encoding magnitude.
- [x] DC clustering stub.
- [x] Click → a **gray-box source card**: count, range, sources, from the parsed corpus. It is built now so that citation is structural, not bolted on later.
- **M1.4 sub-plan (2026-10-19, after the user approved the globe).** Built on the earth bench.
  - [x] **a. Placement.** `src/scenes/earth/markers.ts`:
    - Primaries go at `event.gps`, accomplices at their own GPS. Instances are written **relative to the eye** in doubles each frame, so the whole set is one draw and exact at any altitude.
    - A node test round-trips placement to under 1 cm.
  - [x] **b. Tombstones.** A gray-box rounded-top slab in the toon + hero-ink grammar. Screen-constant size, with a floor in world size, so they read from orbit.
    - Accomplices get their own shapes: state = a column, corp = a branded slab (logo is M2), harm = a low marker.
    - **Accomplices are always drawn (D-011/D-012, non-disablable).** Each is tied to its primary by a faint great-circle arc through the lines.ts machinery.
  - [x] **c. Pulse.** Rate ∝ log10(mid, else high, else low): about 0.25 Hz at 10, up to about 1.5 Hz at 400M. Accomplices pulse with their primary. No size encoding; the card carries the number.
  - [x] **d. Clustering stub (D-012).** Co-located primaries (the Capitol's 23) are fanned on a deterministic spiral so each stays reachable at ground. A screen-space cluster count shows when they overlap at orbit.
  - [x] **e. Source card.** Click (CPU screen-space pick in doubles) opens a gray-box HTML card showing:
    - name, mid and low–high range, years, category, location kind;
    - accomplices, with kind;
    - source slugs and notes.
    - Selecting a primary lights all its accomplices and arcs.
  - **Out of scope here:** polygon/polyline harm extents (51 polygons + 9 polylines) are rendered later; the primary point stands in. Logos are M2.
  - **Acceptance:**
    - All 103 events and every accomplice are placed. Bhopal's tombstone projects onto Bhopal.
    - The DC cluster is navigable; clicking opens the right card with all accomplices lit.
    - No marker jitter from orbit down to 1 km.
    - Draw calls stay flat.
  - *Done 2026-10-19.* The modules are `placement.ts`, `markers.ts`, `lines.ts` (now `createLineLayer`) and `ui/sourceCard.ts`. `npm run earth:markers` checks:
    - 103 primaries and 284 accomplices, each with its arc;
    - placement round-trip < 1 mm;
    - minimum gap 121 m (fanning is global and sequential; per-group spirals collided);
    - largest primary shift 364 m.
  - Verified in captures:
    - The Bhopal click opens the right card with its arcs lit.
    - The Capitol cluster reads "23" at orbit and is a navigable field of stones at 120 m.
    - Orbit costs +6 draws.
    - Instances are eye-relative in doubles, so there is no f32 path to jitter.
  - **D-020 (the user's ruling):** the 14 events with no count in the corpus **quiver** rather than pulse, because unknown is not small. Their card says "Count not established in the sources". They include the Gaza blockade, the Xinjiang camps and PFAS.
  - Fixes found on the way:
    - Accomplices below ~22 px were all ink, so the forms got broader, the minimums larger and the ink 1.0 px.
    - Night-side stones need their own ramp floor.
    - A sub-pixel arc width rasterized into dashes.
    - Stones lean 0.7 toward a steep camera, so an upright slab doesn't read as a bar from orbit.
  - **Open:**
    - ~~Lighting accomplices on *approach* (D-011 wording)~~ *done 2026-11-03*: `approachedEvent()` in `placement.ts` (enter at 250 km, exit at 350 km). The bench lights the clicked event, else the approached one, and opens no card on approach. Tested in `earth:markers`. **The radii need your eye.**
    - ~~Polygon/polyline extents~~ *built 2026-11-03 (5dc2663, unverified in a browser)*: `src/scenes/earth/extents.ts` (pure; `npm run earth:extents`, in CI) and `extentLayer.ts`. 51 polygons and 9 polylines are drawn as ink outlines, faint always and bright with the lit (clicked or approached) event. Polygon edges follow lon/lat (they are boxes), polylines follow great circles, and antimeridian crossings are resolved by the `gps` centroid. Debug hook `__earth.extents`. `LineLayer.dispose()` also fixes the old lit-arc geometry leak. **Needs your eye:** faint vs lit colours, orbit clutter from the big boxes (WWII, Mongol conquests), draw cost at regional zoom. Outlines only, no fill.
    - **Corpus findings (editorial, not fixed):** all 51 polygons are listed clockwise but the schema says CCW (fix one or the other). `atlantic-slave-trade`'s 4-vertex polyline reads as one route Gold Coast → Loango → Caribbean → Brazil, which is probably two origins and two destinations. `gps` is off the polyline midpoint for `us-transcontinental-railroad` (108 km) and `cancer-alley` (51 km). `wwii` has a 200°-wide edge (read as written). 5 event pairs share identical extents (neom, congo-free-state/second-congo-war, gaza, yemen, european-heat).
    - Logos (M2).
    - `GlobeControls` spike (M1.3); it needs your hands on it.

**M1.5 Witness skeleton.**
- *Logic layer built 2026-11-03 (518ce48, node-tested, unverified in engines):* `src/scenes/witness/{stage,emission,ballistic,rng}.ts` + `src/physics/promotion.ts`; `npm run witness:test` (53 checks, Bhopal end to end, in CI).
  - Stage: local ENU frame at the event GPS, round-trip < 1e-6 mm.
  - Emission: count = mid/high/low. 1:1 up to 500 bodies, then 1 body = k deaths, summing exactly. **Bhopal = 489 bodies at 1 body = 41 deaths; the card must say so.** Body 0 is the identifiable life (Q1), flagged `unsourced`. The 14 uncounted events produce no bodies (D-020). Pacing follows the timeline shape: 8 s opener + 120 s, a 50/50 calendar/death-time blend.
  - Ballistic: launch ring 15–27 m from a 20° repose cone; launch ≤ 20 m/s (5% of Rapier's 400 u/s cap). The binding limit is the pile impact speed (20 m/s per 1/60 s step, **unverified**: needs a bombardment probe in the gate).
  - Promotion: queued → flight → promoted. Hero cap 32, pile budget 500. Handoff happens just before the pile surface (≥ 2.6 m), since Rapier cannot see the pile.
  - **9 open questions for you** in `tasks/witness-design-2026-11-03.md`, including a **Bhopal data conflict**: the interpolated timeline sums to 47,850 vs the taxonomy mid of 20,000.
- *Bench built 2026-11-03 (01fcf54; unverified on GPU):* `/src/dev/witness/index.html`; `?auto=1` → `__witnessReport`.
  - Rapier 0.20 heroes (`physics/rapier/heroWorld.ts`, the only Rapier import; ground-only collision groups) fly the 489-body Bhopal plan through the promotion ledger.
  - Handoff to the pile as posed ragdolls (`physics/rapier/handoff.ts`): each part keeps its own velocity and spin. The trigger surface is max(cone, real-pile height grid). Freeze tier on by default.
  - HUD "1 body = 41 deaths"; eye-height camera 48 m south.
  - `witness:test` now 116 checks. The layout is checked against `avbd/ragdollShape.ts`, the canonical table since M1.1e.
  - *Full `?auto=1` run 2026-11-03 (laptop, with D-022):* 272 s wall for 135 s sim.
    - Bodies: 489 of 489 promoted and frozen, all `near-pile` handoffs.
    - Cost: pile step 32.8 ms average (60.8 max); Rapier 0.8 ms average (2.4 max).
    - Handoff: max impact 18.98 m/s (under the 20 m/s bound), pose turn 0.02°, anchor gap 0.2 mm, peak in flight 25.
    - **Two findings:**
      - **min clearance −5.06 m:** at least one trunk was handed off 5 m *below* the trigger surface (maybe the height grid jumping above a body already in flight; undiagnosed).
      - **max resident speed 11.82 m/s:** bombardment kicks settled bodies hard. Pile max speed is 23.6 m/s.
    - Final state: everything frozen at rest.
  - **Needs you (GPU):** an `?auto=1` run. Record handoff max impact / pose turn / anchor gap, pile `maxResidentSpeed` (the 20 m/s bombardment probe), step ms and Rapier ms. Then look at flight → landing under ink.
  - Open:
    - Q8, the flight pose as plastic rest. `PileSolver.JointDesc.rest` now exists (M1.1e), so `addPosedRagdoll` could pass `restBetween` once you rule.
    - Fold `ragdollLayout.ts`'s masses into `ragdollShape.ts`.
  - ~~Next: Rapier hero world + Bhopal ground scene + handoff, in a bench.~~ done below.
- [ ] Ground scene at Bhopal.
- [ ] Ballistic emission with Rapier 0.20 heroes (check launch speeds against the 400 u/s per-substep cap).
- [ ] Promotion to AVBD on pile contact; island sleep settles the heap.

**M1.6 Ring minimum.**
- *Math + layer built 2026-11-03 (e506b6f; `npm run ring:test`, 59 checks, in CI; render module and bench never run).*
  - `src/scenes/ring/{orbit,ring,legend,ringLayer}.ts`. The bench at `/src/dev/ring/index.html` takes `?ring=equator`, `?schedule=1` and `?visited=k`, with `window.__ring`.
  - Ring at 500 km (period 94.62 min), 25,421,529 slots per lap at 1.7 m. The default plane passes over the first site (23.1° for Bhopal).
  - **1:1 forever:** death i owns slot i. Bhopal is 34 km (0.08% of a lap); the counted corpus is 1.82 B deaths, 71 laps stacked as braided tubes 14 m apart.
  - The kinematic transfer is continuous at hand-off. 7 braided strands move with co-moving shepherding fields; fixed fields shook bodies at hundreds of m/s², which a test now guards.
  - Draw unit: 1 figure = 10ⁿ deaths, nested, ≥12 px. Unknown counts add no slots and are listed by name (D-020).
  - **11 open questions for you** in `tasks/ring-design-2026-11-03.md`: ring plane, the honest 34 km fleck after one event, the 166 km-tall figures needed at orbit, lap layout, phasing, colour, double counting.
- [ ] Transfer to instanced orbital ring, log-compressed legend; zoom-out shows it.

- *M1 thread built 2026-11-03 (44d97a3; unverified on GPU).* `index.html` runs the journey orbit → approach → descend → ground (Play) → witness → aftermath → transfer → ascend → orbit (`src/app/`). `npm run app:test` (journey 109 checks, camera 83).
  - Orbital↔ground camera: our controller + `camera/descent.ts`. Eased, log-altitude, reversible anchor flights; never below ground; f32-safe from 20,000 km to 1.7 m.
  - Scene modules are extracted from the benches (`scenes/witness/witnessScene.ts`, `scenes/earth/earthScene.ts`); the benches are unchanged. The ring gets the event's dead 1:1, with a 64-figure transfer.
  - Uncounted events (D-020): card + quiver + note only, no witness (witness-design Q4 option a, **provisional wording**). Still/number mode: camera cuts, no simulation.
  - Unattended run: `/?event=bhopal-1984&auto=1&perf=1&pump=1` → `window.__appReport` holds the M1 exit numbers.
  - **The thread runs end to end (2026-11-10, cloud-bench run 3: GitHub runner, SwiftShader CPU, `cap=30`, 47 min wall).** Not the M1 exit: that needs 500 bodies and perf numbers on a real GPU.
    - Outcome `ok`: no page, console or GPU errors. Phases in order: approach → descend → ground → witness → aftermath → transfer → ascend → orbit. 10,570 frames; camera 20,000 km → 1.70 m → 20,000 km.
    - Witness: 30/30 released, promoted (all `near-pile`) and frozen; 20,000 deaths landed; **1 body = 690 deaths** at this cap. Witness complete at sim t=160 s.
    - Handoff (Rapier → pile): max impact 18.7 m/s, min clearance 2.66 m, pose turn 0.01°, anchor gap 0.1 mm, so no pop at handoff.
    - Pile: residents peaked at 4.33 m/s under bombardment (the 20 m/s impact-ceiling probe, at 30 bodies only); final max speed 0.
    - Ring: Bhopal committed 1:1, 20,000 slots, 64 flights; headline "0.08% of one full ring, 34 km head to toe".
    - Timings are SwiftShader, not GPU: pile step 0.41 ms avg (10.5 max), Rapier 0.11 ms avg; frames 167–270 ms at ground, ~0.9–1.2 s at orbit (1.2M tris, up to 468 draws).
    - Screenshots (boot, final) are in the run's `bench-out` artifact: https://github.com/phenonaeon/BODYCOUNT/actions/runs/42790108270 (14-day retention). **Nobody has looked at the frames yet.**
    - Earlier: run 2 (2026-11-03) reached the witness and hit its 40 min budget; it was mislabelled device-lost (the capability probe destroys its own device; harness fixed).
  - **First GPU check:** does the pile draw in the right place (three-avbd `BodyMesh` under a transformed parent)?
  - **16 open questions** in `tasks/m1-thread-2026-11-03.md`. Among them: camera timings; whether "visited" adds to the ring; the ×60 ring time; a night-lit stage (Bhopal was at night); the stage pop at 30 km; the Play affordance.
- [ ] **M1 exit:** one unbroken Bhopal run, from orbital to tombstone to ground to pile to ring to orbital. 500 bodies, perf HUD numbers recorded, committed and tagged `m1-thread`.

### Cloud harness (2026-11-03): benches run headless on SwiftShader WebGPU
- `node tools/cloud/run-bench.mjs <bench> --query "..." [--cache <dir>]`. Docs, flags and outputs (result.json, console.log, final.png) in `tasks/cloud-harness.md`.
  - Needs Chromium flags `--use-angle=swiftshader --enable-unsafe-swiftshader`, or the device is lost on the first canvas draw.
  - CPU-only (4 cores): absolute ms are not GPU numbers, only relative ones mean anything. At 500 ragdolls the gate runs ~1.2–2 s/step, so cloud runs use the gate's new `?ragdolls=`/`?wave=` (also `?render=0`, `__gateBooted`, a snapshot on every phase change).
- **Pages that import Rapier** (witness bench, the app) can't be served here (no npm). For those, `.github/workflows/cloud-bench.yml` runs the same harness on a GitHub runner against `vite`. Trigger it by editing and pushing `tools/cloud/ci-request.json` (`{bench, query, timeout}`); results go in the run log summary and the `bench-out` artifact. `run-bench.mjs --url` points the harness at any running server.
- **Shell (M1.1e) first run, 40 + 10 ragdolls, `?shell=1&render=0`:**
  - settle PASS; all 40 shelled (out of the solver, drawn from records); ms/step 139–153 → 41 (SwiftShader).
  - The wave re-promoted 34 ragdolls (max lift 1.16 m), then re-shelled 50; compression PASS (trivially: shelled bodies don't compress). No errors.
  - Found and fixed a hang: with nothing active, the poke never resolved; it now records SKIPPED.
- **Ring bench smoke** (`?visited=10`): boots clean. Legend: 317,819 deaths = 1.3% of a ring; at orbit 1 figure = 1 M deaths, so the ring is one figure (honest, and nearly invisible: ring Q2).
- **First cloud results (100 + 20 ragdolls, not the 500 + 100 verdicts):**
  - Freeze off: settle PASS at t=22.5, poke PASS, **compression FAIL** (maxSpeed 1.48 > 1). Recheck at full size on a GPU.
  - Freeze on: all PASS, but compression is trivial (frozen bodies don't compress).
  - Cost: ms/step 258–286 unfrozen vs a floor of ~80 with everything frozen (SwiftShader), so freezing does cut cost.
  - Earth bench boots clean: 204 draws, 1.2M tris, 60 extents. At 960×540 from orbit the screen-constant stones crowd Asia; **look question for you**.

### Corpus audit (2026-11-03): editorial decisions needed before M2 journalism
- `npm run data:audit` (in CI; fails only on hard violations; 101 warnings today). Full report with row numbers and **28 numbered decisions**: `tasks/corpus-audit-2026-11-03.md`.
- **Headline claims don't match the rows:**
  - 2024 rows sum to 27.9M/yr (19.6–36.1M), not the README's "36–48M".
  - Era-table rows are off by >10% for 1600, 1800 and 1960–2024 (1960: 22.7M vs a printed 8–12M).
  - "Exceeded WWII's average by ~1980" holds only from 1988–90 under the renderer's interpolation.
  - Timeline note 4 is contradicted (2000 = 20.1M > WWII's worst year).
- **Rows vs taxonomy mid:** 23 of 68 events miss by >20%. Worst: indigenous-americas ×4.0, Bhopal ×2.39, opioids ×2.29, Armenian genocide ×2.13, pesticides ×0.44, iatrogenic ×0.52.
- **Double counting:** the ring/totals sum 1.82B with no dedup.
  - british-india famines are counted twice (60M + 36.95M named).
  - yemen-blockade ≡ yemen-war.
  - wwii × sino-japanese war / hunger plan; heat waves × air pollution (§14 says folded in).
- **Other:** polygons clockwise vs schema CCW; 3 polylines far shorter than their routes; 4 events without accomplices; parser warnings the docs promise don't exist.

### M2 — To standard (nothing ships below this)
- [ ] Hero body model: ~2k tris, ~18 bones, palette zones. Replaces box proxies.
  - *First draft 2026-11-11 (8b936c3; on its own bench, **not swapped into the pile, witness or app**; seen only on SwiftShader, in still poses).*
    - `src/render/body/{bodyGeometry,bodyVariation,bodyPose,bodyMaterial,bodyMesh}.ts`; bench `/src/dev/body/` (`window.__body`); `npm run body:test` (53 checks, in CI).
    - Procedural mesh of 1,790–2,302 tris across 16 variants. Zones: skin / top / bottom / hair / dark. Each vertex is skinned to the 10 physics parts; blended vertices turn about the joint, so elbows and knees stay round at D-019 angles. A seed sets variant, height ±10% and palette. Instanced, one ink ID per person.
    - The pose buffer is laid out as three-avbd 0.3.0's body record so the solver buffer can drive it zero-copy. **That path has never run.**
    - The agent's own §14 score is ~2.75 (not a greenlight; you are the judge): blockier than the bible, mitten hands, no damage states, one stiff standing pose.
    - **Blocks integration (your rulings):**
      - The ragdoll is 3.02 m tall against the bible's 1.7 m anchor.
      - Height variation needs a scale in `ragdollShape.ts`.
      - Physics arms are short and the shoulders wide.
      - Every variant is an adult.
      - The faces (closed eyes, brows, mouth as dark marks) were added because the bible forbids mannequins.
      - All 14 questions are in `tasks/hero-body-2026-11-03.md`.
    - **Two `ink.ts` findings:** a line takes the colour of the pixel it lands on, so hero outlines get a grey halo against pile ink; and there is a single line width, where the bible wants contour heavier than internal lines.
- [ ] §14 rubric scoring on bodies, globe and ground.
- [ ] Regional terrain: GMTED2010 7.5″ (public domain), contour-stepped. Event-space scenes for the 3 events.
- [ ] Reaper intro + Reaper Eye Counter, including **full shader warm-up** during the intro.
- [ ] Impact-frame grammar, pacing from timeline data, aftermath silence.
- [ ] Web Audio bus (D-016): impact layers, impact-bed collapse, ring sub-bass. No drums.
  - *Built 2026-11-03 (7599bb7; `npm run audio:test` 61 checks in CI; `npm run audio:browser` 26 offline-render checks in headless Chromium, local only; **never listened to**):* `src/audio/{index,bus,voices,impact,ring,ambience,dsp,param}.ts`.
    - Procedural, noise-only body impacts (no tones, no samples) through 16 HRTF voices. Above the cap, only impacts 6 dB over the stream mean keep a voice; the rest fold into a rate-tracking impact bed.
    - Ring sub-bass on a log scale of visited deaths (−42 → −14 dB, 34 → 27 Hz).
    - Aftermath: a 0.8 s hold, then a 2.4 s duck to digital silence.
    - Sound stays off until a gesture; master mute; output ceiling −1.47 dBFS.
    - **Not wired** into the scenes (wiring notes in `src/audio/index.ts`).
    - **11 open questions** in `tasks/audio-design-2026-11-03.md`: what a thousand sounds like, the bone click, the 27–34 Hz ring being inaudible on laptops, how total the aftermath silence is.
    - Listening bench: `AUDIO_KEEP_OPEN=1 node tools/audio/browser.mts`.
    - *Wired into the dev benches 2026-11-03 (e8a552f; never listened to, not run on a GPU):*
      - Witness: impacts from Rapier ground contacts and pile landings. Landings come from three-avbd trunk contact events for the ≤32 newest ragdolls, else ballistic prediction (`src/dev/witness/landings.ts`). Listener on the camera; beginEvent/aftermath.
      - Ring: sub-bass follows the deaths the ring shows. Earth + `ui/controls.ts`: Sound toggle (aria-pressed, persisted in `src/audio/consent.ts`), wind, aftermath on Exit. Still/number modes do **not** mute (Q6 open; `?soundStill=mute` to compare).
      - `PileSolver` gains contact-event passthrough (`reportContacts`, `onContact`, `pollContacts`); `read()` waits for an in-flight poll so freeze never pins stale poses.
      - **Your rulings:** the 70 kg *sound* mass (the gray box is 8.15 kg; audio Q11).
      - **Cost to measure on GPU:** `?landings=contacts` copies ~720 KB of joint records per poll at 500 ragdolls (~10 MB/s while watching). The default `auto` watches only while sound is on, so perf runs are unchanged.
- [ ] **Journalism surface** (Q3): source cards to standard, methodology page, corrections log, content note, pause/exit/"show as number".
  - *Data layer built 2026-11-03 (d6d56b7; `npm run ui:journalism`, 55 checks, in CI; never run in a browser or screen reader).*
    - `src/data/{counts,inline,textEquivalent,numberMode,corrections,loadCorrections,methodology}.ts`; `BODYCOUNT-corrections.md` (canonical log, empty).
    - `src/ui/{sourceCard,methodology,controls,motion,numberView,siteIndex,dom}.ts`. The source card is now a non-modal dialog with focus in/out and Escape; its API is unchanged.
    - Text equivalents for all 103 events derive from corpus fields only, with every accomplice and source named; unknown counts use D-020's wording.
    - Corpus central total 1,816,114,332 over 89 counted events; the 14 uncounted events are listed, never summed as 0.
    - **Not wired yet:** `createSiteIndex`, `mountJournalismControls` and reduced motion into the scenes; there is no router for the methodology page.
    - *Earth bench wired 2026-11-03 (3a92930, unverified in a browser or screen reader):*
      - Content note, Pause / Show as number / Exit to orbit, a site index (same `select` as a click; tracks visited), and a number view (selected + cumulative over visited) in still and number modes; `?motion=`.
      - Reduced motion stops pulse and quiver through the pure `markerMotion.ts`. **Provisional:** uncounted stones hold a static 0.1 rad roll (`STILL_UNCOUNTED_TILT`) pending your ruling.
      - Keyboard globe camera (`orbitKeys.ts`): arrows pan 10% of the view (cap 10°), +/- zoom 1.25×, only when the globe or nothing is focused.
      - Open: SC 2.1.4 for +/- and 1-5 when nothing is focused; tilt/heading keys; whether a site-index pick should fly the camera.
    - **Needs your words (13 items) and 2 rulings:** see `tasks/journalism-a11y-2026-11-03.md`. The rulings are how still mode marks an unknown count (the quiver is motion), and whether to offer full motion under OS reduced-motion.
- [ ] **Accessibility to WCAG 2.2 AA:**
  - reduced-motion mode (static settled pile or ring + the count)
  - a text equivalent for every site
  - keyboard + screen-reader navigation
  - mobile quality presets
- [ ] Per-event individual-life opener (Q1): one named, sourced person, shown apart from the count, before the count releases.
- [ ] Cold first-time-viewer test. "Ragdolls", "characters" or "cool demo" = fail, iterate.

### M3 — Phase 1 exit (all must hold)
- [ ] 60 fps on an RTX 3060-class GPU; p99 ≤ 25 ms; load → Reaper ≤ 4 s; Reaper → globe ≤ 2 s; tombstone → ground ≤ 3 s.
- [ ] Island-sleep gate passed with the hero model.
- [ ] §14 ≥ 4.3 with no sub-4.
- [ ] Bhopal sequence approved.
- [ ] **WCAG 2.2 AA audit passed; reduced-motion path complete.**

---

## Phase 2 / 3 (re-plan after M3)

- **Phase 2:** full corpus, DC clustering, timeline scrubber, ring over 1206–2024, Tiers 3–4, commissioned score, per-event journalism review (+ individual-life sourcing if Q1 is accepted), §14 re-score of everything.
- **Phase 3:** cloth and damage, WebGL2 fallback **only if telemetry warrants** (the WebGPU solver likely cannot run there; the fallback would be Jolt CPU), mobile, WebXR.

---

## Watchlist (dated triggers, not tasks)

| Trigger | Expected | Action |
|---|---|---|
| ~~three **r187**~~ | **Done 2026-11-02** | Upgraded. #34606 (polygonOffset with reversed depth) is in. Earth bench pixel A/B vs r186 within noise. One break, fixed: a bare `renderer.render()` of inked materials compiles to an empty output struct, so the gate fallback renders through the ink pipeline. |
| TypeScript **7.1** stable + typescript-eslint TS7 support | TS 7.1: 2026-11-24 | Upgrade TS 6.0.3 → 7.x. Until then, stay put. |
| three-avbd **0.4.0** on npm | soon (notes written 2026-11-02) | Upgrade from the 0.3.0 pin. Breaking: `body.set` is a partial patch, `read()` returns `{ step }`. Run the gate. Consider `BodyPool` and fixed storage for the active shell (research §5). |
| dimforge **nexus** JS bindings | Q1 2027 check | Re-evaluate the pile solver (WebGPU, multibodies, maintained) |
| Rapier soft bodies (canary 2026-09-19, breaks `step()`) | when stable | Evaluate for cloth / soft tissue, Phase 3 |
| Natural Earth 6.0 | draft only [unverified] | Swap in if released before Phase 2 |

## Risk register v0.3

1. **Island sleep fails to hold piles still** (NEW top risk). Mitigation: M1.1 gate; Jolt fallback.
2. **We maintain a dormant fork alone** (NEW). Mitigation: vendor, own, wrap, and run the regression harness on every change.
3. **three r186 breaks the r183-era fork.** Mitigation: M1.0 first task.
4. **Numbing or levity undermines the thesis** (reframed). Mitigation: Q1/Q2 decisions, cold-viewer test.
5. FP precision at planetary scale. Mitigation: D-015 + boundary tests.
6. Aesthetic drift. Mitigation: §14 hard rejects.
7. Admin gravity. Mitigation: SANITY.md; M1.0 is code.
8. WebGPU coverage: resolved for desktop (all majors ship). Linux Firefox and Android Firefox are still gaps.

---

## Review log
*Entries before 2026-09-23 are in git (`ed87f5b` and earlier).*

### 2026-09-23 — Cleanup, SOA survey, re-plan v0.3
- **Cleanup:**
  - Local lint was broken since June (vendor clone in scope), fixed.
  - In-range dependency updates, then three r186 / rapier 0.20 / tiles 0.5.3; Howler dropped; TS 7 held.
  - Clone videos dropped via sparse checkout.
  - Gate spike exported as a patch series and proven to `git am` cleanly.
  - `.gitattributes` keeps patches byte-exact.
  - All gates green after every step.
- **SOA:** four live research passes, recorded in `tasks/soa-2026-09-23.md`.
- **Decisions:** D-015 depth, D-016 audio, D-017 physics ownership + island sleep, D-018 ink pass.
- **Next action:** M1.0 vendor + r186 compile. In parallel, the user does 1.E.10 and rules on Q1–Q3.
