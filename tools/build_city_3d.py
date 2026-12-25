#!/usr/bin/env python3
"""Build a self-contained 3D city diorama (.glb) of Uherské Hradiště from ČÚZK Open Data (CC BY 4.0).

Combines:
  - INSPIRE Buildings WFS (bu-core2d:Building) cadastral footprints
  - DMP 1G LiDAR surface model (roofs, church towers, spires)
  - DMR 5G LiDAR bare-earth terrain model
  - Ortofoto ČR aerial imagery (embedded JPEG texture for ground + roofs)

Outputs:
  - assets/models/uh-city-today.glb (strict glTF 2.0 binary, Y-up, 1 unit = 100 m)
  - Optional diagnostic isometric preview PNG via --preview <path>
"""

from __future__ import annotations

import argparse
import io
import json
import math
import struct
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MAPS_DIR = ROOT / "assets" / "maps"
MODELS_DIR = ROOT / "assets" / "models"

# Exact EPSG:3857 bbox matching assets/maps/uh-today-ortofoto.jpg (1488x1600)
BBOX_MINX = 1942970.3
BBOX_MINY = 6285893.1
BBOX_MAXX = 1944306.3
BBOX_MAXY = 6287329.6
CENTER_LAT_DEG = 49.0692
MERC_COS = math.cos(math.radians(CENTER_LAT_DEG))
SCALE = 0.01  # 1 glTF unit = 100 real meters

CX = 0.5 * (BBOX_MINX + BBOX_MAXX)
CY = 0.5 * (BBOX_MINY + BBOX_MAXY)
SPAN_X = BBOX_MAXX - BBOX_MINX
SPAN_Y = BBOX_MAXY - BBOX_MINY

UA = {"User-Agent": "KrokyHradistem-3DBuilder/1.0 (+https://github.com/hubacekjakub/KrokyHradistem)"}


def fetch_bytes(url: str, timeout: int = 45) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def fetch_lidar_grid(service: str, width: int, height: int) -> np.ndarray:
    params = urllib.parse.urlencode(
        {
            "bbox": f"{BBOX_MINX},{BBOX_MINY},{BBOX_MAXX},{BBOX_MAXY}",
            "bboxSR": "3857",
            "imageSR": "3857",
            "size": f"{width},{height}",
            "format": "tiff",
            "pixelType": "F32",
            "f": "image",
        }
    )
    url = f"https://ags.cuzk.gov.cz/arcgis2/rest/services/{service}/ImageServer/exportImage?{params}"
    raw = fetch_bytes(url, timeout=45)
    arr = np.array(Image.open(io.BytesIO(raw)), dtype=np.float32)
    # Clean invalid/nodata values with median valid elevation
    valid = np.isfinite(arr) & (arr > 120.0) & (arr < 400.0)
    fill = float(np.median(arr[valid])) if np.any(valid) else 178.0
    arr = np.where(valid, arr, fill)
    print(f"Fetched {service}: {arr.shape}, min={arr.min():.2f}m, max={arr.max():.2f}m, med={fill:.2f}m")
    return arr


def parse_pos_list(text: str) -> list[tuple[float, float]]:
    nums = [float(t) for t in text.split()]
    pts = [(nums[i], nums[i + 1]) for i in range(0, len(nums) - 1, 2)]
    # Remove consecutive duplicate vertices & closing duplicate
    cleaned: list[tuple[float, float]] = []
    for p in pts:
        if not cleaned or (abs(p[0] - cleaned[-1][0]) > 1e-4 or abs(p[1] - cleaned[-1][1]) > 1e-4):
            cleaned.append(p)
    if len(cleaned) >= 2 and abs(cleaned[0][0] - cleaned[-1][0]) < 1e-4 and abs(cleaned[0][1] - cleaned[-1][1]) < 1e-4:
        cleaned.pop()
    return cleaned


def signed_area(ring: list[tuple[float, float]]) -> float:
    n = len(ring)
    if n < 3:
        return 0.0
    s = 0.0
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        s += x1 * y2 - x2 * y1
    return 0.5 * s


def ensure_ccw(ring: list[tuple[float, float]]) -> list[tuple[float, float]]:
    return ring if signed_area(ring) > 0 else list(reversed(ring))


def ensure_cw(ring: list[tuple[float, float]]) -> list[tuple[float, float]]:
    return ring if signed_area(ring) < 0 else list(reversed(ring))


