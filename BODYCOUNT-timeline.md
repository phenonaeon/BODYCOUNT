# BODYCOUNT — Annualized Timeline
## Appendix to BODYCOUNT-taxonomy.md

*Per-year (and key-marker-year) projections of taxonomy events into specific calendar years. Drives the timeline scrubber and the orbital ring's growth rate. Schema-locked per `BODYCOUNT-schema.md`: `taxonomy_id | year | annual_low | annual_mid | annual_high | notes`. Every `taxonomy_id` must exist in `BODYCOUNT-taxonomy.md` — the parser fails the build on broken refs.*

*Precision decreases sharply before 1900. For chronic causes (`tobacco-global`, `air-pollution-global`, etc.) marker-year rows at decadal cadence + key data-shift years (1990, 2000, 2010, 2019, 2024) are provided; the renderer interpolates between markers. For short discrete events one row per year is given. Long events use 5-year markers.*

---

## Method

For **discrete events** (wars, famines, construction projects): total deaths ÷ duration = annualized rate, projected onto each year of the event's date range. Where modern epidemiology gives finer per-year detail (Holocaust 1942–44 peak, Bengal 1943 monsoon onset, Banqiao single-day toll), the rows reflect that.

For **chronic / ongoing causes** (tobacco, air pollution, alcohol, lead, opioids, etc.): GBD data 1990–present is most reliable. Pre-1990 rates are reconstructed from consumption data, population data, and available epidemiological studies. Rates rise non-linearly through the 20th century — a flat annualization across the full event window would be journalistically dishonest. Marker years carry the rate-as-known-at-that-year.

For **`mid` field calibration:** matches the `mid` of the corresponding taxonomy row when summed across the event window, within the precision of the source data.

---

## TIMELINE

### Pre-1500

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `mongol-conquests` | 1206 | 100000 | 200000 | 300000 | Genghis unification of Mongol tribes; campaigns against Tangut and Jin still local. |
| `mongol-conquests` | 1215 | 250000 | 400000 | 600000 | Sack of Zhongdu (Beijing). |
| `mongol-conquests` | 1220 | 300000 | 500000 | 800000 | Khwarezmia campaign (Bukhara, Samarkand, Merv). |
| `mongol-conquests` | 1240 | 250000 | 400000 | 600000 | Kievan Rus campaigns. |
| `mongol-conquests` | 1258 | 300000 | 600000 | 900000 | Sack of Baghdad. Abbasid Caliphate ended. |
| `mongol-conquests` | 1300 | 100000 | 200000 | 400000 | Yuan dynasty consolidated; campaign tempo declines. |
| `mongol-conquests` | 1368 | 50000 | 100000 | 200000 | Yuan collapse; conquests concluded. |

### 1500–1700

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `indigenous-americas-collapse` | 1500 | 200000 | 400000 | 800000 | Caribbean phase; Hispaniola near-extinction. |
| `indigenous-americas-collapse` | 1520 | 800000 | 1500000 | 2500000 | Smallpox enters mainland; Aztec collapse. |
| `indigenous-americas-collapse` | 1540 | 700000 | 1200000 | 2000000 | Inca collapse; Florida and SE expeditions. |
| `indigenous-americas-collapse` | 1600 | 400000 | 700000 | 1000000 | First century total ~50M dead per Mann/Koch; tail of accelerating decline. |
| `indigenous-americas-collapse` | 1700 | 100000 | 200000 | 400000 | Ongoing baseline mortality from disease + dispossession. |
| `atlantic-slave-trade` | 1500 | 1000 | 2000 | 5000 | Trade in early formation. |
| `atlantic-slave-trade` | 1600 | 10000 | 20000 | 35000 | Brazilian sugar phase. |
| `atlantic-slave-trade` | 1700 | 30000 | 50000 | 75000 | Triangular trade peak preparation. |
| `potosi-silver-mines` | 1545 | 5000 | 15000 | 30000 | Cerro Rico discovery year; mita system not yet formalized. |
| `potosi-silver-mines` | 1600 | 25000 | 40000 | 60000 | Peak silver-extraction era under Toledo's mita. |
| `potosi-silver-mines` | 1700 | 20000 | 30000 | 45000 | Production declining but continued. |
| `brazilian-sugar-plantations` | 1600 | 2000 | 5000 | 10000 | Pernambuco engenhos. |
| `brazilian-sugar-plantations` | 1700 | 5000 | 10000 | 20000 | Dutch incursion repulsed; Bahia and Pernambuco peak. |
| `qing-conquest-of-ming` | 1640 | 200000 | 400000 | 700000 | Late-Ming famine and rebellion; Qing pre-conquest. |
| `qing-conquest-of-ming` | 1644 | 800000 | 1500000 | 3000000 | Beijing falls; Qing enters proper. |
| `qing-conquest-of-ming` | 1660 | 500000 | 800000 | 1200000 | Southern Ming resistance; Three Feudatories prelude. |
| `qing-conquest-of-ming` | 1683 | 100000 | 200000 | 400000 | Conquest concluded with Taiwan. |
| `thirty-years-war` | 1620 | 100000 | 200000 | 400000 | Bohemian phase (White Mountain). |
| `thirty-years-war` | 1630 | 200000 | 400000 | 700000 | Swedish phase (Gustavus Adolphus). |
| `thirty-years-war` | 1640 | 250000 | 350000 | 600000 | French-Swedish phase; civilian famine peak. |
| `thirty-years-war` | 1648 | 100000 | 150000 | 250000 | Westphalia closes the war. |

