# BODYCOUNT
## Taxonomy of Pseudomurder

*BODYCOUNT — Compiled April 2026 for XRMAX thesis track / Sheridan MAGIE.*

*This document is the canonical schema (per `tasks/decisions.md` D-008). Every event row matches the 15-column shape defined in `BODYCOUNT-schema.md`. Primary tombstone placement for distance-distributed chronic causes follows the state-legislative doctrine (D-012, extending D-011): legislature most culpable as primary; corporate executor rendered as visible-branded `corp:` accomplice; harm site rendered as `harm:` accomplice when load-bearing. Geographically-concentrated harms (wars, polygon famines, point-located industrial disasters) keep harm-site primaries with state-legislative accomplices in the `accomplices` column.*

*Schema columns: `id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes`. `—` for empty. The narrative voice of the project lives in the `notes` column.*

---

## TAXONOMY

Events grouped by **mechanism of death**:

1. **CONSTRUCTION** — bodies broken building things
2. **EXTRACTION** — bodies consumed producing commodities
3. **FAMINE (policy-driven)** — bodies starved by design or neglect
4. **TAXATION / CONFISCATION** — bodies starved by revenue extraction
5. **INDUSTRIAL DISASTER** — bodies poisoned by negligence
6. **FORCED LABOUR / SLAVERY** — bodies as expendable energy
7. **ENCLOSURE / DISPOSSESSION** — bodies displaced from subsistence
8. **SANCTIONS / EMBARGO** — bodies starved by withheld access
9. **AUSTERITY / WELFARE WITHDRAWAL** — bodies allowed to die by domestic policy
10. **PRICE AS WEAPON** — bodies priced out of essential goods
11. **ENVIRONMENTAL SACRIFICE ZONES** — bodies absorbed as industrial cost
12. **CARCERAL PSEUDOMURDER** — bodies confined and not sustained
13. **DEBT / STRUCTURAL ADJUSTMENT** — bodies traded for sovereign solvency
14. **THERMIC** — bodies killed by heat or cold the powerful could mitigate
15. **WAR** — bodies as the explicit instrument and remainder
16. **SLOW VIOLENCE / CHRONIC TOXICITY** — bodies dispersed across time and silence
17. **AUTOMOBILES** — bodies as the cost of the car-centred world

Many events span multiple categories. Listed by primary mechanism. State-legislative permitting is recorded in `accomplices` regardless of primary placement.

---

## 1. CONSTRUCTION

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `panama-canal` | **Panama Canal** | construction | polyline | 9.0150,-79.6050 | 9.0810,-79.6800;8.9500,-79.5300 | 1880 | 1914 | 25000 | 30609 | 35000 | construction | state:Élysée Palace@48.8704,2.3171; state:US Capitol@38.8899,-77.0091; corp:Compagnie Universelle (historical)@48.8704,2.3171 | mccullough-1977, pca | French phase ~25,000 (yellow fever, malaria). US phase 5,609. 408.12 deaths/1000 workers. Mostly Caribbean and local labour. 82 km of cut. |
| `suez-canal` | **Suez Canal** | construction | polyline | 30.6100,32.4400 | 31.2700,32.3100;29.9500,32.5700 | 1859 | 1869 | 100000 | 120000 | 150000 | construction | state:Ottoman Sublime Porte (historical)@41.0098,28.9803; state:Élysée Palace@48.8704,2.3171; corp:Compagnie Universelle de Suez (historical)@30.0444,31.2336 | wilson-1939 | Forced Egyptian corvée labour. Lung disease, dysentery, smallpox, TB. ~80 deaths/1000 workers. 193 km. |
| `neom-vision-2030` | **NEOM / Vision 2030** | construction | polygon | 28.0000,35.0000 | 28.5000,34.5000;28.5000,35.5000;27.5000,35.5000;27.5000,34.5000 | 2017 | present | 21000 | 21000 | 100000 | construction | state:Saudi Shura Council@24.6863,46.7140; corp:NEOM Company@28.0000,35.0000; corp:Bechtel@37.7884,-122.3996 | itv-kingdom-uncovered-2024, fairsquare-2024, guardian | Indian, Bangladeshi, Nepali migrant workers. ITV documentary 2024 reports 21,000 deaths; 100,000+ "disappeared." Saudi government disputes. |
| `white-sea-baltic-canal` | **White Sea–Baltic Canal** | construction | polyline | 62.7650,34.5800 | 63.8300,34.8000;61.7000,34.3600 | 1931 | 1933 | 12000 | 18500 | 25000 | construction | state:Russian State Duma (historical: USSR Politburo)@55.7558,37.6173 | gulag-archives, applebaum-2003 | Gulag forced labour. Official 12,000; unofficial up to 10× higher. 227 km. |
| `burma-siam-railway` | **Burma–Siam Railway ("Death Railway")** | construction | polyline | 15.2750,98.5750 | 14.0200,99.5300;16.5300,97.6200 | 1942 | 1943 | 90000 | 102000 | 120000 | construction | state:Imperial Japanese Diet (historical)@35.6760,139.7449 | rohwer-2007 | 12,000 Allied POWs + 90,000+ Asian civilians. 415 km. "One man per sleeper." |
| `karakoram-highway` | **Karakoram Highway** | construction | polyline | 38.1600,75.7050 | 36.8500,75.4200;39.4700,75.9900 | 1959 | 1978 | 1000 | 1010 | 1500 | construction | state:Pakistan National Assembly@33.7295,73.0907; state:NPC, Beijing@39.9050,116.3914 | kreutzmann-1991 | 810 Pakistani + 200 Chinese. Falls, landslides. 1,300 km. Highest paved international road. |
| `hawks-nest-tunnel` | **Hawks Nest Tunnel** | construction | discrete | 38.1300,-80.8500 | — | 1930 | 1931 | 764 | 1500 | 2000 | construction | state:US Capitol@38.8899,-77.0091; state:WV State Capitol@38.3367,-81.6125; corp:Union Carbide (historical)@29.7604,-95.3698 | cherniack-1986 | Silicosis. Workers told to mine pure silica without masks. Disproportionately Black workforce. 152.8 deaths/1000 workers. |
| `us-transcontinental-railroad` | **US Transcontinental Railroad** | construction | polyline | 40.0000,-115.5000 | 40.7700,-111.9000;38.9900,-121.5000 | 1863 | 1869 | 1000 | 1200 | 2000 | construction | state:US Capitol@38.8899,-77.0091; corp:Central Pacific Railroad (historical)@38.5816,-121.4944; corp:Union Pacific Railroad@41.2565,-95.9345 | chang-2019, stanford-chinese-railroad-workers-project | Mostly Chinese workers. 1,770 km. Central Pacific & Union Pacific. ~80 deaths/1000 workers. |
| `cpr-bc-section` | **Canadian Pacific Railway (BC section)** | construction | polyline | 50.1900,-119.8100 | 49.3800,-121.4300;50.9900,-118.1900 | 1881 | 1885 | 600 | 2000 | 4000 | construction | state:Parliament of Canada@45.4250,-75.7000; corp:Canadian Pacific Railway@45.5017,-73.5673 | bc-archives, cphr | 17,000 Chinese workers. Paid $1/day; white workers $1.50–$2.50. No Chinese in "Last Spike" photo. ~4 deaths/mile. |
| `qatar-world-cup` | **Qatar World Cup infrastructure** | construction | polygon | 25.3100,51.4400 | 25.8000,50.7000;25.8000,52.0000;24.5000,52.0000;24.5000,50.7000 | 2010 | 2022 | 6500 | 6750 | 15000 | construction | state:Qatar Shura Council@25.2960,51.5310; corp:Supreme Committee for Delivery and Legacy@25.3100,51.4400; corp:FIFA@47.3819,8.5742 | guardian-2021, amnesty-2022 | Migrant workers from South Asia. Guardian reporting; Qatar disputes. |
| `aswan-dam` | **Aswan High Dam** | construction | discrete | 24.0300,32.8800 | — | 1960 | 1970 | 400 | 500 | 600 | construction | state:Egyptian House of Representatives@30.0444,31.2336 | collins-2002 | 100,000 people relocated. Archaeological sites lost. |
| `hoover-dam` | **Hoover Dam** | construction | discrete | 36.0200,-114.7400 | — | 1931 | 1936 | 96 | 104 | 112 | construction | state:US Capitol@38.8899,-77.0091; corp:Six Companies (historical)@36.0200,-114.7400 | hiltzik-2010 | Carbon monoxide in tunnels. Lawsuits for silicosis. |
| `brooklyn-bridge` | **Brooklyn Bridge** | construction | discrete | 40.7060,-73.9970 | — | 1869 | 1883 | 27 | 28 | 30 | construction | state:US Capitol@38.8899,-77.0091; state:NYC Hall@40.7128,-74.0060 | mccullough-great-bridge | Caisson disease (the bends). ~50/1000 workers. |

---

## 2. EXTRACTION (rubber, minerals, commodities)

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `congo-free-state` | **Congo Free State (Leopold II)** | extraction | polygon | 0.0000,25.0000 | 5.0000,12.0000;5.0000,31.0000;-13.0000,31.0000;-13.0000,12.0000 | 1885 | 1908 | 5000000 | 10000000 | 15000000 | extraction | state:Royal Palace of Brussels@50.8419,4.3623; state:Belgian Federal Parliament@50.8467,4.3650 | hochschild-1998 | Forced rubber/ivory labour, mutilation, famine, disease. Hands severed as quota proof. Population decline 1–15M (debated). Not legally "genocide" — democide. Birth rate collapse. |
| `atlantic-slave-trade` | **Atlantic Slave Trade (Maafa)** | extraction | polyline | 9.0000,-30.0000 | 5.0000,-3.0000;-5.0000,12.0000;15.0000,-75.0000;-25.0000,-43.0000 | 1500 | 1888 | 12000000 | 17500000 | 20000000 | extraction | state:UK Westminster@51.4995,-0.1248; state:Portuguese Assembly da República@38.6929,-9.1568; state:French National Assembly@48.8625,2.3186; state:US Capitol@38.8899,-77.0091; state:Spanish Cortes@40.4163,-3.6964; corp:Royal African Company (historical)@51.5074,-0.1278; corp:Companhia Geral do Grão-Pará e Maranhão (historical)@-1.4554,-48.5024 | rediker-2007, slave-voyages-database | 12.5M transported on ~36,000 voyages. Deaths in capture, transit, seasoning, labour. Multi-continental polyline traces middle-passage corridor; centroid is mid-Atlantic. Ongoing epigenetic and structural consequences. |
| `potosi-silver-mines` | **Potosí Silver Mines** | extraction | discrete | -19.5900,-65.7500 | — | 1545 | 1825 | 5000000 | 8000000 | 12000000 | extraction | state:Spanish Cortes (historical: Spanish Crown)@40.4163,-3.6964 | bakewell-1984, galeano-1971 | Mercury poisoning, silicosis, collapse, forced *mita* labour. Indigenous and African slave labour. "The mountain that eats men." |
| `brazilian-sugar-plantations` | **Brazilian Sugar Plantations** | extraction | polygon | -8.0000,-35.0000 | -5.0000,-39.0000;-5.0000,-32.0000;-12.0000,-32.0000;-12.0000,-39.0000 | 1550 | 1888 | 1000000 | 3000000 | 5000000 | extraction | state:Portuguese Assembly da República@38.6929,-9.1568; state:Brazilian National Congress@-15.7997,-47.8645 | schwartz-1985 | Average enslaved lifespan on sugar plantation: 7 years. Death-rate exceeded birth-rate; constant import of new captives required. |

