# Witness skeleton: the logic layer (M1.5), 2026-11-03

This is the pure logic under the Bhopal ground scene: no rendering, no Rapier, no GPU. Everything runs in node against the real corpus:
`node tools/witness/witness.mts` gives 53 checks, all passing.

## What was built

| Module | Job |
|---|---|
| `src/scenes/witness/stage.ts` | A ground stage's local frame at an event's GPS (D-015). |
| `src/scenes/witness/emission.ts` | Corpus count → bodies, and the release schedule. |
| `src/scenes/witness/ballistic.ts` | Pile footprint model, launch annulus, aim disc, exact arcs, speed ceilings. |
| `src/scenes/witness/rng.ts` | Seeded generator: same event + seed gives the same run. |
| `src/physics/promotion.ts` | Rapier hero → AVBD pile handoff state machine and capacity ledger. |

### Stage frame
- **Axes:** a flat east/up/south frame (+X east, +Y up along the ellipsoid normal, +Z south). It is tangent to WGS84 at the event's own GPS, not the fanned tombstone; for Bhopal the two coincide.
- **Height:** 0 is the ellipsoid, which is the surface the globe draws. Real ground elevation comes with M2 terrain.
- **Rendering:** a Group under `FloatingOrigin.world`, with `position = origin` and `quaternion = stageQuaternion()`. Physics runs in stage-local metres with gravity along −Y.
- **Bhopal results:**
  - The origin decodes to its GPS exactly.
  - local→world→local round-trips within 7e-7 mm out to 1.4 km.
  - Up matches the ellipsoid normal to 0 rad, measured by cross product.
  - Flat-frame curvature error is 0.2 mm at 50 m and 3 mm at 200 m.

### Count → bodies (Q1, D-020)
- **Which figure:** the count is the corpus mid, else high, else low, the same figure the tombstone uses. Low and high travel with the plan for the card.
- **Mapping:** 1:1 while the count fits under the cap (M1: 500). Above the cap, each body stands for a whole number of deaths, k = ceil(remaining / (cap − 1)), and the last body takes the remainder. Body deaths sum to the corpus count exactly.
  - Bhopal: 20,000 deaths become 489 bodies at **1 body = 41 deaths** (the last body is 32).
  - Across the corpus, 7 of the 89 counted events fit 1:1 today.
  - As the freeze tier raises the cap, k falls toward 1 with no code change.
- **Identified life:** body 0 is flagged `identifiedLife`. It is released alone at t = 0, before an 8 s opener, and stands for one death taken from the count, so the total stays the sourced total. Its date is `null` and `individual.status` is `'unsourced'`. No name or date is invented.
- **Uncounted events (14):** these produce `kind: 'uncounted'` with zero bodies and the note "Count not established in the sources". No emission total is invented.

### Pacing
- **Shape:** taken from BODYCOUNT-timeline.md. Annual_mid marker rows are linearly interpolated, as the timeline doc prescribes, held flat outside the markers, then scaled to the taxonomy count. Events without timeline rows get a uniform rate over start..end.
- **Sequence time:** `tau = (1 − warp) · calendar fraction + warp · death fraction`, with warp 0.5. Bhopal's 1984 bodies (21% of the count) release over the first ~14 s of 120 s. At warp 0 they would be a 2.9 s flash.
- **Jitter:** seeded and stratified, so the order holds and the run replays exactly.
- **Load:** peak releases in any 3.5 s window is 27, under the 32-hero Tier 0 cap.

### Ballistic launch
- **Pile footprint:** a cone at a 20° angle of repose, packing 0.5. It uses the gray-box ragdoll's volume, 0.684 m³ from `ragdoll.ts` sizes, about 10× a real body. 500 bodies give a radius of 12.1 m and a height of 4.4 m, the same order as the D-014 gate pile.
- **Arcs:** launch points are area-uniform in an annulus 3–15 m outside the final pile. Aim points are area-uniform in a disc of 0.6 × the current pile radius. The apex is seeded in 13–19 m, then nudged in 0.25 m steps until both speed ceilings hold. The arc is the exact parabola through that apex.
- **Bhopal results:**
  - All 489 land on target analytically (error 3e-14 m).
  - Flight is 2.9–3.8 s, launch speed 15–20 m/s, tumble ≤ 1.5 rad/s.
  - Rapier's semi-implicit Euler at 1/60 s drifts ≤ 0.31 m from the analytic arc. That is irrelevant at metres-wide aim discs, and heroes hand off before landing anyway.
