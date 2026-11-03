# Earth bench accessibility audit (WCAG 2.2 AA), 2026-11-03

This is the first browser run of the M2 journalism and accessibility layer on the earth bench (`/src/dev/earth/index.html`), audited against the criteria in `tasks/journalism-a11y-2026-11-03.md` ("WCAG 2.2 AA criteria addressed").

- Each failure found is fixed in this branch and re-measured.
- Screenshots are in `tasks/earth-a11y-audit-2026-11-03/`.

**No screen-reader pass was possible.** NVDA, JAWS and VoiceOver were not available in this session.
- Names, roles and states below come from the DOM (ARIA attributes and the elements they reference) and from the browser tool's tree (`read_page`).
- That tree is not Chrome's computed accessibility tree. It ignores `aria-hidden`, so it lists both twins of every visual/spoken pair. Chrome's `computedName`/`computedRole` are off in this build.
- What a screen reader actually announces is **unverified**.

## Method
- **Browser:** Chromium 152 (the Claude desktop built-in browser) on Windows 10, WebGPU, a local Vite server on port 5185 from this worktree.
- **Viewports:**
  - 1280×800.
  - 320×640 (mobile emulation), reached by narrowing a loaded page as a phone rotation does, and also loaded fresh.
  - 640×400 for 200% zoom: the same CSS layout as 1280×800 at 200% browser zoom. Chrome's own zoom and text-only zoom were not run.
- **Hidden pane:** `requestAnimationFrame` is throttled there, so scripted checks draw with `__earth.render()` and read pixels with `__earth.capture()` (RESUME Gotchas).
- **No performance numbers** are recorded (shared GPU).
- **Contrast:**
  - Text pairs are the computed colours of every visible text element.
  - Translucent panels are taken at their worst case over a white canvas, since the canvas is not a DOM ancestor.
  - Focus rings are measured against real canvas pixels read back from the GPU in four views: orbit, India at 800 km, Sahara at 300 km, Pacific at 2,000 km.
- **Focus not obscured:** every visible focusable (111 with the card and list open) is focused in turn and scrolled into its own scroller. Then 5 points (centre and corners) are hit-tested with `elementFromPoint`.
- **Not tested:**
  - OS `prefers-reduced-motion`: no emulation here. `?motion=still` drives the same budget, and `auto` → OS is node-tested.
  - Touch, forced colours / Windows high contrast, and text spacing (1.4.12).

## Results

