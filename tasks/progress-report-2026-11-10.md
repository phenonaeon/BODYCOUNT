# BODYCOUNT — Progress report, 2026-11-10

*Lead-engineer review of everything in the repository and on GitHub, measured against `README-First.md`, the design spec, and the deep dive's Phase 1. The plan that follows from it is `tasks/todo.md` v0.4.*

## 1. Verdict

The engineering thread exists end to end: orbit → tombstone → ground → witness → pile → ring → orbit runs in the real app. The load-bearing risk named in April, whether a GPU pile of 500 ragdolls can settle in a browser, is answered yes.

Nothing is yet at the standard the project sets for itself, and most of what was built in the last two sessions has never been seen or heard by you. The project is no longer limited by code. It is limited by three things only you can supply: looking, listening, and ruling. About 107 questions are waiting on you, and two of them (the corpus numbers and the body's scale) sit underneath everything else.

The recommendation is to stop widening and close the loop: one GPU sitting to reach the M1 exit, then rulings in three batches, then Bhopal alone to standard.

## 2. Against the original Phase 1 (deep dive §11)

| Phase 1 goal | State | Evidence | Gap to standard |
|---|---|---|---|
| Reaper intro | **Not started** | — | The whole scene, the eye counter, shader warm-up |
| Earth navigation, stylized | Built; **you approved the look** (10-19) | `earth:verify`, `earth:precision`; 189 draws at orbit | Regional terrain; stones crowd Asia at orbit; extents and approach radii unseen |
| 3 tombstones | Exceeded in gray box: 103 events, 284 accomplices, source cards | `earth:markers`, `earth:extents` | Final stone and logo art; card copy |
| Zoom to ground + full witness | Wired in the app; witness bench ran 489 bodies on the laptop GPU | 32.8 ms pile step; handoff pose turn 0.02° | Flat disc for ground; no impact frames; two handoff findings; unseen under ink |
| Pile of ~500, settled, on GPU | **Gate passes** on three-avbd: settle, poke, compression | 99.7% settled, max 0.34 m/s, 32–40 ms/step on the laptop | Look pass not done; frozen bodies do not compress (§5) |
| Full cel pipeline | Toon ramp + ID/depth/normal ink working | ink bench A/B | Bodies are boxes; hero body draft self-scores ~2.75 against a 4.3 bar |
| Single audio bed | Bus built and wired into benches | 61 node checks, 26 offline-render checks | **Never listened to** |

Built beyond the original Phase 1, on purpose: the journalism and accessibility layer (pulled forward from Phase 3), the orbital ring math, a corpus audit, and a headless cloud bench.

**Schedule.** Phase 1 was estimated at 8 weeks. It is 28 calendar weeks since the April baseline, but the history shows 8 working days of commits, with a 15-week gap from June to September. Effort is not the problem; the calendar is not a useful measure here, and the README says so.

## 3. What is verified, and how far

Four levels: **T** node-tested in CI · **C** ran headless on CPU (SwiftShader) · **G** ran on the laptop GPU · **H** judged by you.

| Subsystem | T | C | G | H | Note |
|---|---|---|---|---|---|
| Corpus + parser | ✓ | | | open | 101 audit warnings, 28 decisions |
| Cel + ink | ✓ | ✓ | ✓ | partial | Two ink findings (halo, single width) |
| Globe, coast, atmosphere | ✓ | ✓ | ✓ | ✓ | Approved 10-19 |
| Tombstones, cards | ✓ | ✓ | ✓ | partial | D-020 ruled; extents and approach unseen |
| Pile solver (500) | ✓ | ✓ | ✓ | open | M1.1c yield look pass |
| Freeze tier | ✓ | ✓ | ✓ | — | Cost flat on this GPU |
| Active shell | ✓ | ✓ | **fails** | — | Does not converge; needs your A/B/C |
| Witness bench | ✓ | | ✓ | open | −5.06 m clearance; residents kicked to 11.8 m/s |
| Ring | ✓ | ✓ | | open | Never on a GPU |
| M1 thread app | ✓ | ✓ (30 bodies) | ✓ (30 bodies, today) | open | See §6; never at 500 |
| Audio | ✓ | offline | | open | Never heard |
| Journalism / a11y | ✓ | | | open | 13 texts, 2 rulings; no screen reader run |
| Hero body | ✓ | stills | | open | 14 questions |
| Reaper, terrain, impact frames | | | | | Not started |

The test base is real: 17 commands, all passing on the merged tree today (typecheck, lint, data validation and audit, 13 node suites, production build). But the project's success criteria are perceptual, and the H column is nearly empty.

## 4. Findings, most serious first

1. **The headline numbers do not match the corpus.** The README claims "36 to 48 million" deaths a year; the 2024 rows sum to 27.9M (19.6–36.1M). "Exceeded WWII by ~1980" holds only from 1988–90. The ring's 1.82 B total double-counts (British India famines twice, the Yemen pair, WWII overlaps). 23 of 68 events miss their own taxonomy figure by more than 20%; Bhopal is one of them (47,850 interpolated against 20,000). For a work that asks to be cited by historians, this is the largest risk in the project, and no code can fix it. `tasks/corpus-audit-2026-11-03.md`.
2. **The body is 3.02 m tall.** The ragdoll kept the old fork's dimensions; the style bible's anchor is 1.7 m. Every tuned physics number (yield force, freeze thresholds, launch and impact speeds, pile height, the ring's 1.7 m slot) depends on it. Rule on scale before any look pass, or the look pass gets repeated.
3. **Freezing trades away compression.** The README calls it non-negotiable that adding to the top deforms the bottom. Frozen ragdolls are rigid, so the compression verdict passes trivially with freeze on. At 500 bodies the freeze tier also saves nothing on this GPU (cost is dispatch latency, flat at ~34 ms). Phase 1 does not need it during the witness; it should engage only at aftermath.
4. **The active shell is not converging,** and Phase 1 does not need it. It exists for piles beyond the 500 active budget. Recommendation: park it (your option A) and reopen it in Phase 2 with the three-avbd 0.4 storage model.
5. **Verification debt.** Roughly 12,500 lines landed from parallel cloud agents on 11-03 to 11-11, CI-green, unseen. Each area also produced a question list. Building more before those are looked at adds to the debt faster than it adds to the work.
6. **Performance is unmeasured on the target.** All GPU numbers come from a Maxwell-class laptop the notes put at ~20× slower than a 4090. The M3 target is an RTX 3060. Nobody has run the project on one.
7. **Two real bugs from the witness run:** a trunk handed off 5.06 m below the trigger surface, and settled residents kicked to 11.8 m/s by bombardment. The second one is a levity risk (bodies bouncing), which the README names as complete failure.
8. **Repository drift.** `main` and the cloud branch had diverged by 4 and 33 commits; local lint had been broken by gitignored directories for the third time. Both fixed today (§6).

## 5. What went well

- The decision discipline held. 22 dated decisions, each with a reversal cost; the D-021 solver swap was made on measurements (400 ms → 32 ms per step) and was right.
- Two upstream defects were root-caused rather than worked around: the joint-limit energy pump and the three-avbd colour-cap ratchet (D-022, a 4× step-cost fix).
- Precision at planetary scale is solved and tested from 20,000 km to 1.7 m.
- Citation is structural: every tombstone opens a sourced card, uncounted events are never drawn as zero (D-020), and a text equivalent exists for all 103 events.
- The lessons file is being used; the April mistake (bulk data before the risky spike) was not repeated.

## 6. Actions taken in this review

- **Merged** `origin/claude/busy-archimedes-5ut3w9` (33 commits) into `main` locally. Two conflicts, both resolved by keeping both sides (`package.json` scripts, `tasks/RESUME.md` entries).
- **Verified** the merged tree: all 17 checks pass.
- **First real-GPU run of the merged app** (laptop, `/?event=bhopal-1984&auto=1&perf=1&pump=1&cap=30`): the whole journey completed with no errors in 418 s. The pile draws in the right place. Handoff is clean (pose turn 0.01°, clearance 2.66 m). One new finding: on the ground the frame costs 44 ms average with under 1 ms of physics and only 56k triangles, while orbit holds 16–18 ms at 1.2M triangles. The ground cost is undiagnosed and is now the first thing to profile. Full numbers in `tasks/RESUME.md`.
- **Fixed local lint for good:** ESLint now ignores `.claude/`, `.gate-dist/` and `tools/vendor/`, the gitignored scratch that broke it in June, September and November.
- **Removed** 8 redundant `.gitkeep` files from directories that now hold code.
- **Archived** plan v0.3 to `archive/todo.original-2026-11-10.md` and wrote plan v0.4.
- **Updated** `ARCHITECTURE.md` and `tasks/RESUME.md` to match the tree.

**Not done, needs you:**
- Nothing is pushed. `main` is ahead of `origin/main` locally.
- `tools/vendor/` (415 MB, retired by D-021) is still on disk; deleting it was blocked by the permission guard. Its two local commits are preserved as patches in `tools/perf/m0-gate-spike/`.
- `.claude/worktrees/witness-head.ts` is a stray 30 KB untracked file.
- `.claude/worktrees/ui-witness-a11y-07622b` holds **uncommitted work** (journalism controls in the witness bench, ~250 lines). Left untouched.
- Draft PRs 1–3 (ring a11y, methodology page with proposed D-023, earth a11y audit) now conflict with `main` and need a rebase after you rule on D-023.
- Stale remote branches to delete once pushed: `spike/three-avbd` (merged), `claude/hopeful-wright-te1tut` and `claude/trusting-newton-09a7jh` (October duplicates of work `main` did separately). `spike/shell-cluster` stays as the record of a falsified approach.
