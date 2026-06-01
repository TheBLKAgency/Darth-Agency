# The Atlas of Vethara

*An Earth-sized hex world, derived from the source map and rendered by
[`build_world.py`](build_world.py). Every figure below is computed from the map,
not hand-waved — re-run the pipeline and the atlas numbers move with the art.*

![Labeled world map](render/atlas_labeled.png)

---

## 1 · The World at a Glance

| Property | Value | Earth |
|---|---:|---:|
| Equatorial circumference | **24,900 mi** (40,073 km) | 24,901 mi |
| Radius | **3,963 mi** (6,378 km) | 3,959 mi |
| Diameter | **7,926 mi** | 7,918 mi |
| Surface area | **197,355,313 mi²** | 196,940,000 mi² |
| Land fraction | **35.1%** (81.4M mi²) | 29.2% |
| Ocean fraction | **54.9%** | 70.8% |
| Permanent ice / cap fraction | **10.0%** | ~10% |
| Hexes around the equator | **200** | — |
| Area per hex | **13,424 mi²** (34,767 km²) | — |
| Total surface hexes (≈) | **14,700** | — |

Vethara is, to within a rounding error, **the same size as Earth** — a
coincidence baked into the grid: the hex pitch of **124.5 miles** times **200
hexes around** gives 24,900 miles, and 24,901 ÷ 200 = 124.5. Whoever drew the
grid sized it to Earth on purpose.

The important *difference* from Earth is the **distribution** of that land.
Earth's continents huddle in the northern hemisphere; Vethara's do the
opposite. A single great **southern supercontinent** dominates the map, and the
northern half of the world is mostly open water. That one fact drives almost
everything else — the climate, the currents, the ice, and where life (and
civilization) can get a foothold.

---

## 2 · The Hex Grid & Scale

The world is tiled in **flat-top hexagons**, the same grid printed faintly on
the source map (confirmed by frequency analysis: a ~20 px column pitch on the
4,000 px-wide map → 200 columns; a √3 : 1 horizontal-to-vertical period ratio →
flat-top orientation).

```
            ___                 across-flats  (W)  = 124.5 mi   ← "side to side"
           /   \                across-corners(D)  = 143.8 mi
          /     \               edge length   (s)  =  71.9 mi
          \     /               hex area           = 13,424 mi²
           \___/                a day's hard march ≈ ⅕ of a hex
```

- **One hex ≈ 124.5 mi across** — about the distance from London to the edge of
  Wales, or a 5–6 day march for a pre-industrial army, or a single day's sail
  with a fair wind.
- **A hex is ~13,400 mi²** — roughly the size of a small nation (Belgium is
  11,800 mi²; Maryland is 12,400 mi²). Each hex is a *region*, not a county.
- The grid is laid over an **equirectangular** projection, so hexes near the
  poles are stretched east–west on the flat map; on the globe they are regular.

> **Designer's note on "side to side."** I read your 124.5 mi as the
> **across-flats** width and confirmed **~200 hexes around the equator** from the
> printed grid. That yields an Earth-sized planet (24,900 mi around). If you
> instead meant 124.5 mi as the *edge length* or *corner-to-corner* distance,
> say so and I'll rescale every figure in one pass — it's a single constant in
> `build_world.py`.

---

## 3 · The Globe

![Globe view of Vethara](render/globe_primary.png)

Three orthographic "satellite" hemispheres are rendered to
`render/globe_primary.png`, `globe_east.png`, and `globe_west.png`. The
land-dominated face (above) is centered over the supercontinent; the opposing
face is almost entirely the world ocean — a true **water hemisphere**, like
Earth's Pacific side but more extreme.

---

## 4 · Continents & Landmasses

Eleven distinct landmasses survive the coastline threshold. Five are
continental; the rest are large islands and island groups.

