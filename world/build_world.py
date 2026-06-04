#!/usr/bin/env python3
"""
build_world.py - Geography pipeline for the hex-world ("Vethara").

Reads the equirectangular source map (world/source/world_source.jpg), overlays a
flat-top hex grid (~200 columns around the equator, matching the grid baked into
the source art), and derives the physical geography of an Earth-sized planet:

  * per-hex terrain, elevation, climate band and biome           -> data/hexes.json
  * named continents, oceans and mountain ranges (connected
    components on the wrapped grid) plus traced major rivers      -> data/regions.json
  * planet-scale constants                                        -> data/world_meta.json
  * a relief-shaded "satellite" map + orthographic globe views    -> render/*.png
  * biome / elevation / climate overlay maps                      -> render/*.png

Everything downstream (the web map, the atlas) is generated from these files, so
re-running this script after editing the source art regenerates the whole world.

Scale: the source grid is flat-top hexes at a ~20px column pitch on a 4000px-wide
2:1 equirectangular map => ~200 hexes around the equator. At 124.5 mi across-flats
that is ~24,900 mi of circumference, i.e. an Earth-sized world (Earth = 24,901 mi).
"""

import json
import math
import os
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "source", "world_source.jpg")
DATA = os.path.join(ROOT, "data")
RENDER = os.path.join(ROOT, "render")

# --- Planet constants (derived in chat; see module docstring) --------------
HEX_ACROSS_FLATS_MI = 124.5
HEXES_AROUND = 200
CIRCUMFERENCE_MI = HEX_ACROSS_FLATS_MI * HEXES_AROUND       # 24,900
RADIUS_MI = CIRCUMFERENCE_MI / (2 * math.pi)               # ~3,963
SURFACE_AREA_MI2 = 4 * math.pi * RADIUS_MI ** 2            # ~197M
HEX_AREA_MI2 = (math.sqrt(3) / 2) * HEX_ACROSS_FLATS_MI ** 2  # ~13,423
MI_PER_KM = 0.621371

# --- Hex grid layout on the equirectangular image --------------------------
COLS = HEXES_AROUND                # 200 flat-top columns
COL_PITCH = 1.0 / COLS             # in [0,1) longitude fraction
# flat-top: row pitch (vertical) = sqrt(3)*s, col pitch (horizontal) = 1.5*s
# => row_pitch / col_pitch = sqrt(3)/1.5 = 2/sqrt(3)
ROW_PITCH_FRAC = COL_PITCH * (2 / math.sqrt(3))  # as fraction of *width*


def load_source():
    im = Image.open(SRC).convert("RGB")
    return np.asarray(im).astype(np.float32) / 255.0, im.size  # (H,W,3), (W,H)


def to_hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = a.max(2); mn = a.min(2); df = mx - mn
    val = mx
    sat = np.where(mx > 1e-6, df / np.maximum(mx, 1e-6), 0.0)
    rc = (mx - r) / np.maximum(df, 1e-6)
    gc = (mx - g) / np.maximum(df, 1e-6)
    bc = (mx - b) / np.maximum(df, 1e-6)
    hue = (np.select([mx == r, mx == g, mx == b],
                     [(bc - gc), (2 + rc - bc), (4 + gc - rc)]) / 6.0) % 1.0
    return hue, sat, val


def classify_pixels(a):
    """Per-pixel masks: ice, water(+depth proxy), land(+elevation proxy).

    Source palette (measured): ocean is pale cyan-blue with BLUE as the max
    channel; land is green (g dominant) to tan/brown (r dominant); the polar
    caps / map margin are near-white (high value, near-zero saturation).
    """
    hue, sat, val = to_hsv(a)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]

    ice = (val > 0.85) & (sat < 0.11)
    water = (~ice) & (b >= g - 0.01) & ((b - r) > 0.03)
    land = ~(ice | water)

    # Despeckle: collapse to a label map, median-filter out salt-and-pepper,
    # then drop tiny stray land/water blobs that create rendering artefacts.
    lab = np.where(ice, 2, np.where(land, 1, 0)).astype(np.uint8)
    lab = ndimage.median_filter(lab, size=5)
    ice, land, water = (lab == 2), (lab == 1), (lab == 0)
    for mask, keep in ((land, 60), (water, 60)):
        cc, n = ndimage.label(mask)
        if n:
            sizes = np.bincount(cc.ravel())
            small = np.isin(cc, np.where(sizes < keep)[0]) & mask
            lab[small] = 0 if mask is land else 1
    ice, land, water = (lab == 2), (lab == 1), (lab == 0)

    # Continentality = normalized distance from the nearest coast (0 coast..1 deep
    # interior). Drives rain-shadow aridity AND adds slope so rivers flow seaward.
    cont = ndimage.distance_transform_edt(land)
    if land.any():
        cont = cont / max(np.percentile(cont[land], 97), 1e-6)
    cont = np.clip(cont, 0, 1)

    # Relief (true mountains) from the art: dark, red/brown land reads as high.
    relief = np.clip((r - b) * 2.2 + (0.72 - val) * 1.4, 0, 1)
    # Elevation = mostly relief (so ranges stay meaningful) + a little
    # continentality (so interior watersheds drain outward).
    elev = np.where(land, 0.10 + 0.62 * relief + 0.28 * cont, 0.0)
    elev = ndimage.gaussian_filter(elev * land, 2.0)
    if land.any():
        lo, hi = np.percentile(elev[land], [4, 99])
        elev = np.clip((elev - lo) / max(hi - lo, 1e-6), 0, 1) * land

    # Ocean depth proxy: distance from any non-water.
    depth = ndimage.distance_transform_edt(water)
    if water.any():
        depth = np.clip(depth / np.percentile(depth[water], 96), 0, 1)
    return dict(hue=hue, sat=sat, val=val, ice=ice, water=water, land=land,
                elev=elev.astype(np.float32), depth=depth.astype(np.float32),
                cont=cont.astype(np.float32))


def climate_band(lat):
    a = abs(lat)
    if a >= 72: return "polar"
    if a >= 60: return "subpolar"
    if a >= 45: return "cool_temperate"
    if a >= 32: return "temperate"
    if a >= 18: return "subtropical"
    if a >= 8:  return "tropical"
    return "equatorial"