---

## 3. FAMINE (policy-driven / engineered)

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `great-leap-forward-famine` | **Great Leap Forward Famine** | famine-policy | polygon | 30.0000,108.0000 | 32.0000,105.0000;32.0000,118.0000;26.0000,118.0000;26.0000,105.0000 | 1959 | 1961 | 15000000 | 36000000 | 55000000 | famine-policy | state:NPC, Beijing@39.9050,116.3914; state:CCP Politburo (historical)@39.9050,116.3914 | dikotter-2010, yang-jisheng-tombstone | Anhui, Sichuan, Guizhou, Hunan worst hit. Collectivization, grain over-procurement, iron/steel diversion. Deadliest famine in history. "No democracy → no famine check" (Sen). |
| `holodomor` | **Holodomor** | famine-policy | polygon | 49.0000,32.0000 | 52.0000,22.0000;52.0000,40.0000;46.0000,40.0000;46.0000,22.0000 | 1932 | 1933 | 3500000 | 7000000 | 10000000 | famine-policy | state:Russian State Duma (historical: USSR Politburo)@55.7558,37.6173 | applebaum-red-famine, conquest-1986 | Crop confiscation, forced collectivization, export of grain. UN: 7–10M. Recognized as genocide by multiple states. |
| `russian-famine-1921` | **Russian Famine (1921–22)** | famine-policy | polygon | 54.0000,49.0000 | 56.0000,45.0000;56.0000,55.0000;50.0000,55.0000;50.0000,45.0000 | 1921 | 1922 | 4000000 | 5000000 | 6000000 | famine-policy | state:Russian State Duma (historical: Bolshevik Council)@55.7558,37.6173 | patenaude-2002 | Civil war, Bolshevik grain requisitioning, drought. Cannibalism documented. Volga region. |
| `north-korean-famine` | **North Korean Famine ("Arduous March")** | famine-policy | polygon | 40.0000,127.0000 | 43.0000,124.5000;43.0000,130.0000;38.0000,130.0000;38.0000,124.5000 | 1994 | 1998 | 2500000 | 2750000 | 3000000 | famine-policy | state:DPRK Supreme People's Assembly@39.0392,125.7625 | haggard-noland-2007 | Flooding + "Military First" policy diverting food. Foreign aid received but insufficient. Massive underreporting. |
| `irish-potato-famine` | **Irish Potato Famine** | famine-policy | polygon | 53.0000,-8.0000 | 55.4000,-10.5000;55.4000,-5.5000;51.4000,-5.5000;51.4000,-10.5000 | 1845 | 1853 | 1000000 | 1500000 | 2000000 | famine-policy | state:UK Westminster@51.4995,-0.1248 | kinealy-1995, woodham-smith-1962 | Potato blight + British export policies + land tenure. 25% population loss. British ships blocked food aid. 2M emigrated; mortality ongoing in coffin ships. |
| `persian-famine-1917` | **Persian Famine** | famine-policy | polygon | 32.4000,53.7000 | 39.0000,44.0000;39.0000,63.0000;25.0000,63.0000;25.0000,44.0000 | 1917 | 1919 | 1500000 | 2000000 | 3000000 | famine-policy | state:UK Westminster@51.4995,-0.1248; state:Russian State Duma (historical)@55.7558,37.6173 | majd-2003 | Drought + WWI occupation + food confiscation. Occupying forces confiscated food. War profiteering. |
| `ethiopian-famine-1888` | **Ethiopian Famine (Kifu Qan)** | famine-policy | polygon | 9.1000,40.5000 | 14.5000,35.0000;14.5000,46.0000;3.5000,46.0000;3.5000,35.0000 | 1888 | 1892 | 800000 | 1000000 | 1500000 | famine-policy | state:Italian Parliament (historical: Kingdom of Italy)@41.9009,12.4833 | pankhurst-1986 | Drought + civil unrest + rinderpest (introduced via Italian military cattle imports). Known as *kifu qan* ("evil days"). ~⅓ population. |
| `nazi-hunger-plan` | **Nazi Hunger Plan** | famine-policy | polygon | 52.0000,30.0000 | 56.0000,20.0000;56.0000,40.0000;47.0000,40.0000;47.0000,20.0000 | 1941 | 1944 | 4000000 | 7000000 | 12000000 | famine-policy | state:Reichstag (historical: NSDAP government)@52.5186,13.3762 | gerlach-1998 | Deliberate starvation of Soviet civilians to feed Wehrmacht. Plan partially executed. More deaths than all post-2000 famines combined. |
| `bengal-famine-1943` | **Bengal Famine (1943)** | famine-policy | polygon | 23.0000,89.0000 | 27.0000,86.0000;27.0000,93.0000;21.0000,93.0000;21.0000,86.0000 | 1943 | 1944 | 2100000 | 3000000 | 3800000 | famine-policy | state:UK Westminster@51.4995,-0.1248 | sen-1981, mukerjee-2010 | Wartime inflation, food diversion for military, denial policy. Churchill: blamed Indians for "breeding like rabbits." Sen: distribution failure, not production failure. |

---

## 4. TAXATION / COLONIAL CONFISCATION → FAMINE

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `bengal-famine-1770` | **Bengal Famine of 1770** | taxation | polygon | 24.0000,88.0000 | 27.0000,84.0000;27.0000,92.0000;21.0000,92.0000;21.0000,84.0000 | 1769 | 1770 | 7000000 | 10000000 | 13000000 | taxation | state:UK Westminster (historical: Court of Directors of EIC)@51.4995,-0.1248; corp:East India Company (historical)@51.5128,-0.0838 | hunter-1868, davis-2001 | EIC raised land revenue 30% post-Diwani. No tax relief during drought. Grain monopolies by Company officials. First famine under Company rule. Company profits *rose* in 1771. Weavers/spinners worst hit. ~⅓ of Bengal/Bihar population. |
| `great-famine-india-1876` | **Great Famine of 1876–78** | taxation | polygon | 15.0000,78.0000 | 20.0000,72.0000;20.0000,84.0000;9.0000,84.0000;9.0000,72.0000 | 1876 | 1878 | 5600000 | 7950000 | 10300000 | taxation | state:UK Westminster@51.4995,-0.1248 | davis-2001 | Lytton's laissez-faire + continued grain exports during drought. Mike Davis: "Late Victorian Holocausts." Census offset. Madras/Bombay/Deccan. |
| `indian-famine-1896` | **Indian Famine (1896–97)** | taxation | polygon | 23.0000,80.0000 | 32.0000,68.0000;32.0000,92.0000;9.0000,92.0000;9.0000,68.0000 | 1896 | 1897 | 4000000 | 5000000 | 8000000 | taxation | state:UK Westminster@51.4995,-0.1248 | davis-2001 | Drought + continued taxation + export policy. British India: 31 major famines in 190 years vs 17 in preceding 2,000. |
| `chalisa-famine-1783` | **Chalisa Famine** | taxation | polygon | 26.8000,80.9000 | 30.0000,75.0000;30.0000,87.0000;22.0000,87.0000;22.0000,75.0000 | 1782 | 1784 | 8000000 | 11000000 | 14000000 | taxation | state:UK Westminster (historical: Court of Directors of EIC)@51.4995,-0.1248; corp:East India Company (historical)@51.5128,-0.0838 | grove-2007 | El Niño drought + revenue extraction. Named after Vikram Samvat calendar year 1840. North India. |
| `total-british-india-famines` | **Total British-era India famines (aggregator)** | taxation | polygon | 22.0000,80.0000 | 35.0000,68.0000;35.0000,92.0000;6.0000,92.0000;6.0000,68.0000 | 1770 | 1943 | 50000000 | 60000000 | 100000000 | taxation | state:UK Westminster@51.4995,-0.1248; corp:East India Company (historical)@51.5128,-0.0838 | davis-2001, patnaik-2018 | Aggregator row across Bengal 1770, Chalisa 1783, Great Famine 1876, Indian Famine 1896, Bengal 1943, and ~26 other Crown-era famines. EIC tax burden double British domestic rate (Burke). 12 famines under EIC; accelerating under Crown. The parser deduplicates against the discrete famine rows when computing ring totals. |

---

## 5. INDUSTRIAL DISASTER

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `bhopal-1984` | **Bhopal** | industrial-disaster | discrete | 23.2800,77.4100 | — | 1984 | present | 15000 | 20000 | 25000 | industrial-disaster | state:Indian Parliament@28.6173,77.2080; state:Madhya Pradesh Vidhan Sabha@23.2599,77.4126; corp:Union Carbide (historical)@29.7604,-95.3698; corp:Dow Chemical@43.6155,-84.2472 | icjb, eckerman-2005 | Methyl isocyanate leak, 45 tons. $470M settlement. Site never fully remediated. 558,125 injuries. ~1 death/day still from exposure effects. |
| `chernobyl-1986` | **Chernobyl** | industrial-disaster | discrete | 51.3900,30.1000 | — | 1986 | present | 4000 | 50000 | 93000 | industrial-disaster | state:Russian State Duma (historical: USSR Politburo)@55.7558,37.6173; state:Ukrainian Verkhovna Rada@50.4480,30.5197 | unscear-2008 | Reactor explosion, radiation. 350,000 evacuated. Exclusion zone still active. Wide range reflects long-term cancer attribution disputes. |
| `banqiao-dam-1975` | **Banqiao Dam collapse** | industrial-disaster | discrete | 32.9500,114.0200 | — | 1975 | 1975 | 85000 | 171000 | 240000 | industrial-disaster | state:NPC, Beijing@39.9050,116.3914 | si-1998 | Typhoon Nina, dam failure cascade. 26,000 direct + 145,000 famine/disease. 62 dams failed. 11M displaced. Covered up for decades. Henan. |

