# RESUME — pick up here

*Last session: 2026-11-10. The plan is tasks/todo.md v0.4; decisions run through D-022 (D-023 is proposed in PR 2).*

## 2026-11-10 (local) — full review, cloud branch merged, plan v0.4
- **Report:** `tasks/progress-report-2026-11-10.md`. **Plan:** `tasks/todo.md` v0.4 (v0.3 kept verbatim at `archive/todo.original-2026-11-10.md`).
- `origin/claude/busy-archimedes-5ut3w9` (33 commits) merged into `main` locally; 17 of 17 checks pass. **Not pushed.**
- Local lint fixed for good: ESLint ignores `.claude/`, `.gate-dist/` and `tools/vendor/`.
- **First real-GPU run of the merged app** (laptop, `/?event=bhopal-1984&auto=1&perf=1&pump=1&cap=30`, preview pane):
  - **Outcome: done, no errors.** Every phase in order, 418 s wall, 10,270 frames, camera 20,000 km → 1.70 m → 20,000 km. GPU reported as `nvidia maxwell`.
  - Witness: 30 of 30 released, promoted (`near-pile`) and frozen; 20,000 deaths landed; sim t = 155 s.
  - Handoff: max impact 18.74 m/s, min clearance 2.66 m, pose turn 0.01°, anchor gap 0.1 mm.
  - Pile: max resident speed 6.2 m/s, final max speed 0. Step 0.38 ms average (55.5 max); Rapier 0.12 ms average.
  - **The pile draws in the right place** under the stage transform (the "first GPU check" from the thread note).
  - Ring: 20,000 slots, 64 flights, 65 figures drawn; headline as in the cloud run.
  - **Frame time is the finding.** Orbit holds ~16–18 ms at 1.2M tris. On the ground the frame is 43.7 ms average (p99 73.1) during the witness and 33.9 ms in the aftermath, with 18 draws, 56k tris and under 1 ms of simulation. So the ground cost is not physics and not geometry. Undiagnosed: `pump=1`, the ink/MRT post at ground settings, or the preview pane. Profile this first in Stage C.
  - This was `cap=30` in a preview pane. It is not the M1 exit (500 bodies, visible tab, watched).
- **Next for you:** push; delete `tools/vendor/`; then the two rulings under everything: body scale (3.02 m against 1.7 m) and the corpus numbers (todo Stage B).
- **Build freeze** on new subsystems until `m1-thread` is tagged.

## 2026-11-10 — the M1 thread runs end to end in the cloud
- **Main app, Bhopal, unattended** (`/?event=bhopal-1984&auto=1&perf=1&pump=1&cap=30`) on a GitHub runner via `.github/workflows/cloud-bench.yml`: outcome `ok`, every phase from orbit to ground to pile to ring and back, no errors. Numbers are in todo.md under M1 exit. It is CPU-rendered at 30 bodies, so it proves the wiring, not the M1 exit (500 bodies, GPU perf).
- To rerun or run another bench there: edit `tools/cloud/ci-request.json` and push. Results land in the run's log summary and its `bench-out` artifact.
- Hero body draft (M2): merged 2026-11-11 (`src/render/body/`, bench `/src/dev/body/`). On its own bench only; details and the rulings that block integration are in todo.md M2 and `tasks/hero-body-2026-11-03.md`.
- **Next for you:** look at the artifact screenshots, then the same run on your GPU without `cap` (500 bodies) for the real M1 exit numbers.

## 2026-11-03 (later) — big push: parallel agents, everything merged on `claude/busy-archimedes-5ut3w9`
Built by agents on separate worktrees, merged and CI-checked one by one. CI covers typecheck, lint, build and every node check. **Nothing below has run on a GPU or been seen or heard by you.** Each item's details, acceptance and open questions are in `tasks/todo.md` and its design note.

