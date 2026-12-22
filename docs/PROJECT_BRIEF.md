# Project Brief: Uherské Hradiště Interactive Virtual Guide (MVP)

## 1. Objective & Portfolio Differentiation
Build a bilingual (**Czech + English**) interactive virtual guide to **Uherské Hradiště** for **desktop web and tablets**, combining local history, synthesized voiceover, seasonal cultural events, and playful exploration of the town's eras—from its 1257 royal river-island founding and ~1720 Baroque fortress to Slovácko wine/folklore culture and the 20th-century history of the former prison.

As **Deployment Pattern #2** in a two-project portfolio, this repo demonstrates **Stateful Containerized Backend & Production Ops Engineering**: a single hardened Rust `axum` container serving persistent SQLite (WAL + FTS5), in-process ONNX semantic search (`ort`), scheduled `.ics`/JSON event ingestion, observability endpoints, and Range-streamed media behind Caddy auto-TLS—paired with a lightweight tablet-first PWA.

## 2. Authentic Uherské Hradiště Story Arc (MVP: 4–5 Curated Stops)
- **Stop 1 (Hero Vertical-Slice Chapter) — Bývalá věznice Uherské Hradiště (Former Prison):** Built in 1897, site of Gestapo and 1950s StB political persecution; closed after its final pre-reconstruction public tours in October 2026 ahead of opening as the *Národní památník* (2028–2030). Branching virtual exploration (*"Architecture & Timeline 1897–2030"* vs. *"Memory & the Path to the National Memorial"*) lets visitors experience the site meaningfully while it is physically closed.
- **Stop 2 — Masarykovo náměstí, Stará radnice & Jezuitská kolej (Reduta):** From King Přemysl Otakar II's fortified river island (1257) and Baroque fortress to modern festival heart (*Letní filmová škola*, *Slovácké slavnosti vína*, *Hradišťské Vánoce*).
- **Stop 3 — Mariánské náměstí & Slovácké muzeum / Smetanovy sady:** Crossroads of Great Moravian roots, folk art, and living public lectures (e.g., *Otevřená minulost* at HUB123).
- **Stop 4 — Vinné sklepy Mařatice & Park Rochus:** Slovácko winemaking heritage, historic cellar lane architecture (referencing the municipal *Stavebně-historický průzkum Mařatice*), and traditional folk buildings.
- **Stop 5 — Baťův kanál & řeka Morava:** How water shaped the town—from medieval defensive moats and floods to the 1930s canal and modern waterway.

## 3. Core Experience (MVP)
- **Interactive Time-Layer Map Stage:** Custom pan/zoom 2D/2.5D illustrated/cartographic map of Uherské Hradiště with an **era scrubber** (e.g., *1257 Island → 1720 Fortress → Today*) and clickable story stops—optimized for tablet touch without heavy WebGL overhead.
- **Synchronized Bilingual Chapters (CS / EN):** Per-cue synthesized narration with ambient soundscape ducking, branching perspective forks, synced map pans/era switches, and clickable transcripts.
- **Tactile Micro-Interactions:** Draggable "then vs. now" visual comparisons, clickable architectural callouts, and mood/time route presets (*"30 min Highlights"*, *"Hidden 20th-Century History"*, *"Wine, Folklore & Water"*).
- **City Events Panel:** Backed by SQLite and fed by `guide-api`'s scheduled `.ics`/JSON ingestion worker + curated seasonal seed data (*Slavnosti vína*, *LFŠ*, *Vánoční jarmark*, *Otevřená minulost*).
- **"Ask the Guide" Hybrid Search:** `POST /api/search` combining SQLite FTS5 (Czech/English tokenization) + `ort` ONNX embeddings to jump directly to the exact chapter and timestamp answering a visitor's question.

