# BODYCOUNT — Build Plan

*Working plan for the code team. Per CLAUDE.md: verify before implementation, mark items complete only after proven, ruthlessly elegant, no eighty-percent work.*

**Version:** 0.1 — initial plan, awaiting user verification
**Source documents:** `README-First.md`, `BODYCOUNT-design-spec.md`, `BODYCOUNT-technical-deep-dive.md`, `BODYCOUNT-style_bible.md`, `BODYCOUNT-taxonomy.md`, `BODYCOUNT-timeline.md`

---

## Disposition (re-stated so we don't drift)

- **Efficiency under total rigor.** This is a doctoral-thesis-level work of visual and journalistic art — a masterpiece. We work as efficiently as possible, but never trade rigor or scope for speed. No padding, no make-work, no shortcuts.
- Done right beats done fast. Do a good job. Eighty-percent quality on this subject reads as disrespect.
- **All events in `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md` are mandatory** for the final ship. Phase 1 vertical slice still uses 3 representative events; Phase 2 carries the full corpus.
- Five finished events > fifty draft events — within a phase. Across phases, every event ships at full quality eventually; none are dropped.
- Greenlight threshold (style bible §14): asset average ≥ 4.3, no score below 4 in silhouette clarity / impact legibility / emotional sincerity.
- Visual floor: `bruno-simon.com`. We are not matching the stack — we are using it as the floor.
- Levity is failure. If a body looks funny, the physics is broken, regardless of correctness.
- Pile fidelity is the project. If the pile fails, the project fails.

---

## Phase 0 — Repo scaffold & decisions (before any feature code)

The deep-dive is opinionated; Phase 0 is just executing those opinions and making the few decisions still open. Phase 0 runs in parallel with the **canonical-schema doc PR** for the taxonomy/timeline extension (open decision §2, locked).