| Landmass | Class | Area (mi²) | Latitude span | Character |
|---|---|---:|---|---|
| **Morivek** | Supercontinent | 52,164,149 | 81°S → 28°N | The world-spine; pole to tropics |
| **Dornethys** | Continent | 8,470,298 | 21°N → 71°N | Northern, cold-temperate to boreal |
| **Marnyamar** | Continent | 7,866,236 | 16°S → 51°N | Long western meridional land |
| **Caelaudane** | Continent | 5,772,152 | 9°N → 56°N | Far-western, temperate |
| **Veluholt** | Continent | 4,926,465 | 29°N → 65°N | Northern, beside Morivek |
| Ithereiloth | Island | 335,590 | 66–72°N | High-arctic island |
| Itheravek | Island | 322,167 | 54–59°N | Cold northern island |
| Zephetane | Island | 214,778 | 50–59°N | North-temperate island |

### Morivek — the Supercontinent
At **52 million mi²**, Morivek is larger than all of Earth's land combined and
holds roughly **two-thirds of Vethara's continent**. It reaches from **81°S**
(buried under the southern ice sheet) all the way across the equator to **28°N**.
A landmass this size generates its own weather: a brutal **continental
interior** with scorching summers and frozen winters, a true **monsoon** where
the tropical north pulls in oceanic moisture each summer, and vast **rain-shadow
deserts and steppes** behind its mountain spines. Its sheer meridional reach
means a traveler crossing it walks from polar glacier to rainforest without ever
seeing the sea. This is where the great empires will rise and the great deserts
will swallow them.

