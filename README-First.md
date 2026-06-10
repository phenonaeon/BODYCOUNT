# BODYCOUNT
## A Pseudo-Murder Visceralizer

*An XRMAX thesis project. Documentation index for the build team.*

---

## What this project is

BODYCOUNT is a 3D, physics-driven, web-delivered work of data visceralization. It renders the historical and ongoing toll of human mass death — across war, famine, industrial disaster, environmental harm, austerity, and every other category catalogued in the taxonomy — as embodied, navigable, witnessed experience.

The user lands on a silhouette of the Grim Reaper. A scythe sweeps. The frame becomes Earth — geographically faithful but **fully stylized through the BODYCOUNT cel/ink pipeline**, navigable, with pulsating tombstones at the locations of mass casualty events across history. The Reaper does not vanish: the hood collapses into a single watching eye that docks on-screen as the aperture of the all-death fraction counter. The user zooms in. Stands at the site. Presses play. Bodies arc upward from the ground in ballistic trajectories and pile, pile, pile — physically simulated, deformable, individually inadequate to the scale, collectively undeniable. When the event concludes, bodies enter transfer trajectories into orbital currents and **phase-drift into a ring around Earth — orbit-induced collation, not magical collection**, every orbital body still an Invincible-style human form. Zoom out: the ring grows with every event visited. The ring is the bodycount, made physical, made orbital, made inescapable.

This is not a chart. This is not a dashboard. This is not a game. It is journalism delivered through a different operating system — spatial, embodied, consequential. The user does not scroll past the data. They navigate consequence.

---

## Why this exists

Modern digital journalism is print logic on screens. Statistics on mass death are routinely communicated as bar charts, line graphs, and proportional tiles — formats that work *because* they abstract the dead into pixels. That abstraction is the failure. A reader can absorb the figure "two hundred thousand died" without absorbing two hundred thousand of anything.

The taxonomy work for BODYCOUNT (`BODYCOUNT-taxonomy.md`) catalogues seventeen categories of what we are calling pseudomurder — deaths that result from decisions, structures, and systems rather than from named perpetrators. The annualized timeline (`BODYCOUNT-timeline.md`) shows that the global annual chronic pseudomurder toll exceeded the average annual death rate of the Second World War by approximately 1980 and has never dropped back. We are presently sustaining a pace of roughly 36 to 48 million such deaths per year.

There is no chart that conveys this. The numbers exceed what charts can represent without becoming numb. So we are not making a chart. We are making something the user has to walk through.

---

## Document index

This folder contains everything the build team needs to begin work. Read in this order.

### `BODYCOUNT-design-spec.md`
*The interaction blueprint.* Step-by-step user journey from page load through Reaper, Earth, tombstone, witness sequence, pile dynamics, orbital ring. This is the experience we are building. Refer to it whenever uncertain about *what* a feature does.

### `BODYCOUNT-style_bible.md`
*The visual identity rubric.* A complete production-grade analysis of the *Invincible* visual grammar (Kirkman / Walker / Skybound / Amazon), framed as a transferable specification with a fifteen-criterion approval rubric. This is the visual standard. Refer to it whenever uncertain about *how* something should look. The greenlight threshold is real: assets scoring below the threshold do not ship.

### `BODYCOUNT-technical-deep-dive.md`
*The engineering plan.* Stack decisions, physics architecture, level-of-detail strategy, cel shading pipeline, camera scale problem, performance budget, build phases, risk register. Refer to it whenever uncertain about *how to build* something. This is the document that translates the design spec and style bible into actual technology. It is opinionated; the opinions are deliberate.

### `BODYCOUNT-taxonomy.md`
*The event database.* Seventeen-category classification of pseudomurder events with dates, locations, magnitudes, sources, and contextual notes. This is the data that drives tombstone placement, witness sequence content, and the orbital ring's growth across time. Refer to it whenever working on a specific event or category.

### `BODYCOUNT-timeline.md`
*The annualized data feed.* Per-year aggregated death tolls from approximately 1206 through 2024, broken out by category. This is the data that drives the timeline scrubber, the orbital ring's growth rate, and the magnitude calibration of pile heights. Refer to it whenever working on temporal navigation or accumulation logic.

---

## Success metrics

A build team building toward false metrics builds a false thing. The success metrics for BODYCOUNT are not the metrics a typical web project would optimize for.

**The thing we are trying to achieve, expressed as outcomes:**

