# RESUME — pick up here next session

*Last working session: 2026-06-09 (Fable-5 review + re-plan). Read this, then `tasks/SANITY.md`, README-First.md disposition, `tasks/todo.md` (v0.2), `tasks/decisions.md`, `tasks/lessons.md`.*

---

## Where we are right now

**Phase 0 is COMPLETE and committed.** Baseline commit `5b04537` (2026-06-09) put all six weeks of work under version control — the repo had zero commits before that. Repo-local git identity is set (ERON / x@aixrar.com). **Standing order: commit at every green checkpoint.**

**Plan is v0.2** — re-sequenced 2026-06-09 as a milestone ladder (M0 → M1 → M2 → M3). The plan file is structurally frozen until M0 produces a verdict (D-014). Checkbox flips and review-log appends only.

**Verified green 2026-06-09:** `npm run validate-data` (103/256/0/0/0), `npm run typecheck`, `housing-financialization-market` loose end confirmed closed.

---

## THE ONLY NEXT ACTION

**M0 — the AVBD pile gate.** Open with code, not docs (lessons.md, risk #8):

1. **1.E.1** Clone `https://github.com/jure/webphysics`, run the demo in WebGPU-capable Chrome. Pin the commit.
2. **1.E.2** Vendor solver core into `src/physics/avbd/`.
3. **1.E.3** TS API wrap: `createSolver({ maxBodies, gravity })` / `addBody` / `step(dt)` / `getPositions(): Float32Array`, zero-copy storage buffers.
4. **1.E.4** Ragdoll joint constraints — **our extension, not in upstream** (capsule proxies, 6–10 capsules/ragdoll, low stiffness, critical damping).
5. **1.E.8 THE GATE:** 500 capsule ragdolls dropped on a plane → angle of repose, no jitter, no explosion on poke. Then 1.E.9 (compression), 1.E.10 (30 s, no comedy).
6. Write **D-014** verdict to `tasks/decisions.md`: AVBD viable, or fallback (Rapier capped + Tier-2-heavy choreography).

**Time-box: ~3 working sessions to a verdict.** Exceeding it IS the verdict trigger — decide with the data in hand.

No hero Blender model needed for M0 (moved to M2). No Earth, no Reaper, no tombstones until the verdict exists.

---

## Key facts from the 2026-06-09 review

- `webphysics` confirmed alive: AVBD Algorithm 1 on WebGPU (LBVH broad phase, graph-colored solves, dual updates). Chrome-only, single-author PoC. Live demo: `jure.github.io/webphysics/`.
- WebGPU now default-on in Chrome / Edge / Firefox 141+ (Win) / Safari 26 (~82% global). Risk #3 downgraded; WebGL2 fallback is telemetry-gated Phase 3.
- Six former open decisions locked as defaults (todo.md "Locked defaults" section): pulse-rate magnitude, 1:1 witness scale, web-first, decorative ring, **Phase-1 events: bhopal-1984 + tobacco-global + bengal-famine-1943**, WebGL2 demoted. User veto window open until code lands against them.

---

## Doctrine quick-reference (don't drift)

- **D-008** docs are canonical schema. No parallel JSON, no DB.
- **D-011/D-012** state-legislative primary for distance-distributed chronic harm; corporate as visible-branded `corp:` accomplice. DC clustering IS the journalism.
- **D-013** stylized geospatial Earth; photorealism prohibited (style bible §16 hard law).
- No-80% law governs what *ships*; gray-box M0/M1 scaffolding is allowed and expected.
- Levity is failure. The pile is the project.
- Admin budget ~15% per SANITY.md. After three doc edits with no code, next call must be code.

---

*"We must draw the line."*