### Dornethys, Veluholt & the Northern Continents
The northern landmasses (**Dornethys**, **Veluholt**, plus **Marnyamar's** and
**Caelaudane's** northern reaches) sit in the cold-temperate and boreal belts.
Expect **taiga, fjorded coasts, long winters, and short fierce summers** — a
Scandinavian / Canadian-Shield world of timber, fur, iron, and seafaring
peoples. Because the north is mostly ocean, these coasts are **maritime and
storm-lashed**, milder than their latitude suggests.

### Marnyamar & Caelaudane — the Western Lands
These two long, north–south continents on the western hemisphere act as
**climate ladders**: a single continent passing through tropical, subtropical,
Mediterranean, and temperate zones from south to north. Their west coasts catch
the prevailing **westerlies** (wet, green); their east coasts and interiors lie
in rain shadow (dry). Marnyamar even dips a toe across the equator (16°S),
giving it a tropical southern tip.

---

## 5 · Oceans & Seas

| Body | Area (mi²) | Notes |
|---|---:|---|
| **The Ossosca Expanse** | 124,879,846 | The single connected world ocean |
| **The Ossawyn Ocean** | 563,792 | Enclosed cold southern sea |

Vethara has essentially **one world ocean — the Ossosca Expanse** — wrapping the
planet and reaching its greatest, emptiest width across the northern and Pacific-
like hemispheres. For navigation and lore it is best understood as several
**named basins** of one connected sea:

- **The Northern Ossosca** — the wide, cold, island-strewn northern waters
  between Dornethys, Veluholt, and Caelaudane. The world's great fishing
  grounds and the highway of the northern seafarers.
- **The Equatorial Belt** — warm, doldrum-prone waters along 0°, the trade-wind
  crossing between the western continents and Morivek.
- **The Southern Ocean & Ossawyn** — cold circumpolar water ringing Morivek's
  icy south, including the semi-enclosed **Ossawyn**, frozen much of the year.

A near-unbroken **circumpolar current** can run around the southern ocean
wherever Morivek's coast permits, much like Earth's Antarctic Circumpolar
Current — a cold, storm-wracked, west-wind-driven conveyor that isolates the
south and refrigerates the planet.

---

## 6 · Mountains & Highlands

Highland clusters (elevation index > 0.6) resolve into 17 ranges; the largest:

| Range | Span | Highest peak | Region |
|---|---:|---:|---|
| **The Sahovek Spires** | 6,350 mi | 22,000 ft | Southern Morivek |
| **The Sahatane Spires** | 2,228 mi | 21,540 ft | Far-south Morivek |
| **The Ulthaevek Mountains** | 3,611 mi | 21,940 ft | Equatorial Marnyamar |
| **The Lyryatane Massif** | 2,516 mi | 21,820 ft | Eastern tropics |
| **The Moraespire Spires** | 2,366 mi | 21,500 ft | Northern Dornethys |
| **The Tharnaeria Range** | 3,237 mi | 20,020 ft | Southern Morivek |
| **The Zephoaria Heights** | 1,370 mi | 21,680 ft | Far-western Caelaudane |
| **The Yreirim Spires** | 1,370 mi | 21,580 ft | Equatorial Morivek |

The **Sahovek Spires** are Vethara's Himalaya — a 6,000-mile cordillera along
southern Morivek with **22,000-ft** peaks, casting an enormous **rain shadow**
that produces the supercontinent's great interior deserts and steppes. Peaks top
out around 20,000–22,000 ft (lower than Everest's 29,000 — a slightly gentler
orogeny), which keeps even high passes seasonally crossable and makes mountain
kingdoms viable.

---

## 7 · Rivers & Drainage

Major rivers are traced by steepest-descent from the highland sources to the
sea. The longest:

| River | Length | Mouth → Source |
|---|---:|---|
| **Moreishal** | 3,610 mi | 19°W,37°S → 3°W,50°S |
| **Korewatch** | 3,237 mi | 12°W,38°N → 32°W,41°N |
| **Pyrarim** | 3,237 mi | 35°W,27°S → 15°W,8°S |
| **Caelaegard** | 3,237 mi | 105°E,7°S → 105°E,17°S |
| **Nimauheim** | 3,112 mi | 161°W,63°S → 179°W,52°S |
| **Breauvond** | 2,739 mi | 35°E,15°N → 55°E,10°N |
| **Hesheholt** | 2,614 mi | 17°W,54°N → 37°W,55°N |

The **Moreishal** (3,600 mi) is the Nile/Amazon of this world — a continental
artery draining Morivek's southern highlands to the sea. River valleys like the
Moreishal, Pyrarim, and Breauvond are where the **first cradle civilizations**
should appear: reliable water, annual floods, alluvial soil, and natural trade
corridors. Full hex-by-hex courses are stored in
[`data/regions.json`](data/regions.json) under `rivers`.

---

## 8 · Climate & Atmosphere

Vethara spins prograde with an Earth-like axial tilt (assume ~23°), so it has
the same **three-cell** circulation per hemisphere. With latitude alone setting
the bands and the supercontinent warping them, the pattern is:

```
  90°N  ┌─ Polar cell ────────  POLAR EASTERLIES   → ice, polar desert
  60°N  ├─ Ferrel cell ───────  WESTERLIES (wet W coasts)
  30°N  ├─ Hadley cell ───────  SUBTROPICAL HIGHS  → deserts, Mediterranean
   0°   ├─ ITCZ ──────────────  TRADE WINDS / doldrums → rainforest
  30°S  ├─ Hadley cell ───────  SUBTROPICAL HIGHS  → Morivek's great deserts
  60°S  ├─ Ferrel cell ───────  WESTERLIES (roaring, over open ocean)
  90°S  └─ Polar cell ────────  the southern ice sheet on Morivek
```

**Climate bands by land area** (computed):

| Band | Land hexes | Share of land |
|---|---:|---:|
| Cool-temperate (45–60°) | 1,548 | 26% |
| Temperate (32–45°) | 1,044 | 17% |
| Subtropical (18–32°) | 956 | 16% |
| Subpolar (60–72°) | 706 | 12% |
| Equatorial (<8°) | 701 | 12% |
| Tropical (8–18°) | 664 | 11% |
| Polar (>72°) | 448 | 7% |

![Climate bands](render/climate_map.png)

### What the supercontinent does to the weather
- **Monsoons.** Morivek's tropical north heats fast in summer, drops pressure,
  and **sucks in oceanic moisture** — a strong wet-summer/dry-winter monsoon on
  its northern and eastern flanks.
- **Continental extremes.** The deep interior is far from any sea: think
  Mongolia/Central-Asia — **+40°C summers, −40°C winters**, low rainfall,
  endless steppe.
- **Rain-shadow deserts.** Behind the Sahovek and Tharnaeria ranges, descending
  air bakes the land into **Vethara's largest deserts** (the model marks these
  as arid highlands/steppe — see §9).
