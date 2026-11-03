# Ring minimum: design note (M1.6), 2026-11-03

Code: `src/scenes/ring/` (`orbit.ts`, `ring.ts`, `legend.ts`, `ringLayer.ts`). Bench: `/src/dev/ring/index.html`. Test: `node tools/ring/ring.mts` (passes; about 6 s).

## What was chosen

**Orbit.**
- Circular, radius = WGS84 equatorial radius + 500 km. Real μ gives a period of 94.62 min and 7,613 m/s.
- One lap is 43,217 km, which holds **25,421,529 bodies at 1.7 m** (the §16.3 anchor; rounded to a multiple of 7 strands).
- **Default plane: over the first witness site.** It is the plane a due-east launch from Bhopal reaches with no plane change: inclination 23.1° (geocentric latitude), and the ring crosses Bhopal's zenith. `?ring=equator` gives the Saturn read.
- The ring is fixed in the Earth frame (the globe does not rotate). No J2 precession, no drag, no Earth-rotation boost.

**Transfer.**
- Kinematic, not integrated. Each ring coordinate (radius, angle along the ring, angle out of the plane) is a cubic Hermite in time.
- Profile: vertical lift-off, then constant pitch-over (along-track angle = Θ·s²), then circularisation. Lands with matching position and velocity (test: 0 mm, under 1e-4 m/s).
- Downrange Θ is at least 19°, and at least 1.5 × the plane change, so a site far off the ring plane doglegs at no more than ~45° heading. Duration = 2Θ/ω.
- Bhopal: 10 min, 2,284 km downrange.
- Worst corpus site: 56 min, 106°. Peak thrust-equivalent acceleration is 2.9 g; the ascent never dips below the ellipsoid.

**Scale and allocation.**
- Death *i* (0-based, in visit order) owns slot *i* forever: lap = ⌊i/N⌋, strand = (i mod N) mod 7, angle = (i mod N)·2π/N.
- The filled arc is therefore always the true count at 1:1. **Fill = total / 25.42M laps.**
- Laps that wrap become new braided tubes stacked 14 m outward, like growth rings.
- Bhopal (mid 20,000) is 34 km, 0.08% of a lap. The whole counted corpus is 1.82 billion, 71 laps, 3.09M km head to toe.
- The slot → event lookup is a binary search. Every slot index fits a u32.

**Braids and shepherding fields** (closed form, O(1) per index, written for a TSL port).
- 7 strands on an elliptical braid: semi-axes 4.2 m radial × 8 m out of plane, breathing ±25%.
- One twist per ~240 m, with wobble; the whole braid turns once per 25 min.
- The tube's centreline meanders 6 m + 2.5 m radially and 18 m + 7 m out of plane.
- Each strand sloshes ±25 m along the track over about 15 min, so strands drift past each other.
- Measured spacing: closest pair 2.36 m over 245k settled bodies (4 laps, 3 times). Tube centre clear by 2.91 m.
- **Finding: the fields must ride with the ring** (co-moving angle, like shepherd moons). Stationary fields made bodies crossing them at 7.6 km/s shake at hundreds of m/s². A 240 m twist would whirl each body 32 times a second.
- Now a settled body's acceleration is gravity's to within 0.001 m/s².

**Tumble.** Every body has its own hashed axis, rate (0.04–0.45 rad/s, either sign) and phase, plus one of 2 frozen poses.

**Entry.**
- After the hand-off a body drifts along its lap's tube centre (clear of the river) to its slot over ~2 orbits, then steps out into its strand.
- Every blend starts with zero first and second derivatives.
- Alternative: `launchForSlot` times the launch so the slot is passing at hand-off, which leaves almost no phasing. Consecutive slots pass a point 0.22 ms apart, so a 20,000-body event leaves its site in 4.5 s as one river; the catch is a wait of up to one orbit.

**Drawing.**
- One figure per u = 10ⁿ deaths. Figure m stands at slot m·u, so the levels nest: zooming adds or removes figures but never moves one.
- n is the smallest power that (a) keeps the window under the cap (16,384) and (b) keeps figures of at least 12 px from overlapping along the track.
- Figures never shrink below 12 px.
- From orbit with the whole corpus: 1 figure = 10 million deaths, about 180 figures. Riding with the ring at 30 m: 1 figure = 1 death, at true size.
- Near tier (≤ 400 m, cap 256 per pose, hero ink) and mid tier (instanced, pile ink). Gray-box proxy with the pile ragdoll's proportions, scaled to 1.7 m. No points or sprites.

**Legend.**
- Cumulative total in words ("1.82 billion"), fill ("71 full rings", "0.08% of one full ring"), arc length, and "1 figure = 10ⁿ deaths at this zoom".
- A log bar from 1 to the next decade, with one contiguous segment per event.
- Visited events with no count add **no slots**. They are listed separately as "Count not established in the sources." (the D-020 wording) and counted in the headline as "N visited events with no established count, not in the ring". They never show as 0.

**Counts.** `eventCount` (mid, else high, else low), the same figure the tombstones pulse on. Low and high are not drawn.

## Not verified
- `ringLayer.ts` and the bench have never run (no browser, no npm). They typecheck under the repo's strict flags against stubbed three types only.
- The real three API calls (`mergeGeometries`, `InstancedMesh`, `setInkId` on instances) still need a check, as do the look (§16.2: does it read as bodies?) and CPU cost. Positions are on the CPU, linear in drawn figures, and the GPU port is not built.
- The legend panel is plain DOM in the bench, not designed.

## Open questions (numbered for your ruling)
1. **Ring plane.** Over the first site (cheapest honest orbit; the ring crosses Bhopal's sky), equatorial (symmetric Saturn read), or per-event inclined rings (deep-dive §8; risks the "spread evenly" failure §16.3 warns about)?
2. **1:1 arc vs. legibility.** After Bhopal alone, the honest ring is a 34 km fleck, 0.08% of one lap, and from orbit it is a single figure "standing for 100,000". Do we keep that emptiness (history fills it), or stretch early arcs?
3. **Giant figures from orbit.** To stay ≥ 12 px, a figure at orbital zoom is drawn ~166 km tall. Is that acceptable as the far tier until the M2 silhouette impostors, or should far figures stay true-size inside an impostor band?
4. **Laps.** Stack outward as growth rings (current; 71 laps ≈ 1 km thick), lay side by side as a widening band, or tilt each lap?
5. **Phasing.** Launch immediately and drift up to half a lap along the tube centre (current), or wait for the slot (`launchForSlot`: one continuous river, up to a 95 min orbital-time wait)?
6. **Colour.** Uniform bone (current), or the event's palette per contribution (deep-dive §8)?
7. **Ranges.** The ring uses the central figure. Should the low–high spread appear anywhere (legend only, or a faint extra arc)?
8. **Overlapping events.** The ring sums visited events, so overlapping entries (e.g. PFAS global vs. Parkersburg) can double-count. Is that a methodology-page note, or a rule in the allocation?
9. **Time.** Real orbit time (94.6 min per lap), compressed (bench default ×60), or a co-moving camera near the ring with compression only for the far view?
10. **Collisions.** §7 asks for near-field collision. We currently guarantee separation and nothing collides. Is the near tier a small three-avbd island, and in M1 or M2?
11. **Who flies.** The bench flies 64 figures per event and the rest appear at hand-off. In the experience, does the whole settled pile lift off, or one figure per unit?