def biome_for(is_land, is_ice, lat, elev, greenness, aridity, depth):
    """Biome from latitude band x elevation x aridity.

    Aridity (0 wet .. 1 desert) is computed in build_hexes from greenness, the
    subtropical high-pressure belt, and continentality (rain-shadow interiors).
    Mountains are only the genuinely high, *non-arid* peaks; high+dry interiors
    are treated as desert/steppe (cold desert at altitude) rather than alpine.
    """
    if not is_land:
        if is_ice: return "Sea Ice"
        return "Coastal Waters" if depth < 0.18 else "Open Ocean"
    band = climate_band(lat)
    if is_ice or band == "polar":
        return "Glacier / Ice Cap" if elev > 0.6 else "Polar Desert"
    # Genuine alpine/montane: high AND not bone-dry (dry highlands fall through
    # to the desert/steppe rules below so the arid interiors read as desert).
    if elev > 0.80 and aridity < 0.6:
        return "Alpine / High Mountain"
    if elev > 0.60 and aridity < 0.5:
        return "Montane Highlands"
    if band == "subpolar":
        if aridity > 0.6: return "Cold Desert / Steppe"
        return "Tundra" if greenness < 0.45 else "Boreal Forest (Taiga)"
    if band == "cool_temperate":
        if aridity > 0.7: return "Cold Desert / Steppe"
        if aridity > 0.5: return "Temperate Grassland / Steppe"
        return "Boreal Forest (Taiga)" if greenness > 0.6 else "Temperate Forest"
    if band == "temperate":
        if aridity > 0.72: return "Cold Desert / Steppe"
        if aridity > 0.48: return "Temperate Grassland / Steppe"
        return "Temperate Forest"
    if band == "subtropical":
        if aridity > 0.55: return "Hot Desert"
        if aridity > 0.4: return "Mediterranean Scrub"
        return "Subtropical Forest"
    if band == "tropical":
        if aridity > 0.62: return "Hot Desert"
        if aridity > 0.4: return "Tropical Savanna"
        return "Tropical Seasonal Forest"
    # equatorial
    if aridity > 0.6: return "Tropical Savanna"
    return "Tropical Rainforest" if greenness > 0.4 else "Tropical Wet Plains"


def build_hexes(a, px):
    H, W, _ = a.shape
    hue, sat, val = px["hue"], px["sat"], px["val"]
    rows = int(1.0 / ROW_PITCH_FRAC * (H / W)) + 2
    hexes = []
    # grid[col][row] -> index for neighbour lookups
    grid = {}
    sample_r = max(2, int(W * COL_PITCH * 0.5))
    for c in range(COLS):
        cx_frac = (c + 0.5) * COL_PITCH
        for r in range(rows):
            cy_frac = (r + 0.5) * ROW_PITCH_FRAC + (ROW_PITCH_FRAC * 0.5 if c % 2 else 0)
            py = cy_frac * W  # vertical measured in same unit as width
            if py >= H:
                continue
            px_x = int(cx_frac * W) % W
            px_y = int(py)
            y0, y1 = max(0, px_y - sample_r), min(H, px_y + sample_r + 1)
            x0, x1 = max(0, px_x - sample_r), min(W, px_x + sample_r + 1)
            patch = a[y0:y1, x0:x1]
            mh = hue[y0:y1, x0:x1].mean()
            ms = sat[y0:y1, x0:x1].mean()
            mv = val[y0:y1, x0:x1].mean()
            is_ice = bool(px["ice"][y0:y1, x0:x1].mean() > 0.5)
            water_frac = float(px["water"][y0:y1, x0:x1].mean())
            is_land = water_frac < 0.5 and not is_ice
            elev = float(px["elev"][y0:y1, x0:x1].mean())
            depth = float(px["depth"][y0:y1, x0:x1].mean())
            cont = float(px["cont"][y0:y1, x0:x1].mean())

            lon = cx_frac * 360.0 - 180.0
            lat = 90.0 - (py / H) * 180.0
            al = abs(lat)

            greenness = float(np.clip((patch[..., 1] - patch[..., 0]) * 2 + 0.4, 0, 1).mean())
            # Aridity model: dry where the art is un-green, amplified by the
            # subtropical high-pressure belt (~15-35 deg) and by continentality
            # (deep interiors sit in rain shadow). Wetter at the equator & coasts.
            belt = math.exp(-((al - 25.0) / 12.0) ** 2)          # subtropical deserts
            equ_wet = math.exp(-(al / 9.0) ** 2)                 # rainy equator
            aridity = (0.55 * (1 - greenness)
                       + 0.30 * belt
                       + 0.30 * cont
                       - 0.25 * equ_wet
                       - 0.20 * (1 - cont))                      # coasts get sea moisture
            aridity = float(np.clip(aridity, 0, 1))
            biome = biome_for(is_land, is_ice, lat, elev, greenness, aridity, depth)
            idx = len(hexes)
            grid[(c, r)] = idx
            hexes.append(dict(
                id=idx, col=c, row=r,
                lon=round(lon, 3), lat=round(lat, 3),
                terrain=("ice" if is_ice else "land" if is_land else "water"),
                elev=round(elev, 3), depth=round(depth, 3),
                climate=climate_band(lat), biome=biome,
                greenness=round(greenness, 3), aridity=round(aridity, 3),
            ))
    return hexes, grid, rows


def neighbors_flat_top(c, r):
    """Flat-top offset (odd-q vertical layout) neighbour columns/rows."""
    if c % 2 == 0:
        deltas = [(+1, 0), (+1, -1), (0, -1), (-1, -1), (-1, 0), (0, +1)]
    else:
        deltas = [(+1, +1), (+1, 0), (0, -1), (-1, 0), (-1, +1), (0, +1)]
    return [((c + dc) % COLS, r + dr) for dc, dr in deltas]


def connected_components(hexes, grid, predicate):
    seen = set()
    comps = []
    for h in hexes:
        if h["id"] in seen or not predicate(h):
            continue
        stack = [h]
        comp = []
        seen.add(h["id"])
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for nc, nr in neighbors_flat_top(cur["col"], cur["row"]):
                ni = grid.get((nc, nr))
                if ni is None or ni in seen:
                    continue
                nh = hexes[ni]
                if predicate(nh):
                    seen.add(ni)
                    stack.append(nh)
        comps.append(comp)
    return comps


# --- deterministic fantasy name generator ----------------------------------
_PRE = ["Vel", "Khar", "Auld", "Mor", "Tes", "Yr", "Cael", "Dorn", "Sah",
        "Ulth", "Bre", "Nim", "Oss", "Vand", "Zeph", "Tharn", "Eld", "Kor",
        "Lyr", "Hesh", "Marn", "Quel", "Sed", "Ither", "Pyr", "Gald"]
_MID = ["a", "e", "o", "i", "ae", "u", "ya", "ei", "oa", "au"]
_SUF = ["thys", "mar", "dane", "wyn", "gard", "reth", "sca", "vond", "loth",
        "mere", "rim", "dor", "shal", "vek", "tane", "wuld", "ock", "ria",
        "heim", "fell", "spire", "watch", "reach", "holt"]