- **Cold south.** Because land sits *on* the south pole, Vethara grows a true
  **continental ice sheet** (not just sea ice), making the planet colder overall
  than its land area would suggest and driving strong equator-to-pole winds.

### Ocean currents (inferred)
Warm western-boundary currents run **poleward** along the east coasts of
Marnyamar and Caelaudane (Gulf-Stream analogues, warming the north); cold
currents run **equatorward** along west coasts, upwelling nutrients and seeding
**coastal deserts + rich fisheries**. A **southern circumpolar current** rings
the icy supercontinent.

---

## 9 · Biomes & Ecology

Per-hex biomes (latitude band × elevation × source greenness/aridity):

![Biome map](render/biome_map.png)

| Biome | Area (mi²) | Share of land |
|---|---:|---:|
| Boreal Forest (Taiga) | 17,880,768 | 22% |
| Temperate Forest | 15,813,472 | 19% |
| Montane Highlands | 9,235,712 | 11% |
| Subtropical Forest | 7,879,888 | 10% |
| Tropical Rainforest | 6,577,760 | 8% |
| Tropical Seasonal Forest | 5,919,984 | 7% |
| Polar Desert | 4,389,648 | 5% |
| Alpine / High Mountain | 3,449,968 | 4% |
| Hot Desert | 2,872,736 | 4% |
| Mediterranean Scrub | 2,725,072 | 3% |
| Temperate Grassland / Steppe | 1,959,904 | 2% |
| Glacier / Ice Cap | 1,624,304 | 2% |
| Tropical Savanna | 818,864 | 1% |
| Tropical Wet Plains / Tundra / Cold Steppe | ~295,000 | <1% |

Vethara reads as a **green, forested, water-rich world** — boreal and temperate
forests alone cover 41% of the land. Aridity is modeled from the source greenness
plus two physical drivers: the **subtropical high-pressure belt** (~15–35°) and
**continentality** (deep interiors in rain shadow). That puts the **hot deserts,
Mediterranean scrub, and steppe** where they belong — the subtropical interiors
and the lee of the great ranges — for **~10% arid land** in total. Want a harsher,
Dune-like world? The aridity weights and biome thresholds are a few tunable
numbers in `classify_pixels()` / `biome_for()`.

**Ecological regions to play with:**
- **The Great Taiga** (northern continents) — timber, fur, amber, reindeer-herder
  cultures, long-ship raiders.
- **The Morivek Rainforest Belt** (equatorial north) — biodiversity, disease,
  river-mouth trade cities, "lost cities in the green."
- **The Interior Highlands & Steppe** (central Morivek) — horse nomads, caravan
  routes, walled oasis cities, the eternal friction between steppe and sown.
- **The Mediterranean West** (Marnyamar/Caelaudane mid-latitudes) — olive-and-
  vine city-states, the classical/maritime cradle.
- **The Southern Ice** — the unknown, the frozen frontier, the place expeditions
  don't come back from.

---

## 10 · The Cryosphere

Ice covers **~10%** of the surface — split between the **southern continental ice
sheet** on Morivek's pole-reaching tail (glacier + ice cap, ~1.8M mi²) and
extensive **sea ice** (~23M mi² seasonally) ringing both poles. Because the
south pole is *land*, the southern sheet is thick and permanent (Antarctica-
like), while the **water north** freezes and thaws as a seasonal sea-ice lid
(Arctic-like). This asymmetry — frozen-continent south, frozen-ocean north — is
one of Vethara's signature features and a rich source of plot: ice roads,
trapped fleets, glacial meltwater rivers, and a south that hides whatever you
want buried under a mile of ice.

