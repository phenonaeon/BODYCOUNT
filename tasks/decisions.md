# BODYCOUNT — Decision Log

Load-bearing technical decisions. One entry per decision. Each entry: **what**, **why**, **alternatives weighed**, **reversal cost**. New entries append; existing entries are not edited — when a decision is reversed, write a new dated entry that supersedes the old one.

---

## D-023 — The methodology page is its own HTML page, reached by a plain link; no router
**Date:** 2026-11-03
**Status:** proposed (the user rules)

**Decision.** The methodology + corrections page is a standalone page, `src/pages/methodology/index.html`. Vite builds it as a second `build.rollupOptions.input` beside `index.html`. Scenes reach it through an ordinary `<a href>`: `mountJournalismControls({ …, methodologyHref })`, with the href from `methodologyHref(import.meta.env.BASE_URL)` in `src/pages/methodology/route.ts`. The URL is `/src/pages/methodology/index.html` in both dev and build, because a multi-page build keeps each input's path. No router and no dependency.

**Why.**
- **The page is a document, not app state.** It has no canvas and no WebGPU, and nothing in it depends on the scene the reader came from.
- **A real URL per page.** A corrections log must be linkable and citable. The same holds for each section (`#counts`, `#corrections-log`).
- **The browser already does the accessibility work.** A page load announces the new title and puts focus and the reading position at the top. Back, history and bookmarks work. A client-side route has to rebuild all of that by hand: title, focus, scroll and live announcement.
- **A hash router collides with the page.** The table of contents is made of in-page fragment links (`#scope`, `#counts` …). A hash router would read them as routes.
- **The page stays light.** Its bundle is the corpus and the page code (≈15 kB plus the shared ≈119 kB corpus chunk). Three.js and the solver never load.

**Cost, accepted.** Following the link leaves the scene, so its state (camera, playback, visited events) is lost. Browser Back reloads the scene. If keeping scene state matters, the scene owner can open the page in a new tab later. That would need a visible "opens in a new tab" cue, and it is not done here.

**Alternatives weighed.**
- A tiny hash router (`#/methodology`): rejected for the fragment collision and the hand-built focus and title handling above. It also has to tear down and restore a WebGPU scene, which a page load does for free.
- A History API router: the same costs, plus a server rewrite rule for deep links.
- An in-scene panel or dialog: rejected. A long document in an overlay is harder to read and to zoom, and it has no URL.
- A cleaner public URL (`/methodology/`): this needs the HTML at the project root. It is cheap to change later, because `METHODOLOGY_PAGE` is the only place the path is written.

**Build scope.** `npm run build` emits the app entry and this page only. Dev benches stay dev-only, as before. `npm run gate:build` is unchanged: it builds with `src/dev/gate` as the root, so it does not read `vite.config.ts`.

**Reversal cost.** Low. Every link goes through `methodologyHref()`. A router would replace that one function and the second build input.

---

## D-022 — three-avbd 0.3.0 carries one local patch: fallback colours do not persist (extends D-021 item 1)
**Date:** 2026-11-03
**Status:** committed (user ruling: "Patch three-avbd WGSL")

**Decision.** `patches/three-avbd+0.3.0.patch` (patch-package, applied on `postinstall`) changes the shared colouring kernels. A body bucketed on a fallback colour (still pending, or never coloured) keeps that colour for the step only. It is stored flagged `PENDING`, and the next step's `colorCompact` treats it as uncoloured.

**Why.** Unpatched, the fallback `cap − 1` persisted as colouring state, so "colours in use" stuck at the cap and `adapt` only ever grew it (to 42–64; 6–9 needed). Every colour is a dispatch per iteration. Measured on the laptop (tasks/weight-research-2026-11-02.md §6):
- shell gate: ~180 → 32–40 ms/step;
- compression wave: 48–62 → 37 ms/step;
- witness bench: 82 → 33 ms/step average.

The gate's settle phase is bit-identical.

**Alternatives weighed.**
- A `PileSolver` reset of the colour state after each batch of adds: rejected. It pokes internals from outside and treats the symptom.
- Waiting for 0.4.0: rejected. It is not on npm, and it is unknown whether it changes this.

**Reversal cost.** Low: delete the patch. On any three-avbd upgrade, re-check the colour cap with `__gate.profile()` and drop the patch if upstream fixed it. Draft upstream report: `tasks/upstream-three-avbd-colour-ratchet.md`.

---

## D-021 — The pile solver is three-avbd; plastic joints carry D-019; the settle layer is freezing (supersedes D-017 items 1–2)
**Date:** 2026-11-02
**Status:** committed (user ruling, after the spike on `spike/three-avbd`)

