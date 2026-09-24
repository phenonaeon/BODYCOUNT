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
- **The M0 gate is decided: AVBD viable** (D-014). The gate spike is preserved as a patch series in `tools/perf/m0-gate-spike/`, proven to apply cleanly. **One box is still open: 1.E.10**, the human watch.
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

## ⚠ Needs your call (design, not engineering)

Default recommendations are marked. No code depends on these until M1.5, so there is time. I will not edit the design spec until you rule.

**Q1. Numbing.** 2026 studies find that compassion falls as counts rise, and that **mixing statistics with individual stories performed worst** (Lee-Robbins & Adar 2026). 1:1 mapping *does* help people comprehend scale (Lee et al. 2020). Zooming between one person and the aggregate looks promising (Chauvergne et al. 2026).
- *Recommendation:* keep 1:1 bodies. Frame the pile as **scale comprehension**, not an empathy engine. Open each site with **one identifiable life, presented on its own and kept apart from the count**, then release the count. The user can zoom from person to pile and back.
- This adds per-event content work (one sourced individual per event) to Phase 2's journalism layer.

**Q2. Floppiness vs. weight.** The design spec asks for "Boneless Girl" floppiness. The ragdoll-ethics literature (Phillips) says limb-flop and glitch are exactly what tip bodies into comedy, which is our #1 failure mode.
- *Recommendation:* **weight over flop.** Heavy damping, no bounce, no rubber limbs. Bodies land like mass, not like dolls. Keep "unsettling physicality" through settling and compression, not through flailing. Decide at the 1.E.10 watch, where you'll see it.

**Q3. Journalism surface.** *Recommendation:* adopt all of these as M2 requirements.
- A per-tombstone **source card** with count, **low–high range** (answering Cairo's "false certainty" critique of Periscopic), sources, access date, causal-chain statement and permalink.
- A public **methodology page** and **corrections log**.
- A **short, factual, non-blocking** content note. Evidence says dramatic warnings backfire.
- Constant **pause / exit / "show as number"** controls.

---

## Phase 1 — milestone ladder

### M0 close-out
- [ ] **1.E.10** 30-second silent watch of a settled pile, on your GPU in a visible tab. Apply the patches (see `tools/perf/m0-gate-spike/README.md`) or use the existing clone: `npm run dev` there, then open `/gate.html`. This also decides Q2.

### M1 — Thin thread (gray-box, end to end)

**M1.0 Foundations.** Do this first; everything else builds on it.
- [ ] Vendor webphysics `96b043c` solver core (`src/physics/`, `src/lvbh/`, `gpuLimits.ts`) into `src/physics/avbd/upstream/`. Prove it compiles and runs on **three r186**: it was written against r183, and the r185/r186 renames and `TextureSource` changes may bite. Check under `forceWebGL: true` as well; expected to fail, and we record how.
- [ ] Wrapper `src/physics/avbd/solver.ts`: `createSolver / addBody / addJoint / step / getRenderBuffers`. D-014 conditions are the defaults: substeps 4, pair budget 64, contact budget 96. `preventPenetratingNormalDropout` stays off.
- [ ] Port the gate into `tools/perf/gate/` against our wrapper. It becomes the regression harness for every physics change. **Then delete `tools/vendor/`.**

**M1.1 Island sleep — the settle layer (D-017).** This is the remaining physics risk.
- [ ] Revive upstream's GPU sleep stage (`git show 6cb1402`) against our vendored copy.
- [ ] Add persistent islands: union-find over contacts and joints; a cluster sleeps only when every member is below threshold; the whole island wakes on impulse.
- [ ] **Gate (re-runs 1.E.8 strict):** a settled 500-ragdoll heap reaches ≥ 90% asleep with max speed < 1 m/s. A new body landing wakes only its island, with no pop. Solver cost drops as the heap sleeps; record the curve. **Fail path:** JoltPhysics.js 1.1.0 prototype (D-017 §4).

**M1.2 Cel + ink pipeline (D-018).**
- [ ] `MeshToonNodeMaterial` 3-band ramp + palette-texture recolor.
- [ ] `RenderPipeline` with `mrt()`: color, packed normal, per-body ID.
- [ ] Custom TSL ink node over ID ∪ depth ∪ normal, with depth-scaled width.
- [ ] Acceptance: an arm through a torso, and two overlapping same-palette bodies, both draw clean ink lines.

**M1.3 Earth core (D-013, D-015).**
- [ ] `tools/earth/` bakes Natural Earth 5.1.2 at 10m/50m/110m into binary line/poly buffers; ink lines via `Line2NodeMaterial` or ribbons.
- [ ] Toon globe with a land/ocean mask, atmosphere rim shell and hard terminator.
- [ ] Reversed-Z + camera-relative floating origin.
- [ ] Orbital↔ground camera. Spike `GlobeControls` from 3d-tiles-renderer 0.5.3 (works on WebGPU) against our own controller. Keep whichever holds precision at both ends. If ours wins, drop the dependency.

**M1.4 Tombstones + source cards.**
- [ ] GPS → ECEF placement.
- [ ] Instanced tombstones with pulse rate encoding magnitude.
- [ ] DC clustering stub.
- [ ] Click → a **gray-box source card**: count, range, sources, from the parsed corpus. It is built now so that citation is structural, not bolted on later.

**M1.5 Witness skeleton.**
- [ ] Ground scene at Bhopal.
- [ ] Ballistic emission with Rapier 0.20 heroes (check launch speeds against the 400 u/s per-substep cap).
- [ ] Promotion to AVBD on pile contact; island sleep settles the heap.

**M1.6 Ring minimum.**
- [ ] Transfer to instanced orbital ring, log-compressed legend; zoom-out shows it.

- [ ] **M1 exit:** one unbroken Bhopal run, from orbital to tombstone to ground to pile to ring to orbital. 500 bodies, perf HUD numbers recorded, committed and tagged `m1-thread`.

### M2 — To standard (nothing ships below this)
- [ ] Hero body model: ~2k tris, ~18 bones, palette zones. Replaces box proxies.
- [ ] §14 rubric scoring on bodies, globe and ground.
- [ ] Regional terrain: GMTED2010 7.5″ (public domain), contour-stepped. Event-space scenes for the 3 events.
- [ ] Reaper intro + Reaper Eye Counter, including **full shader warm-up** during the intro.
- [ ] Impact-frame grammar, pacing from timeline data, aftermath silence.
- [ ] Web Audio bus (D-016): impact layers, impact-bed collapse, ring sub-bass. No drums.
- [ ] **Journalism surface** (Q3): source cards to standard, methodology page, corrections log, content note, pause/exit/"show as number".
- [ ] **Accessibility to WCAG 2.2 AA:**
  - reduced-motion mode (static settled pile or ring + the count)
  - a text equivalent for every site
  - keyboard + screen-reader navigation
  - mobile quality presets
- [ ] Per-event individual-life opener if Q1 is accepted.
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
| three **r187** | ~Oct 2026 | Upgrade before terrain-hugging tombstones or decals (reversed-Z `polygonOffset` fix #34606) |
| TypeScript **7.1** stable + typescript-eslint TS7 support | TS 7.1: 2026-11-24 | Upgrade TS 6.0.3 → 7.x. Until then, stay put. |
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
