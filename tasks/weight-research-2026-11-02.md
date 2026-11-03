# Pile weight: research synthesis (2026-11-02)

Question (user): lighten the pile without cutting numbers (the count is the content). Limit degrees of freedom to what shows plasticity; how big is the morphology space and how much of it do we need; consider the pile as one dynamic surface.

Four parallel research passes: reduced-DOF bodies, pile-as-surface, solver cost profile (our code), morphology perception. Claims marked (unverified) were not confirmed against a primary source.

## 1. Most of the 104 ms is our solver build, not the body model

- **The HUD number undercounts.** `stats.solverMs` is the wall time of the last substep only (PhysicsEngine.ts:1456). At 4 substeps a full step is likely ~400 ms, which matches the ~7 min wall time for 20 s of sim.
- **~836 GPU submits per step.** Every `renderer.compute()` in r187 is its own encoder + pass + submit. The primal solve + commit alone is 8 colours × 2 × 40 (4 substeps × 10 iterations) = 640 dispatches, each over **all N bodies**; off-colour threads just return (avbdState.ts:3347, :1985).
- **Sleep is read only by integration and finalize** (integration.ts:55, avbdState.ts:3166). Broad phase, narrow phase, colouring, solve and dual capture ignore it. sleep.ts:14 says this is by design.
- **Peer reference:** sbobyn/three-avbd (same paper, WebGPU, MIT), on an M4 Max: 110k bricks in 9.3 ms headless (10.4 ms in Chrome) at 4 iterations; a 9,132-body ring in 2.1 ms vs Rapier 0.21's 67 ms. It also reports a 34k-body + 71k-joint drop in 6.4 ms (wiki; unverified here). That is ~0.2 µs/body vs our ~20–80 µs/body; different GPU, but not 100×. It gets there with whole-step GPU residency, indirect dispatch and no CPU readback of counts. It has **plastic joints** (`yieldForce`, a permanent bend under load) and breakable joints. It has no sleep, damping or joint limits. https://github.com/sbobyn/three-avbd
- **jure/webphysics author:** "about 10k bodies is the reasonable limit" on an M3 Max (HN, ~Apr 2026, unverified).

**Removing bodies today:** no remove/disable API. Possible paths:
- invMass=0 static plus collision mask 0 (setBodyCollisionFilter, PhysicsEngine.ts:960). This saves ALU only, because dispatches still cover N.
- Real removal needs per-colour active lists with indirect dispatch (the pattern exists at avbdState.ts:529-582), or a slot free list.

## 2. The pile as one surface is established practice

- **Zhu & Yang, Animating Sand as a Surface Flow (EG 2010):** a thin flowing layer of simulated particles over a static heightfield interior, with mass exchanged between them, because an opaque pile's look depends only on its surface. https://diglib.eg.org/handle/10.2312/egsh.20101035
- **Hybrid Grains (Yue et al., TOG 2018):** a discrete/continuum split; 88% fewer discrete grains, 6.84× faster. https://par.nsf.gov/servlets/purl/10184303
- **Avalanching on heightfields on the GPU:** Nilles et al. GRAPP 2024; Shallow Sand Equations (TVCG 2021); Su et al. SIGGRAPH Asia 2023.
- **Games freeze corpses** (turn off sim and tick) rather than relying on sleep (UE forum).

## 3. Morphology: how many shapes we need

- **Raw pose space:** ~54 DOF (18 bones × 3), but real poses compress hard (VPoser 32-D latent, SMPLify 8-Gaussian prior). The SLP lying-pose dataset uses 3 orientations × 15 = 45 poses.
- **Cartoon-distinguishable silhouettes for lying/slumped bodies:** roughly 10²–10³ (derived, unverified).
- **Perception (Clone Attack, McDonnell SIGGRAPH 2008):** clones are found in 5.7 s; random orientation and colour mask them; side-by-side horizontal clones are the easiest to spot. The 2009 eye-tracking study found first fixations land on the head and upper torso, so vary those regions. Caveat: all of these used upright pedestrians; there are no studies of piled or line-drawn bodies.
- **Ink style inference (unverified):** worse at hiding repeats up close, since colour masking is gone and silhouette carries everything; better in dense overlapping heaps.
- **Recommendation: 24–32 authored key poses** × mirror × continuous yaw × ±10% scale × per-instance noise on 3–4 joints. Over-flexion (D-019) is part of the pose set.

## Measured 2026-11-02 on the dev laptop (GPU reports "nvidia · maxwell")