### 1700–1800

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `atlantic-slave-trade` | 1750 | 50000 | 70000 | 100000 | Peak transit decade. |
| `atlantic-slave-trade` | 1800 | 30000 | 50000 | 75000 | UK and US abolition cycles approaching but not enacted. |
| `potosi-silver-mines` | 1800 | 5000 | 10000 | 20000 | Late-colonial decline. |
| `bengal-famine-1770` | 1769 | 3500000 | 5000000 | 6500000 | Drought year; EIC raised land revenue 30%. |
| `bengal-famine-1770` | 1770 | 3500000 | 5000000 | 6500000 | Peak mortality; weavers/spinners worst hit. |
| `chalisa-famine-1783` | 1782 | 3000000 | 4500000 | 6000000 | El Niño drought + revenue extraction. |
| `chalisa-famine-1783` | 1783 | 3000000 | 4500000 | 6000000 | Vikram Samvat year 1840 (chalisa). |
| `chalisa-famine-1783` | 1784 | 1000000 | 2000000 | 3000000 | Tail mortality. |
| `australian-aboriginal-dispossession` | 1788 | 1000 | 5000 | 10000 | Foundation of Sydney; first frontier engagements. |

### 1800–1850

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `atlantic-slave-trade` | 1830 | 25000 | 40000 | 60000 | Cuba and Brazil sustaining trade; British abolition active. |
| `australian-aboriginal-dispossession` | 1830 | 2000 | 5000 | 10000 | Black War (Tasmania) + frontier expansion. |
| `irish-potato-famine` | 1845 | 50000 | 80000 | 150000 | Blight onset year; mortality lagged. |
| `irish-potato-famine` | 1846 | 200000 | 300000 | 400000 | First full failure year. |
| `irish-potato-famine` | 1847 | 250000 | 350000 | 500000 | "Black '47"; peak mortality. |
| `irish-potato-famine` | 1848 | 200000 | 280000 | 400000 | British grain exports continued. |
| `irish-potato-famine` | 1849 | 150000 | 200000 | 300000 | Cholera epidemic compounds famine. |
| `irish-potato-famine` | 1850 | 100000 | 150000 | 200000 | Tail mortality; mass emigration ongoing. |
| `irish-potato-famine` | 1851 | 50000 | 80000 | 120000 | Continued elevated mortality. |
| `irish-potato-famine` | 1852 | 30000 | 50000 | 80000 | Continued. |
| `irish-potato-famine` | 1853 | 20000 | 40000 | 60000 | Recovery phase; emigration continues. |