def make_name(seed, kind="land"):
    rng = np.random.default_rng(abs(seed) % (2**32))
    n = _PRE[rng.integers(len(_PRE))] + _MID[rng.integers(len(_MID))] + _SUF[rng.integers(len(_SUF))]
    n = n[0].upper() + n[1:]
    tags = {"ocean": ["Ocean", "Sea", "Deep", "Expanse", "Reach"],
            "land": [""],
            "range": ["Mountains", "Range", "Peaks", "Spires", "Heights", "Massif"]}
    tag = tags[kind][rng.integers(len(tags[kind]))]
    if kind == "ocean":
        return f"The {n} {tag}"
    if kind == "range":
        return f"The {n} {tag}"
    return n  # bare name; the region's `kind` field says continent/island/etc.


def centroid_seed(comp):
    cx = sum(h["lon"] for h in comp) / len(comp)
    cy = sum(h["lat"] for h in comp) / len(comp)
    return int((cx + 180) * 1000 + (cy + 90) * 7 + len(comp))


def trace_rivers(hexes, grid, max_rivers=14):
    """Steepest-descent from elevation maxima to water; keep the longest."""
    by_id = {h["id"]: h for h in hexes}
    land = [h for h in hexes if h["terrain"] == "land"]
    # sources: local elevation maxima, fairly high
    sources = []
    for h in land:
        if h["elev"] < 0.55:
            continue
        nb = [by_id[grid[(nc, nr)]] for nc, nr in neighbors_flat_top(h["col"], h["row"])
              if (nc, nr) in grid]
        if nb and h["elev"] >= max(n["elev"] for n in nb):
            sources.append(h)
    rivers = []
    for s in sources:
        path = [s]
        cur = s
        visited = {s["id"]}
        for _ in range(400):
            nb = [by_id[grid[(nc, nr)]] for nc, nr in neighbors_flat_top(cur["col"], cur["row"])
                  if (nc, nr) in grid and grid[(nc, nr)] not in visited]
            if not nb:
                break
            nxt = min(nb, key=lambda x: x["elev"])
            path.append(nxt)
            visited.add(nxt["id"])
            cur = nxt
            if nxt["terrain"] != "land":
                break
        if len(path) >= 6 and path[-1]["terrain"] != "land":
            rivers.append(path)
    rivers.sort(key=len, reverse=True)
    out = []
    for p in rivers[:max_rivers]:
        out.append(dict(
            name=make_name(centroid_seed(p), "land") + " River",
            length_hexes=len(p),
            length_mi=round(len(p) * HEX_ACROSS_FLATS_MI),
            path=[h["id"] for h in p],
            mouth=dict(lon=p[-1]["lon"], lat=p[-1]["lat"]),
            source=dict(lon=p[0]["lon"], lat=p[0]["lat"]),
        ))
    return out


def build_regions(hexes, grid):
    land_comps = connected_components(hexes, grid, lambda h: h["terrain"] == "land")
    land_comps.sort(key=len, reverse=True)
    continents = []
    for i, comp in enumerate(land_comps):
        if len(comp) < 6:
            continue
        lons = [h["lon"] for h in comp]; lats = [h["lat"] for h in comp]
        kind = "Continent" if len(comp) > 250 else ("Subcontinent" if len(comp) > 90
                else "Island" if len(comp) > 12 else "Islet group")
        continents.append(dict(
            id=i, name=make_name(centroid_seed(comp), "land"), kind=kind,
            hex_count=len(comp), area_mi2=round(len(comp) * HEX_AREA_MI2),
            centroid=dict(lon=round(sum(lons) / len(lons), 2), lat=round(sum(lats) / len(lats), 2)),
            bbox=dict(lon=[round(min(lons), 1), round(max(lons), 1)],
                      lat=[round(min(lats), 1), round(max(lats), 1)]),
            hex_ids=[h["id"] for h in comp],
        ))

    ocean_comps = connected_components(hexes, grid, lambda h: h["terrain"] == "water")
    ocean_comps.sort(key=len, reverse=True)
    oceans = []
    for i, comp in enumerate(ocean_comps):
        if len(comp) < 40:
            continue
        lons = [h["lon"] for h in comp]; lats = [h["lat"] for h in comp]
        oceans.append(dict(
            id=i, name=make_name(centroid_seed(comp) + 7, "ocean"),
            hex_count=len(comp), area_mi2=round(len(comp) * HEX_AREA_MI2),
            centroid=dict(lon=round(sum(lons) / len(lons), 2), lat=round(sum(lats) / len(lats), 2)),
        ))

    range_comps = connected_components(hexes, grid,
                                       lambda h: h["terrain"] == "land" and h["elev"] > 0.6)
    range_comps.sort(key=len, reverse=True)
    ranges = []
    for i, comp in enumerate(range_comps):
        if len(comp) < 5:
            continue
        lons = [h["lon"] for h in comp]; lats = [h["lat"] for h in comp]
        peak = max(comp, key=lambda h: h["elev"])
        # map elevation proxy -> plausible feet (sea level..~22,000 ft)
        peak_ft = int(2000 + peak["elev"] * 20000)
        # length from the cluster's longest span (a range is a chain, not a blob).
        # Handle antimeridian wrap: use the smaller of the direct / wrapped span.
        lon_span = min(max(lons) - min(lons), 360 - (max(lons) - min(lons)))
        span_mi = max(lon_span, max(lats) - min(lats)) * (CIRCUMFERENCE_MI / 360.0)
        ranges.append(dict(
            id=i, name=make_name(centroid_seed(comp) + 13, "range"),
            hex_count=len(comp), area_mi2=round(len(comp) * HEX_AREA_MI2),
            length_mi=round(max(span_mi, math.sqrt(len(comp)) * HEX_ACROSS_FLATS_MI)),
            highest_peak_ft=peak_ft,
            centroid=dict(lon=round(sum(lons) / len(lons), 2), lat=round(sum(lats) / len(lats), 2)),
            hex_ids=[h["id"] for h in comp],
        ))

    rivers = trace_rivers(hexes, grid)
    return dict(continents=continents, oceans=oceans, ranges=ranges, rivers=rivers)