**Our gate:** 5,000 bodies, 4,500 joints, 4 substeps × 10 iterations; paused full pile at t=9.
- Wall time: 358–423 ms per step, with **837 queue submits per step** (GPUQueue.submit patched to count).
- CPU encode: **222 ms per step**. The synchronous part of `stepChecked(5)` took 1,110 ms, about 0.27 ms of JS per `renderer.compute()`.
- GPU: still busy ~1 s after the CPU finished 5 steps, so the GPU binds at **~400 ms per step**.

**three-avbd's hosted bench3d.html**, run on the same laptop in the browser pane (small + paper suites):

| scene | iters | bodies | joints | GPU ms | wall ms | RTX 4090 (paper) |
|---|---|---|---|---|---|---|
| Jointed drop 6k | 10 | 6,025 | 12,484 | 23.3 | 78.4 | — |
| Brick ring 110k | 4 | 110,442 | 0 | 225.8 | 173.4 | 9.8 |
| Jointed drop 34k | 10 | 34,097 | 71,064 | 149.1 | 153.9 | 16 |

**What the numbers say:**
- **The laptop GPU is ~20–23× slower than a 4090.** Every published number has to be scaled down accordingly. The M3 perf target (RTX 3060-class) is likely ~8–10× faster than this laptop (unverified).
- **GPU work per body-iteration:**
  - three-avbd: 149 ms / (34k × 10) = **0.44 µs**.
  - Ours: 400 ms / (5k × 40) = **2.0 µs**, i.e. **~4.5× slower on the GPU**.
  - Ours also adds 222 ms of CPU encode per step, which three-avbd essentially doesn't have (its wall ≈ GPU).
- **The same 5k-body pile on three-avbd here:** ~88 ms at 4 substeps, ~22 ms at 1 substep, against our ~400 ms. That is **5–18× faster**, before any shell/core or DOF reduction.
- **Open question:** whether three-avbd piles need 4 substeps. D-014 found webphysics did. It needs a spike with our ragdoll pile.

## Spike 2026-11-02: the gate pile on three-avbd (branch `spike/three-avbd`)

**Setup:** `src/dev/spike-avbd/` with three-avbd 0.3.0 from npm, installed with `--ignore-scripts`.
- Same ragdoll as the gate: 10 segments, same sizes, same masses via density, friction 0.62.
- Same 5×5 × 20-layer spawn column, 500 ragdolls = 5,000 bodies.
- 1 substep (dt 1/60), 10 iterations, no sleep, no damping (three-avbd has neither).
- Measured on the dev laptop (Maxwell), browser pane visible, pile full at t≈9.5.

| run | ms/step total | CPU ms/step | settled | max m/s | >1 m/s | spinners | permanent bend (limb joints) |
|---|---|---|---|---|---|---|---|
| **ours** (gate, limits on, 4 sub, sleep) at t=9 | **~400** | **222** | 19% | 6.1 | — | — | — |
| ours at t=20 (run C) | | | 77.7% | 3.5 | 72 | 6 | — |
| ball joints, t=9.5 | 43 | 0.26 | 95.9% | 2.07 | 9 | 0 | — |
| ball joints, t=20 | | | 96.4% | 4.22 | 31 | 3 | — |
| **plastic, yield 40**, t=9.5 | **30–36** | 0.15 | **99.9–100%** | **0.07–0.32** | 0 | 0 | median 9°, p90 49°, max 166°; 734/4,000 >30° |
| plastic, yield 15, t=9.4 | 35 | 0.18 | 96.9% | 3.96 | 63 | 0 | median 25°, p90 104°; 1,769/4,000 >30° |

**Verdict:**
- **The webphysics build is the problem.** The same pile costs ~11–13× less on three-avbd here, with ~1,000× less CPU time.
- **One substep is enough.** That retires D-014's substeps≥4 condition for this solver.
- **Plastic joints settle the pile without sleep.** Yield 40 meets the settle gate's speed criteria (≥90% settled, ≤1 m/s) at t=9.5, which our build never did.
- **The yield force is the dial between flex and settling.** D-019's "uncanny flex" sits somewhere in 15–40; damping (on three-avbd's 0.5 roadmap, or ported by us) should let the softer end settle too.
- **Plastic fixed joints may replace our swing/twist limits entirely.** A limb holds its pose until overloaded, then bends past anatomy and stays bent: the D-019 metaphor directly.
- **Still a gap:** at ~30 ms/step this laptop still misses 60 fps for 5,000 bodies. On a 3060-class GPU (est. 8–10×, unverified) it would be ~3–4 ms. The active-shell budget therefore stands: freeze settled ragdolls, and every ragdoll pays only while it is moving.
- **Not checked yet:**
  - The look under the ink pass, and the human §16 judgement of uncanny-vs-comic.
  - Visible-tab fps with rendering included.
  - The 0.4.0 API from GitHub (npm has only 0.3.0).
  - Poke/compression behaviour.