**Decision.**
1. **Replace the vendored webphysics fork with three-avbd** (sbobyn, MIT; same AVBD paper, WebGPU). It sits behind our `PileSolver` wrapper as the only door, exactly as webphysics did. We pin a version and own any patches we need.
2. **D-019's flex becomes plastic fixed joints** (`yieldForce`): a limb holds its pose until overloaded, then bends past anatomy and keeps the bend. This replaces the planned swing/twist soft limits. The yield force is a look parameter; the user picks it by eye under ink, starting between 15 and 40.
3. **The settle layer is freezing, not sleep.** Settled ragdolls leave the solver and become static records (ID, pose, transform). An active shell over a frozen core (tasks/weight-research-2026-11-02.md §2, §4) keeps solver cost bounded by what is moving, not by the count.
4. **One substep.** This retires D-014's substeps≥4 binding condition for this solver.

**Why.** Measured 2026-11-02 on the dev laptop, same 500-ragdoll pile:
- **Cost:** our fork ~400 ms/step (222 ms of it CPU, 837 submits per step); three-avbd 30–43 ms/step with ~0.2 ms CPU.
- **Settling:** with plastic joints at yield 40, 100% settled with max 0.07 m/s at t=9.5 and no sleep, while 734 of 4,000 limb joints bent past 30° for good. Our fork never met the gate's speed criteria.
- **Fixing the fork** would have meant rebuilding three-avbd's batching, per-colour active lists and indirect dispatch inside it.

**Alternatives weighed.**
- Fix the fork (compaction, batched submits): rejected. It re-implements what three-avbd already has, with no plastic joints at the end.
- Keep the fork and cut DOF only: rejected. It saves at most ~60% and leaves the 222 ms CPU floor.
- Rapier/Jolt for the pile: rejected in D-017 and again by three-avbd's own Rapier comparison (67 ms vs 2.1 ms on a 9k ring).

**Risks.**
- A young, single-maintainer dependency. Mitigation: pin it and keep the wrapper boundary; it is MIT, so we can vendor it if it stalls.
- No damping or sleep upstream (damping is on its 0.5 roadmap). We port damping if needed; freezing replaces sleep.
- The laptop GPU (Maxwell) is ~20× below a 4090. Perf sign-off needs a 3060-class GPU (M3).

**Reversal cost.** Medium. The gate harness and wrapper move to the new API. The webphysics fork stays in git history (`ecf2487`…`608e73a`).

---

## D-020 — Uncounted events quiver; counted events pulse
**Date:** 2026-10-19
**Status:** committed (user ruling)

**Decision.** A tombstone's pulse rate encodes its death count on a log scale (about 0.25 Hz at 10, up to about 1.5 Hz at 400M). An event whose sources give no figure does **not** pulse: it **quivers**. The tremor is small, fast and irregular, built on incommensurate frequencies so it never reads as a rate. Its source card says "Count not established in the sources." At ruling time this covers 14 events, among them the Gaza blockade, the Xinjiang camps and global PFAS.

**Why.** The first fallback gave unquantified events the slowest pulse, which visually claims "smallest". Standing still was the next proposal; it reads as absence. The user ruled for a quiver instead: the count is unresolved, not small and not nothing.

**Alternatives weighed.**
- Slowest pulse: rejected, it misstates magnitude.
- Standing still: rejected by the user.
- Imputing a number: rejected, it fabricates data.

**Reversal cost.** Low. One branch in `markers.ts`.

---

## D-019 — Body character: full weight, uncanny flex ("the morals bent first")
**Date:** 2026-09-23
**Status:** committed (user ruling on plan v0.3 Q2; Q1 and Q3 accepted as recommended)

**Decision.** Bodies get **both** mass and flex, and read as *slightly unreal*.
- **Weight:**
  - Mass-correct parts.
  - Heavy linear and angular damping.
  - Zero restitution.
  - Landing reads as mass arriving, and the pile compresses.
- **Flex:**
  - Joint limits set slightly **beyond** anatomical range.
  - Low joint stiffness, so limbs fold where they shouldn't.
  - The motion is slow and final: never springy, never fast, never jittery.
- **Meaning:** the unreality is a visceral play on how flexible the morals were that led there. The body bends the way the justification bent.

**Engineering consequences.**
- Joint limits (cone/twist) become a solver requirement. Upstream webphysics has only spherical (unlimited) and fixed joints. Unlimited spherical reads as boneless and rag-like, which is the comic failure. Deliberately *over*-limited reads as the intended unreal. Adding cone-twist limits to the AVBD joint constraint is new M1.1 work.
- Tuning targets become measurable:
  - Post-impact angular velocity decays fast.
  - No bounce after first contact.
  - Joint-angle excess over anatomical limits is visible but bounded (starting point +15–30°).
- The comedy check at 1.E.10 now judges *this* character, not generic ragdoll physics.

