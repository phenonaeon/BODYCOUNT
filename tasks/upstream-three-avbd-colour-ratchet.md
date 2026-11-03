# Draft issue for three-avbd (not filed; the user decides)

**Title:** Colour cap only ever grows: a fallback colour (cap − 1) persists as colouring state

**Version:** 0.3.0 (npm). Read in `build/avbd2d/gpu/wgsl-topology.js` and `build/avbd3d/gpu/solver.js` (`adapt`).

**What happens.** In a scene where dynamic bodies are added in contact with others, every few seconds (bodies re-added at rest on a pile), `colorCap` climbs to `MAX_COLORS` over a minute and stays there. In our 500-ragdoll scene (~5,000 bodies), the colours actually needed stay at 6–9, but the cap reached 42–64. Each colour below the cap is a dispatch per iteration, so step time rose from ~35 ms to ~180 ms on our laptop GPU, while GPU-side time stayed ~16 ms.

**Evidence.** A histogram of `color[b]` over the dynamic bodies at cap 42 is dense from 0 to 6, plus single bodies at 11, 16, 21, 26 and 36. The gaps are 5 apart, which is `COLOR_SPARE + 2`.

**Mechanism.**
1. A body left without a colour below the cap (`round` gives `(cap − 1) | PENDING`, or it is still `NO_COLOR`) is bucketed at `cap − 1` in `colorCount`. That is right for the step.
2. `colorCount` also stores `cap − 1` (without `PENDING`) as the body's colouring state for the next step.
3. Next step, `colorCompact` lowers a colour only for a local priority maximum. A body with neighbours usually keeps `cap − 1` indefinitely, even though `smallestFree` would give it a low colour.
4. `C_NUM_COLORS` is the maximum colour, so "used" stays at the old cap. `adapt` grows the cap to used + 5 on the next clash and never meets its shrink rule (used + 5 < cap). Each clash leaves a new straggler 5 higher, and the cap ratchets up.

**Causal check.** Writing `NO_COLOR` over both colour-state halves and setting `colorCap = 12` mid-run dropped the step from 118 ms to 27–29 ms. The cap then settled at 9, with 6 colours used and no clashes.

**Fix we run (patch-package, `patches/three-avbd+0.3.0.patch`).** `colorCount` keeps the fallback colour for this step's bucket but stores it flagged `PENDING`. `colorScatter` masks with `0xff`, so it is unaffected. `colorCompact` treats a `PENDING`-flagged state as `NO_COLOR`, so the next step's rounds give the body a free colour.

**Result with the fix.**
- The cap rises on a clash and shrinks back (12 → 17 → 11).
- Our pile gate is bit-identical through settle.
- The compression phase (1,000 bodies dropped on a settled pile) went from 48–62 ms to 37 ms per step.
- The shell scene went from ~180 ms to 32–40 ms per step.