## 4. Proposed Repo Layout
```text
/
├── AGENTS.md
├── CREDITS.md
├── Dockerfile                   # Multi-stage Rust + Preact build, non-root runtime, HEALTHCHECK
├── docker-compose.yml           # guide-api + Caddy auto-TLS + persistent SQLite volume
├── deploy/Caddyfile             # TLS, zstd/gzip, Range requests, security headers
├── docs/
│   ├── PROJECT_BRIEF.md
│   ├── ARCHITECTURE.md          # Written in Phase 0
│   └── DEPLOY.md                # VPS / Fly.io runbook, SQLite WAL backup, memory profiling
├── content/
│   ├── schema/                  # JSON Schemas for tours, cues, hotspots, knowledge, events
│   ├── tours/                   # Bilingual CS/EN branching story graphs
│   ├── knowledge/               # Curated CS/EN historical snippets (with source citations)
│   └── events/seed.json         # Fallback seasonal Uherské Hradiště events
├── tools/
│   └── tts-gen/                 # Offline per-cue Supertone/supertonic-3 + ffmpeg -> Opus/AAC + cue_timings.json
├── crates/
│   ├── guide-validate/          # CLI: validates schemas, assets, CS/EN parity, builds SQLite search tables
│   └── guide-api/               # axum 0.8 + sqlx (SQLite WAL/FTS5) + ort hybrid search + .ics worker + metrics
├── web/                         # Preact + Vite + TS PWA (Service Worker, timeline engine, time-layer map, Web Audio)
└── assets/                      # Generated Opus/AAC audio, WebP/AVIF visuals, illustrated map layers
```

## 5. Phased MVP Plan
- **Phase 0 — Decisions & Architecture:** Confirm repo name, target container host (Fly.io vs. Hetzner/VPS), embedding model RAM budget, and exact 4–5 stops. Define JSON schemas and write `docs/ARCHITECTURE.md`.
- **Phase 1 — Vertical Slice (1 Complete Bilingual Chapter + API Core):** Build `guide-validate`, `tools/tts-gen/` (per-cue CS/EN audio + exact `cue_timings.json`), `guide-api` with SQLite WAL migrations + Range media streaming, and the Preact PWA with the pure-TS timeline engine playing **Stop 1 (Former Prison)** end-to-end.
- **Phase 2 — Time-Layer Map, Interactive Beats & Tablet Polish:** Build the custom pan/zoom Uherské Hradiště era-layer map canvas, "then vs. now" slider, branching perspective UI, landscape split-pane / portrait bottom-sheet gesture arbitration, Service Worker caching, and `prefers-reduced-motion`.
- **Phase 3 — Remaining Stops, `.ics` Event Worker & Hybrid `ort` Search:** Expand to all 4–5 stops, implement the scheduled `.ics`/JSON `EventSource` worker upserting into SQLite, and wire `POST /api/search` (SQLite FTS5 + `ort` embeddings with RRF) verified against a CS/EN recall test suite.
- **Phase 4 — Container Hardening & Live Deployment:** Ship multi-stage non-root `Dockerfile`, Caddy reverse proxy, `/healthz` + `/readyz` + `/metrics`, container RSS/latency benchmarks, live deployment, `docs/DEPLOY.md`, and a 20-second demo GIF.

## 6. Out of Scope (MVP)
- Heavy 3D WebGL/WebGPU city-scale engines (deliberately kept distinct from Repo 1).
- Native mobile GPS dead-reckoning / offline walking mode.
- Unconstrained LLM chatbot generation or browser-side 200 MB+ model downloads.
- Fragile HTML scraping of external sites (stick to structured `.ics`/JSON feeds + seeded fallback).

## 7. Open Decisions to Confirm Before Coding
1. **Final project/repo name** (e.g., `HradisteVrstvy`, `SrdceSlovacka`, `HradisteGuide`, `KrokyHradistem`).
2. **Hosting target for live container deploy** (Fly.io with persistent volume vs. small EU VPS + Docker Compose + Caddy).
3. **Embedding model RAM trade-off for `guide-api`:** `intfloat/multilingual-e5-small` (MIT, lighter RAM—fits comfortably on a 512 MB–1 GB instance) vs. `onnx-community/embeddinggemma-300m-ONNX` (`q8`, higher multilingual quality, MRL 256d, needs ~1–2 GB RAM headroom).
4. **Confirm hero vertical-slice stop** (Former Prison vs. Masarykovo náměstí / 1257 Founding) and whether to include all 5 stops in MVP or ship 3 first.