def simplify_ring(ring: list[tuple[float, float]], tol_m: float = 0.35) -> list[tuple[float, float]]:
    """Drop nearly collinear cadastral edge vertices to cut triangle bloat without losing shape."""
    if len(ring) <= 4:
        return ring
    tol = tol_m / MERC_COS
    out: list[tuple[float, float]] = []
    n = len(ring)
    for i in range(n):
        prev_p = ring[(i - 1) % n]
        curr_p = ring[i]
        next_p = ring[(i + 1) % n]
        dx, dy = next_p[0] - prev_p[0], next_p[1] - prev_p[1]
        seg_len = math.hypot(dx, dy)
        if seg_len < 1e-6:
            continue
        dist = abs((curr_p[0] - prev_p[0]) * dy - (curr_p[1] - prev_p[1]) * dx) / seg_len
        if dist >= tol:
            out.append(curr_p)
    return out if len(out) >= 3 else ring


def fetch_buildings() -> list[tuple[list[tuple[float, float]], list[list[tuple[float, float]]]]]:
    """Return list of (exterior_ring_ccw, [interior_hole_cw, ...]) in EPSG:3857 using recursive tile split."""
    polygons: list[tuple[list[tuple[float, float]], list[list[tuple[float, float]]]]] = []
    seen_ids: set[str] = set()
    pad = 8.0
    max_per_req = 1000

    def query_tile(minx: float, miny: float, maxx: float, maxy: float, depth: int = 0) -> None:
        params = urllib.parse.urlencode(
            {
                "service": "WFS",
                "version": "2.0.0",
                "request": "GetFeature",
                "typeNames": "bu-core2d:Building",
                "srsName": "EPSG:3857",
                "bbox": f"{minx:.2f},{miny:.2f},{maxx:.2f},{maxy:.2f},EPSG:3857",
                "count": str(max_per_req),
            }
        )
        url = f"https://services.cuzk.gov.cz/wfs/inspire-bu-wfs.asp?{params}"
        raw = fetch_bytes(url, timeout=60)
        root = ET.fromstring(raw)

        returned = 0
        added = 0
        for elem in root.iter():
            tag = elem.tag.split("}")[-1]
            if tag != "Building":
                continue
            returned += 1
            gml_id = elem.attrib.get("{http://www.opengis.net/gml/3.2}id") or elem.attrib.get("id") or ""
            if gml_id:
                if gml_id in seen_ids:
                    continue
                seen_ids.add(gml_id)

            for poly in elem.iter():
                if poly.tag.split("}")[-1] != "Polygon":
                    continue
                ext_ring: list[tuple[float, float]] | None = None
                holes: list[list[tuple[float, float]]] = []
                for child in poly:
                    ctag = child.tag.split("}")[-1]
                    if ctag == "exterior":
                        pl = next((e for e in child.iter() if e.tag.split("}")[-1] == "posList" and e.text), None)
                        if pl is not None and pl.text:
                            r = simplify_ring(parse_pos_list(pl.text))
                            if len(r) >= 3:
                                ext_ring = ensure_ccw(r)
                    elif ctag == "interior":
                        pl = next((e for e in child.iter() if e.tag.split("}")[-1] == "posList" and e.text), None)
                        if pl is not None and pl.text:
                            r = simplify_ring(parse_pos_list(pl.text))
                            if len(r) >= 3 and abs(signed_area(r)) * (MERC_COS ** 2) >= 12.0:
                                holes.append(ensure_cw(r))
                if not ext_ring:
                    continue
                area_m2 = abs(signed_area(ext_ring)) * (MERC_COS ** 2)
                if area_m2 < 12.0:
                    continue
                cx = sum(p[0] for p in ext_ring) / len(ext_ring)
                cy = sum(p[1] for p in ext_ring) / len(ext_ring)
                if not (BBOX_MINX + pad <= cx <= BBOX_MAXX - pad and BBOX_MINY + pad <= cy <= BBOX_MAXY - pad):
                    continue
                polygons.append((ext_ring, holes))
                added += 1

        print(f"WFS tile d={depth} ({minx:.0f},{miny:.0f})-({maxx:.0f},{maxy:.0f}): returned={returned}, added={added}, total={len(polygons)}")
        if returned >= max_per_req and depth < 3:
            mx = 0.5 * (minx + maxx)
            my = 0.5 * (miny + maxy)
            query_tile(minx, my, mx, maxy, depth + 1)
            query_tile(mx, my, maxx, maxy, depth + 1)
            query_tile(minx, miny, mx, my, depth + 1)
            query_tile(mx, miny, maxx, my, depth + 1)

    query_tile(BBOX_MINX, BBOX_MINY, BBOX_MAXX, BBOX_MAXY, 0)
    return polygons


