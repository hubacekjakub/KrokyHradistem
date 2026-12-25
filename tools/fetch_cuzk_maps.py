#!/usr/bin/env python3
"""Fetch official ČÚZK Open Data (CC BY 4.0) WMS maps for Uherské Hradiště historic center.

Downloads matching 1488x1600 plates (same aspect ratio as MZA 1827 Imperial Cadastre)
from:
  - Ortofoto ČR (JPEG): https://ags.cuzk.gov.cz/arcgis1/services/ORTOFOTO/MapServer/WMSServer
  - ZTM10 1:10 000 (PNG): https://ags.cuzk.gov.cz/arcgis1/services/ZTM/ZTM10/MapServer/WMSServer
"""

from __future__ import annotations

import argparse
import math
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAPS_DIR = ROOT / "assets" / "maps"

# Match MZA 1827 plate dimensions (1488 x 1600)
WIDTH = 1488
HEIGHT = 1600

EARTH_RADIUS_M = 6378137.0


def lonlat_to_3857(lon: float, lat: float) -> tuple[float, float]:
    x = EARTH_RADIUS_M * math.radians(lon)
    y = EARTH_RADIUS_M * math.log(math.tan(math.pi / 4.0 + math.radians(lat) / 2.0))
    return x, y


def fetch_wms(
    endpoint: str,
    bbox_3857: tuple[float, float, float, float],
    fmt: str,
    out_path: Path,
) -> None:
    params = {
        "SERVICE": "WMS",
        "VERSION": "1.3.0",
        "REQUEST": "GetMap",
        "LAYERS": "0",
        "STYLES": "",
        "CRS": "EPSG:3857",
        "BBOX": ",".join(f"{v:.2f}" for v in bbox_3857),
        "WIDTH": str(WIDTH),
        "HEIGHT": str(HEIGHT),
        "FORMAT": fmt,
    }
    url = f"{endpoint}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "KrokyHradistem-MapFetcher/1.0 (+https://github.com/hubacekjakub/KrokyHradistem)"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        ctype = resp.headers.get("Content-Type", "")
        data = resp.read()
    if "xml" in ctype.lower() or data[:64].lstrip().startswith((b"<?xml", b"<ServiceException")):
        raise RuntimeError(f"WMS error from {endpoint} (Content-Type={ctype}): {data[:400]!r}")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(data)
    print(f"Saved {out_path} ({len(data)/1024:.1f} KB, Content-Type={ctype})")


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch ČÚZK Ortofoto & ZTM10 for Uherské Hradiště")
    parser.add_argument("--lat", type=float, default=49.0692)
    parser.add_argument("--lon", type=float, default=17.4600)
    parser.add_argument("--half-width-m", type=float, default=668.0)
    args = parser.parse_args()

    cx, cy = lonlat_to_3857(args.lon, args.lat)
    hw = args.half_width_m
    hh = hw * (HEIGHT / WIDTH)
    bbox = (cx - hw, cy - hh, cx + hw, cy + hh)
    print(f"Center ({args.lat}, {args.lon}) -> EPSG:3857 bbox={tuple(round(v, 1) for v in bbox)}")

    fetch_wms(
        "https://ags.cuzk.gov.cz/arcgis1/services/ORTOFOTO/MapServer/WMSServer",
        bbox,
        "image/jpeg",
        MAPS_DIR / "uh-today-ortofoto.jpg",
    )
    fetch_wms(
        "https://ags.cuzk.gov.cz/arcgis1/services/ZTM/ZTM10/MapServer/WMSServer",
        bbox,
        "image/png",
        MAPS_DIR / "uh-today-ztm10.png",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