# --- political geography ----------------------------------------------------
# A nation's culture/economy is read off the land it holds. (dominant biome
# family) -> (archetype, government words, suitable polity titles).
WET_FOREST = {"Temperate Forest", "Subtropical Forest", "Boreal Forest (Taiga)"}
CULTURES = [
    (lambda b, lat, e: b in ("Hot Desert",),
     "Desert caravan realm", ["Sultanate", "Emirate", "Caliphate", "Oasis League"]),
    (lambda b, lat, e: b in ("Cold Desert / Steppe", "Temperate Grassland / Steppe"),
     "Horse-nomad people of the steppe", ["Khanate", "Horde", "Confederation"]),
    (lambda b, lat, e: b in ("Tropical Savanna",),
     "Pastoral chiefdoms", ["Chiefdom", "Kingdom", "Confederacy"]),
    (lambda b, lat, e: b in ("Tropical Rainforest", "Tropical Seasonal Forest",
                             "Tropical Wet Plains"),
     "Jungle river city-states", ["City-States", "Kingdom", "Dominion"]),
    (lambda b, lat, e: b in ("Mediterranean Scrub",),
     "Maritime merchant culture", ["Republic", "Free Cities", "Hegemony"]),
    (lambda b, lat, e: e > 0.55,
     "Highland clans", ["Mountain Clans", "Princedoms", "Kingdom"]),
    (lambda b, lat, e: b in ("Tundra", "Polar Desert", "Glacier / Ice Cap"),
     "Reindeer-herders & whalers of the cold", ["Clans", "Jarldom", "Free Folk"]),
    (lambda b, lat, e: b in ("Boreal Forest (Taiga)",),
     "Boreal timber & fur folk", ["Kingdom", "Jarldom", "League"]),
    (lambda b, lat, e: True,
     "Temperate farming realm", ["Kingdom", "Empire", "Duchy", "Republic"]),
]
_NAT_PRE = _PRE + ["Vor", "Ash", "Tor", "Cre", "Ish", "Bael", "Cor", "Dun",
                   "Fen", "Grim", "Hol", "Ker", "Lan", "Mest", "Oren", "Per"]


def _nation_name(seed, polity):
    rng = np.random.default_rng(abs(seed) % (2**32))
    n = _NAT_PRE[rng.integers(len(_NAT_PRE))] + _MID[rng.integers(len(_MID))] + \
        _SUF[rng.integers(len(_SUF))]
    n = n[0].upper() + n[1:]
    # title forms: "Kingdom of N", "N Khanate", "Republic of N"
    if polity in ("Khanate", "Horde", "Republic", "Empire", "Duchy", "Sultanate",
                  "Emirate", "Caliphate", "Jarldom", "Princedoms", "Chiefdom"):
        form = rng.integers(2)
        return f"{polity} of {n}" if form else f"the {n} {polity}"
    return f"the {n} {polity}"


def _hsv_rgb(h, s, v):
    import colorsys
    return tuple(int(c * 255) for c in colorsys.hsv_to_rgb(h, s, v))


def build_nations(hexes, grid, regions, target=55):
    """Grow contiguous nations from habitability-weighted seeds via cost-based
    flood-fill, so borders settle onto mountains / deserts / coasts."""
    import heapq
    by_id = {h["id"]: h for h in hexes}
    land = [h for h in hexes if h["terrain"] == "land"]
    cont_of = {}
    for c in regions["continents"]:
        for hid in c.get("hex_ids", []):
            cont_of[hid] = c["id"]
    river_hexes = set()
    for rv in regions["rivers"]:
        river_hexes.update(rv["path"])

    def is_coastal(h):
        return any(grid.get((nc, nr)) is not None and
                   by_id[grid[(nc, nr)]]["terrain"] == "water"
                   for nc, nr in neighbors_flat_top(h["col"], h["row"]))

    # habitability 0..1: lowlands, moderate moisture, coast & river bonuses
    def hab(h):
        s = 0.5
        s -= 0.5 * h["elev"]
        s -= 0.4 * max(0, h["aridity"] - 0.45)
        if h["biome"] in WET_FOREST or "Forest" in h["biome"]:
            s += 0.2
        if "Grassland" in h["biome"] or "Savanna" in h["biome"]:
            s += 0.15
        if h["biome"] in ("Polar Desert", "Glacier / Ice Cap", "Tundra",
                          "Alpine / High Mountain"):
            s -= 0.3
        s += 0.15 if h["climate"] in ("temperate", "subtropical", "tropical") else 0
        if is_coastal(h):
            s += 0.18
        if h["id"] in river_hexes:
            s += 0.22
        return s
    for h in land:
        h["_hab"] = hab(h)

    # place seeds: greedy by habitability with min spacing on the same continent
    seeds = []
    dmin_deg = 6.0
    for h in sorted(land, key=lambda x: -x["_hab"]):
        if h["_hab"] < 0.15:
            break
        ci = cont_of.get(h["id"])
        ok = True
        for s in seeds:
            if cont_of.get(s["id"]) != ci:
                continue
            dlon = ((h["lon"] - s["lon"] + 540) % 360) - 180
            dlat = h["lat"] - s["lat"]
            if (dlon * math.cos(math.radians(h["lat"]))) ** 2 + dlat * dlat < dmin_deg ** 2:
                ok = False
                break
        if ok:
            seeds.append(h)
        if len(seeds) >= target:
            break

    # multi-source Dijkstra; cost to enter a hex rises with elevation & aridity
    owner = {}
    cost = {}
    pq = []
    for i, s in enumerate(seeds):
        owner[s["id"]] = i
        cost[s["id"]] = 0.0
        heapq.heappush(pq, (0.0, s["id"]))

    def enter_cost(h):
        return 1.0 + 4.0 * h["elev"] + 3.0 * max(0, h["aridity"] - 0.4)

    CAP = 60.0  # beyond this, land is unclaimed frontier/wilderness
    while pq:
        d, hid = heapq.heappop(pq)
        if d > cost.get(hid, 1e9):
            continue
        h = by_id[hid]
        for nc, nr in neighbors_flat_top(h["col"], h["row"]):
            ni = grid.get((nc, nr))
            if ni is None:
                continue
            nh = by_id[ni]
            if nh["terrain"] != "land":
                continue
            nd = d + enter_cost(nh)
            if nd < cost.get(ni, 1e9) and nd <= CAP:
                cost[ni] = nd
                owner[ni] = owner[hid]
                heapq.heappush(pq, (nd, ni))

    # assemble nations
    members = {}
    for hid, o in owner.items():
        members.setdefault(o, []).append(by_id[hid])
    nations = []
    palette_n = max(len(members), 1)
    for k, (o, mem) in enumerate(sorted(members.items(), key=lambda kv: -len(kv[1]))):
        if len(mem) < 3:
            for h in mem:
                owner.pop(h["id"], None)
            continue
        biomes = {}
        for h in mem:
            biomes[h["biome"]] = biomes.get(h["biome"], 0) + 1
        dom_biome = max(biomes, key=biomes.get)
        mean_elev = sum(h["elev"] for h in mem) / len(mem)
        clat = sum(h["lat"] for h in mem) / len(mem)
        # culture
        arch, polities = "Temperate farming realm", ["Kingdom"]
        for pred, a, ps in CULTURES:
            if pred(dom_biome, clat, mean_elev):
                arch, polities = a, ps
                break
        rng = np.random.default_rng((o + 1) * 2654435761 % (2**32))
        polity = polities[rng.integers(len(polities))]
        # capital: best habitability, prefer coast & river
        cap = max(mem, key=lambda h: h["_hab"]
                  + (0.3 if h["id"] in river_hexes else 0)
                  + (0.2 if is_coastal(h) else 0))
        coastal = any(is_coastal(h) for h in mem)
        lons = [h["lon"] for h in mem]; lats = [h["lat"] for h in mem]
        nid = k
        nations.append(dict(
            id=nid,
            name=_nation_name((o + 1) * 7919, polity),
            polity=polity, culture=arch,
            hex_count=len(mem), area_mi2=round(len(mem) * HEX_AREA_MI2),
            capital=dict(lon=cap["lon"], lat=cap["lat"], hex_id=cap["id"]),
            dominant_biome=dom_biome,
            climate=climate_band(clat),
            mean_elevation=round(mean_elev, 3),
            coastal=coastal, landlocked=not coastal,
            centroid=dict(lon=round(sum(lons) / len(lons), 2),
                          lat=round(sum(lats) / len(lats), 2)),
            color="#%02x%02x%02x" % _hsv_rgb((k * 0.61803398875) % 1.0,
                                             0.45 + 0.2 * (k % 3) / 2,
                                             0.85 - 0.12 * (k % 2)),
            hex_ids=[h["id"] for h in mem],
        ))
        for h in mem:
            h["nation"] = nid

    # neighbours (h["nation"] already holds the final sorted nation id)
    adj = {nat["id"]: set() for nat in nations}
    for h in land:
        a_n = h.get("nation")
        if a_n is None:
            continue
        for nc, nr in neighbors_flat_top(h["col"], h["row"]):
            ni = grid.get((nc, nr))
            if ni is None:
                continue
            b_n = by_id[ni].get("nation")
            if b_n is not None and b_n != a_n:
                adj[a_n].add(b_n)
    for nat in nations:
        nat["borders"] = sorted(adj[nat["id"]])

    for h in land:
        h.setdefault("nation", None)  # unclaimed frontier
    claimed = sum(1 for h in land if h["nation"] is not None)
    for h in hexes:
        h.pop("_hab", None)
    return dict(nations=nations, claimed_hexes=claimed,
                frontier_hexes=len(land) - claimed)


