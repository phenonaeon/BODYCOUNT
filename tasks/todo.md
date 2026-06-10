# BODYCOUNT — Build Plan

*Working plan for the code team. Per CLAUDE.md: verify before implementation, mark items complete only after proven, ruthlessly elegant, no eighty-percent work.*

**Version:** 0.2 — re-planned 2026-06-09 (Fable-5 review). v0.1 preserved in full at git `5b04537`.
**Source documents:** `README-First.md`, `BODYCOUNT-design-spec.md`, `BODYCOUNT-technical-deep-dive.md`, `BODYCOUNT-style_bible.md`, `BODYCOUNT-taxonomy.md`, `BODYCOUNT-timeline.md`

---

## Disposition (re-stated so we don't drift)

- **Efficiency under total rigor.** Doctoral-thesis-level work of visual and journalistic art. No padding, no make-work, no shortcuts.
- Done right beats done fast. Eighty-percent quality on this subject reads as disrespect.
- **All events in the taxonomy and timeline are mandatory for final ship** (D-010). Phase 1 vertical slice uses 3 representative events; Phase 2 carries the full corpus.
- Greenlight threshold (style bible §14): asset average ≥ 4.3, no score below 4 in silhouette clarity / impact legibility / emotional sincerity.
- Visual floor: `bruno-simon.com`. Photorealism prohibited (D-013, style bible §16).
- Levity is failure. If a body looks funny, the physics is broken, regardless of correctness.
- **The pile is the project.** If the pile fails, the project fails.
- **Clarification added 2026-06-09:** the no-80% law governs what *ships*, not what *scaffolds*. Gray-box internal milestones (M0, M1 below) are explicitly allowed to be ugly. Nothing public ships until it clears the §14 rubric at M2. Gold-plating a subsystem before the end-to-end thread exists is its own form of drift.

---

## 2026-06-09 review findings (what forced v0.2)

1. **The repo had zero commits.** Six weeks of work, untracked, while the inline-edit policy assumed "git is the version log." Fixed this session (`5b04537`). Phase 0.1's ✅ was a false done.
2. **Admin gravity, again.** The AVBD spike — flagged as the load-bearing risk in v0.1, in both lessons.md entries, and in RESUME.md — sat untouched from 2026-04-26 to 2026-06-09. Every artifact produced since the lesson was written has been a document. The re-plan itself is the last permitted admin act: **this file does not get structurally edited again until M0 has a verdict** (checkbox flips and review-log appends excepted).
3. **External facts moved in our favor.** WebGPU now ships by default in Chrome, Edge, Firefox 141+ (Windows), and Safari 26 (~82% global coverage). Risk #3 downgraded; WebGL2 fallback demoted to "evaluate against telemetry." Triglav `webphysics` confirmed alive (github.com/jure/webphysics): Chrome-only proof-of-concept implementing AVBD Algorithm 1 — LBVH broad phase, warm-started contacts, graph-colored primal solves, dual/stiffness updates. Real, but a single-author PoC: **ragdoll joint constraints are not in upstream; they are our extension and must be budgeted as such.**
4. **v0.1 structure buried the slice.** Phase 1 was organized by subsystem (1.A–1.H), inviting depth-first completion of each front. Re-sequenced below as a milestone ladder: gate → thread → standard. Earth section split into core (thread) and extended (standard); hero Blender model pulled off the critical path (capsule proxies carry the physics gate).
5. **Open decisions sat open for six weeks with recommendations already attached.** Locked as defaults below. Veto window open — no code is written against any of them yet, so reversal cost is zero today.

---

## Phase 0 — DONE (closeout)

- [x] **0.0a/b/c** Schema spec, chronic-GPS picks (D-012 locked), source-doc schema rewrite. Validator green: 103 taxonomy rows, 256 timeline rows, 0 dupes, 0 broken refs, 0 malformed (re-verified 2026-06-09).
- [x] **0.1–0.8** Git init, Vite+TS strict scaffold, pinned deps, directory layout, decision log, CI workflow, WebGPU capability gate, perf HUD. Browser-verified 2026-04-26 (headless: corpus parse + capability gate; HUD needs a WebGPU browser, carried to M0 where one is required anyway).
- [x] **0.9** Baseline commit (2026-06-09, `5b04537`). Repo-local git identity set. **Standing order: commit at every green checkpoint from now on.**
- [ ] **0.10** Push to GitHub remote; prove CI green. Not a blocker — park until the user wants the repo public/remote. Only open Phase-0 item.