| Criterion | Result | Evidence | Fix |
|---|---|---|---|
| **2.1.1** Keyboard: route to every source card via the site index | Pass | From an unfocused page, Tab reaches Sites. Enter expands it (`aria-expanded` true). Tab moves to a site and Enter opens its card, with focus on the card heading ("Panama Canal"), and the event is added to `visited`. Every site button calls the same `select` as a globe click; all 103 cards render, the 14 unknown-count ones included. Shot: `before-1280-keyboard-card.jpg`. | None needed. The Sites list now comes before the globe in tab order (below). |
| **2.4.3** Focus order into and out of the card | Pass | **Focus log before the fix:** Dismiss → Pause → Show as number → Exit → Globe → Sites → site → card heading → Plain-text summary → (Tab out) Sites. Shift+Tab goes back into the card. Escape closes it and returns focus to the site button. **After the fix:** Dismiss → Pause → Show as number → Exit → Sites → Globe. **Note:** Close precedes the heading in the DOM, so Tab from the heading passes it; Shift+Tab reaches it. | Sites moved into the top-left column, ahead of the canvas, so the keyboard route to the cards comes before the globe. |
| **2.4.7** Focus visible | Pass after fix | Before: every panel control showed the 3 px red ring. The globe's ring was present but failed contrast over land (next row). After: the ring shows on all 111 focusables, and the globe shows a two-tone frame. Shots: `after-1280-globe-focus-over-land.jpg`, `after-sites-toggle-ring-over-desert.png`. | See 1.4.11. |
| **1.4.11** Non-text contrast: focus ring and controls | **Fail → Pass** | **Before, globe ring.** Red `#e0473c` measured against the canvas pixels beside it: orbit 4.90:1, Pacific at 2,000 km 2.14:1, India at 800 km 1.72:1, Sahara at 300 km 1.19:1. When zoomed in, 66–100% of edge pixels were below 3:1. **Before, Sites toggle ring** (drawn on the globe itself): 4.90 / 1.72 / 1.19 in the orbit, India and Sahara views. **Rings on panels:** 4.81:1 on `#0b0b0e` panels and 3.16:1 on the cream `#e9e2d0` card and note; both pass. **After:** the globe frame's red ring touches only its near-black inner ring (4.81:1) and the page edge, with 0 failing pixels in 12,480 per view across the four views. The Sites ring sits on a `#0b0b0e` halo (4.81:1). **Control borders:** `#e9e2d0` on `#0b0b0e` is 15.2:1; the pressed state inverts. | **Globe:** the outline is replaced by a fixed frame shown on `canvas:focus-visible`: 3 px `#e0473c` border over a 3 px `#0b0b0e` inset. **Sites toggle:** a 7 px `#0b0b0e` halo under its ring. |
| **1.4.3** Contrast (text) | Pass | **Lowest pairs:** `#444` on `#e9e2d0` 7.54:1 (card years and sources), and `#b9b2a4` on the site list 9.39:1 (category headings). Everything else is 14:1 or more. **Translucent panels, worst case over white:** Sites toggle 10.4:1, HUD and help 13.1:1. | HUD and help backgrounds go from 0.8 to 0.92 opacity, so card text does not bleed through when the column is raised. |
| **2.5.8** Target size (minimum) | Pass | 111 targets with the card and list open; all are at least 24×24 except "Plain-text summary" (309×18.8). That one passes by the spacing exception: no other target lies inside its 24 px circle. Site buttons are 287×24 (two-line ones 39.6). | None. |
| **1.4.10** Reflow at 320 px | **Fail → Pass** | **Zoom lock.** After narrowing 1280 → 320 the page stayed zoomed out to 25%: `innerWidth` 1280, `visualViewport.scale` 0.25, canvas 1280 CSS px. The canvas is sized from `innerWidth`; in flow it widened the page, mobile Chrome zoomed out to fit it, and `innerWidth` stayed 1280 for good. **Other failures:** the HUD was clipped at 569 px wide, the content note overlapped the wrapped control bar by 10 px, and the site list ran under the card. Shot: `before-320-card.jpg`. **After:** `innerWidth` 320, scale 1, `scrollWidth` 320; the HUD wraps; the note stacks above the bar; the card ends at 433, above the note at 450. Shot: `after-320-site-list-focused-over-card.jpg`. | **Canvas:** `position: fixed`, which breaks the zoom lock. **Bottom-left stack:** `.bc-journalism` becomes a fixed flex column, so the note sits above the bar at any height. **Top-left column:** HUD, help and Sites in a fixed column that ends above that stack (`--earth-bottom`, measured with a `ResizeObserver`). **Narrow widths:** below 820 px the card and number view also stop above it. |
| **1.4.4** Resize text, 200% | **Fail → Pass** | **Before (640×400, number mode):** the number view (z 25) sat under the content note and control bar (z 30), so the count lines were unreadable. The HUD was clipped, and the site list's 120 px floor ran toward the note. Shot: `before-200pct-number.jpg`. **After:** no number-view line is covered. The list keeps `min(160px, 40vh)` and the column scrolls when short. Shot: `after-200pct-number.jpg`. **Caveat:** it is cramped. With the number view open the card is about 90 px tall and scrolls. | **Layout:** as in 1.4.10. **Short viewports:** the column scrolls, padded so focus rings are not clipped. **Escaping twins:** the site list is `position: relative`. Its `bc-sr-only` twins (`position: absolute`) otherwise escaped the list's scroller and stretched the column to 3,448 px. |
| **2.4.11** Focus not obscured (minimum) | **Fail → Pass** | **Before, at 320 and 640×400:** the card's "Plain-text summary" was fully under the content note when focused (0 of 5 points topmost), and the site buttons were under the card (2 of 5 at 320). At 1280 it passed. **After, at 1280×800, 320×640 and 640×400:** none of the 111 focusables is ever fully hidden, and at 640×400 none is even partly hidden. **Globe:** with the globe focused, its frame shows along the page edges, partly behind the panels but never fully hidden. | The region holding focus is drawn on top (`:focus-within` z-index 40 for the top-left column, the card and the number view), plus the layout fixes above. |
| **4.1.3** Status messages | Pass (DOM) | **Pause/Play:** the `role="status"` region exists from load and read "Paused." / "Playing." after each press. **Mode changes:** they use the same region (`MODE_ANNOUNCEMENT`). **New:** a second polite status describes the view 500 ms after the globe keys stop, e.g. "Over 23.3° north, 77.4° east, 20,000 kilometres up. Heading 30°, tilt 20°." It adds the site lit by approach (D-011) when there is one. Not heard in a screen reader. | View announcement added; without it the globe was silent. |
| **4.1.2** Name, role, value | Pass (DOM) | **Globe:** canvas `role="application"`, `aria-roledescription="globe"`, labelled with the full key list. **Card:** `role="dialog"`, `aria-modal="false"`, labelled "Bhopal" (its h2) and described by "20,000 dead". **Controls:** Show as number has `aria-pressed` false/true; Pause/Play changes its label. **Site index:** Sites has `aria-expanded` and `aria-controls` → the list, inside `nav` "Sites". Each site button is named by its spoken twin ("Panama Canal, 1880 to 1914"), with the visual twin `aria-hidden`. **Other:** the number view is a `section` labelled "Count"; the HUD is `aria-hidden` (telemetry only); `lang="en"`. **Judgement, SC 2.5.3 Label in Name:** the visible "1880–1914" is spoken "1880 to 1914", with the same words in the same order. Check it in the screen-reader pass. | Canvas label updated for the new keys; HUD marked telemetry-only. |
| **2.1.4** Character key shortcuts | **Fail → Pass** | **Before:** `+`, `-` and 1–5 fired with nothing focused (the open item). **After, nothing focused:** `+`, `-`, ArrowUp and Home reached `BODY` and the view was unchanged. **After, globe focused:** `+` and `=` zoom in and `-` zooms out (net 1.25×); Shift+ArrowUp ×4 → tilt 20°; Shift+ArrowRight ×2 → heading 30°. Node checks this ("SC 2.1.4: with nothing focused no globe key fires"). | **Keys:** active only while the globe has focus. **Why focus-scoped, not a switch:** it is the SC's own exception, and it keeps a safe default with no setting to find. Clicking the globe focuses it, so pointer users keep the keys. Dictation cannot fire them unless the globe has focus. Arrows and Home are not character keys but follow the same rule, so the globe has one rule. |
| **2.2.2** Pause, Stop, Hide, and every `?motion=` mode | Pass | **Method:** marker instance matrices compared across 250 ms with the clock running. **animated and auto:** they change; paused, identical. **still and number:** identical while playing and while paused. **`auto`** resolved to animated (the OS is not set to reduce motion). The marker clock resumes without a jump (node-tested, `tickMarkerClock`). **Flights:** a site-index flight lasts at most 2.6 s and is started by the user. | None needed. |
| **2.1.2** No keyboard trap | Pass | Tab leaves the non-modal card in DOM order; Escape and Close return focus to the opener. | None. |