---

## 11 · Political Geography — the Nations of Vethara

Forty-six **nations** are generated on top of the physical geography. They are
grown from habitability-weighted **capital seeds** (favoring lowlands, rivers,
coasts, and temperate–tropical climates) by a **cost-based flood-fill**: it is
cheap to expand across fertile lowland and expensive to push over mountains and
deserts, so **borders settle naturally onto ranges, drylands, and coastlines** —
exactly where real frontiers tend to fall. About **95% of the land** is claimed;
the remaining **~5%** (deep desert, high mountain, polar waste) stays **unclaimed
frontier**.

![Political map](render/political_map.png)

| | |
|---|---:|
| Nations | **46** |
| Claimed land hexes | 5,776 (~77.5M mi²) |
| Frontier / wilderness hexes | 291 |
| Coastal powers | 46 |

**Cultures, read from the land each nation holds:**

| Culture | Nations | Where |
|---|---:|---|
| Temperate farming realms | 24 | the well-watered mid-latitudes — the agrarian heartlands |
| Boreal timber & fur folk | 9 | the northern taiga; long winters, longships, furs |
| Jungle river city-states | 9 | Morivek's tropical north & equatorial coasts |
| Highland clans | 2 | the high massifs — fortress kingdoms |
| Desert caravan realms | 2 | the subtropical drylands — oasis & caravan powers |

**The great powers (by area):**

| Nation | Area (mi²) | Government | Heartland |
|---|---:|---|---|
| The Dornyareth Kingdom | 6,255,402 | Kingdom | Boreal north |
| The Tesidane Kingdom | 4,201,590 | Kingdom | Boreal north |
| The Grimamar Duchy | 4,040,507 | Duchy | Temperate forest |
| Republic of Ishaereach | 3,933,118 | Republic | Temperate forest |
| The Nimautane Mountain Clans | 3,866,000 | Mountain Clans | Highland |
| The Eldirim Kingdom | 3,839,153 | Kingdom | Boreal north |
| The Dunyaholt Kingdom | 3,355,903 | Kingdom | Tropical rainforest |
| The Lyraugard Duchy | 3,302,208 | Duchy | Subtropical forest |

The full roster — every nation's capital coordinates, dominant biome, climate,
mean elevation, coastal/landlocked status, color, neighbors, and complete hex
membership — lives in [`data/nations.json`](data/nations.json). Each land hex in
`hexes.json` also carries its `nation` id (or `null` for frontier), so you can
query "who owns this hex" directly. Because the generator is deterministic, the
same map always yields the same nations; **rename and re-flavor freely** — the
*shapes* and *border logic* are the durable part.

> **Tuning the politics.** `build_nations()` exposes the levers: `target` (how
> many nations to seed), `dmin_deg` (minimum spacing → bigger vs. smaller
> states), and `CAP` (how far a nation can project power before land becomes
> frontier). Drop `CAP` for a fragmented, frontier-heavy world; raise `target`
> for a crowded patchwork of small states.

---

## 12 · Trade & Travel — Roads and Sea Lanes

With nations placed, a **trade network** is grown over them. **Land roads** are
least-cost paths from each capital to its neighbors' capitals — cheap along
river valleys and lowlands, expensive over mountains and deserts — so the road
graph naturally threads the passes and follows the rivers. **Sea lanes** connect
each port to its nearest neighbors across open water. The result: **58 roads**
(~119,000 road-miles) and **73 sea lanes** (~147,000 sea-miles) linking 46 ports.

![Trade routes](render/routes_map.png)

**Great trade hubs** (most-connected capitals — the natural crossroads where
wealth, power, and intrigue concentrate):

