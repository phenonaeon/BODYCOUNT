# Corpus consistency audit — 2026-11-03

This report covers the internal consistency of `BODYCOUNT-taxonomy.md` (103 events), `BODYCOUNT-timeline.md` (256 rows), the schema, and the claims in `README-First.md`. It does not change any data. It does not fact-check anything against outside sources. Every finding is a disagreement between fields, rows or files, with the numbers involved. No figure here is claimed to be wrong; the open question for each one is which side governs.

**Tool:** `tools/data/audit.mts`. Run `node tools/data/audit.mts` for the full output (≈400 lines), `--quiet` to hide `info` lines, or `--present 2026` to treat `present` as the schema's calendar year.

**Exit code:** the tool exits 1 only on hard schema violations: parse errors, inverted low/mid/high, end before start, duplicate or inverted timeline rows. Today it exits 0. The parser errors are the same ones `validate.mjs` reports. Count-order and timeline-row checks are new; `validate.mjs` should gain them.

**Interpolation rule used throughout:** the witness renderer's rule (`src/scenes/witness/emission.ts` `deathShape`), checked line for line against the audit's own copy:
- Rows inside the event window are markers.
- Each year takes the linear interpolation between its two neighbouring markers.
- Years before the first marker and after the last marker are held flat at that marker's value.
- Rows outside `start..end` are ignored.
- `present` = 2024, the timeline's last data year (`EMISSION_DEFAULTS.presentYear`).

In check 3, "A" means the timeline rows as written, interpolated this way. "C" means every counted event as the witness renders it: the timeline shape scaled to the taxonomy count, or a uniform rate when the event has no rows.

## Summary