### 1850–1900

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `taiping-rebellion` | 1850 | 500000 | 1000000 | 1500000 | Onset year; Jintian Uprising. |
| `taiping-rebellion` | 1853 | 1500000 | 2200000 | 3000000 | Capture of Nanjing. |
| `taiping-rebellion` | 1860 | 2000000 | 2500000 | 3500000 | Eastern campaigns peak mortality. |
| `taiping-rebellion` | 1864 | 1500000 | 2000000 | 3000000 | Fall of Nanjing concludes the war. |
| `suez-canal` | 1859 | 5000 | 10000 | 15000 | Construction begins. |
| `suez-canal` | 1865 | 12000 | 15000 | 20000 | Mid-build mortality peak. |
| `suez-canal` | 1869 | 10000 | 12000 | 15000 | Completion year. |
| `us-transcontinental-railroad` | 1865 | 200 | 250 | 400 | Mid-build; Sierra-Nevada tunneling. |
| `us-transcontinental-railroad` | 1869 | 100 | 200 | 300 | Promontory Summit. |
| `congo-free-state` | 1885 | 100000 | 200000 | 400000 | Congo Free State established by Berlin Conference. |
| `congo-free-state` | 1895 | 400000 | 600000 | 1000000 | Rubber-quota system at full operation. |
| `congo-free-state` | 1900 | 500000 | 700000 | 1200000 | Casement and Morel investigations exposing the system. |
| `congo-free-state` | 1908 | 200000 | 350000 | 600000 | Belgian state takes over from Leopold. |
| `panama-canal` | 1885 | 1000 | 1500 | 2500 | French phase; yellow fever and malaria. |
| `panama-canal` | 1900 | 800 | 1200 | 1800 | French failure year; effort transferred. |
| `panama-canal` | 1910 | 200 | 400 | 700 | US phase; Gorgas's mosquito control reducing tropical-disease mortality. |
| `panama-canal` | 1914 | 100 | 200 | 400 | Completion year. |
| `cpr-bc-section` | 1882 | 200 | 600 | 1500 | BC section workforce arrival peak. |
| `cpr-bc-section` | 1885 | 100 | 300 | 800 | Last Spike. |
| `great-famine-india-1876` | 1876 | 2500000 | 4000000 | 5500000 | Drought onset; Lytton's exports continue. |
| `great-famine-india-1876` | 1877 | 2500000 | 4000000 | 5500000 | Peak mortality. |
| `great-famine-india-1876` | 1878 | 600000 | 1000000 | 1500000 | Tail. |
| `ethiopian-famine-1888` | 1888 | 200000 | 250000 | 400000 | Onset; rinderpest cattle plague. |
| `ethiopian-famine-1888` | 1890 | 250000 | 350000 | 500000 | Peak. |
| `ethiopian-famine-1888` | 1892 | 100000 | 200000 | 300000 | Tail. |
| `indian-famine-1896` | 1896 | 2000000 | 2500000 | 4000000 | Onset. |
| `indian-famine-1896` | 1897 | 2000000 | 2500000 | 4000000 | Peak. |

### 1900–1920 — chronic causes start emerging from baseline

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `tobacco-global` | 1900 | 1000 | 5000 | 20000 | Mass production beginning; lag from consumption to mortality. |
| `air-pollution-global` | 1900 | 100000 | 500000 | 2000000 | Significant in industrial cities (London, Pittsburgh, Ruhr). Pre-quantification. |
| `automobiles-collisions` | 1900 | 1000 | 3000 | 6000 | Horse + early-car transition. |
| `wash-global` | 1900 | 5000000 | 10000000 | 20000000 | Pre-sanitation era; cholera, typhoid, diarrhoeal disease endemic globally. |
| `alcohol-global` | 1900 | 500000 | 1000000 | 2000000 | Consumption widespread; quantification poor. |
| `wwi` | 1914 | 2000000 | 2500000 | 3000000 | Marne, Tannenberg, Ypres. |
| `wwi` | 1915 | 2500000 | 3000000 | 4000000 | Gallipoli, Eastern Front mobile war. |
| `wwi` | 1916 | 4000000 | 5000000 | 6000000 | Verdun, Somme. |
| `wwi` | 1917 | 3500000 | 4500000 | 5500000 | Passchendaele, Russian collapse, US entry. |
| `wwi` | 1918 | 5000000 | 6000000 | 8000000 | Spring offensives + 100-Days + Spanish flu compounding. |
| `armenian-genocide-1915` | 1915 | 400000 | 600000 | 800000 | Tehcir Law; death marches into Syrian desert. |
| `armenian-genocide-1915` | 1916 | 300000 | 500000 | 700000 | Continued. |
| `armenian-genocide-1915` | 1917 | 200000 | 300000 | 400000 | Tail. |
| `persian-famine-1917` | 1917 | 500000 | 700000 | 1000000 | WWI occupation + drought. |
| `persian-famine-1917` | 1918 | 700000 | 800000 | 1200000 | Peak mortality. |
| `persian-famine-1917` | 1919 | 300000 | 500000 | 800000 | Tail. |
| `russian-civil-war` | 1917 | 500000 | 1000000 | 1500000 | Onset; civil war + foreign intervention. |
| `russian-civil-war` | 1919 | 1500000 | 2000000 | 3000000 | Peak mortality (typhus, famine, Red/White Terror). |
| `russian-civil-war` | 1921 | 2000000 | 2500000 | 3500000 | Compounded by Russian Famine. |
| `russian-civil-war` | 1922 | 500000 | 800000 | 1200000 | Wrap; Soviet Union founded December. |