**Why.** The user resolved the tension between the design spec ("Boneless Girl floppiness") and the ragdoll-ethics research (limb-flop reads as comedy) by assigning each property a job. Weight carries "these are bodies". Controlled, unreal flex carries the thesis.

**Reversal cost.** Low. These are tuning constants plus one joint-limit feature.

---

## D-018 — Custom TSL ink pass over color/normal/ID MRT; three r186 minimum (extends D-005)
**Date:** 2026-09-23
**Status:** committed

**Decision.** Outlines are one custom TSL "ink" node in a `RenderPipeline`. It detects edges from **object-ID ∪ depth ∪ view-normal** discontinuities, rendered in a single `pass()` with `mrt()`: color, `packNormalToRGB(normalView)`, and a per-body ID attachment (from `instanceIndex`/storage buffer, cleared via `MRTNode.setClearColor`). Line width scales with view depth. Heavy silhouettes use dilation or jump-flood. Bands come from `MeshToonNodeMaterial` with a 2–3-step `gradientMap`, or from an `outputNode` override (Bruno's pattern) where palette control needs it. Minimum three version is **r186**, which is installed.

**Why.** Three r186 fixes `ToonLightingModel` (#34247): on r184 the terminator band moved with the camera, a visible cel defect. None of three's built-in outline options fits. `toonOutlinePass` is inverted hull, banned by D-005. `OutlineNode` is a selection glow. `sobel()` reads color luminance only. The **ID term** is the addition D-005 lacked. Depth+normal alone misses lines between two overlapping same-material bodies lying at similar depth, which is the typical case inside the pile. SOA: `tasks/soa-2026-09-23.md` §Rendering.

**Alternatives weighed.** Port `manbust/three-js-toon-shader` directly: rejected, it is WebGL/three 0.160. Inverted hull on the static globe only: rejected, because two ink grammars would visibly disagree. One pass inks everything.

**Reversal cost.** Low. It is a post-process node.

---

## D-017 — The pile solver is ours; island sleep is the settle layer; Rapier 0.20 for heroes (refines D-004, D-014)
**Date:** 2026-09-23
**Status:** items 1–2 superseded by D-021 (2026-11-02); Rapier for heroes stands

**Decision.**
1. Vendor webphysics `96b043c` into `src/physics/avbd/` and **own it outright**. Upstream has been dormant since 2026-04-16, no fork is ahead, and no engine offers WebGPU + joints + sleep today.
2. Build D-014's "tier demotion" as **persistent-island sleep**, the Box2D v3 / Rapier 0.35 pattern: union-find over the contact/joint graph, and a cluster freezes only when *every* member is under threshold. Start from upstream's deliberately removed per-body GPU sleep stage (`6cb1402`, `src/physics/gpu/sleep.ts`, 142 lines: linear/angular thresholds, timer, wake-impulse threshold) and add islands on top. Per-body sleep inside a still-moving heap pops.
3. Hero ragdolls in flight use **Rapier 0.20** (installed): island sleep, sweep CCD on by default, SIMD. Watch the 400 units/s per-substep speed cap against ballistic launch speeds.
4. CPU fallback if the island-sleep gate fails: **JoltPhysics.js 1.1.0** (full ragdoll API, islands, multithreaded WASM), then Box3D. This replaces D-004's Rapier-capped fallback. Re-check `dimforge/nexus` for JS bindings in Q1 2027.

**Why.** SOA `tasks/soa-2026-09-23.md` §Physics. The fork's biggest gap, sleep, has a known-good starting point in its own history.

**Reversal cost.** Medium. Everything sits behind the `createSolver/addBody/step/getPositions` wrapper.

---

## D-016 — Audio on raw Web Audio; Howler dropped
**Date:** 2026-09-23
**Status:** committed

**Decision.** Spatial audio uses Web Audio directly: `PannerNode` with HRTF, our own bus graph, and an impact-bed collapse above ~16 voices. Tone.js 15 is allowed if scheduling needs it. Howler was uninstalled.

**Why.** Howler's last release was 2023-09-19. We use none of its features that raw Web Audio lacks. Resonance Audio is archived.

**Reversal cost.** Trivial. No audio code exists.

---

## D-015 — Reversed-Z depth + camera-relative floating origin (supersedes D-006's log-depth clause)
**Date:** 2026-09-23
**Status:** committed

**Decision.** `WebGPURenderer({ reversedDepthBuffer: true })` (depth32float), **not** `logarithmicDepthBuffer`. Floating origin: the camera stays at the origin and a world group shifts, with high-precision ECEF held in doubles CPU-side. This replaces the ~50 km origin-shift threshold. The DoF-bloom transition mask from D-006 remains available and is only needed if a seam is ever visible.

**Why.** Log depth writes depth from the fragment shader, which disables early-Z (a user measured a ~50% fps loss). Reversed depth was hardened across r184–r186. Known gap: the `polygonOffset` fix under reversed depth (#34606) lands in **r187**. Terrain-hugging tombstones and decals wait for r187 or use geometric offsets.

**Reversal cost.** Low today. No camera code exists yet.

---

## D-014 — M0 pile-gate verdict: AVBD-WebGPU viable; substeps is the stability knob; tier-demotion is the settle layer
**Date:** 2026-06-09
**Status:** committed (M0 gate run; evidence below)

**Decision.** AVBD-WebGPU (vendored `jure/webphysics`, pinned `96b043c`, gate spike on the clone's `bodycount-gate` branch) **proceeds** as the pile solver. No fallback to Rapier-capped. Three binding implementation conditions:

1. **`substeps >= 4` for pile scenes.** The upstream reference config (`substeps=1, iterations=10`) never converges a 500-ragdoll heap: it plateaus at ~64% settled with persistent 6–10 m/s interior pops and slow granular creep (90 s sim, timeout FAIL). Switching the *same live pile* to `substeps=4` halved max speeds within 1.5 s sim and carried the heap to ~77–82% settled, mean 0.12–0.13 m/s, with residual motion confined to rim-rollers and wedged spinners. Substeps, not iterations, is the lever: tripling iterations at substeps=1 made things *worse* (energy injection), and `preventPenetratingNormalDropout=true` actively destabilizes a settled pile (77%→40% in under 1 s sim) — both documented hazards now.
2. **Dense-heap buffer budgets.** The avalanche demo's `maxPairsPerBodyBroadphase: 24 / maxContactsPerBodySolver: 40` are sized for bodies spread on ramps; a concentrated heap needs ≥ 64/96 (gate runs used these; `pairDispatchTruncated` stayed false).
3. **Tier-demotion (todo 1.E.7) is the missing settle layer, not an optimization.** The engine has **no sleeping**: every settled body keeps solving forever, so a 5,000-body heap sustains a ~0.15–0.5 m/s "breathing" tail (~20% of bodies) that no solver tuning eliminates. The strict gate thresholds (90% of bodies < 0.15 m/s, max < 1.0 m/s) were not met in-solver and arguably cannot be without sleep — no production engine holds a 5k-body pile asleep without one. Demoting ~3-s-settled bodies to Tier-2 frozen clusters closes exactly this gap and shrinks the live solver set as the pile grows. 1.E.7 is therefore load-bearing for both fidelity and perf, and moves up the build order accordingly.

**Gate evidence (2026-06-09, 500 ragdolls = 5,001 bodies; +100 compression wave = 6,001).**
- **Pile forms honestly:** mounded center ~2–3.5 m, tangled layered bodies, tapering rim, repose ~12–27° depending on phase. Screenshot on record. No comedy observed in stills; full motion review pending first visible-tab run (1.E.10 human watch carried to M1 hero-model pass).
- **No catastrophic failure at any point:** zero tunneling through the ground slab, zero escaped bodies, across rain (terminal-velocity impacts ~30 m/s), poke, deliberate destabilization, and a 100-ragdoll bombardment from ~50 m.
- **Poke test (1.E.8 explosion clause): PASS** — bottom body shoved at 5 m/s + spin: response stayed local (window max 6.96 m/s < 15), pile re-settled to 82% within 3 s sim, better than before the poke.
- **Self-healing:** after the preventDropout destabilization (settled 77%→40%, max 17.5 m/s), the pile re-converged to 77% in 2.5 s sim. Monotone recovery, no runaway.
- **Compression (1.E.9): qualified pass** — +100 ragdolls absorbed with sub-linear height growth (2.17 m → 3.01 m for +20% mass); bottom-50 cohort sat already ground-flat (mean y 0.104 m) so vertical compression was unmeasurable in this run; re-measure on a taller pile in M1.
- **Perf datapoint:** lone visible context ran 5,001 bodies at ~15 ms/step GPU (substeps=1) on the dev machine; substeps=4 ≈ 4×. All instrumented numbers above were taken under a 6×-mirrored preview environment sharing one GPU — treat as worst-case.

**Why.** The pile is the project (D-004). The gate question was "does AVBD-WebGPU stable-stack articulated ragdolls at witness-sequence scale, and does it fail gracefully?" Answer: yes, with the three conditions above. The failure modes found (simmer at substeps=1, no-sleep breathing, dropout hazard) are all addressable inside our planned architecture; none require abandoning the solver.

**Alternatives weighed.**
- Rapier-capped fallback — not needed; reserved as the documented escape hatch if tier-demotion fails to hold piles asleep in M1.
- Hand-rolled sleep inside the AVBD solver — deferred; tier-demotion already owns this responsibility in the architecture and does double duty (fidelity + perf).

**Reversal cost.** Low-medium. The TS wrapper (1.E.3) isolates the solver behind `createSolver/addBody/step/getPositions`; swapping to the Rapier fallback re-tiers bodies and reduces visual scale but touches one module.

## D-001 — Three.js + WebGPU + TSL as the rendering substrate
**Date:** 2026-04-25
**Status:** committed

**Decision.** Three.js r170+ via `three/webgpu` is the renderer. TSL is the shading language. WebGL2 fallback exists in r171+ and ships in Phase 3.

**Why.** Bruno-simon.com (folio-2025) is the visual floor and uses this stack. TSL compiles to both WGSL and GLSL, so the WebGL2 fallback is shader-source-compatible with the WebGPU primary path. Migrating later would cost a full shader rewrite; choosing now costs nothing.

**Alternatives weighed.**
- Babylon.js — competitive renderer, but smaller TSL-equivalent ecosystem and no Garrett-Johnson 3D-Tiles integration of comparable maturity.
- Custom WebGPU — rejected. We are not in the business of writing a renderer; we are in the business of witnessing.
- WebGL2 only — rejected. WebGPU compute is required for the AVBD pile solver (D-005). Without it, pile fidelity collapses.

**Reversal cost.** High. Touches every shader and every render pass.

---

## D-002 — Google Photorealistic 3D Tiles via `3d-tiles-renderer`
**Date:** 2026-04-25
**Status:** SUPERSEDED by D-013 (2026-04-26). Retained for history.

**Decision.** Earth is loaded from Google Photorealistic 3D Tiles using Garrett Johnson's `3d-tiles-renderer` package, native to Three.js.

**Why.** Real Earth, real geography, real "this happened here." A textured sphere does not carry the journalistic weight required by `README-First.md`. Native Three.js integration avoids the dual-renderer Cesium hack.

**Alternatives weighed.**
- Cesium.js — dual-renderer pain; the Three.js scene and Cesium scene composite poorly under our cel-shading and post-process passes.
- Textured sphere with NASA Blue Marble — works at orbital scale, fails at ground scale (the witness sequence requires real terrain).
- Cesium World Terrain alone (no imagery) — kept as a fallback for the licensing risk; see `BODYCOUNT-technical-deep-dive.md` §12 risk #2.

**Reversal cost.** Medium. The data layer (`src/data/`) is independent; only `src/scenes/earth/` and `src/camera/` are coupled to the tile source.

**Why superseded.** D-002 implied a photoreal final visible Earth, which violates the photorealism prohibition added to `BODYCOUNT-style_bible.md` §16 on 2026-04-26. The corrected position is in **D-013** below.

---

## D-003 — Rapier (CPU) for hero physics
**Date:** 2026-04-25
**Status:** committed

**Decision.** `@dimforge/rapier3d-compat` (WASM) for tombstones, environment, hero ragdoll in flight, and camera collider. CPU-side, deterministic.

**Why.** Mature, fast, deterministic. Bruno's stack. Small-N interactive physics is exactly what Rapier excels at.

**Alternatives weighed.**
- Cannon.js / Ammo.js — older, less stable, less performant.
- Rolling our own — rejected; no reason to.

**Reversal cost.** Low. Hero physics is well-isolated behind `src/physics/rapier/`.

---

## D-004 — AVBD-on-WebGPU (Triglav `webphysics` fork) for the pile
**Date:** 2026-04-25
**Status:** committed (with explicit Phase-1 gate)

**Decision.** Pile and settled-body physics use a fork of Jure Triglav's `webphysics` repo — a WebGPU compute-shader port of Augmented Vertex Block Descent (Giles et al., SIGGRAPH 2025).

**Why.** Sequential-impulse rigid solvers (Bullet, PhysX, Rapier, Cannon) jitter under stacking. A pile of 500 ragdolls in those engines twitches and explodes when nudged at the bottom. AVBD converges to physically valid resting configurations, supports mass-correct pile compression, and parallelizes cleanly to GPU compute. **The pile is the project. If it looks like a beach-ball pit, the project fails.**

**Alternatives weighed.**
- Rapier with capped body counts — viable fallback if the AVBD spike fails (Phase-1 gate §1.E.8). Visually weaker but functional.
- XPBD only — extended position-based dynamics handles soft-body well but not stable stacks of articulated rigid bodies.
- Hand-rolled solver — rejected; we are not a physics research lab.

**Reversal cost.** Medium-high. Promotion logic between Rapier and AVBD depends on this; a fallback path requires re-tiering bodies and accepting reduced visual scale.

---

## D-005 — Depth + normal G-buffer outlines, NOT inverted hull
**Date:** 2026-04-25
**Status:** committed

**Decision.** Cel-shading outlines come from a post-process pass over a depth + view-space normal G-buffer (per `manbust/three-js-toon-shader`, Nov 2025). Inverted-hull outlines are forbidden.

**Why.** Inverted hull doubles vertex count, fails on intersecting geometry (constant in our pile), fails on extreme deformation (constant in our ragdolls), and cannot draw internal edges. The depth+normal pass handles every case correctly and is cheaper at high body counts.

**Alternatives weighed.**
- Inverted hull — rejected per above.
- Sobel-on-color — rejected; produces noise on textured surfaces and misses silhouette edges where albedo is similar.

**Reversal cost.** Low. Both are post-process; swapping is a shader replacement.

---

## D-006 — Logarithmic depth + origin-shift camera
**Date:** 2026-04-25
**Status:** committed

**Decision.** `THREE.WebGPURenderer` with `logarithmicDepthBuffer: true`. Below ~50 km altitude, the world origin shifts to under the camera; tombstones, bodies, and tile geometry re-anchor to a local origin. Transition is masked by a brief depth-of-field bloom.

**Why.** Naive `camera.position` interpolation across orbital→ground spans (10⁷ m → 10⁰ m) destroys floating-point precision somewhere mid-zoom. Frustum culling breaks. Near/far planes cannot span both scales simultaneously.

**Alternatives weighed.**
- Two scenes (orbital and ground) with a hard cut — rejected; the camera-driven zoom is core to the experience.
- Quantized scale tiers — overcomplicated for the same outcome.

**Reversal cost.** High. Most scene code is written against the post-decision coordinate frame.

---

## D-007 — Vite + TypeScript, no application framework yet
**Date:** 2026-04-25
**Status:** committed

**Decision.** Vite for bundling, TypeScript with strict mode + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`. No React, no Vue, no R3F. The 3D engine and the DOM overlay communicate through a single event bus.

**Why.** A framework adds a re-render layer between intent and pixel that we do not need and cannot afford for performance reasons. R3F may be reconsidered for the DOM-heavy parts of `src/ui/` in Phase 3; until then, vanilla TS keeps the surface area minimal.

**Alternatives weighed.**
- React + R3F — rejected for now; the per-frame reconciliation cost is non-trivial at our body counts.
- Svelte — minimal overhead but smaller Three.js ecosystem.

**Reversal cost.** Low for `src/ui/`; high for the scene controllers if they get rewritten.

---

## D-008 — Source docs are the canonical schema
**Date:** 2026-04-25
**Status:** committed

**Decision.** `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md` are the single source of truth for event data. The data parser in `src/data/` reads them; no parallel JSON, no DB, no admin panel. Schema changes happen in the markdown first.

**Why.** This is a journalism project. The data IS documentation. Splitting them produces drift and drift produces error and error on this subject is unacceptable. Markdown tables are also human-editable and reviewable in isolation.

**Alternatives weighed.**
- Separate JSON corpus — rejected; doubles the maintenance surface.
- Headless CMS — rejected; introduces an external dependency for read-only data.

**Reversal cost.** Low. The parser is the only consumer; swapping data sources is a single-module change.

---

## D-009 — Source docs extended to canonical schema (Phase 0.0)
**Date:** 2026-04-25
**Status:** scheduled (Phase 0, in parallel with repo scaffold)

**Decision.** Extend `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md` so every row carries a structured schema:
`id`, `category`, `name`, `location_kind` (`discrete` | `pseudomurderer`), `gps_lat`, `gps_lon`, `gps_polyline?`, `start_year`, `end_year`, `low_estimate`, `mid_estimate`, `high_estimate`, `palette_id`, `source_refs`.

**Why.** The data parser cannot land cleanly without a stable schema, and the schema cannot ship without resolving open decision §2 (chronic-event "pseudomurderer" GPS). Doing both as a single doc PR keeps the schema consistent across all 17 categories and avoids retrofitting later.

**Alternatives weighed.**
- Add fields ad-hoc as parser needs them — rejected; produces inconsistent shape across rows.
- Keep schema implicit — rejected; the parser would have to special-case each category.

**Reversal cost.** Medium. Touches both source docs once; future doc additions inherit the shape for free.

---

## D-010 — All events in the source docs are mandatory for ship
**Date:** 2026-04-25
**Status:** committed (per user 2026-04-25)

**Decision.** Phase 2 ships every discrete event in `BODYCOUNT-taxonomy.md` and every chronic category with full witness-sequence treatment. No "top N" curation. Phase 1 still ships 3 representative events.

**Why.** User-stated scope. The project's claim — that the cumulative bodycount is inescapable — depends on the corpus being whole. Curated selection would betray the thesis.

**Reversal cost.** None applicable; this is a scope commitment, not a technical choice.

---

## D-012 — State-legislative primary for distance-distributed pseudomurder (extends D-011)
**Date:** 2026-04-26
**Status:** committed (per user 2026-04-26)

**Decision.** For any pseudomurder that is **distance-distributed** — chronic causes where the harm and the perpetrator are spatially separated (tobacco, lead, opioids, air pollution, automobiles, asbestos, alcohol, pesticides, plastics, PFAS, nuclear fallout, suicide as policy underinvestment, iatrogenic, water/sanitation, housing financialization, insulin pricing, ICE detention, prison heat) — the **primary tombstone is the state legislative centre most culpable**: the parliament / congress / duma / national legislature whose action (or refusal to act) permits the harm at scale. The corporate partner-in-crime is rendered as a **visible-branded accomplice marker** alongside the primary, with corporate logo / wordmark visible and transplanted-HQ siting honest. Connecting line ties accomplice to primary.

For **geographically-concentrated** pseudomurder — wars, polygon-bound famines, point-located industrial disasters — the primary stays at the harm site (`location_kind ∈ {polyline, polygon, discrete}`) and the responsible state-legislative actor goes in the `accomplices` column as a `state:` entry. The bodies are where the bodies are.

**Why.** Placing the primary tombstone at corporate HQ for chronic harms would have let legislatures off the hook for what they permit — the same abstraction failure (responsibility-diffusion across actors) the project exists against. The journalistic chain is: corporation executes, but legislature licenses; the lawmaker who could have acted and did not is the perpetrator-of-record. Corporate visibility at the legislative site (branded accomplice marker, honest HQ siting) renders the conspirator-in-frame without flattening the hierarchy, which is what D-011 already commits to.

The doctrine sharpens D-011 by resolving the implicit ambiguity I drifted into in `tasks/chronic-gps-proposals.md` v1: I read several "corporate-led but state-complicit" categories (tobacco, lead, opioids, automobiles, etc.) as warranting corporate-primary treatment per D-011. They do not. The state-legislative gate is upstream of the corporate execution in every chronic-distance-distributed case. The corporate is always the accomplice; the legislature is the principal. D-012 makes that explicit.

**How it lands in the data.** For every `location_kind: pseudomurderer` row:
- `gps` = legislative centre most culpable (US Capitol for US-centric or US-blocking-global harms; relevant national parliament for nation-bounded harms; multilateral-state body — IMF, World Bank, ECB — for international-finance harms; these qualify as state-multilateral actors).
- `accomplices` carries `corp:Name@lat,lon` entries for the corporate executors (multiple where the cartel is plural — Big Tobacco, Big Three insulin, Big Oil, Big Pharma, Big Auto), plus `harm:Name@lat,lon` entries where the harm site is editorially load-bearing (Asbest, Bayway, NNSS, Cancer Alley).
- `notes` makes the legislative-permission mechanism explicit: which act, which session, which vote, which refusal.

**Visualization clustering at high-culpability legislatures (Washington DC especially) is journalistically appropriate.** Concentrated culpability should look concentrated. The renderer (Phase 2) handles stacked tombstones with marker-cluster mode at orbital scale and slight GPS jitter at ground level so the user can navigate between tombstones at the same legislative seat without occlusion.

**Alternatives weighed.**
- Corporate-primary across all chronic causes — rejected; replicates the responsibility-diffusion the project exists against.
- Equal multi-tombstone treatment (legislature + corporation rendered identically) — rejected; the relationships are hierarchical and equal-treatment flattens the journalism.
- Per-jurisdiction state-primary (US Capitol for US harms, EU Parliament for EU harms, etc., even for globally distributed causes) — rejected for now in favour of "single most-culpable legislature" because globally-distributed harms with one legislature uniquely blocking the fix (US Senate on climate / Kyoto / FCTC ratification / TSCA reform) read more sharply than a diffused multi-legislature treatment.

**Reversal cost.** Low for the data (rewriting GPS columns once). Medium for the visualization once Phase 2 ships (the clustering logic at DC and the corporate-branded accomplice rendering must hold). Lock now while the cost is low.

---

## D-013 — Stylized geospatial Earth, photorealism prohibited (supersedes D-002)
**Date:** 2026-04-26
**Status:** committed

**Decision.** Earth is rendered as a **navigable, geographically faithful, fully stylized 3D Earth** through the BODYCOUNT cel/ink pipeline at every zoom level (orbital → regional → event-space → ground witness). Real spatial data may drive the underlying geometry — vector coastlines, country/region polygons, elevation, GIS vectors, optionally `3d-tiles-renderer` tiles as a **hidden geometry/reference source** — but no visible layer ships in raw photoreal form. The orbital ring, space background, tombstones, and accomplice markers obey the same prohibition.

**Why.** D-002 implied photoreal terrain as the visible layer ("Real Earth, real geography, real 'this happened here'"). The journalistic claim that motivated D-002 — that geography is load-bearing for emotional truth — is preserved. What is rejected is the inference that geographic truth requires photographic literalism. Photorealism imports Google Earth / phototourism / realistic-game-environment grammar that competes with the project's emotional language and reads as a dashboard with a satellite skin. Style bible §16 (added 2026-04-26) makes this a hard law.

**Visible-layer policy.** Every visible frame must read as an Invincible-style cartoonification of actual geography. `3d-tiles-renderer` is not forbidden as input geometry; it **is** forbidden as the visible final image. If the cel/ink pipeline cannot dominate tile output completely, drop tiles for vector + procedural geometry and ship the cel/ink Earth on that.

**Alternatives weighed.**
- Two visual languages (photoreal Earth + cel-shaded bodies) — D-002's path. Rejected: lets the satellite-skin grammar smuggle dashboard tone back in. The "this is real" weight comes from data integrity, correct placement, scale, witness pacing, and honest physics — not from photographed terrain.
- Hybrid by zoom (photoreal at orbital, cel-shaded at ground) — rejected: transition itself is a problem and orbital-scale photorealism still violates §16.
- Textured sphere — rejected for the original D-002 reasons (insufficient at ground scale).

**Implementation implications.**
- Orbital scale: vector coastlines / continent shapes / atmospheric shell / procedural cloud bands / toon terminator / rim light. No raw satellite imagery in the visible frame.
- Regional zoom: simplified elevation-informed terrain, stylized landforms, controlled linework, palette-based regions.
- Event-space descent: all-3D authored or procedural, cartoonified from actual geography.
- Ground witness scene: place-specific stage with honest spatial anchoring, visually unified with bodies, tombstones, Reaper Eye Counter, UI, and orbital Earth.
- Space background: graphic darkness, controlled stars or none, stylized atmospheric rim, no NASA-photo wallpaper, no photoreal nebulae.

**Reversal cost.** Low for the doctrine itself (single edit). High at this point only if `src/scenes/earth/` had been built against the photoreal premise; it has not. Locking now while the cost is essentially zero.

**See also.** `BODYCOUNT-style_bible.md` §16 (hard law); `BODYCOUNT-technical-deep-dive.md` §5 (rationale rewrite); `BODYCOUNT-design-spec.md` §2, §6, §7 (interaction-flow patches); `README-First.md` (photorealism-prohibition note).

---

## D-011 — State-violence primary, corporate partner rendered graphically
**Date:** 2026-04-25
**Status:** committed (per user 2026-04-25)

**Decision.** Wherever a pseudomurder is state violence, the **primary tombstone is placed at the state actor** (capital, ministry, embassy, treasury, parliament, or specific policy-decision site). Wherever the state perpetrator is geographically separated from the victims, a **harm-site companion marker** is placed at the affected territory. The corporate partner-in-crime — arms manufacturer, contractor, financier, lobbyist, supplier — is rendered as a **graphic, prominent, simultaneously-pulsing companion marker** alongside the primary tombstone. The relationship is hierarchical but the conspirators are *visible*, not footnoted.

The inverse also applies: where a pseudomurder is corporate-led but state-complicit (FDA approval of OxyContin, EPA delays on lead, Senate refusal of universal healthcare), the primary stays corporate and the state accomplice gets a companion marker.

**Why.** The pseudomurder pattern's sixth step (`BODYCOUNT-taxonomy.md` §10) is "deaths classified as something other than murder — natural causes, market forces, unintended consequences, collateral damage, the price of progress." This reclassification is most often achieved by *separating* perpetrator from victim in public attention — distance, abstraction, complexity, multi-actor diffusion of responsibility. The visualization undoes that separation by rendering principal and conspirators on the same screen, on the same axis, at the same time. State violence with corporate accomplices is the most-protected sub-pattern; this decision makes the protection inoperative.

**Mechanism.** The schema field `accomplices` (added in this revision) carries `state:`, `corp:`, and `harm:` entries with explicit GPS. The renderer in Phase 2 draws each as a lower-prominence pulsing marker tied to the primary by a faint connecting line. When the user approaches the primary tombstone, all accomplices light simultaneously. There is no UI mode in which a primary tombstone is shown without its accomplices; the relationship is non-disablable.

**Alternatives weighed.**
- Single-tombstone-per-event with prose-only attribution of accomplices — rejected; replicates the abstraction failure the project exists against.
- Equal multi-tombstone treatment (n co-perpetrators each rendered identically) — rejected; the relationships are hierarchical and showing them as equal flattens the journalism.
- Separate accomplice-events with their own rows in the taxonomy — rejected; doubles the row count and breaks the "one event = one row" contract.

**Reversal cost.** Low for the data layer (the column is additive). High for the visualization once Phase 2 ships (the renderer logic is non-trivial). Lock in now while the cost is low.
