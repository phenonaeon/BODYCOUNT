# BODYCOUNT — Canonical Schema

*The shape every event takes in `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md`. The data parser in `src/data/` reads these documents directly; this file is the contract between docs and code.*

---

## Why a schema

Per `tasks/decisions.md` D-008: the source documents are the canonical schema. There is no parallel JSON, no database, no admin panel. Drift between data-for-humans and data-for-code is a category of error this project cannot afford. Every event row in the taxonomy and timeline carries the same shape; categories may differ in narrative emphasis but never in structure.

---

## Event row shape

Every taxonomy event-row table has these columns, in this order. Empty cells use `—`. No cell is ever omitted. **Total: 15 columns.** (Timeline-row tables use the 6-column shape defined under "Cross-document linkage" below — they are *not* 15-column.)

| col | type | required | description |
|-----|------|----------|-------------|
| `id` | kebab-case slug | yes | Stable, unique across all docs. Survives renames. Examples: `panama-canal`, `bhopal-1984`, `tobacco-global`. |
| `name` | string | yes | Display name. May contain bold markup for the rendered table. |
| `category` | enum | yes | One of the 17 mechanism codes (see below). |
| `location_kind` | enum | yes | `discrete` \| `polyline` \| `polygon` \| `pseudomurderer`. |
| `gps` | `lat,lon` | yes | Primary coordinate. Centroid for polyline/polygon. Pseudomurderer location for `pseudomurderer`. WGS-84 decimal degrees, signed. |
| `extent` | `lat,lon;lat,lon[;…]` or `—` | conditional | Polyline endpoints or polygon vertices. Required iff `location_kind ∈ {polyline, polygon}`. Two-point polylines are common (e.g., canal endpoints); polygons are 3+ points. |
| `start` | year (int) or `—` | yes | First year of the event. Use the earliest defensible attribution year for chronic causes. |
| `end` | year (int) \| `present` \| `—` | yes | Last year of the event. `present` is normalized to current calendar year by the parser at runtime. |
| `low` | int or `—` | yes | Low-end death toll estimate. Total over the entire event window, not annualized. |
| `mid` | int or `—` | yes | Canonical mid estimate. The number rendered to the user when only one figure is shown. |
| `high` | int or `—` | yes | High-end estimate. |
| `palette_id` | kebab-case slug | yes | Visual treatment hook. Default = `category`-derived; per-row override allowed. See `src/render/palettes/` (Phase 1). |
| `accomplices` | structured list or `—` | yes | Co-perpetrators and harm-site references rendered **graphically and obviously** alongside the primary tombstone. See "Accomplices column" below. |
| `sources` | comma-separated slugs | yes | Citation handles resolved against `BODYCOUNT-sources.md` (Phase 2 deliverable). For now, free text is acceptable. |
| `notes` | prose | yes | Journalistic context. Multi-sentence allowed. The narrative voice of the project lives here. Use `<br>` for hard breaks within a cell. |

### Accomplices column

Per the state-violence principle (`tasks/decisions.md` D-011): wherever a pseudomurder is state violence, the **primary tombstone is at the state actor** and the **corporate partner-in-crime is rendered graphically and obviously alongside it**. Wherever a pseudomurder is corporate-led but state-complicit, the inverse: corporate primary, state partner rendered alongside.

The `accomplices` column encodes these relationships as a semicolon-separated list of `kind:Name@lat,lon` triples:

- `state:Name@lat,lon` — state actor co-perpetrator (where primary tombstone is corporate)
- `corp:Name@lat,lon` — corporate accomplice (where primary tombstone is state)
- `harm:Name@lat,lon` — harm site, when the perpetrator and the victims are geographically separated (e.g., a sanctioned territory whose tombstone-of-perpetration sits at the sanctioning capital)

**Visualization contract** (Phase 2 / 3 detail; the schema commits to it now): for every row with non-empty `accomplices`, the renderer draws the primary tombstone at `gps` and **lower-prominence companion markers** at each accomplice's coordinate. Companion markers carry the accomplice's name and `kind` indicator. When the user clicks the primary tombstone, the companion markers pulse simultaneously. The visual language is "principal and conspirators," not "equal partners" — the relationship is hierarchical, but the conspirators are *visible* rather than buried in prose. This is the structural antidote to the pseudomurder pattern step 6: "deaths classified as something other than murder."

Examples:

- `iraq-sanctions-1990-2003` — primary at UNSC NYC; `accomplices: state:US State Department@38.8939,-77.0492; state:UK Foreign Office@51.5023,-0.1330; harm:Iraq@33.2232,43.6793`
- `tobacco-global` — primary at Philip Morris International, Lausanne; `accomplices: state:US FDA@39.0353,-77.1112; state:CN State Tobacco Monopoly@39.9085,116.3973`
- `alcohol-global` — primary at US Treasury (TTB); `accomplices: corp:AB InBev@50.8798,4.7005; corp:Diageo@51.5074,-0.1278; corp:Heineken@52.3561,4.8826`

### Counted vs. estimated