---

## 6. KEY METRICS FOR VISCERALIZATION

For Recess 10 spatial rendering, each event needs:

- **Bodycount** (low/mid/high estimates — schema-locked in `low`, `mid`, `high`)
- **Spatial extent** (`location_kind` + `gps` + optional `extent`)
- **Duration** (`start`–`end`)
- **Bodies per km** or **bodies per km²** — derived
- **Bodies per day** — derived
- **Who died** — captured in `notes`
- **Who profited / who licensed** — captured in `accomplices`

### Spatial Density Rankings (bodies per linear km — derived analytical view)

| Event | Deaths | Length (km) | Deaths/km |
|---|---|---|---|
| Hawks Nest Tunnel | ~764 | 4.8 | ~159 |
| Panama Canal | ~30,609 | 82 | ~373 |
| CPR (BC section) | ~600–4,000 | 250 | 2.4–16 |
| Burma Railway | ~102,000 | 415 | ~246 |
| Suez Canal | ~120,000 | 193 | ~622 |
| Karakoram Highway | ~1,010 | 1,300 | ~0.78 |

### Temporal Density Rankings (bodies per day — derived analytical view)

| Event | Deaths | Duration (days) | Deaths/day |
|---|---|---|---|
| NEOM/Vision 2030 | ~21,000 | ~2,920 (8 yr) | ~7.2 |
| Bhopal (first night) | ~7,000 | 1 | ~7,000 |
| Great Leap Forward | ~36,000,000 | ~1,095 (3 yr) | ~32,877 |
| Bengal 1770 | ~10,000,000 | ~300 | ~33,333 |
| Suez Canal | ~120,000 | ~4,015 (11 yr) | ~30 |
| Panama Canal | ~30,609 | ~12,410 (34 yr) | ~2.5 |
| Burma Railway | ~102,000 | ~475 (16 mo) | ~215 |

These rankings are *derived* from the schema rows above; the parser computes them at build time, the values printed here are documentation snapshots and may drift between rebuilds. Single source of truth is the schema.

---

## PATTERN RECOGNITION

Every event shares a substrate: **disposable populations serving extractive power**.

The mechanism varies:
- **Direct violence** (Congo, slavery, war)
- **Structural violence** (taxation → famine, wage theft → death)
- **Negligence as policy** (Bhopal, Hawks Nest, Qatar)
- **Ideology as weapon** (Great Leap Forward, Holodomor, Hunger Plan)
- **Permission as policy** (tobacco, lead, opioids, climate)

The constant: **those who die never appear in the photograph**.

CPR Last Spike photo. No Chinese faces.
NEOM renders. No migrant workers.
Panama Canal completion ceremony. No Caribbean labourers.

Visceralization forces the viewer to stand *inside* the absent photograph — and to look up at the legislature whose seal is still visible above the door.

---

## SOURCES

Research compiled from: World Peace Foundation famine database, Our World in Data, Wikipedia (multiple articles on individual events), ITV *Kingdom Uncovered* (2024), Human Rights Watch, FairSquare, The Guardian, academic sources (Amartya Sen, Adam Hochschild, Mike Davis, Utsa Patnaik, Anne Applebaum, Dan Erikson), BC provincial archives, Stanford Chinese Railroad Workers Project, International Campaign for Justice in Bhopal, Britannica, Slave Voyages Database, and journalistic sources documented per row in `sources` column. A canonical citation index is a Phase 2 deliverable (`BODYCOUNT-sources.md`).

---

## 7. ENCLOSURE / DISPOSSESSION

The mode where death follows from removing people's access to subsistence — land, commons, livelihood — without directly killing them. State-legislative authorization is the through-line.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `english-enclosure` | **English Enclosure Movement** | enclosure | polygon | 52.5000,-1.5000 | 55.0000,-3.5000;55.0000,1.5000;50.0000,1.5000;50.0000,-3.5000 | 1400 | 1900 | — | — | — | enclosure | state:UK Westminster@51.4995,-0.1248 | thompson-1963, hammond-1911 | Parliamentary acts privatizing common land. Sheep replaced people. Thomas More: "Your sheep… devour men themselves." Created the industrial proletariat. Prototype for all subsequent enclosures. 30%+ of England enclosed. Mortality dispersed into urban industrialization — unquantifiable but structurally vast. |
| `highland-clearances` | **Highland Clearances** | enclosure | polygon | 57.5000,-5.0000 | 58.7000,-7.0000;58.7000,-2.0000;56.0000,-2.0000;56.0000,-7.0000 | 1750 | 1880 | — | — | — | enclosure | state:UK Westminster@51.4995,-0.1248 | richards-2008, prebble-1963 | Gaelic tenants burned out, replaced with sheep. Emigration or death. Sutherland Clearances particularly brutal. Cultural genocide alongside physical displacement. |
| `indigenous-americas-collapse` | **Indigenous Americas population collapse** | enclosure | polygon | 15.0000,-85.0000 | 70.0000,-170.0000;70.0000,-30.0000;-55.0000,-30.0000;-55.0000,-170.0000 | 1492 | present | 30000000 | 54000000 | 100000000 | enclosure | state:Spanish Cortes (historical: Spanish Crown)@40.4163,-3.6964; state:Portuguese Assembly da República@38.6929,-9.1568; state:UK Westminster@51.4995,-0.1248; state:US Capitol@38.8899,-77.0091; state:Parliament of Canada@45.4250,-75.7000; state:Mexican Congress@19.4356,-99.1396 | mann-1491, cook-1998, kelton-2015, koch-2019 | Disease (primary), land seizure, starvation, forced march, warfare, residential schools. Pre-contact: ~60M. By 1600: ~6M. 90% decline. Trail of Tears. Reserve system. Residential/boarding schools. Ongoing. |
| `australian-aboriginal-dispossession` | **Australian Aboriginal dispossession** | enclosure | polygon | -25.0000,135.0000 | -10.0000,113.0000;-10.0000,154.0000;-44.0000,154.0000;-44.0000,113.0000 | 1788 | present | 500000 | 750000 | 1000000 | enclosure | state:Parliament House, Canberra@-35.3075,149.1244; state:UK Westminster (historical)@51.4995,-0.1248 | reynolds-2001, hrc-bringing-them-home-1997 | Frontier violence, disease, removal from country, stolen generations. 85%+ population decline. Terra nullius as legal fiction. Population low point ~93,000 around 1900. |
| `zulu-natives-land-act` | **Zulu land dispossession / Natives Land Act** | enclosure | polygon | -29.0000,30.0000 | -22.0000,16.0000;-22.0000,33.0000;-35.0000,33.0000;-35.0000,16.0000 | 1913 | 1994 | — | — | — | enclosure | state:South African Parliament@-33.9258,18.4232; state:UK Westminster (historical)@51.4995,-0.1248 | feinberg-1993, plaatje-1916 | 87% of land to 20% of population. Black South Africans confined to 13% of territory. Enabled by prior military conquest. Apartheid as formalized enclosure. Structural mortality unquantified. |
| `neom-huwaitat-displacement` | **NEOM / Huwaitat displacement** | enclosure | polygon | 28.0000,35.0000 | 28.5000,34.5000;28.5000,35.5000;27.5000,35.5000;27.5000,34.5000 | 2020 | present | 1 | 5 | 50 | enclosure | state:Saudi Shura Council@24.6863,46.7140; corp:NEOM Company@28.0000,35.0000 | alqst-2020, european-saudi-org-human-rights | At least 1 killed (Abdul Rahim al-Huwaiti, murdered 2020 for resistance), others imprisoned and sentenced to death. 20,000+ Indigenous Huwaitat people forcibly removed from ancestral land. Lethal force authorized. Cross-references `neom-vision-2030` (the construction-phase mortality). |

---

## 8. SANCTIONS / EMBARGO AS WEAPON

The mode where a state (or multilateral state body) deliberately restricts another population's access to food, medicine, and essential goods, knowing the mortality consequences. Primary placement at the sanctioning legislative body; the embargoed territory enters as `harm:` accomplice or polygon centroid depending on whether the harm site dominates the visualization.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `iraq-sanctions-1990-2003` | **Iraq sanctions** | sanctions | pseudomurderer | 40.7489,-73.9680 | — | 1990 | 2003 | 350000 | 750000 | 1500000 | sanctions | state:US Capitol@38.8899,-77.0091; state:US State Department@38.8939,-77.0492; state:UK Westminster@51.4995,-0.1248; state:UK Foreign Office@51.5023,-0.1330; harm:Iraq@33.2232,43.6793 | unicef-1999, garfield-1999 | UN Security Council resolution 661 (1990) onward. Embargo blocking food, medicine, water-treatment chemicals. Albright 1996: "we think the price is worth it." 500K children under 5 (UNICEF est., disputed). Post-invasion surveys disputed the 500K figure — the dispute itself is part of the pseudomurder pattern (deaths become statistically contestable). |
| `gaza-blockade` | **Gaza blockade** | sanctions | polygon | 31.4138,34.3429 | 31.5900,34.2200;31.5900,34.5500;31.2200,34.5500;31.2200,34.2200 | 2007 | present | — | — | — | sanctions | state:Knesset@31.7765,35.2055; state:Egyptian House of Representatives@30.0444,31.2336 | un-ocha-gaza, btselem | Restricted food, medical supplies, building materials, fuel. Caloric intake calculated by Israeli authorities. Mortality ongoing; figures contested across sources, deferred to per-year timeline rows where available. |
| `yemen-blockade` | **Yemen blockade** | sanctions | polygon | 15.5527,48.5164 | 19.0000,42.0000;19.0000,55.0000;12.0000,55.0000;12.0000,42.0000 | 2015 | present | 250000 | 377000 | 500000 | sanctions | state:Saudi Shura Council@24.6863,46.7140; state:UAE Federal National Council@24.4539,54.3773; state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248 | un-2021, acled | Saudi-led coalition naval/air blockade restricting food and fuel. 60% from indirect causes (famine, disease). World's worst humanitarian crisis (per UN). |