## 4. Proposed fix (needs a decision record if accepted)

1. **Measure first (~1 session):**
   - Read GPU timestamp queries (solver.ts:87 already requests them) to get the real per-step cost.
   - Run three-avbd's jointed drop on this laptop.
   - Decide between porting our joint limits, damping and pile harness onto three-avbd, or porting its batching and indirect dispatch into our fork.
2. **Active shell + frozen core (~3–5 sessions):**
   - **Simulate only arriving and recently landed ragdolls**, with a fixed active budget (estimate 500–2,000 on a laptop, unverified).
   - **Freeze a body** when it has been below a speed threshold for T seconds, or has passed an age cap. The cap guarantees the pile comes to rest. Frozen bodies become records: ID + pose + transform.
   - **Rasterize frozen bodies into a max-height heightfield.** That heightfield is the only collider active bodies see.
   - **On impact, run angle-of-repose relaxation.** Over-steep or impacted columns re-promote their top bodies to active.
   - Sim cost stays flat as N grows. Draw cost scales with the surface, ~N^(2/3). The count always comes from the records.
3. **Lighter body (~1–2 sessions):**
   - 5–6 bodies per ragdoll: trunk+head, 4 single-segment limbs, on plastic joints.
   - Elbow and knee over-bends are snapped discrete states in the skinning shader, not physics.
   - Shorter chains may also allow fewer substeps or iterations, and that cut is linear across everything.
4. **Pose library for distance (M2, ~3–4 sessions):** the 24–32 classes feed instanced LODs and octahedral impostors.

## 5. three-avbd 0.3.0 internals and 0.4.0 (read 2026-11-03, source only, nothing run)

Source: github.com/sbobyn/three-avbd. 0.3.0 = `9b9c27b`; `main` at `afc1442` (2026-11-02) is
0.4.0, release notes written (`docs/RELEASE_0.4.md`) but the date is still "2026-11-0X", so it
was probably not on npm yet. The cloud session could not reach npm to check. We pin **0.3.0 exactly**.

**What 0.3.0 does (the version we run):**
- `body.remove()` parks the body (fixed, tiny, far off) and pushes its slot on a free list. Later
  adds take freed slots first (`world.ts:674`). Dispatch is sized by the slot high-water mark, so
  cost tracks peak *concurrent* bodies, not bodies ever added.
- Fixed bodies (mass 0) are **left out of graph colouring** (`gpu/solver.ts:1036`, `:641`), and
  fixed–fixed pairs are culled (`gpu/solver.ts:306`). So a fixed body costs nothing in the
  iterative solve; it still costs broadphase and contacts with dynamic neighbours.
- `setFixed(true)` rewrites the body from its **last-read** pose with zero velocity. Freeze right
  after a `read()` with no steps between, or the body jumps back.
- `BodyMesh` re-runs its `bodies` filter only when bodies come or go (`world.version`). A filter
  on `!b.fixed` therefore drops frozen bodies at the next add, which shifts instance indices.

**What 0.4.0 adds, and what it does not:**
- `body.setEnabled(false)` takes a body out of solve and collision but keeps its slot. The docs
  say plainly: "Dispatch still traverses high-water slots … No … reduced dispatch count or speedup
  is promised" (`docs/BODY_LIFECYCLE.md`). **Same trap as D-017's sleep: do not freeze by disabling.**
- Fixed storage (`storage: { growth: 'fixed', … }`) and `BodyPool` (`three-avbd/pool`): reserved
  slots, no GPU allocation on acquire/release. That fits the active budget of research §4.2
  (a pool sized to the active shell).
- `three-avbd/queries`: CPU static triangle BVH (rays, sphere/capsule overlap and sweeps), with no
  GPU and no three import. Candidate for Rapier-side hero/camera queries against a frozen pile.
- `contactMargin` (default 0.01 m). 0.001 is the setting for resting depth.
- **Breaking:** `body.set` is a partial patch, `read()` resolves `{ step }`, and `setColor`
  throws on removed bodies. Our wrapper uses `set` with partial fields already (`setBodyState`),
  which is 0.4 semantics; in 0.3 omitted fields come from the last read. Check this when upgrading.
- Upgrade when it is on npm. The gate is the regression check.

