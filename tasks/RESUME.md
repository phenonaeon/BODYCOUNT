# RESUME — pick up here

*Last session: 2026-10-20. The plan is tasks/todo.md v0.3; decisions run through D-019.*

## 2026-10-20 (later) — M1.4 tombstones + source cards
- On the globe bench: 72 stones for 103 events. Click a stone for its card, Esc or click empty space to close. `?card=<event id>` opens one at load. `__globe.pick(x, y)` for scripted checks.
- `data/cluster.ts` (DC = 23 events in one stone; counts are never summed), `scenes/earth/tombstones.ts`, `ui/sourceCard.ts` (textContent only; each event cites `BODYCOUNT-taxonomy.md:<line>`).
- Stone orientation follows each stone's view angle, not altitude: face-on from overhead, upright when grazing. A horizon-looking ground camera therefore gets upright stones for free.
- `tools/shot/shot.mjs` now composites DOM overlays (card, HUD) over the GPU frame.
- **`npm test`** (node:test, native TS stripping, no new runner): BCVL decode, mask sample points (fails on the pre-fix mask), Earth frame, clustering invariants, card number formatting. Tests have their own `tsconfig.test.json` (Node types stay out of app code). CI runs them.
- **Open:** the palette is provisional; the pulse is a colour flash only (no scale throb). Instance transforms are float32 Earth-centred: fine in orbit, but they need local origins at ground scale (M1.5).

## 2026-10-20 — M1.3 Earth runtime (physics still parked)
- **Globe bench** `/src/dev/globe/index.html` (`?lon=&lat=&alt=` km, `?sunlon=&sunlat=`, `?view=`, keys 1-5 as the ink bench). Reversed-Z on, floating origin on.
- `src/scenes/earth/`: `bcvl.ts` (validating decoders), `geo.ts` (Y-up Earth frame, the one ECEF rotation; M1.4 places GPS with `lonLatToScene`), `globe.ts` (toon sphere + mask, Line2 coast/borders by tier, analytic atmosphere in `scene.backgroundNode`). `src/camera/floatingOrigin.ts`.
- **Mask bake fixed.** world-atlas rings are not cut at the antimeridian and Antarctica's ring circles the pole; the old fill dropped those edges, which flipped parity in whole rows (land streaks at 70-80°N, empty rows south of -85°). Now: unwrapped rings, pole closure, per-ring XOR spans. `landFraction` is area-weighted now: 28.7%.
- **Ink fix for lines:** Line2 writes the sphere's normal into the normal MRT; without it every coastline grew a crease halo.
- **Known limits:** the 2048×1024 mask (~20 km/texel) visibly disagrees with 50m lines below ~2000 km altitude. Regional scale needs a finer per-region mask or polygon fill. The palette in `EARTH_PALETTE` is provisional.
- **Headless verification works:** `node tools/shot/shot.mjs <url> <out.png>` with the dev server up. SwiftShader WebGPU loses the device when a canvas presents, so the shim renders offscreen and reads back.
- **Next:** the M1.3 camera spike (GlobeControls vs ours; the bench's drag/wheel controller is a stand-in). Then M1.4 tombstones. **User:** look at the globe bench on real hardware; judge palette and rim.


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
- **M1.3 data:** `npm run earth:build` bakes Natural Earth. Mask sanity check: 28.8% land.

## Next (older, physics; see the parked note above)
1. ~~**D-019 damping.**~~ done 2026-10-19. Add exponential linear/angular damping in the finalize-velocities kernel (`gpu/avbdState.ts`, finalize shader around line 3080; dispatch `finalizeVelocities()` around line 3354). Expose it through `PILE_DEFAULTS`.
   - Hypothesis: undamped, free-swinging limbs are the remaining 26% awake and the >1 m/s tail.
   - Rerun the gate with `?sleep=1` (limits on, the default) and `?limits=0` for A/B.
2. Check the limits visually (gate on the dev server, visible tab); tune `UNCANNY_EXCESS` and stiffness.
3. Once the gate passes: delete `tools/vendor/`. The 6cb1402 patch and the gate patches are archived in `tools/perf/`.
4. M1.3 runtime: BCVL loader, toon globe with mask texture, coastline lines, atmosphere rim, reversed-Z.
5. **User:** 1.E.10 30-second watch at `/src/dev/gate/index.html` (inked look), judged against D-019.

## Gotchas
- Preview panes run hidden: rAF is throttled and the console buffer evicts old lines. Use `?auto=1`, `__gate.stepChecked(n)` for shader errors, and `__gateBootError`.
- Two simulations on one GPU starve each other.
