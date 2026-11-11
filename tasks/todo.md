# BODYCOUNT — Build Plan

**Version:** 0.4. Re-planned 2026-11-10 after a full review (`tasks/progress-report-2026-11-10.md`).
**v0.3**, with every per-milestone build note, acceptance command and measurement, is kept verbatim at `archive/todo.original-2026-11-10.md`. This file does not repeat it.
**Governing docs:** `README-First.md`, the design spec, the style bible, the deep dive, the taxonomy and timeline, and `tasks/decisions.md` D-001…D-022.

---

## Disposition (unchanged)

- Doctoral-thesis-level work. Efficiency under total rigor.
- The pile is the project. Levity is failure. Photorealism is prohibited (D-013).
- The no-80% law governs what **ships**. Greenlight is style bible §14 average ≥ 4.3 with no sub-4 in silhouette, impact or sincerity.
- Depth over coverage: Bhopal to standard before a second event is touched.

## What changed in v0.4

1. **The constraint moved.** Code is ahead of judgement. About 107 questions wait on the user, and most built work is unseen. The plan is now ordered by what unblocks judgement, not by what can be built next.
2. **A build freeze on new subsystems** until the M1 exit is tagged. Bug fixes, verification and work that a ruling has unblocked are allowed. Nothing new gets its own bench.
3. **Every item carries a verification level:** T node-tested · C headless CPU · G real GPU · H judged by the user. "Done" means H. Notes must say which level a thing reached.
4. **The shell is parked** for Phase 1 (recommended; awaits the user's A/B/C). Freeze engages at aftermath, not during the witness, so the pile compresses while it is being watched.
5. **Two rulings are promoted above everything:** the corpus numbers and the body's scale.

---

## The system as built

```
index.html → src/main.ts → src/app/        journey state machine, views, ring plan
                             │
     ┌───────────────┬───────┴────────┬──────────────────┐
 scenes/earth    scenes/witness    scenes/ring        ui/ + data/
 quadsphere      stage (local ENU) 1:1 slot alloc     source card, controls,
 coast SDF       emission plan     braids, transfer   site index, number mode,
 ink lines       ballistic launch  legend             text equivalents,
 markers, arcs   completion                           corrections, methodology
 extents
     │               │
 camera/         physics/
 WGS84 doubles   rapier/  ≤32 heroes in flight (CPU, Rapier 0.20)
 floating origin    │ handoff: posed ragdoll, per-part velocity
 orbit + descent  avbd/   pile, 500 ragdolls (three-avbd 0.3.0 + D-022 patch, WebGPU)
 20,000 km→1.7 m    │ freeze: settled ragdolls pinned, drawn from records
                  pile/   active shell over frozen core (PARKED)
     │
 render/  toon ramp · MRT colour/normal/ID · ink pass (ID ∪ depth ∪ normal) · body/ (draft)
 audio/   Web Audio bus: 16 HRTF impact voices, impact bed, ring sub-bass, aftermath duck
```

**Boundaries that hold and must keep holding**
- `physics/avbd/solver.ts` is the only import of `three-avbd`; `physics/rapier/heroWorld.ts` is the only import of Rapier.
- `physics/avbd/ragdollShape.ts` is the one ragdoll table for the pile, the shell, the heroes and the body mesh.
- `data/` reads the source `.md` files as ground truth and is read-only at runtime.
- `src/dev/*` benches are never an input to the production build.
- Scenes own their lifecycle; `src/app/` is the only place that sequences them.

**Budgets**
- Target: 60 fps on an RTX 3060-class GPU, p99 ≤ 25 ms. **Unmeasured on that class.**
- Measured on the laptop (Maxwell): pile step 32–40 ms at 500 ragdolls, flat in body count; Rapier 0.8 ms; earth 189 draws / 592k tris at orbit.
- Active pile budget 500 ragdolls; hero cap 32; Bhopal is 489 bodies at 1 body = 41 deaths.

---

## Stage A — Land and stabilise

- [x] Merge the cloud branch into `main`; all 17 checks green on the merged tree. *(2026-11-10)*
- [x] Local lint ignores gitignored scratch.
- [x] First real-GPU run of the merged app: the whole journey at `cap=30`, no errors (numbers in RESUME).
- [ ] **User:** push `main`; delete `tools/vendor/` and the stale remote branches (list in the progress report §6).
- [ ] **User:** rule on D-023 (methodology page route), then rebase and land draft PRs 1–3.
- [ ] Commit or discard the uncommitted witness-bench journalism wiring in `.claude/worktrees/ui-witness-a11y-07622b`.

## Stage B — Two rulings that sit under everything

Do these before any look pass. Each is a short sitting with the user; each changes numbers everywhere downstream.

- [ ] **B1. Body scale.** The ragdoll is 3.02 m; the bible's anchor is 1.7 m. Recommended: shrink `ragdollShape.ts` to 1.7 m (with the arm and shoulder fixes from hero-body Q2–Q4 in the same change), then re-run the gate once and re-derive yield, freeze thresholds, launch ring and impact ceiling. One change, one re-tune.
- [ ] **B2. Corpus truth.** The headline claims and the ring total do not match the rows (`tasks/corpus-audit-2026-11-03.md`, 28 decisions). Minimum for Phase 1:
  - which side governs when the timeline and the taxonomy disagree (decides Bhopal: 20,000 or 47,850);
  - a dedup rule for the totals and the ring;
  - the README's "36–48M" and "~1980" either re-derived from the rows or re-sourced.
  - The other decisions can wait for Phase 2, but nothing is shown publicly until these three are settled.

## Stage C — M1 exit: one GPU sitting

One session at the user's machine, visible tab, in this order. Each step records its numbers in `tasks/RESUME.md`.

- [ ] **C1.** Gate `?auto=1` at the new scale: settle, poke, compression verdicts.
- [ ] **C2. M1.1c look pass** (folds in the old 1.E.10): yield force 15–40 under ink. Heavy, uncanny bend, never comic. *The user picks the number.*
- [ ] **C0. Profile the ground frame.** 44 ms average at 30 bodies with under 1 ms of physics and 56k triangles (2026-11-10 run), against 16–18 ms at orbit. Separate `pump=1`, the ink/MRT post and the pane before anything else is measured on the ground.
- [ ] **C3.** Fix before the app run:
  - handoff 5.06 m below the trigger surface (witness run, undiagnosed);
  - residents kicked to 11.8 m/s by bombardment. Find the impact speed at which settled bodies stay put, and cap the launch to it.
  - freeze off during the witness, on at aftermath.
- [ ] **C4.** The app, unattended, 500 bodies: `/?event=bhopal-1984&auto=1&perf=1&pump=1`. Record `__appReport`.
- [ ] **C5.** The same run watched and heard, sound on. First look at: the pile's position under the stage transform, the stage pop at 30 km, ink on flight and landing, the ring after one event.
- [ ] **C6.** A run on RTX 3060-class hardware, or the nearest available. If none is available, say so in the report and carry the risk.
- [ ] **M1 exit:** C1–C5 pass, numbers recorded, tagged `m1-thread`.

## Stage D — Rulings in three batches

Each batch is one sitting. Engineering prepares each as a one-page sheet: the question, the options, a recommendation, and what it unblocks. Nothing in a batch is built further until it is ruled.

| Batch | Covers | Count | Source notes |
|---|---|---|---|
| D1 Body and pile | hero body, shell A/B/C, still-mode pile | 14 + 2 | `hero-body`, `shell-design` |
| D2 Witness, ring, sound | witness, ring, the thread, audio | 9 + 11 + 16 + 11 | `witness-design`, `ring-design`, `m1-thread`, `audio-design` |
| D3 Words and journalism | 13 texts, 2 rulings, the remaining audit decisions | 15 + 25 | `journalism-a11y`, `corpus-audit` |

## Stage E — M2: Bhopal to standard

Ordered by dependency. Nothing here starts before its batch is ruled.

- [ ] **E1. Hero body to §14** (after B1, D1). Close the draft's gaps: hands, damage states, contour-vs-internal line weight, the ink halo. Then swap it into the pile through the zero-copy pose buffer (never run) and re-run the gate with it.
- [ ] **E2. Compression that reads.** With the hero body in, check that load visibly deforms the bottom of the pile. If freeze at aftermath still reads as rigid, frozen bodies need re-promotion under load.
- [ ] **E3. Reaper intro and the eye counter.** The largest unbuilt piece of the original Phase 1. Shader warm-up happens behind it.
- [ ] **E4. Ground at Bhopal.** Regional terrain (GMTED2010, contour-stepped) and an event-space stage; removes the 30 km pop. Lighting per the D2 ruling (the leak happened at night).
- [ ] **E5. Impact-frame grammar,** pacing from the timeline, aftermath silence.
- [ ] **E6. Sound, tuned by ear** (after D2).
- [ ] **E7. Journalism surface to standard** (after D3): the user's 13 texts, methodology page, corrections log, content note, the one identifiable life (Q1), sourced.
- [ ] **E8. Accessibility to WCAG 2.2 AA:** reduced-motion path complete, keyboard and a real screen-reader pass, mobile presets.
- [ ] **E9. §14 scoring** of bodies, globe and ground, by the user.
- [ ] **E10. Cold first-time-viewer test.** "Ragdolls", "characters" or "cool demo" is a fail.

## Stage F — M3: Phase 1 exit (all must hold)

- [ ] 60 fps on an RTX 3060-class GPU; p99 ≤ 25 ms; load → Reaper ≤ 4 s; Reaper → globe ≤ 2 s; tombstone → ground ≤ 3 s.
- [ ] Gate passed with the hero body.
- [ ] §14 ≥ 4.3 with no sub-4.
- [ ] Bhopal sequence approved by the user.
- [ ] WCAG 2.2 AA audit passed.
- [ ] Then, and only then: events two and three (one distributed, one war).

## Phase 2 / 3 (re-plan after M3)

- **Phase 2:** full corpus, the active shell for piles past 500 (reopen on three-avbd 0.4 storage), timeline scrubber, ring over 1206–2024, Tiers 3–4, commissioned score, per-event journalism review.
- **Phase 3:** cloth and damage, mobile, WebXR. A WebGL2 fallback only if telemetry warrants it; it would be Jolt on CPU.

---

## Working rules

1. **One integration branch.** Cloud sessions push to one `claude/**` branch; it is merged to `main` at the end of every session, not weeks later.
2. **Cloud agents build only what the cloud can check** (pure logic, node tests, headless boots) or what feeds a sitting already on the calendar. They do not open new subsystems.
3. **Every design note ends in at most 5 questions,** each with a recommendation. A longer list means the note is not finished.
4. **Local green before commit:** `npm run typecheck && npm run lint`, plus the suite for the area touched. CI runs all of them.
5. Admin stays under ~15% of a session (`tasks/SANITY.md`).

## Small engineering debts (do in passing, not as projects)

- Drop `3d-tiles-renderer`: nothing imports it, and our controller plus `descent.ts` covers 20,000 km → 1.7 m. This closes the `GlobeControls` spike without running it. *Needs the user's nod, since v0.3 left it open.*
- Remove `src/dev/spike-avbd/` once nothing in the cloud harness names it.
- File the three-avbd colour-ratchet issue upstream (`tasks/upstream-three-avbd-colour-ratchet.md`, drafted).
- Fold `ragdollLayout.ts` masses into `ragdollShape.ts`.
- Ink ID ranges overlap between ring figures and witness heroes (30,000+).
- `.claude/settings.local.json` is tracked; it should be local only.

## Watchlist (dated triggers, not tasks)

| Trigger | Expected | Action |
|---|---|---|
| TypeScript **7.1** stable + typescript-eslint support | 2026-11-24 | Upgrade from 6.0.3 |
| three-avbd **0.4.0** on npm | soon | Upgrade from the 0.3.0 pin; check whether D-022's patch is still needed; run the gate |
| dimforge **nexus** JS bindings | Q1 2027 | Re-evaluate the pile solver |
| Rapier soft bodies | when stable | Evaluate for Phase 3 |
| Natural Earth 6.0 | unverified | Swap in before Phase 2 if released |

## Risk register v0.4

1. **The numbers are not defensible as published** (NEW, top). Mitigation: B2 before anything public.
2. **Judgement backlog:** built work outruns the user's review. Mitigation: build freeze, batches D1–D3, the 5-question rule.
3. **Levity:** bodies kicked or bouncing under bombardment; a 3 m mannequin. Mitigation: B1, C3, E10.
4. **Compression lost to freezing.** Mitigation: freeze at aftermath only; E2.
5. **Performance unknown on the target GPU.** Mitigation: C6.
6. **A single-maintainer physics dependency carrying a local patch** (three-avbd). Mitigation: the `PileSolver` boundary, the gate as regression, upstream the fix, the nexus watch.
7. **Hero body cannot reach §14 procedurally.** Mitigation: E1 decides early; the fallback is an authored Blender model, as the deep dive first assumed.
8. Admin gravity. Mitigation: SANITY.md.

---

## Review log

*Entries before 2026-11-10 are in `archive/todo.original-2026-11-10.md` and in git.*

### 2026-11-10 — Full review, merge, re-plan v0.4
- Reviewed all work against the original Phase 1; report in `tasks/progress-report-2026-11-10.md`.
- Merged the cloud branch (33 commits) into `main`; 17 of 17 checks pass; first real-GPU boot of the merged app.
- Lint scope fixed; redundant `.gitkeep` files removed; v0.3 archived.
- **Next action:** Stage A items for the user, then B1 and B2.
