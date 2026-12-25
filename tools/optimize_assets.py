"""Optimize raw archival assets into web-ready WebP layers & thumbnails.

Writes `content/compare_manifest.json` with exact measured dimensions, byte sizes,
and percentage savings so the Lightroom-style `/compare` view shows real telemetry.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
CONTENT = ROOT / "content"

# (id, raw_rel_for_compare, source_rel_to_encode, web_rel, thumb_rel, max_dim, quality,
#  title_cs, title_en, used_in_cs, used_in_en, notes_cs, notes_en, license, source_url)
JOBS: list[dict[str, Any]] = [
    {
        "id": "linck-1716-plan",
        "raw_asset": "maps/uh-1716-linck.jpg",
        "encode_src": "maps/uh-1716-plan.jpg",
        "web_asset": "maps/uh-1716-plan.webp",
        "thumb_asset": "maps/uh-1716-plan-thumb.webp",
        "max_dim": 1600,
        "quality": 82,
        "title": {
            "cs": "Linckův plán pevnosti (1716) — půdorys",
            "en": "Linck Fortress Plan (1716) — ground plan",
        },
        "used_in": {
            "cs": "Vrstva mapy · Výchozí vrstva (1716)",
            "en": "Map Layer · Default layer (1716)",
        },
        "notes": {
            "cs": "Z plného archivního listu vyříznut téměř čtvercový půdorys bastionů a převeden do WebP (max 1600 px) — ostřejší lícování s katastrem 1827 a zlomek velikosti.",
            "en": "Cropped near-square bastion plan from the full archival sheet and encoded to WebP (max 1600 px) for crisp alignment with the 1827 cadastre and smaller transfer.",
        },
        "attribution": "Norbert Wenzel von Linck (1716)",
        "license": "Public domain",
        "source_url": "https://commons.wikimedia.org/wiki/File:Linck,_Uhersk%C3%A9_Hradi%C5%A1t%C4%9B_Fortress,_1716.jpg",
    },
    {
        "id": "linck-1716-pano",
        "raw_asset": "maps/uh-1716-linck.jpg",
        "encode_src": "images/city-center/linck-1716-panorama.jpg",
        "web_asset": "images/city-center/linck-1716-panorama.webp",
        "thumb_asset": "images/city-center/linck-1716-panorama-thumb.webp",
        "max_dim": 1600,
        "quality": 84,
        "title": {
            "cs": "Linck 1716 — malované panorama (veduta)",
            "en": "Linck 1716 — painted skyline panorama",
        },
        "used_in": {
            "cs": "Srovnání 1716 vs. 1905 · Scéna 3D & Srovnání",
            "en": "1716 vs. 1905 Compare · 3D & Compare stage",
        },
        "notes": {
            "cs": "Horní malovaná veduta (včetně hradu Buchlova vpravo) extrahována z původního listu pro přímé srovnání s pohlednicí z roku 1905.",
            "en": "Top painted veduta (including Buchlov Castle on the right) extracted from the original sheet for direct skyline comparison against the 1905 postcard.",
        },
        "attribution": "Norbert Wenzel von Linck (1716)",
        "license": "Public domain",
        "source_url": "https://commons.wikimedia.org/wiki/File:Linck,_Uhersk%C3%A9_Hradi%C5%A1t%C4%9B_Fortress,_1716.jpg",
    },
    {
        "id": "mza-1827",
        "raw_asset": "maps/uh-1827-mza.jpg",
        "encode_src": "maps/uh-1827-mza.jpg",
        "web_asset": "maps/uh-1827-mza.webp",
        "thumb_asset": "maps/uh-1827-mza-thumb.webp",
        "max_dim": 1600,
        "quality": 82,
        "title": {
            "cs": "Stabilní katastr — jádro města (MZA 1827)",
            "en": "Imperial Cadastre — historic center (MZA 1827)",
        },
        "used_in": {
            "cs": "Vrstva mapy · Katastr 1827",
            "en": "Map Layer · 1827 Cadastre",
        },
        "notes": {
            "cs": "Ručně kolorovaný otisk Moravského zemského archivu optimalizován z JPG do WebP (max 1600 px) bez ztráty čitelnosti parcel a uliční sítě.",
            "en": "Hand-colored Moravian Provincial Archives plate converted from JPG to WebP (max 1600 px) while preserving parcel numbers and street lines.",
        },
        "attribution": "Moravský zemský archiv (1827)",
        "license": "Public domain",
        "source_url": "https://commons.wikimedia.org/wiki/File:MZA,_D9,_MOR274418730,_Ungarisch_Hradisch_-_Zentrum.jpg",
    },
    {
        "id": "postcard-1905",
        "raw_asset": "images/city-center/square-1905.jpg",
        "encode_src": "images/city-center/panorama-1905.jpg",
        "web_asset": "images/city-center/panorama-1905.webp",
        "thumb_asset": "images/city-center/panorama-1905-thumb.webp",
        "max_dim": 1280,
        "quality": 84,
        "title": {
            "cs": "Pohlednice 1905 — panorama přes Moravu",
            "en": "1905 Postcard — skyline across the Morava",
        },
        "used_in": {
            "cs": "Srovnání 1716 vs. 1905 · Scéna 3D & Srovnání",
            "en": "1716 vs. 1905 Compare · 3D & Compare stage",
        },
        "notes": {
            "cs": "Oříznutá pouze horní obrazová část ze staré oboustranné pohlednice (bez textu a známky) a převedená do WebP.",
            "en": "Cropped solely the upper skyline illustration from the double-sided 1905 postcard (removing handwriting and stamp) and encoded to WebP.",
        },
        "attribution": "Wikimedia Commons (1905)",
        "license": "Public domain",
        "source_url": "https://commons.wikimedia.org/wiki/File:Uherske_hradiste_1905_postcard.jpg",
    },
    {
        "id": "cuzk-ztm10",
        "raw_asset": "maps/uh-today-ztm10.png",
        "encode_src": "maps/uh-today-ztm10.png",
        "web_asset": "maps/uh-today-ztm10.webp",
        "thumb_asset": "maps/uh-today-ztm10-thumb.webp",
        "max_dim": 1600,
        "quality": 86,
        "title": {
            "cs": "Základní topografická mapa 1 : 10 000 (ČÚZK ZTM10)",
            "en": "Topographic Map 1 : 10 000 (ČÚZK ZTM10)",
        },
        "used_in": {
            "cs": "Vrstva mapy · Dnes (ZTM10)",
            "en": "Map Layer · Today (ZTM10)",
        },
        "notes": {
            "cs": "Otevřená data ČÚZK (WMS ZTM10, EPSG:3857) zarovnaná nad jádro města přesně jako Stabilní katastr 1827 a převedená z PNG do WebP.",
            "en": "ČÚZK Open Data (WMS ZTM10, EPSG:3857) framed over the historic core to match the 1827 Imperial Cadastre and converted from PNG to WebP.",
        },
        "attribution": "© ČÚZK — ZTM10 (otevřená data)",
        "license": "CC BY 4.0",
        "source_url": "https://geoprohlizec.cuzk.cz/",
    },
    {
        "id": "cuzk-ortofoto",
        "raw_asset": "maps/uh-today-ortofoto.jpg",
        "encode_src": "maps/uh-today-ortofoto.jpg",
        "web_asset": "maps/uh-today-ortofoto.webp",
        "thumb_asset": "maps/uh-today-ortofoto-thumb.webp",
        "max_dim": 1600,
        "quality": 82,
        "title": {
            "cs": "Ortofoto ČR — historické centrum (ČÚZK)",
            "en": "Aerial Orthophoto — historic center (ČÚZK)",
        },
        "used_in": {
            "cs": "Vrstva mapy · Dnes (Ortofoto)",
            "en": "Map Layer · Today (Orthophoto)",
        },
        "notes": {
            "cs": "Aktuální letecký snímek z otevřených dat ČÚZK (WMS ORTOFOTO, EPSG:3857) optimalizovaný do WebP pro plynulé prolínání s mapou ZTM10 a katastrem 1827.",
            "en": "Current aerial imagery from ČÚZK Open Data (WMS ORTOFOTO, EPSG:3857) optimized to WebP for smooth blending with ZTM10 and the 1827 cadastre.",
        },
        "attribution": "© ČÚZK — Ortofoto ČR (otevřená data)",
        "license": "CC BY 4.0",
        "source_url": "https://geoprohlizec.cuzk.cz/",
    },
    {
        "id": "medieval-model",
        "raw_asset": "images/city-center/medieval-model.jpg",
        "encode_src": "images/city-center/medieval-model.jpg",
        "web_asset": "images/city-center/medieval-model.webp",
        "thumb_asset": "images/city-center/medieval-model-thumb.webp",
        "max_dim": 1280,
        "quality": 82,
        "title": {
            "cs": "Digitální model středověkého Hradiště",
            "en": "Medieval Hradiště digital model",
        },
        "used_in": {
            "cs": "Náhradní náhled 3D karty (Slovácké muzeum)",
            "en": "Fallback poster for 3D card (Slovácko Museum)",
        },
        "notes": {
            "cs": "Převedeno do WebP pro rychlé načtení v mobilním i tabletovém režimu.",
            "en": "Converted to WebP for fast loading on phones and tablets.",
        },
        "attribution": "Howard Percy — Wikimedia Commons",
        "license": "CC BY-SA 3.0",
        "source_url": "https://commons.wikimedia.org/wiki/File:UherskeHradisteMedievalTimesModel.jpg",
    },
]

# Extra standalone WebP optimizations not required as compare pairs
EXTRA_IMAGES = [
    ("images/city-center/veduta-1728.jpg", "images/city-center/veduta-1728.webp", 800, 82),
    ("images/city-center/square-today.jpg", "images/city-center/square-today.webp", 1280, 80),
]


def resize_fit(img: Image.Image, max_dim: int) -> Image.Image:
    w, h = img.size
    longest = max(w, h)
    if longest <= max_dim:
        return img
    scale = max_dim / longest
    return img.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.Resampling.LANCZOS)


def to_rgb(img: Image.Image) -> Image.Image:
    return img.convert("RGB") if img.mode not in ("RGB", "L") else img.convert("RGB")


def main() -> None:
    items: list[dict[str, Any]] = []
    total_raw = 0
    total_web = 0
    total_thumb = 0

    for job in JOBS:
        raw_path = ASSETS / job["raw_asset"]
        src_path = ASSETS / job["encode_src"]
        web_path = ASSETS / job["web_asset"]
        thumb_path = ASSETS / job["thumb_asset"]

        with Image.open(raw_path) as raw_img:
            raw_w, raw_h = raw_img.size
        raw_bytes = raw_path.stat().st_size

        with Image.open(src_path) as src_img:
            rgb = to_rgb(src_img)
            web_img = resize_fit(rgb, job["max_dim"])
            web_img.save(web_path, format="WEBP", quality=job["quality"], method=6)
            web_w, web_h = web_img.size

            thumb_img = resize_fit(rgb, 360)
            thumb_img.save(thumb_path, format="WEBP", quality=78, method=6)

        web_bytes = web_path.stat().st_size
        thumb_bytes = thumb_path.stat().st_size
        savings_pct = round((1.0 - (web_bytes / raw_bytes)) * 100.0, 1) if raw_bytes else 0.0

        total_raw += raw_bytes
        total_web += web_bytes
        total_thumb += thumb_bytes

        items.append(
            {
                "id": job["id"],
                "title": job["title"],
                "used_in": job["used_in"],
                "notes": job["notes"],
                "attribution": job["attribution"],
                "license": job["license"],
                "source_url": job["source_url"],
                "raw_asset": job["raw_asset"],
                "raw_format": raw_path.suffix.lstrip(".").upper(),
                "raw_width": raw_w,
                "raw_height": raw_h,
                "raw_bytes": raw_bytes,
                "web_asset": job["web_asset"],
                "web_format": "WEBP",
                "web_width": web_w,
                "web_height": web_h,
                "web_bytes": web_bytes,
                "thumb_asset": job["thumb_asset"],
                "thumb_bytes": thumb_bytes,
                "savings_pct": savings_pct,
            }
        )
        print(
            f"  {job['id']:18s}  raw={raw_bytes/1024:7.1f} KB ({raw_w}x{raw_h})"
            f" -> web={web_bytes/1024:6.1f} KB ({web_w}x{web_h}) [{savings_pct:5.1f}%]"
            f"  thumb={thumb_bytes/1024:4.1f} KB"
        )

    for src_rel, web_rel, max_dim, quality in EXTRA_IMAGES:
        src_path = ASSETS / src_rel
        web_path = ASSETS / web_rel
        if not src_path.is_file():
            continue
        with Image.open(src_path) as img:
            out = resize_fit(to_rgb(img), max_dim)
            out.save(web_path, format="WEBP", quality=quality, method=6)
        print(
            f"  extra {web_rel:45s} {src_path.stat().st_size/1024:6.1f} KB -> {web_path.stat().st_size/1024:6.1f} KB"
        )

    overall_savings = round((1.0 - (total_web / total_raw)) * 100.0, 1) if total_raw else 0.0
    manifest = {
        "schema_version": 1,
        "total_raw_bytes": total_raw,
        "total_web_bytes": total_web,
        "total_thumb_bytes": total_thumb,
        "overall_savings_pct": overall_savings,
        "items": items,
    }
    out_manifest = CONTENT / "compare_manifest.json"
    out_manifest.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(
        f"\nTOTAL: raw={total_raw/1024:.1f} KB -> web={total_web/1024:.1f} KB"
        f" ({overall_savings:.1f}% saved), thumbs={total_thumb/1024:.1f} KB"
    )
    print(f"Wrote {out_manifest}")


if __name__ == "__main__":
    main()
