# BODYCOUNT: Technical Deep Dive
## How we hit Bruno Simon quality and Invincible fidelity, with ragdoll piles
*v0.1 — April 2026*

---

## 0. The bar

**Visual reference:** Invincible (Amazon/Skybound) — bold contour, saturated local color, idealized anatomy, violence as rupture of order.
**Interaction reference:** bruno-simon.com (folio-2025) — Three.js + TSL + WebGPU + Rapier + Howler.

We are not matching Bruno's stack. We are using his stack as the **floor**. Bruno simulates a single car with arcade physics and decorative environment objects. We need:

- a navigable, geographically faithful, **fully stylized** Earth (real spatial data underneath, cel/ink pipeline on every visible layer — see style bible §16)
- thousands to tens of thousands of physically-simulated humanoid bodies in piles
- cel-shaded rendering that survives intersection, occlusion, and ragdoll deformation
- orbital-scale-down to ground-scale fluid camera transitions
- 60 FPS on mid-range desktop GPUs

This document is the architectural commitment.

---

## 1. Stack decision matrix

| Layer | Choice | Why |
|---|---|---|
| Renderer | **Three.js r170+ via `three/webgpu`** | WebGPU primary; WebGL2 auto-fallback shipped in r171. TSL is the shading language. |
| Shading lang | **TSL (Three Shading Language)** | Compiles to both WGSL and GLSL. Future-proof. Bruno migrated for the same reason. |
| Earth | **Stylized geospatial Earth: real spatial data (vector coastlines, country polygons, elevation; optionally 3D tiles as hidden geometry/reference source) routed through the BODYCOUNT cel/ink pipeline** | Real Earth, not photoreal Earth. `3d-tiles-renderer` (Garrett Johnson / NASA JPL) may be used as raw material only; the renderer must stylize/abstract its output completely so the result belongs to BODYCOUNT, not Google Earth. See style bible §16 (photorealism prohibition). |
| Rigid body physics | **Rapier (WASM, deterministic) for hero/orchestration objects** | Same as Bruno. Mature, fast, deterministic. CPU-side. |
| Pile/aggregate physics | **AVBD on WebGPU (compute-shader port of SIGGRAPH 2025 solver)** | THIS IS THE KEY FIND. Augmented Vertex Block Descent ported to WebGPU compute by Jure Triglav (early 2026). Stacks settle. Piles have mass. The reference CPU solver does dozens of bodies; the GPU port does thousands. |
| Soft-body / ragdoll | **Position-Based Dynamics (PBD) compute pipeline, custom** | Built on the AVBD scaffolding. Joint constraints + distance constraints. Boneless-Girl floppiness via low joint stiffness + critical damping. |
| Cel shading | **Custom TSL toon shader + post-process edge detection** | NOT inverted hull. Depth + normal buffer edge detection (per `manbust/three-js-toon-shader`, Nov 2025). Inverted hull fails on ragdoll deformation and intersecting bodies — both are constant in our pile. |
| Audio | **Howler.js + Web Audio API** | Bruno's choice; spatial audio for body impacts. |
| Build/runtime | **Vite + TypeScript** | Standard. No framework lock-in. R3F optional later. |
| Asset pipeline | **Blender → glTF + Draco + KTX2/Basis + meshopt** | Standard compressed pipeline. Outline data baked into vertex attributes where possible. |

---

## 2. Why AVBD-on-WebGPU is the unlock

The hardest problem in BODYCOUNT is not rendering bodies — it's **pile dynamics that don't look like garbage**.

Traditional game-engine rigid body solvers (Bullet, PhysX, Rapier, Cannon) are sequential impulse solvers. They are fast but they **jitter** under stacking. A pile of 500 ragdolls in Bullet looks like a pile of 500 ragdolls in Bullet — twitching, drifting, exploding when you nudge one at the bottom. This is exactly the failure mode that would destroy BODYCOUNT's emotional impact. A pile of bodies that behaves like a beach ball pit is not witness — it's a video game.

**Augmented Vertex Block Descent** (Giles et al., SIGGRAPH 2025) reformulates the contact problem as a constrained optimization with augmented Lagrangians, solved per-vertex via block coordinate descent. Properties that matter for us:

1. **Stable stacks.** AVBD converges to physically valid resting configurations. A pile settles into an angle of repose and stays there.
2. **Mass-correct piles.** Bodies at the bottom feel the cumulative weight above. Adding to the top deforms the whole pile downward.
3. **Parallel-friendly.** The block structure maps cleanly to GPU compute. Jure Triglav's port uses LBVH broad phase + greedy graph coloring so same-color bodies solve in parallel during the primal step.
4. **Warm-started contacts.** Frame coherence: contact manifolds persist, so a settled pile doesn't re-discover its geometry every frame.