---

## Locked defaults (2026-06-09) — formerly "Open decisions"

Locked by the Fable-5 review per v0.1's own recommendations. **User veto flips any of these at zero cost until code lands against them.**

1. **Tombstone magnitude → pulse rate.** Size constant at LOD 0–1, fades by distance only. (More legible at orbital scale.)
2. **Scale calibration:** 1 body = 1 death inside every witness sequence, always. Log-compression (1 instance = 10ⁿ) applies only to the orbital ring. (Deep-dive §8 already committed to this.)
3. **Web-first; XR is a Phase 3 stretch.** (Confirms deep-dive §11.)
4. **Ring orbits are decorative.** No n-body interaction; the ring is accumulation, not spectacle.
5. **Phase-1 events locked:**
   - `bhopal-1984` — discrete industrial disaster, point GPS.
   - `tobacco-global` — chronic, US Capitol primary per D-012, branded corp accomplices. Exercises the full doctrine + DC clustering.
   - `bengal-famine-1943` — war-adjacent famine, polygon at Bengal, Westminster as `state:` accomplice. Clean force-vector.
6. **WebGL2 fallback demoted:** from "Phase 3 committed" to "Phase 3, evaluate against real telemetry." WebGPU is now default-on across all major desktop browsers; the fallback may be dead weight. Decide with data.

---

## Phase 1 — Vertical slice, re-sequenced as a milestone ladder

Subsystem numbering (1.A–1.H) retained for cross-reference with v0.1 and the deep-dive; execution order is the ladder, not the alphabet.

### M0 — Pile gate (the project lives or dies here; nothing else starts until verdict)

Pure AVBD spike. No tier-promotion, no hero model, no Earth — capsule-proxy ragdolls on a plane.

- [x] **1.E.1** Clone `jure/webphysics`, run the demo in Chrome. *(DONE 2026-06-09 — pinned `96b043c` (2026-04-16). Upstream moved far past the plan's assumptions: spherical/fixed joints, springs, soft bodies, AND a complete `ragdollFactory` (10-part box/sphere ragdolls) plus a 1,000-ragdoll avalanche demo are all upstream. 1.E.4's "our extension" premise was obsolete on arrival.)*
- [x] **1.E.2/1.E.3 (spike form)** Gate scene built against the clone directly (`gate.html` + `src/gateMain.ts` on the clone's `bodycount-gate` branch) rather than vendoring first — the verdict was the information; vendoring is mechanical. Upstream `PhysicsEngine` already exposes the planned API shape (`addBody`, `step`, `getRenderBuffers()` = zero-copy storage-buffer share, `readRigidBodyStatesAsync` readback). **Clean vendor into `src/physics/avbd/` + our wrapper is now M1 work.**
- [x] **1.E.4** Ragdoll joints: upstream's spherical+fixed joints used as-is (10-part box/sphere ragdolls; capsules unnecessary — boxes are the proxy). Our work was tuning, not building: see D-014 conditions (substeps ≥ 4, dense-heap buffer budgets 64/96, dropout-prevention hazard).
- [x] **1.E.8 — THE GATE.** Run 2026-06-09, instrumented (settled fraction / speeds / pile height / spread / repose). Pile forms honestly; no tunneling, no escapes, no explosion at any point. Poke test **PASS** (local response 6.96 m/s < 15, re-settled better than before). Reference config FAILs to converge (the finding); substeps=4 converges to 77–82% settled with rim-roller residue. Full evidence in D-014.
- [x] **1.E.9** Compression: +100 ragdolls absorbed, sub-linear height growth (2.17→3.01 m for +20% mass), no destabilization. *Qualified:* bottom-cohort vertical compression unmeasurable on a 2 m pile (bottom layer already ground-flat) — re-measure on a taller pile in M1.
- [ ] **1.E.10** 30-second silent human watch — **carried to M1**: needs a visible-tab run on the user's GPU (this session's runs were headless/mirrored). Numeric proxy (angular speeds, no comedy in screenshot) looks right; the human judgment is still owed.
- [x] **M0 verdict — D-014: AVBD viable, proceed.** Three binding conditions: substeps ≥ 4 for pile scenes; pair/contact budgets ≥ 64/96 for heaps; tier-demotion (1.E.7) promoted from optimization to load-bearing settle layer (engine has no sleeping — the ~20% breathing tail is structural without it).
- **Time-box:** if the spike exceeds ~3 working sessions without a verdict, that is itself the trigger — stop and write D-014 with the data in hand.

