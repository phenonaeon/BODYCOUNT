# BODYCOUNT — Lessons

Corrections we will not repeat. Append-only — each entry dated. Read at the start of every session.

---

## 2026-04-26 — Default to state-legislative primary for chronic / distance-distributed pseudomurder

**The drift.** In `tasks/chronic-gps-proposals.md` v1 I placed primary tombstones at corporate HQs for several chronic categories (PMI Lausanne for tobacco, ExxonMobil Spring TX for air pollution, Bayway for lead, AB InBev Leuven for alcohol, Bayer Leverkusen for pesticides, Dow Midland for microplastics, 3M Maplewood for PFAS, etc.). I read these as "corporate-led but state-complicit" cases under D-011.

**Why that was wrong.** The state-legislative gate is upstream of corporate execution in every chronic-distance-distributed case. Corporate HQ as primary lets the legislature — the body that licenses, fails to legislate, refuses to ratify, or actively preempts state-level regulation — off the hook. That is exactly the responsibility-diffusion the project exists against. The lawmaker who could have acted and did not is the perpetrator-of-record; the corporation is the accomplice rendered visible.

**The corrected default (D-012).** For `location_kind: pseudomurderer` rows, primary GPS = legislative centre most culpable; corporate accomplice = `corp:Name@lat,lon` in the `accomplices` column with logo/wordmark visible at render time; harm site (when load-bearing) = `harm:` entry. For geographically-concentrated harms (wars, polygon-bound famines, point-located industrial disasters), primary stays at the harm — state-legislative actor goes into `accomplices` as a `state:` entry.

**How to avoid the drift in the future.**
- When a chronic / distance-distributed cause needs a GPS, ask first: "which legislature could most have prevented this and chose not to?" Pick that as primary by default.
- The corporate executor goes in `accomplices`. Do not centre the corporation unless the harm is geographically concrete AND the corporation is the singular operator (e.g., Minamata: Chisso plant; Bhopal: Union Carbide plant — these are point-events, not chronic-distributed).
- US Capitol clustering across many chronic categories is the journalism, not a problem to solve.
- D-011 + D-012 read together: state actor / state-legislative is the default principal across the corpus; corporate is the visible-branded accomplice; harm-site is rendered as polyline / polygon / `harm:` accomplice depending on whether it dominates the visualization.

---

## 2026-04-26 — Don't sink token budget into bulk data entry while the load-bearing risk is unspiked

**The drift.** In the same session I corrected the corp-HQ drift (above), I then spent ~80% of remaining token budget rewriting `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md` into schema shape — ~80 event rows, era-grouped per-year timeline rows, full prose-preservation pass. Zero code shipped. The AVBD-WebGPU spike (deep-dive §12 risk #1, the *gate that decides whether the project is buildable*) sat untouched.

**Why that was wrong.** The 0.0c doc rewrite was checked-off-flagged in `tasks/todo.md` as a Phase-0 prerequisite, but its only consumer is the data parser (1.D), and 1.D itself is parallel-able with 1.E (AVBD spike). The schema spec, the doctrine, and the locked GPS picks were the actually-load-bearing artifacts — the bulk row-fill is data entry that a script, an incremental parser-driven landing, or a future agent could do for orders of magnitude less token. I treated the comfortable front as gating the uncomfortable front. Same anti-pattern shape as corp-HQ drift: over-completing what's adjacent to the unblocked instead of going at the actual gate.

**The corrected default.**
- When facing "doctrine work + bulk data entry + risky technical spike" in the same session, **always do doctrine + spike first.** Defer bulk data entry until either (a) it blocks the spike, or (b) a parser consuming the data exists and breaks on missing rows.
- "Phase 0 prerequisite" in `tasks/todo.md` is not a license to sink the session into bulk completion. Re-read the deep-dive's risk register at session start: the load-bearing risk has priority over the well-defined work, even if the well-defined work feels more "shippable."
- Token-per-progress is a real budget. Bulk data entry is high-token-low-information; spike work is low-token-high-information (a 200-line solver wrapper that proves AVBD-WebGPU stable-stacks 500 bodies is the difference between project-viable and project-rescope). Pick the high-information work.

**How to apply on resume.**
- Open the next session with the AVBD spike (1.E.1 → 1.E.8) or the data parser (1.D.1) — code, not docs.
- If a doc-rewrite is genuinely required mid-session, scope it tightly: one section, one schema-validation pass, then back to code.
- The bulk taxonomy/timeline rewrite is now done (this session, expensively); future sessions inherit it. The lesson is to not re-make this trade.

---

## 2026-06-09 — Re-check upstream before planning around its limitations

**The drift.** Plan v0.1 (and v0.2, written hours before the spike) budgeted 1.E.4 "ragdoll joint constraints" as *our extension* — "not in upstream; budget as original work." Thirty seconds after cloning, the file list showed upstream had shipped spherical/fixed joints, springs, soft bodies, a complete 10-part `ragdollFactory`, and a 1,000-ragdoll avalanche demo — six weeks of upstream progress the plan never re-checked. The "our extension" line survived two plan revisions because it was inherited, not re-verified.

**Why it matters.** Planning around a stale capability snapshot inflates estimates, mis-prioritizes risk (the risk register carried "ragdoll joints are our own work" as a cost), and — worse in the other direction — could have produced weeks of building something that already existed.

**The corrected default.**
- Any plan line that asserts what an external dependency *can't do* gets re-verified against the live repo **before** the plan revision ships, not during the spike. A `git log -3` + file listing costs one minute.
- Fast-moving single-author PoCs (the exact kind we vendor) move fastest precisely while we're not looking. Pin commits for stability, but re-survey before every planning pass.
- Corollary from the same session: the spike surfaced the *real* extension work in hours (substeps tuning, heap budgets, tier-demotion-as-sleep) — none of which any amount of planning would have predicted. Spike early; the plan's risk list is hypotheses, not findings.
