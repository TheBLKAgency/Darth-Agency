# Vethara — Hex World Geography

A code-driven worldbuilding model of **Vethara**, an Earth-sized hex world built
from a single equirectangular source map. The pipeline reads the map, overlays
the hex grid baked into the art (**200 hexes around the equator at 124.5 mi
across-flats → ~24,900 mi circumference**), and derives the planet's physical
geography: terrain, elevation, climate, biomes, continents, oceans, mountain
ranges, and rivers.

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
│   ├── hexes.json       ← every hex: lon/lat, terrain, elevation, climate, biome
│   └── regions.json     ← continents, oceans, ranges, rivers (with hex membership)
├── render/              ← satellite map, globe views, biome/climate/elevation maps
└── web/index.html       ← interactive pan/zoom hex map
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

- **Views:** satellite (relief-shaded), biome, climate, elevation, terrain.
- **Drag** to pan, **scroll** to zoom, **hover** for a hex tooltip, **click** to
  pin a hex and see its biome, climate band, elevation, coordinates, landmass,
  and any mountain range it belongs to.
- Toggle the **hex grid**, **region labels**, and **rivers**.

## The data model (`data/hexes.json`)

Each hex is one record — query or import it into a game/sim:

```json
{ "id": 8421, "col": 96, "row": 41, "lon": 12.6, "lat": -8.2,
  "terrain": "land", "elev": 0.63, "depth": 0.0,
  "climate": "equatorial", "biome": "Tropical Rainforest",
  "greenness": 0.71, "dryness": 0.18 }
```

`regions.json` gives named **continents**, **oceans**, **ranges** (with peak
heights), and **rivers** (with full hex-by-hex courses), each carrying the
`hex_ids` that belong to it.

## Changing the world

Everything keys off constants at the top of `build_world.py`:

- `HEX_ACROSS_FLATS_MI` / `HEXES_AROUND` — the scale. Change either and every
  derived figure (circumference, areas, the atlas) updates on the next run.
- `biome_for()` — the biome rules (e.g. widen the desert threshold for a drier
  world).
- `classify_pixels()` — how the source colors map to land / ocean / ice / height.

Edit the source map and re-run, or tune the constants and re-run — the atlas,
data, renders, and web map all regenerate from the same pass.

See **[atlas.md](atlas.md)** for the full geography and worldbuilding.
