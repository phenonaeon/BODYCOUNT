# RESUME — pick up here

*Last session: 2026-09-23 (cleanup, SOA survey, plan v0.3). Read `tasks/todo.md` (v0.3) first, then `tasks/soa-2026-09-23.md`, `tasks/decisions.md` (D-014…D-018), SANITY.md, lessons.md.*

## State
- Green: validate-data, typecheck, lint, build.
- Deps: three r186, rapier 0.20, vite 8.3, 3d-tiles-renderer 0.5.3. No Howler. TS held at 6.0.3 until 7.1 and typescript-eslint support arrive (~2026-11-24).
- The M0 gate is decided (D-014). The spike is preserved at `tools/perf/m0-gate-spike/*.patch`.
- The vendor clone at `tools/vendor/webphysics` is gitignored and disposable after M1.0.

## Waiting on the user
- **1.E.10:** 30-second watch of the settled pile on a real GPU tab. This also answers Q2 (floppiness vs weight).
- **Q1–Q3** in todo.md: numbing / individual-life opener, weight-over-flop, journalism surface. The design spec stays untouched until they rule.

## Next code (M1.0)
1. Vendor solver core `96b043c` → `src/physics/avbd/upstream/`. Make it compile and run on three r186; the fork was written for r183.
2. Write the wrapper `src/physics/avbd/solver.ts`, with D-014 defaults: substeps 4, pair/contact budgets 64/96, dropout-prevention off.
3. Port the gate to `tools/perf/gate/` as a regression harness, then delete `tools/vendor/`.
4. M1.1: revive upstream sleep (`git show 6cb1402`) and add persistent islands. The strict 1.E.8 gate applies.

## Browser-verification lessons
- Preview panes run hidden, so rAF never fires, and they may be mirrored ×6 on one GPU.
- Drive sims via a MessageChannel pump (`?auto=1`), log verdicts to the console, and poll with tiny evals.
- Never orphan a long `step(n)` eval. It wedges the main thread.
