# Journalism + accessibility data layer (M2), 2026-11-03

The parts of the M2 **Journalism surface** (Q3) and **Accessibility to WCAG 2.2 AA** items that need no GPU. Nothing is wired into a scene yet; scene owners wire it (below).

## Built

**Pure modules, node-tested** (`npm run ui:journalism` = `node tools/ui/journalism.mts`):

| File | What |
|---|---|
| `src/data/counts.ts` | Count figures and formatting. The central figure is mid, else high, else low, the same as `placement.eventCount`, and the text names the estimate. Spoken ranges read "from X to Y", never a dash. D-020 wording is a constant. No rounding, no imputation. |
| `src/data/inline.ts` | Inline markup in cells (`**`, `*`, backticks, `<br>`) parsed into segments. The UI builds DOM from them, never innerHTML; plain text drops the markers. |
| `src/data/textEquivalent.ts` | The text equivalent per site. Name, count, years, category (schema names), tombstone location (schema location-kind semantics), accomplices grouped by kind (D-011, every one named), sources and notes. Deterministic templates over corpus fields only. |
| `src/data/numberMode.ts` | "Show as number" data, per event and cumulative over visited events. Unknowns are never summed: they are listed by name. A range total exists only when every counted event has a low and a high. Revisits count once. |
| `src/data/corrections.ts` + `BODYCOUNT-corrections.md` | Append-only corrections log as a markdown table (D-008: docs are canonical). Validated: real dates, not in the future, date order, real event ids, a field enum, before ≠ after, reason and sources required. `src/data/loadCorrections.ts` is the runtime loader. It throws like `loadCorpus`. The log is empty. |
| `src/data/methodology.ts` | Methodology sections. Every block is either a **verbatim** quote from a repo doc (the test proves each one is an exact substring of the cited file) or a visible **TODO-USER** placeholder. |
| `src/ui/motion.ts` | The `prefers-reduced-motion` resolver: `animated` / `still` / `number`. An explicit in-app choice wins; `auto` follows the OS. `motionBudget(mode)` tells a scene what may move. |

**DOM modules** (typechecked, not browser-run):

| File | What |
|---|---|
| `src/ui/sourceCard.ts` | Accessibility pass. The API is unchanged: `createSourceCard(parent, onClose)`, `.show(event)`, `.hide()`, `.element`. It is a non-modal dialog (`role="dialog"`, `aria-modal="false"`), named by its heading and described by the count. On open, focus goes to the heading. Escape and Close call `onClose`, and focus returns to the opener. The range is shown low–high with a spoken twin. Accomplices and sources are lists. The full text equivalent is in a "Plain-text summary" disclosure. **Non-modal on purpose:** the card sits beside the globe, which stays usable, so nothing is made inert and focus is not trapped. |
| `src/ui/controls.ts` | `mountJournalismControls(parent, {onPauseChange, onExit, onPresentationChange})`. A non-blocking content note comes first in reading order and stays until dismissed. A persistent group holds Pause/Play, Show as number (`aria-pressed`) and Exit, all native buttons with no single-key shortcuts. A polite status region announces changes. `prefers-reduced-motion` is followed live. The wiring example is in the file header. |
| `src/ui/numberView.ts` | Readout for still and number modes: the current event plus cumulative lines, each with a spoken twin. |
| `src/ui/siteIndex.ts` | Keyboard and screen-reader route to every tombstone. The globe pick is pointer-only, so every event is also a native button here, grouped by category. It calls the same `select(i)` the globe click does. |
| `src/ui/methodology.ts` | `renderMethodology(parent, {corrections, events, publishable})` renders the page: an h1, a ToC nav, an h2 per section and the corrections log table (caption, `scope="col"`). `publishable: true` **throws while any TODO-USER remains**. |
| `src/ui/dom.ts` | Shared helpers and a small injected stylesheet at zero specificity (`:where`): sr-only text, a 3 px focus ring and 24 px minimum targets. Bench styles still win on look. |

**Test results** (`tools/ui/journalism.mts`): 55 checks pass on the real corpus.
- **Text equivalents:** all 103 events produce text.
  - Every one of the 284 accomplices and 175 source handles is named.
  - The text never contains undefined, NaN or null, and no markup is left over.
  - The 14 unknown-count events read exactly "Count not established in the sources."
  - Output is deterministic.
