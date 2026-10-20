# RESUME — pick up here

*Last session: 2026-10-19. The plan is tasks/todo.md v0.3; decisions run through D-019.*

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
