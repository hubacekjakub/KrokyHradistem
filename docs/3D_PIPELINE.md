# 3D Scan-to-Web Pipeline (Blender → Web-Ready `.glb`)

How **KrokyHradistem** converts raw photogrammetry / LiDAR / museum 3D scans into fast, tablet-safe web models (`<model-viewer>` / glTF 2.0) without hurting PWA startup speed or iPadOS Safari GPU memory.

---

## 1. Recommended Target Budgets

| Preset | Target Use Case | Triangles | Max Texture | Texture Codec | Target `.glb` Size |
| :--- | :--- | ---: | ---: | :--- | ---: |
| **`mobile`** *(default)* | Small artifacts (*kachel*, *gombík*, architectural details) & tablets | ≤ 25 000 | 1024 × 1024 | WebP q80 *(or KTX2)* | **0.5 – 2.0 MB** |
| **`desktop`** | Single landmark facade (Stará radnice, Reduta portal) | ≤ 60 000 | 2048 × 2048 | WebP q84 *(or KTX2)* | **2.0 – 5.0 MB** |
| **`hero`** | Full fortress / square overview (e.g., ~1720 town model) | ≤ 100 000 | 2048 × 2048 | KTX2 (UASTC/ETC1S) | **4.0 – 8.0 MB** |

### Why WebP vs. KTX2 (Basis Universal)?
- **WebP inside `.glb`** (`export_image_format='WEBP'`): smallest download size, built straight into Blender 4.x/5.x, universally decoded by browsers — **however**, decoded textures still expand to uncompressed RGBA in GPU VRAM (~16 MB per 2048×2048 map).
- **KTX2 / Basis Universal** (optional `-Ktx2` flag via `@gltf-transform/cli`): stays **compressed directly in GPU VRAM** (~4–6× less memory on iPadOS Safari!). Use `-Ktx2` for large `hero` models or multi-texture photogrammetry scans.
- **Draco Geometry Compression:** Shrinks vertex positions/normals/UVs by **80–92%** (`14 / 10 / 12`-bit quantization, level `6`).

---

## 2. Converting a Scan Locally (Headless Blender)

```powershell
# Basic mobile/tablet conversion (Draco + WebP textures + parchment poster + stats JSON)
.\tools\mesh-prep\prepare_scan.ps1 `
  -InputModel "raw\reduta-scan.obj" `
  -OutputGlb "assets\models\reduta.glb" `
  -Preset mobile `
  -Poster "assets\images\city-center\reduta-poster.webp" `
  -Report "assets\models\reduta.report.json"

# High-detail scan with high-to-low normal-map baking + KTX2 GPU textures
.\tools\mesh-prep\prepare_scan.ps1 `
  -InputModel "raw\fortress-highpoly.ply" `
  -OutputGlb "assets\models\fortress-1720.glb" `
  -Preset hero `
  -BakeNormals `
  -Ktx2
```

If Blender is installed in a non-default location, set `$env:BLENDER_BIN = "D:\Apps\Blender\blender.exe"` before running.

### What `convert_scan.py` Does Automatically
1. Imports `.obj`, `.ply`, `.fbx`, `.stl`, `.glb`, `.gltf`, or `.blend`.
2. Joins multi-part scan meshes, applies transforms, welds duplicate vertices, and removes loose geometry.
3. Centers the model on `X=0, Y=0` with its base resting on `Z=0` for clean orbiting.
4. Decimates triangles to budget (`COLLAPSE` modifier preserving UVs).
5. Optionally bakes a tangent-space normal map from the high-poly scan onto the decimated mesh (`--bake-normals`, Cycles CPU).
6. Resizes textures to power-of-two friendly max dimensions (`1024` or `2048`).
7. Renders a warm archival parchment poster (`#EFE7D6`) when `--render-poster` is provided.
8. Exports `.glb` with **WebP textures + Draco mesh compression** and writes a JSON telemetry report.

---

## 3. Wiring a Converted `.glb` into a Story Stop

Place the exported files in `assets/models/<id>.glb` and `assets/images/<stop>/<id>-poster.webp`, then set the hotspot provider in `content/tours/stops/<stop>.json`:

```json
{
  "id": "hs_reduta_3d",
  "kind": "model_3d",
  "at_cue_id": "c2",
  "label": { "cs": "3D sken: Reduta", "en": "3D Scan: Reduta" },
  "provider": "glb",
  "glb_asset": "models/reduta.glb",
  "poster_asset": "images/city-center/reduta-poster.webp",
  "description": { "cs": "...", "en": "..." },
  "attribution": "Author / capture device",
  "license": "CC BY 4.0 / Project original",
  "citation_ids": ["cit_uh_gis"]
}
```

Then run `cargo run -p guide-validate -- --build-db data/guide_content.db` — it verifies both `.glb` and poster exist on disk and checks attribution & license completeness.