### M1 — Thin thread (end-to-end, gray-box, ugly allowed)

One unbroken run: load → orbital Earth → click tombstone → ground → play → pile → collate to ring → zoom out. Build in this order:

**Cel pipeline, functional pass (1.A):**
- [ ] **1.A.1** TSL toon node: `dot(N,L)` → quantized 3-band ramp via `step()`. Per-light. Swappable gradient texture.
- [ ] **1.A.2** Palette texture system: 16×16 RGBA, vertex-color zone IDs. Recolor by texture swap; damage = palette overlay.
- [ ] **1.A.3** Depth + view-space normal G-buffer (WebGPU MRT, single pass). NOT inverted hull (D-005).
- [ ] **1.A.4** Post-process Sobel edge detection on depth+normal. Distance-modulated thickness. (Rubric scoring of all this waits for M2 — at M1 it just has to work, including arm-intersects-torso on a ragdoll.)

**Earth-core + camera (1.B-core; extended items moved to M2):**
- [ ] **1.B.1** Vector ingestion: `tools/earth/build-vectors.mjs` reads Natural Earth (public domain), simplifies per zoom tier, writes binary to `src/assets/earth/`. Loader → typed `Float32Array` buffers.
- [ ] **1.B.2** Icosphere Earth (~20k tris) with TSL toon material; land/ocean/ice palette zones from a build-time rasterized vector mask.
- [ ] **1.B.3** Atmospheric shell: stylized rim falloff on `dot(N,V)`, hard terminator band. No NASA-photo look (§16.4).
- [ ] **1.B.6** Toon terminator + rim light, 3-band ramp, sun driven by absolute world clock.
- [ ] **1.B.7** Logarithmic depth buffer, verified at orbital + ground extremes (D-006).
- [ ] **1.B.8** Origin-shift at ~50 km altitude boundary (ECEF ↔ local ENU), single-frame re-anchor, DoF-bloom mask.
- [ ] **1.B.9** Camera controller: orbital mode + ground mode, cubic-Bezier transition in (lat, lon, alt, look-at), ~1.5 s.
- [ ] **1.B.5** Inked coastline pass: vector ribbons, constant pixel width, editorial line inside coastline contours. *(Last of core — the thread works without it, but the orbital frame won't read as BODYCOUNT until it's in.)*

