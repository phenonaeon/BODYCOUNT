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

---

## INTERACTION FLOW

### 1. LOAD — The Reaper

Page loads with **silhouette of the Grim Reaper**. Static. Ominous.

**Scythe action** serves as cross-cut transition to main screen — the scythe sweeps and the frame splits/wipes to reveal:

### 2. EARTH — The Globe

A **3D simulation of Earth**. Realistic depiction. Navigable like Google Earth — spin, zoom, tilt.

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
- Physics style: **Boneless Girl** — ragdoll, soft-body, floppy, unsettling physicality
- Not cartoon. Not sanitised. The floppiness is the point — these are bodies, not numbers

### 5. THE PILE — Physics Simulation

The body pile is **fully physically dynamic**:
- Incoming bodies cause **appropriate disturbance on impact**
- Existing bodies **tumble, shift, settle**
- **Angle of repose** is simulated — the pile spreads as it grows
- Mass accumulation is visible and visceral
- The pile has the physics of *stuff* — it behaves like a heap of real mass

The pile grows for the duration of the event or yearly tally.

### 6. COLLECT — The Highlight

When event or yearly tally concludes:
- The body stack becomes **highlighted** and **clickable**
- Visual treatment: glow, outline, Invincible-style "impact frame" effect

### 7. ORBITAL RING — The Accumulator

On click, bodies from the pile are **added to an orbital ring**.

Upon **zoom out**, the user discovers:
- All bodies collected so far are orbiting Earth in a ring
- The ring grows with each event visited
- The ring IS the bodycount — made physical, made orbital, made inescapable

At orbital zoom level:
- **Total body count** clearly visible
- **Brief descriptions / illuminations** for each collected event
- **Timeline** clearly visible — scrubable, showing where in history the user has visited
- The ring is the accumulation of all pseudomurder the user has witnessed

---

## TECHNICAL NOTES (preliminary)

- **3D engine**: Three.js or similar WebGL framework
- **Earth model**: Textured sphere with terrain; could use Cesium.js for Google Earth-style navigation, or custom
- **Physics**: Cannon.js, Ammo.js, or Rapier for ragdoll/soft-body simulation
- **Body sprites**: Simplified humanoid ragdolls with Boneless Girl-style joint looseness — high joint flexibility, low damping, exaggerated flop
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
- The orbital ring — does it have gravitational pull? Do bodies in the ring drift, collide, form structures?

---

*"We must draw the line."*
