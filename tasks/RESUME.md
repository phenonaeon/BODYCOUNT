# RESUME — pick up here next session

*Last working session: 2026-06-09 (re-plan v0.2 + M0 gate EXECUTED). Read this, then `tasks/SANITY.md`, README-First.md disposition, `tasks/todo.md` (v0.2), `tasks/decisions.md` (through D-014), `tasks/lessons.md`.*

---

## Where we are right now

**M0 IS DECIDED: D-014 = AVBD-WebGPU viable, proceed.** The pile gate ran 2026-06-09 against vendored `jure/webphysics` @ `96b043c` (clone at `tools/vendor/webphysics/`, gate scene on its `bodycount-gate` branch, our repo ignores the clone dir). Full evidence in D-014. Git: `5b04537` baseline → `a330f87` re-plan → `348bf2e` verdict.

**Three binding conditions from the gate (carry into all pile work):**
1. `substeps >= 4` for pile scenes (reference substeps=1 never converges a heap — 64% plateau, 6–10 m/s pops).
2. Heap buffer budgets `maxPairsPerBodyBroadphase >= 64`, `maxContactsPerBodySolver >= 96`.
3. **Tier-demotion (1.E.7) is the sleep layer** — the engine has no sleeping; ~20% of heap bodies breathe at 0.15–0.5 m/s forever without it. It is load-bearing for fidelity, not just perf.

**Hazards documented:** `preventPenetratingNormalDropout=true` destabilizes settled piles. Extra iterations do NOT substitute for substeps.

---

## NEXT ACTIONS (M1 — thin thread)

1. **1.E.10 human watch (carried from M0):** run `npm run dev` in `tools/vendor/webphysics`, open `http://localhost:5175/gate.html` in a real visible Chrome tab (user GPU, rAF live), watch the pile for 30 s. No comedy = M0 fully closed. `?auto=1` self-runs the whole protocol; buttons/keys: P=poke, D=drop100, Space=pause.
2. **Clean vendor + wrapper (was 1.E.2/3):** copy solver core (`src/physics/`, `src/lvbh/`, `gpuLimits.ts`) from the clone into `BODYCOUNT/src/physics/avbd/`, wrap as `createSolver/addBody/step/getPositions` with the D-014 conditions baked in as defaults. Upstream `PhysicsEngine` already has the right API shape and zero-copy `getRenderBuffers()`.
3. **1.E.6/1.E.7 tier ladder + demotion** — promoted in priority by D-014 (it's the sleep layer).
4. Then M1 order per todo.md: cel pass (1.A) → Earth-core (1.B-core) → tombstones (1.D) → witness skeleton (1.F partial) → ring minimum (1.G partial).

A clean confirmatory autorun (substeps=4 from spawn) may still be grinding in the preview when you resume — check `window.__gateReport` / console `[GATE]` lines at `http://localhost:5175/gate.html`. Its result refines D-014's numbers; it does not change the verdict.

---

## Environment lessons (browser-driven physics verification)

- Preview-panel pages run **hidden** — rAF never fires; and the panel mirrors the page (×6 contexts sharing one GPU → all numbers worst-case).
- Drive sims with a MessageChannel pump (`?auto=1` autorun), log verdicts to console, poll with tiny read-only evals.
- Never abandon an eval that's mid `__gate.step(n)` — the orphaned loop wedges the main thread and blocks HMR. Restart the preview server to clear.
- `readRigidBodyStatesAsync` can fail transiently before buffers are GPU-realized — skip-and-retry, render once on failure.

---

## Doctrine quick-reference (don't drift)

- **D-008** docs are canonical schema. **D-012** state-legislative primary. **D-013** photorealism prohibited. **D-014** AVBD viable + three conditions.
- Locked defaults (vetoable until code lands): pulse-rate magnitude, 1:1 witness scale, web-first, decorative ring, Phase-1 events = bhopal-1984 / tobacco-global / bengal-famine-1943.
- No-80% governs what *ships*; gray-box M1 scaffolding is expected.
- Levity is failure. The pile is the project. Commit at every green checkpoint.

---

*"We must draw the line."*