(`north-korean-famine` covers DPRK isolation+sanctions intersection; cross-ref via §3.)

---

## 9. AUSTERITY / WELFARE WITHDRAWAL

The mode where a state reduces its own population's access to healthcare, housing, nutrition — knowing the mortality consequences from its own actuarial data.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `uk-austerity-2010-2019` | **UK austerity** | austerity | discrete | 51.5009,-0.1267 | — | 2010 | 2019 | 190000 | 262000 | 335000 | austerity | state:Palace of Westminster@51.4995,-0.1248 | lse-glasgow-studies, marmot-2020 | Welfare cuts (housing, disability, child benefits), healthcare spending freeze. LSE/Glasgow studies. Women twice as affected. Poorer regions hit hardest. Drug overdose +27%. Ambulance response times degraded. More deaths than first 3 years of COVID. Primary at HM Treasury — issued the 2010 Comprehensive Spending Review. |
| `greek-austerity-2010-2018` | **Greek austerity (Troika)** | austerity | pseudomurderer | 52.5186,13.3762 | — | 2010 | 2018 | 30000 | 60000 | 100000 | austerity | state:ECB@50.1090,8.6740; state:IMF HQ@38.8990,-77.0420; state:Hellenic Parliament@37.9755,23.7370 | kentikelenis-2014, stuckler-2017 | Bundestag-led conditionality enforcement was the spine — each EFSF/ESM tranche required German legislative ratification. Healthcare budget cut ~40%. Suicide +35%. HIV infections spiked as needle-exchange cut. Infant mortality rose. Still-births +21% 2008–2011. |
| `us-healthcare-structural` | **US healthcare structural mortality** | austerity | pseudomurderer | 38.8899,-77.0091 | — | 1965 | present | 50000 | 68000 | 100000 | austerity | corp:AHIP@38.9032,-77.0408; corp:UnitedHealth@44.9583,-93.4030; corp:Anthem (Elevance)@39.7626,-86.1568; corp:Cigna@39.9522,-75.1639 | woolhandler-2009, galvani-2020 | Senate refusal of universal healthcare across multiple windows: 1993–94 Clinton plan, 2009 ACA negotiations (public option stripped), 2017 ACA-repeal attempts, 2021 BBB Medicare-expansion stripped; Sebelius v. NFIB Medicaid non-expansion in 10 states. Insulin rationing (~1.3M Americans). Medical bankruptcy. Patent sold for $1 in 1921; $300/vial a century later. |
| `housing-financialization` | **Housing financialization** | austerity | pseudomurderer | 38.8899,-77.0091 | — | 1990 | present | 5000 | 15000 | 50000 | austerity | corp:Blackstone@40.7610,-73.9714; corp:Invitation Homes@32.7886,-96.7986; corp:Brookfield@43.6480,-79.3796; state:UK Treasury@51.5009,-0.1267 | un-srhousing-2017, fetzer-2019 | REIT favouritism in tax code (1960 REIT Act, 2001 capital-gains carve-outs, 2017 TCJA); Dodd-Frank carve-outs preserving SFR securitization; GSE policy permitting bulk-investor REO acquisition; LIHTC underfunding. UK rough-sleeping +41% under austerity (Fetzer 2019). UK Treasury sibling because UK-housing-benefit cuts share the mechanism with US REIT policy. |

---

## 10. PRICE AS WEAPON / MARKET PSEUDOMURDER

