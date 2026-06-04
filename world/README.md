# Vethara — Hex World Geography

A code-driven worldbuilding model of **Vethara**, an Earth-sized hex world built
from a single equirectangular source map. The pipeline reads the map, overlays
the hex grid baked into the art (**200 hexes around the equator at 124.5 mi
across-flats → ~24,900 mi circumference**), and derives the planet's physical
geography: terrain, elevation, climate, biomes, continents, oceans, mountain
ranges, rivers — and a layer of **46 generated nations** whose borders fall
naturally onto the mountains, deserts, and coasts.

| | |
|---|---|
| Scale | Earth-sized — 24,900 mi around, 3,963 mi radius, 197M mi² |
| Hex | 124.5 mi across-flats, 13,424 mi² each, ~14,700 total |
| Land / Ocean / Ice | 35% / 55% / 10% |
| Headline feature | A southern **supercontinent** (Morivek) + a northern **water hemisphere** |

![Globe](render/globe_primary.png)

## What's here

```
world/
├── atlas.md             ← the worldbuilding atlas (start here)
├── build_world.py       ← the pipeline that generates everything
├── source/              ← the original world map
├── data/
│   ├── world_meta.json  ← planet constants
│   ├── hexes.json       ← every hex: lon/lat, terrain, elevation, climate, biome, nation
│   ├── regions.json     ← continents, oceans, ranges, rivers (with hex membership)
│   ├── nations.json     ← 46 nations: capital, culture, government, borders, hexes
│   └── routes.json      ← trade network: roads, sea lanes, ports, hubs
├── render/              ← satellite + political + routes maps, globe views, overlays
├── build_standalone.py  ← bundle the app into one offline vethara_standalone.html
└── web/index.html       ← interactive hex map + drag-to-rotate 3D globe
```

## Quick start

```bash
cd world
pip install pillow numpy scipy      # dependencies for the pipeline
python3 build_world.py              # regenerate data + renders from the source map

python3 -m http.server 8000         # serve the interactive map
# open http://localhost:8000/web/   (a server is required; fetch() won't run from file://)
```

## The interactive map (`web/index.html`)

- **Two projections:** a **flat hex map** (pan/zoom) and a **drag-to-rotate 3D
  globe** (pure canvas, no libraries, with auto-spin).
- **Views:** satellite (relief-shaded), **political**, biome, climate, elevation,
  terrain — works in both projections.
- **Hover** for a tooltip, **click** to pin a hex and see its biome, climate
  band, elevation, aridity, coordinates, landmass, mountain range, and **which
  nation owns it** (culture, government, capital).
- Toggle the **hex grid**, **region labels**, **rivers**, and **trade routes**
  (roads + sea lanes).

**One-file offline build:** run `python3 build_standalone.py` to bundle the whole
app (data + images inlined) into `vethara_standalone.html` — double-click to run
in any browser with no server or network.

## The data model (`data/hexes.json`)

Each hex is one record — query or import it into a game/sim:

```json
{ "id": 8421, "col": 96, "row": 41, "lon": 12.6, "lat": -8.2,
  "terrain": "land", "elev": 0.63, "depth": 0.0,
  "climate": "equatorial", "biome": "Tropical Rainforest",
  "greenness": 0.71, "aridity": 0.18, "nation": 12 }
```

`regions.json` gives named **continents**, **oceans**, **ranges** (with peak
heights), and **rivers** (with full hex-by-hex courses); `nations.json` gives the
**46 polities** (capital, culture, government, dominant biome, borders) — each
file carries the `hex_ids` that belong to every entity.

## Changing the world

Everything keys off constants at the top of `build_world.py`:

- `HEX_ACROSS_FLATS_MI` / `HEXES_AROUND` — the scale. Change either and every
  derived figure (circumference, areas, the atlas) updates on the next run.
- `biome_for()` / aridity weights in `classify_pixels()` — the biome rules
  (widen the desert thresholds for a drier, Dune-like world).
- `build_nations(target, dmin_deg, CAP)` — number of nations, their spacing
  (big vs. small states), and how far power projects before land turns frontier.
- `build_routes()` — road cost weights (mountain/desert repulsion, river
  attraction) and sea-lane density.
- `classify_pixels()` — how the source colors map to land / ocean / ice / height.

Edit the source map and re-run, or tune the constants and re-run — the atlas,
data, renders, and web map all regenerate from the same pass.

See **[atlas.md](atlas.md)** for the full geography and worldbuilding.
