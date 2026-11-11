# Audio bus: impact layers, bed collapse, ring sub-bass (M2, D-016), 2026-11-03

The Web Audio bus under every scene: procedural body impacts with HRTF placement, a 16-voice pool that collapses into an impact bed above the cap, the ring's sub-bass, distant wind, and the aftermath silence. No samples, no dependencies, no drums, no rhythm. Sound is off until the viewer turns it on.

**Nothing here has been listened to.** Every number below is a starting point for a listening pass, not a finding. The tests prove levels, limits, timing and determinism. They say nothing about whether it sounds like bodies.

## What was built

| Module | Job |
|---|---|
| `src/audio/index.ts` | The API scenes call: `createAudio()`, `resume()`, `impact()`, `setListener()`, `setRingLevel()`, `setAmbience()`, `aftermath()`, `beginEvent()`, `mute()`. Wiring notes in its header. |
| `src/audio/bus.ts` | The graph: 16 HRTF voice slots, bed, ring, ambience, event duck, glue compressor, limiter, ceiling, volume, mute. |
| `src/audio/voices.ts` | Pure: the voice pool (priority, stealing), the bed estimator (rate → level, density), the bed textures. |
| `src/audio/impact.ts` | Pure recipe from (mass, speed, surface, seed); a JS renderer; Web Audio playback of the same recipe. |
| `src/audio/ring.ts` | Pure ring level/pitch law and aftermath plan; the ring drone. |
| `src/audio/ambience.ts` | Pure wind texture; the wind voice. |
| `src/audio/dsp.ts`, `param.ts` | Seeded noise, Web Audio-exact biquads, envelopes, seamless loops; exact linear ramps. |
| `tools/audio/audio.mts` | Node test of the pure logic: 61 checks. |
| `tools/audio/browser.mts` + `offline.html/js` | Headless Chromium: the real graph rendered in OfflineAudioContexts, 26 checks; also a manual listening bench. |

### The graph
```
16 slots: impact voice → HRTF panner ─→ impacts ─┐
bed: sparse/dense loops → lowpass → level → pan ─→ bed ─┴→ event (aftermath duck) → glue ─┐
ring drone ──────────────────────────────────────→ ring ─────────────────────────────────┤
wind ────────────────────────────────────────────→ ambience ─────────────────────────────┤
destination ← mute ← volume ← ceiling (waveshaper, -1.47 dBFS max) ← limiter ←────── mix ┘
```
- Slot panners are built once and reused. Each impact builds ≤ 40 short-lived nodes that disconnect when it ends.
- **Ceiling.** The limiter is a DynamicsCompressor, which is not a brick wall. A waveshaper after it is exactly linear below 0.6 and bends to a hard −1.47 dBFS. No sample can exceed −1 dBFS, and 0 in still gives exactly 0 out.
- **Latency.** The two compressors each look ahead 6 ms, so output silence lags scheduled silence by 12 ms (`BUS_LATENCY_S`).
- **Frame.** Positions are in the listener's frame. For the witness this is stage-local metres (+X east, +Y up, +Z south), right-handed like Web Audio.

## Choices

### What a body sounds like (impact.ts)
All layers are filtered noise with attack/decay envelopes. There are no oscillators.
- **Every impact:**
  - slap: 1.4–2 kHz, a few ms, louder and brighter with speed.
  - flesh: ~350 Hz band, tens of ms.
  - body: lowpass ~140 Hz.
  - sub: lowpass ~65 Hz, felt more than heard.
- **Ground adds:** grit (dirt displaced), and 1–2 limb contacts at irregular offsets.
- **Pile adds:**
  - cloth: slow-onset high band.
  - settle: ~1 s low rumble of the heap giving.
  - shift: 1–3 bodies underneath being pushed.
  - bone: rare and very quiet, a ~2 kHz click on fast pile impacts (open question 2).
- **Pile vs ground:** a pile impact is softer on top and longer underneath. 90% of its energy has arrived by ~206 ms, against ~127 ms on the ground.
- **Level:** 8 dB per decade of impact energy ½mv², relative to 70 kg at 12 m/s. So 3 m/s is −9.6 dB and 20 m/s is +3.5 dB. Mass also lowers the bands and lengthens the decays (size ∝ m^⅓).
- **No drums, no bonk.** A kick is a sine sweeping down. A bonk is a clear resonance with a ringing tail. Neither can occur:
  - there are no tonal sources and no pitch sweeps;
  - bandpass Q is capped at 2.5;
  - secondary contacts land at exponential random offsets (inter-onset CV 0.96, where a grid would be ~0).

  These are checked as rules.
