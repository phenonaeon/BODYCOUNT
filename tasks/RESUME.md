# RESUME — pick up here

*Last session: 2026-10-05. The plan is tasks/todo.md v0.3; decisions run through D-019.*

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

## Next
1. **D-019 damping.** Add exponential linear/angular damping in the finalize-velocities kernel (`gpu/avbdState.ts`, finalize shader around line 3080; dispatch `finalizeVelocities()` around line 3354). Expose it through `PILE_DEFAULTS`.
   - Hypothesis: undamped, free-swinging limbs are the remaining 26% awake and the >1 m/s tail.
   - Rerun the gate with `?sleep=1` (limits on, the default) and `?limits=0` for A/B.
2. Check the limits visually (gate on the dev server, visible tab); tune `UNCANNY_EXCESS` and stiffness.
3. Once the gate passes: delete `tools/vendor/`. The 6cb1402 patch and the gate patches are archived in `tools/perf/`.
4. M1.3 runtime: BCVL loader, toon globe with mask texture, coastline lines, atmosphere rim, reversed-Z.
5. **User:** 1.E.10 30-second watch at `/src/dev/gate/index.html` (inked look), judged against D-019.

## Gotchas
- Preview panes run hidden: rAF is throttled and the console buffer evicts old lines. Use `?auto=1`, `__gate.stepChecked(n)` for shader errors, and `__gateBootError`.
- Two simulations on one GPU starve each other.