def build_routes(hexes, grid, regions, politics):
    """Land roads (capital->neighbouring capital, least-cost over terrain, cheap
    along rivers) and sea lanes (port->nearest ports over water)."""
    import heapq
    by_id = {h["id"]: h for h in hexes}
    nations = politics["nations"]
    if not nations:
        return dict(ports=[], roads=[], sea_lanes=[], hubs=[])
    river_hexes = set()
    for rv in regions["rivers"]:
        river_hexes.update(rv["path"])

    def coastal_water(h):
        for nc, nr in neighbors_flat_top(h["col"], h["row"]):
            ni = grid.get((nc, nr))
            if ni is not None and by_id[ni]["terrain"] == "water":
                return ni
        return None

    cap_hex = {n["id"]: n["capital"]["hex_id"] for n in nations}

    # least-cost path over LAND between two hexes (Dijkstra w/ prev pointers)
    def land_cost(h):
        c = 1.0 + 5.0 * h["elev"] + 4.0 * max(0, h["aridity"] - 0.4)
        if h["id"] in river_hexes:
            c *= 0.5
        return c

    def dijkstra(src, terrain, cost_fn):
        dist = {src: 0.0}; prev = {}; pq = [(0.0, src)]
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist.get(u, 1e18):
                continue
            hu = by_id[u]
            for nc, nr in neighbors_flat_top(hu["col"], hu["row"]):
                ni = grid.get((nc, nr))
                if ni is None or by_id[ni]["terrain"] != terrain:
                    continue
                nd = d + cost_fn(by_id[ni])
                if nd < dist.get(ni, 1e18):
                    dist[ni] = nd; prev[ni] = u
                    heapq.heappush(pq, (nd, ni))
        return dist, prev

    def trace(prev, src, dst):
        if dst not in prev and dst != src:
            return None
        path = [dst]
        while path[-1] != src:
            path.append(prev[path[-1]])
        return path[::-1]

    # --- land roads: one Dijkstra per capital, read off neighbour capitals ---
    roads = []
    seen = set()
    for n in nations:
        src = cap_hex[n["id"]]
        dist, prev = dijkstra(src, "land", land_cost)
        for b in n["borders"]:
            key = tuple(sorted((n["id"], b)))
            if key in seen:
                continue
            dst = cap_hex.get(b)
            p = trace(prev, src, dst) if dst is not None else None
            if p and len(p) > 1:
                seen.add(key)
                roads.append(dict(from_nation=n["id"], to_nation=b,
                                  length_mi=round((len(p) - 1) * HEX_ACROSS_FLATS_MI),
                                  path=p))

    # --- ports + sea lanes ---
    ports = []
    sea_node = {}
    for n in nations:
        cap = by_id[cap_hex[n["id"]]]
        w = coastal_water(cap)
        if w is None:  # find nearest coastal land hex in the nation
            best = None
            for hid in n["hex_ids"]:
                if coastal_water(by_id[hid]) is not None:
                    best = hid; break
            if best is None:
                continue
            cap = by_id[best]; w = coastal_water(cap)
        sea_node[n["id"]] = w
        ports.append(dict(nation=n["id"], hex_id=cap["id"],
                          lon=cap["lon"], lat=cap["lat"]))

    sea_lanes = []
    seen_l = set()
    port_ids = list(sea_node.keys())
    for nid in port_ids:
        dist, prev = dijkstra(sea_node[nid], "water", lambda h: 1.0)
        # nearest few reachable ports by sea distance
        cand = sorted(((dist.get(sea_node[o], 1e18), o) for o in port_ids if o != nid),
                      key=lambda t: t[0])[:3]
        for d, o in cand:
            if d > 1e17:
                continue
            key = tuple(sorted((nid, o)))
            if key in seen_l:
                continue
            p = trace(prev, sea_node[nid], sea_node[o])
            if p and len(p) > 1:
                seen_l.add(key)
                sea_lanes.append(dict(from_nation=nid, to_nation=o,
                                      length_mi=round((len(p) - 1) * HEX_ACROSS_FLATS_MI),
                                      path=p))

    # --- trade hubs: highest road+lane degree ---
    deg = {}
    for r in roads:
        deg[r["from_nation"]] = deg.get(r["from_nation"], 0) + 1
        deg[r["to_nation"]] = deg.get(r["to_nation"], 0) + 1
    for l in sea_lanes:
        deg[l["from_nation"]] = deg.get(l["from_nation"], 0) + 1
        deg[l["to_nation"]] = deg.get(l["to_nation"], 0) + 1
    nat_by_id = {n["id"]: n for n in nations}
    hubs = [dict(nation=k, name=nat_by_id[k]["name"], degree=v)
            for k, v in sorted(deg.items(), key=lambda kv: -kv[1])[:8]]
    return dict(ports=ports, roads=roads, sea_lanes=sea_lanes, hubs=hubs)