### 1920–1940

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `tobacco-global` | 1920 | 50000 | 100000 | 200000 | Rising steeply in rich countries post-WWI. |
| `automobiles-collisions` | 1920 | 30000 | 50000 | 80000 | US alone ~12K. |
| `air-pollution-global` | 1920 | 200000 | 800000 | 2500000 | Industrialization continuing; Great Smog conditions developing. |
| `russian-famine-1921` | 1921 | 2000000 | 2500000 | 3500000 | Volga famine peak. |
| `russian-famine-1921` | 1922 | 1500000 | 2000000 | 3000000 | Tail; Hoover relief intermittently effective. |
| `chinese-civil-war` | 1927 | 100000 | 300000 | 500000 | KMT-CCP split; Northern Expedition. |
| `chinese-civil-war` | 1934 | 200000 | 400000 | 700000 | Long March. |
| `chinese-civil-war` | 1946 | 400000 | 700000 | 1100000 | Resumed full civil war post-WWII. |
| `chinese-civil-war` | 1949 | 300000 | 500000 | 900000 | PRC founding; KMT retreat to Taiwan. |
| `automobiles-collisions` | 1930 | 60000 | 100000 | 150000 | US ~33K by 1930; global motorization. |
| `tobacco-global` | 1930 | 200000 | 350000 | 600000 | 20-year lag from rising consumption. |
| `hawks-nest-tunnel` | 1930 | 200 | 600 | 1000 | Construction begins. |
| `hawks-nest-tunnel` | 1931 | 300 | 700 | 1000 | Construction completion year; deaths spread over 5 years post. |
| `white-sea-baltic-canal` | 1931 | 4000 | 8000 | 12000 | Onset year. |
| `white-sea-baltic-canal` | 1932 | 5000 | 9000 | 15000 | Mid-build. |
| `white-sea-baltic-canal` | 1933 | 3000 | 7000 | 10000 | Completion. |
| `holodomor` | 1932 | 1000000 | 2500000 | 4000000 | Onset; grain seizures. |
| `holodomor` | 1933 | 2500000 | 4500000 | 6000000 | Peak; passport system traps starving farmers in countryside. |
| `second-sino-japanese-war` | 1937 | 1500000 | 2500000 | 3500000 | Marco Polo Bridge incident; Nanking Massacre. |
| `second-sino-japanese-war` | 1942 | 3000000 | 4000000 | 5000000 | Three Alls policy peak. |
| `air-pollution-global` | 1940 | 500000 | 1500000 | 4000000 | Industrial expansion + war production. |
| `tobacco-global` | 1940 | 400000 | 700000 | 1200000 | Rich-country mortality at scale. |

### 1939–1945 (WWII cluster)

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `wwii` | 1939 | 2000000 | 4000000 | 6000000 | Poland; Nazi-Soviet Pact opens. |
| `wwii` | 1940 | 4000000 | 7000000 | 10000000 | France falls; Battle of Britain. |
| `wwii` | 1941 | 8000000 | 12000000 | 16000000 | Barbarossa onset; Holocaust accelerates. |
| `wwii` | 1942 | 12000000 | 16000000 | 20000000 | Wannsee → Operation Reinhard; Stalingrad. |
| `wwii` | 1943 | 14000000 | 18000000 | 22000000 | Peak mortality year. |
| `wwii` | 1944 | 12000000 | 15000000 | 18000000 | Holocaust at industrial scale; Eastern Front. |
| `wwii` | 1945 | 6000000 | 8000000 | 10000000 | Closing campaigns + atomic bombings + early occupation. |
| `nazi-hunger-plan` | 1941 | 500000 | 1000000 | 2000000 | Onset; Wehrmacht rear-area starvation. |
| `nazi-hunger-plan` | 1942 | 1000000 | 2000000 | 3500000 | Peak. |
| `nazi-hunger-plan` | 1943 | 1500000 | 2500000 | 4000000 | Continued; Leningrad starvation 1941–43. |
| `nazi-hunger-plan` | 1944 | 1000000 | 1500000 | 2500000 | Tail. |
| `burma-siam-railway` | 1942 | 30000 | 50000 | 70000 | Construction onset. |
| `burma-siam-railway` | 1943 | 60000 | 70000 | 90000 | Completion year; "speedo" period. |
| `bengal-famine-1943` | 1943 | 1500000 | 2000000 | 2700000 | Onset of mass starvation; cyclone + denial policy. |
| `bengal-famine-1943` | 1944 | 600000 | 1000000 | 1500000 | Tail; relief reluctantly arriving. |
| `automobiles-collisions` | 1940 | 100000 | 150000 | 220000 | Depressed by war; US ~34K. |