Triglav's `webphysics` repo (Chrome only as of writing, in-place colored solves rather than the paper's double-buffered variant — fine for our purposes) is the reference implementation. **We fork this, adapt it for ragdoll constraints, and integrate it as the dedicated pile solver.**

**Architectural separation:**
- Rapier handles tombstones, environment, the hero ragdoll currently in flight, the camera collider.
- AVBD-WebGPU handles the pile and any settled bodies.
- A "promotion" step transfers a ragdoll from Rapier (active flight) → AVBD-WebGPU (impact + pile membership) at the moment it joins the pile.

This split keeps Rapier doing what it's best at (small-count, deterministic, interactive) and offloads the large-N stable-stacking problem to the GPU solver designed for exactly that.

---

## 3. Body fidelity strategy: the LOD ladder

"Push the limit" doesn't mean every body is a hero ragdoll. It means we figure out the **maximum perceived fidelity** at each tier, then aggressively LOD.

### Tier 0 — Hero in flight (max fidelity, ≤32 simultaneous)
- Full skeletal ragdoll, ~18 bones
- Soft-body cloth on capes/loose clothing (PBD with bend constraints)
- Per-bone outline contribution
- Audio: per-impact spatial sound
- These are the bodies the user is actively watching arc through the air

### Tier 1 — Pile residents, recently impacted (~256–1024 active)
- Skeletal ragdoll, ~10 bones (simplified)
- AVBD constraints, full collision
- Cel shaded, full outline pass
- Bodies that have hit the pile within the last ~3 seconds and are still settling

### Tier 2 — Pile residents, settled (~5,000–20,000)
- Reduced to **rigid body capsule cluster** (head + torso + 2 arms + 2 legs as 6 capsules)
- Or even further: single deformable capsule
- AVBD broad-phase only; no internal joint solving
- Cel shaded, baked outline
- The mass of the pile

### Tier 3 — Distant pile / orbital ring (~10,000–100,000+)
- **Instanced mesh + GPU-driven displacement**
- No active physics; positions baked from earlier simulation or driven by procedural orbital mechanics
- Single draw call, GPU compute updates positions
- This is where we pile up history

### Tier 4 — Statistical (10⁶+)
- For when the orbital ring shows centuries of accumulated bodycount
- Particle system, point sprites with normal-mapped imposters
- No physics
- The user perceives mass, not individual bodies

**The transition between tiers is hidden by impact dust, motion blur on crowded events, and the camera's own movement.** This is a standard technique in AAA games (Hitman crowds, Assassin's Creed populations) — the cheat is invisible because the player's attention is directed elsewhere.

### Hard targets

| Tier | Active count | Compute cost | Render cost |
|---|---|---|---|
| 0 | ≤32 | ~0.5 ms (Rapier CPU) | ~0.3 ms |
| 1 | ≤1024 | ~3 ms (AVBD-GPU) | ~1 ms |
| 2 | ≤20k | ~5 ms (AVBD-GPU) | ~1 ms (instanced) |
| 3 | ≤100k | ~1 ms (compute displacement) | ~0.5 ms (instanced) |
| 4 | ≤10M | ~0.5 ms (compute) | ~1 ms (point sprites) |

**Total physics + render budget: ~13 ms / frame at full load.** That leaves headroom for Earth tile streaming, post-processing, and audio. 60 FPS achievable on mid-range desktop GPUs (RTX 3060, Arc B580 class). Lower tiers degrade gracefully on weaker hardware.

---

## 4. Cel shading: the Invincible problem

The Invincible look — per the style bible — requires **silhouette primacy, contour-led drawing, local color dominance, violence by contrast**. In real-time 3D this decomposes into four technical problems:

### 4.1 Quantized lighting (the cel ramp)
Standard `MeshToonMaterial` with a custom gradient map gets us 80% there for free. Three brightness bands: shadow / midtone / highlight, with sharp cutoffs. The gradient map is a 1×4 or 1×8 nearest-filtered texture.

For TSL/WebGPU we write a custom toon node that takes `dot(N, L)` and quantizes via `step()` thresholds. This gives us per-light control (rim lights for dramatic moments, three-point setups for hero shots).

