#!/usr/bin/env python3
"""
build_standalone.py - bundle the interactive map into ONE self-contained file.

Reads web/index.html plus the generated data + render PNGs and writes
`vethara_standalone.html`, with every JSON payload and image inlined (images as
base64 data URIs). The result needs no server and no network: double-click it and
the full hex map + rotating globe run straight in the browser.

The web app (web/index.html) already supports an optional `window.VETHARA_EMBED`
payload; this script just produces it and prepends it to the page.
"""
import base64
import io
import json
import os

ROOT = os.path.dirname(os.path.abspath(__file__))


def b64(path, mime="image/png"):
    with open(path, "rb") as f:
        return f"data:{mime};base64," + base64.b64encode(f.read()).decode()


def b64_downscaled(path, width):
    """Embed a PNG downscaled to `width` px wide to keep the bundle small."""
    from PIL import Image
    im = Image.open(path).convert("RGB")
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, "PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def main():
    html = open(os.path.join(ROOT, "web", "index.html")).read()
    embed = {
        "hexes": json.load(open(os.path.join(ROOT, "data", "hexes.json"))),
        "regions": json.load(open(os.path.join(ROOT, "data", "regions.json"))),
        "nations": json.load(open(os.path.join(ROOT, "data", "nations.json"))),
        "routes": json.load(open(os.path.join(ROOT, "data", "routes.json"))),
        "tex": {
            # satellite is the heavy one; downscale it for the portable bundle
            "satellite": b64_downscaled(os.path.join(ROOT, "render", "satellite_map.png"), 1400),
            "political": b64(os.path.join(ROOT, "render", "political_map.png")),
            "biome": b64(os.path.join(ROOT, "render", "biome_map.png")),
            "climate": b64(os.path.join(ROOT, "render", "climate_map.png")),
            "elevation": b64(os.path.join(ROOT, "render", "elevation_map.png")),
            "terrain": b64(os.path.join(ROOT, "render", "biome_map.png")),
        },
    }
    payload = ("<script>window.VETHARA_EMBED=" +
               json.dumps(embed, separators=(",", ":")) + ";</script>")
    # inject right before the app's main inline script
    marker = "<script>\nconst MODES"
    assert marker in html, "could not find app script marker"
    out = html.replace(marker, payload + "\n<script>\nconst MODES", 1)
    dst = os.path.join(ROOT, "vethara_standalone.html")
    with open(dst, "w") as f:
        f.write(out)
    print(f"wrote {dst}  ({os.path.getsize(dst)/1e6:.1f} MB)")


if __name__ == "__main__":
    main()