**Tombstones (1.D; parser already done):**
- [x] **1.D.1** Taxonomy + timeline parsers — DONE 2026-04-26, live-verified, validator green.
- [ ] **1.D.2** GPS → ECEF placement; chronic events at pseudomurderer coordinate per D-012.
- [ ] **1.D.3** Tombstone mesh: cel-shaded, palette-recolorable, pulse-rate-encodes-magnitude (locked default #1).
- [ ] **1.D.4** Hover/click affordance, outline emphasis.
- [ ] **1.D.6** Acceptance: spinning Earth shows the three locked events at correct GPS; click zooms to ground; metadata available.

**Witness skeleton (1.F partial) + tier plumbing (1.E remainder):**
- [ ] **1.E.6** LOD tiers 0–2 (Rapier flight / AVBD settling / capsule-cluster settled). Tiers 3–4 in Phase 2.
- [ ] **1.E.7** Tier promotion: Rapier in flight → AVBD on first pile contact → Tier-2 cluster after ~3 s settled.
- [ ] **1.F.1** Play affordance at ground level (functional; styled at M2).
- [ ] **1.F.2** Ballistic body emission: parabolic arcs, weighted velocity (not popcorn).
- [ ] **1.F.3** Arc → impact → join pile via 1.E.7. Minimal impact feedback (full impact-frame grammar at M2).

**Ring minimum (1.G partial):**
- [ ] **1.G.2** End of event → bodies transfer to instanced orbital ring (~500 km equiv altitude).
- [ ] **1.G.3** Log-compressed instancing, 1 instance = 10ⁿ deaths, adaptive n, legend.
- [ ] **1.G.4** Zoom-out re-enters orbital camera; ring visible.

- [ ] **M1 exit:** one unbroken Bhopal run end-to-end with a 500-body pile, gray-box visuals, no crashes, frame times recorded on the perf HUD. Committed and tagged `m1-thread`.

### M2 — Style pass to standard (nothing ships below this)

- [ ] **1.A.5** Cel acceptance: static cube + ragdoll T-pose, crisp outlines incl. intersections. **§14 rubric ≥ 4.3, no sub-4 in silhouette/impact/sincerity.**
- [ ] **1.E.5** Hero ragdoll in Blender: ~2k tris, ~18 bones, palette-zone vertex colors. Replaces capsule proxies in Tiers 0–1. Single base mesh; variants by palette.
- [ ] **1.B.4** Procedural cloud band shell (2-octave noise, cel-ramp opacity, continent-scale wisps).
- [ ] **1.B.10** Regional zoom terrain: SRTM elevation → ~1 km posts → 4–6 contour-stepped bands, cel-shaded. *(Deferred decision carried: if elevation fights the cel pipeline, drop to authored landform silhouettes.)*
- [ ] **1.B.11** Event-space scenes for the three locked events: Bhopal plant silhouette + streets; Bengal riverine landscape; US Capitol façade as the tobacco witness anchor.
- [ ] **1.B.12** Full zoom acceptance: orbital → regional → event-space → ground → return. No precision artifacts. **§14 ≥ 4.3 AND §16.1 zero off-style frames (any Google-Earth-looking frame is a hard reject regardless of average).**
- [ ] **1.C.1–1.C.8** Reaper intro, complete: silhouette, idle breath, scythe sweep, wipe transition, audio, ash dissolve, **full-pipeline shader warm-up during the 3-second sequence (1.C.7)** — built at M2 because warm-up needs the final shader population to exist. Sequence ≤ 3 s, no jank, rubric-scored.
- [ ] **1.F.3-full** Impact frame grammar: 2–4 frame freeze, chromatic aberration, time dilation, mass-calibrated shake (deep-dive §4.4).
- [ ] **1.F.4** Per-impact spatial audio: wet thud + cloth + bone layer; collapse to scaled impact bed beyond ~16 simultaneous.
- [ ] **1.F.5** Pacing from timeline data; scrub multiplier; default speed not cartoon-fast.
- [ ] **1.F.6** Aftermath: emission stops, motion settles, wind on cloth only. Do not fade; let the silence land.
- [ ] **1.G.1** End-of-event highlight: glow + outline emphasis + impact frame.
- [ ] **1.G.5** Ring hover reveals event metadata card. Phase 1 ring shows visited events only.
- [ ] **1.H.1–1.H.4** Audio bed: Howler + Panner buses, foley placeholder library, ring sub-bass tone, **no drums, no rhythmic cues, ever.**
- [ ] **1.F.7** First-time viewer test: full Bhopal sequence, cold viewer, felt response in the chest. "Ragdolls"/"characters"/"cool demo" = fail, iterate.

### M3 — Phase 1 exit criteria (all must hold; unchanged from v0.1)

- [ ] 60 FPS on RTX 3060-class desktop at full Phase-1 load; 99th-percentile frame time ≤ 25 ms.
- [ ] Load → Reaper ≤ 4 s on cable broadband; Reaper → globe ≤ 2 s; tombstone → ground ≤ 3 s.
- [ ] Pile physics 1.E.8/.9/.10 passed unanimously (with hero model, not just capsules).
- [ ] Cel acceptance frames ≥ 4.3 average, no sub-4 in silhouette/impact/sincerity.
- [ ] One full Bhopal witness sequence reviewed and approved.

---

## Phase 2 — Full coverage (only after M3 all green; re-plan then)

Scope is total (D-010): every taxonomy event, every timeline year. Kept light deliberately — Phase 1 will change what we know.

- [ ] All 17 categories; every discrete event placed; every chronic category with presiding-pseudomurderer tombstone + calibrated witness sequence.
- [ ] DC clustering: marker-cluster at orbital scale, GPS jitter at ground level (D-012 carries ~18 primaries at US Capitol — the clustering IS the journalism).
- [ ] Timeline scrubber (linear + jump-to-event); ring grows/contracts honestly across 1206–2024.
- [ ] Tiers 3–4 LOD for ~10⁸–10⁹ deaths.
- [ ] Commissioned score, dynamically mixed; per-category palette set finalized.
- [ ] Re-score everything against §14; sub-4.3 is fixed, never silently dropped.
- [ ] Per-event content review (factual, tonal, source-citation) — the journalism layer is not optional.

## Phase 3 — Depth & polish (ongoing)

- [ ] Cloth sim on pile residents; costume tearing; environment decals.
- [ ] WebGL2 fallback **if telemetry warrants** (locked default #6).
- [ ] Mobile/tablet pass; accessibility (keyboard nav, reduced-motion, screen-reader narrative); WebXR scoping.

---

## Risk register v0.2

1. **AVBD-WebGPU is bleeding edge.** Unchanged; M0 gates everything. *New sub-risk:* upstream is a single-author, Chrome-only PoC and ragdoll joints don't exist in it. Mitigation: vendor a pinned commit, treat the fork as ours, budget 1.E.4 as original work.
2. ~~Google 3D Tiles licensing.~~ Resolved by D-013.
3. **Browser WebGPU coverage — DOWNGRADED 2026-06-09.** Default-on in Chrome, Edge, Firefox 141+ (Windows), Safari 26; ~82% global. Mobile fragmented. WebGL2 fallback now telemetry-gated.
4. **FP precision at planetary scale.** Unchanged: log-depth + origin-shift + explicit boundary tests.
5. **Body-model authoring bottleneck — EASED.** Off the critical path: capsule proxies carry M0/M1; hero model lands at M2.
6. **Aesthetic drift.** Unchanged: §14 scoring, sub-4 = hard reject.
7. **Subject-fidelity drift.** Unchanged: README-First read every session; "cool demo" response = reset.
8. **NEW — Admin gravity / planning recursion.** Evidence: the load-bearing spike sat "next" for six weeks while documents accumulated and the repo went uncommitted. Mitigation: SANITY.md hard rule (~15% admin budget); next session opens with 1.E.1, code first; this plan is structurally frozen until D-014 exists.

---

## Workflow rules in force (CLAUDE.md + additions)

- Plan-first; this file is the live plan — and it is frozen except checkboxes/review-log until M0 verdict.
- Lessons captured in `tasks/lessons.md` after every correction or surprise.
- Verification before done: no checkbox flips without its acceptance criterion.
- **Commit at every green checkpoint.** Git is the version log now, for real. `archive/` backups remain for source-doc rewrites only.
- Subagents for research/parallel investigation, not shipping decisions.
- If something goes sideways: stop and re-plan here before continuing.

---

## Review log

*Entries before 2026-06-09 compressed; full text in git `5b04537` (tasks/todo.md v0.1).*

- **2026-04-25** — Phase 0 scaffold landed (repo, Vite/TS, deps, decisions D-001…D-011, CI, capability gate, perf HUD).
- **2026-04-26 (a)** — Schema cycle complete; D-012 state-legislative-primary doctrine; taxonomy + timeline rewritten to schema.
- **2026-04-26 (b)** — Photorealism prohibition (D-013, style bible §16); Phase 1.D parser landed and verified (103/256/0/0/0).
- **2026-04-26 (c)** — Browser verification (headless), code split (4.48 kB first paint + 117 kB corpus chunk), 1.B replanned under D-013.

### 2026-06-09 — Fable-5 review and re-plan (v0.1 → v0.2)

**Verified before re-planning:** `npm run validate-data` green (103 taxonomy / 256 timeline / 0 issues), `npm run typecheck` clean, `housing-financialization-market` loose end confirmed already resolved (row gone from taxonomy — RESUME.md flag closed).

**Found and fixed:** repo had zero commits since `git init` six weeks ago. Repo-local identity set; baseline committed (`5b04537`, 50 files, 9,226 lines).

**External re-check:** `jure/webphysics` alive and confirmed as AVBD Algorithm 1 on WebGPU, Chrome-only PoC, no ragdoll joints upstream. WebGPU now default in all major desktop browsers (~82% global) — risk #3 downgraded, WebGL2 fallback telemetry-gated.

**Structural changes:** Phase 1 re-sequenced from subsystem-ordered (1.A–1.H) to milestone ladder (M0 gate → M1 thread → M2 standard → M3 exit). 1.B split into core/extended. Hero Blender model moved off the critical path (capsule proxies for the gate). Reaper intro moved to M2 (its shader warm-up requirement needs the final pipeline population). Six open decisions locked as defaults with a stated veto window. Risk #8 (admin gravity) added with the six-week spike delay as evidence. Plan structurally frozen until M0 produces D-014.

**Next action (non-negotiable, per lessons.md and risk #8):** open the next working session with 1.E.1 — clone webphysics, run the demo, in a WebGPU-capable Chrome. Code, not docs.

### 2026-06-09 (later) — M0 EXECUTED: pile gate run, D-014 verdict = AVBD viable

Same session as the re-plan; the spike followed immediately. Full evidence in `tasks/decisions.md` D-014. Summary:

- **Upstream surprise:** `jure/webphysics` @ `96b043c` already ships joints, springs, a 10-part `ragdollFactory`, and a 1,000-ragdoll avalanche demo. 1.E.4 became tuning, not building.
- **Gate scene:** `gate.html` + `src/gateMain.ts` on the clone's `bodycount-gate` branch (clone at `tools/vendor/webphysics/`, ignored by our git). Instrumented protocol: 500-ragdoll rain → settle metrics (settled %, mean/max speed, pile height, spread, repose estimate) → poke → +100 compression. `?auto=1` self-runs the whole protocol via MessageChannel pump (immune to hidden-tab rAF/timer throttling); `window.__gate` exposes step/sample/poke/drop/detail/tune for scripted runs.
- **The finding:** reference AVBD config (substeps=1) never converges a heap — plateaus ~64% settled with 6–10 m/s interior pops (timeout FAIL at t=90 s). `substeps=4` on the same live pile: max speeds halve in 1.5 s sim, converges to 77–82% settled, residue is rim-rollers. Iterations don't substitute (3× iterations at substeps=1 made it worse); `preventPenetratingNormalDropout=true` actively destabilizes (documented hazard).
- **Poke PASS, compression qualified-pass, zero tunneling/escapes/explosions across all abuse.**
- **Structural insight:** engine has no sleeping → ~20% breathing tail is unfixable in-solver. Tier-demotion (1.E.7) is therefore load-bearing for fidelity, not just perf — it IS the sleep layer. Promoted accordingly in M1 ordering.
- **Perf:** 5,001 bodies ≈ 15 ms/step GPU (substeps=1) in the one unmirrored context; ×4 at substeps=4. All other numbers taken under a 6×-mirrored preview environment — worst-case.
- **Carried open:** 1.E.10 human 30-second watch (needs visible-tab run on user GPU); clean vendor + wrapper (was 1.E.2/3) now M1; bottom-compression re-measure on a taller pile in M1.

**Environment lessons (for future browser-driven physics verification):** preview-panel pages run hidden (rAF never fires) and may be mirrored ×6 sharing one GPU — drive sims via MessageChannel pump + console-log verdicts, poll with tiny read-only evals, never leave step loops running from abandoned evals (they wedge the main thread and block HMR).

---

*"We must draw the line."*