### 4.2 Local color blocks
The style bible's "color memory test" — characters readable from 2–3 dominant color zones — becomes a **vertex color + small palette texture** approach. Each body has 3–4 color zones (skin, primary garment, secondary garment, accent) painted as vertex IDs. A 16×16 palette texture provides the actual colors. This means:

- **Recoloring is free** (swap palette texture for variants)
- **Blood and damage** apply by overwriting palette entries or blending a damage texture on top
- **Memory cost is trivial** (a 16×16 RGBA texture is 1 KB)

### 4.3 Outlines — the depth+normal pass
**Inverted hull is wrong for us.** Reasons:
- It doubles vertex count
- It fails at intersections (bodies pile-on, overlap, embed)
- It fails on extreme deformation (ragdoll squash/stretch breaks the offset)
- It can't draw internal edges (where an arm crosses a torso)

**Correct approach (`manbust/three-js-toon-shader` pattern):**
1. Render depth + view-space normal to a G-buffer (free with WebGPU multi-target rendering)
2. Post-process pass: 3×3 Sobel-like kernel on both buffers
3. Edge detected where depth discontinuity OR normal discontinuity exceeds threshold
4. Outline thickness modulated by distance from camera (thin-out at distance to reduce noise)
5. Outline color: pure black for hero bodies, dark desaturated for pile, optional red for damage emphasis

This handles every intersection case correctly. It's also cheaper than inverted hull at high body counts.

### 4.4 Violence as rupture
The style bible's defining principle: **the world is orderly enough that damage feels shocking**.

Concretely:
- **Blood** uses a single saturated red palette entry, applied as decals on body geometry and as projected splats on environment via screen-space decals
- **Impact frames** — for each body landing on the pile, a 2–4 frame freeze with chromatic aberration, slight time dilation, screen shake calibrated to mass
- **Aftermath stillness** — when an event concludes, physics settles, motion drops, the only movement is wind on cloth and the camera. The style bible explicitly calls this out: "shock often lands harder than continuous frenzy"
- **Costume tearing** procedurally on impact — UV-mapped tear lines triggered by collision impulse magnitude

These are all post-process or shader-level effects. They're cheap. They make it feel like Invincible.

---

## 5. The Earth: stylized geospatial, never photoreal

**Doctrine update (2026-04-26).** Earlier drafts of this section recommended a "two visual languages" approach (photoreal Earth + cel-shaded bodies). That recommendation is **rescinded**. Style bible §16 establishes photorealism as a prohibited final visual mode for BODYCOUNT, including for the Earth itself. The design rationale below is preserved for context only; the operative answer is the stylized-geospatial path.

**Decided path: stylized geospatial Earth.** The Earth is geographically faithful but **fully stylized** through the BODYCOUNT cel/ink pipeline at every zoom level:

- **Orbital scale.** Vector coastlines / continent shapes / major boundaries / atmospheric shell / procedural cloud bands / toon terminator / rim light. No raw satellite imagery in the visible frame.
- **Regional zoom.** Simplified elevation-informed terrain, stylized landforms, controlled linework, palette-based regions.
- **Event-space descent.** All-3D authored or procedural local scene; cartoonified from actual geography; never photoreal.
- **Ground witness scene.** Believable place-specific stage with honest spatial anchoring, visually unified with bodies, tombstones, Reaper Eye Counter, UI, and orbital Earth.

Real spatial data (GPS, ECEF, vector coastlines, country/region polygons, elevation, possibly 3D tiles as hidden geometry source) drives the underlying geometry and placement. **No visible layer ships in raw photoreal form.** If a render looks like Google Earth, Cesium, satellite imagery, photogrammetry, or a realistic game environment, it is off-style regardless of technical quality.

The "this is real, this happened here" weight comes from **data integrity, correct placement, scale, witness pacing, and honest physics** — not from photographed terrain. Real Earth, not photoreal Earth. Spatial truth, not phototourism.

**Implementation note.** `3d-tiles-renderer` is not automatically forbidden, but if used it is raw material only. The cel/ink stylization pass must dominate the visible output completely. If the project cannot achieve the stylized look on tile output, drop tiles for vector + procedural geometry and ship the cel/ink Earth on that.

**Tile streaming budget (if tiles are used as hidden geometry source):** `tile.googleapis.com` streaming, parallelism caps, IndexedDB cache, pre-fetch around active tombstones at lower LOD.

---

## 6. Camera: orbital → ground transition

Bruno's site is single-camera-mode. Ours has a **scale-spanning** problem: the user goes from looking at Earth at ~10,000 km altitude to standing at a horizon-looking ground perspective. A naive interpolation of `camera.position` from one to the other is broken — floating-point precision dies somewhere in the middle, frustum culling breaks, near/far planes can't span both scales.