| Area | What landed | Design note / your questions |
|---|---|---|
| M1.1e shell | heightfield + repose relaxation + slab colliders; gate `?shell=1` | `tasks/shell-design-2026-11-03.md` |
| M1.4 extents | 51 polygons + 9 polylines as ink outlines, lit with the event | corpus findings in todo M1.4 |
| M1.5 witness | logic (emission, ballistic, promotion) + Rapier/pile bench `/src/dev/witness/` | `tasks/witness-design-2026-11-03.md` (9 Qs; Bhopal 1 body = 41 deaths) |
| M1.6 ring | 1:1 slot allocation, braids, transfer, legend + bench `/src/dev/ring/` | `tasks/ring-design-2026-11-03.md` (11 Qs) |
| M2 journalism/a11y | text equivalents, number mode, corrections, methodology scaffold, accessible source card, controls, site index, keyboard globe; wired into the earth bench | `tasks/journalism-a11y-2026-11-03.md` (13 texts in your words + 2 rulings) |
| M2 audio | D-016 bus: procedural impacts, impact bed, ring sub-bass, aftermath; wired into the benches | `tasks/audio-design-2026-11-03.md` (11 Qs) |
| Corpus audit | `npm run data:audit` + `validate.mjs` hard checks | `tasks/corpus-audit-2026-11-03.md` (**28 editorial decisions**) |

Also: the ragdoll geometry is one table (`src/physics/avbd/ragdollShape.ts`) for the pile, the shell and the Rapier heroes.

**Highest-value next steps for you:**
1. The corpus audit's headline-claim mismatches (README "36–48M/yr" vs 27.9M from the rows, double counting). These are journalism-critical.
2. GPU runs:
   - gate `?auto=1` / `&freeze=1` / `&shell=1`
   - witness `?auto=1`
   - a visible-tab look at the earth, witness and ring benches
3. The rulings listed in each design note.

**Cloud tooling:** `/opt/node22/bin/tsc` exists (typecheck pure files with a scratchpad tsconfig). Headless Chromium has WebGPU via SwiftShader (`--enable-unsafe-webgpu --enable-features=Vulkan --use-vulkan=swiftshader --use-webgpu-adapter=swiftshader`, page on `http://localhost`). three r187 builds come from GitHub (`mrdoob/three.js` tag `r187`, `build/`). A harness under `tools/cloud/` is in progress.

## 2026-11-03 (later) — local GPU session: cloud branch merged, gate verdicts, colour-cap ratchet
- `claude/busy-archimedes-5ut3w9` fast-forwarded into `main` (31 commits). Locally green: typecheck, lint, all 9 node suites.
- **M1.1d freeze:** verdicts PASS, ms/step **flat** (34 at 470/500 frozen). Step cost here is dispatch latency, not bodies.
- **M1.1e shell: FAIL.** ms/step climbs to ~180 as slabs grow. Root cause: **three-avbd 0.3.0's colour cap ratchets** (uncoloured newborns get cap−1, keep it, cap never shrinks). One colour reset: 118 → 28 ms, below baseline. Separately the shell churns (re-promotions never stop, lifts to 4 m). Details: research §6.
- New instrument: `__gate.profile()` (`PileSolver.profileStep()`): GPU ms per phase, colour cap, counters.
- Witness, ring and earth benches boot clean. Witness pile step is 82 ms at 380 active (probably the same ratchet).
- **Ratchet fixed (D-022, your pick: WGSL patch via patch-package).**
  - Shell gate 32–40 ms/step; compression 37 ms (was 48–62); witness 33 ms average (was 82).
  - The baseline settle is bit-identical.
  - Draft upstream issue: `tasks/upstream-three-avbd-colour-ratchet.md` (not filed).
- **Witness full run done** (todo M1.5). Open: −5.06 m handoff clearance, and residents kicked to 11.8 m/s.
- **Next:** M1.1e shell churn. Re-promotions never stop, so settle and compression fail on max speed.
- Still yours: M1.1c look pass, earth approach radii / extents look, journalism words (13) and rulings, the witness and ring questions.