### 1945–1960

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `nuclear-fallout-global` | 1945 | 500 | 2000 | 5000 | Trinity + Hiroshima + Nagasaki direct deaths excluded; this row tracks fallout-attributable cancer baseline. |
| `nuclear-fallout-global` | 1955 | 5000 | 15000 | 30000 | Castle Bravo (1954) and SUNSHINE-era exposure starting to register. |
| `nuclear-fallout-global` | 1965 | 30000 | 60000 | 120000 | Atmospheric-test peak still echoing. |
| `automobiles-collisions` | 1950 | 200000 | 250000 | 400000 | Global motorization accelerating. |
| `tobacco-global` | 1950 | 800000 | 1000000 | 1500000 | 20-year lag from WWII-era peak consumption. |
| `air-pollution-global` | 1950 | 800000 | 1500000 | 3500000 | London smog 1952: 12K in single event. |
| `alcohol-global` | 1950 | 800000 | 1000000 | 1500000 | Global consumption rising. |
| `wash-global` | 1950 | 4000000 | 7000000 | 12000000 | Decline begins as rich-country sanitation completes. |
| `korean-war` | 1950 | 800000 | 1000000 | 1300000 | Onset; rapid territorial swings. |
| `korean-war` | 1951 | 900000 | 1100000 | 1400000 | Peak mortality; LeMay's bombing of every Northern city. |
| `korean-war` | 1952 | 700000 | 900000 | 1200000 | Stalemate at the 38th. |
| `korean-war` | 1953 | 600000 | 700000 | 900000 | Armistice year. |
| `vietnam-war` | 1955 | 30000 | 50000 | 80000 | First Indochina war already concluded; partition mortality. |
| `vietnam-war` | 1960 | 30000 | 50000 | 80000 | NLF founded. |
| `great-leap-forward-famine` | 1959 | 5000000 | 10000000 | 15000000 | Onset year; backyard furnaces + grain over-procurement. |
| `great-leap-forward-famine` | 1960 | 10000000 | 15300000 | 22000000 | Peak mortality year. |
| `great-leap-forward-famine` | 1961 | 7000000 | 11000000 | 17000000 | Continued; partial reversal under Liu Shaoqi later. |

### 1960–1980

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `automobiles-collisions` | 1960 | 250000 | 350000 | 500000 | Rapid global expansion. |
| `tobacco-global` | 1960 | 1200000 | 1750000 | 2500000 | Lag from 1940s–50s peak consumption. |
| `lead-global` | 1960 | 200000 | 500000 | 1000000 | Leaded gasoline at peak. |
| `air-pollution-global` | 1960 | 1500000 | 3000000 | 5000000 | Industrial expansion globally. |
| `vietnam-war` | 1965 | 100000 | 150000 | 250000 | US escalation; Operation Rolling Thunder. |
| `vietnam-war` | 1968 | 250000 | 350000 | 500000 | Tet, peak US troop presence. |
| `vietnam-war` | 1972 | 150000 | 200000 | 300000 | Linebacker, Easter Offensive. |
| `vietnam-war` | 1975 | 100000 | 150000 | 250000 | Fall of Saigon. |
| `agent-orange` | 1961 | 20000 | 30000 | 40000 | Onset of Operation Ranch Hand. |
| `agent-orange` | 1968 | 50000 | 60000 | 80000 | Spraying peak (~3M gallons/yr). |
| `agent-orange` | 1971 | 30000 | 40000 | 50000 | Spraying ends; mortality continues for decades. |
| `automobiles-collisions` | 1970 | 350000 | 450000 | 600000 | OPEC crisis approaching. |
| `tobacco-global` | 1970 | 2000000 | 2500000 | 3500000 | LMIC consumption rising. |
| `banqiao-dam-1975` | 1975 | 85000 | 171000 | 240000 | Single-event total in collapse year. |

