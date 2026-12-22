---
description: Standing architecture, backend/container ops invariants, audio timeline rules, and bilingual ML guidelines for the Uherské Hradiště Virtual Guide.
---

# AGENTS.md — Uherské Hradiště Virtual Guide (Web & Tablets)

## Role & Deployment Identity
Portfolio full-stack multimedia, local-AI, and backend-ops project built on a **Stateful Containerized Production Service** architecture:
- **Always-On Rust Backend (`guide-api`):** Hardened multi-stage Docker container running `axum` + persistent **SQLite (WAL mode + FTS5)** + **server-side ONNX Runtime (`ort`)** hybrid search + a scheduled background `.ics`/JSON city-events sync worker + structured tracing, `/healthz`, `/readyz`, and `/metrics`.
- **Reverse Proxy & TLS:** Deployed behind **Caddy** (automatic HTTPS, gzip/zstd, HTTP Range streaming for audio/media) via Docker Compose on a VPS or Fly.io with a persistent volume.
- **Tablet-First PWA Frontend (`web/`):** Lightweight **Preact + Vite + TypeScript PWA** (deliberately distinct from a MapLibre/Three.js GIS app) featuring an interactive **Time-Layer Historical Map & Story Stage**, synchronized **Web Audio API** mixer, and Service Worker caching for smooth tablet browsing.

## Hard Architectural Boundaries
1. **Deliberately Distinct Visual Stack (No GIS/3D Clone):** Do **not** bolt on MapLibre GL JS + Three.js here. Build a custom lightweight **interactive 2D/2.5D illustrated & historical time-layer map** (Canvas/SVG pan-zoom stage with era-blending overlays: e.g., 1257 royal river island → ~1720 Baroque fortress → 20th-century historic center → today) paired with tactile "then vs. now" sliders and architectural cutaway diagrams.
2. **Single Deterministic Playhead:** One pure-TypeScript timeline state machine drives narration audio, ambient soundscape ducking/crossfading, map pan/zoom & era-layer keyframes, active clickable transcript cues, and interactive hotspots. Seeking or switching story branches must keep every subsystem strictly in sync.
3. **Server-Side Hybrid Search (`ort` + SQLite FTS5):** Never force tablets to download 100–300 MB ONNX models in the browser. Run **hybrid search** (SQLite FTS5 BM25 + dense vector similarity via `ort` Reciprocal Rank Fusion) on `guide-api`, returning verbatim grounded Czech/English excerpts and exact `(chapter_id, cue_id, timestamp_ms)` jump targets. No unconstrained LLM chatbot generation.
4. **Offline Per-Cue Bilingual TTS Pipeline:** Never synthesize chapter audio on-the-fly in `guide-api`. Run an offline reproducible script (`tools/tts-gen/`) that generates Czech (`cs`) and English (`en`) narration **cue-by-cue** and stitches them with deterministic pauses via `ffmpeg`, emitting exact millisecond `cue_timings.json` (zero forced-alignment drift).
5. **Real Background Event Ingestion:** Define a clean `EventSource` trait in `guide-api` with an `.ics` (iCalendar) / JSON feed ingester running on a scheduled background task, upserting into SQLite with idempotent deduplication—backed by curated seeded Uherské Hradiště seasonal events so the demo is always populated even if upstream feeds change.
6. **Data-Driven Content Validation:** Zero hardcoded story text, coordinates, or timings in UI components. All tours, branches, bilingual strings, hotspots, and historical citations live under `content/` and must pass `guide-validate` in CI.

## Pinned Stack & API Rules (Dec 2026)
- **Rust Backend:** `axum = "0.8.9"` (`/{param}` syntax, MSRV 1.80+), `tokio` (with graceful `SIGTERM` shutdown), `sqlx` (SQLite with WAL mode & FTS5 migrations), `tracing` + `tracing-subscriber` (JSON logs), `tower-http`, `schemars`.
- **Rust ONNX Runtime (`ort`):** Pin `ort = "=2.0.0-rc.15"` (**requires Rust MSRV 1.92.0+**). Global environments are removed since `rc.14` — always create `let env = ort::init().build()?;` and pass `&env` into `Session::builder(&env)?`. Never store environments or sessions in global statics.
- **Frontend:** Preact + Vite + TypeScript + `vite-plugin-pwa` (Service Worker caching for shell & visited chapters). Zero heavyweight UI frameworks.

## Small Hugging Face Models & Compliance Rules
- **Bilingual CS/EN Semantic Search (`guide-api` via `ort`):** Default to `onnx-community/embeddinggemma-300m-ONNX` (`q8` quantization, Matryoshka 256d — **never `fp16`**) or `intfloat/multilingual-e5-small` (MIT, smaller RAM footprint for 512 MB–1 GB VPS/Fly containers). Measure cold-start time and RSS memory in Docker!
- **Bilingual CS/EN Offline Voiceover (`tools/tts-gen/`):** Use **`Supertone/supertonic-3`** (99M ONNX Runtime, CPU-friendly, supports Czech `cs` and English `en`). **Mandatory license compliance:** BigScience **OpenRAIL-M** requires clear UI and `CREDITS.md` disclosure of machine-generated audio and adherence to use restrictions. *(Note: `Kokoro-82M` does not support Czech.)*
- **Historical & Media Attribution:** Record exact sources for historical facts (e.g., Uherské Hradiště municipal GIS *Stavebně-historický průzkum*, Moravské zemské muzeum / Slovácké muzeum references) and verify licenses on any archival photos or maps in `CREDITS.md`.

## Tablet, Accessibility & Ops Invariants
- Explicit touch gesture arbitration between pan/zoom map canvas and scrollable narrative drawers (landscape split-pane vs. portrait bottom-sheet).
- Explicit user gesture to unlock Web Audio; resilient pause/resume across tab backgrounding and buffering.
- Clickable synchronized transcript, keyboard navigation, and `prefers-reduced-motion` crossfade mode.
- Production container must run as a **non-root user**, include a Docker `HEALTHCHECK` against `/healthz`, separate liveness (`/healthz`) from readiness (`/readyz` verifying SQLite + ONNX session loaded), and document SQLite backup/restore in `docs/DEPLOY.md`.

## Verification Commands (Keep Green)
- `cargo run -p guide-validate` (fails on broken assets, orphan branch nodes, missing CS/EN keys, or cue/keyframe timing errors)
- `cargo test --workspace` (timeline/API tests, SQLite FTS5 + vector RRF hybrid search recall on CS/EN eval set, `.ics` idempotent upsert tests)
- `cargo clippy --workspace --all-targets -- -D warnings`
- `cd web && npm run check && npm run test && npm run build`
- `docker compose build && docker compose up -d` followed by automated smoke test hitting `/healthz`, `/readyz`, `/api/tours`, `/api/events`, and `POST /api/search`.