# --- rendering --------------------------------------------------------------
def render_satellite(a, px):
    """Relief-shaded, color-graded 'satellite' version of the source map.

    Land colour is driven by the *source* greenness/dryness (so forests stay
    green and arid belts stay tan) tinted toward bare rock with elevation; snow
    only appears where it is both high AND cold. A NW hillshade adds relief.
    """
    H, W, _ = a.shape
    elev, depth = px["elev"], px["depth"]
    land, water, ice = px["land"], px["water"], px["ice"]
    r, g, b = a[..., 0], a[..., 1], a[..., 2]

    lat = 90.0 - (np.arange(H)[:, None] / H) * 180.0
    abslat = np.abs(np.broadcast_to(lat, (H, W)))

    # hillshade from elevation gradient (light from NW)
    gy, gx = np.gradient(ndimage.gaussian_filter(elev, 1.2))
    az, alt = math.radians(315), math.radians(45)
    slope = np.arctan(np.hypot(gx, gy) * 10)
    aspect = np.arctan2(-gx, gy)
    shade = (np.sin(alt) * np.cos(slope) +
             np.cos(alt) * np.sin(slope) * np.cos(az - aspect))
    shade = np.clip(0.72 + 0.5 * shade, 0.6, 1.3)[..., None]

    # land base colour: green (lush) <-> tan (dry), set by source channels
    lush = np.clip((g - r) * 3.0 + (g - b) * 1.5, 0, 1)[..., None]
    green = np.array([0.16, 0.42, 0.16])
    tan = np.array([0.60, 0.52, 0.30])
    base = tan + (green - tan) * lush
    rock = np.array([0.46, 0.40, 0.34])
    e = elev[..., None]
    base = base + (rock - base) * np.clip((e - 0.55) / 0.4, 0, 1)
    snow = np.clip((e[..., 0] - 0.7) * 3, 0, 1) * np.clip((abslat - 45) / 25, 0, 1)
    snow = snow[..., None]
    base = base + (np.array([0.93, 0.94, 0.97]) - base) * snow
    land_col = np.clip(base * shade, 0, 1)

    # Ocean: deep navy (deep) -> teal (shallow); smoothed depth avoids blotches
    d = ndimage.gaussian_filter(depth, 2.0)[..., None]
    deep = np.array([0.03, 0.10, 0.28])
    shallow = np.array([0.16, 0.45, 0.62])
    ocean_col = deep + (shallow - deep) * (1 - d)

    out = np.where(land[..., None], land_col, ocean_col)
    out = np.where(ice[..., None], np.array([0.95, 0.96, 0.99]), out)
    out = np.clip(out, 0, 1)
    mean = out.mean(2, keepdims=True)
    out = np.clip(mean + (out - mean) * 1.12, 0, 1)
    img = Image.fromarray((out * 255).astype(np.uint8))
    img.resize((2000, 1000), Image.LANCZOS).save(
        os.path.join(RENDER, "satellite_map.png"), optimize=True)
    return out  # full-res array kept for globe texture sampling


def render_globe(sat, lon0, lat0, name, size=900):
    """Orthographic projection of the satellite texture onto a sphere."""
    H, W, _ = sat.shape
    R = size // 2 - 30
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    x = (xx - size / 2) / R
    y = -(yy - size / 2) / R
    rho2 = x * x + y * y
    inside = rho2 <= 1.0
    z = np.sqrt(np.clip(1 - rho2, 0, 1))

    lat0r, lon0r = math.radians(lat0), math.radians(lon0)
    # rotate visible hemisphere to (lat0,lon0)
    lat = np.arcsin(np.clip(z * math.sin(lat0r) + y * math.cos(lat0r), -1, 1))
    lon = lon0r + np.arctan2(x, z * math.cos(lat0r) - y * math.sin(lat0r))
    u = ((np.degrees(lon) + 180) % 360) / 360.0
    v = (90 - np.degrees(lat)) / 180.0
    sx = np.clip((u * W).astype(int), 0, W - 1)
    sy = np.clip((v * H).astype(int), 0, H - 1)
    sample = sat[sy, sx]

    # limb darkening + thin atmosphere halo
    limb = np.clip(0.55 + 0.55 * z, 0, 1)[..., None]
    disk = sample * limb
    img = np.zeros((size, size, 4), np.float32)
    img[..., :3] = disk
    img[..., 3] = inside.astype(np.float32)
    # atmosphere ring
    ring = np.exp(-((np.sqrt(rho2) - 1.0) * 18) ** 2) * (~inside)
    halo = np.array([0.45, 0.62, 0.95])
    for c in range(3):
        img[..., c] = np.where(inside, img[..., c], halo[c])
    img[..., 3] = np.clip(img[..., 3] + ring * 0.9, 0, 1)
    out = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), "RGBA")
    out.save(os.path.join(RENDER, f"globe_{name}.png"))


def render_labeled(sat, regions):
    """Satellite map annotated with continent / ocean / range names + graticule."""
    from PIL import ImageDraw, ImageFont
    H, W, _ = sat.shape
    img = Image.fromarray((np.clip(sat, 0, 1) * 255).astype(np.uint8)).convert("RGB")
    dr = ImageDraw.Draw(img, "RGBA")
    fp = "/usr/share/fonts/truetype/dejavu/"
    f_big = ImageFont.truetype(fp + "DejaVuSerif-Bold.ttf", 40)
    f_med = ImageFont.truetype(fp + "DejaVuSerif.ttf", 26)
    f_sm = ImageFont.truetype(fp + "DejaVuSans.ttf", 20)

    def xy(lon, lat):
        return ((lon + 180) / 360 * W, (90 - lat) / 180 * H)

    # graticule every 30 deg
    for lon in range(-150, 181, 30):
        x, _ = xy(lon, 0); dr.line([(x, 0), (x, H)], fill=(255, 255, 255, 35), width=1)
    for lat in range(-60, 61, 30):
        _, y = xy(0, lat); dr.line([(0, y), (W, y)], fill=(255, 255, 255, 35), width=1)

    def text(lon, lat, s, font, col=(255, 255, 255)):
        x, y = xy(lon, lat)
        bb = dr.textbbox((0, 0), s, font=font)
        x -= (bb[2] - bb[0]) / 2; y -= (bb[3] - bb[1]) / 2
        for ox, oy in [(-2, 0), (2, 0), (0, -2), (0, 2)]:
            dr.text((x + ox, y + oy), s, font=font, fill=(0, 0, 0, 200))
        dr.text((x, y), s, font=font, fill=col)

    for o in regions["oceans"][:4]:
        if o["hex_count"] > 300:
            text(o["centroid"]["lon"], o["centroid"]["lat"], o["name"].upper(),
                 f_med, (200, 225, 255))
    for c in regions["continents"]:
        if c["kind"] in ("Continent", "Subcontinent"):
            text(c["centroid"]["lon"], c["centroid"]["lat"], c["name"], f_big,
                 (255, 248, 230))
        elif c["hex_count"] > 18:
            text(c["centroid"]["lon"], c["centroid"]["lat"], c["name"], f_sm,
                 (255, 245, 225))
    for m in sorted(regions["ranges"], key=lambda x: -x["hex_count"])[:7]:
        text(m["centroid"]["lon"], m["centroid"]["lat"], "▲ " + m["name"],
             f_sm, (255, 220, 200))
    img.resize((2000, 1000), Image.LANCZOS).save(
        os.path.join(RENDER, "atlas_labeled.png"), optimize=True)