### 1980–2000

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `automobiles-collisions` | 1980 | 450000 | 600000 | 800000 | LMIC motorization accelerating. |
| `tobacco-global` | 1980 | 2500000 | 3000000 | 4500000 | LMIC mortality emerging. |
| `bhopal-1984` | 1984 | 7000 | 10000 | 15000 | Acute event toll on December 3 night + immediate aftermath. |
| `bhopal-1984` | 1985 | 1000 | 2000 | 3000 | First-year sequelae. |
| `bhopal-1984` | 2000 | 500 | 800 | 1500 | Ongoing exposure mortality (~1/day). |
| `bhopal-1984` | 2024 | 300 | 500 | 1000 | Continuing sequelae. |
| `chernobyl-1986` | 1986 | 31 | 1000 | 5000 | Acute deaths + emergency-worker cohort. |
| `chernobyl-1986` | 2000 | 200 | 800 | 3000 | Cancer cohort registering. |
| `chernobyl-1986` | 2024 | 100 | 400 | 1500 | Continuing thyroid + leukemia attribution. |
| `automobiles-collisions` | 1990 | 700000 | 900000 | 1200000 | Global toll. |
| `tobacco-global` | 1990 | 3500000 | 4000000 | 5500000 | GBD reliable data begins. |
| `air-pollution-global` | 1990 | 3000000 | 3500000 | 4500000 | GBD baseline. |
| `alcohol-global` | 1990 | 1700000 | 2000000 | 2500000 | GBD baseline. |
| `lead-global` | 1990 | 800000 | 1200000 | 2000000 | Leaded gasoline still widespread in LMICs. |
| `wash-global` | 1990 | 2500000 | 3000000 | 4000000 | Declining from higher historical levels. |
| `suicide-global` | 1990 | 700000 | 800000 | 900000 | Slight decline relative to subsequent years. |
| `iraq-sanctions-1990-2003` | 1991 | 30000 | 60000 | 100000 | Sanctions imposed August 1990; first full year. |
| `iraq-sanctions-1990-2003` | 1996 | 50000 | 90000 | 150000 | Peak child mortality (UNICEF surveys). |
| `iraq-sanctions-1990-2003` | 2003 | 30000 | 50000 | 80000 | Final year before invasion. |
| `north-korean-famine` | 1994 | 400000 | 600000 | 900000 | Onset; floods compound Military-First. |
| `north-korean-famine` | 1996 | 700000 | 900000 | 1200000 | Peak. |
| `north-korean-famine` | 1998 | 300000 | 500000 | 800000 | Tail. |
| `rwandan-genocide-1994` | 1994 | 500000 | 800000 | 1000000 | ~100 days; entire annual toll in three months. |
| `second-congo-war` | 1998 | 600000 | 1000000 | 1300000 | Onset. |
| `second-congo-war` | 2001 | 1200000 | 1500000 | 1800000 | Peak; disease + starvation. |
| `second-congo-war` | 2003 | 800000 | 1000000 | 1300000 | Wrap-up year. |
| `opioid-overdose-us` | 1996 | 8000 | 12000 | 18000 | OxyContin launches; Purdue marketing campaign. |
| `opioid-overdose-us` | 2000 | 12000 | 17000 | 25000 | Pre-fentanyl phase. |

### 2000–2010

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `automobiles-collisions` | 2000 | 1000000 | 1160000 | 1400000 | Global toll. |
| `tobacco-global` | 2000 | 4500000 | 5000000 | 6500000 | LMIC pivot in marketing. |
| `air-pollution-global` | 2000 | 4500000 | 6800000 | 9000000 | Outdoor 4.2M + indoor 2.6M ≈ 6.8M. |
| `alcohol-global` | 2000 | 2000000 | 2300000 | 3000000 | Continued rise. |
| `lead-global` | 2000 | 1000000 | 1500000 | 2500000 | WHO conservative figure. |
| `wash-global` | 2000 | 1800000 | 2200000 | 3200000 | Declining trend. |
| `suicide-global` | 2000 | 700000 | 762000 | 850000 | Slight rise from 1990. |
| `asbestos-global` | 2000 | 150000 | 200000 | 300000 | Mesothelioma cohorts emerging from 1960s exposure. |
| `iatrogenic-us` | 2000 | 22000 | 100000 | 250000 | IOM "To Err Is Human" report (1999) framed the figures. |
| `iraq-war-2003` | 2003 | 20000 | 60000 | 150000 | Invasion + Fallujah + early occupation. |
| `iraq-war-2003` | 2006 | 30000 | 100000 | 250000 | Sectarian-violence peak. |
| `iraq-war-2003` | 2008 | 15000 | 50000 | 120000 | Surge / Awakening; declining. |
| `iraq-war-2003` | 2011 | 8000 | 20000 | 50000 | US withdrawal year. |
| `european-heat-2003` | 2003 | 50000 | 70000 | 80000 | Single-event toll; Robine 2008. |