- **Corpus total:** 1,816,114,332 across 89 counted events (sum of central estimates). The range runs from 1,007,144,004 to 3,007,317,392. The 14 uncounted events are listed separately.
- **Methodology:** all 16 quotes are verbatim in their docs.
- **Corrections:** the validator rejects 11 kinds of bad row.

`validate-data` and `earth:markers` stay green. A strict `tsc` 6.0.2 with the project's options, run from a scratchpad tsconfig with `?raw` shimmed, is clean on every new or changed `src/` file. ESLint was not run because no plugin packages are installed.

## Wiring (for scene owners)
1. Earth bench and scene:
   - `createSiteIndex(document.body, events, select)`;
   - `mountJournalismControls(...)`;
   - feed `motionBudget(mode).markerMotion` into the marker pulse/quiver.
2. Witness and ring:
   - `onPauseChange` → pause the simulation;
   - `still` → draw the settled pile or ring frame, skip emission and camera flights;
   - `number` → `createNumberView` with `eventNumber(e)` and `cumulativeNumber(events, visitedIds)`.
3. ~~Methodology route~~ done (below). Scenes add the link with `methodologyHref: methodologyHref(import.meta.env.BASE_URL)` from `src/pages/methodology/route.ts`.

## Methodology page (done 2026-11-03, D-023 proposed)
- **Page:** `src/pages/methodology/index.html` + `main.ts` + `methodology.css`. URL `/src/pages/methodology/index.html` in dev and build. It renders with `publishable: false`, so the 12 TODO-USER blocks show as dashed placeholders, under a draft notice that counts them.
- **Build:** `vite.config.ts` has a multi-page `build.rollupOptions.input`: `index.html` plus this page. Dev benches stay dev-only. `gate:build` does not read the config.
- **Routing:** plain links, no router (D-023, for the user to rule).
- **Controls:** the optional `methodologyHref` adds a "Methodology" `<a>` after the buttons. Omitted, the bar is unchanged. `dom.ts` now stacks the content note and the bar in one fixed column, and the bar wraps, so at 320 px the note is pushed up, not covered.
- **Corrections table:** inside a focusable `role="region"` named by its caption. At 320 px the table scrolls, not the page.
- **Tests:** `ui:journalism` adds 17 checks on a minimal fake DOM (`tools/ui/fakeDom.mts`): the route, the build inputs, the controls with and without the link, and the page and table structure.
- **Browser-verified** (Chromium preview, dev server and `vite preview` of the build):
  - Desktop 1280 px; reflow at 320 px and at 640 px (200 % zoom), with no horizontal page scroll. Text-only 200 % shows no clipping.
  - Keyboard: skip link → main → ToC → fragment, the table region scrolls with the arrow keys, and the controls link opens the page with Enter.
  - Contrast, from browser-resolved colours on every visible text element: minimum 7.06:1 (links). The page focus ring is 7.06:1 and the placeholder border 5.98:1 on paper. The controls link text is 15.2:1 and its focus ring 4.81:1 on the bar.
- **Not verified:** screen readers; real browser zoom (emulated by viewport width and root font size); Firefox and Safari.

## Earth bench wiring (done 2026-11-03, unverified in a browser)
- `src/dev/earth/main.ts` mounts the content note and controls (Pause, Show as number, "Exit to orbit"), the site index, and the number view. `?motion=auto|animated|still|number` sets the initial choice.
- **Site index:** a pick calls the bench's own `select`, the same path as a click. It opens the card, lights the event and its accomplices, and adds the event to `visited`.
- **Number view:** shown whenever `motionBudget(mode).showNumber` is true (still and number modes). It holds the selected event plus the cumulative figures over `visited`, the events whose card was opened. While it shows, the card yields height to it.
- **Reduced motion:** `src/scenes/earth/markerMotion.ts` is pure and node-tested in `earth:markers`.
  - `markerPose(hz, phase, time, motion)`: with motion off, counted stones stand at rest, and uncounted (D-020) stones hold a static roll, `STILL_UNCOUNTED_TILT` = 0.1 rad.
  - **That mark is provisional,** pending ruling 14 below.
  - `markers.update(..., time, motion)`. Pause holds the marker clock (`tickMarkerClock`).
- **Keyboard globe camera:** `src/camera/orbitKeys.ts` is pure and node-tested in `ui:journalism`.
  - Arrows pan 10 % of the visible ground span per press, capped at 10°, following the heading.
  - `+`/`=` and `-`/`_` zoom by 1.25× per press, within the controller's altitude range.
  - `GeodeticOrbitController.key(key)` applies one press.
  - The canvas is a tab stop (`role="application"`, labelled). Keys fire only when the globe or nothing has focus (`globeOwnsKey`), and never with Ctrl, Meta or Alt held. The 1-5 view keys use the same guard.