### Observed, not changed (pending rulings 14 and 15)
- **D-020 wording.** All 14 unknown-count cards read exactly "Count not established in the sources." So does the number view, which lists the uncounted events by name and never sums them.
- **Ruling 14, the still-mode mark.** In still and number modes uncounted stones hold perfectly still (identical matrices), with the provisional 0.1 rad roll. At the bench's stone sizes this lean was **not legible**: in screenshots at 3,000 km and at 60 km tilted, an uncounted stone could not be told from a counted one by eye. At typical stone heights the 5.7° lean moves the top by about 1–2 px. Today "unknown" reads apart from "small" only in the card and number text.
- **Ruling 15, the motion override.** The controls still offer only "Show as number"; nothing changed.
- **Stones in number mode.** Number mode keeps the tombstones on the globe. `drawBodies` concerns witness bodies, so this matches the budget.

## Keyboard items closed
- **SC 2.1.4:** keys only while the globe has focus (`globeOwnsKey(ev, globe)`). The table above gives the reasons.
- **Tilt and heading:**
  - Shift+ArrowUp/Down tilt 5° toward the horizon or back toward straight down.
  - Shift+ArrowLeft/Right turn the heading 15°.
  - Home faces north, looking straight down, over the same point.
  - Shift+arrows is the common globe convention and uses no character keys.
  - Plain arrows still pan, `+`/`-` still zoom, and Shift leaves `+` and `-` unchanged.