## 6. Measured 2026-11-03 on the dev laptop: freeze, shell, and the colour-cap ratchet
Local GPU session after the cloud session. Tools: `__gate.profile()` (new; `PileSolver.profileStep()`, per-phase GPU ms via three-avbd's timestamp queries, plus colour cap and counters).

**Gate runs (500 ragdolls, yield 40):**

| Run | Verdicts | ms/step (GPU-complete wall) |
|---|---|---|
| `?auto=1` | settle/poke/compression PASS (99.7% settled, max 0.34 m/s, 5.30 m) | 35–39 at 5,000 active; 48 → 62 during compression (6,000) |
| `?auto=1&freeze=1` | all PASS (100% settled, max 0.17 m/s) | **34.3 at 300 active / 470 frozen**: flat. Poke and compression are near-vacuous (only active bodies can be poked; frozen do not compress). |
| `?auto=1&shell=1` | stopped at t=24, would time out | **rises with the slab count**: 37 → 134 → 181 ms while active falls to ~600. Re-promotions keep coming (140 by t=24, 957 cells queued, max lift 4.0 m). |

**Why freeze saves nothing on this GPU:** per-step cost is latency, not throughput. 900 bodies step in the same ~35 ms wall as 5,000 (probe). GPU time is 13–22 ms; the rest is encode/submit, which scales with the number of dispatches (iterations × (colour cap + 1)), not bodies.

**Why the shell gets *more* expensive: three-avbd 0.3.0's colour cap ratchets.** Measured in the shell gate at t=9.5: cap 42, colours in use dense 0–6, then single stragglers at 11, 16, 21, 26, 36 (spacing 5 = COLOR_SPARE + 2). Mechanism (source, `avbd2d/gpu/wgsl-topology` colorCount + `GpuSolver3D.adapt`):
- A dynamic body still uncoloured at count time gets `colorCap − 1`, so "used" = cap and `adapt` grows the cap to used + 5.
- That fallback colour is written to the persistent colour state and kept: `colorCompact` lowers a colour only for a local priority maximum, so a straggler with neighbours stays high.
- "Used" stays at the straggler, so the shrink rule (used + 5 < cap for three reads) never fires. The cap climbs to MAX_COLORS (64) and each colour costs a dispatch per iteration.
- Fed by bodies born in contact: re-promotions every 30 steps here; likely also the compression wave's 1,000 bodies and the witness bench's handoffs (unverified; witness showed 82 ms/step at 380 active bodies).
- Not reproduced in an isolated probe (90 ragdolls on 1,318 slabs, 8 reborn in place every 30 steps: cap stayed 10–12). It needs the gate's density and simultaneous births.

**Causal check:** in the paused shell gate (cap 42, 118 ms/step), writing NO_COLOR over both colour-state halves and setting cap 12 / rounds 16 gave 41.6 → 27–29 ms/step, cap settling at 9 with 6 used and 0 clashes. **With the ratchet removed, the shell is cheaper than the baseline** (≈28 vs ≈35 ms).

**Slabs themselves are cheap:** 1,318 fixed slabs + 90 ragdolls step at 37 ms vs 36 ms without (probe); fixed–fixed pairs are rejected in `testPair`.

**Fix options (decision needed):**
1. Patch three-avbd 0.3.0's WGSL (patch-package): the `cap − 1` fallback colours only this step's bucket and leaves the persistent state NO_COLOR, so the body is recoloured next step. Root-cause fix; report upstream with this repro.
2. Workaround in `PileSolver`: reset colour state and cap after each batch of adds (one internal `writeBuffer`; costs one full recolouring, ~0.5 ms).
3. Wait for 0.4.0 (not on npm as of 2026-11-03; unknown whether it changes this).

**Fix taken (D-022): option 1, the WGSL patch.** Results with the patch:

| Run | Before | After |
|---|---|---|
| Baseline gate, settle | PASS 99.7% / 0.34 m/s / 5.30 m, 35–39 ms | identical, 36–39 ms |
| Baseline gate, compression (6,000 bodies) | 48 → 62 ms | 36.6–36.7 ms, PASS (max 0.03 m/s) |
| Shell gate | 134 → 181 ms, heading for timeout | 32–48 ms (one spike of 64), completes at t=64; cap rises on a clash and shrinks back (12 → 17 → 11) |
| Witness bench | 82 ms at 380 active | 32.8 ms average, 60.8 max, over the full run |

The shell still fails its verdicts on speed (settle max 3.9 m/s, compression max 6.2 m/s): 464 re-promotions, lifts to 3.3 m, 699 cells queued at the end. That is the churn, not cost.

## 7. Shell churn, measured 2026-11-03 (laptop; other sessions shared the GPU, so ms/step is not comparable)
New counters: `__gate.shellStats().promotedImpact / promotedSteep`. Before the fix, every promotion was an impact (72 impact, 0 steep by t=15.5), saturating the cap of 4 per call.

**Loop a: false impacts (fixed).**
- `predictLanding` followed every active body in free fall for the 0.5 s horizon.
- A body resting on something the field does not hold (another active body, or a pinned ragdoll) sits above the column tops. Imagined falling, it "lands" at up to g·0.5 = 4.9 m/s, over the 2 m/s threshold.
- Logged: 2,979 of 3,122 predicted impacts at ≥ 2 m/s came from bodies with vy > −0.5 m/s.
- Fix: `ReposeRule.fallingSpeed` (1 m/s, the gate's settle bound). A body slower than that moves at its own velocity, with no gravity. Three new node checks.
- Result: 12 promotions by t=11.5 (8 impact, 4 steep), against 40 before.

**Loop b: lift drops (open).**
- Lift distribution over the first 36 promotions: 0 at ≤ 0.1 m, 1 below 0.3 m, 22 between 0.3 and 1 m, 13 at ≥ 1 m (up to 2.9 m).
- The design expected ~2 cm. Ragdolls interleave within 0.4 m cells, but a cell's slab stands for its highest remaining top. A re-promoted ragdoll therefore overlaps the slabs of the neighbours that share its cells and is raised to clear them.
- Dropped from 0.3–3 m, it lands at 2.4–7.7 m/s, which is a real impact. That promotes more, and churn resumes from t≈20 (impact promotions ~8/s, ejection spikes up to 14.7 m/s, active count climbing back above 1,000).

Options for loop b:
1. **Promote the overlap cluster instead of lifting (recommended).** A ragdoll comes back together with every record that rises above its bottom in a shared cell, so the real neighbours return as bodies and nothing needs a lift beyond the 5 cm quantum. Needs a cluster-aware cap: skip a seed whose cluster exceeds it. Physically honest: a disturbance wakes the local tangle, not one body teleported upward.
2. **Lower the shared columns instead of lifting.** Slabs in shared cells drop below the promoted ragdoll, and actives may then sink into a shelled neighbour's drawn pose there (visible interpenetration). Cheaper, but it trades a drop for a visual fault.
3. **Collision groups:** the rebuilt ragdoll ignores slabs until it is clear of them. three-avbd supports groups, but the "clear" test and the timing are new machinery.

**Option 1 tried and falsified (branch `spike/shell-cluster`, 2026-11-03).**
- Built as specified: a seed comes back with the closure of records rising more than `maxLift` above its bottom in a shared cell. `maxLift` 0.2 m = impactSpeed²/2g, cap 12.
- Node checks for the hand-built cases pass. The dense-tangle check (40 ragdolls) fails: every cluster exceeds the cap, so nothing is promoted.
- Measured on the live shell gate (t = 11–13 s, ~450 shelled), cluster sizes:

  | maxLift | 1 | 2–4 | 5–12 | >64 |
  |---|---|---|---|---|
  | 0.2 m | 5 | 4 | 1 | 442 |
  | 0.45 m | 9 | 4 | 1 | 438 |
  | 0.9 m | 18 | 14 | 4 | 416 |

- Direct (non-transitive) overlappers at 0.2 m: >10 for 292 of 427 ragdolls, 6–10 for 82, and 0 for only 5.
- **Why:** tilted ragdolls span large vertical ranges inside 0.4 m cells, so nearly every pair sharing a cell "overlaps". The relation percolates through the whole pile.
- **Consequence:** a cell-max slab cannot stand for interleaved bodies. Any ragdoll taken from inside the surface collides with its neighbours' slabs; no cluster rule fixes that, and with clusters the shell simply goes inert.

**Options now:**
- **A. Park the shell for Phase 1 (recommended).** The freeze tier alone carries a 500-body event: the witness bench ran Bhopal's 489 bodies at 32.8 ms/step average with everything frozen at the end, and the gate settles and passes with freeze. Per-step cost on this GPU is dispatch latency, flat in the body count (§6). So the shell's reason to exist (counts above the active budget) does not arise at Phase 1's 500-body cap. Keep `?shell=1` with fix a, and record the slab finding as the M1.1e design constraint.
- **B. Exact local core.** On a promotion, the seed's direct overlappers come back as *pinned* fixed bodies at their exact poses, and their slabs drop below them. The seed is active with zero lift. Cost: ~10–20 pinned ragdolls per promotion (fixed bodies skip colouring, but the broadphase sees them); they re-shell later through the existing bury rule. This is the physically honest version, for when counts exceed the budget.
- **C. Finer raster** (0.2 m cells, 4× slabs): fewer false overlaps, but tilted limbs still interleave vertically. Unproven.