### 2010–2020

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `automobiles-collisions` | 2010 | 1100000 | 1250000 | 1500000 | Global toll. |
| `tobacco-global` | 2010 | 5500000 | 6000000 | 8000000 | Continued LMIC ramp. |
| `uk-austerity-2010-2019` | 2010 | 19000 | 26200 | 33500 | Onset; 2010 Comprehensive Spending Review issued. |
| `uk-austerity-2010-2019` | 2015 | 19000 | 26200 | 33500 | Mid-period; Marmot review 2020 anchors estimate. |
| `uk-austerity-2010-2019` | 2019 | 19000 | 26200 | 33500 | Pre-COVID baseline; austerity-attributable mortality continuing. |
| `greek-austerity-2010-2018` | 2010 | 3000 | 6000 | 11000 | Onset; first MoU. |
| `greek-austerity-2010-2018` | 2014 | 4000 | 8000 | 13000 | Peak healthcare-cut mortality. |
| `greek-austerity-2010-2018` | 2018 | 3000 | 6000 | 11000 | Closure of formal Troika program. |
| `syrian-civil-war` | 2011 | 5000 | 10000 | 20000 | Onset; protests militarize. |
| `syrian-civil-war` | 2013 | 60000 | 80000 | 120000 | Sarin attacks; civilian-bombing peak. |
| `syrian-civil-war` | 2016 | 50000 | 70000 | 100000 | Aleppo. |
| `syrian-civil-war` | 2020 | 20000 | 30000 | 50000 | Frontlines stabilize; Idlib pocket. |
| `yemen-war` | 2014 | 10000 | 20000 | 35000 | Onset; Houthi advance. |
| `yemen-war` | 2018 | 50000 | 80000 | 120000 | Hodeidah; cholera epidemic. |
| `yemen-war` | 2021 | 40000 | 70000 | 110000 | Continuing famine + blockade attribution. |
| `yemen-blockade` | 2015 | — | — | — | Blockade imposed; mortality folded into `yemen-war`'s indirect-cause share. |
| `indian-heat-2015` | 2015 | 2000 | 2500 | 3000 | Single-event toll. |
| `neom-vision-2030` | 2017 | 1500 | 2600 | 5000 | Onset of construction phase; ITV documentary 2024 anchors range. |
| `neom-vision-2030` | 2024 | 2500 | 3500 | 8000 | Continued; 21K cumulative reported. |
| `tobacco-global` | 2019 | 7500000 | 8700000 | 10000000 | WHO 2024 figure. |
| `air-pollution-global` | 2019 | 4500000 | 6700000 | 9500000 | Outdoor + indoor; Harvard/UCL fossil-fuel-PM2.5: 8.7M. |
| `lead-global` | 2019 | 1500000 | 5500000 | 7000000 | Lancet 2023 figure (cardiovascular). |
| `alcohol-global` | 2019 | 2200000 | 2600000 | 3200000 | WHO 2019. |
| `wash-global` | 2019 | 1100000 | 1400000 | 1800000 | Continued decline. |
| `suicide-global` | 2019 | 650000 | 727000 | 800000 | WHO 2021. |
| `automobiles-collisions` | 2019 | 1050000 | 1190000 | 1400000 | WHO 2021. |
| `asbestos-global` | 2019 | 200000 | 255000 | 320000 | WHO. |
| `opioid-overdose-us` | 2019 | 90000 | 109000 | 130000 | GBD 2017 + fentanyl ramp. |
| `pesticides-global` | 2019 | 8000 | 11000 | 15000 | Acute (likely undercount). |

### 2020–present

| taxonomy_id | year | annual_low | annual_mid | annual_high | notes |
|---|---|---|---|---|---|
| `automobiles-collisions` | 2021 | 1050000 | 1190000 | 1400000 | Continuing baseline. |
| `tobacco-global` | 2021 | 7800000 | 8800000 | 10000000 | Continuing. |
| `air-pollution-global` | 2021 | 4500000 | 6700000 | 9500000 | Continuing. |
| `suicide-global` | 2021 | 650000 | 727000 | 800000 | Continuing. |
| `russia-ukraine-war` | 2022 | 25000 | 60000 | 120000 | Onset; Bucha; Mariupol. |
| `russia-ukraine-war` | 2023 | 30000 | 80000 | 150000 | Bakhmut; Avdiivka. |
| `russia-ukraine-war` | 2024 | 40000 | 90000 | 180000 | Continued attrition. |
| `gaza-war-2023` | 2023 | 10000 | 18000 | 30000 | Onset October 7 onward. |
| `gaza-war-2023` | 2024 | 20000 | 32000 | 50000 | Continued operations. |
| `european-heat-2022` | 2022 | 53000 | 61000 | 70000 | Single-event toll; Ballester 2023. |
| `air-pollution-global` | 2023 | 4800000 | 6800000 | 9700000 | NCD component rising. |
| `tobacco-global` | 2024 | 7800000 | 8700000 | 10500000 | WHO 2024. |
| `air-pollution-global` | 2024 | 4800000 | 6800000 | 9800000 | Continuing trajectory. |
| `automobiles-collisions` | 2024 | 1050000 | 1190000 | 1400000 | Continuing. |
| `lead-global` | 2024 | 1500000 | 5500000 | 7000000 | Continuing per Lancet 2023 methodology. |
| `alcohol-global` | 2024 | 2200000 | 2600000 | 3200000 | Continuing per WHO. |
| `suicide-global` | 2024 | 650000 | 727000 | 800000 | Continuing per WHO. |
| `opioid-overdose-us` | 2024 | 80000 | 100000 | 120000 | Fentanyl-dominant phase. |
| `wash-global` | 2024 | 1000000 | 1400000 | 1800000 | Continuing. |
| `asbestos-global` | 2024 | 200000 | 255000 | 320000 | Continuing. |
| `pesticides-global` | 2024 | 9000 | 11000 | 15000 | Continuing acute toll. |