- **Site-index pick moves the camera: yes.**
  - **Why.** A pick names any of 103 sites, and most are out of view. Panama, for example, is on the far side of the default view. Without a move, a keyboard user opens a card for a stone they cannot see, along with its lit accomplice arcs (D-011). A globe click never moves the camera, because the stone is already on screen.
  - **Where it lands.** Straight down over the stone, heading kept, altitude held between 3,000 and 20,000 km.
  - **Animated mode.** It flies: the ground point follows the great circle, the altitude follows a log-space arc that climbs on long hops, and it eases in and out within 0.8–2.6 s.
  - **Cuts.** Still, number, OS reduced motion and Pause all cut instead.
  - **Landing and cancelling.** Pausing or reducing motion mid-flight lands at once. Pointer, wheel or a globe key cancels the flight where it is. Exit stays a cut.
  - **Verified in the browser.**
    - Panama is reached by real keystrokes and lands exactly on the stone (9.015° N, 79.605° W), tilt 0, heading kept, arcs lit. Shot: `after-1280-site-pick-flight-landed.jpg`.
    - Still, number and paused picks cut.
    - Pause and Show as number mid-flight land at once.
    - A globe key cancels.

## Files
- `src/dev/earth/index.html`, `src/dev/earth/main.ts`: layout, focus frame, flight wiring, view announcements, `__earth.flying()`, `__earth.key(key, shift)`.
- `src/camera/orbitKeys.ts`: focus-only guard, tilt/turn/reset actions, `ORBIT_MAX_TILT`.
- `src/camera/orbitFlight.ts` (new, pure): `siteView`, `planFlight`, `flightPose`.
- `src/camera/orbitController.ts` (**outside this session's owned files, minimal**): `key(key, shift)` passes Shift through, and the tilt limit now comes from `orbitKeys.ts`.
- `tools/ui/journalism.mts`: the 2.1.4 guard, tilt, turn, Home and flight checks. The globe and flight blocks went from 17 to 37 checks; the suite now has 92.

**Verification:** `npx tsc --noEmit` and `npx eslint .` are clean. All ten node suites pass: `validate-data`, `earth:verify`, `earth:precision`, `earth:markers`, `earth:extents`, `physics:freeze`, `physics:shell`, `witness:test`, `ui:journalism` and `ring:test`.
- **No `src/ui/*` file changed.** Every audit failure was fixable in the bench.

## For the owners of shared code (not changed here)
1. **`src/ui/dom.ts`:**
   - The default placement pins the content note at `bottom: 60px`. Once the control bar wraps (320 px), the two overlap.
   - Fix used here: a fixed flex column on `.bc-journalism` with the note and bar `position: static`. The witness and ring scenes will hit the same overlap.
2. **`src/render/viewport.ts`:**
   - It sizes the canvas from `window.innerWidth`. On a phone, any bench whose canvas is in flow can lock itself zoomed out after a rotation.
   - Fix used here: `canvas { position: fixed }`. The root fix is to read `document.documentElement.clientWidth`/`clientHeight`.
3. **`bc-sr-only` twins** are `position: absolute`. Any scroller holding them must be `position: relative`, or they escape it and stretch the nearest positioned ancestor.
4. **Focus rings drawn over a canvas** need a dark halo or a second tone. A single `#e0473c` ring falls to 1.19:1 over land.

## Still open
- A screen-reader pass (NVDA + Chrome, JAWS, VoiceOver + Safari) of the whole route, the view announcements and Label in Name (2.5.3).
- Chrome's real 200% zoom and text-only zoom; touch; forced colours; text spacing (1.4.12).
- Rulings 14 and 15.
