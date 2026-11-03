# M1.1e active shell over a frozen core: design (2026-11-03, cloud, no GPU)

Code: `src/physics/pile/` (pure, `npm run physics:shell`), gate wiring `src/dev/gate/shell.ts` behind `?shell=1`.
Everything below about solver behaviour is read from three-avbd 0.3.0 source, not measured. **Nothing here has run on a GPU.**

## Lifecycle
active → **pinned** (M1.1d `PileSolver.freeze`: fixed, still a collider) → **shelled** (bodies removed from the solver, record rasterized into the heightfield, slab colliders updated, drawn instanced from the record) → **re-promoted** (rebuilt at its record pose, active again, re-tracked by FreezeTracker).
- A pinned record shells only when its raised cells bury no active body (`HeightField.wouldBury`, exact per-cell body footprints, `?shellSlack=` forgives overlap). An active body resting on a pinned one blocks it until that body freezes too, so the core shells bottom-up. Records hanging off the grid stay pinned (`offGrid`).
- The count always comes from records (`frozen` map in the gate), never from the solver.

## Why slabs, not columns (three-avbd 0.3.0 constraints)
- No heightfield shape; `Body.size` is readonly. A collider can move (`Body.set`) but not resize.
- Broadphase (`avbd3d/gpu/radii.ts`, `uploadStatics`): up to 64 bodies above 2x the median bounding radius are tested against everything; past those, the largest left size the uniform grid's cells. Hundreds of tall columns would set metre-scale cells and make the broadphase quadratic.
- So the surface is **fixed slabs of one thickness (0.4 m)** whose half-diagonal stays ≤ 0.75 m, under the trunk's 0.761 m (the body that sizes the cells today). On 0.4 m cells that allows runs of 3 cells (`maxRunFor`).
- A cell's top slab sits at its height rounded up to 5 cm; more slabs stack under it down to its lowest 4-neighbour, so walls are closed. Nothing below that: no active body reaches the core.
- Slabs of one run length are one size, so a height change is a move; `ColumnSet.sync` emits removes, then moves (same key, or same size paired), then adds. Ops are minimal per box size, and removes-first keeps the slot high-water at the live count (three-avbd reuses freed slots, newest first).

## Rasterization
Exact per cell, then conservative by rounding up: for a box, max/min y over box ∩ cell prism (box corners in the prism, box edges crossing its side planes, the prism's vertical edges through the box). The head sphere uses the cell's nearest point. Each cell keeps every record reaching it, highest first, so removal is exact.

## Relaxation
- **Impact:** each active body's ballistic path over the next sample interval (0.5 s) is followed; where it meets the column tops coming down at ≥ 2 m/s, cells within 0.8 m re-promote their surface layer (records within 5 cm of the cell top), before the hit.
- **Over-steep:** only cells queued after a drop are judged (freezing never queues, so a solver-settled pile is never re-judged by the coarser raster). Steepness = steepest drop over 0.8 m. Default repose **35°**: D-014's measured bulk 12–27° (HUD `angleOfReposeDeg`, old solver) is a whole-pile average under local slopes, and the raster rounds up. No three-avbd repose has been recorded; replace it with the gate's measured value.
- Records covering a candidate (higher in a shared cell) go first. At most `cap` (4) per call; one avalanche wave per call; steep cells cut off by the cap wait in a bounded queue.
- **Lift:** each re-promoted ragdoll is raised by max over its cells of (column top left − its bottom there). It is about 2 cm on a stacked pile, but it can reach tens of cm where a limb hangs beside a higher neighbour. `max lift` is on the HUD.

## Rebuilding a bent ragdoll
three-avbd 0.3.0 fixed joints hold the two rotations **equal** unless given `rest` (the task brief's "rest = creation pose" is not 0.3.0's default). `addRagdollAtPoses` therefore passes `rest = qa⁻¹·qb` from the record, so a re-promoted ragdoll keeps its frozen bend as its new straight. Side effect: `Joint.bend` restarts at 0, so `__gate.bends()` undercounts bends of re-promoted ragdolls.

## Known gaps (unverified, for the GPU session)
- Whether slab contacts look and behave like bodies (5 cm steps at 0.4 m pitch; snagging). Knobs: `?shellCell=`, quantum in `GRID_DEFAULTS`.
- Whether sampling every 30 steps catches enough impacts. A landing between samples hits slabs, not bodies.
- Teleporting slabs (`Body.set` on fixed bodies) under resting active bodies: contacts restart.
- A pinned ragdoll above a re-promoted one is not a blocker (it is not in the field), so the rebuilt one can start inside it.
- CPU cost of `body.remove()` (it scans all joints per body) on mass shelling.
- Frozen bodies still do not compress under the compression wave.
- Bottom-cohort tracking loses ragdolls that were re-promoted (their Body objects change).
