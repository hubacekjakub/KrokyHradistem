# Project Brief: Uherské Hradiště Interactive Virtual Guide (MVP)

## 1. Objective & Architecture Pivot
Build a bilingual (**Czech default + English**) interactive virtual guide to **Uherské Hradiště** for **desktop web and tablets**, combining local history, synthesized voiceover, seasonal cultural events, and playful exploration of the town's eras—from its 1257 royal river-island founding and ~1716 Baroque fortress to Slovácko wine/folklore culture and the 20th-century history of the former prison.

**Hosting decision (updated):** Deployed as a **\$0 pure static PWA on GitHub Pages** (`https://hubacekjakub.github.io/KrokyHradistem/`). All validation, schema export, and search indexing run at build time via `guide-validate --export-static web/public`; no live backend server, container, or database is required at runtime. See [docs/DEPLOY.md](DEPLOY.md) for the exact trade-offs versus the earlier stateful Rust container design.

## 2. Authentic Uherské Hradiště Story Arc (MVP: 4–5 Curated Stops)
- **Stop 1 (Hero Vertical-Slice Chapter — Shipped) — Historické centrum (~1716 Linckův plán):** Masarykovo náměstí, Stará radnice & Jezuitská kolej (Reduta), expanding backward (1257 royal island / 1322 seal) and forward (1827 MZA Imperial Cadastre, 1905 skyline, Today).
- **Stop 2 — Bývalá věznice Uherské Hradiště (Former Prison):** Built in 1897, site of Gestapo and 1950s StB political persecution; branching exploration ahead of opening as the *Národní památník* (2028–2030).
- **Stop 3 — Mariánské náměstí & Slovácké muzeum / Smetanovy sady:** Crossroads of Great Moravian roots, folk art, and living public lectures (e.g., *Otevřená minulost* at HUB123).
- **Stop 4 — Vinné sklepy Mařatice & Park Rochus:** Slovácko winemaking heritage, historic cellar lane architecture (*Stavebně-historický průzkum Mařatice*), and traditional folk buildings.
- **Stop 5 — Baťův kanál & řeka Morava:** How water shaped the town—from medieval defensive moats and floods to the 1930s canal and modern waterway.

## 3. Core Experience (MVP)
- **Interactive Time-Layer Map Stage (`Kurátorský Atlas`):** Custom pan/zoom 2D/2.5D cartographic map of Uherské Hradiště with a continuous **era ruler**, independent composable **Data Layers** (`Vrstvy` drawer), and clickable Linck 1716 legend pins (`1–9`).
- **Synchronized Bilingual Chapters (CS / EN):** Per-cue narration timings with ambient Web Audio soundscape, branching perspective forks, synced map pans/era switches, and clickable transcripts.
- **Tactile Micro-Interactions & Comparison Studio:** Draggable "then vs. now" sliders (1716 vs. 1905 panorama), lazy-loaded Sketchfab 3D embeds / Blender `.glb` scan pipeline, and the Lightroom-style **`#/compare`** side-by-side Data Comparison studio.
- **City Events Panel:** Backed by static `data/events.json`, refreshed daily via GitHub Actions (`tools/sync_events.py` merging optional `.ics` feeds with curated seasonal seed data).
- **"Ask the Guide" Instant Search:** Client-side diacritic-folded BM25 search (`web/src/engine/search.ts`) over build-time exported `data/search_index.json`, jumping directly to the exact `(stop_id, node_id, cue_id, timestamp_ms)` — zero ONNX download in browser.

## 4. Repo Layout
```text
/
├── AGENTS.md
├── CREDITS.md
├── .github/workflows/pages.yml  # Build, validate, test, sync events & deploy to GitHub Pages
├── docs/
│   ├── PROJECT_BRIEF.md
│   ├── ARCHITECTURE.md          # Historical Phase 0 notes
│   ├── 3D_PIPELINE.md           # Headless Blender scan-to-glb guide
│   └── DEPLOY.md                # GitHub Pages deploy & static trade-offs
├── content/
│   ├── schema/                  # Exported JSON Schemas
│   ├── tours/                   # Bilingual CS/EN branching story graphs
│   ├── knowledge/               # Curated CS/EN historical snippets (with source citations)
│   ├── events/seed.json         # Curated seasonal Uherské Hradiště events
│   ├── compare_manifest.json    # Measured raw vs. WebP telemetry
│   └── search_eval.json         # 12-case CS/EN Recall@3 eval suite
├── tools/
│   ├── optimize_assets.py       # Pillow WebP + thumbnail generator
│   ├── sync_events.py           # Zero-dependency .ics + seed merger for CI
│   ├── mesh-prep/               # Headless Blender Draco/WebP .glb pipeline
│   └── tts-gen/                 # Planned offline per-cue Supertone/supertonic-3 + ffmpeg
├── crates/
│   ├── guide-common/            # Shared schemas & helpers
│   └── guide-validate/          # Build-time validator & static site exporter
├── web/                         # Preact + Vite + TS PWA (Service Worker, timeline, BM25 search, map, Compare)
└── assets/                      # Archival plans, WebP/thumbs, cue timings, future audio/glb
```

## 5. Out of Scope (MVP)
- Always-on backend server, live SQLite database writes, or server-side ONNX Runtime embeddings.
- Heavy 3D WebGL/WebGPU city-scale engines.
- Native mobile GPS dead-reckoning / offline walking mode.
- Unconstrained LLM chatbot generation or browser-side 200 MB+ model downloads.