def render_political(hexes, grid, pol, W=2000, H=1000):
    """Equirect political map: nation-filled hexes, borders, capitals, labels.
    Doubles as the texture for the web globe's 'political' view."""
    from PIL import ImageDraw, ImageFont
    by_id = {h["id"]: h for h in hexes}
    colors = {n["id"]: tuple(int(n["color"][i:i + 2], 16) for i in (1, 3, 5))
              for n in pol["nations"]}
    img = Image.new("RGB", (W, H), (10, 22, 44))
    dr = ImageDraw.Draw(img)
    s = (W / COLS) / 1.5  # hex edge in px

    def xy(lon, lat):
        return ((lon + 180) / 360 * W, (90 - lat) / 180 * H)

    def poly(cx, cy):
        return [(cx + s * math.cos(math.radians(60 * i)),
                 cy + s * math.sin(math.radians(60 * i))) for i in range(6)]

    for h in hexes:
        cx, cy = xy(h["lon"], h["lat"])
        if h["terrain"] == "water":
            continue
        if h["terrain"] == "ice":
            dr.polygon(poly(cx, cy), fill=(225, 232, 244))
            continue
        nat = h.get("nation")
        col = colors.get(nat, (70, 78, 70)) if nat is not None else (74, 86, 72)
        dr.polygon(poly(cx, cy), fill=col)

    # borders: short perpendicular tick at the midpoint of each differing edge
    for h in hexes:
        if h.get("nation") is None and h["terrain"] != "land":
            continue
        a = h.get("nation")
        cx, cy = xy(h["lon"], h["lat"])
        for nc, nr in neighbors_flat_top(h["col"], h["row"]):
            ni = grid.get((nc, nr))
            if ni is None:
                continue
            nh = by_id[ni]
            b = nh.get("nation")
            if nh["terrain"] == "land" and a is not None and b != a and h["id"] < ni:
                nx, ny = xy(nh["lon"], nh["lat"])
                if abs(nx - cx) > W / 2:  # wrap guard
                    continue
                mx, my = (cx + nx) / 2, (cy + ny) / 2
                dx, dy = nx - cx, ny - cy
                L = math.hypot(dx, dy) or 1
                px_, py_ = -dy / L * s, dx / L * s
                dr.line([(mx - px_, my - py_), (mx + px_, my + py_)],
                        fill=(20, 20, 28), width=2)

    # capitals + labels
    fp = "/usr/share/fonts/truetype/dejavu/"
    f = ImageFont.truetype(fp + "DejaVuSans-Bold.ttf", 15)
    for n in sorted(pol["nations"], key=lambda x: -x["hex_count"]):
        cx, cy = xy(n["capital"]["lon"], n["capital"]["lat"])
        dr.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=(255, 255, 255),
                   outline=(0, 0, 0))
        dr.line([cx - 6, cy, cx + 6, cy], fill=(0, 0, 0))
        if n["hex_count"] >= 18:
            lx, ly = xy(n["centroid"]["lon"], n["centroid"]["lat"])
            t = n["name"]
            bb = dr.textbbox((0, 0), t, font=f)
            lx -= (bb[2] - bb[0]) / 2
            for ox, oy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                dr.text((lx + ox, ly + oy), t, font=f, fill=(0, 0, 0))
            dr.text((lx, ly), t, font=f, fill=(255, 250, 235))
    img.save(os.path.join(RENDER, "political_map.png"), optimize=True)


def render_routes(hexes, sat, routes, pol, W=2000, H=1000):
    """Trade-network map: dimmed satellite base, land roads, sea lanes, hubs."""
    from PIL import ImageDraw, ImageFont
    by_id = {h["id"]: h for h in hexes}
    base = Image.fromarray((np.clip(sat, 0, 1) * 255).astype(np.uint8)).resize((W, H))
    base = Image.blend(base, Image.new("RGB", (W, H), (8, 16, 34)), 0.45)
    dr = ImageDraw.Draw(base, "RGBA")

    def xy(hid):
        h = by_id[hid]
        return ((h["lon"] + 180) / 360 * W, (90 - h["lat"]) / 180 * H)

    def poly(path):
        pts, last = [], None
        for hid in path:
            x, y = xy(hid)
            if last is not None and abs(x - last) > W / 2:  # antimeridian wrap
                pts = [(x, y)]
            else:
                pts.append((x, y))
            last = x
        return pts

    for lane in routes["sea_lanes"]:           # sea lanes: dashed cyan
        pts = poly(lane["path"])
        for i in range(0, len(pts) - 1, 2):
            dr.line([pts[i], pts[i + 1]], fill=(120, 210, 255, 200), width=2)
    for road in routes["roads"]:               # land roads: solid amber
        pts = poly(road["path"])
        if len(pts) > 1:
            dr.line(pts, fill=(255, 196, 92, 230), width=3, joint="curve")

    fp = "/usr/share/fonts/truetype/dejavu/"
    f = ImageFont.truetype(fp + "DejaVuSans-Bold.ttf", 15)
    hub_ids = {h["nation"] for h in routes["hubs"]}
    for p in routes["ports"]:
        x, y = xy(p["hex_id"])
        big = p["nation"] in hub_ids
        r = 6 if big else 3
        dr.ellipse([x - r, y - r, x + r, y + r],
                   fill=(255, 230, 120) if big else (240, 240, 240),
                   outline=(0, 0, 0))
    nat_by = {n["id"]: n for n in pol["nations"]}
    for hb in routes["hubs"]:
        n = nat_by[hb["nation"]]; x, y = xy(n["capital"]["hex_id"])
        t = n["name"].replace("the ", "")
        for ox, oy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            dr.text((x + 8 + ox, y - 6 + oy), t, font=f, fill=(0, 0, 0))
        dr.text((x + 8, y - 6), t, font=f, fill=(255, 244, 210))
    base.save(os.path.join(RENDER, "routes_map.png"), optimize=True)