- **Debug hooks on `window.__earth`:** `presentation()`, `setPresentation()`, `setPaused()`, `visited()`, `siteIndexOpen()`, `setSiteIndexOpen()`, `key()`.

## WCAG 2.2 AA criteria addressed
- **1.1.1** Non-text Content: a text equivalent for every site (canvas content).
- **1.3.1** Info and Relationships: headings, lists, dialog labelling, table headers. Ranges have spoken twins.
- **1.3.2** Meaningful Sequence: the content note comes first in reading order.
- **1.4.11** Non-text Contrast: the focus ring #e0473c is about 4.6:1 on #0b0b0e and about 3.2:1 on #e9e2d0. These are computed, not measured in a browser.
- **2.1.1** Keyboard: native buttons, plus the site index as the keyboard route to every source card.
- **2.1.2** No Keyboard Trap: the card is non-modal.
- **2.1.4** Character Key Shortcuts: none added.
- **2.2.1** Timing Adjustable: the content note never times out.
- **2.2.2** Pause, Stop, Hide: the Pause control, plus the still and number modes.
- **2.4.3** Focus Order: focus moves into the card and is restored on close.
- **2.4.5** Multiple Ways: the globe plus the site index.
- **2.4.6** Headings and Labels.
- **2.4.7** Focus Visible.
- **2.5.8** Target Size (Minimum): 24 × 24 px.
- **4.1.2** Name, Role, Value: dialog, `aria-pressed`, `aria-expanded`.
- **4.1.3** Status Messages: `role="status"`.
- Beyond AA: `prefers-reduced-motion` is honoured (SC 2.3.3 is AAA).

## Remains
- Wiring into the witness and ring scenes (above). The earth bench is wired (section above).
- **Unverified:** browser behaviour of the DOM modules, screen-reader passes (NVDA, JAWS, VoiceOver), and ESLint.
- **2.4.11** Focus Not Obscured: scenes must keep the control bar and card uncovered. Check this once wired.
- **Globe keyboard camera:** built (section above). Tilt and heading have no keys yet. +, - and 1-5 are character keys that fire when nothing has focus, which is open for the SC 2.1.4 audit.
- **Mobile quality presets** are not started.
- **Source-card fields from the design spec are not in the corpus:** access date, causal chain, permalink. Source handles are slugs until `BODYCOUNT-sources.md` (Phase 2).
- **Q1 individual-life opener:** there is no schema field for it yet.

## Needs the user's words or calls
1. **Content note text.** Short and factual (Q3). `CONTENT_NOTE` in `src/data/methodology.ts` is a placeholder for now.
2. **Methodology, inclusion criteria:** what makes an event eligible, and what is excluded.
3. **Methodology, choosing low/mid/high when sources disagree.** The mid is not always the midpoint.
4. **Methodology, contested figures:** how they are handled and shown. This connects to the reserved `controversy_notes` field.
5. **Methodology, double counting:** whether totals can double-count where one event contains another, and how the page says so. The cumulative total sums all counted events, and I did not audit scope overlap.
6. **Methodology, D-012 for readers:** a plain-language statement of the state-legislative primary rule.
7. **Methodology, accomplices:** how an accomplice is chosen and the evidence needed to name one.
8. **Methodology, citation standard:** what a source handle resolves to, access dates, archives and permalinks.
9. **Methodology, annual figures:** how they are derived, explained for readers.
10. **Methodology, one identifiable life:** the sourcing and consent standard, and how families or communities can ask for a change.
11. **Corrections policy:** how to report, who reviews, how fast, how corrections are published.
12. **Accessibility statement:** the target, the alternatives, known limits, and a contact for barriers.
13. **Who made this:** author, affiliation, funding, conflicts, contact.
14. **Ruling: how still mode shows an unknown count.** D-020's quiver is motion, so it stops when motion is reduced. The card text still says "Count not established". The stone needs a static mark.
15. **Ruling: the in-app motion override.** Should the UI offer playing full motion even when the OS asks for reduced motion? The resolver supports it; the controls only offer "Show as number".
16. **Quotes as scaffolding.** Several methodology quotes carry internal markup (column names in backticks); one begins mid-sentence. Rewrite them for the public voice when convenient. The verbatim test will follow whatever text you put there.