def cross_2d(o: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def point_in_tri(
    p: tuple[float, float],
    a: tuple[float, float],
    b: tuple[float, float],
    c: tuple[float, float],
) -> bool:
    c1 = cross_2d(a, b, p)
    c2 = cross_2d(b, c, p)
    c3 = cross_2d(c, a, p)
    return (c1 >= -1e-9) and (c2 >= -1e-9) and (c3 >= -1e-9)


def bridge_holes(
    outer: list[tuple[float, float]],
    holes: list[list[tuple[float, float]]],
) -> list[tuple[float, float]]:
    """Merge interior CW hole rings into an exterior CCW ring via simple rightmost-vertex bridge."""
    if not holes:
        return outer

    merged = list(outer)
    # Process holes from rightmost max-X downward so bridges stay clear of earlier holes
    ordered_holes = sorted(holes, key=lambda h: max(p[0] for p in h), reverse=True)
    for hole in ordered_holes:
        h_idx = max(range(len(hole)), key=lambda i: hole[i][0])
        hx, hy = hole[h_idx]

        # Find nearest visible vertex on merged ring to the right/closest distance
        best_m_idx = 0
        best_dist = float("inf")
        for i, (mx, my) in enumerate(merged):
            d = (mx - hx) ** 2 + (my - hy) ** 2
            if mx >= hx - 1e-6 and d < best_dist:
                best_dist = d
                best_m_idx = i
        if best_dist == float("inf"):
            best_m_idx = min(
                range(len(merged)),
                key=lambda i: (merged[i][0] - hx) ** 2 + (merged[i][1] - hy) ** 2,
            )

        reordered_hole = hole[h_idx:] + hole[:h_idx] + [hole[h_idx]]
        merged = merged[: best_m_idx + 1] + reordered_hole + [merged[best_m_idx]] + merged[best_m_idx + 1 :]
    return merged


def ear_clip(ring: list[tuple[float, float]]) -> list[tuple[int, int, int]]:
    """Robust 2D ear-clipping triangulation returning index triples into `ring`."""
    n = len(ring)
    if n < 3:
        return []
    if n == 3:
        return [(0, 1, 2)]

    indices = list(range(n))
    tris: list[tuple[int, int, int]] = []
    # Cap iterations to guarantee termination even on pathological cadastral slivers
    guard = n * n + 50
    i = 0
    while len(indices) > 3 and guard > 0:
        guard -= 1
        m = len(indices)
        i_prev = indices[(i - 1) % m]
        i_curr = indices[i % m]
        i_next = indices[(i + 1) % m]
        a, b, c = ring[i_prev], ring[i_curr], ring[i_next]
        cr = cross_2d(a, b, c)
        if cr > 1e-8:
            # Verify no other vertex sits inside triangle (a, b, c)
            has_inside = False
            for j in indices:
                if j in (i_prev, i_curr, i_next):
                    continue
                if ring[j] == a or ring[j] == b or ring[j] == c:
                    continue
                if point_in_tri(ring[j], a, b, c):
                    has_inside = True
                    break
            if not has_inside:
                tris.append((i_prev, i_curr, i_next))
                indices.pop(i % m)
                i = i % len(indices)
                continue
        i = (i + 1) % m

    if len(indices) == 3:
        tris.append((indices[0], indices[1], indices[2]))
    return tris


def sample_grid(grid: np.ndarray, ex: float, ny: float) -> float:
    h, w = grid.shape
    u = (ex - BBOX_MINX) / SPAN_X
    v = (BBOX_MAXY - ny) / SPAN_Y  # top row is max northing
    fx = min(max(u * (w - 1), 0.0), w - 1.001)
    fy = min(max(v * (h - 1), 0.0), h - 1.001)
    x0, y0 = int(fx), int(fy)
    tx, ty = fx - x0, fy - y0
    v00 = float(grid[y0, x0])
    v10 = float(grid[y0, x0 + 1])
    v01 = float(grid[y0 + 1, x0])
    v11 = float(grid[y0 + 1, x0 + 1])
    return (1 - ty) * ((1 - tx) * v00 + tx * v10) + ty * ((1 - tx) * v01 + tx * v11)


def point_in_ring(x: float, y: float, ring: list[tuple[float, float]]) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def world_to_gltf(ex: float, ny: float, elev_m: float, base_elev_m: float) -> tuple[float, float, float]:
    gx = (ex - CX) * MERC_COS * SCALE
    gy = (elev_m - base_elev_m) * SCALE
    gz = -(ny - CY) * MERC_COS * SCALE
    return gx, gy, gz


def world_to_uv(ex: float, ny: float) -> tuple[float, float]:
    u = min(max((ex - BBOX_MINX) / SPAN_X, 0.0), 1.0)
    # glTF UV origin is top-left (0, 0) matching image top row = BBOX_MAXY
    v = min(max((BBOX_MAXY - ny) / SPAN_Y, 0.0), 1.0)
    return u, v


def normalize(vx: float, vy: float, vz: float) -> tuple[float, float, float]:
    length = math.sqrt(vx * vx + vy * vy + vz * vz)
    if length < 1e-9:
        return (0.0, 1.0, 0.0)
    return (vx / length, vy / length, vz / length)


def tri_normal(
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    c: tuple[float, float, float],
) -> tuple[float, float, float]:
    ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
    vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
    return normalize(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)


class MeshBuilder:
    def __init__(self, has_uv: bool) -> None:
        self.has_uv = has_uv
        self.positions: list[float] = []
        self.normals: list[float] = []
        self.uvs: list[float] = []
        self.indices: list[int] = []

    def add_vertex(
        self,
        pos: tuple[float, float, float],
        norm: tuple[float, float, float],
        uv: tuple[float, float] | None = None,
    ) -> int:
        idx = len(self.positions) // 3
        self.positions.extend(pos)
        self.normals.extend(norm)
        if self.has_uv:
            self.uvs.extend(uv if uv is not None else (0.0, 0.0))
        return idx

    def add_tri(
        self,
        a: tuple[float, float, float],
        b: tuple[float, float, float],
        c: tuple[float, float, float],
        uva: tuple[float, float] | None = None,
        uvb: tuple[float, float] | None = None,
        uvc: tuple[float, float] | None = None,
        norm: tuple[float, float, float] | None = None,
    ) -> None:
        n = norm if norm is not None else tri_normal(a, b, c)
        ia = self.add_vertex(a, n, uva)
        ib = self.add_vertex(b, n, uvb)
        ic = self.add_vertex(c, n, uvc)
        self.indices.extend((ia, ib, ic))

    def add_quad(
        self,
        a: tuple[float, float, float],
        b: tuple[float, float, float],
        c: tuple[float, float, float],
        d: tuple[float, float, float],
        norm: tuple[float, float, float],
    ) -> None:
        ia = self.add_vertex(a, norm)
        ib = self.add_vertex(b, norm)
        ic = self.add_vertex(c, norm)
        id_ = self.add_vertex(d, norm)
        self.indices.extend((ia, ib, ic, ia, ic, id_))

    def add_fan_poly(
        self,
        pts: list[tuple[float, float, float]],
        uvs: list[tuple[float, float]],
        tris: list[tuple[int, int, int]],
        norm: tuple[float, float, float],
    ) -> None:
        base = self.vert_count
        for p, uv in zip(pts, uvs):
            self.add_vertex(p, norm, uv)
        for i0, i1, i2 in tris:
            self.indices.extend((base + i0, base + i1, base + i2))

    @property
    def tri_count(self) -> int:
        return len(self.indices) // 3

    @property
    def vert_count(self) -> int:
        return len(self.positions) // 3


def sample_building_heights(
    ext_ring: list[tuple[float, float]],
    holes: list[list[tuple[float, float]]],
    dmp: np.ndarray,
    dmr: np.ndarray,
) -> tuple[float, float, float, float, float]:
    """Return (z_ground, eave_h, peak_h, peak_ex, peak_ny) in real meters."""
    xs = [p[0] for p in ext_ring]
    ys = [p[1] for p in ext_ring]
    minx, maxx = max(min(xs), BBOX_MINX), min(max(xs), BBOX_MAXX)
    miny, maxy = max(min(ys), BBOX_MINY), min(max(ys), BBOX_MAXY)

    # Raster indices in DMP grid
    dh_h, dh_w = dmp.shape
    c0 = max(0, int((minx - BBOX_MINX) / SPAN_X * (dh_w - 1)))
    c1 = min(dh_w - 1, int(math.ceil((maxx - BBOX_MINX) / SPAN_X * (dh_w - 1))))
    r0 = max(0, int((BBOX_MAXY - maxy) / SPAN_Y * (dh_h - 1)))
    r1 = min(dh_h - 1, int(math.ceil((BBOX_MAXY - miny) / SPAN_Y * (dh_h - 1))))

    g_vals: list[float] = []
    dh_vals: list[float] = []
    peak_dh = -1.0
    peak_ex = sum(xs) / len(xs)
    peak_ny = sum(ys) / len(ys)

    for r in range(r0, r1 + 1):
        ny = BBOX_MAXY - (r / (dh_h - 1)) * SPAN_Y
        for c in range(c0, c1 + 1):
            ex = BBOX_MINX + (c / (dh_w - 1)) * SPAN_X
            if not point_in_ring(ex, ny, ext_ring):
                continue
            if any(point_in_ring(ex, ny, h) for h in holes):
                continue
            g = sample_grid(dmr, ex, ny)
            d = float(dmp[r, c])
            dh = d - g
            g_vals.append(g)
            dh_vals.append(dh)
            if dh > peak_dh:
                peak_dh = dh
                peak_ex = ex
                peak_ny = ny

    if not dh_vals:
        cx = sum(xs) / len(xs)
        cy = sum(ys) / len(ys)
        g = sample_grid(dmr, cx, cy)
        d = sample_grid(dmp, cx, cy)
        dh = max(3.5, min(38.0, d - g))
        return g, dh, dh, cx, cy

    z_ground = float(np.median(g_vals))
    p75 = float(np.percentile(dh_vals, 75))
    p96 = float(np.percentile(dh_vals, 96))
    eave_h = max(3.2, min(38.0, p75))
    peak_h = max(eave_h, min(46.0, p96))
    return z_ground, eave_h, peak_h, peak_ex, peak_ny


def build_scene(
    dmr: np.ndarray,
    dmp: np.ndarray,
    polygons: list[tuple[list[tuple[float, float]], list[list[tuple[float, float]]]]],
) -> tuple[MeshBuilder, MeshBuilder, MeshBuilder, MeshBuilder, float]:
    base_elev_m = float(np.percentile(dmr, 5))

    ground = MeshBuilder(has_uv=True)
    plinth = MeshBuilder(has_uv=False)
    walls = MeshBuilder(has_uv=False)
    roofs = MeshBuilder(has_uv=True)

    # 1. Textured terrain grid (32 x 34 — smooth over ~8m UH relief, ~4x smaller)
    nx, nz = 32, 34
    g_idx: list[list[int]] = []
    for j in range(nz + 1):
        v = j / nz
        ny = BBOX_MAXY - v * SPAN_Y
        row: list[int] = []
        for i in range(nx + 1):
            u = i / nx
            ex = BBOX_MINX + u * SPAN_X
            elev = sample_grid(dmr, ex, ny)
            pos = world_to_gltf(ex, ny, elev, base_elev_m)
            # Estimate smooth terrain normal
            ex_e = min(BBOX_MAXX, ex + 8.0)
            ny_n = min(BBOX_MAXY, ny + 8.0)
            elev_e = sample_grid(dmr, ex_e, ny)
            elev_n = sample_grid(dmr, ex, ny_n)
            p_e = world_to_gltf(ex_e, ny, elev_e, base_elev_m)
            p_n = world_to_gltf(ex, ny_n, elev_n, base_elev_m)
            norm = tri_normal(pos, p_e, p_n)
            if norm[1] < 0:
                norm = (-norm[0], -norm[1], -norm[2])
            row.append(ground.add_vertex(pos, norm, (u, v)))
        g_idx.append(row)

    for j in range(nz):
        for i in range(nx):
            a = g_idx[j][i]
            b = g_idx[j + 1][i]
            c = g_idx[j + 1][i + 1]
            d = g_idx[j][i + 1]
            ground.indices.extend((a, b, c, a, c, d))

    # 2. Limestone architectural plinth skirt down to y = -0.18
    plinth_y = -0.18
    top_edges = [
        ([world_to_gltf(BBOX_MINX + (i / nx) * SPAN_X, BBOX_MAXY, sample_grid(dmr, BBOX_MINX + (i / nx) * SPAN_X, BBOX_MAXY), base_elev_m) for i in range(nx + 1)], (0.0, 0.0, -1.0), True),
        ([world_to_gltf(BBOX_MINX + (i / nx) * SPAN_X, BBOX_MINY, sample_grid(dmr, BBOX_MINX + (i / nx) * SPAN_X, BBOX_MINY), base_elev_m) for i in range(nx + 1)], (0.0, 0.0, 1.0), False),
        ([world_to_gltf(BBOX_MINX, BBOX_MAXY - (j / nz) * SPAN_Y, sample_grid(dmr, BBOX_MINX, BBOX_MAXY - (j / nz) * SPAN_Y), base_elev_m) for j in range(nz + 1)], (-1.0, 0.0, 0.0), False),
        ([world_to_gltf(BBOX_MAXX, BBOX_MAXY - (j / nz) * SPAN_Y, sample_grid(dmr, BBOX_MAXX, BBOX_MAXY - (j / nz) * SPAN_Y), base_elev_m) for j in range(nz + 1)], (1.0, 0.0, 0.0), True),
    ]
    for pts, nrm, flip in top_edges:
        for k in range(len(pts) - 1):
            p0, p1 = pts[k], pts[k + 1]
            b0 = (p0[0], plinth_y, p0[2])
            b1 = (p1[0], plinth_y, p1[2])
            if flip:
                plinth.add_tri(p0, p1, b1, norm=nrm)
                plinth.add_tri(p0, b1, b0, norm=nrm)
            else:
                plinth.add_tri(p0, b1, p1, norm=nrm)
                plinth.add_tri(p0, b0, b1, norm=nrm)

    # 3. Extruded building walls & Ortofoto-textured roofs (with LiDAR tower/ridge peaks)
    max_h = 0.0
    built_count = 0
    for ext_ring, holes in polygons:
        z_ground, eave_h, peak_h, peak_ex, peak_ny = sample_building_heights(ext_ring, holes, dmp, dmr)
        max_h = max(max_h, peak_h)
        y_bot_elev = z_ground - 0.6
        y_eave_elev = z_ground + eave_h

        # Walls for exterior CCW ring + interior CW courtyard rings
        for ring in [ext_ring] + holes:
            m = len(ring)
            for k in range(m):
                x0, y0 = ring[k]
                x1, y1 = ring[(k + 1) % m]
                p0_bot = world_to_gltf(x0, y0, y_bot_elev, base_elev_m)
                p1_bot = world_to_gltf(x1, y1, y_bot_elev, base_elev_m)
                p1_top = world_to_gltf(x1, y1, y_eave_elev, base_elev_m)
                p0_top = world_to_gltf(x0, y0, y_eave_elev, base_elev_m)
                # Outward normal for CCW ring on XZ plane (right-handed Y-up)
                dx, dz = p1_bot[0] - p0_bot[0], p1_bot[2] - p0_bot[2]
                wall_n = normalize(-dz, 0.0, dx)
                walls.add_quad(p0_bot, p1_bot, p1_top, p0_top, norm=wall_n)

        # Roof cap: if LiDAR reveals a spire/ridge >= 2.2 m above eaves and no holes, raise fan to peak
        has_ridge = (peak_h - eave_h) >= 2.2 and not holes
        if has_ridge and point_in_ring(peak_ex, peak_ny, ext_ring):
            pk_pos = world_to_gltf(peak_ex, peak_ny, z_ground + peak_h, base_elev_m)
            pk_uv = world_to_uv(peak_ex, peak_ny)
            m = len(ext_ring)
            for k in range(m):
                x0, y0 = ext_ring[k]
                x1, y1 = ext_ring[(k + 1) % m]
                p0 = world_to_gltf(x0, y0, y_eave_elev, base_elev_m)
                p1 = world_to_gltf(x1, y1, y_eave_elev, base_elev_m)
                rn = tri_normal(p0, p1, pk_pos)
                if rn[1] < 0:
                    rn = (-rn[0], -rn[1], -rn[2])
                    roofs.add_tri(p1, p0, pk_pos, world_to_uv(x1, y1), world_to_uv(x0, y0), pk_uv, norm=rn)
                else:
                    roofs.add_tri(p0, p1, pk_pos, world_to_uv(x0, y0), world_to_uv(x1, y1), pk_uv, norm=rn)
        else:
            merged = bridge_holes(ext_ring, holes)
            tris = ear_clip(merged)
            if tris:
                pts = [world_to_gltf(x, y, y_eave_elev, base_elev_m) for x, y in merged]
                uvs = [world_to_uv(x, y) for x, y in merged]
                roofs.add_fan_poly(pts, uvs, tris, norm=(0.0, 1.0, 0.0))
        built_count += 1

    print(
        f"Built scene: {built_count} buildings, max_height={max_h:.1f}m | "
        f"ground={ground.tri_count}t, plinth={plinth.tri_count}t, walls={walls.tri_count}t, roofs={roofs.tri_count}t"
    )
    return ground, plinth, walls, roofs, max_h


def pack_glb(
    meshes: list[tuple[str, MeshBuilder, int]],
    materials: list[dict],
    jpeg_bytes: bytes,
    out_path: Path,
) -> int:
    bin_buf = bytearray()
    buffer_views: list[dict] = []
    accessors: list[dict] = []

    def append_bytes(data: bytes, target: int | None = None) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        offset = len(bin_buf)
        bin_buf.extend(data)
        bv: dict = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    def append_vec_accessor(vals: list[float], comps: int, acc_type: str) -> int:
        arr = np.asarray(vals, dtype=np.float32)
        bv_idx = append_bytes(arr.tobytes(), target=34962)  # ARRAY_BUFFER
        reshaped = arr.reshape(-1, comps)
        acc = {
            "bufferView": bv_idx,
            "componentType": 5126,  # FLOAT
            "count": int(reshaped.shape[0]),
            "type": acc_type,
            "min": [float(x) for x in reshaped.min(axis=0)],
            "max": [float(x) for x in reshaped.max(axis=0)],
        }
        idx = len(accessors)
        accessors.append(acc)
        return idx

    def append_idx_accessor(vals: list[int]) -> int:
        max_v = max(vals)
        if max_v < 65535:
            arr = np.asarray(vals, dtype=np.uint16)
            comp_type = 5123  # UNSIGNED_SHORT
        else:
            arr = np.asarray(vals, dtype=np.uint32)
            comp_type = 5125  # UNSIGNED_INT
        bv_idx = append_bytes(arr.tobytes(), target=34963)  # ELEMENT_ARRAY_BUFFER
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(arr.size),
            "type": "SCALAR",
            "min": [int(arr.min())],
            "max": [int(max_v)],
        }
        idx = len(accessors)
        accessors.append(acc)
        return idx

    img_bv = append_bytes(jpeg_bytes)

    gltf_meshes: list[dict] = []
    node_indices: list[int] = []
    nodes: list[dict] = []
    for name, mb, mat_idx in meshes:
        if mb.tri_count == 0:
            continue
        pos_acc = append_vec_accessor(mb.positions, 3, "VEC3")
        nrm_acc = append_vec_accessor(mb.normals, 3, "VEC3")
        idx_acc = append_idx_accessor(mb.indices)
        attrs: dict[str, int] = {"POSITION": pos_acc, "NORMAL": nrm_acc}
        if mb.has_uv:
            attrs["TEXCOORD_0"] = append_vec_accessor(mb.uvs, 2, "VEC2")
        mesh_idx = len(gltf_meshes)
        gltf_meshes.append(
            {
                "name": name,
                "primitives": [{"attributes": attrs, "indices": idx_acc, "material": mat_idx}],
            }
        )
        node_idx = len(nodes)
        nodes.append({"name": name, "mesh": mesh_idx})
        node_indices.append(node_idx)

    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "KrokyHradistem tools/build_city_3d.py (CUZK Open Data CC BY 4.0)",
        },
        "scene": 0,
        "scenes": [{"name": "UherskeHradiste", "nodes": node_indices}],
        "nodes": nodes,
        "meshes": gltf_meshes,
        "materials": materials,
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"bufferView": img_bv, "mimeType": "image/jpeg", "name": "ortofoto"}],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    json_chunk = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    bin_chunk = struct.pack("<II", len(bin_buf), 0x004E4942) + bytes(bin_buf)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + json_chunk + bin_chunk)
    return total_len


