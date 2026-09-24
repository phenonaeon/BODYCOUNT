# BODYCOUNT: Pseudo-Murder Visceralizer
## Design Specification v0.1

*April 2026 — XRMAX thesis project*

---

## CONCEPT

An interactive 3D data visceralization that renders the full taxonomy of pseudomurder as embodied, physically-simulated experience. The user doesn't read the data — they witness it.

---

## VISUAL STYLE

All visual styling derived from **INVINCIBLE** (Amazon, Kirkman/Walker). Specifically:
- Bold line work, saturated color
- Violence rendered with full consequence — not gratuitous but unflinching
- The "Invincible punch" aesthetic: impact has weight, aftermath has physics
- Animated appearance of earth in Invincible title-card style

**Photorealism is forbidden as a final visual mode.** Every visible layer — Earth, terrain, atmosphere, ground spaces, bodies, ring — ships through the BODYCOUNT cel/ink pipeline as an Invincible-style cartoonification of actual geography. Real spatial data may drive geometry and placement; no visible frame ships in raw photoreal form. See `BODYCOUNT-style_bible.md` §16 for the hard law.

---

## INTERACTION FLOW

### 1. LOAD — The Reaper

Page loads with **silhouette of the Grim Reaper**. Static. Ominous.

**Scythe action** serves as cross-cut transition to main screen — the scythe sweeps and the frame splits/wipes to reveal the stylized Earth. The Reaper does **not** disappear: as the camera settles into planet view the figure recedes and the hood/face collapses into a **single watching eye** that docks on-screen as the aperture/border of the persistent **all-death fraction counter** (see §1a, "Reaper Eye Counter"). Reaper continuity is preserved across the entire experience; it is never just a load screen.

### 1a. REAPER EYE COUNTER — Persistent witness instrument

After the scythe transition, the Reaper transforms rather than vanishes:
- fullscreen Reaper → scythe cross-swipe → stylized Earth revealed
- camera/out-zoom settles into planet view
- Reaper recedes/minimizes; hood collapses to a single eye
- eye docks on-screen as the **aperture/border of the all-death fraction counter** (lives counted / total ever lived)

The counter uses **points-counter / game-show accumulation grammar** visually — rolling digits, sharp snaps, violent number lands, red-zone surges, hard ink impacts. It must **not** use player-reward grammar: no achievements, no level-up language, no praise, no cheerful fanfare. The energy is death-celebratory in the Invincible sense, not user-celebratory. The eye may blink, dilate, tighten, redden, or track accumulation. It is Death watching the tally, not a dashboard score.

### 2. EARTH — The Globe

A **3D, geographically faithful, fully stylized Earth**, navigable (spin, zoom, tilt). Real spatial data may drive the geometry and placement underneath — vector coastlines, country/region polygons, elevation, possibly 3D tiles as hidden reference — but every visible frame is transformed into Invincible-caliber illustrated form: clean continent silhouettes, controlled land/ocean palette, toon lighting with hard light/shadow terminator, rim atmosphere, inked or edge-detected boundaries, stylized procedural clouds. **No raw satellite texture, no Google Earth look, no Cesium photoreal look, no photogrammetry-as-final-render.**

On the surface: **pulsating tombstones** at locations of casualty events.

- Discrete events (wars, famines, construction projects, industrial disasters): tombstone at GPS location of the event
- Distributed/chronic events (tobacco, air pollution, alcohol, lead, austerity, etc.): tombstone placed at the **location of the presiding pseudomurderer most responsible** — e.g., corporate HQ, capital of the responsible state, site of the policy decision

Tombstone size/pulse rate could encode magnitude (TBD).

### 3. ZOOM — Approach

User can **zoom in** to any tombstone. As zoom increases, the view transitions from orbital → aerial → ground level, landing at a **horizon-looking orientation**.

The user is now standing at the site. Looking out across the terrain.

### 4. WITNESS — The Bodycount

An **animate/play button** appears.

User clicks to **watch casualties occur and accrue**.

As each casualty event occurs:
- A **body-representation / sprite** for that casualty is **violently flung "upward"** from that spot
- The body **arcs ballistically** — describing a parabolic/balletic trajectory
- The arc carries the body toward an **accruing pile**
- Physics style: **weight AND flex — slightly unreal** (ruled 2026-09-23, D-019). Bodies carry full *mass*: they land heavy, don't bounce, settle and compress like real weight. Their *joints* are **uncannily over-flexible** — bending a little past what a body should allow, folding where it shouldn't. The unreality is the point: **a visceral play on how flexible the morals were that led there.** The body bends the way the justification bent.
- Not cartoon. Not sanitised. Not comic: the flex is slow, heavy, and final — never springy, rubbery, jittery, or quick. Weight sells that these are bodies; flex tells you what was done to them.
- **Before anything else at each site: one identifiable life** (ruled 2026-09-23, Q1). A single named, sourced individual presented on their own terms and kept apart from the count. Only then does the count release. The user can zoom between the person and the pile. The 1:1 pile is for **comprehending scale**, not a claim to manufacture empathy (see `tasks/soa-2026-09-23.md` on statistical numbing).