| Hub | Connections | Why it matters |
|---|---:|---|
| The Ulthyareth Republic | 10 | The central exchange of the world's roads & lanes |
| The Isharia Oasis League | 8 | Desert crossroads — caravans converge on the oases |
| The Koraewatch Emirate | 8 | Gateway between the drylands and the sea |
| The Koryawuld Republic | 8 | Maritime hub of its basin |
| The Vandeitane Duchy | 8 | Inland road junction |

**The great highways & lanes:**
- **Longest road** — the Dunoatane City-States ↔ the Kerautane Dominion, **~5,976
  mi** across 49 hexes: a continental trunk road, the Silk-Road of Vethara.
- **Longest sea lane** — Tesidane ↔ Zephamere, **~5,104 mi** of open-ocean
  sailing: the kind of crossing that builds (and sinks) merchant dynasties.

Full network — every road and lane as an ordered list of hexes, every port, and
the hub-degree ranking — is in [`data/routes.json`](data/routes.json). In the
web map, toggle **Trade routes** to overlay roads (amber) and sea lanes (dashed
cyan) on any view. **Strategic reading:** the hubs are your great cities and
casus-belli magnets; the longest roads and lanes are the supply lines that armies
and plagues travel; choke points (mountain passes, narrow straits a lane must
thread) are where wars are won.

> **Tuning.** `build_routes()` controls it: the land cost weights (how much
> mountains/deserts repel roads, how much rivers attract them) and the
> "nearest-K ports" count for how dense the sea network is.

---

## 13 · Worldbuilding Hooks

- **Civilizational cradles:** the Moreishal, Pyrarim, and Breauvond river valleys
  (flood-fed agriculture); the Mediterranean west coasts (maritime trade).
- **The great rivalry:** steppe nomads of interior Morivek vs. the river empires
  and the mountain kingdoms of the Sahovek Spires.
- **Sea power:** whoever controls the **Equatorial Belt** crossing controls trade
  between the western continents and the supercontinent.
- **The frontier:** the **water hemisphere** and the **southern ice** are the two
  great unknowns — age-of-exploration fuel.
- **Resource geography:** taiga timber & furs (north), highland metals (the
  Spires), tropical luxuries & spices (Morivek's north), fisheries on every cold
  upwelling west coast.
- **Chokepoints:** straits between Morivek and the northern continents; mountain
  passes through the Sahovek; river confluences inland.

---

## 14 · How This Atlas Was Built

Everything here is generated from [`world/source/world_source.jpg`](source/world_source.jpg)
by [`build_world.py`](build_world.py):

1. **Classify** every pixel into ocean / land / ice by color (the source ocean is
   cyan-blue, land green-to-tan, caps near-white).
2. **Overlay** the 200-column flat-top hex grid and sample each hex's terrain,
   elevation index, latitude-climate band, aridity, and biome.
3. **Detect regions** as connected components on the wrapped grid (continents,
   ocean basins, mountain clusters) and **trace rivers** by steepest descent.
4. **Grow nations** from habitability-weighted capital seeds by cost-based
   flood-fill, so borders settle onto mountains / deserts / coasts.
5. **Connect them** with least-cost land roads and shortest-path sea lanes
   between capitals/ports.
6. **Render** the relief-shaded satellite map, orthographic globes, the political
   & trade-route maps, and the biome / climate / elevation overlays.
7. **Emit** `data/hexes.json`, `data/regions.json`, `data/nations.json`,
   `data/routes.json`, `data/world_meta.json`.

To regenerate after editing the map or the constants:

```bash
cd world
python3 build_world.py          # needs: pillow, numpy, scipy
python3 -m http.server 8000     # then open http://localhost:8000/web/
```

The interactive map has both a **flat hex map** and a **drag-to-rotate 3D globe**
(pure canvas — no external libraries), and a **political view** alongside
satellite / biome / climate / elevation / terrain.

*Names are placeholder-evocative and generated deterministically; rename freely.
The geography is the load-bearing part.*
