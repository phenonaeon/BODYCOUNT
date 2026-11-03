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