**Solution: Logarithmic depth buffer + scale-relative camera origin shift.**

1. Use Three.js `logarithmicDepthBuffer: true` (built-in option) — handles the precision problem.
2. As the user zooms past a threshold (~50 km altitude), shift the world origin to under the camera. Tombstones, bodies, and Earth tile geometry are re-anchored to a local origin. Camera positions are now in meters, not millions of meters.
3. Above the threshold, the world origin is Earth's center.
4. Transition is masked by a brief depth-of-field bloom — same trick *Microsoft Flight Simulator* uses for its altitude-based level switching.

Camera animation between modes uses **eased parametric paths**, not linear lerps. Cubic Bezier in (latitude, longitude, altitude, look-at) space. ~1.5 second duration for the orbital→ground "Reaper scythe" transition.

---

## 7. The Reaper intro

The design spec calls for: silhouette of Grim Reaper, scythe sweep cross-cut to globe.

**Implementation:**
- Reaper is a single black SVG-derived mesh, fullscreen ortho camera, no lighting (pure black against parchment background)
- Slight rim of red on the scythe blade — Invincible color punch, payoff for "violence by contrast"
- Idle: subtle breath animation on shoulders, slow zoom-in on hooded face (no face — just deeper shadow)
- Click/tap triggers scythe sweep: ~0.4 second arc with motion-blurred trail
- Sweep masks a wipe transition: blade leading edge reveals the globe behind it (fragment shader masking based on screen-space distance from blade arc)
- Audio: single low metallic *shing* + impact thud on sweep complete + ambient distant wind that persists into the globe scene
- After globe is visible, reaper silhouette dissolves with a particle disintegration (ash blowing into the wind)

This entire sequence is ~3 seconds. It establishes tone before any data appears. **Critical: do not skip this.** Bruno's site has no narrative intro — he can start in medias res because his content is "drive a car around." Our content requires a pact with the viewer, signed in shadow.

---

## 8. The orbital ring

Per the design spec: bodies collected from each pile join an orbital ring around Earth. Visible from orbital zoom. Timeline scrubbing.

**Implementation:**
- Each "collect" event spawns N bodies (N = log-scaled body count from that event) into a Tier 3 instanced mesh orbiting the Earth at fixed altitude (~500 km equivalent)
- Orbital path is a slightly elliptical, slightly inclined ring per event — events stack as concentric rings at varying inclinations, like Saturn's rings but human
- GPU compute updates positions: each body moves along its orbital path, with small per-instance velocity perturbations so the ring shimmers (not rigid)
- Color of bodies in ring inherits palette of the source event (war = battlefield earth tones, famine = pale, industrial = oil-streaked, etc.)
- Hovering or clicking an orbital arc pulls up that event's metadata
- Timeline scrub at the bottom of the screen lets you advance/rewind through history; orbital ring grows or contracts accordingly

**This is the most data-dense view.** At full historical scope (1206–2024 across all 17 categories), we're looking at ~10⁸–10⁹ deaths to represent. We obviously cannot draw a billion bodies. We use **log-compressed instancing**: 1 body in the ring = 10ⁿ deaths, where n scales with total bodycount visible. The user understands this via a legend that updates as they scrub. The ring stays visually overwhelming while remaining computationally tractable.

---

## 9. Audio design

The design spec asks: what does a body hitting a pile of bodies sound like?

**Foley reference recordings needed:**
- Wet thuds (raw chicken on cutting board is the standard horror-foley trick; we get cleaner versions)
- Cloth scrape, fabric collapse
- Bone-on-bone (sticks in cloth bag)
- Atmospheric: distant wind, distant generator hum (industrial events), distant crowd (civilian events)

**Spatial audio via Howler.js + Web Audio Panner:**
- Each Tier 0/1 body impact emits a positioned audio event
- Beyond ~16 simultaneous impacts, we collapse to a single "impact bed" that scales in volume — perceptually identical, computationally bounded
- Pile settling has its own ambient layer: a low rustle that scales with active body count
- The orbital ring has a slow, sub-audible bass tone — felt more than heard, like sitting under a wind turbine

**Music:** commissioned, single-composer continuous score across the whole experience, dynamically mixed by zoom/scrub state. Sparse strings + processed voice. Reference: Mica Levi's *Under the Skin*, Jóhann Jóhannsson's *Sicario*. **No drums, no rhythmic cues.** This is not gameplay.

---