- **No repetition:**
  - every parameter is jittered per seed;
  - the voices read from a bank of 3 s noise buffers at seeded offsets.

  Across 300 seeds of the same body and speed, every pair differs by ≥ 20% in some parameter. Two different seeds correlate at |r| 0.16 on average (max 0.36: low bands have few degrees of freedom), against 1 for a reused waveform.

### The collapse (voices.ts)
- **Below the cap (16)** every impact is its own HRTF-placed voice. At Bhopal's peak (27 releases in 3.5 s) that peaks at 10 voices, with none folded and none stolen.
- **Above the cap**, the first rule tried was "steal the quietest voice if the new one is 3 dB louder". That rule failed: under load, every voice is quieter after 60 ms, so 907 of 1,000 impacts stole. Every voice was cut to its transient and only 76 reached the bed. The result was a hail of clicks, the opposite of mass.
- **The rule now:** only an impact **6 dB above the stream's recent mean level** may steal. Its victim must be ≥ 60 ms old and ≥ 3 dB quieter now. Everything else folds into the bed. In the 1,000-impact test, 176 are voices (32 steals) and 824 fold. The near and the loud stay individual and placed; the rest become the mass.
- **The bed:**
  - Two looping textures, each a Poisson process of fused thuds: sparse (14/s, 9.7 s) and dense (110/s, 13.1 s). The loop lengths are incommensurate.
  - Crossfade by folded rate, on a log scale from 12/s to 120/s.
  - Lowpass by mean speed.
  - Pan by the energy-weighted mean position.
  - Level: `−24 dB + 10·γ·log10(power)` with **γ = 0.7**. ×4 rate gives +4.2 dB, where the physical power sum would give +6. Capped at −4 dB.
  - Amplitude dies away with τ ≈ 1.7 s.

### Ring sub-bass (ring.ts)
- **Level:** log of the visited count (deaths in the ring), from −42 dB at 1 death to −14 dB at 2 billion. Every decade adds 3.1 dB. Bhopal's 20,000 sits at −29.6 dB; the corpus total sits at −14.1 dB. The render matches the law to 0.1 dB.
- **Pitch:** sinks from 34 to 27 Hz as the count grows.
- **Sound:**
  - a sine at f, and one at 2f, −14 dB, so small speakers carry a trace;
  - noise under 45 Hz;
  - a level drift from two incommensurate slow LFOs (16 s and 10 s).
- **No thump:** the turbine's blade-pass thump was left out, because it is a rhythm.
- **Silence:** count 0 is digital silence.

### Aftermath (ring.ts, bus.ts)
- **Sequence:** `aftermath()` holds 0.8 s (the last impacts finish), then ducks impacts and bed linearly to exact 0 over 2.4 s.
- **What remains:** ring and wind continue by default (spec §6: "only wind on cloth and distant ambient remain"). `{ ring: true, ambience: true }` gives total silence.
- **After the duck:** impacts arriving after it starts are dropped until `beginEvent()`.

### Consent and comfort (index.ts)
- **Off by default:** `createAudio()` constructs no AudioContext. `resume()` must run inside a gesture handler. It resumes synchronously first (Safari), then builds the graph, about 0.2 s of JS for the textures, once per context.
- **Choice:** `parseSoundChoice` defaults anything to 'off'.
- **Mute:** a 30 ms ramp to exact 0, and muted impacts are not synthesised at all.
- **Hidden tab:** the context suspends.
- **Frame jitter:** physics reports contacts on frame boundaries, so impacts are spread randomly across the frame (≤ 16.7 ms) and simultaneous landings do not fuse into one onset.

## Test results
- **`node tools/audio/audio.mts`:** 61 checks pass.
  - Level law; recipe rules (noise only, Q ≤ 2.5, ≤ 10 layers, ≤ 2 s).
  - Variation; JS renders: reference peak −12.5 dBFS; loudest plausible impact −2.5 dBFS before the limiter.
  - Heavier is darker; faster is brighter and louder; pile is longer than ground.
  - Pool: ≤ 16 under 1,000 impacts in 10 s, every steal legal, deterministic, Bhopal pace all voices.
  - Bed law; ring law; aftermath plan; sound preference.
  - Seamless texture loops; ceiling curve.