| check | error | warn | info | headline |
|---|---|---|---|---|
| 0 schema (parser) | 0 | 0 | 1 | 0 parse errors; `validate.mjs` passes |
| 1 counts | 0 | 1 | 11 | No inverted counts. 14 uncounted events (matches D-020). `yemen-war` and `yemen-blockade` have identical counts and sources |
| 2 timeline vs taxonomy | 0 | 38 | 115 | 23 events' interpolated rows miss the taxonomy mid by more than 20%. Worst: `indigenous-americas-collapse` ×4.01, `bhopal-1984` ×2.39, `opioid-overdose-us` ×2.29 |
| 3 totals and claims | 0 | 13 | 11 | The rows give 27.9M/yr for 2024, not "36–48M". The rows do not support "~1980" (1988–1990 under the renderer's rule). The 1960 row is 22.7M against a printed 8–12M |
| 4 overlap | 0 | 47 | 29 | The aggregator and its 5 named famines both count (96.95M). The yemen pair counts 377K twice. The tool says the parser deduplicates; it does not |
| 5 geography | 0 | 2 | 77 | All 51 of 51 polygons are listed clockwise against the schema's CCW. `uk-austerity` is `discrete` at HM Treasury |
| 6 sources | 0 | 0 | 18 | Every event has a handle and all handles are kebab-case. 40 handles carry no year |
| 7 accomplices | 0 | 0 | 16 | 4 events have no accomplices. 43 state-violence events have no corporate partner |
| **total** | **0** | **101** | **278** | |

Severity: `error` is a hard schema violation (none today). `warn` is an internal inconsistency that changes a number a reader sees or the totals. `info` is context, or a difference within tolerance.

---

## Check 1 — count fields

- **Order:** no event has low > mid, mid > high or low > high. No timeline row is out of order either.
- **D-020:** 14 events have no figure, the same count recorded at ruling time: `english-enclosure`, `highland-clearances`, `zulu-natives-land-act`, `gaza-blockade`, `insulin-pricing-us`, `water-privatization`, `cancer-alley`, `du-munitions`, `pfas-c8-parkersburg`, `russian-penal-tb`, `xinjiang-camps`, `national-debt-servicing`, `microplastics-global`, `pfas-global`.
  - No event has a partial count (only some of low/mid/high).
  - No uncounted event has timeline figures.
  - `yemen-blockade` has one timeline row (2015) with all three figures `—`. Its note says the blockade's mortality is "folded into `yemen-war`". The taxonomy row nonetheless carries 250,000 / 377,000 / 500,000 (see check 4).
- **Identical triples:**
  - `yemen-blockade` = `yemen-war`: 250,000 / 377,000 / 500,000. They share sources (`un-2021, acled`) and gps. **warn**
  - `potosi-silver-mines` = `thirty-years-war` (5M / 8M / 12M), `taiping-rebellion` = `qing-conquest-of-ming` = `suicide-global` (20M / 25M / 30M), and `tobacco-global` = `alcohol-global` (100M / 200M / 300M) are round figures with no shared source or place. info
- **Mid equals low:** `neom-vision-2030` 21,000 / 21,000 / 100,000 (taxonomy line 44).
- **Ranges wider than 10×:**

  | event | spread | low–high |
  |---|---|---|
  | `neom-huwaitat-displacement` | ×50 | 1–50 |
  | `chernobyl-1986` | ×23.3 | 4,000–93,000 |
  | `iatrogenic-us` | ×22 | 0.5M–11M |
  | `pesticides-global` | ×20 | 0.5M–10M |
  | `flint-water-crisis` | ×16.7 | 12–200 |

- **Scope of a count:** `pesticides-global` is counted (mid 2M), but its notes say chronic exposure is "unquantified at population level". The timeline rows are acute only (11K/yr). The row does not say whether the 2M covers acute deaths only or acute plus chronic.

## Check 2 — taxonomy vs timeline

The timeline doc says (line 16) that the rows "match the `mid` of the corresponding taxonomy row when summed across the event window". It also says (line 6) that "the renderer interpolates between markers". Read under the renderer's rule, 23 of the 68 counted events with usable rows miss their mid by more than 20%. Summing the marker rows alone is not the rule either: for long events that sum is 1–10% of the mid.

### Largest discrepancies (interpolated rows ÷ taxonomy mid)

| # | event | rows (interp.) | taxonomy mid | ratio | marker rows alone | main cause |
|---|---|---|---|---|---|---|
| 1 | `indigenous-americas-collapse` | 216.3M | 54M | ×4.01 | 4.0M | Last marker 1700 (200K/yr) held flat 324 yr to 2024 (≈65M). The 1600 row's note says "first century total ~50M" |
| 2 | `bhopal-1984` | 47,850 | 20,000 | ×2.39 | 13,300 | 2000 = 800/yr and 2024 = 500/yr, interpolated over 40 years |
| 3 | `opioid-overdose-us` | 1.83M | 800,000 | ×2.29 | 238,000 | 2000 → 2019 ramp to 109K/yr |
| 4 | `pesticides-global` | 880,000 | 2,000,000 | ×0.44 | 22,000 | Only 2019 and 2024 rows (acute 11K), held flat back to 1945. High: 1.2M vs 10M |
| 5 | `armenian-genocide-1915` | 3.2M | 1.5M | ×2.13 | 1.4M | Last marker 1917 (300K) held flat to 1923 |
| 6 | `iatrogenic-us` | 2.6M | 5.0M | ×0.52 | 100,000 | One row (2000: 100K) held flat for 26 years |
| 7 | `chernobyl-1986` | 27,700 | 50,000 | ×0.55 | 2,200 | |
| 8 | `yemen-war` | 680,000 | 377,000 | ×1.80 | 170,000 | Last marker 2021 held flat to 2024 |
| 9 | `qing-conquest-of-ming` | 43.6M | 25M | ×1.74 | 2.9M | First marker 1640 held flat back to 1616 |
| 10 | `nuclear-fallout-global` | 4.03M | 2.4M | ×1.68 | 77,000 | Last marker 1965 (60K/yr) held flat to 2024 |
| 11 | `tobacco-global` | 328.9M | 200M | ×1.64 | 50.6M | Low sums to 280M against a low of 100M (×2.80) |
| 12 | `lead-global` | 154M | 250M | ×0.62 | 14.2M | First marker 1960 held flat back to 1924 |
| 13 | `australian-aboriginal-dispossession` | 1.19M | 750,000 | ×1.58 | 10,000 | Last marker 1830 held flat 194 yr |
| 14 | `chinese-civil-war` | 11.75M | 8M | ×1.47 | 1.9M | |
| 15 | `wash-global` | 69.4M | 100M | ×0.69 | 8.0M | See below |
| 16 | `ethiopian-famine-1888` | 1.375M | 1M | ×1.38 | 800,000 | |
| 17 | `us-transcontinental-railroad` | 1,625 | 1,200 | ×1.35 | 450 | |
| 18 | `second-congo-war` | 7.25M | 5.4M | ×1.34 | 3.5M | |
| 19 | `asbestos-global` | 19.8M | 15M | ×1.32 | 710,000 | Low ×3.00 |
| 20 | `iraq-sanctions-1990-2003` | 980,000 | 750,000 | ×1.31 | 200,000 | |

Others outside ±20%: `white-sea-baltic-canal` ×1.30, `taiping-rebellion` ×1.27, `north-korean-famine` ×1.25. Within ±5%: `irish-potato-famine` ×1.02, `wwii` ×1.03, `air-pollution-global` ×1.03, `greek-austerity` ×1.03, `alcohol-global` ×0.96, `suicide-global` ×1.05.

20 counted events have no rows and render at a uniform rate: `karakoram-highway`, `qatar-world-cup`, `aswan-dam`, `hoover-dam`, `brooklyn-bridge`, `total-british-india-famines`, `neom-huwaitat-displacement`, `us-healthcare-structural`, `housing-financialization`, `seed-patents-india`, `flint-water-crisis`, `minamata-disease`, `us-prison-heat-deaths`, `us-ice-detention`, `australian-offshore-detention`, `imf-sap-global`, `world-bank-sap-ssa`, `outdoor-worker-heat-us`, `unhoused-heat-cold-us`, `war-in-afghanistan-2001`.

### Rows outside the event window

- `wash-global` starts in 1990 (taxonomy line 385), but it has rows for 1900 (10M, timeline line 129) and 1950 (7M, line 206). The renderer ignores both.
  - Those two rows decide the "~1980" claim (check 3).
- `yemen-blockade` 2015 (line 307) is the only row with no figures.

### Rates stated in notes

| event | text | rows | finding |
|---|---|---|---|
| `bhopal-1984` (tax. 101) | "~1 death/day still from exposure effects" = 365/yr | 2000: 800 (line 244); 2024: 500 (line 245) | The 2000 row's own note reads "(~1/day)" beside 800. **warn** |
| `unhoused-heat-cold-us` (tax. 297) | "~700 hypothermia deaths/year among US unhoused" | no rows | 700 × 25 yr = 17,500 against a mid of 1,500 (×11.7). The mid is about two years of the stated hypothermia rate alone. **warn** |
| `opioid-overdose-us` (tax. 382) | "~109K/yr global (GBD 2017); US alone 80–100K+/yr" | 2019 row: 109,000 (line 319), note "GBD 2017" | The event is US-scoped. The 2019 row uses the figure the notes label global, and so does the slow-violence table ("Opioid overdose (global): 109K"). **warn** |
| `air-pollution-global` | "≈ 6.7M/yr (WHO 2024)"; "~8.7M/yr (Harvard/UCL 2021)" | 2021: 6.7M | Agrees with WHO. The 8.7M is a different measure (fossil-fuel PM2.5), noted in both files |
| tobacco, lead, alcohol, pesticides, asbestos, suicide, wash, automobiles | headline rates | matching year | all agree |

### Years in notes vs start/end

- `us-prison-heat-deaths` (tax. 267): mid 12,836 is the notes' "12,836 summer deaths … 2001–2019", but the window is 2001–present. As rendered, the 2001–2019 figure is spread over 2001–2024.
- `automobiles-collisions` (tax. 429): the notes' "cumulative ~50–80M since 1886" equals the row's low and mid, but start is 1900.

### Analytical tables in the taxonomy

- **Deaths/km table** (tax. line 123): Hawks Nest "~764" is the row's **low**; its mid is 1,500. The other figures equal their mids. The arithmetic checks.
- **Deaths/day table:**
  - Arithmetic checks.
  - Bengal 1770 uses "~300 days" for a 1769–1770 window.
  - Panama uses 34 yr for 1880–1914, which is 35 years inclusive.
  - "Bhopal (first night) ~7,000" sits beside a timeline 1984 row of 10,000. The 1984 row covers the night "+ immediate aftermath".
- **Slow-violence total** (tax. 403–417):
  - The rows sum to 22.0–26.25M, as printed.
  - The 2024 timeline rows for the same events give a mid of 26.25M (low 18.3M, high 33.9M).
  - "A WWII every 3–3.5 years" recomputes to 2.95–3.52.
  - "Nuclear fallout (ongoing): unquantified" (line 415) does not match the timeline, which holds 60K/yr flat from 1965 to 2024. **warn**
- **Polyline lengths** (notes vs drawn extent; 2-point chords understate curved routes):

  | event | stated | drawn | ratio | level |
  |---|---|---|---|---|
  | `panama-canal` | 82 km | 22 km | ×3.7 | warn |
  | `karakoram-highway` | 1,300 km | 296 km | ×4.4 | warn |
  | `us-transcontinental-railroad` | 1,770 km | 842 km | ×2.1 | warn |
  | `suez-canal` | — | — | ×1.30 | info |
  | `burma-siam-railway` | — | — | ×1.20 | info |
  | `cancer-alley` | 85 miles | 121 km | ×1.13 | info |
  | `white-sea-baltic-canal` | 227 km | 238 km | ×0.95 | info |

  For the three warns, the endpoints do not span the route the notes describe.

## Check 3 — totals and claims

### Era table (timeline lines 356–372) vs rows

The schema (line 120) and the timeline (line 352) say the parser warns when these values differ from the computed ones by more than 10%. `src/data/parse.ts` computes no era totals, so that warning never fires. The table below applies the 10% rule.

| era | printed | A mid (low–high) | C | within ±10%? |
|---|---|---|---|---|
| 1500 | 100K–500K | 402K (201K–805K) | 102K | yes |
| 1600 | 200K–500K | **765K** (437K–1.10M) | 248K | no |
| 1700 | 300K–1M | 290K | 155K | yes (A) |
| 1800 | 500K–2M | **275K** | 481K (345K of it the aggregator) | no |
| 1850 | 1–3M | 1.91M | 1.88M | yes |
| 1900 | 2–5M | 2.41M | 2.52M | yes |
| 1920 | 3–6M | 4.71M | 4.49M | yes |
| 1940 | 12–15M | 15.21M | 14.53M | yes |
| 1950 | 5–8M | 6.17M | 5.74M | yes |
| 1960 | 8–12M | **22.65M** | 21.98M | no: the GLF row alone is 15.3M |
| 1970 | 8–12M | 9.15M | 8.43M | yes |
| 1980 | 12–16M | **10.13M** (7.82–14.73M) | 9.84M | no |
| 1990 | 18–24M | **15.94M** (13.2–21.6M) | 16.96M | no |
| 2000 | 25–35M | **21.72M** (16.9–29.3M) | 21.91M | no |
| 2010 | 30–40M | **23.32M** (17.0–31.3M) | 24.23M | no |
| 2019 | 36–48M | **27.70M** (19.1–35.2M) | 28.30M | no |
| 2024 | 36–48M+ | **27.87M** (19.6–36.1M) | 28.45M | no |

Notes on the table:
- The timeline has no per-category totals rows, so the "dominant category" column cannot be checked mechanically. The tool prints the top three categories per era for comparison.
- In every era from 1970 on, slow-violence is the largest category by a wide margin.

### Claims

- **README line 22, "roughly 36 to 48 million such deaths per year presently":** the 2024 rows give a mid of 27.87M (low 19.57M, high 36.14M). The rows' high (36.1M) only just reaches the bottom of the claimed band; their mid is 8M below it. Treating `present` as 2026 does not change this: the rows hold flat after 2024.
- **Timeline note 5 (line 382) and README, "by ~1980 the chronic toll … permanently exceeded the average annual toll of WWII (~12M/yr)":**
  - WWII average: taxonomy mid 77.5M ÷ 7 = 11.07M/yr, or timeline rows 80M ÷ 7 = 11.43M/yr. The note says "~12M".
  - The note's chronic set in 1980 (tobacco, air, alcohol, lead, WASH, cars; "occupational" has no event): 3.00M + 3.33M + 1.75M + 0.97M + **0** + 0.60M = **9.65M**.
  - Under the renderer's rule, the set first stays at or above 12M from **1990**, and at or above 11.07M from **1988**.
  - The claim holds only if `wash-global`'s 1900 and 1950 rows are counted despite its 1990 start. Then 1980 = 13.65M, and the set stays above 12M from 1955.
  - So the claim depends on rows the renderer ignores.
- **Timeline note 4 (line 381), "by 2000 the baseline chronic toll exceeds any war year except the worst of WWII":** slow-violence + automobiles in 2000 = 20.11M. The worst war year in the rows is WWII 1943 at 18.0M. The rows say the 2000 baseline exceeds that year as well.
- **`present` year:** the schema (line 26) normalizes `present` to the current calendar year (2026), while `emission.ts` uses 2024. Each year past 2024 adds about 27.9M of held-flat timeline deaths to the open-ended events. The tool uses 2024; `--present 2026` shows the other reading.
- **Doc-vs-code:**
  - The taxonomy (line 142) says the density tables are computed "by the parser at build time". The parser does not compute them.
  - The era-table 10% warning is not implemented (above).
  - The aggregator deduplication is not implemented (check 4).

## Check 4 — overlap and double counting

**Method.** A pair is a candidate if any of these holds:
- (a) one event's notes name the other's id;
- (b) the pair is on a reviewer list of shared mechanisms, each entry with its reason (in `MECHANISM_PAIRS` in the tool);
- (c) the two extents meet and the years overlap;
- (d) the two events have identical extents.

**Bound.** For each pair, the bound is the smaller of the two events' rendered deaths inside the shared years. It is an upper limit on what could be counted twice, not a finding that anything is.

**warn** means the corpus itself states the link, or both tolls are population mortality (war, famine, taxation, enclosure, sanctions, extraction) on footprints that share at least 50%.

**Context.** The ring and the cumulative figure sum every counted event: **1.82B**. Nothing is deduplicated.

### Stated in the corpus (largest bounds first)

| pair | shared years | bound | basis |
|---|---|---|---|
| `total-british-india-famines` ⊃ 5 named famines | 1770–1943 | **36.95M** (the 5 rows' mids) | The aggregator's notes name them and say "the parser deduplicates against the discrete famine rows". `parse.ts` and `ring.ts` do not. Ring total for aggregator + parts: 96.95M |
| `air-pollution-global` × `automobiles-collisions` | 1900–2024 | 80M | §17 says the tailpipe channel is cross-referenced, not counted in the car row. Kept for the methodology note |
| `alcohol-global` × `automobiles-collisions` | 1900–2024 | 80M (bound); the stated channel is "156K/yr … traffic alone" | Drink-driving deaths in both |
| `second-sino-japanese-war` × `wwii` | 1939–1945 | 22.46M | Its notes: "often folded into WWII statistics" |
| `atlantic-slave-trade` × `potosi-silver-mines` | 1545–1825 | 8.0M | Labour deaths of enslaved Africans in both |
| `indigenous-americas-collapse` × `potosi-silver-mines` | 1545–1825 | 8.0M | Mita labour |
| `nazi-hunger-plan` × `wwii` | 1941–1944 | 7.0M | WWII notes list the Hunger Plan |
| `imf-sap-global` × `world-bank-sap-ssa` | 1990–2005 | 3.43M | "Twin tombstones"; SSA inside global |
| `atlantic-slave-trade` × `brazilian-sugar-plantations` | 1550–1888 | 3.0M | Slave-trade notes count "seasoning, labour" |
| `russian-civil-war` × `russian-famine-1921` | 1921–1922 | 2.96M | Notes cross-reference; timeline 1921 row: "Compounded by Russian Famine" |
| `armenian-genocide-1915` × `wwi` | 1915–1918 | 0.80M | WWI notes: "Armenian genocide ~1.5M during this period (separate row recommended Phase 2)". The row now exists |
| `agent-orange` × `vietnam-war` | 1961–1971 | 0.40M | Notes cross-reference |
| `wash-global` × `yemen-war` | 2014–2024 | 0.38M | Cholera |
| **`yemen-blockade` × `yemen-war`** | 2015–2024 | **0.37M** | Identical figures, sources and extent. The timeline says the blockade is "folded into yemen-war". Both are counted |
| `seed-patents-india` × `suicide-global` | 1995–2018 | 0.30M | Farmer suicides |
| `burma-siam-railway` × `wwii` | 1942–1943 | 0.10M | |
| `air-pollution-global` × heat rows | — | 70K (2003), 61K (2022), 12.8K (prison), 2.5K (India 2015), 1.5K (unhoused), 750 (outdoor) | §14: "Chronic climate-attributable thermic mortality is folded into air-pollution-global", yet the heat events keep their own counted rows |
| `greek-austerity` × `suicide-global` / `imf-sap-global` | 2010–2018 | 60K / 54K | |
| `us-healthcare-structural` × `opioid-overdose-us` / `iatrogenic-us` | | 33K / 30K | |
| `housing-financialization` × `uk-austerity` / `unhoused-heat-cold-us` | | 4.3K / 1.5K | |
| `flint-water-crisis` × `lead-global` | 2014–2019 | 90 | |
| `neom-huwaitat-displacement` × `neom-vision-2030` | 2020–2024 | 5 | Identical extent; different victims per the notes |

### Geometry and time only (coarse lon/lat boxes)

| pair | shared years | bound | footprint shared |
|---|---|---|---|
| `atlantic-slave-trade` × `indigenous-americas-collapse` | 1500–1888 | 17.5M | 61% |
| `chinese-civil-war` × `second-sino-japanese-war` | 1937–1945 | 3.52M | 100%, same gps 32,110 |
| `bengal-famine-1943` × `wwii` | 1943–1944 | 3.0M | 100% |
| `brazilian-sugar-plantations` × `indigenous-americas-collapse` | | 3.0M | |
| `chinese-civil-war` × `wwii` | | 2.86M | |
| `total-british-india-famines` × `wwii` | 1939–1943 | 1.72M | |
| `bengal-famine-1943` × `chinese-civil-war` | | 0.87M | The civil-war box (18–45°N, 75–135°E) covers Bengal |
| `chinese-civil-war` × `korean-war` | 1950 | 0.34M | |
| `australian-aboriginal-dispossession` × `wwii` | | 22K | |
| `iraq-war-2003` × `syrian-civil-war` | 2011 | 9.4K | |

Lower-ranked (info), in categories that are not population mortality or with small shared footprints:
- `russian-civil-war` × `wwi` (2.24M, 13%)
- `armenian-genocide` × `russian-civil-war` (0.84M, 20%)
- `armenian-genocide` × `persian-famine-1917` (0.42M, 12%)
- `indigenous-americas-collapse` × each North American construction or disaster event

### Uncounted pairs (no numeric double count today)

- `pfas-global` ⊃ `pfas-c8-parkersburg`: "Sub-event of"
- `gaza-blockade` × `gaza-war-2023`
- `du-munitions` × `iraq-war-2003` / `syrian-civil-war`
- `wash-global` × `water-privatization`
- `air-pollution-global` × `cancer-alley`
- `insulin-pricing-us` × `us-healthcare-structural`

These become live the moment either side gets a count.

### Identical extents (the five from M1.4)

| pair | shared years | bound |
|---|---|---|
| `neom-vision-2030` = `neom-huwaitat-displacement` | 2020–2024 | 5 |
| `congo-free-state` = `second-congo-war` | none | 0 |
| `gaza-blockade` = `gaza-war-2023` | 2023–2024 | — (blockade uncounted) |
| `yemen-blockade` = `yemen-war` | 2015–2024 | 377K |
| `european-heat-2003` = `european-heat-2022` | none | 0 |

## Check 5 — geography

- **Winding:** all 51 of 51 polygons are listed clockwise. The schema (line 94) says CCW. `extents.ts` draws them reversed. **warn**
- **Polylines:**
  - `us-transcontinental-railroad` gps is 108 km from the midpoint, and `cancer-alley` 51 km.
  - `atlantic-slave-trade` has 4 vertices drawn as one path: Gold Coast → Loango → Caribbean → Brazil. Its gps is 247 km off that path.
  - Stated length vs drawn length: see check 2.
- **Polygon gps vs vertex mean** (the schema calls gps "the centroid"). Largest offsets:

  | event | offset |
  |---|---|
  | `wwii` | 5,601 km (the notes explain a Mediterranean centroid; the box is 200° wide) |
  | `indigenous-americas-collapse` | 1,835 km |
  | `russian-civil-war` | 1,459 km |
  | `mongol-conquests` | 663 km (the notes say "centroid at Mongolia core") |
  | `congo-free-state` | 591 km |
  | `wwi` | 556 km |
  | `zulu-natives-land-act` | 539 km |
  | `chinese-civil-war` | 476 km |

  No gps lies outside its own polygon.
- **`location_kind`:** `uk-austerity-2010-2019` (tax. 208) is `discrete` at 51.5009,-0.1267. Its notes say "Primary at HM Treasury", which D-012 calls a `pseudomurderer` placement. The same point is `housing-financialization`'s `state:UK Treasury` accomplice. **warn**
- **Shared primaries:**
  - 18 primaries sit at the US Capitol (38.8899,-77.0091). D-012 says this clustering is intended.
  - 3 sit at 38.899,-77.042 (`water-privatization`, `imf-sap-global`, `national-debt-servicing`).
  - 2 sit at 38.899,-77.0445 (`world-bank-sap-ssa`, `wash-global`), 216 m from the previous three.
  - 7 non-Capitol pairs share a gps: neom, holodomor/russia-ukraine, gaza, yemen, du/iraq-war, penal-tb/asbestos at Moscow, the two European heat waves, and chinese-civil/sino-japanese.
- **Accomplices:**
  - All are in range. None is duplicated within an event.
  - None of the 180 names appears at two coordinates.
  - Six sit exactly on their primary: NEOM Company (×2), Supreme Committee (Qatar), Six Companies (Hoover), Chisso (Minamata), and Palace of Westminster for `uk-austerity` (204 m).
  - Several coordinates carry different names. Some are one institution named several ways, which affects legend text: "UK Westminster" / "Palace of Westminster"; "Dow" / "Dow Chemical"; "Rwanda Parliament" / "Rwandan Parliament (historical…)"; "Republic of China" / "…Legislative Yuan"; six variants of "Russian State Duma (…)". Others are different companies on one city centroid: Houston 29.7604,-95.3698 holds Union Carbide, Halliburton and LyondellBasell; London 51.5074,-0.1278 holds Royal African Company, Serco and Diageo.
  - Whole-degree coordinates: NEOM Company at 28,35.

## Check 6 — sources

- Every event has at least one handle, and all 169 distinct handles are kebab-case. Handles stay unresolved until `BODYCOUNT-sources.md` exists (Phase 2).
- 40 handles carry no year, for example `pca`, `guardian`, `icjb`, `acled`, `sohr`, `un-monitoring` and `ippnw`.
- Reuse:
  - `davis-2001` is used by 4 events. `great-famine-india-1876` and `indian-famine-1896` cite only it.
  - `yemen-war` and `yemen-blockade` have the identical list `un-2021, acled`.
  - `bilott-2019` is shared by the two PFAS rows.
- Single source behind a wide range: `chernobyl-1986` (`unscear-2008`, 4K–93K), `mongol-conquests`, `nazi-hunger-plan`, `congo-free-state`, `russia-ukraine-war`, and 5 others (info).

## Check 7 — accomplices

- Kinds are all valid: state 168, corp 103, harm 13. No event in the corpus uses the `forced-labour` category.
- **No accomplices at all:** `imf-sap-global`, `world-bank-sap-ssa`, `suicide-global`, `wash-global`. D-011 says "no UI mode in which a primary tombstone is shown without its accomplices".
- **Pseudomurderer rows without a `corp:` entry** (D-012 says accomplices carry the corporate executors): `iraq-sanctions-1990-2003`, `greek-austerity-2010-2018`, `russian-penal-tb`, `xinjiang-camps`, `nuclear-fallout-global`.
- **Pseudomurderer rows without a `harm:` site:** 22. D-012 makes a harm site optional.
- **State-violence categories with no `corp:` partner:** 43 events, most wars and famines (D-011: the "corporate partner-in-crime … rendered"). Listed in the tool output. Info only.
- **Schema examples are stale against the rows:**
  - `tobacco-global` is quoted as "primary at Philip Morris International, Lausanne" with `state:US FDA` and `state:CN State Tobacco Monopoly`. The row is at the US Capitol, and the tobacco monopoly is a `corp:`.
  - `alcohol-global` is quoted as "primary at US Treasury (TTB)". The row's gps is the US Capitol point.

---

## Editorial decisions the user must make

1. **Which total governs when timeline and taxonomy disagree?** The schema says the taxonomy mid; the witness scales to it. The timeline doc says the rows sum to the mid. Choose one of: fix the rows, fix the mids, or change the rule (for example, "rows are shape only"). This affects the 23 events in check 2 that are outside ±20%, starting with:
   - `indigenous-americas-collapse` (tax. 181; timeline 38–42): 216M vs 54M
   - `bhopal-1984` (tax. 101; timeline 242–245): 47,850 vs 20,000
   - `opioid-overdose-us` (tax. 382; timeline 266–267, 319, 343): 1.83M vs 800K
   - `pesticides-global` (tax. 378; timeline 320, 346)
   - `armenian-genocide-1915` (tax. 335; timeline 136–138)
   - `iatrogenic-us` (tax. 383; timeline 281)
   - `chernobyl-1986` (tax. 102; timeline 246–248)
   - `yemen-war` (tax. 332; timeline 304–306)
   - `qing-conquest-of-ming` (tax. 322; timeline 51–54)
   - `nuclear-fallout-global` (tax. 386; timeline 199–201)
   - `tobacco-global` (tax. 374)
   - `lead-global` (tax. 376)
2. **Is "held flat after the last marker" right for long tails?** `indigenous-americas-collapse` (last marker 1700), `australian-aboriginal-dispossession` (1830), `nuclear-fallout-global` (1965), `atlantic-slave-trade` (1830 → 1888) and `iatrogenic-us` (2000) are carried forward for decades at their last marker. Choose between closing markers (for example, a final-year row) and a different extrapolation rule.
3. **Bhopal's ongoing rate.** Taxonomy line 101 says "~1 death/day" (≈365/yr). Timeline line 244 says 800 with the note "(~1/day)", and line 245 says 500. Choose which figure stands, then make the row and the notes agree (this is witness Q5).
4. **`wash-global` window** (tax. 385, start 1990; timeline 129 and 206 for 1900 and 1950). Either move start back, so the rows count and the "~1980" claim holds, or drop or relabel the rows, so the claim needs rewording.
5. **The "36–48M per year presently" claim** (README line 22; timeline era rows 371–372). The rows give 27.9M (low 19.6M, high 36.1M). Either the claim changes, or rows are missing (no row exists for occupational deaths, HIV or the reserved categories the era text names).
6. **The "~1980 permanently exceeded WWII" claim** (timeline note 5, line 382; README line 22). Under the renderer's rule it holds from 1988 or 1990, depending on the WWII average (11.07M from the taxonomy, 11.43M from the rows, ~12M as printed). It holds from ~1955 only if `wash-global`'s out-of-window rows count. Choose the wording or the data.
7. **Timeline note 4** (line 381). The rows put the 2000 chronic baseline (20.1M) above WWII's worst row year (1943: 18.0M), not below it.
8. **Era table rows 1600, 1800 and 1960–2024** (timeline 357, 359, 365–372) disagree with the per-year rows by more than the documented 10%. Choose: recompute the printed values from the rows, or mark the table as independent estimates. Also decide whether the parser should emit the promised warning (schema line 120).
9. **Aggregator double count.** `total-british-india-famines` (tax. 93, 60M) and its five named rows (tax. 89–92 and 81; 36.95M) are both summed into the ring: 96.95M. The row's note says the parser deduplicates; it does not. Choose one of: deduplicate in code, make the aggregator a remainder ("other famines", 60M − 36.95M), or drop it from totals.
10. **`yemen-blockade` vs `yemen-war`** (tax. 196 and 332; timeline 307). Identical counts and sources, and the timeline says the blockade's deaths are folded into the war. Choose: make the blockade uncounted (D-020 quiver), give it a split share, or keep both and disclose the overlap.
11. **Methodology double-counting rule** (journalism-a11y item 5, ring Q8). Choose how the ring and the cumulative figure treat contained or overlapping events:
    - `wwii` (tax. 317) vs `second-sino-japanese-war` (321), `nazi-hunger-plan` (80), `bengal-famine-1943` (81) and `burma-siam-railway` (46)
    - `wwi` (320) vs `armenian-genocide-1915` (335)
    - `russian-civil-war` (323) vs `russian-famine-1921` (75)
    - `vietnam-war` (327) vs `agent-orange` (251)
    - `chinese-civil-war` (324) vs `second-sino-japanese-war` (321)
    - `imf-sap-global` (281) vs `world-bank-sap-ssa` (282)
    - `suicide-global` (384) vs `seed-patents-india` (223) and `greek-austerity` (209)
    - `atlantic-slave-trade` (63) vs `brazilian-sugar-plantations` (65) and `potosi-silver-mines` (64)
    - `indigenous-americas-collapse` (181) vs `potosi-silver-mines` (64)
    - `alcohol-global` (377) and `air-pollution-global` (375) vs `automobiles-collisions` (429)
    - `lead-global` (376) vs `flint-water-crisis` (252)
    - `pfas-global` (380) vs `pfas-c8-parkersburg` (255)

    The options are: a note only, a "contained in" field that the ring skips, or a rule in the allocation.
12. **Climate-thermic consolidation** (tax. §14, line 289). The text says climate-attributable heat deaths are folded into `air-pollution-global`. Yet `european-heat-2003` (294), `european-heat-2022` (296), `indian-heat-2015` (295), `outdoor-worker-heat-us` (293), `unhoused-heat-cold-us` (297) and `us-prison-heat-deaths` (267) carry their own counts. Choose whether the fold is real (and then disclosed as overlap) or the sentence changes.
13. **`unhoused-heat-cold-us`** (tax. 297). The notes say ~700 hypothermia deaths/yr; the mid is 1,500 for 2000–present (×11.7 apart).
14. **`us-prison-heat-deaths`** (tax. 267). Mid 12,836 is a 2001–2019 figure on a 2001–present window. Choose: end 2019, or extend the figure.
15. **`opioid-overdose-us` scope** (tax. 382; timeline 319; slow-violence table "Opioid overdose (global): 109K"). Is the event US or global? The 2019 row uses the figure the notes call global.
16. **`automobiles-collisions` start** (tax. 429). The notes give a cumulative total "since 1886"; start is 1900.
17. **`pesticides-global` scope** (tax. 378). Does mid 2M (high 10M) include chronic deaths the notes call unquantified? The rows are acute only (11K/yr).
18. **Nuclear fallout in the slow-violence table** (tax. 415, "unquantified") vs the row's 2.4M mid and the timeline's 60K/yr held to 2024.
19. **Hawks Nest in the deaths/km table** (tax. 123) uses the low (764) while every other row uses the mid (1,500 here).
20. **Polygon winding** (all 51 polygons). Choose: reverse the vertex lists to CCW, or change the schema (line 94) to "either winding; the renderer normalizes".
21. **Polyline extents that do not span their stated routes:**
    - `panama-canal` (tax. 42): 82 km stated vs 22 km drawn
    - `karakoram-highway` (47): 1,300 vs 296 km
    - `us-transcontinental-railroad` (49): 1,770 vs 842 km; its gps is also 108 km off the midpoint
    - `cancer-alley` (250): gps 51 km off the midpoint
    - `atlantic-slave-trade` (63): 4-vertex single path. Is it one route or two origins and two destinations?
22. **`uk-austerity-2010-2019` location_kind** (tax. 208). It is `discrete`, but its primary is HM Treasury (a D-012 `pseudomurderer` placement).
23. **`present`** (schema line 26 says the current year; `emission.ts` uses 2024). Choose one. With chronic rows held flat, each extra year adds about 28M to open-ended events.
24. **Accomplice gaps.**
    - No accomplices at all: `imf-sap-global` (281), `world-bank-sap-ssa` (282), `suicide-global` (384), `wash-global` (385).
    - Pseudomurderer rows with no `corp:` (D-012): `iraq-sanctions` (194), `greek-austerity` (209), `russian-penal-tb` (269), `xinjiang-camps` (270), `nuclear-fallout-global` (386).
    - Accomplices placed on the primary: NEOM ×2 (44, 184), Qatar (51), Hoover (53), Minamata (253).
25. **Accomplice naming.** Settle one display name per institution: Westminster, Dow, the Rwanda parliament, ROC, the Duma variants. Decide whether distinct companies may share a city-centroid coordinate (Houston, London).
26. **Schema examples** (schema lines 50–51). `tobacco-global` and `alcohol-global` no longer match their rows after D-012. Refresh them, or mark them as historical.
27. **Identical counts.** Confirm that `potosi-silver-mines` = `thirty-years-war`, `taiping-rebellion` = `qing-conquest-of-ming` = `suicide-global`, and `tobacco-global` = `alcohol-global` are independent round figures, not copy-paste.
28. **`neom-vision-2030`** (tax. 44): mid equals low (21,000). Confirm this is intended; the timeline sums to 24,400.