A first-time user who has never heard of this project, who lands on it cold, completes the Reaper intro and stays. They navigate to a tombstone. They watch the witness sequence. They feel the weight of it physically — a tightening in the chest, a held breath, a moment of needing to look away and not looking away. When they zoom out and see the orbital ring, they understand what they are looking at without being told. They visit a second event. A third. They stay for at least fifteen minutes on the first session. They return. They tell someone.

**Diagnostic indicators that we are on track:**

- Time-on-site distributions skew long, not short. A project of this kind should produce sessions of fifteen, thirty, sixty minutes, not bounces. If users bounce in under two minutes, the Reaper intro is failing or the early witness sequences are failing.
- Return visits occur. A user who comes back after a day, a week, has been changed by the encounter. Single-session users may have been entertained; returning users have been moved.
- Qualitative response, gathered through whatever channels we choose, references *physicality* — weight, mass, body, pile, falling. Users who describe the experience in those terms have received it. Users who describe it as "a website about historical deaths" have not.
- Press, criticism, and academic response treat it as a work, not a tool. Reviews in arts and journalism contexts rather than tech-stack contexts.
- The thing is *referenced* in serious conversation about the events it documents. A historian writing about the Belgian Congo cites BODYCOUNT alongside their other sources. That is the indicator of arrival.

**Diagnostic indicators that we are off track:**

- "Cool demo" is the dominant response.
- Users describe the bodies as "characters" or "ragdolls" rather than as bodies.
- The technical achievement gets discussed more than the subject.
- The bodies look funny. Levity is a complete failure of subject-fidelity here. Physics that produces comedic results is broken physics, regardless of whether it is technically correct.
- Performance issues degrade the witness sequence specifically. Stutter elsewhere is forgivable; stutter while bodies are accruing destroys the moment.

**Visual quality target:** Equal to or better than `bruno-simon.com` (folio-2025). Bruno's site is the floor of what is currently possible on the web; we are building above that floor, on the same stack class. Below his quality, we have failed.

**Visual fidelity target:** A reasonable viewer who has watched *Invincible* should recognize the visual language without prompting. Not a homage, not an imitation, not "inspired by" — recognizable. The style bible exists for this reason.

**Photorealism prohibition.** Photorealism is not a BODYCOUNT visual mode. We may use photographs, satellite data, 3D tiles, elevation, and GIS vectors as **hidden source material**, but every visible layer ships through the cel/ink pipeline. The Earth is geographically truthful, not photographically literal. If a render looks like Google Earth, Cesium, or a realistic game environment, it is off-style regardless of technical quality. See `BODYCOUNT-style_bible.md` §16 for the hard law.

**Physical fidelity target:** A pile of bodies behaves like a pile of bodies. It settles. It compresses under its own weight. Adding to the top deforms the bottom. This is non-negotiable; the pile is the project.

---

## Completion imperative

This project will be done when it is done correctly. Do a good job. There is no investor deck driving milestones. There is no marketing window that has to be hit.

This document is read by every team member at the start of every working session. Internalize it.

**Done right.** Every component, every shader, every physics tuning value, every audio cue, every transition meets the standard set by the design spec and the style bible. If a feature ships at eighty percent quality because the build team is tired or stuck, the project is harmed in a way that subsequent work cannot easily reverse. Eighty percent on this project reads as carelessness, and carelessness on this subject reads as disrespect. Reach the standard. If a component cannot reach the standard yet, do not ship it; remove it from the build until it can.

**Complete.** Partial coverage is acceptable as long as what is present is finished. Five fully realized events shipping at full quality is far better than fifty events shipping at draft quality. The taxonomy contains hundreds of events; we will work through them at whatever pace the standard permits. Coverage will grow as the work warrants. The orbital ring should grow honestly, not as an indicator of how many half-finished sequences we have stuffed into it.

**Do a good job.** If a problem is hard, sit with it. If a solution is unclear, research. If the AVBD-WebGPU port turns out to need substantial rework, do the substantial rework. If a particular event's witness sequence is emotionally getting away from us, take it down and try again. Burnout produces eighty-percent work, and eighty-percent work fails on this project specifically. Rest. Step away. Return when ready. The bodies are not going anywhere; the historical events have already happened. We are not racing them.

The build team that internalizes this disposition will produce something that lasts. The build team that treats it as a velocity-driven product engagement will produce something forgettable, and forgetting is what this project exists against.

---

## A final note

This is a project about people who died and have largely been forgotten by the systems that killed them. Every working day on this project is a quiet act on their behalf. The work is not somber, but it is serious. Bring care to it. The thing being asked of every team member is simple to state and difficult to do: build this with the level of attention you would want a documentary about your own community's losses to be built with.

That is the standard. The rest of the documents in this folder explain how to meet it.

---

*"We must draw the line."*