def render_overlay(hexes, key, palette, fname, W=1200, H=600):
    """Low-res thematic raster (biome/climate/elevation) for the atlas."""
    img = np.zeros((H, W, 3), np.uint8)
    # paint by nearest hex via simple scatter of filled cells
    for h in hexes:
        x = int((h["lon"] + 180) / 360 * W)
        y = int((90 - h["lat"]) / 180 * H)
        col = palette(h)
        img[max(0, y - 4):y + 4, max(0, x - 4):x + 4] = col
    Image.fromarray(img).save(os.path.join(RENDER, fname))


def main():
    os.makedirs(DATA, exist_ok=True)
    os.makedirs(RENDER, exist_ok=True)
    a, (W, H) = load_source()
    print(f"source {W}x{H}")
    px = classify_pixels(a)
    print("water %.1f%% land %.1f%% ice %.1f%%" %
          (100 * px["water"].mean(), 100 * px["land"].mean(), 100 * px["ice"].mean()))

    hexes, grid, rows = build_hexes(a, px)
    print(f"hex grid: {COLS} cols x {rows} rows -> {len(hexes)} cells")
    tcount = {}
    for h in hexes:
        tcount[h["terrain"]] = tcount.get(h["terrain"], 0) + 1
    print("hex terrain:", tcount)

    regions = build_regions(hexes, grid)
    print(f"continents={len(regions['continents'])} oceans={len(regions['oceans'])} "
          f"ranges={len(regions['ranges'])} rivers={len(regions['rivers'])}")

    politics = build_nations(hexes, grid, regions)
    print(f"nations={len(politics['nations'])} "
          f"claimed={politics['claimed_hexes']} frontier={politics['frontier_hexes']}")

    routes = build_routes(hexes, grid, regions, politics)
    print(f"routes: roads={len(routes['roads'])} sea_lanes={len(routes['sea_lanes'])} "
          f"ports={len(routes['ports'])} hubs={len(routes['hubs'])}")

    meta = dict(
        name="Vethara",
        hex_across_flats_mi=HEX_ACROSS_FLATS_MI,
        hexes_around_equator=HEXES_AROUND,
        circumference_mi=round(CIRCUMFERENCE_MI),
        circumference_km=round(CIRCUMFERENCE_MI / MI_PER_KM),
        radius_mi=round(RADIUS_MI),
        radius_km=round(RADIUS_MI / MI_PER_KM),
        diameter_mi=round(2 * RADIUS_MI),
        surface_area_mi2=round(SURFACE_AREA_MI2),
        surface_area_km2=round(SURFACE_AREA_MI2 / MI_PER_KM ** 2),
        hex_area_mi2=round(HEX_AREA_MI2),
        hex_area_km2=round(HEX_AREA_MI2 / MI_PER_KM ** 2),
        total_hexes_estimate=round(SURFACE_AREA_MI2 / HEX_AREA_MI2),
        grid_cols=COLS, grid_rows=rows,
        earth_circumference_mi=24901,
        land_fraction=round(tcount.get("land", 0) / len(hexes), 3),
        water_fraction=round(tcount.get("water", 0) / len(hexes), 3),
        ice_fraction=round(tcount.get("ice", 0) / len(hexes), 3),
        nation_count=len(politics["nations"]),
    )

    with open(os.path.join(DATA, "world_meta.json"), "w") as f:
        json.dump(meta, f, indent=2)
    # hexes.json: keep it compact for the web map
    with open(os.path.join(DATA, "hexes.json"), "w") as f:
        json.dump(dict(meta=meta, hexes=hexes), f, separators=(",", ":"))
    with open(os.path.join(DATA, "regions.json"), "w") as f:
        json.dump(regions, f, indent=2)
    with open(os.path.join(DATA, "nations.json"), "w") as f:
        json.dump(politics, f, indent=2)
    with open(os.path.join(DATA, "routes.json"), "w") as f:
        json.dump(routes, f, indent=2)

    sat = render_satellite(a, px)
    render_labeled(sat, regions)
    # globe views centred on the main landmasses + an ocean hemisphere
    cents = [(c["centroid"]["lon"], c["centroid"]["lat"]) for c in regions["continents"][:2]]
    render_globe(sat, cents[0][0] if cents else 0, 15, "primary")
    render_globe(sat, (cents[0][0] + 120) if cents else 120, 10, "east")
    render_globe(sat, (cents[0][0] + 240) if cents else 240, -10, "west")

    BIOME_COLORS = {
        "Open Ocean": (20, 60, 120), "Coastal Waters": (60, 130, 170),
        "Sea Ice": (220, 235, 245), "Glacier / Ice Cap": (235, 240, 250),
        "Polar Desert": (200, 205, 215), "Tundra": (160, 170, 140),
        "Boreal Forest (Taiga)": (40, 90, 70), "Temperate Forest": (40, 120, 55),
        "Temperate Grassland / Steppe": (170, 180, 90),
        "Mediterranean Scrub": (180, 160, 80), "Subtropical Forest": (60, 140, 70),
        "Hot Desert": (220, 195, 120), "Cold Desert / Steppe": (200, 180, 140),
        "Tropical Savanna": (190, 175, 90),
        "Tropical Seasonal Forest": (70, 150, 60), "Tropical Rainforest": (20, 100, 40),
        "Tropical Wet Plains": (90, 160, 80), "Montane Highlands": (130, 110, 90),
        "Alpine / High Mountain": (210, 210, 215),
    }
    render_overlay(hexes, "biome", lambda h: BIOME_COLORS.get(h["biome"], (0, 0, 0)),
                   "biome_map.png")
    render_overlay(hexes, "elev",
                   lambda h: ((30, 60, 120) if h["terrain"] != "land"
                              else tuple(int(c) for c in (40 + 200 * h["elev"],
                                                          120 - 60 * h["elev"],
                                                          60))),
                   "elevation_map.png")
    CB = {"polar": (235, 240, 250), "subpolar": (170, 200, 220),
          "cool_temperate": (90, 160, 180), "temperate": (90, 180, 110),
          "subtropical": (220, 200, 110), "tropical": (230, 160, 80),
          "equatorial": (210, 90, 70)}
    render_overlay(hexes, "climate",
                   lambda h: CB[h["climate"]] if h["terrain"] == "land" else (30, 55, 95),
                   "climate_map.png")
    render_political(hexes, grid, politics)
    render_routes(hexes, sat, routes, politics)
    print("renders written to", RENDER)


if __name__ == "__main__":
    main()