---

## AGGREGATE ANNUAL TOTALS BY ERA (derived analytical view)

These are additive across all concurrent causes. Double-counting is minimised but some overlap exists (war deaths that are also famine deaths, climate deaths counted under air pollution). The parser computes this from the per-year rows above and prints a warning when these documentation values disagree with computed totals by more than 10%. Authoritative source is the per-year rows.

| Era | Pseudomurder annual toll (est.) | Dominant category | World population |
|---|---|---|---|
| 1500 | ~100K–500K/yr | Conquest, slavery, extraction | ~500M |
| 1600 | ~200K–500K/yr | Slavery, war, extraction | ~550M |
| 1700 | ~300K–1M/yr | Slavery, colonial famine, war | ~680M |
| 1800 | ~500K–2M/yr | Colonial famine, slavery, war, early industry | ~1B |
| 1850 | ~1–3M/yr | Famine, war, extraction, early pollution | ~1.2B |
| 1900 | ~2–5M/yr | War, famine, early tobacco, early cars, WASH | ~1.6B |
| 1920 | ~3–6M/yr | War aftermath, famine, tobacco rising, cars | ~1.9B |
| 1940 | ~12–15M/yr (WWII peak) | War, famine, Holocaust, tobacco, pollution | ~2.3B |
| 1950 | ~5–8M/yr | Korea, tobacco, pollution, cars, WASH | ~2.5B |
| 1960 | ~8–12M/yr (Great Leap Forward peak) | Famine, tobacco, pollution, Vietnam, cars | ~3B |
| 1970 | ~8–12M/yr | War, tobacco, pollution, cars, extraction | ~3.7B |
| 1980 | ~12–16M/yr | Tobacco, pollution, alcohol, WASH, cars, war | ~4.4B |
| 1990 | ~18–24M/yr | Tobacco, pollution, alcohol, lead, WASH, cars, war, HIV | ~5.3B |
| 2000 | ~25–35M/yr | All slow-violence categories at scale + war + occupational | ~6.1B |
| 2010 | ~30–40M/yr | All categories + austerity + opioids + climate acceleration | ~6.9B |
| 2019 | ~36–48M/yr | All categories at documented modern levels | ~7.7B |
| 2024 | ~36–48M+/yr | All categories + new wars + climate intensification | ~8.1B |

---

## NOTES

1. **Pre-1900 figures are highly uncertain.** Air pollution, alcohol, occupational, and WASH deaths were massive but unquantified. The totals above are conservative.
2. **The curve is not just population growth.** Per-capita pseudomurder rate also increased through industrialization (more pollution, more cars, more tobacco, more occupational exposure) before partially declining in rich countries post-1970 while shifting to LMICs.
3. **GBD data (1990–present) is the most reliable segment.** Pre-1990 figures are reconstructed from fragmentary sources.
4. **War creates spikes; slow violence creates the baseline.** The 1940s spike (WWII) and 1959–61 spike (Great Leap Forward) are dramatic, but by 2000 the baseline chronic toll exceeds any war year except the worst of WWII.
5. **The most important finding for the timeline visualization:** by ~1980 the annual chronic pseudomurder toll (tobacco + air + alcohol + lead + WASH + cars + occupational) permanently exceeded the average annual toll of WWII (~12M/yr). The chronic toll has never dropped back below that level. We have been living inside a permanent WWII-scale catastrophe for 45 years, and it is accelerating.
6. **Coverage is intentionally sparse where data is.** Phase 2 will densify per-year coverage for chronic causes (currently decadal markers) and add per-year rows for each year of the long event windows. The schema permits sparse rows; the renderer interpolates.

---

*"We must draw the line."*