## 2026-11-03 — cloud session: M1.1b, M1.1d code, M1.4 approach lighting
**Environment:** cloud, no GPU and no npm registry (DNS blocked), so no `node_modules` and no browser runs. GitHub works. **CI now runs on `claude/**` pushes** and is the typecheck/lint/build check for cloud sessions. Every commit below is CI-green, and the node checks (`earth:*`, `physics:freeze`) also ran locally.

Done (branch `claude/busy-archimedes-5ut3w9`):
1. **M1.1a ticked** (3df7560, last session): settle/poke/compression PASS on the laptop.
2. **M1.1b:** fork deleted (`src/physics/avbd/upstream/` and the dead `ragdollLimits.ts`). **You:** delete your local `tools/vendor/` (gitignored, 415 MB).
3. **three-avbd pinned to exactly 0.3.0.** Read upstream source; findings in `tasks/weight-research-2026-11-02.md` §5:
   - 0.4.0 is written up on GitHub but probably not on npm yet.
   - 0.4's `setEnabled(false)` gives **no speedup**: dispatch stays at the slot high-water mark, the same trap as D-017's sleep.
   - 0.3.0 fixed bodies skip graph colouring, which is what the freeze tier uses.
4. **M1.1d freeze tier: code done, GPU verdict open.** Details and acceptance are in todo.md M1.1d. Gate flag `?freeze=1`. Defaults: speed 0.05 m/s, spin 0.5 rad/s, hold 2 s, age cap 30 s, all untuned.
5. **M1.4 approach lighting (D-011):** approaching a primary (≤250 km, held to 350 km) lights its accomplices and arcs. A click still opens the card.

**Next, needs you (GPU, visible tab):**
- **M1.1c look pass:** `/src/dev/gate/index.html?yield=15…40`, judged under ink.
- **M1.1d verdict:** `?auto=1` vs `?auto=1&freeze=1`, then compare `__gateReport.log` (msPerStep vs frozenRagdolls) and the verdicts.
- **Earth bench:** do the approach radii feel right? (`__earth.approached()`.)

**Next, cloud-doable:**
- M1.1e design: heightfield rasterization of frozen records, plus angle-of-repose relaxation as pure functions with node tests.
- M1.4 polygon/polyline extents (data path + tests; the look needs you).
- The three-avbd 0.4 upgrade once it is on npm (needs CI plus a gate run).

## 2026-11-02 — physics resumed: run C says the joint-limit fix holds
- Hygiene first: pushed, CI green again, three r187 (see todo watchlist).
- **Run C** (limits on, conservative gradient force, 608e73a) vs a fresh **B** (`?limits=0`), both on r187, visible pane, probe at t≈20.5:

  | | A: old limits (10-19) | B: limits off | C: new limits |
  |---|---|---|---|
  | settled | 66% | 79.9% | 77.7% |
  | asleep | 32% | 39.3% | 43.2% |
  | max speed | 11.4 m/s | 7.9 m/s | 3.5 m/s |
  | spinners >10 rad/s | 20 | 14 | 6 |
  | bodies >1 m/s | — | 63 | 72 |