### 5. THE PILE — Physics Simulation

The body pile is **fully physically dynamic**:
- Incoming bodies cause **appropriate disturbance on impact**
- Existing bodies **tumble, shift, settle**
- **Angle of repose** is simulated — the pile spreads as it grows
- Mass accumulation is visible and visceral
- The pile has the physics of *stuff* — it behaves like a heap of real mass

The pile grows for the duration of the event or yearly tally.

### 6. AFTERMATH — Settled pile

When event or yearly tally concludes:
- emission stops; pile motion settles; only wind on cloth and distant ambient remain
- the pile receives an Invincible-style **impact-frame** highlight (glow, outline emphasis, brief time-dilation)
- **do not fade.** Let the silence land before any onward action. The pile is the project; it gets to be looked at.

### 7. ORBITAL RING — Accumulation by orbit-induced collation

There is **no magical "collect into orbit" button**. Bodies enter orbit through honest transfer trajectories from the witness site, **space-freeze into rigid or semi-rigid Invincible-style human forms**, spin, tumble, collide near-camera, and **phase-drift into body-rivers, rings, and braids** under hidden shepherding fields. The ring is an emergent-looking consequence of drift, collision, and orbital current — not a UI cleanup action.

Every orbital body remains an Invincible-style human form. **Bodies are never dust, sparkles, points, generic debris, smooth ribbons, statistical haze, or asteroid particles.** The acceptance rule: if a viewer cannot tell the orbital material is made of human bodies, the ring has failed.

Scale anchor (~500 km altitude): orbital circumference ≈ 43,172 km; at ~1.7 m head-to-toe, one complete ring ≈ **25.4M bodies**. Accumulation across history is therefore visibly legible if bodies are entrained into orbital currents rather than spread evenly over a sphere shell.

LOD tiers in orbit:
- **Near field:** individually cel-shaded body meshes with collision and spin
- **Mid field:** instanced simplified body meshes with orbital phase drift and spacing constraints
- **Far field:** body-silhouette impostors derived from actual human forms — never dots

Upon **zoom out**, the user discovers:
- All bodies collated so far are orbiting Earth in a ring of bodies
- The ring grows with each event visited
- The ring IS the bodycount — made physical, made orbital, made inescapable

At orbital zoom level:
- **All-death fraction counter** persists, framed by the Reaper Eye (see §1a)
- **Brief descriptions / illuminations** for each collated event
- **Timeline** scrubable, showing where in history the user has visited
- **Space background** is graphic and style-controlled — no NASA-photo wallpaper, no photoreal nebulae

**Space is not spectacle.** The void exists to frame Earth, bodies, and accumulation; if it competes with the bodycount it is off-brief.

---

## TECHNICAL NOTES (preliminary)

- **3D engine**: Three.js r170+ via `three/webgpu`, TSL shading (per `tasks/decisions.md` D-001).
- **Earth model**: Stylized geospatial Earth through the BODYCOUNT cel/ink pipeline. Real spatial data (vector coastlines, country polygons, elevation, optionally 3D tiles as hidden geometry source) may drive the geometry; **no visible layer ships in raw photoreal form** (per style bible §16).
- **Physics**: Cannon.js, Ammo.js, or Rapier for ragdoll/soft-body simulation
- **Body sprites**: Simplified humanoid ragdolls. Mass-correct and heavily damped (weight); joint limits set slightly *beyond* anatomical range (unreal flex, D-019). No bounce, no rubber, no fast flailing.
- **Journalism surface** (ruled 2026-09-23, Q3): per-tombstone source card (count, low–high range, sources, access date, causal chain, permalink); public methodology page and corrections log; short factual non-blocking content note; persistent pause / exit / "show as number" controls.
- **Performance**: Body pile will need LOD/instancing — thousands of ragdoll bodies is computationally expensive. May need to transition older bodies to static mesh once settled.
- **Timeline data**: Driven by BODYCOUNT-timeline.md annualized data
- **Event data**: Driven by BODYCOUNT-taxonomy.md (GPS coordinates, death tolls, dates, descriptions)

---

## OPEN QUESTIONS

- How many simultaneous ragdoll bodies can we sustain? GPU instancing + physics LOD strategy needed.
- Audio design: what does a body hitting a pile of bodies sound like? What does a thousand of them sound like?
- Timeline scrubbing: does the user move through time linearly, or jump to events? Both?
- Scale calibration: at what zoom level does 1 body = 1 death vs 1 body = 1000 deaths? Variable by event magnitude?
- Mobile/XR: is this web-first with XR as stretch goal, or XR-native?
- The orbital ring — full n-body gravity, or hidden authored shepherding fields with visible spin/tumble/near-field collisions? *Recommendation: shepherding fields. Use orbital vocabulary visually; do not pay for full n-body simulation unless a future spike proves it useful and cheap.*

---

*"We must draw the line."*
