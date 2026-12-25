---
description: Standing architecture, static GitHub Pages deployment invariants, audio timeline rules, and bilingual content guidelines for the Uherské Hradiště Virtual Guide.
---

# AGENTS.md — Uherské Hradiště Virtual Guide (Web & Tablets)

## Role & Deployment Identity
Portfolio full-stack multimedia & data-pipeline project built on a **Zero-Backend Static PWA (GitHub Pages)** architecture:
- **Build-Time Rust Validator & Exporter (`guide-validate`):** Validates JSON schemas, bilingual CS/EN parity, DAG reachability, cue timings, landmark coordinates, and asset integrity, then emits static JSON bundles + a compact search index (`web/public/data/`) and copies optimized media (`web/public/assets/`).
- **Static Hosting & CDN:** Published directly to **GitHub Pages** via `.github/workflows/pages.yml` (automatic HTTPS, Brotli/Gzip, HTTP `Range` streaming for future audio, daily scheduled `.ics` event refresh via `tools/sync_events.py`).
- **Tablet-First PWA Frontend (`web/`):** Lightweight **Preact + Vite + TypeScript PWA** featuring the **Kurátorský Atlas** interactive **Time-Layer Historical Map & Story Stage**, Lightroom-style `/compare` inspection view, client-side diacritic-folded BM25 search (`web/src/engine/search.ts`), synchronized **Web Audio API** mixer, and Service Worker caching.

## Hard Architectural Boundaries
1. **Deliberately Distinct Visual Stack (No GIS/3D Clone):** Do **not** bolt on MapLibre GL JS + Three.js city engines here. Build a custom lightweight **interactive 2D/2.5D illustrated & historical time-layer map** (pan-zoom stage with era-blending overlays: 1257 royal river island → ~1716 Baroque fortress → 1827 Imperial Cadastre → 1905 → today) paired with tactile "then vs. now" sliders, separate composable data layers, and lazy-loaded 3D hotspot embeds / Draco+WebP `.glb` scans.
2. **Single Deterministic Playhead:** One pure-TypeScript timeline state machine (`web/src/engine/timeline.ts`) drives narration audio, ambient soundscape ducking/crossfading, map pan/zoom & era-layer keyframes, active clickable transcript cues, and interactive hotspots. Seeking or switching story branches must keep every subsystem strictly in sync.
3. **Zero-Server Bilingual Search (No Browser ONNX Download):** Never force tablets to download 100–300 MB ONNX models in the browser. Use the build-time exported `search_index.json` + pure-TS diacritic-folded BM25 search with Czech inflection prefix matching (`web/src/engine/search.ts`), returning verbatim grounded Czech/English excerpts and exact `(stop_id, node_id, cue_id, timestamp_ms)` jump targets. No unconstrained LLM chatbot generation.
4. **Offline Per-Cue Bilingual TTS Pipeline:** Generate Czech (`cs`) and English (`en`) narration **cue-by-cue** offline (`tools/tts-gen/`) and stitch with deterministic pauses via `ffmpeg`, emitting exact millisecond `cue_timings.json` (zero forced-alignment drift).
5. **Scheduled Static Event Ingestion:** `tools/sync_events.py` merges curated seeded events (`content/events/seed.json`) with optional `.ics` feeds (`EVENTS_ICS_URLS`) during the GitHub Actions build and daily cron run, writing static `events.json` cleanly with graceful fallback if upstream feeds are unreachable.
6. **Data-Driven Content Validation:** Zero hardcoded story text, coordinates, or timings in UI components. All tours, branches, bilingual strings, hotspots, landmarks, and historical citations live under `content/` and must pass `guide-validate` in CI.
7. **Subpath-Safe Asset & Route URLs:** Always use `assetUrl(...)` / `dataUrl(...)` (derived from `import.meta.env.BASE_URL`) and hash routing (`#/compare`) so the app works identically at `/` locally and at `/KrokyHradistem/` on GitHub Pages.

## Pinned Stack
- **Build-Time Rust CLI:** Rust edition 2024 (`1.92+`), `clap`, `serde`, `serde_json`, `schemars`, `anyhow` (`crates/guide-common`, `crates/guide-validate`).
- **Frontend:** Preact + Vite 6 + TypeScript + `vite-plugin-pwa` + Vitest. Zero heavyweight UI frameworks.
- **Asset Pipelines:** `tools/optimize_assets.py` (Pillow WebP + thumbs + `compare_manifest.json`), `tools/mesh-prep/` (headless Blender Draco/WebP `.glb`), `tools/sync_events.py` (stdlib `.ics` event merger).

## Small Hugging Face Models & Compliance Rules
- **Bilingual CS/EN Offline Voiceover (`tools/tts-gen/`):** Planned **`Supertone/supertonic-3`** (99M ONNX Runtime, CPU-friendly, supports Czech `cs` and English `en`). **Mandatory license compliance:** BigScience **OpenRAIL-M** requires clear UI and `CREDITS.md` disclosure of machine-generated audio and adherence to use restrictions. *(Note: `Kokoro-82M` does not support Czech.)*
- **Historical & Media Attribution:** Record exact sources for historical facts (e.g., Uherské Hradiště municipal GIS *Stavebně-historický průzkum*, Moravské zemské muzeum / Slovácké muzeum references) and verify licenses on any archival photos, maps, or Sketchfab embeds in `CREDITS.md`.

## Tablet & Accessibility Invariants
- Explicit touch gesture arbitration between pan/zoom map canvas and scrollable narrative drawers (landscape split-pane vs. portrait 3-snap bottom sheet).
- Explicit user gesture to unlock Web Audio; resilient pause/resume across tab backgrounding and buffering.
- Clickable synchronized transcript, keyboard navigation, and `prefers-reduced-motion` crossfade mode.

## Verification Commands (Keep Green)
- `cargo run -p guide-validate -- --export-static web/public` (fails on broken assets, orphan branch nodes, missing CS/EN keys, or cue/keyframe timing errors)
- `cargo test --workspace` (DAG, timings, localization, search helpers, and static bundle export tests)
- `cargo clippy --workspace --all-targets -- -D warnings`
- `cd web && npm run check && npm run test && npm run build`