## 10. Performance reality check

What kills WebGPU performance isn't physics or rendering — it's **CPU-GPU sync stalls** and **shader compilation hitches**.

**Mitigations:**
- All long-lived buffers allocated up front. No per-frame allocation.
- Compute pipelines pre-warmed at intro/loading screen (the Reaper sequence is when we compile every shader we'll need).
- Tile streaming on web workers, transferred to GPU via `OffscreenCanvas` where supported.
- Instanced bodies use a single shared geometry; per-instance data via storage buffers, not vertex attributes.
- AVBD solver runs N substeps per visual frame (typically 2–4), tunable per device.
- WebGL2 fallback path: AVBD becomes CPU Rapier with reduced body counts (Tier 2 capped at ~2k, Tier 3 unavailable). Visually weaker but functional.

**Profiling targets:**
- Frame time: ≤16.67 ms (60 FPS)
- 99th percentile frame time: ≤25 ms (no judder)
- Initial load to Reaper: ≤4 seconds on cable broadband
- Reaper to interactive globe: ≤2 seconds
- First tombstone zoom-in to interactive ground view: ≤3 seconds (most of this is tile streaming)

---

## 11. Build phases

**Phase 1 — Vertical slice (target: 8 weeks)**
- Reaper intro
- Earth navigation (one continent, stylized geospatial pipeline — vector coastlines + cel/ink, tiles as hidden geometry source only)
- 3 tombstones (one each: discrete event, distributed event, war)
- Zoom-to-ground for one tombstone, full witness sequence
- Pile of ~500 bodies with AVBD-GPU, settled correctly
- Full cel-shading pipeline working
- Single audio bed

This proves the entire stack end-to-end. Everything after is content scaling.

**Phase 2 — Coverage (target: 6–10 weeks)**
- All 17 categories represented
- Tombstones for top ~150 events from BODYCOUNT-taxonomy.md
- Annual timeline scrubbing functional
- Orbital ring grows correctly across timeline
- Audio fully composed and integrated

**Phase 3 — Depth and polish (target: ongoing)**
- Pile fidelity improvements (cloth, decals, damage states)
- Mobile/tablet performance pass
- Accessibility (keyboard nav, reduced motion mode, screen reader-friendly fallback)
- XR scoping: Quest 3, Steam Frame builds via WebXR

---

## 12. Open technical risks

1. **AVBD-WebGPU is bleeding edge.** Triglav's port is a proof of concept. We may need to rewrite parts ourselves, or contribute back upstream. **Mitigation: Phase 1 vertical slice tests this first; if it doesn't hold up, fall back to Rapier with capped body counts and accept reduced visual scale.**
2. **Google 3D Tiles licensing.** Free tier exists but has limits; commercial usage requires Google Maps API billing. **Mitigation: budget for it, or use Cesium World Terrain (lower fidelity but free) for non-urban events.**
3. **Browser WebGPU coverage.** Chrome stable since 2023, Safari since iOS 18 / macOS Sequoia (2024). Firefox stable mid-2025. **WebGL2 fallback is mandatory** and degrades gracefully.
4. **Floating point precision at planetary scale.** Logarithmic depth + origin shifting solve this but require careful testing at every transition boundary.
5. **Body model authoring.** We need a base humanoid that's stylized enough for Invincible aesthetic, simple enough for fast ragdoll simulation, and recolorable via palette texture. Likely an in-house Blender model, ~2k tris, hand-rigged.

---

## 13. Why this will be better than Bruno's

Bruno's site is a personal portfolio. It's playful, charming, technically excellent within its scope. Its scope is: drive a car, find Easter eggs, learn about Bruno.

BODYCOUNT's scope is: stand at the site of historical mass death, watch bodies accrue, understand the scale, witness it.

The scope is what makes it harder, but the scope is also what makes the technical investment justified. **A site about bodycount that looks ugly is a site that fails its subject.** The visual quality is not vanity; it's epistemological. If the bodies don't have weight, the data doesn't have weight, and the project becomes an infographic instead of a witnessing.

We are building the right tool for the job at the right time in web technology. WebGPU went stable in Three.js r171 (Sept 2025). AVBD on the GPU shipped as a working demo (early 2026). 3D Tiles in Three.js matured under Cesium grant work (2024–2025). Toon shading via depth+normal post-process settled on best practice (manbust, Nov 2025). **Every piece we need is just barely possible right now.** It would not have been possible 18 months ago.

We are building it now because it can be built now, and because the bodies are still accruing.

---

*"We must draw the line."*