- **Verdict: the energy pump is gone.** C matches B within run noise and beats it on max speed and spinners. Fresh B is a little worse than 10-19's B (84/47/3.6/1); async BVH timing makes runs nondeterministic, so read single runs as ±5 pts.
- **The tail is no longer joint whip.** Fast bodies spread evenly over all 10 parts (about 5 each). Heads top the list only by lever arm: head and trunk share one spin (5.58 vs 5.6 rad/s). These are whole ragdolls still rocking on the pile surface at t=20.
- **Run C continued to t=49, then stopped (user: 27 min of wall time is enough).** At t=49: 93.6% settled ✅, 71.3% asleep ❌ (≥90), max 1.79 m/s ❌ (≤1). Asleep plateaued at 64–71% from t≈38 with max-speed spikes of 3–8 m/s: the same failure shape as 10-19's sleep verdict. One lead: tangled ragdolls 368 + 43 rose 1.00 → 1.08 m mean height over 2.5 s while in contact and never slept, which suggests energy injection at the contact/limit interface (unproven).
- **The big finding: sleep saves no compute.** Solver 105 ms/step at 20% asleep, 104 ms/step at 71% asleep. Asleep bodies are flagged but every kernel still dispatches over all 5,000 bodies. D-017's premise ("solver cost drops as the heap sleeps") fails as built. Render is only 19–31 ms/frame; physics is the weight. The budget is 16.6 ms per frame for everything, so we're ~6× over before rendering. **Next session: rethink the weight (see below), not more settle tuning.**
- **Measured later the same day** (details in tasks/weight-research-2026-11-02.md):
  - **Our solver:** a full step on a 5k-body pile is ~400 ms, with 837 GPU submits per step. CPU encode alone is 222 ms; the HUD's "solver 104 ms" covers only the last substep.
  - **three-avbd on the same laptop:** ~4.5× less GPU time per body-iteration and negligible CPU overhead.
  - **The laptop GPU (Maxwell) is ~20–23× slower than a 4090.** Judge perf against the RTX 3060 target, not this machine.