The mode where the market mechanism itself becomes the killing instrument — pricing essential goods beyond reach, with legislative protection.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `insulin-pricing-us` | **Insulin pricing (US)** | market-pseudomurder | pseudomurderer | 38.8899,-77.0091 | — | 1996 | present | — | — | — | market-pseudomurder | corp:Eli Lilly@39.7766,-86.1764; corp:Novo Nordisk@55.7500,12.4500; corp:Sanofi@48.8743,2.3024 | t1international, herkert-2019 | Medicare Modernization Act 2003 explicit non-negotiation provision (partially reversed by IRA 2022 for ten drugs); ACA insulin-cap proposals stripped repeatedly; Medicaid best-price gamed via Authorized Generic structures. Banting sold patent for $1 in 1923. Three companies control market. 1.3M Americans rationing; documented individual deaths from rationing (young adults aging off parents' insurance). Systemic toll unquantified — `low/mid/high` retained as `—` until methodology stabilizes. |
| `water-privatization` | **Water privatization** | market-pseudomurder | pseudomurderer | 38.8990,-77.0420 | — | 1980 | present | — | — | — | market-pseudomurder | corp:Bechtel@37.7884,-122.3996; corp:Suez@48.8920,2.2376; corp:Veolia@48.8920,2.2376; harm:Cochabamba@-17.3895,-66.1568 | shiva-2002, oxfam-2007 | SAP conditionality required water-utility privatization across the Global South 1990s–2000s. IMF as multilateral-state primary; Cochabamba "Water War" 2000 as journalistic anchor (Bechtel withdrew under popular pressure). Documented service-failure deaths in privatized regimes (e.g., Manila post-1997 cholera). |
| `seed-patents-india` | **GM seed debt trap / Indian farmer suicides** | market-pseudomurder | pseudomurderer | 28.6173,77.2080 | — | 1995 | 2018 | 250000 | 300000 | 350000 | market-pseudomurder | corp:Monsanto historical@38.6605,-90.4012; corp:Bayer@51.0494,7.0145 | ncrb-india, shiva-2013 | Genetic Engineering Approval Committee Bt-cotton approval 2002; failure to enact promised debt-relief legislation; NCRB cause-of-death coding absorbs farmer suicides into "agricultural distress" rather than naming the debt-seed mechanism. ~300K+ farmer suicides 1995–2018 (NCRB). Not all attributable to seed patents, but debt-driven agrarian crisis + GM seed dependency + pesticide costs form the substrate. |

(`housing-financialization` is austerity-categorised in §9 — the market-pseudomurder dimension is captured in that row's notes; no duplicate row in §10.)

---

## TOWARD A FULL TAXONOMY OF PSEUDOMURDER

The common structure across all categories:

1. **A population is made dependent** on a resource, system, or access point they do not control
2. **That resource is restricted, enclosed, priced, or withdrawn** by a more powerful actor
3. **Deaths follow predictably** from the restriction
4. **The powerful actor knows** the deaths will follow (actuarial data, historical precedent, direct observation)
5. **The powerful actor does not stop** — because the restriction serves profit, ideology, or strategic interest
6. **The deaths are classified as something other than murder** — "natural causes," "market forces," "unintended consequences," "collateral damage," "the price of progress"

This is the structure. The taxonomy above is organized by *mechanism* (construction, extraction, famine, taxation, enclosure, sanctions, austerity, pricing). But the structure is invariant. The schema's `accomplices` column exists to render step 6 inoperative — when the principal and the conspirators are visible on the same screen, on the same axis, at the same time, the reclassification cannot be sustained.

---

## 11. ENVIRONMENTAL PSEUDOMURDER / SACRIFICE ZONES

The mode where industrial pollution is concentrated in communities whose political powerlessness makes them absorbable costs.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `cancer-alley` | **Cancer Alley** | environmental-sacrifice | polyline | 30.2241,-91.1540 | 30.4515,-91.1871;29.9511,-90.0715 | 1950 | present | — | — | — | environmental-sacrifice | state:Louisiana State Capitol@30.4571,-91.1874; state:US Capitol@38.8899,-77.0091; corp:Dow@43.6155,-84.2472; corp:ExxonMobil@30.0978,-95.4170; corp:Marathon Petroleum@40.5731,-83.1144 | epa-ej-2024, hrw-2024 | 200+ petrochemical plants on 85-mile Mississippi River corridor. Ethylene oxide, chloroprene, PFAS. 25% of US petrochemical output. Cancer risk up to 700× national average in some census tracts. Predominantly Black fence-line communities. Louisiana LDEQ denies the name. Former plantation land → petrochemical land. Same geography, same population, different extraction. |
| `agent-orange` | **Agent Orange** | environmental-sacrifice | polygon | 15.0000,107.0000 | 18.0000,103.0000;18.0000,109.5000;10.0000,109.5000;10.0000,103.0000 | 1961 | 1971 | 300000 | 400000 | 500000 | environmental-sacrifice | state:US Capitol@38.8899,-77.0091; corp:Monsanto historical@38.6605,-90.4012; corp:Dow@43.6155,-84.2472 | sok-2003 | 18.2M gallons sprayed by US military across Vietnam, Laos, Cambodia. Dioxin (TCDD). 400K killed, 500K children with defects (Vietnamese govt est.). Multi-generational epigenetic damage. US veterans also affected. |
| `flint-water-crisis` | **Flint water crisis** | environmental-sacrifice | discrete | 43.0125,-83.6875 | — | 2014 | 2019 | 12 | 90 | 200 | environmental-sacrifice | state:Michigan State Capitol@42.7335,-84.5555; state:US Capitol@38.8899,-77.0091; corp:Veolia North America@61.2181,-149.9003 | hanna-attisha-2018, mona-flint-aap | Cost-cutting switched water source; lead leached from pipes. City knew. State knew (emergency manager). 12 dead Legionnaires'; mass lead poisoning of children. 87% of affected residents Black. Long-term mortality range reflects emerging cardiovascular cohort studies. |
| `minamata-disease` | **Minamata disease** | environmental-sacrifice | discrete | 32.2102,130.4067 | — | 1932 | 1968 | 1784 | 5000 | 10000 | environmental-sacrifice | corp:Chisso Corporation@32.2102,130.4067; state:Imperial Japanese Diet (historical) → Japanese Diet@35.6760,139.7449 | george-2001 | Chisso dumped methylmercury into bay. Bioaccumulated in fish. Company knew for years. Suppressed research. Victims fought for recognition for decades. ~1,784 officially recognized; estimated thousands more. Primary stays at Chisso (point operator of the harm); Diet enters as state accomplice for the regulatory failure. |
| `du-munitions` | **Depleted uranium munitions** | environmental-sacrifice | polygon | 33.0000,44.0000 | 37.0000,38.0000;37.0000,50.0000;29.0000,50.0000;29.0000,38.0000 | 1991 | present | — | — | — | environmental-sacrifice | state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248; corp:Aerojet Rocketdyne@38.6585,-121.2719; corp:Honeywell@27.9506,-82.4572 | who-2001-du, busby-2010 | Iraq, Balkans, Afghanistan. DU munitions leave radioactive dust. US/UK deny causal link. Iraqi doctors document elevated cancer/birth defect rates in Basra, Fallujah. Quantification disputed. Polygon spans primary deployment theatres (Iraq centroid; cross-references Balkans + Afghanistan in deployment notes). |
| `pfas-c8-parkersburg` | **DuPont C8 / Parkersburg** | environmental-sacrifice | discrete | 39.2553,-81.5638 | — | 1951 | present | — | — | — | environmental-sacrifice | corp:DuPont@39.7561,-75.5454; corp:Chemours@39.7561,-75.5454; state:US Capitol@38.8899,-77.0091; state:WV State Capitol@38.3367,-81.6125 | bilott-2019, c8-science-panel | Washington Works plant. Sub-event of `pfas-global` with discrete location. C8 contamination of Parkersburg water supply. Class action settlements; documented elevated cancer rates in C8 cohort (kidney, testicular, thyroid, ulcerative colitis, pregnancy-induced hypertension, high cholesterol). |

(`asbestos-global`, `pfas-global`, `microplastics-global` carry the chronic / global sacrifice-zone toll — see §16.)

---

## 12. CARCERAL PSEUDOMURDER

The mode where the state confines a population and then fails to sustain their lives — through medical neglect, heat exposure, violence, or deliberate indifference.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `us-prison-heat-deaths` | **US prison heat deaths** | carceral | pseudomurderer | 30.2747,-97.7404 | — | 2001 | present | 8000 | 12836 | 20000 | carceral | state:US Capitol@38.8899,-77.0091; harm:Walls Unit, Huntsville, TX@30.7233,-95.5510; corp:GEO Group@26.7717,-80.0936; corp:CoreCivic@36.0998,-86.7816 | skarha-2023, ucl-prison-heat | Texas Legislature has refused AC funding for state prison units across multiple sessions despite TDCJ requests; 2/3 of Texas prison units lack AC. 12,836 summer deaths in state/private prisons 2001–2019. 10°F increase → 5.2% mortality increase. Heatwaves → 22.8% increase in suicides. Disproportionately Black and Latino. Federal preemption of inmate-rights litigation under PLRA 1996 caps remedies. |
| `us-ice-detention` | **US immigration detention deaths** | carceral | pseudomurderer | 38.8899,-77.0091 | — | 2003 | present | 200 | 400 | 800 | carceral | state:ICE HQ@38.8849,-77.0297; corp:GEO Group@26.7717,-80.0936; corp:CoreCivic@36.0998,-86.7816 | jama-2024-ice, hrw-ice | INA detention-authority expansions; congressional appropriations bed-quota mandate (34,000 beds 2009–2017); 287(g) program authorization; Flores Settlement violations Congress declined to remedy legislatively. Death rate at 22-year high (88.9/100,000 as of FY2025). |
| `russian-penal-tb` | **TB mortality in Russian penal system** | carceral | pseudomurderer | 55.7558,37.6173 | — | 1991 | present | — | — | — | carceral | state:Federal Penitentiary Service HQ@55.7700,37.6450 | who-2018-tb-prisons, kimerling-1999 | Federal Penitentiary Service operates under federal-law framework set by the Duma; chronic underfunding of prison health; refusal to expand HIV harm-reduction. TB mortality historically 25–50× national average inside prisons. |
| `xinjiang-camps` | **Chinese re-education camps (Uyghur)** | carceral | pseudomurderer | 39.9050,116.3914 | — | 2017 | present | — | — | — | carceral | harm:Ürümqi@43.8256,87.6168; state:Xinjiang Production and Construction Corps HQ@44.3026,86.0334 | zenz-2020, australian-strategic-policy-institute | Counter-Terrorism Law of the PRC (2015) and Regulations on De-extremification (Xinjiang, 2017) authorized the camp system — both legislative instruments. NPC ratification of the framework + ongoing budgetary support. 1M+ detained (est.); deaths unquantified. |
| `australian-offshore-detention` | **Australian offshore detention** | carceral | pseudomurderer | -35.3075,149.1244 | — | 1992 | present | 20 | 50 | 100 | carceral | harm:Nauru RPC@-0.5477,166.9209; harm:Manus Island RPC@-2.0875,147.4014; corp:Broadspectrum@-33.8688,151.2093; corp:Serco@51.5074,-0.1278 | msf-2018-nauru, hrw-australia | Migration Act 1958 amendments (1992, 2001, 2013) authorized indefinite mandatory detention and offshore processing. Multiple documented deaths; mass self-harm. MSF: "worst mental health crisis ever seen." Children detained. |

---

## 13. DEBT PSEUDOMURDER / STRUCTURAL ADJUSTMENT

The mode where international financial institutions impose conditionalities that predictably degrade healthcare, nutrition, and social safety nets — with known mortality consequences.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `imf-sap-global` | **IMF structural adjustment programs** | debt-sap | pseudomurderer | 38.8990,-77.0420 | — | 1990 | 2017 | 3000000 | 6000000 | 10000000 | debt-sap | — | rowden-2009, plos-one-2022, medrxiv-2021 | 187 countries, 1990–2017. 70+ excess deaths/100,000 from respiratory disease/TB. 392 excess all-cause deaths/100,000 (baseline). Each additional IMF condition → 0.064 additional neonatal deaths/1000 live births. Multilateral-state primary; IMF governing board IS sovereign-state representatives. |
| `world-bank-sap-ssa` | **World Bank SAPs in Sub-Saharan Africa** | debt-sap | pseudomurderer | 38.8990,-77.0445 | — | 1980 | 2005 | 5000000 | 10000000 | 20000000 | debt-sap | — | thomson-2017, sapnet-2019 | 85.62 excess under-5 deaths per 1,000 attributable to AfDB structural adjustment (cross-national panel studies). SAPs compressed consumption, increased poverty/unemployment, reduced healthcare access. Income collapsed across Latin America and Africa for two decades. One block from `imf-sap-global` — visualization will show twin tombstones. |
| `national-debt-servicing` | **Sovereign debt service displacing health spending** | debt-sap | pseudomurderer | 38.8990,-77.0420 | — | 1980 | present | — | — | — | debt-sap | corp:BlackRock@40.7635,-73.9758; corp:PIMCO@33.6611,-117.8688 | jubilee-debt-campaign-2024 | 46 countries spend more on debt service than on healthcare + education combined. Every dollar to creditors is a dollar not to clinics. IMF as creditor-of-last-resort gates restructuring. |

---

## 14. THERMIC PSEUDOMURDER

The mode where heat (or cold) kills people whose exposure is a function of poverty, incarceration, homelessness, or labour conditions — and where the warming is itself a product of industrial decisions. Chronic climate-attributable thermic mortality is folded into `air-pollution-global` (§16) per D-012's consolidation. Discrete heat-wave events keep their own polygon rows below.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `outdoor-worker-heat-us` | **US outdoor-worker heat deaths** | thermic | pseudomurderer | 38.8899,-77.0091 | — | 2000 | present | 600 | 750 | 2000 | thermic | corp:Walmart@36.3729,-94.2088; corp:Amazon@47.6228,-122.3373; corp:Tyson Foods@36.1867,-94.0916 | bls-cfoi, ucs-killer-heat | Agricultural, construction, delivery workers. No federal heat standard (OSHA proposed, stalled). Disproportionately migrant, undocumented workers. Texas (HB 2127, 2023) and Florida (HB 433, 2024) passed laws *preempting* local heat protections — federal preemption-of-the-preemption refusal in Congress is the principal failure. |
| `european-heat-2003` | **2003 European heat wave** | thermic | polygon | 47.0000,4.0000 | 52.0000,-5.0000;52.0000,18.0000;36.0000,18.0000;36.0000,-5.0000 | 2003 | 2003 | 50000 | 70000 | 80000 | thermic | state:French National Assembly@48.8625,2.3186; state:Italian Parliament@41.9009,12.4833; state:Spanish Cortes@40.4163,-3.6964 | robine-2008 | Urban heat island + elderly + inadequate housing/AC. Uncoordinated heat-response across Europe. |
| `indian-heat-2015` | **2015 Indian heat wave** | thermic | polygon | 17.0000,79.0000 | 25.0000,72.0000;25.0000,86.0000;9.0000,86.0000;9.0000,72.0000 | 2015 | 2015 | 2000 | 2500 | 3000 | thermic | state:Indian Parliament@28.6173,77.2080 | imd-2015 | Outdoor labour, urban poor, no AC. |
| `european-heat-2022` | **2022 European heat wave** | thermic | polygon | 47.0000,4.0000 | 52.0000,-5.0000;52.0000,18.0000;36.0000,18.0000;36.0000,-5.0000 | 2022 | 2022 | 53000 | 61000 | 70000 | thermic | state:European Parliament@49.5219,8.4663; state:French National Assembly@48.8625,2.3186; state:Italian Parliament@41.9009,12.4833; state:Spanish Cortes@40.4163,-3.6964 | ballester-nature-medicine-2023 | Hottest summer on record at the time. Elderly + urban housing without AC. |
| `unhoused-heat-cold-us` | **US unhoused heat / cold deaths** | thermic | pseudomurderer | 38.8899,-77.0091 | — | 2000 | present | 1000 | 1500 | 3000 | thermic | corp:Blackstone@40.7610,-73.9714; corp:Invitation Homes@32.7886,-96.7986 | nhchc-2024, hud-pit | ~700 hypothermia deaths/year among US unhoused; heat deaths rising. Intersection of housing enclosure + thermic exposure. Cross-references `housing-financialization`. |

(Prison heat deaths covered in `us-prison-heat-deaths` §12.)

### Reserved categories (deeper research pending)

- **Algorithmic pseudomurder** — insurance denial algorithms (UnitedHealth AI denying claims at scale), credit scoring as life-access gatekeeping, predictive policing as exposure multiplication.
- **Reproductive pseudomurder** — forced sterilization programs (US, Canada, Sweden, India, China), maternal mortality in systems that restrict abortion access, obstetric violence.
- **Linguistic / administrative pseudomurder** — deaths caused by bureaucratic barriers to benefits, language barriers in healthcare, documentation requirements that exclude undocumented populations from care.

These categories will be added to the schema as Phase-2 research stabilizes their boundaries.

---

## 15. WAR

Total recorded history: ~570M war deaths across ~3,023 documented wars. 20th century alone: ~231M "killed or allowed to die by human decision" (CISSM). 75% of all war deaths since 1800 occurred in WWI and WWII alone. Geographically-concentrated harms: primary at theatre polygon, state-legislative aggressors in `accomplices`.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `wwii` | **World War II** | war | polygon | 30.0000,15.0000 | 70.0000,-30.0000;70.0000,170.0000;-30.0000,170.0000;-30.0000,-30.0000 | 1939 | 1945 | 70000000 | 77500000 | 85000000 | war | state:Reichstag (historical: NSDAP)@52.5186,13.3762; state:Imperial Japanese Diet@35.6760,139.7449; state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248; state:Russian State Duma (historical: USSR Politburo)@55.7558,37.6173; state:Italian Parliament@41.9009,12.4833 | overy-2014, beevor-2012 | 3% of global population. Holocaust: 6M Jews + 5M others. Soviet dead 24M+. Chinese dead 15–20M. Strategic bombing of cities. Atomic weapons. Nazi Hunger Plan. 60–67% civilian. Polygon centroid at Mediterranean to span Europe + Pacific theatres; visualization will render two sub-polygons in Phase 2. |
| `mongol-conquests` | **Mongol Conquests** | war | polygon | 45.0000,90.0000 | 60.0000,30.0000;60.0000,135.0000;25.0000,135.0000;25.0000,30.0000 | 1206 | 1368 | 30000000 | 50000000 | 70000000 | war | state:Mongol Khaganate (historical)@47.9220,106.9180 | weatherford-2004 | 5–10% of world population. Cities razed. Irrigation systems destroyed (Iraq never recovered pre-Mongol agricultural output). Centroid at Mongolia core; polygon spans Eurasian campaign theatres. |
| `taiping-rebellion` | **Taiping Rebellion** | war | polygon | 30.0000,116.0000 | 35.0000,108.0000;35.0000,122.0000;22.0000,122.0000;22.0000,108.0000 | 1850 | 1864 | 20000000 | 25000000 | 30000000 | war | state:Qing Imperial Court (historical)@39.9163,116.3972 | platt-2012 | Christian millenarian movement vs Qing. One of deadliest civil wars ever. 5–10% of China's population. |
| `wwi` | **World War I** | war | polygon | 50.0000,15.0000 | 60.0000,-10.0000;60.0000,40.0000;30.0000,40.0000;30.0000,-10.0000 | 1914 | 1918 | 18000000 | 19000000 | 22000000 | war | state:UK Westminster@51.4995,-0.1248; state:French National Assembly@48.8625,2.3186; state:Reichstag (historical: German Empire)@52.5186,13.3762; state:Hofburg (historical: Austro-Hungarian)@48.2076,16.3636; state:Russian State Duma (historical: Tsarist)@55.7558,37.6173; state:US Capitol@38.8899,-77.0091; state:Ottoman Sublime Porte (historical)@41.0098,28.9803; state:Italian Parliament@41.9009,12.4833 | strachan-2003 | Industrial warfare. Trenches. Gas. 9–10M combatants + 6–10M civilians. Armenian genocide ~1.5M during this period (separate row recommended Phase 2). |
| `second-sino-japanese-war` | **Second Sino-Japanese War** | war | polygon | 32.0000,110.0000 | 42.0000,100.0000;42.0000,125.0000;22.0000,125.0000;22.0000,100.0000 | 1937 | 1945 | 20000000 | 27000000 | 29000000 | war | state:Imperial Japanese Diet (historical)@35.6760,139.7449; state:Republic of China Legislative Yuan (historical)@25.0420,121.5197 | mitter-2013 | Nanking Massacre. Comfort women. Biological warfare (Unit 731). Often folded into WWII statistics; kept separate here because it predates and exceeds the European-theatre framing of WWII alone. |
| `qing-conquest-of-ming` | **Qing conquest of Ming** | war | polygon | 35.0000,113.0000 | 45.0000,100.0000;45.0000,125.0000;22.0000,125.0000;22.0000,100.0000 | 1616 | 1683 | 20000000 | 25000000 | 30000000 | war | state:Qing Imperial Court (historical)@39.9163,116.3972 | wakeman-1985 | 60+ years of conquest. Population collapse and reconstruction. |
| `russian-civil-war` | **Russian Civil War** | war | polygon | 60.0000,80.0000 | 75.0000,30.0000;75.0000,180.0000;40.0000,180.0000;40.0000,30.0000 | 1917 | 1922 | 7000000 | 9000000 | 12000000 | war | state:Russian State Duma (historical: Bolshevik)@55.7558,37.6173 | mawdsley-2007 | Famine, disease, Red/White Terror. ~89% civilian (8M civilian deaths). Cross-references `russian-famine-1921`. |
| `chinese-civil-war` | **Chinese Civil War** | war | polygon | 32.0000,110.0000 | 45.0000,75.0000;45.0000,135.0000;18.0000,135.0000;18.0000,75.0000 | 1927 | 1950 | 6000000 | 8000000 | 11000000 | war | state:CCP Central Committee (historical)@39.9050,116.3914; state:Republic of China (historical)@25.0420,121.5197 | pepper-1999 | Kuomintang vs CPC. Folds in 1949 transition; Korean War precedes formal closure. |
| `thirty-years-war` | **Thirty Years' War** | war | polygon | 50.0000,10.0000 | 56.0000,3.0000;56.0000,18.0000;45.0000,18.0000;45.0000,3.0000 | 1618 | 1648 | 5000000 | 8000000 | 12000000 | war | state:Holy Roman Empire (historical)@48.2076,16.3636; state:Spanish Cortes (historical)@40.4163,-3.6964; state:Swedish Riksdag@59.3273,18.0673; state:French National Assembly (historical: Bourbon)@48.8625,2.3186 | wilson-2009 | Central Europe lost ~20% of population. Some regions lost 50%+. |
| `korean-war` | **Korean War** | war | polygon | 38.0000,127.5000 | 43.0000,124.5000;43.0000,131.0000;33.0000,131.0000;33.0000,124.5000 | 1950 | 1953 | 3000000 | 3500000 | 4500000 | war | state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248; state:NPC, Beijing@39.9050,116.3914; state:Russian State Duma (historical)@55.7558,37.6173; state:DPRK Supreme People's Assembly@39.0392,125.7625; state:ROK National Assembly@37.5326,126.9143 | cumings-2010 | 20% of North Korea's population killed. US bombed every city in North Korea. LeMay: "We burned down every town." |
| `vietnam-war` | **Vietnam War** | war | polygon | 16.0000,106.0000 | 24.0000,100.0000;24.0000,110.0000;8.0000,110.0000;8.0000,100.0000 | 1955 | 1975 | 2000000 | 2750000 | 3500000 | war | state:US Capitol@38.8899,-77.0091; state:French National Assembly (historical)@48.8625,2.3186; state:Vietnamese National Assembly@21.0285,105.8542 | hastings-2018 | Agent Orange. My Lai. 18.2M gallons of herbicide. 2M Vietnamese civilians (Vietnamese govt est.). Cross-references `agent-orange`. |
| `second-congo-war` | **Second Congo War** | war | polygon | -2.0000,23.0000 | 5.0000,12.0000;5.0000,31.0000;-13.0000,31.0000;-13.0000,12.0000 | 1998 | 2003 | 3000000 | 5400000 | 6000000 | war | state:DRC National Assembly@-4.3217,15.3026; state:Rwanda Parliament@-1.9536,30.0606; state:Ugandan Parliament@0.3163,32.5825; state:Angolan National Assembly@-8.8147,13.2302; state:Zimbabwe Parliament@-17.8252,31.0335 | irc-mortality-survey-2008 | "Africa's World War." Most deaths from disease/starvation, not combat. 9 nations involved. |
| `syrian-civil-war` | **Syrian Civil War** | war | polygon | 35.0000,38.0000 | 38.0000,35.5000;38.0000,42.5000;32.0000,42.5000;32.0000,35.5000 | 2011 | present | 500000 | 614000 | 750000 | war | state:Syrian People's Assembly@33.5102,36.2913; state:Russian State Duma@55.7558,37.6173; state:Iranian Majlis@35.6892,51.3890; state:US Capitol@38.8899,-77.0091; state:Turkish Grand National Assembly@39.9092,32.7574 | sohr, un-syria | Life expectancy dropped from 70+ to 55. Chemical weapons. Barrel bombs. Siege warfare. ~300K civilian (UN). |
| `war-in-afghanistan-2001` | **War in Afghanistan (2001–2021)** | war | polygon | 33.5000,66.0000 | 38.5000,60.5000;38.5000,75.0000;29.5000,75.0000;29.5000,60.5000 | 2001 | 2021 | 176000 | 241000 | 350000 | war | state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248; state:Afghan National Assembly (historical)@34.5340,69.1626 | brown-costs-of-war | Brown University Costs of War: 241,000 direct + indirect much higher. ~26% direct civilian. |
| `iraq-war-2003` | **Iraq War (2003–2011+)** | war | polygon | 33.0000,44.0000 | 37.5000,38.5000;37.5000,49.0000;29.0000,49.0000;29.0000,38.5000 | 2003 | 2011 | 174000 | 600000 | 1200000 | war | state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248; state:Iraqi Council of Representatives@33.3152,44.3661; corp:Halliburton@29.7604,-95.3698; corp:Blackwater (Academi historical)@36.4631,-76.7544 | iraq-body-count, lancet-2006 | WMD pretext. Fallujah. Abu Ghraib. Sectarian violence. ~77% civilian (IBC). Lancet: 600K excess deaths (2006); Mid is the canonical number on the high-confidence end of the range. |
| `yemen-war` | **Yemeni Civil War** | war | polygon | 15.5527,48.5164 | 19.0000,42.0000;19.0000,55.0000;12.0000,55.0000;12.0000,42.0000 | 2014 | present | 250000 | 377000 | 500000 | war | state:Saudi Shura Council@24.6863,46.7140; state:UAE Federal National Council@24.4539,54.3773; state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248 | un-2021, acled | Saudi coalition. US/UK arms. Blockade. Cholera epidemic. 60% from indirect causes. Cross-references `yemen-blockade` (sanctions) — same theatre, sanctions vs combat split per `category`. |
| `russia-ukraine-war` | **Russia-Ukraine War** | war | polygon | 49.0000,32.0000 | 53.0000,22.0000;53.0000,42.0000;44.0000,42.0000;44.0000,22.0000 | 2022 | present | 100000 | 200000 | 400000 | war | state:Russian State Duma@55.7558,37.6173; state:Ukrainian Verkhovna Rada@50.4480,30.5197; state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248; state:European Parliament@49.5219,8.4663 | un-monitoring | Highest annual toll since 1990s. Bucha. Infrastructure targeting. ~100K+ battle deaths by mid-2025 (range estimates wide; civilian toll separately tracked). |
| `gaza-war-2023` | **Gaza War (2023–present)** | war | polygon | 31.4138,34.3429 | 31.5900,34.2200;31.5900,34.5500;31.2200,34.5500;31.2200,34.2200 | 2023 | present | 40000 | 50000 | 80000 | war | state:Knesset@31.7765,35.2055; state:US Capitol@38.8899,-77.0091; state:UK Westminster@51.4995,-0.1248 | gaza-health-ministry, un-ohchr | Hamas Health Ministry: 40,000+ as of mid-2024 (likely higher by now). 1.5% of prewar Gaza population by conservative count. Entire neighbourhoods erased. Cross-references `gaza-blockade`. |
| `armenian-genocide-1915` | **Armenian Genocide** | war | polygon | 39.5000,42.0000 | 41.0000,36.0000;41.0000,46.0000;36.0000,46.0000;36.0000,36.0000 | 1915 | 1923 | 1000000 | 1500000 | 1800000 | war | state:Ottoman Sublime Porte (historical)@41.0098,28.9803; state:Turkish Grand National Assembly@39.9092,32.7574 | dadrian-1995, akcam-2006 | Concurrent with WWI. Death marches into Syrian desert. Recognized as genocide by 30+ states; Turkey continues to dispute. |
| `rwandan-genocide-1994` | **Rwandan Genocide** | war | polygon | -2.0000,29.9000 | -1.0000,28.8000;-1.0000,30.9000;-2.9000,30.9000;-2.9000,28.8000 | 1994 | 1994 | 500000 | 800000 | 1000000 | war | state:Rwandan Parliament (historical: MRND government)@-1.9536,30.0606; state:French National Assembly@48.8625,2.3186 | gourevitch-1998, des-forges-1999 | ~100 days. 8K/day at peak. Belgian colonial root cause + French complicity. UN withdrawal. |

### The civilian ratio trajectory (analytical view)

| Era | Civilian share of war deaths |
|---|---|
| Pre-1900 | ~5% (often undercount; sieges, famine not counted) |
| WWI | ~15–40% |
| WWII | ~60–67% |
| Korea | ~75% |
| Vietnam | ~50–67% |
| 1990s conflicts | claimed up to 90% (disputed — Eckhardt's long-run average is ~50%) |
| Iraq (total) | ~77% |

The "90% civilian" claim (Sivard 1991, Ahlström/Nordquist 1991) has been critiqued — Sivard included famine deaths, and the original data may have counted displaced persons as "casualties." Eckhardt's cross-century average of ~50% civilian deaths is more defensible. The trend is real even where the 90% is inflated: the battlefield moved into the city, modern weapons kill at range, body armor and trauma care save combatants.

### War as pseudomurder

War is the category where the pseudomurder framing is most contested — states claim the right to kill in war under international law. The pseudomurder structure still applies to specific sub-modes:

- **Siege/blockade as starvation weapon** (Leningrad, Yemen, Gaza) — steps 1–6 of the invariant structure apply directly.
- **Strategic bombing of civilian populations** (Dresden, Tokyo, Hiroshima, Hanoi) — known civilian cost, continued anyway.
- **Sanctions preceding or following war** (Iraq 1990–2003) — war by other means; tracked under `sanctions`.
- **Proxy war** — funder knows the mortality cost, outsources the killing.
- **Unexploded ordnance / landmines** — Laos is the most bombed country per capita in history; 80M unexploded cluster bombs remain. Still killing ~50/year.
- **Agent Orange / DU / environmental warfare** — multi-generational pseudomurder; tracked under `environmental-sacrifice`.
- **Refugee/displacement deaths** — war creates the displacement; the deaths happen in camps, at sea, at borders.

The 20th century total of ~231M "killed or allowed to die by human decision" (CISSM, Maryland) includes war, government campaigns of starvation, internment/work camp deaths, and genocide. The phrase "allowed to die" is the pseudomurder signature.

---

## 16. SLOW VIOLENCE / CHRONIC TOXICITY

Rob Nixon's term: "a violence that occurs gradually and out of sight, a violence of delayed destruction that is dispersed across time and space." This is the category where the temporal gap between cause and death is longest, and where attribution is most contestable — which is why it is the most protected form of pseudomurder. Distance-distributed by definition; primary tombstones at state-legislative centres per D-012.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `tobacco-global` | **Tobacco** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1880 | present | 100000000 | 200000000 | 300000000 | slow-violence | corp:Philip Morris International@46.5197,6.6323; corp:Altria@37.5648,-77.4731; corp:British American Tobacco@51.4974,-0.1357; corp:China State Tobacco Monopoly@39.9085,116.3973; corp:Japan Tobacco@35.6852,139.7528 | who-2024-tobacco, brandt-2007 | ~8.7M/yr globally (WHO 2024); ~100M cumulative 20th century, ~150–200M cumulative through 2024. US Senate refusal to ratify FCTC (one of nine UN states never to ratify); FDA jurisdiction over tobacco delayed to 2009 (Family Smoking Prevention Act); federal preemption of state regs; ag subsidies historically supported domestic leaf production. Industry knew cancer link by 1950s; public denial until 1990s. |
| `air-pollution-global` | **Outdoor + indoor air pollution (incl. climate-attributable thermic)** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1850 | present | 200000000 | 400000000 | 800000000 | slow-violence | corp:ExxonMobil@30.0978,-95.4170; corp:Saudi Aramco@26.2872,50.0976; corp:Sinopec@39.9085,116.3973; corp:Shell@52.0917,4.2748; corp:Chevron@37.8262,-122.0822; corp:BP@51.5034,-0.0786 | who-2024-aap, harvard-ucl-2021, lancet-countdown | Outdoor 4.2M/yr + indoor 2.5M/yr ≈ 6.7M/yr (WHO 2024); fossil-fuel-PM2.5 specifically ~8.7M/yr (Harvard/UCL 2021). 99% of world population breathes air exceeding WHO limits. ExxonKnew documents (1977 internal climate science). Cumulative is order-of-magnitude only. Senate refusal of Kyoto (1997, 95-0 Byrd-Hagel); killing of Waxman-Markey (2010); BBB climate cuts (2021). Climate-attributable thermic mortality folded here per D-012 consolidation. |
| `lead-global` | **Lead (gasoline + paint + soil + battery recycling)** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1924 | present | 100000000 | 250000000 | 500000000 | slow-violence | corp:Ethyl Corporation (historical; GM/Standard Oil/DuPont JV)@40.6404,-74.2160; corp:GM@42.3293,-83.0397; harm:Bayway Refinery, Linden NJ@40.6404,-74.2160 | lancet-2023-lead, who-2024-lead, kovarik-2005 | 1.5–5.5M/yr globally (Lancet 2023 / WHO 2024); 765M IQ points lost in children <5 in 2019; $6T/yr economic cost. CAA leaded-gasoline phaseout delayed 1973→1996; Lead-Based Paint Poisoning Prevention Act 1971 deferred to 1978; TSCA 1976 grandfathered lead-acid battery recycling. Industry knew toxicity since 1924 (Bayway plant deaths); Clair Patterson's research suppressed. |
| `alcohol-global` | **Alcohol (state-licensed)** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1900 | present | 100000000 | 200000000 | 300000000 | slow-violence | corp:AB InBev@50.8798,4.7005; corp:Diageo@51.5074,-0.1278; corp:Heineken@52.3561,4.8826; corp:Asahi@35.7090,139.7965; corp:Constellation Brands@43.0766,-77.5810 | who-2019-alcohol, lancet-gbd-2016 | ~2.6M/yr globally (WHO 2019) — 4.7% of all deaths. Safe level: zero (Lancet GBD 2016). 156K/yr from someone else's drinking (traffic alone). Treasury TTB licenses production federally; federal preemption of dram-shop liability; ag subsidies for grain-alcohol feedstock; refusal to mandate health warnings beyond 1988 surgeon-general label. State as dealer: licenses production, collects excise, depends on revenue, has actuarial data. |
| `pesticides-global` | **Pesticides (acute + chronic)** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1945 | present | 500000 | 2000000 | 10000000 | slow-violence | corp:Bayer@51.0494,7.0145; corp:Syngenta@31.8200,117.2270; corp:Corteva@39.7685,-86.1581; corp:BASF@49.4884,8.4348 | lancet-2020-pesticides, monsanto-papers | ~11K/yr acute (likely undercount); 385M acute poisoning cases/yr (Lancet 2020); chronic exposure (Parkinson's, cancers, endocrine, birth defects) unquantified at population level. FIFRA preempts state pesticide bans; EPA glyphosate non-action despite IARC 2015 "probably carcinogenic"; Farm Bill subsidies sustain monoculture pesticide demand. Monsanto Papers documented suppression of glyphosate research; Bayer paid $10B+ in settlements. |
| `microplastics-global` | **Microplastics** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1950 | present | — | — | — | slow-violence | corp:Dow@43.6155,-84.2472; corp:ExxonMobil@30.0978,-95.4170; corp:Saudi Aramco@26.2872,50.0976; corp:LyondellBasell@29.7604,-95.3698 | who-2022-microplastics, leslie-2022 | **Empty-pile treatment.** Global production 460M tons/yr (2019); projected 1.2B tons by 2060. Recycling rate ~9%. 39,000–52,000 particles/person/year ingested. Present in blood, lungs, liver, placenta. WHO 2022: "Current technologies don't yet enable researchers to quantify population-level microplastics exposures." TSCA reform refused 1976→2016; Lautenberg Chemical Safety Act 2016 grandfathered plastic resin chemistry; federal preemption of state plastic bans. The bodies haven't been counted yet because the latency hasn't elapsed — the rendered emptiness is the journalism. |
| `pfas-global` | **PFAS (forever chemicals)** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1947 | present | — | — | — | slow-violence | corp:3M@44.9536,-93.0264; corp:DuPont@39.7561,-75.5454; corp:Chemours@39.7561,-75.5454; corp:Daikin@34.6937,135.5023; harm:Parkersburg, WV@39.2553,-81.5638 | bilott-2019, ewg-pfas-database, 3m-internal-1998 | **Empty-pile treatment.** Detected in 98%+ of US blood samples. Cancer (kidney, testicular), thyroid disease, immune suppression, reproductive harm. 3M and DuPont knew toxicity for decades. Persists indefinitely in environment. TSCA grandfathering; defense-contractor immunity for AFFF firefighting foam; Superfund underfunding; refusal to set MCLs until 2024 EPA proposed rule. |
| `asbestos-global` | **Asbestos** | slow-violence | pseudomurderer | 55.7558,37.6173 | — | 1930 | present | 5000000 | 15000000 | 30000000 | slow-violence | corp:Uralasbest@57.0181,61.4581; corp:Johns-Manville (historical)@40.5429,-74.5908; corp:Eternit (historical)@45.4642,9.1900; harm:Asbest, Russia@57.0181,61.4581 | who-asbestos-2024, mcculloch-tweedale-2008 | ~255K/yr globally (WHO). Russian State Duma is most-culpable legislature: refused to ratify Rotterdam Convention chrysotile listing; protects Uralasbest as strategic industry. Other producers (Kazakhstan, China, Brazil-until-2017) follow Russian diplomatic cover. Industry knew carcinogenicity since 1930s; Johns-Manville, Turner & Newall etc. suppressed research for decades. Mesothelioma latency 20–50 years. |
| `opioid-overdose-us` | **US opioid crisis** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1996 | present | 500000 | 800000 | 1200000 | slow-violence | corp:Purdue Pharma (historical)@41.0577,-73.5377; corp:McKesson@32.7767,-96.7970; corp:Johnson & Johnson@40.4925,-74.4503; corp:Mallinckrodt@41.7600,-72.6720; corp:Sackler family residences (multiple) | gbd-2017-opioids, keefe-2021 | ~109K/yr global (GBD 2017); US alone 80–100K+/yr; 500K+ US overdose deaths 1999–2023 (cumulative low estimate). DEA aggregate-production-quota raises 1996–2012; FDA OxyContin approval 1995; 2007 Purdue plea-deal letting executives avoid prison; 2016 "Marino bill" (Ensuring Patient Access and Effective Drug Enforcement Act) gutted DEA distributor enforcement; Medicaid reimbursement structure incentivized opioid prescribing over MAT. Fentanyl now dominant. |
| `iatrogenic-us` | **Iatrogenic / preventable medical error (US)** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1999 | present | 500000 | 5000000 | 11000000 | slow-violence | state:CDC HQ@33.7989,-84.3262; corp:AMA@41.8920,-87.6310 | bmj-2016-iatrogenic, yale-2020-iatrogenic, iom-1999 | 22K (Yale 2020) to 250K–440K (BMJ 2016 / Global Trigger Tool) US preventable hospital deaths/year. WHO global: 1 in 300 patients harmed; 14th cause of disability/death worldwide. Congress controls CDC funding and ICD-10 coding mandate; the US does not code medical error as a cause of death — this is a legislative-budgetary choice. Patient Safety and Quality Improvement Act 2005 created PSOs but did not mandate transparency. <10% of errors reported. Cumulative range reflects framework dispute; mid uses BMJ-class methodology. |
| `suicide-global` | **Suicide (untreated mental illness as policy)** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1990 | present | 20000000 | 25000000 | 30000000 | slow-violence | — | who-2021-suicide | ~727K/yr globally (WHO 2021) — 1 in 100 deaths. 3rd leading cause of death ages 15–29. 73% in LMICs. Globally <2% of health budgets go to mental health. Mental Health Parity Act (1996) and Wellstone Act (2008) chronically under-enforced; Medicaid mental-health coverage gaps; CMS reimbursement deprioritizes psychiatric care. Inclusion in corpus contested but retained — mental-health-care underinvestment as a global policy choice IS the pseudomurder structure (steps 1–6). |
| `wash-global` | **Water / Sanitation / Hygiene** | slow-violence | pseudomurderer | 38.8990,-77.0445 | — | 1990 | present | 50000000 | 100000000 | 150000000 | slow-violence | — | who-wash-2024, sdg-tracker-6 | ~1.4M/yr (diarrhoeal disease + related); ~395K children under 5/yr. 2.2B lacking safe water; 3.5B lacking basic sanitation. SDG-6 target ~$114B/yr versus actual $10B/yr. World Bank governing board IS sovereign-state representatives — multilateral-state primary. |
| `nuclear-fallout-global` | **Nuclear weapons testing fallout** | slow-violence | pseudomurderer | 38.8899,-77.0091 | — | 1945 | present | 1500000 | 2400000 | 5000000 | slow-violence | state:Russian State Duma@55.7558,37.6173; harm:Nevada Test Site (NNSS)@37.1170,-116.0670; harm:Semipalatinsk Test Site@50.0700,78.9700; harm:Bikini Atoll@11.6500,165.3833; harm:Maralinga@-29.8833,131.5500 | ippnw, nci-i-131-1997 | ~520 atmospheric tests 1945–1980. ~2.4M excess cancer deaths (IPPNW est.). Specific populations: Marshallese, Downwinders (Nevada, Semipalatinsk, Maralinga), French Polynesia, Navajo uranium miners (500+ abandoned mines, no cleanup). AEC oversight of atmospheric tests; LTBT ratification (1963) only after Castle Bravo and Project SUNSHINE were already public; underground-test continuation 1963–1992; RECA partial coverage 1990; Compact of Free Association renegotiations. |

### The signature of slow violence

What unites these: the temporal gap between exposure and death creates a *deniability window* that the responsible industry exploits, and the state-legislative gate either fails to close (US Capitol on tobacco, lead, opioids, climate, TSCA reform) or actively protects the operator (Russian Duma on asbestos). The sequence is always:

1. Industry discovers toxicity internally
2. Industry suppresses or contests the science publicly
3. Product continues to be sold/emitted for decades
4. Burden falls disproportionately on poor, non-white, Global South populations
5. When regulation finally comes, the industry has already extracted its profit
6. The dead are never counted in a single ledger — they show up as cancer statistics, cardiovascular disease, "natural causes"

The legislature's signature on every step is what D-012 surfaces.

### Revised annual slow-violence total (analytical view)

| Category | Deaths/year |
|---|---|
| Tobacco | 8.7M |
| Air pollution | 6.7M |
| Lead | 1.5–5.5M |
| Alcohol | 2.6M |
| Poor water/sanitation | 1.4M |
| Suicide | 727K |
| Asbestos | 255K |
| Iatrogenic (US alone, conservative) | 22K–250K |
| Opioid overdose (global) | 109K |
| Pesticide acute | 11K |
| Nuclear fallout (ongoing) | unquantified |
| Microplastics, PFAS | unquantifiable yet |
| **Total** | **~22M–26M+/year** |

**A WWII every 3–3.5 years. Every year. No ceasefire. No armistice. No monument.**

---

## 17. AUTOMOBILES

The car kills in five simultaneous channels. No other single consumer product operates across this many pseudomurder modes at once. Distance-distributed; primary at the legislative architecture of car dependency.

| id | name | category | location_kind | gps | extent | start | end | low | mid | high | palette_id | accomplices | sources | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `automobiles-collisions` | **Automobile collisions (and the car-mortality system)** | automobiles | pseudomurderer | 38.8899,-77.0091 | — | 1900 | present | 50000000 | 80000000 | 120000000 | automobiles | corp:GM@42.3293,-83.0397; corp:Ford@42.3142,-83.2122; corp:Toyota@35.0828,137.1564; corp:Volkswagen@52.4283,10.7873; corp:Stellantis@45.7775,4.8595 | who-2021-road, davis-2020 | ~1.19M/yr collisions (WHO 2021); cumulative ~50–80M since 1886 (low/mid). One person every 26 seconds. 53% pedestrians, cyclists, motorcyclists. 90% in LMICs. Leading cause of death ages 5–29 globally. Federal-Aid Highway Act 1956 + Interstate Highway Act dollars dwarfed transit funding for half a century; transit defunding (Highway Trust Fund's 80/20 modal split until 1982); NHTSA preemption of state vehicle-safety regs; the 1949 National City Lines federal anti-trust prosecution that ended with $5,000 fines against GM, Standard Oil, Firestone — Congress permitted that settlement to stand. Auto-industry lobbying continues to block federal speed-limit reductions, congestion pricing, and pedestrian-protection standards. |

### Channel decomposition (analytical, not separate event rows)

| Channel | Mortality basis | Cross-reference |
|---|---|---|
| Collisions | 1.19M/yr; 80M cumulative | This row |
| Tailpipe air pollution | Portion of 4.2M/yr outdoor PM2.5; transport ≈ 25% of global CO₂ | `air-pollution-global` |
| Climate change contribution | Heat deaths, crop failure, flooding, displacement | `air-pollution-global` (folded climate-thermic) |
| Sedentary lifestyle | ~3.2M/yr physical inactivity (WHO) | Reserved for Phase-2 row |
| Land use / urban design | Unquantified aggregate | Captured in this row's notes |

### The pseudomurder structure (automobiles)

1. **Population made dependent:** Car-centric infrastructure eliminates alternatives. Zoning separates housing from work. Public transit defunded. Walking made dangerous by design.
2. **Resource controlled:** Auto + oil + insurance + real estate industries shape urban planning, lobby against transit, fight bike lanes, write building codes mandating parking minimums.
3. **Deaths follow predictably:** Every transport authority has the actuarial tables. Every DOT knows the death rate per mile.
4. **The actor knows:** GM knew (bought and dismantled streetcar systems, National City Lines conspiracy 1930s–50s). Oil companies knew (climate). VW knew (Dieselgate). Every manufacturer knows crash lethality by vehicle weight/height.
5. **The actor doesn't stop:** Because the entire economic model of suburban development, petroleum extraction, consumer finance, and insurance depends on car dependency.
6. **Deaths reclassified:** "Accidents" (not crashes). "Driver error" (not design failure). Individual responsibility framing obscures systemic causation. NHTSA dropped the word "accident" in 1997. Most media still use it.

### Enclosure in transport form

GM's destruction of American streetcar systems is enclosure applied to mobility. The commons (public transit) was acquired and dismantled to create dependence on the private product (the car). Same structure as English land enclosure, same outcome: people who previously had access through shared infrastructure were forced into individual purchase or excluded entirely. The legislative authorization for this enclosure — congressional acceptance of the 1949 NCL settlement, Highway-Trust-Fund modal split, NHTSA preemption — is what places `automobiles-collisions` at the US Capitol.

---

*"We must draw the line."*