def render_preview(
    ground: MeshBuilder,
    plinth: MeshBuilder,
    walls: MeshBuilder,
    roofs: MeshBuilder,
    ortho_rgb: Image.Image,
    out_path: Path,
) -> None:
    """Quick software isometric preview renderer to visually verify the 3D city diorama."""
    W, H = 1200, 820
    img = Image.new("RGB", (W, H), (240, 233, 218))
    draw = ImageDraw.Draw(img)
    ortho_arr = np.asarray(ortho_rgb)
    oh, ow = ortho_arr.shape[:2]

    # Isometric camera looking from SW toward NE
    yaw = math.radians(32)
    pitch = math.radians(34)
    cy, sy = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)
    scale = 98.0

    def project(x: float, y: float, z: float) -> tuple[float, float, float]:
        rx = x * cy - z * sy
        rz = x * sy + z * cy
        ry = y * cp - rz * sp
        depth = y * sp + rz * cp
        return W * 0.5 + rx * scale, H * 0.53 - ry * scale, depth

    light = normalize(-0.45, 0.78, 0.42)
    items: list[tuple[float, list[tuple[float, float]], tuple[int, int, int]]] = []

    def add_mesh(mb: MeshBuilder, base_col: tuple[int, int, int] | None, use_tex: bool) -> None:
        pos = mb.positions
        nrm = mb.normals
        uvs = mb.uvs
        idx = mb.indices
        for k in range(0, len(idx), 3):
            i0, i1, i2 = idx[k], idx[k + 1], idx[k + 2]
            p0 = project(pos[3 * i0], pos[3 * i0 + 1], pos[3 * i0 + 2])
            p1 = project(pos[3 * i1], pos[3 * i1 + 1], pos[3 * i1 + 2])
            p2 = project(pos[3 * i2], pos[3 * i2 + 1], pos[3 * i2 + 2])
            depth = (p0[2] + p1[2] + p2[2]) / 3.0
            nx_, ny_, nz_ = nrm[3 * i0], nrm[3 * i0 + 1], nrm[3 * i0 + 2]
            ndotl = max(0.0, nx_ * light[0] + ny_ * light[1] + nz_ * light[2])
            shade = 0.48 + 0.58 * ndotl
            if use_tex:
                u = (uvs[2 * i0] + uvs[2 * i1] + uvs[2 * i2]) / 3.0
                v = (uvs[2 * i0 + 1] + uvs[2 * i1 + 1] + uvs[2 * i2 + 1]) / 3.0
                px = min(ow - 1, max(0, int(u * (ow - 1))))
                py = min(oh - 1, max(0, int(v * (oh - 1))))
                r, g, b = int(ortho_arr[py, px, 0]), int(ortho_arr[py, px, 1]), int(ortho_arr[py, px, 2])
            else:
                r, g, b = base_col or (235, 226, 208)
            col = (min(255, int(r * shade)), min(255, int(g * shade)), min(255, int(b * shade)))
            items.append((depth, [(p0[0], p0[1]), (p1[0], p1[1]), (p2[0], p2[1])], col))

    add_mesh(plinth, (214, 203, 184), False)
    add_mesh(ground, None, True)
    add_mesh(walls, (241, 233, 218), False)
    add_mesh(roofs, None, True)

    # Sort back-to-front (smaller depth first for this camera direction -> draw far first)
    items.sort(key=lambda t: t[0])
    for _, pts, col in items:
        draw.polygon(pts, fill=col)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path)
    print(f"Wrote preview PNG -> {out_path}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build 3D city .glb from ČÚZK Open Data")
    parser.add_argument("--out", type=Path, default=MODELS_DIR / "uh-city-today.glb")
    parser.add_argument("--tex-width", type=int, default=1024)
    parser.add_argument("--tex-quality", type=int, default=74)
    parser.add_argument("--preview", type=Path, default=None)
    args = parser.parse_args()

    ortho_src = MAPS_DIR / "uh-today-ortofoto.jpg"
    if not ortho_src.is_file():
        raise FileNotFoundError(f"Missing {ortho_src} — run tools/fetch_cuzk_maps.py first")

    with Image.open(ortho_src) as im:
        rgb = im.convert("RGB")
        tex_h = round(args.tex_width * (rgb.height / rgb.width))
        tex_img = rgb.resize((args.tex_width, tex_h), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        tex_img.save(buf, format="JPEG", quality=args.tex_quality, optimize=True)
        jpeg_bytes = buf.getvalue()
    print(f"Embedded Ortofoto JPEG: {args.tex_width}x{tex_h}, {len(jpeg_bytes)/1024:.1f} KB")

    dmr = fetch_lidar_grid("dmr5g", 256, 275)
    dmp = fetch_lidar_grid("dmp1g", 512, 550)
    polygons = fetch_buildings()
    if len(polygons) < 200:
        raise RuntimeError(f"Unexpectedly few buildings returned from ČÚZK WFS: {len(polygons)}")

    ground, plinth, walls, roofs, max_h = build_scene(dmr, dmp, polygons)

    materials = [
        {
            "name": "ortofoto_pbr",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.92,
            },
            "doubleSided": False,
        },
        {
            "name": "moravian_plaster",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.945, 0.914, 0.855, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.86,
            },
            "doubleSided": True,
        },
        {
            "name": "limestone_plinth",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.85, 0.80, 0.73, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.95,
            },
            "doubleSided": True,
        },
    ]

    total_bytes = pack_glb(
        [
            ("ground", ground, 0),
            ("plinth", plinth, 2),
            ("walls", walls, 1),
            ("roofs", roofs, 0),
        ],
        materials,
        jpeg_bytes,
        args.out,
    )
    total_tris = ground.tri_count + plinth.tri_count + walls.tri_count + roofs.tri_count
    total_verts = ground.vert_count + plinth.vert_count + walls.vert_count + roofs.vert_count
    print(
        f"DONE -> {args.out}: {total_bytes/1024:.1f} KB, "
        f"{total_tris} tris, {total_verts} verts, {len(polygons)} buildings, max_h={max_h:.1f}m"
    )

    if args.preview:
        render_preview(ground, plinth, walls, roofs, tex_img, args.preview)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