- `low`, `mid`, `high` are integer counts of human deaths attributable to the event. They are total over `start..end`, not annualized.
- For events with no defensible total, all three are `—`. The parser treats this as "unquantified" and the event still places a tombstone but does not contribute to ring-ring instance counts.
- For chronic causes where annualized rates are the primary figure (tobacco, air pollution, etc.), `mid` is `(annual rate × (end_year − start_year))`. Annualized rates also appear in the `notes` cell explicitly so the human reader can see the underlying figure.

### Categories (17)

| code | name | dominant location_kind |
|------|------|------------------------|
| `construction` | Construction | polyline (canals, railways) or discrete |
| `extraction` | Extraction | polygon or pseudomurderer |
| `famine-policy` | Policy-driven famine | polygon |
| `taxation` | Colonial taxation / confiscation | polygon |
| `industrial-disaster` | Industrial disaster | discrete |
| `forced-labour` | Forced labour / slavery | polygon or polyline |
| `enclosure` | Enclosure / dispossession | polygon |
| `sanctions` | Sanctions / embargo as weapon | polygon (the embargoed territory) |
| `austerity` | Austerity / welfare withdrawal | pseudomurderer (capital / treasury) |
| `market-pseudomurder` | Price as weapon | pseudomurderer (corporate HQ) |
| `environmental-sacrifice` | Sacrifice zones | discrete or polygon |
| `carceral` | Carceral pseudomurder | polygon (jurisdiction) or pseudomurderer |
| `debt-sap` | Debt / structural adjustment | pseudomurderer (IMF / World Bank) |
| `thermic` | Heat / cold death | polygon or pseudomurderer |
| `war` | War | polygon (theatre) |
| `slow-violence` | Slow violence / chronic toxicity | pseudomurderer |
| `automobiles` | Automobiles | pseudomurderer (industry HQ) |

The parser exports these as a TypeScript string-literal union; adding a category means updating this table and the corresponding union.

---

## Location-kind semantics

### `discrete`
A single coordinate. The tombstone is placed exactly there. Bhopal, Hawks Nest, Banqiao.

### `polyline`
A linear extent (canal, railway, pipeline). `gps` is the midpoint; `extent` is two coordinates (start and end). Tombstone is placed at midpoint; the witness sequence may visualize the full line as a ground-level overlay.

### `polygon`
An area extent (region, country, theatre of war). `gps` is the centroid; `extent` is 3+ vertices in CCW order. Tombstone at centroid; witness sequence may clip the camera to the polygon for atmospheric framing.

### `pseudomurderer`
Per `BODYCOUNT-design-spec.md` §2: chronic events are placed at the location of the presiding entity most responsible. Corporate HQ, capital of the responsible state, site of the policy decision. The choice is editorial and load-bearing; every `pseudomurderer` row is reviewed before merging. See `tasks/chronic-gps-proposals.md` for the live proposal slate.

---

## Source pinning

Every `sources` slug eventually resolves to a citation in `BODYCOUNT-sources.md` (Phase 2). For now, free text is allowed but should be terse and recognizable: `lancet-2023-lead`, `who-2024-tobacco`, `mccullough-1977`. The parser tolerates either form.

---

## Cross-document linkage

`BODYCOUNT-timeline.md` rows reference taxonomy `id` values. A timeline row is *not* an event in itself — it is an annualized projection of a taxonomy event into a specific year. Schema:

| col | type | required | description |
|-----|------|----------|-------------|
| `taxonomy_id` | slug | yes | Must match an existing `id` in `BODYCOUNT-taxonomy.md`. The parser fails the build on broken refs. |
| `year` | int | yes | The calendar year this row applies to. |
| `annual_low` | int or `—` | yes | Annualized low for this year. |
| `annual_mid` | int or `—` | yes | Annualized mid (canonical). |
| `annual_high` | int or `—` | yes | Annualized high. |
| `notes` | prose | yes | Year-specific context only — anything event-wide belongs in the taxonomy row. |

The aggregate-by-era table (existing `## AGGREGATE ANNUAL TOTALS BY ERA`) is a derived view, not an authoritative source — the parser computes it from the per-year rows and prints a warning when the printed values disagree with the computed ones by more than 10%.

---

## Required content fields not yet in the schema (Phase 2)

These are reserved for Phase 2 / 3 work and are excluded from current parser strictness:

- `witness_seed_text` — a 60–120 word ground-level invocation read or shown when the user enters the witness sequence
- `audio_palette_id` — foley + ambient assignment per event
- `pile_height_calibration` — body-count-to-pile-height curve override per event
- `aftermath_text` — closing card after the event resolves
- `controversy_notes` — formal field for contested figures (e.g., NEOM disputed, Iraq sanctions disputed)

When these land they extend the schema additively; existing rows fill them with `—` until reviewed.

---

## Parser contract

`src/data/parse.ts` must:

1. Read both `BODYCOUNT-taxonomy.md` and `BODYCOUNT-timeline.md` from `import.meta.url`-relative paths.
2. Extract every markdown table whose header matches the event-row shape. Tables that do not match are passed through untouched (analytical tables, narrative tables).
3. Validate every required field. Fail the build on any violation; never silently coerce.
4. Validate that every `taxonomy_id` referenced from the timeline exists in the taxonomy.
5. Expose a typed `EventRecord[]` and `TimelineRow[]` to the rest of the app.

Any change to this schema requires a new entry in `tasks/decisions.md` superseding D-009.