- [x] **0.0a Schema spec** — written to `BODYCOUNT-schema.md`. Defines the event row shape (id, name, category, location_kind, gps, extent, start, end, low/mid/high, palette_id, sources, notes), location-kind semantics (`discrete` / `polyline` / `polygon` / `pseudomurderer`), the 17 category enum, the timeline cross-reference shape, and the parser contract.
- [x] **0.0b Chronic-GPS picks (LOCKED 2026-04-26)** — `tasks/chronic-gps-proposals.md` carries the locked record. v1's corporate-HQ drift was corrected to state-legislative primaries per D-012 (user 2026-04-26: "epicenters of distance-distributed pseudomurder should be state legislative centre most culpable, with visible references to corporate partners in crime"). All flags resolved: alcohol/housing/insulin/iatrogenic/etc. → US Capitol; greek-austerity → Bundestag; xinjiang-camps → NPC Beijing; us-prison-heat → Texas State Capitol; nuclear-fallout → US Capitol with NNSS+Semipalatinsk+Bikini as harm sites; microplastics/PFAS empty-pile retained; suicide INCLUDED in corpus; thermic-climate-global folded into air-pollution-global. Lesson captured in `tasks/lessons.md`.
- [x] **0.0c Source-doc restructure (DONE 2026-04-26)** — `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md` rewritten in place to schema. Originals already archived 2026-04-25 to `archive/BODYCOUNT-{taxonomy,timeline}.original-2026-04-25.md` per inline-edit-with-backup policy. ~80 taxonomy rows across §1–§17 carry the 15-column schema shape; timeline carries era-grouped per-year rows for events + decadal-marker rows for chronic causes. Narrative voice preserved in `notes` column. Schema-shaped tables sit alongside analytical tables (spatial-density rankings, civilian-ratio trajectory, slow-violence revised total, aggregate-by-era) which the parser ignores per schema spec. Schema spec itself updated to add `accomplices` column (D-011/D-012 commitment). One clean session of edits.
- [x] **0.1** Initialize git repo at `BODYCOUNT/`. `.gitignore` for Node, Vite, Blender, OS junk. *(git init -b main; .gitignore covers node_modules, dist, vite cache, blender, secrets, perf captures.)*
- [x] **0.2** Vite + TypeScript scaffold. Strict TS. ESLint + Prettier minimal config. *(`tsconfig.json` strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`; `vite.config.ts` ES2022 target with `assetsInlineLimit: 0`; `eslint.config.js` flat config with type-checked rules; `.prettierrc.json`.)*
- [x] **0.3** Install pinned deps. *(installed: `three ^0.184.0`, `@types/three ^0.184.0`, `3d-tiles-renderer ^0.4.24`, `@dimforge/rapier3d-compat ^0.19.3`, `howler ^2.2.4`, `@types/howler ^2.2.12`; dev: `typescript ^6.0.3`, `vite ^8.0.10`, eslint+prettier. No framework.)*
- [x] **0.4** Directory layout. *(See `ARCHITECTURE.md` at repo root. `src/{boot,scenes,physics/{rapier,avbd},render,camera,data,audio,assets,ui,styles}/` and `tools/{data,perf,assets}/` all created with `.gitkeep`.)*
- [x] **0.5** Decision log. *(`tasks/decisions.md` D-001 through D-010: renderer, Earth tiles, Rapier, AVBD, outlines, log-depth camera, Vite/TS, doc-as-schema, schema PR, full-corpus scope.)*
- [x] **0.6** CI scaffold. *(`.github/workflows/ci.yml` runs typecheck, lint, build on push/PR. Caveat: cannot be proven green until repo is on GitHub.)*
- [x] **0.7** WebGPU capability gate. *(`src/boot/capability.ts` requests adapter+device, surfaces a precise message in `#boot-status` when unsupported. WebGL2 fallback deferred to Phase 3 per D-001.)*
- [x] **0.8** Frame-time HUD. *(`src/render/perf-hud.ts` — `?perf=1` enables; tracks frame ms (EMA-smoothed) and FPS. `registerCounter()` API ready for GPU compute / per-tier body counts / tile queue depth as those subsystems land.)*

**Phase 0 done when:** repo builds (✓ `vite build` 129ms, 3.12 kB JS), `npm run typecheck` and `npm run lint` clean (✓), dev server serves transformed module graph (✓ verified via curl), CI workflow committed (✓), browser-side boot of capability gate + HUD pending live verification by user (preview panel + `localhost:5173`).

---

## Phase 1 — Vertical slice (proves the entire stack end-to-end)

Target per deep-dive §11: Reaper → Earth (one continent of tiles) → 3 tombstones → 1 full witness sequence with ~500-body AVBD pile → cel pipeline working → single audio bed. Below is the engineering decomposition. **No item moves to ✅ until visual+behavioral acceptance test passes.**

### 1.A — Cel rendering pipeline (do this first; everything else inherits it)

- [ ] **1.A.1** TSL toon node: `dot(N,L)` → quantized 3-band ramp (shadow / mid / highlight) via `step()`. Per-light support. Gradient texture loadable so we can swap ramps per scene mood.
- [ ] **1.A.2** Palette texture system: 16×16 RGBA, vertex-color zone IDs lookup. Recolor by swapping texture. Damage state = palette overlay blend.
- [ ] **1.A.3** Depth + view-space normal G-buffer (WebGPU MRT, single pass). NOT inverted hull — it dies on ragdoll deformation and intersecting bodies (deep-dive §4.3).
- [ ] **1.A.4** Post-process edge detection: 3×3 Sobel-like on depth and normal buffers. Threshold-edged. Distance-modulated thickness. Color: black for hero, dark desat for pile.
- [ ] **1.A.5** Acceptance test: a static cube + a static ragdoll T-pose render correctly cel-shaded with crisp outlines, including where the arm intersects the torso. **Score against style bible §14 rubric — must clear 4.3.**

### 1.B — Stylized geospatial Earth + camera (replanned 2026-04-26 under D-013)

**Premise.** Under D-013 the Earth is geographically faithful but **fully stylized** through the cel/ink pipeline at every zoom. Real spatial data drives the underlying geometry; no visible layer ships in raw photoreal form. `3d-tiles-renderer` is **not** the visible Earth — at most it is a hidden geometry source for regional/event-space terrain, and only if the cel/ink pass dominates its output completely. Phase 1 ships the vector + procedural pipeline; tiles are deferred until/unless a future spike proves they survive the cel/ink pass.

**Data sources (license-clean).**
- **Natural Earth** (public domain) — coastlines, country/region polygons, populated places, lakes, rivers. 1:110m for orbital scale, 1:50m for regional, 1:10m for event-space framing. Bundled in `src/assets/earth/`; pre-converted to compact GeoJSON or binary form in a `tools/earth/` build step.
- **NASA SRTM / GMTED2010** (public domain) elevation, downsampled and stylized for regional landform silhouettes. Loaded only at the regional zoom; orbital scale is shape-only.
- **Reference imagery** for ground witness scenes is curated per event (not corpus-wide) and used as authoring reference, never composited into the visible frame.

**Engineering tasks.**

- [ ] **1.B.1** Vector-data ingestion: a `tools/earth/build-vectors.mjs` pre-build step reads Natural Earth shapefiles, simplifies to per-zoom-tier polylines + polygons, writes binary geometry to `src/assets/earth/{coastlines,countries,regions}-{110m,50m,10m}.bin`. Loader at `src/scenes/earth/vectors.ts` produces typed `Float32Array` line/poly buffers ready for instanced draw. Runtime cost: a few hundred kB per zoom tier, fetched on demand. **No raw photoreal layer.**
- [ ] **1.B.2** Earth sphere base: an icosphere (`THREE.IcosahedronGeometry`, ~20k tris at orbital LOD) carrying a TSL toon material. Vertex colors mark land/ocean/ice palette zones, looked up against the per-event palette texture (1.A.2). Land/ocean separation derived from vector polygons rasterized into a low-res mask texture at build time.
- [ ] **1.B.3** Atmospheric shell: a slightly-larger transparent sphere with a TSL fragment shader producing a stylized rim — falloff against `dot(N, V)`, palette-based color, hard band at the day/night terminator. Replaces the photoreal "haze" entirely. Scored against style bible §16.4 (graphic darkness, no NASA-photo look).
- [ ] **1.B.4** Procedural cloud band shell: third concentric sphere with animated 2-octave noise mapped to opacity. Limited band coverage (continent-scale wisps, not realistic weather). TSL noise node, animated by absolute world clock. Cel-ramp opacity, hard edges where palette dictates.
- [ ] **1.B.5** Inked coastline pass: vector coastlines extruded to thin ribbon meshes drawn in a dedicated render pass, constant pixel width (camera-distance-aware), pure-black or palette-ink color. The depth+normal Sobel outline (1.A.3 / 1.A.4) handles the silhouette of land masses; this pass adds the editorial line *inside* coastline contours and around country borders where the journalism calls for it.
- [ ] **1.B.6** Toon terminator + rim light: directional sun light with TSL-banded `dot(N,L)` (3-band ramp from 1.A.1), plus a second band at the limb for the rim. Hard light/shadow boundary on the day/night line — Invincible-style not realistic-atmospheric. Sun position driven by absolute world clock so the terminator is honest with the year-scrub UI later.
- [ ] **1.B.7** Logarithmic depth buffer enabled (`THREE.WebGPURenderer { logarithmicDepthBuffer: true }`). Verified at orbital + ground extremes per D-006. (Carried unchanged from the prior plan.)
- [ ] **1.B.8** Origin-shift: above ~50 km altitude origin = Earth center (ECEF, metres); below, origin shifts to under-camera, all geometry re-anchored to a local ENU frame. Boundary masked by short DoF bloom per D-006. Vector and tombstone meshes re-anchor in a single frame; the cel/ink pipeline runs the same in either frame.
- [ ] **1.B.9** Camera controller: orbital mode (pan/tilt/zoom) and ground mode (horizon-looking, mouselook, locked altitude). Cubic-Bezier path between modes in `(lat, lon, alt, look-at)`, ~1.5 s. (Reworded; "like Google Earth" removed — the inspiration is navigation grammar, not visual style.)
- [ ] **1.B.10** Regional zoom (10°–500 km altitude band): swap the orbital icosphere for a stylized terrain mesh — SRTM elevation downsampled to ~1 km posts, smoothed, contour-stepped into 4–6 elevation bands per palette, cel-shaded. Coastlines and borders re-render from the 1:50m vector tier. **Still no satellite imagery.**
- [ ] **1.B.11** Event-space descent (≤10 km altitude): a hand-authored or procedural local 3D scene per Phase-1 event, cel/ink-shaded, anchored to the event GPS. The geography is honest (correct lat/lon, correct elevation profile, correct major landmarks if any) but the surface is illustrated, not photographed. For Bhopal: the plant silhouette + immediate streets at stylized fidelity. For Bengal 1943: a representative riverine landscape clip. For the chronic-event slot: the legislative façade silhouette as the witness anchor.
- [ ] **1.B.12** Acceptance test: spin Earth, zoom from orbital → regional → event-space → ground witness, return to orbital. No precision artifacts at any zoom (verifies 1.B.7 / 1.B.8). No photoreal frame at any altitude (verifies D-013). Score the orbital, regional, and ground frames against style bible §14 rubric **and** §16.1 hard law. Average ≥ 4.3, no sub-4 in silhouette / impact / sincerity, **and zero off-style frames** (any frame that reads as Google Earth / Cesium / satellite is a hard reject regardless of average).

**Decisions deferred (re-open if 1.B.10 / 1.B.11 hit walls).**
- Whether `3d-tiles-renderer` returns as a hidden geometry source for event-space terrain when authoring-from-scratch is too costly per event. Default for Phase 1: no tiles. If Phase 2 corpus density makes per-event hand authoring untenable, re-spike tiles-as-hidden-source under §16.1.
- Whether regional terrain uses SRTM elevation or stylized fully-procedural landforms. Default: SRTM, downsampled and stepped. If the elevation mesh fights the cel pipeline, drop to authored landform silhouettes per region.

### 1.C — Reaper intro

- [ ] **1.C.1** SVG-derived black silhouette mesh on fullscreen ortho camera, parchment background, red rim on scythe blade.
- [ ] **1.C.2** Idle: subtle shoulder breath + slow zoom on hooded face.
- [ ] **1.C.3** Click → scythe sweep ~0.4s arc with motion-blurred trail.
- [ ] **1.C.4** Wipe transition: fragment shader masking by screen-space distance from blade arc reveals globe behind.
- [ ] **1.C.5** Audio: low metallic shing + impact thud + ambient wind that persists into Earth scene.
- [ ] **1.C.6** Reaper dissolves to ash particles after globe visible.
- [ ] **1.C.7** **Critical:** every WebGPU pipeline + shader needed for the whole experience is compiled and warmed during this 3-second sequence. No first-use stalls later.
- [ ] **1.C.8** Acceptance test: full sequence ≤3 seconds, no jank, audio synced to motion, no flashes of unstyled content. Score against rubric.

### 1.D — Tombstones + data binding

- [x] **1.D.1 (DONE 2026-04-26)** Taxonomy + timeline parsers (TS): `src/data/parse.ts` produces typed `EventRecord[]` and `TimelineRow[]` from the canonical markdown. Pure functions, no I/O. `src/data/load.ts` wires it through Vite `?raw` and asserts validity at runtime. `tools/data/validate.mjs` is the offline validator — wired into `npm run build` and exposed as `npm run validate-data`. Strict: no silent coercion, fails loudly. Verified counts: 103 taxonomy rows, 256 timeline rows, 0 duplicate ids, 0 broken timeline refs, 0 malformed.
- [ ] **1.D.2** GPS → ECEF placement: tombstone at the discrete coordinate, or for chronic events, at the "presiding pseudomurderer" coordinate (design-spec §2). Schema must capture which it is.
- [ ] **1.D.3** Tombstone mesh: cel-shaded, single shape, palette-recolorable by category. Pulse animation = scale sin-wave. Magnitude → pulse rate or size (decide in 0.5).
- [ ] **1.D.4** Hover/click affordance with style-bible-compliant outline emphasis.
- [ ] **1.D.5** Three Phase-1 events selected covering the spectrum (one each):
  - Discrete event with point GPS — *Bhopal, 1984* (industrial disaster)
  - Distributed/chronic at pseudomurderer location — *to be picked from taxonomy §10–17 once parsed*
  - War / mass-casualty event — *to be picked, candidate: Bengal Famine 1943*
- [ ] **1.D.6** Acceptance test: spinning Earth shows three pulsating tombstones at correct GPS, click zooms to ground view, metadata available.

### 1.E — Pile physics (the load-bearing risk)

This is where the project lives or dies. Spike it early. If AVBD-WebGPU does not hold up, we *must* know before sinking weeks into surrounding work.

- [ ] **1.E.1** Spike: clone Triglav `webphysics` reference implementation. Run the demo. Verify Chrome works, document Firefox/Safari status as of build date.
- [ ] **1.E.2** Fork into our repo as `src/physics/avbd/`. Strip demo, keep solver core.
- [ ] **1.E.3** Wrap as a TS API: `createSolver({ maxBodies, gravity })`, `addBody({...})`, `step(dt)`, `getPositions(): Float32Array`. Storage buffers shared with renderer instanced mesh — no copy.
- [ ] **1.E.4** Add ragdoll joint constraints on top of AVBD scaffolding (deep-dive §1, §3 — PBD distance + joint constraints, low joint stiffness, critical damping for Boneless-Girl floppiness).
- [ ] **1.E.5** Hero ragdoll model in Blender: ~2k tris, ~18 bones, palette-zone vertex colors, hand-rigged. Single base mesh; variants come from palette swaps. (Deep-dive §12 risk #5.)
- [ ] **1.E.6** LOD ladder per deep-dive §3:
  - Tier 0 (≤32, Rapier): hero ragdoll in flight
  - Tier 1 (≤1024, AVBD): recently impacted, still settling
  - Tier 2 (≤20k, AVBD broad-phase, capsule cluster): settled mass
  - Tier 3 (≤100k, instanced + GPU displacement): distant / orbital
  - Tier 4 (≤10M, point sprites with normal-mapped imposters): statistical
  - Phase 1 implements 0–2; tiers 3–4 in Phase 2.
- [ ] **1.E.7** Tier-promotion logic: ragdoll in flight = Rapier; on first contact with the pile, promote to AVBD-WebGPU; after ~3s settled, demote to Tier 2 capsule cluster.
- [ ] **1.E.8** Pile stability test: drop 500 bodies onto a plane. After 5 seconds: angle of repose visible, no jitter, no drift, no explosions when a bottom body is poked. **This is the gate. If it fails, fall back per risk register §12 #1 and re-scope.**
- [ ] **1.E.9** Mass coherence test: drop 100 more on top of a settled 500. Bottom layer compresses observably. Top settles into the shape.
- [ ] **1.E.10** Acceptance test: pile looks like *a pile of bodies*, not a beach-ball pit. Watch silently for 30 seconds — no comedy. Score subjectively against README-First "off-track indicators."

### 1.F — Witness sequence (the moment)

- [ ] **1.F.1** "Animate/play" button at ground level, style-bible compliant.
- [ ] **1.F.2** Per-casualty body emission: ballistic launch from ground spot, parabolic arc trajectory, velocity scaled to feel weighted (not popcorn).
- [ ] **1.F.3** Arc → impact → join pile via tier-promotion (1.E.7). Impact frame effect: 2–4 frame freeze, chromatic aberration, time dilation, mass-calibrated screen shake (deep-dive §4.4).
- [ ] **1.F.4** Per-impact spatial audio: positioned wet thud + cloth scrape + bone-on-bone layer. Beyond ~16 simultaneous, collapse to a single scaled "impact bed" (deep-dive §9).
- [ ] **1.F.5** Pacing: bodies arrive at a rate matched to event annualized toll (timeline.md), with an interactive scrub speed multiplier. Default speed should not be cartoon-fast.
- [ ] **1.F.6** Aftermath: when emission stops, motion settles, only wind on cloth, distant ambient remains. Do not fade; let the silence land.
- [ ] **1.F.7** Acceptance test: run a full Bhopal sequence start-to-finish. No bouncing, no comedy, no stuttering during accumulation. A first-time viewer (find one) reports a felt response in the chest, not "cool demo." If they say "ragdolls" or "characters", we have failed and must iterate.

### 1.G — Collect → orbital ring (Phase 1 minimum)

- [ ] **1.G.1** End-of-event highlight effect on the pile: glow + outline emphasis + Invincible-style impact frame.
- [ ] **1.G.2** Click → bodies fly up, dissolve into Tier 3 instanced ring at ~500 km equivalent altitude, single elliptical inclined ring per event.
- [ ] **1.G.3** Ring uses log-compressed instancing where 1 instance = 10ⁿ deaths; n adapts as ring grows (deep-dive §8). Legend updates accordingly.
- [ ] **1.G.4** Zoom-out from ground re-enters orbital camera; ring is visible.
- [ ] **1.G.5** Phase 1 ring shows just the events visited (no historical pre-fill). Hover reveals event metadata card.

### 1.H — Audio bed (Phase 1: single composed pass, not full score)

- [ ] **1.H.1** Howler + Web Audio Panner setup. Spatial bus for body impacts. Ambient bus for wind / distant atmosphere.
- [ ] **1.H.2** Foley placeholder library: wet thuds, cloth, bone-stick-in-bag — record or source a temp set; commissioned final pass in Phase 2.
- [ ] **1.H.3** Orbital ring sub-audible bass tone (deep-dive §9).
- [ ] **1.H.4** No drums, no rhythmic cues, ever.

### Phase 1 exit criteria (all must hold)

- 60 FPS on RTX 3060-class desktop GPU at full Phase-1 load.
- 99th-percentile frame time ≤25 ms.
- Initial load → Reaper ≤4 s on cable broadband.
- Reaper → interactive globe ≤2 s.
- First tombstone zoom-in → ground interactive ≤3 s.
- Pile physics passes 1.E.8 / 1.E.9 / 1.E.10 *unanimously*.
- Cel-render acceptance frames score ≥4.3 average against §14 rubric, no sub-4 in silhouette / impact / sincerity.
- One full Bhopal witness sequence reviewed and approved.

---

## Phase 2 — Full coverage (only after Phase 1 exit criteria all green)

Scope is **total**: every event in `BODYCOUNT-taxonomy.md`, every annual entry in `BODYCOUNT-timeline.md`. Decomposition kept light intentionally; we will re-plan after Phase 1 reveals what changed.

- [ ] All 17 taxonomy categories represented.
- [ ] **Every discrete event in `BODYCOUNT-taxonomy.md` placed** (no curation, no "top N" — full corpus).
- [ ] **Every chronic category** has a presiding-pseudomurderer tombstone with full witness sequence calibrated to its annualized toll.
- [ ] Annualized timeline scrubber: linear + jump-to-event modes (resolves design-spec open question).
- [ ] Orbital ring grows / contracts honestly with timeline scrub across the full 1206–2024 range.
- [ ] Tier 3 + Tier 4 LODs implemented for full historical scope (~10⁸–10⁹ deaths).
- [ ] Commissioned single-composer score integrated, dynamically mixed by zoom/scrub.
- [ ] Per-category palette set finalized (war earth-tones, famine pale, industrial oil-streaked, …).
- [ ] Re-score every shipped event against §14 rubric. Anything below 4.3 is fixed, never silently dropped.
- [ ] Every event has a witness-sequence content review (factual, tonal, source-citation) — this is the journalism layer; it is not optional.

---

## Phase 3 — Depth & polish (ongoing)

- [ ] Cloth simulation on pile residents (Tier 1).
- [ ] Procedural costume tearing on impact (UV tear lines triggered by impulse).
- [ ] Damage decals on environment via screen-space decals.
- [ ] WebGL2 fallback path: Rapier-only, capped body counts, Tier 3 disabled, graceful degradation messaging.
- [ ] Mobile / tablet performance pass.
- [ ] Accessibility: keyboard nav, reduced-motion mode, screen-reader-friendly fallback narrative.
- [ ] WebXR scoping for Quest 3 / Steam Frame.

---

## Open decisions (block on user input where noted)

1. **Tombstone magnitude encoding** (design-spec open Q): size, pulse rate, both? *Recommendation:* pulse rate encodes magnitude (more legible at orbital scale where size compresses); size held constant at LOD 0–1, fades by distance only.
2. **Distributed-event "pseudomurderer" location selection rules.** Taxonomy §10–17 needs explicit GPS for each. **Decision (locked):** extend `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md` to a single canonical schema that the data parser reads as ground truth. The doc IS the schema. Required columns/fields per row: `id`, `category`, `name`, `location_kind` (`discrete` | `pseudomurderer`), `gps_lat`, `gps_lon`, `gps_polyline?`, `start_year`, `end_year`, `low_estimate`, `mid_estimate`, `high_estimate`, `palette_id`, `source_refs`. Doc PR is the first concrete piece of work for Phase 1 (precedes 1.D), runs in parallel with Phase 0 scaffolding.
3. **Scale calibration** (design-spec open Q): when does 1 body = 1 death vs. 1 body = 10ⁿ deaths? *Recommendation:* always 1:1 inside the witness sequence; log-compression only applies to the orbital ring (deep-dive §8 already commits to this — confirming for the record).
4. **Mobile/XR posture.** *Recommendation:* web-first, XR as Phase 3 stretch — confirms deep-dive §11 staging.
5. **Ring physics:** decorative orbits, or inter-event gravitational interaction? *Recommendation:* decorative. The point of the ring is accumulation, not n-body simulation; gravity drama would draw attention away from the subject.
6. **Three Phase-1 events:** Bhopal is locked; second (chronic) and third (war/famine) still need picking. *Recommendation:* tobacco (chronic, modern, HQ in Richmond/Winston-Salem — emotionally distant) + Bengal 1943 (war-adjacent famine, taxation root — clean force-vector for the user).

---

## Risk register (carried from deep-dive §12, plus our additions)

1. **AVBD-WebGPU is bleeding edge.** Mitigation: 1.E spike happens *first* in Phase 1; gate is 1.E.8.
2. ~~Google 3D Tiles licensing / billing.~~ **Resolved by D-013 (2026-04-26).** Phase 1 ships vector + procedural Earth from public-domain Natural Earth + SRTM data. No Google API billing surface. Tiles are a deferred option for hidden geometry source only; if reintroduced, the licensing risk returns scoped to that use.
3. **Browser WebGPU coverage.** Mitigation: WebGL2 fallback in Phase 3, Phase 1 ships Chrome/Edge/Safari-stable only.
4. **Floating-point precision at planetary scale.** Mitigation: log-depth + origin-shift (1.B.4 / 1.B.5); explicit precision tests at every transition boundary.
5. **Body-model authoring bottleneck.** Mitigation: 1.E.5 done early; one good base + palette variants beats many bespoke models.
6. **Aesthetic drift (ours).** Mitigation: every shipped asset scored against §14 rubric. Any sub-4 score in silhouette / impact / sincerity is a hard reject, not a "fix later."
7. **Subject-fidelity drift (ours).** Mitigation: the README-First disposition is read at the start of every working session. Any work that produces "cool demo" responses is reset.

---

## Workflow rules in force (CLAUDE.md)

- Plan-first for any non-trivial change; this file is the live plan.
- Lessons captured in `tasks/lessons.md` after every correction or surprise.
- Demand elegance for non-trivial work; pause and ask "is there a more elegant way?" before presenting.
- Verification before done: every checkbox above has an acceptance criterion. No checkbox flips without it.
- Subagents used liberally for research / parallel investigation, not for shipping decisions.
- If something goes sideways: stop and re-plan in this file before continuing.

---

## Review section

### 2026-04-25 — Phase 0 scaffold landed

Repo, Vite/TS strict, deps pinned (`three ^0.184.0`, `3d-tiles-renderer ^0.4.24`, `@dimforge/rapier3d-compat ^0.19.3`, `howler ^2.2.4`), dir layout, decision log D-001…D-011, CI workflow, capability gate, perf HUD all landed. `vite build` 129 ms / 3.12 kB JS. `npm run typecheck` and `npm run lint` clean. Browser-side live verification of capability gate + HUD pending user run on `localhost:5173`.

### 2026-04-26 — Phase 0.0 schema cycle complete; doctrine pivot to state-legislative primary

User issued state-legislative-primary doctrine (codified D-012, extending D-011): "epicenters of distance-distributed pseudomurder should be state legislative centre most culpable, with visible references (corporate branding, transplanted headquarters, etc.) to corporate partners in crime." Inline-edit-with-backup policy clarified — `archive/<doc>.original-YYYY-MM-DD.md` is the receipt; backups for 2026-04-25 already in place.

Cascaded changes landed in one session:
1. `tasks/decisions.md` — D-012 added; D-011 retained.
2. `tasks/lessons.md` — first entry: state-legislative-primary default, why corporate-HQ-as-primary was the wrong call.
3. `tasks/chronic-gps-proposals.md` — rewritten v1→LOCKED; ~22 chronic rows now carry US Capitol / Bundestag / NPC Beijing / Texas State Capitol / Indian Parliament / Russian State Duma / Australian Parliament / IMF / World Bank primaries with corp + harm accomplices.
4. `BODYCOUNT-taxonomy.md` — full schema rewrite. ~80 event rows across §1–§17 carry the 15-column shape. Narrative interstitials preserved (mechanism summaries, pattern-recognition section, pseudomurder 6-step structure, automobile pseudomurder narrative). Analytical tables (spatial-density rankings, deaths/day rankings, civilian-ratio trajectory, slow-violence revised total) retained; the parser ignores them per schema contract.
5. `BODYCOUNT-timeline.md` — full schema rewrite. Era-grouped per-year rows for discrete events + decadal markers for chronic causes; aggregate-by-era table retained as documentation snapshot. Schema-locked `taxonomy_id | year | annual_low | annual_mid | annual_high | notes`. Every `taxonomy_id` referenced exists in the taxonomy.

Phase 0.0 is **DONE**. The data layer (1.D parser) is unblocked.

### Open verification gates carrying forward

- Browser-side boot of capability gate + perf HUD (Phase 0.7/0.8) — needs live verification on `localhost:5173`.
- Schema parser (Phase 1.D.1) — when implemented, must not silently coerce on missing accomplices fields and must fail the build on broken `taxonomy_id` refs.
- Tombstone clustering at US Capitol — Phase 2 visualization detail; must support stacked tombstones with marker-cluster mode at orbital scale and slight GPS jitter at ground level so the user can navigate between primaries on the same legislative seat.

### Next active work

Phase 1 unblocked across 1.A (cel pipeline), 1.B (Earth tiles), 1.C (Reaper), 1.D (parser), 1.E (AVBD spike — load-bearing risk per deep-dive §12 #1). Per the project disposition, 1.E spike runs first because if AVBD-WebGPU does not hold up, the rest needs to know early. 1.A can run in parallel without data dependency.

### 2026-04-26 — Photorealism prohibition + Phase 1.D parser landed

**Doctrine patches (Priority A/B):**
- Style bible §16 added (no-photorealism law, human-form-across-scale, orbital collation rule, space background rule, Reaper Eye Counter doctrine). Existing §16 "Final reduction" renamed to §17.
- README-First.md updated: photorealism prohibition note + Reaper Eye Counter continuity + orbit-induced collation in the introductory passage.
- BODYCOUNT-design-spec.md updated: §1a Reaper Eye Counter section added; §2 Earth section rewritten as stylized geospatial; §6/§7 rewritten — "collect into orbit" replaced by orbit-induced collation; technical-notes Earth bullet rewritten; orbital-ring open question revised.
- BODYCOUNT-technical-deep-dive.md updated: §0 bar-list rewritten to "stylized geospatial Earth"; stack-decision-matrix Earth row rewritten; §5 fully rewritten (was the worst photoreal-leaning section).
- tasks/decisions.md: D-002 marked SUPERSEDED; **D-013 added** (stylized geospatial Earth, supersedes D-002).
- tasks/todo.md: 1.B.1 wording rewritten away from "Google Photorealistic 3D Tiles".
- BODYCOUNT-schema.md known-finding #1 corrected (line 15 no longer implies timeline tables share the 15-column shape).
- All edited docs backed up to `archive/<file>.original-2026-04-26.md` per inline-edit policy.

**Code (Priority C — Phase 1.D.1):**
- `src/data/parse.ts` — pure parser. Types: `Category`, `LocationKind`, `AccompliceKind`, `GpsPoint`, `Accomplice`, `EventRecord`, `TimelineRow`, `ValidationIssue`, `ParseStats`, `ParseResult`. Validates every required field; rejects malformed rows; collects all errors before throwing. Cross-doc validation: every `taxonomy_id` referenced in timeline must exist in taxonomy. `splitTopLevel` respects paren depth so accomplice cells can embed parentheticals containing `;`.
- `src/data/load.ts` — Vite `?raw` runtime loader; calls `parseCorpus` + `assertCorpusValid`; cached. Wired into `src/main.ts` boot.
- `tools/data/validate.mjs` — standalone Node validator (no deps). Mirrors the strict checks. Reports counts; non-zero exit on any issue.
- `package.json`: added `validate-data` script; `build` now runs validation first.

**Surgical data fix:**
- `BODYCOUNT-taxonomy.md` line 382 (opioid-overdose-us): removed malformed accomplice entry `corp:Sackler family residences (multiple)` (no GPS, redundant with `corp:Purdue Pharma (historical)` already in the same row). Backup: `archive/BODYCOUNT-taxonomy.original-2026-04-26.md`.

**Verification:**
```
npm run validate-data    103 taxonomy rows, 256 timeline rows, 0 dupes, 0 broken refs, 0 malformed
npm run typecheck        clean
npm run lint             clean
npm run build            clean — 123 ms, 120.58 kB JS / 42.83 kB gz (markdown corpus now bundled via ?raw)
```

**Open verification gates carrying forward:**
- Browser-side boot of capability gate + perf HUD + corpus-load (Phase 0.7/0.8 + 1.D.1) — needs live verification on `localhost:5173`. Corpus parsing now runs at first frame; broken data throws CorpusValidationError before WebGPU init.
- Phase 1.D.2–1.D.6 (GPS→ECEF placement, tombstone mesh, hover/click, three-event picks, acceptance test) still open — all unblocked by the parser.

**Next active work**: 1.E AVBD spike remains the load-bearing risk; 1.A cel pipeline can proceed in parallel; **1.B Earth replanned in this session under D-013** — see 1.B.1–1.B.12 above (vector + procedural pipeline, public-domain data, no photoreal tiles in the visible frame).

### 2026-04-26 — Browser verification + code split + 1.B replan (post-Phase-1.D follow-on)

**Browser verification (resolves "boot of capability gate + perf HUD + parser hand-off has never been opened in a real browser"):**
- Started `npm run dev` and navigated headless Chromium to `http://localhost:5173/?perf=1` via `/browse`.
- Console output captured live: `corpus: 103 taxonomy rows, 256 timeline rows` (matches validator exactly — runtime parse is identical to the offline validator).
- WebGPU capability gate fired correctly on the headless adapter-less environment, displaying `unsupported — No WebGPU adapter available (likely a missing/blocked discrete GPU).` in the boot status. Screenshot saved.
- Network: `BODYCOUNT-taxonomy.md?import&raw` and `BODYCOUNT-timeline.md?import&raw` fetched as separate ~80 kB / ~31 kB resources via the code-split corpus chunk; main entry stays small.
- Phase 0.7/0.8 + 1.D.1 are now live-verified. Live verification of perf HUD requires a WebGPU-capable browser (carried forward).

**Code split (resolves "build size jumped from ~3 kB to ~120 kB"):**
- `src/main.ts` now dynamic-imports `./data/load.ts` in parallel with `detectCapability()`. Vite emits two chunks:
  - `dist/assets/index-*.js` — **4.48 kB** (2.12 kB gz) — boot + WebGPU detect + perf HUD
  - `dist/assets/load-*.js` — 117.46 kB (41.33 kB gz) — corpus parser + bundled markdown
- First-paint chunk is back near the original 3 kB; the corpus arrives in parallel with WebGPU detection. Streaming-from-network re-deferred until corpus exceeds ~500 kB raw (currently 109 kB raw across taxonomy+timeline; well within budget for Phase 2).

**1.B replan under D-013 (resolves "Phase 1.B Earth work needs replanning before any code lands"):**
- 1.B section rewritten as 1.B.1–1.B.12 around the stylized-geospatial pipeline (Natural Earth vectors + SRTM elevation + procedural cloud/atmosphere shells + cel/ink shading at every zoom).
- Risk-register #2 (Google 3D Tiles licensing) marked resolved by D-013 — Phase 1 ships on public-domain data, no billing surface.
- Two decisions explicitly deferred: tiles-as-hidden-source reintroduction, SRTM-vs-procedural for regional terrain. Both re-openable if Phase 2 authoring cost forces it.

**Verification:**
```
npm run validate-data    103 / 256 / 0 / 0 / 0
npm run typecheck        clean
npm run lint             clean
npm run build            clean — index 4.48 kB, load 117.46 kB (41.33 kB gz)
browser at /?perf=1      corpus parsed, capability gate displayed (screenshot saved)
```