- **Speed ceilings:**
  - **Rapier 0.20's 400 units/s per-substep cap** (SOA 2026-09-23). It is not re-verified here, because the network is blocked. Units are metres. Our maximum is 20 m/s, 5% of the cap, so it never binds.
  - **The binding limit is the pile's impact speed, set to 20 m/s.** three-avbd runs one substep at 1/60 s (D-021) with discrete collision, so 20 m/s moves 0.33 m per step, about one trunk depth. This is a **hypothesis**: D-014's 30 m/s rain ran on the old fork at 4 substeps. It needs a three-avbd bombardment run in the gate.
- **Damping:** heroes fly with zero linear damping. D-019's heavy damping belongs to the pile.

### Promotion policy
- **Lifecycle:** `queued → flight → promoted`.
- **Budget guard:** a hero reserves its AVBD slot at launch. When the hero cap (32) or the pile budget (500 active ragdolls) is full, bodies wait on the ground and the schedule slips, rather than circling in the air.
- **No shared contact:** Rapier cannot see the pile. "Promotion on pile contact" therefore means handing off *just before* contact. The pile solver then owns the impact, which it must anyway.
- **Triggers:**
  1. Descending with the trunk centre within 3 m of the pile surface. This is above the 2.61 m safe floor: 1.94 m of reach plus 2 steps at 20 m/s.
  2. A Rapier contact.
  3. A timeout at planned flight × 1.25 + 0.5 s.
- **End-to-end Bhopal runs:**
  - Default budget: all 489 bodies reach the pile, all near-pile. Minimum clearance is 2.69 m. Peaks are 26 heroes and 489 slots.
  - Budget 64 with a 6 s freeze stand-in: all 489 reach the pile, never over budget, worst ground wait 0.76 s.
- **Handoff:** the mapping to `PileSolver`/`addRagdoll` is documented in `promotion.ts`.

## Not verified here
- No typecheck, lint or browser: CI is the only typecheck. The node tests prove the logic only.
- The Rapier speed cap figure, as above.
- The 20 m/s impact ceiling, as above.
- Rapier and three-avbd behaviour at handoff (pose pop, impact look).

## Open questions for the user
1. **Scale above the cap.** Is "1 body = 41 deaths", stated on the card, acceptable for M1 Bhopal? The alternatives:
   - a 1-2-5 ladder (1 body = 50 deaths, 400 bodies), easier to read;
   - 1:1 bodies for a sample, with the counter running on past the pile.
2. **The identified life's body.** Is it flung like the others, or presented apart (placed, held, not thrown)? "On their own terms" suggests apart. Is taking their one death out of the pile's count right?
3. **The unsourced opener in M1.** Body 0 carries an "individual not yet sourced" state. Should M1 show that slot, or skip the opener until Phase 2 sources a person?
4. **Uncounted sites (14).** Today they emit nothing. The options:
   - (a) No witness sequence: the quiver and "Count not established" only.
   - (b) The identified life only, once sourced.
   - (c) An open-ended stream with no counter end. I advise against (c): any rate implies a magnitude.
5. **Bhopal data conflict.** The interpolated timeline sums to 47,850 against the taxonomy mid of 20,000 (×2.39). The marker rows alone sum to 13,300. The schema says they should agree. The 1984 share swings with the reading: 21% when scaled, 75% from marker rows only. The taxonomy's "~1 death/day" (≈365/yr) also disagrees with the timeline's 800/yr in 2000. Which figure governs? A corpus fix is needed either way.
6. **Pacing.** Is 120 s of count after an 8 s opener right for Bhopal? The spec gives no number. Is warp 0.5 the right balance between "the night" and "the decades"?
7. **Stage layout.** The pile stands at the GPS point and bodies launch from a 15–27 m ring around it. Where does the user stand, and should launches come from the user's side, behind them, or all round?
8. **Flight pose at handoff.** `addRagdoll` rebuilds the upright pose. The options:
   - Heroes fly near-rigid, so there is no pop.
   - The pile gets a posed constructor. With plastic joints, the thrown pose then becomes the body's permanent rest pose ("it keeps the shape it was thrown in"). That is a look call.
9. **"500 bodies" at M1 exit** is read as 500 ragdolls (5,000 solver bodies, the D-021 spike's pile). Please confirm.
