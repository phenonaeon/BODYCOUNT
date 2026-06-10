# RESUME — pick up here next session

*Last working session: 2026-04-26. Read this first when resuming. Then: `tasks/SANITY.md` (token/admin guardrails), README-First.md disposition, MEMORY.md, decisions.md, todo.md.*

---

## Where we are right now

**Phase 0 is COMPLETE.** All scaffold (0.1–0.8) + the schema cycle (0.0a/0.0b/0.0c) landed. Build green, typecheck/lint clean, cross-doc integrity verified zero-broken-refs (timeline → taxonomy).

**The big shift this session: state-legislative primary doctrine (D-012)** — for distance-distributed pseudomurder, primary tombstone is the legislature most culpable, not the corporate HQ. Corporate is the visible-branded `corp:` accomplice. This corrected v1 of the chronic-GPS proposals which had drifted toward corporate-HQ primaries.

---

## Files touched 2026-04-26 (load these to re-immerse)

1. `tasks/decisions.md` — **D-012 added** (state-legislative primary, extends D-011). D-011 retained.
2. `tasks/lessons.md` — first entry: state-legislative-primary default; why corporate-HQ-as-primary was the wrong call.
3. `tasks/chronic-gps-proposals.md` — rewritten v1 → **LOCKED**. ~22 chronic rows now carry US Capitol / Bundestag / NPC Beijing / Texas State Capitol / Indian Parliament / Russian State Duma / Australian Parliament / IMF / World Bank primaries with corp + harm accomplices.
4. `BODYCOUNT-taxonomy.md` — **full schema rewrite**. ~80 event rows across §1–§17, 15-column schema shape. Narrative interstitials preserved (mechanism summaries, pattern-recognition, 6-step pseudomurder structure, automobile narrative). Analytical tables retained (parser ignores per schema spec). Backup at `archive/BODYCOUNT-taxonomy.original-2026-04-25.md`.
5. `BODYCOUNT-timeline.md` — **full schema rewrite**. Era-grouped per-year rows for events + decadal markers for chronic causes. Aggregate-by-era table retained as derived analytical view. Backup at `archive/BODYCOUNT-timeline.original-2026-04-25.md`.
6. `tasks/todo.md` — 0.0a/b/c marked complete; review section updated with full session log.
7. Memory: `feedback_inline_edit_with_backup.md`, `project_state_legislative_primary.md` saved + linked from MEMORY.md.

---

## Cross-doc integrity (verified end of session)

```
Total taxonomy IDs (regex match): 104  (~80 unique events + accomplice/prose mentions)
Total timeline (id, year) refs:   69
Broken refs:                      NONE
Taxonomy IDs without timeline rows: 35  (expected sparse coverage; Phase 2 densifies)
```

Build verification:
```
npm run typecheck → clean
npm run build     → 174 ms, 3.12 kB JS, 1.52 kB gz
```

---

## Tiny loose end (NOT a blocker — cosmetic only)

The `housing-financialization-market` stub-row in §10 of taxonomy may have been removed at session end (Edit succeeded mid-flight; user interrupted re-verification before I could re-grep). When resuming, run this to confirm:

```bash
grep "housing-financialization-market" BODYCOUNT-taxonomy.md
```

If the row still exists with all-`—` cells, delete it (it violates schema-required `location_kind`). The §9 `housing-financialization` row carries the canonical data; §10 just needs a parenthetical pointer paragraph (already added).

---

## What to do next (priority order)

### IMMEDIATE — pick whichever is fresher

1. **Phase 1.E AVBD spike** (1.E.1 → 1.E.3): clone Triglav `webphysics`, run the demo in Chrome, fork into `src/physics/avbd/`, wrap as TS API: `createSolver({ maxBodies, gravity })`, `addBody({...})`, `step(dt)`, `getPositions(): Float32Array`. **This is the load-bearing risk per deep-dive §12 #1.** If 1.E.8 (drop 500 bodies → stable angle of repose) fails, we re-scope before sinking more weeks. Spike it first.

2. **Phase 1.D data parser** (1.D.1 → 1.D.2): write `src/data/parse.ts` per schema contract — read both `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md` from `import.meta.url`-relative paths; extract event-row tables (header-match); validate every required field; fail on broken `taxonomy_id` refs; expose typed `EventRecord[]` and `TimelineRow[]`. The schema is locked; the data is locked; the parser just needs writing.

These run cleanly in parallel — different subsystems, no shared files.

3. **Phase 1.A cel pipeline** (1.A.1 → 1.A.5): TSL toon node, palette texture system, depth+normal G-buffer, Sobel edge detection. Acceptance test scores against §14 of style bible (≥4.3 average, no sub-4 in silhouette/impact/sincerity).

### LATER (after 1.A/D/E land)

- 1.B Earth + camera (3d-tiles-renderer, log-depth, origin-shift)
- 1.C Reaper intro
- 1.F witness sequence (the moment)
- 1.G collect → orbital ring
- 1.H audio bed

### Open verification gates carrying forward

- Browser-side boot of capability gate + perf HUD (Phase 0.7/0.8) — needs live verification on `localhost:5173`. Has never been opened in a real browser yet.
- DC-clustering renderer: ~18 primary tombstones cluster at US Capitol, ~5 more on the IMF/World Bank block. Phase-2 visualization needs marker-cluster mode at orbital scale + GPS jitter at ground level.
- Schema parser must NOT silently coerce on missing `accomplices` fields and MUST fail the build on broken `taxonomy_id` refs (per schema spec).

---

## Three Phase-1 events still need final picks

From todo.md open decision §6:
- Bhopal 1984 — **LOCKED** as the discrete-event slot.
- Chronic / pseudomurderer slot — recommend `tobacco-global` (US Capitol primary, PMI Lausanne + Altria + China State Tobacco as visible-branded corp accomplices). Strong demonstration of D-012 doctrine + DC clustering.
- War / famine slot — recommend `bengal-famine-1943` (UK Westminster as state-actor in accomplices; polygon at Bengal). Clean force-vector for the user, taxation→famine causation, well-sourced.

These haven't been formally locked in todo.md item 1.D.5 yet — confirm before building scenes.

---

## Doctrine quick-reference (don't drift again)

- **D-008** docs are canonical schema. No parallel JSON, no DB.
- **D-011** state-violence primary, corporate visible accomplice.
- **D-012** distance-distributed chronic → state-legislative primary, corporate visible-branded `corp:` accomplice. (US Capitol clustering across many chronic causes IS the journalism.)
- Inline-edit policy: backup to `archive/<file>.original-YYYY-MM-DD.md` first; one backup per file per day suffices; git is the version log.
- "No 80%." Five finished events > fifty draft. The pile is the project.
- Levity is failure. If a body looks funny, the physics is broken regardless of correctness.

---

## Memory check on resume

Read `MEMORY.md` and skim:
- `project_bodycount.md` — what BODYCOUNT is and why
- `project_stack.md` — load-bearing tech decisions (Three.js r170+/webgpu, TSL, 3d-tiles-renderer, Rapier+AVBD-WebGPU split, depth+normal outlines)
- `project_state_legislative_primary.md` — the doctrine (new this session)
- `feedback_inline_edit_with_backup.md` — backup-then-edit policy (new this session)
- `feedback_workflow_plan_first.md` — write plan in tasks/todo.md, get verification before implementation
- `feedback_efficiency_under_rigor.md` — masterpiece-level work; no padding, full scope mandatory
- `reference_avbd_webgpu.md` — Triglav webphysics is the unlock; 1.E.8 is the gate

---

*"We must draw the line."*