- **ADOPTED: D-021** (the user's ruling after the spike). three-avbd replaces the webphysics fork, plastic joints carry D-019, freezing replaces sleep, 1 substep.
  - Spike: `src/dev/spike-avbd/` (500 ragdolls, plastic yield 40: 100% settled at t=9.5, 30–36 ms/step).
  - **NEXT: M1.1a**, the swap behind `PileSolver` plus porting the gate harness. Then M1.1b (delete the fork and `tools/vendor/`), M1.1c (yield-force look pass with the user under ink), M1.1d (freeze tier).
- HUD "broadphase 13 s" is the async BVH rebuild's wall latency (autorun blocks the main thread for 30 steps per tick), not per-frame cost. Real cost: solver ~105 ms/step at 5,000 bodies on this machine, so t=20 takes ~7 min wall.

## 2026-10-19 (later) — M1.4 tombstones + source cards built; the user approved the globe look
- Earth bench now carries the whole corpus: 103 tombstones, 284 accomplices, faint arcs, click → card, and the Capitol cluster. Details and open items are in todo.md under the M1.4 sub-plan.
- Unquantified events quiver instead of pulsing (D-020, user ruling).
- Next: M1.5 witness skeleton (ground scene at Bhopal), or approach-lighting and extents first.

## 2026-10-19 — M1.3 Earth runtime built (a–f); bench at `/src/dev/earth/index.html`
- **What's there:** decoders + verified bake (`earth:verify`), WGS84 + floating origin + chunked quadsphere (`earth:precision`), and a toon globe on a coast SDF. Plus surface ink lines (50m/110m), an analytic atmosphere rim/sky, a geodetic orbit controller and horizon culling. Commits 10160d1 → HEAD.
- **Ink fixes that touch the pile:** the depth-silhouette term was dead since M1.2, because TSL camera uniforms in post bind to the quad camera. It is now live, as a second difference with an asymmetry weight. The ink bench A/B is unchanged, but the gate's pile look will gain same-ID depth lines.
- **Waiting on you (the user):** a visible-tab look at the Earth bench (§16 judgement, ms avg/p95 on the HUD). The 1.E.10 pile watch also now includes the live depth ink.
- **Next candidates:**
  - M1.3 `GlobeControls` spike vs our controller.
  - M1.4 tombstones (GPS → ECEF placement is ready via `geodeticToWorld` + floating origin).

## 2026-10-19 — pile physics PARKED (user: progress other areas)
- **D-019 damping landed.** Exponential linear/angular damping in the finalize-velocities kernel. `PILE_DEFAULTS.linearDamping` 0.3, `angularDamping` 3.0 (linear is light on purpose: it brakes free fall). Gate params `?lindamp=` / `?angdamp=`; `tune()` takes both.
- **Found the real culprit: the joint limits pumped energy.** A/B at t=20 s, both with damping (`__gate.outliers()` is the new probe):
  - A, limits on (old code): 66% settled, 32% asleep, max 11.4 m/s, 20 segments spinning >10 rad/s. Single limbs whipped on otherwise calm ragdolls.
  - B, `?limits=0`: 84% settled, 47% asleep, max 3.6 m/s, 1 spinner.
  - Cause: the swing stop's push ignored the twist frame and was radial on an ellipse, so the force was non-conservative.
- **Fix written, NOT gated.** `jointLimitExcess()` plus a central-difference gradient over B-local rotations, so the force is exactly -grad(kC²/2). It compiles and steps clean (`stepChecked(120)`).
- **Resume physics with:** run C (limits on, the new code) to t=20 with the same probe and compare against B. Then the full settle verdict. Then the visual limits check.

## Done this session (all committed)
- **M1.0.** Solver vendored into `src/physics/avbd/upstream` and conformed to strict TS. `PileSolver` wrapper. Gate harness at `src/dev/gate`. `npm run gate:build` creates frozen regression builds.
- **M1.1 island sleep** (`gpu/sleep.ts`): displacement-judged; the wake ripple fires only on impact speed.
  - Settle verdict (sleep on, limits off): **FAIL on 2 of 4.**
    - settled 95.1% OK
    - max speed 1.32 m/s FAIL (target ≤ 1)
    - pile height OK
    - asleep 73.6% FAIL (target ≥ 90)
  - Baseline without sleep: 78–84% settled, max speed 3–5 m/s.
- **M1.1 D-019 joint limits** (swing/twist soft stops, `ragdollLimits.ts`). Built and wired; **not yet visually verified**.
- **M1.2 cel + ink:** `render/toon.ts`, `render/ink.ts` (depth, normal and ID lines; hero vs pile line colour). Verified on `src/dev/ink`. The gate renders inked by default.
- **M1.3 data:** `npm run earth:build` bakes Natural Earth; `npm run earth:verify` checks it through the runtime decoders (land area 28.79%, Antarctica 12.46M km² grounded).

## Next (older, physics; see the parked note above)
1. ~~**D-019 damping.**~~ done 2026-10-19. Add exponential linear/angular damping in the finalize-velocities kernel (`gpu/avbdState.ts`, finalize shader around line 3080; dispatch `finalizeVelocities()` around line 3354). Expose it through `PILE_DEFAULTS`.
   - Hypothesis: undamped, free-swinging limbs are the remaining 26% awake and the >1 m/s tail.
   - Rerun the gate with `?sleep=1` (limits on, the default) and `?limits=0` for A/B.
2. Check the limits visually (gate on the dev server, visible tab); tune `UNCANNY_EXCESS` and stiffness.
3. Once the gate passes: delete `tools/vendor/`. The 6cb1402 patch and the gate patches are archived in `tools/perf/`.
4. M1.3 runtime: BCVL loader, toon globe with mask texture, coastline lines, atmosphere rim, reversed-Z.
5. **User:** 1.E.10 30-second watch at `/src/dev/gate/index.html` (inked look), judged against D-019.

## Gotchas
- **Hidden-pane verification (2026-10-19):** in a hidden pane rAF stops entirely and `drawImage(canvas)` returns the last *presented* frame, which is stale. r186 `Renderer.render()` does not advance the node frame, so `PassNode`s stop re-rendering. Use `src/dev/capture.ts` (`advanceNodeFrame` + `readCanvasPixels`), exposed as `__earth.capture` / `__ink.capture`.
- **TSL camera uniforms in post:** `cameraNear`/`cameraFar`/camera matrices inside a `RenderPipeline` composite bind to the quad's camera, not the scene's. Pass scene-camera values as explicit uniforms.
- Preview panes run hidden: rAF is throttled and the console buffer evicts old lines. Use `?auto=1`, `__gate.stepChecked(n)` for shader errors, and `__gateBootError`.
- Two simulations on one GPU starve each other.