- **`node tools/audio/browser.mts`:** 26 checks pass.
  - **1,000 impacts in 10 s:**
    - no NaN;
    - peak −4.4 dBFS, with 0.000% of samples reaching the shaper's bend;
    - ≤ 16 concurrent voices in the rendered graph;
    - bed alone rises from −36.0 to −31.8 dBFS as the rate goes from ~45/s to ~150/s, then dies away.
  - **Mute** gives exact 0 after 30 ms, from t = 0 or mid-run.
  - **Aftermath** gives exact 0 from silentAt + 12 ms. Late impacts are dropped. Wind and ring remain by default; total silence when asked.
  - **Ring:** 0 is exact silence; the log law holds within 0.1 dB.
  - **HRTF:** the listener pose drives the panners. A body to the east is in the right ear when facing −Z and in the left ear when turned to +Z, by 3.4 dB above 1.5 kHz. It is centred when faced.
  - **Determinism:** the same stream renders the same to −132 dBFS (Chromium float rounding).
  - **Realtime contract:** no AudioContext before the click; one after; muted impacts are not built; dispose closes.
  - **Render cost** (headless container, a worst case): idle graph 57× realtime, witness pace 8.5×, the storm 3.9×.

## Not verified
- **How any of it sounds.** Nothing has been listened to on speakers or headphones. Use the listening bench: `AUDIO_KEEP_OPEN=1 node tools/audio/browser.mts`, open the URL, press Start.
- **ESLint.** This environment has no typescript-eslint installed. `tsc` 6 strict passes on all of `src/audio` (scratch config with `erasableSyntaxOnly`); CI's `npm run lint` is the first real lint.
- **Browsers other than headless Chromium:**
  - Firefox (listener AudioParams; a fallback to `setPosition` exists);
  - Safari (gesture and resume order);
  - mobile CPU with 16 HRTF panners (`createAudio({ maxVoices: 8, hrtf: false })` is the preset hook).
- **Realtime CPU** on real hardware, and glitch-free playback under the physics load.
- **Interaction with the physics.** Nothing calls `impact()` yet, and the scenes are not wired: see the header of `index.ts`.
- **HRTF interaural difference.** It is modest (3.4 dB above 1.5 kHz at 90°), because 89% of impact energy is under 200 Hz, where heads barely shadow sound. This is physically honest, but placement may read weakly.

## Open questions for you (the sound is your call)
1. **The voice of a body.** It is wet/dull: slap + flesh + body + sub, with cloth, settle and shift on the pile. Is that the register? The deep dive lists foley recordings (raw chicken, cloth, sticks in a bag). Should procedural synthesis stay the sound, or become a stand-in for recorded foley later?
2. **Bone.** A rare, very quiet ~2 kHz click on fast pile impacts. Keep it, or cut it as too explicit, or too near a "bonk"?
3. **"What does a thousand sound like?"** Today ten times the rate is about +7 dB (γ = 0.7), capped. Options:
   - more physical (γ → 1: louder);
   - flatter (γ → 0.3: denser and darker, barely louder);
   - level held constant while density alone grows.
   And is the bed (−36 to −32 dBFS under −22 dBFS of voices) too far under the voices?
4. **Who stays individual above the cap.** Only impacts 6 dB above the stream's mean keep a placed voice. Should the nearest few always keep theirs regardless of level?
5. **Ring audibility.** 27–34 Hz is silent on laptops and phones; only the 2f partial (−14 dB) survives. Options:
   - accept it as felt only on good systems;
   - raise the partial;
   - give the ring a non-audio equivalent.
   Should the pitch sink as the count grows? Confirm the turbine thump stays out (it is a pulse).
6. **Sound and reduced motion.** There is no "reduced sound" media query. Sound defaults off and stays off until chosen. Should 'still'/'number' presentation modes also silence ring and wind? Should a stored "on" resume on the first gesture anywhere (e.g. the Reaper click)?
7. **Aftermath.**
   - Is 0.8 s hold + 2.4 s duck right?
   - Should the silence be total (ring and wind out too) rather than wind remaining?
   - How long does the silence hold before onward action? That is scene timing; `aftermath()` returns the seconds to silence.
8. **The Reaper intro sound** (deep dive §7: a metallic "shing", a thud, wind): not built. A shing is tonal. Should it be synthesised here, or wait for the score?
9. **Music.** The deep dive calls for a commissioned score (strings, processed voice, no drums). Add a `music` bus now, ducking under impacts, or wait?
10. **Distance and the listener's place.** Distance attenuation is softer than physical (5 m reference, rolloff 0.7): a body at 30 m is −13 dB. This depends on witness question 7 (where the user stands).
11. **Bodies that stand for many.** Above 500 bodies, 1 body = k deaths (Bhopal: 41). Impacts use the ragdoll's physical mass, not k. Should a k-body sound heavier, or is k a disclosed scale only, never a sound?
