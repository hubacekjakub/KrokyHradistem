# Architecture Specification — KrokyHradistem (Uherské Hradiště Virtual Guide)

> **Status:** Phase 0 Locked (post-interview) — ready for final sign-off before Phase 1 scaffolding  
> **Project / App Name:** `KrokyHradistem` (*Kroky Hradištěm* / *Steps Through Hradiště*)  
> **Repository Workspace:** `UherskeHradisteVirtual`  
> **Related Docs:** [AGENTS.md](../AGENTS.md) · [PROJECT_BRIEF.md](./PROJECT_BRIEF.md)

---

## 1. System Overview & Phase 0 Locked Decisions

| Decision | Choice | Rationale |
| :--- | :--- | :--- |
| **App / Project Name** | **`KrokyHradistem`** (CS: *Kroky Hradištěm*, EN: *Steps Through Hradiště*) | Short, memorable, authentic Czech identity; repo folder stays `UherskeHradisteVirtual`. |
| **Primary Live Hosting** | **Standard Google Cloud Run** (`europe-west1`, `*.a.run.app`, `min-instances=0`, `max-instances=1`, `512 MiB–1 GiB` RAM, built remotely from `Dockerfile`) | Always-free monthly tier (`2M` requests/mo, scale-to-zero) with auto-TLS and Range support — **no local Docker required on Windows**. Keeps `docker-compose.yml` + `deploy/Caddyfile` for VPS/local parity. |
| **Cloud Run Free Options** | Keep **Rust + SQLite + `Dockerfile`** (matching `AGENTS.md`) for Standard Cloud Run, **plus** optional **`Procfile` + GitHub Actions Linux `x86_64` binary** for **Antigravity no-card Starter Tier (`osonly24`)**. | Gives 100% compatibility with Standard Cloud Run (like `photobutler`) while keeping a zero-Dockerfile, no-card Starter Tier deploy path ready in lean FTS5-only mode. |
| **Search & ML Rollout** | **Two-stage search behind an `Embedder` trait:**<br>• Phase 1–2: **SQLite FTS5** (`unicode61 remove_diacritics 2`) + curated bilingual synonyms (`NoopEmbedder`, **zero ML model required**).<br>• Phase 3: Optional **`intfloat/multilingual-e5-small`** (INT8 ONNX, 384d, MIT) via `ort = "=2.0.0-rc.15"` behind `ENABLE_ORT`. | Keeps RAM `< 80 MB` in Phases 1–2 with `< 2 ms` search. In Phase 3, we measure RAM/cold-start (~300–450 MB RSS, ~1–2 s cold start) before deciding whether to flip `ENABLE_ORT=true` on Cloud Run. |
| **Hero Vertical Slice (Stop 1)** | **Historic City Center — Masarykovo náměstí, Stará radnice & Jezuitská kolej (Reduta)** starting at **~1720 Baroque Fortress (`era_1720`)** | Anchors Stop 1 where real 3D data already exists (~1720 *Ungarish Hradisch* model + Slovácké muzeum scans), then expands backward to `1257` and forward to `Today` as more data is collected. |
| **Visual Aesthetic & Tone** | **Warm Moravian Archival Heritage** + **Warm Museum Storytelling** (~3–4 min/stop) | Parchment/limestone surfaces, terracotta-brick & Morava slate-blue accents, editorial serif headings, high daylight tablet legibility, and short grounded cues with expandable citation cards. |
| **Default Locale** | **Czech (`cs`)** on first visit, prominent one-tap **`EN`** toggle | Persisted in `localStorage`; switching CS ↔ EN preserves exact active cue, map camera/era, and hotspot state. |
| **3D Scans & Visual Sources** | Lightweight **2D/2.5D time-layer map** + pluggable **`model_3d` hotspot viewer** | Combines lazy-loaded local `.glb` scans (`@google/model-viewer`) and verified attributed Sketchfab embeds (`@pechy.v` ~1720 *Ungarish Hradisch*, `@slovackemuzeum` digitized artifacts), plus curated open archival visuals — all logged in `CREDITS.md`. |
| **Voiceover Audio Sequencing** | **Phase 1–2:** Timed transcript + Web Audio ambient soundscape (`cue_timings.json`, zero `ffmpeg` needed).<br>**Phase 3:** Offline bilingual **`Supertone/supertonic-3` + `ffmpeg`** (`tools/tts-gen/`). | Keeps Phase 1 fast and `ffmpeg`-free while preserving the exact same timeline state machine so real Czech/English TTS narration drops straight in during Phase 3. |
| **MVP Story Arc (5 Stops)** | 1. **City Center — Masarykovo náměstí, Stará radnice & Reduta** *(Phase 1 vertical slice, ~1720 anchor)*<br>2. **Bývalá věznice Uherské Hradiště** *(1897–2030 Národní památník, closed post-Oct 2026)*<br>3. **Mariánské náměstí, Slovácké muzeum & Smetanovy sady**<br>4. **Vinné sklepy Mařatice & Park Rochus**<br>5. **Baťův kanál & řeka Morava** | Stop 1 ships end-to-end first; Stops 2–5 expand in Phase 3 using the exact same validated schema and pipeline. |

### Architectural Principles
1. **No GIS/3D Clone:** Lightweight custom 2D/2.5D illustrated/cartographic SVG + Canvas pan/zoom time-layer map (no MapLibre GL JS, no Three.js).
2. **Single Deterministic Playhead:** Pure TypeScript timeline state machine drives audio, ambient soundscape ducking, map camera/era keyframes, active transcript cues, and interactive hotspots.
3. **Zero Browser ML Downloads:** Heavy embeddings stay strictly server-side in `guide-api` (`ort` + SQLite FTS5 RRF). No unconstrained LLM generation.
4. **Offline Per-Cue Bilingual TTS:** Narration audio is generated offline (`tools/tts-gen/`) cue-by-cue with `Supertone/supertonic-3` + `ffmpeg`, producing exact millisecond `cue_timings.json`.
5. **Data-Driven Content:** All text, map coordinates, citations, hotspots, and cues live under `content/` and are validated by `guide-validate` at build time and in CI.
6. **Split Storage for Ephemeral Containers:** Immutable content/search DB (`guide_content.db`) is baked into the image read-only; mutable events DB (`events.db`) runs in WAL mode inside `DATA_DIR`.

---

## 2. Container Deployment Topology & Build Pipeline

### 2.1 Offline Content & Build-Time Pipeline

```mermaid
flowchart LR
    C["content/ (tours, knowledge, seed.json)"] --> T["tools/tts-gen (Supertone/supertonic-3 + ffmpeg)"]
    T --> A["assets/audio (.webm Opus, .m4a AAC, .timings.json)"]
    C --> V["guide-validate CLI"]
    A --> V
    V --> DB["guide_content.db (read-only SQLite + FTS5 + optional vectors)"]
    W["web/ (Preact + Vite + TS PWA)"] --> DIST["web/dist/ (static PWA + Service Worker)"]
    DIST --> IMG["Hardened Container Image (debian:bookworm-slim, non-root)"]
    DB --> IMG
    A --> IMG
    C --> IMG
```

### 2.2 Runtime Topology A — Google Cloud Run (Primary Live Demo)

```mermaid
flowchart TD
    U["Desktop Browser / iPadOS Safari PWA"] --> EDGE["Cloud Run Managed HTTPS Edge (auto-TLS, HTTP/2, Range)"]
    EDGE --> API["guide-api (axum 0.8.9, 0.0.0.0:$PORT, non-root appuser)"]
    API --> STATIC["ServeDir: web/dist/ + assets/ (206 Range streaming)"]
    API --> RO["guide_content.db (mode=ro&immutable=1)"]
    API --> RW["/tmp/events.db (SQLite WAL, seeded on boot)"]
    API --> ORT["ort Embedder (NoopEmbedder or multilingual-e5-small INT8)"]
    API --> ICS["Stale-while-revalidate .ics / JSON EventSource"]
    API --> OBS["/healthz, /readyz, /metrics, JSON tracing"]
```

- **Why no Caddy on Cloud Run:** Cloud Run's Google Front End already provides automatic TLS, HTTP/2, Brotli/gzip compression, and HTTP `Range` passthrough.
- **Scale-to-zero behavior:** On request-based billing, CPU is throttled between requests, pausing background timers. `guide-api` handles this cleanly via:
  1. Seeding `/tmp/events.db` idempotently from baked `content/events/seed.json` on startup.
  2. Triggering a **non-blocking stale-while-revalidate** `.ics`/JSON sync whenever `GET /api/events` observes `now - last_sync > 6h`.
- **Startup probe:** Mapped to `GET /readyz` (returns `503` until SQLite connections and enabled `ort` session are initialized; `200` once ready).

### 2.3 Runtime Topology B — VPS / Local Production Parity (Docker Compose + Caddy)

```mermaid
flowchart TD
    U["Desktop Browser / iPadOS Safari PWA"] --> CADDY["Caddy Reverse Proxy (auto-TLS, zstd/gzip, Range, security headers)"]
    CADDY --> API["guide-api (axum 0.8.9, :8080, non-root appuser)"]
    API --> RO["guide_content.db (mode=ro&immutable=1)"]
    API --> VOL["Persistent Volume /data/events.db (SQLite WAL)"]
    API --> ICS["Background tokio::time::interval .ics / JSON worker"]
```

### 2.4 Multi-Stage `Dockerfile` Layout

| Stage | Base Image | Responsibility |
| :--- | :--- | :--- |
| **1. Frontend Build** | `node:22-slim` | Runs `npm ci && npm run build` in `web/`, outputs `web/dist/` including `vite-plugin-pwa` Service Worker manifest. |
| **2. Rust Build + Content DB** | `rust:1.92-bookworm` *(or `rust:1.98-bookworm` pinned via `rust-toolchain.toml`)* | Satisfies `ort = "=2.0.0-rc.15"` **MSRV 1.92.0+**. Builds release binaries `guide-validate` and `guide-api`. Runs `guide-validate --build-db /out/guide_content.db` so bad content fails the Docker build immediately. |
| **3. Hardened Runtime** | `debian:bookworm-slim` | **Must be glibc (`bookworm-slim`), never Alpine/musl**, because ONNX Runtime prebuilt binaries link against glibc + `libstdc++6`. Installs only `ca-certificates` and `libstdc++6` (minimal attack surface). Creates non-root `appuser` (UID `10001`). Copies `guide-api`, `web/dist/`, `assets/`, `guide_content.db`, `content/events/seed.json`, and optional `/app/models/` layer (excluded when `ENABLE_ORT=false`). Sets `HEALTHCHECK CMD` against `/healthz` (via tiny Rust `--healthcheck` subcommand or `curl` if preferred — `--healthcheck` avoids shipping `curl`). |

### 2.4b Antigravity No-Card Starter Tier & GitHub Actions CI
- **No local Docker required on Windows:** GitHub Actions builds and smoke-tests the Linux `Dockerfile` on every push/PR (hitting `/healthz`, `/readyz`, `/api/tours`, `/api/events`, and `POST /api/search`). Standard Cloud Run deploys build the `Dockerfile` remotely via Cloud Build.
- **Starter Tier (`--no-build`, `osonly24`) export:** Because Antigravity's free no-card Starter Tier disallows server-side `Dockerfile` builds and caps instances (`--max=1`), the repo also includes a `Procfile` (`web: ./guide-api`) and an optional GitHub Actions artifact job that cross-compiles/builds the Linux `x86_64` `guide-api` binary (lean FTS5-only mode) bundled alongside `web/dist/`, `assets/`, `guide_content.db`, and `content/events/seed.json`.

### 2.5 Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `8080` | Listening port (`0.0.0.0:$PORT`, Cloud Run standard). |
| `STATIC_DIR` | `/app/web/dist` | Preact PWA build output. |
| `ASSETS_DIR` | `/app/assets` | Audio (`.webm`/`.m4a`), images (`.webp`/`.avif`), map layers. |
| `CONTENT_DB_PATH` | `/app/data/guide_content.db` | Immutable baked content & search DB (`?mode=ro&immutable=1`). |
| `DATA_DIR` | `/tmp/krokyhradistem` *(VPS: `/data`)* | Directory for writable `events.db` (WAL mode). |
| `SEED_EVENTS_PATH` | `/app/content/events/seed.json` | Curated seasonal fallback events loaded on startup. |
| `EVENTS_ICS_URLS` | `""` | Optional comma-separated `.ics` feed URLs. |
| `EVENTS_SYNC_INTERVAL_SECS` | `21600` (6h) | Interval for background sync & stale-while-revalidate. |
| `ENABLE_ORT` | `false` *(Phase 1–2)* / `true` *(Phase 3)* | Loads `ort` + `intfloat/multilingual-e5-small` when `true`. |
| `REQUIRE_ORT` | `false` | If `true`, `/readyz` stays `503` if `ort` session fails to load. |
| `ORT_MODEL_DIR` | `/app/models/multilingual-e5-small-int8` | Directory containing `model_quantized.onnx` + `tokenizer.json`. |
| `ORT_INTRA_THREADS` | `2` | Caps ORT intra-op threads to prevent memory-arena bloat on 1–2 vCPU containers. |
| `LOG_FORMAT` | `json` | Structured JSON logging via `tracing-subscriber`. |

---

## 3. Content & JSON Story Schema (`content/schema/`)

All JSON Schemas are generated/verified via `schemars` from canonical Rust types shared by `guide-validate` and `guide-api`. **Zero hardcoded story copy, coordinates, or timings appear in UI components.**

### 3.1 Shared Primitives

```json
{
  "LocalizedText": {
    "cs": "Masarykovo náměstí",
    "en": "Masaryk Square"
  },
  "Citation": {
    "id": "cit_mzm_1257",
    "title": "Zakládací listina města Hradiště (1257)",
    "publisher": "Moravský zemský archiv / Město Uherské Hradiště",
    "year": 1257,
    "url": "https://example.org/reference",
    "license": "Public domain archival fact"
  }
}
```

### 3.2 Tour Index (`content/tours/tour.json`)

Defines eras, route presets, and ordered stop IDs.

```json
{
  "schema_version": 1,
  "tour_id": "kroky-hradistem-mvp",
  "title": { "cs": "Kroky Hradištěm", "en": "Steps Through Hradiště" },
  "default_era_id": "era_1720",
  "eras": [
    { "id": "era_1257", "year": 1257, "label": { "cs": "Královský ostrov 1257", "en": "Royal Island 1257" }, "layer_asset": "maps/uh-1257.svg" },
    { "id": "era_1720", "year": 1720, "label": { "cs": "Barokní pevnost ~1720", "en": "Baroque Fortress ~1720" }, "layer_asset": "maps/uh-1720.svg" },
    { "id": "era_1900", "year": 1900, "label": { "cs": "20. století", "en": "20th Century" }, "layer_asset": "maps/uh-1900.svg" },
    { "id": "era_today", "year": 2026, "label": { "cs": "Dnes", "en": "Today" }, "layer_asset": "maps/uh-today.svg" }
  ],
  "route_presets": [
    {
      "id": "highlights-30",
      "label": { "cs": "30 min: To hlavní", "en": "30 min Highlights" },
      "stop_ids": ["city-center", "former-prison", "marianske-museum", "maratice-cellars", "bata-canal"]
    },
    {
      "id": "hidden-20c",
      "label": { "cs": "Skryté 20. století", "en": "Hidden 20th-Century History" },
      "stop_ids": ["former-prison", "city-center", "bata-canal"]
    },
    {
      "id": "wine-water",
      "label": { "cs": "Víno, folklór a voda", "en": "Wine, Folklore & Water" },
      "stop_ids": ["marianske-museum", "maratice-cellars", "bata-canal"]
    }
  ],
  "stops": [
    { "id": "city-center", "file": "stops/city-center.json", "order": 1, "is_vertical_slice": true },
    { "id": "former-prison", "file": "stops/former-prison.json", "order": 2, "is_vertical_slice": false },
    { "id": "marianske-museum", "file": "stops/marianske-museum.json", "order": 3, "is_vertical_slice": false },
    { "id": "maratice-cellars", "file": "stops/maratice-cellars.json", "order": 4, "is_vertical_slice": false },
    { "id": "bata-canal", "file": "stops/bata-canal.json", "order": 5, "is_vertical_slice": false }
  ]
}
```

### 3.3 Stop Story Graph (`content/tours/stops/<stop_id>.json`)

Each stop is a directed acyclic graph (DAG) of branching **story nodes**. Coordinates use a normalized `[0..1000]` illustrated map canvas space (independent of GIS/WebGL).

```json
{
  "schema_version": 1,
  "stop_id": "city-center",
  "title": { "cs": "Masarykovo náměstí, Stará radnice & Reduta", "en": "Masaryk Square, Old Town Hall & Reduta" },
  "summary": { "cs": "Od královského ostrova 1257 po festivalové srdce Slovácka.", "en": "From the 1257 royal river island to Slovácko's festival heart." },
  "map_anchor": { "x": 492, "y": 468, "default_zoom": 1.6 },
  "default_era_id": "era_1720",
  "entry_node_id": "intro",
  "estimated_duration_sec": 210,
  "citations": [
    { "id": "cit_uh_gis", "title": "Stavebně-historický průzkum města Uherské Hradiště", "publisher": "Město Uherské Hradiště", "year": 2020, "license": "Cited factual source" },
    { "id": "cit_sketchfab_1720", "title": "Ungarish Hradisch (Uherské Hradiště ~1720)", "publisher": "Pechacek (@pechy.v) on Sketchfab", "year": 2024, "url": "https://sketchfab.com/", "license": "Verify exact CC license before bundling" }
  ],
  "nodes": [
    {
      "id": "intro",
      "title": { "cs": "Barokní pevnost ~1720", "en": "Baroque Fortress ~1720" },
      "audio": {
        "cs": {
          "opus": null,
          "aac": null,
          "timings": "audio/city-center/intro.cs.timings.json"
        },
        "en": {
          "opus": null,
          "aac": null,
          "timings": "audio/city-center/intro.en.timings.json"
        }
      },
      "ambient_track_id": "square_morning",
      "ambient_gain": 0.22,
      "cues": [
        {
          "id": "c1",
          "text": {
            "cs": "Okolo roku 1720 chránily Hradiště mohutné barokní bastiony a vodní příkopy na řece Moravě.",
            "en": "Around 1720, Hradiště was ringed by massive Baroque bastions and moats fed by the Morava River."
          },
          "tts_text": {
            "cs": "Okolo roku sedmnáct set dvacet chránily Hradiště mohutné barokní bastiony a vodní příkopy na řece Moravě."
          },
          "search_terms": ["1720", "pevnost", "bastiony", "barokní", "fortress", "bastions", "Morava"],
          "citation_ids": ["cit_uh_gis", "cit_sketchfab_1720"]
        }
      ],
      "keyframes": [
        { "at_cue_id": "c1", "era_id": "era_1720", "era_blend": 1.0, "camera": { "x": 492, "y": 468, "zoom": 1.4 }, "transition_ms": 1200 }
      ],
      "hotspots": [
        {
          "id": "hs_fortress_1720_3d",
          "kind": "model_3d",
          "at_cue_id": "c1",
          "label": { "cs": "3D model pevnosti (~1720)", "en": "3D Fortress Model (~1720)" },
          "provider": "sketchfab",
          "embed_url": "https://sketchfab.com/models/<verified-model-id>/embed",
          "glb_asset": null,
          "poster_asset": "images/city-center/fortress-1720-poster.webp",
          "attribution": "Pechacek (@pechy.v) — Ungarish Hradisch ~1720",
          "license": "Sketchfab Standard / CC (verified in CREDITS.md)",
          "citation_ids": ["cit_sketchfab_1720"]
        },
        {
          "id": "hs_radnice_compare",
          "kind": "then_now",
          "at_cue_id": "c1",
          "label": { "cs": "Stará radnice: kdysi a dnes", "en": "Old Town Hall: Then & Now" },
          "before_asset": "images/city-center/radnice-then.webp",
          "after_asset": "images/city-center/radnice-now.webp",
          "before_label": { "cs": "ca 1910", "en": "c. 1910" },
          "after_label": { "cs": "Dnes", "en": "Today" },
          "attribution": "Archival source verified in CREDITS.md",
          "license": "Verify before commit",
          "citation_ids": ["cit_uh_gis"]
        }
      ],
      "choices": [
        {
          "id": "branch_fortress",
          "target_node_id": "island-1257",
          "label": { "cs": "Zpět k založení 1257 a hradbám", "en": "Back to the 1257 Island & Walls" }
        },
        {
          "id": "branch_festivals",
          "target_node_id": "living-square",
          "label": { "cs": "Živé náměstí: Reduta, LFŠ a slavnosti", "en": "Living Square: Reduta, Film School & Festivals" }
        }
      ]
    }
  ]
}
```

- Supported `hotspots[].kind` values: `"callout"` (anchored architectural detail popover), `"then_now"` (draggable before/after slider), `"cutaway"` (layered SVG architectural cutaway with labeled zones), and `"model_3d"` (pluggable 3D scan viewer with `"provider": "glb" | "sketchfab"` — supports local `.glb` scans via lazy-loaded `<model-viewer>` as well as attributed Sketchfab embeds).
- `audio.{cs,en}.opus` and `audio.{cs,en}.aac` are **optional** (`null` or omitted in Phase 1–2 timed-transcript mode); `audio.{cs,en}.timings` is **always required**.
- `tts_text` is optional per language; when omitted, `tools/tts-gen/` synthesizes `text` directly.

### 3.4 Exact Per-Cue Timing File (`assets/audio/<stop_id>/<node_id>.<lang>.timings.json`)

Single source of truth for timeline playback — zero forced-alignment drift. In **Phase 1–2**, `"mode": "timed_transcript"` drives the transcript & ambient soundscape without narration audio files; in **Phase 3**, `"mode": "tts_audio"` points at stitched `Supertone/supertonic-3` tracks.

```json
{
  "schema_version": 1,
  "stop_id": "city-center",
  "node_id": "intro",
  "lang": "cs",
  "mode": "timed_transcript",
  "duration_ms": 8420,
  "generator": null,
  "license": null,
  "cues": [
    { "id": "c1", "start_ms": 0, "end_ms": 6850 },
    { "id": "c2", "start_ms": 7250, "end_ms": 8420 }
  ]
}
```
*(In Phase 3 TTS output: `"mode": "tts_audio"`, `"generator": "Supertone/supertonic-3"`, `"license": "OpenRAIL-M"`.)*

### 3.5 Curated Knowledge Snippets (`content/knowledge/*.json`) & Events Seed (`content/events/seed.json`)

- **Knowledge snippet:** `{ id, stop_id, node_id, cue_id, title: LocalizedText, excerpt: LocalizedText, search_terms: string[], citation_ids: string[] }` — every search result jumps to an existing `(stop_id, node_id, cue_id, timestamp_ms)` with verbatim grounded copy.
- **Seeded event:** `{ external_uid, title: LocalizedText, description: LocalizedText, venue: string, start_at: RFC3339, end_at?: RFC3339, category: "festival" | "film" | "lecture" | "exhibition" | "market" | "wine", url?: string }`.

### 3.6 `guide-validate` Enforcement Rules (Build + CI Gate)
1. Valid JSON Schema compliance for `tour.json`, every stop JSON, knowledge files, `seed.json`, and `*.timings.json`.
2. Strict bilingual CS/EN parity (no missing or whitespace-only `cs` or `en` strings).
3. Story graph integrity: `entry_node_id` exists, every `choice.target_node_id` exists, **no orphan unreachable nodes**, and **no cycles** (strict DAG).
4. Asset & license integrity: always verify `timings` JSON, images, map SVGs, and any referenced local `.glb` assets exist on disk under `assets/`; require `.webm`/`.m4a` audio files only when declared on a node (so Phase 1–2 timed-transcript mode passes cleanly before Phase 3 TTS). Require explicit `attribution` and `license` fields on every `model_3d` and archival visual hotspot.
5. Timing integrity: 1:1 cue ID parity between story node and `*.timings.json`, strictly monotonic `0 <= start_ms < end_ms <= duration_ms`, zero overlapping cues.
6. Reference integrity: valid `era_id`, `at_cue_id`, `citation_ids`, and knowledge `jump_target` IDs.
7. Optional `--build-db <path>` flag builds `guide_content.db` atomically (temp file + rename) and populates FTS5 (+ precomputed embeddings when `--embeddings-file` or `ort` feature is supplied).

---

## 4. SQLite Schema (Split Immutable Content DB + Mutable Events DB)

Splitting SQLite into two files keeps Cloud Run's ephemeral tmpfs clean (no WAL bloat, no re-indexing content on cold start) while preserving standard SQLite WAL semantics for mutable state on persistent volumes.

### 4.1 Immutable Content & Search DB — `guide_content.db`
Opened with `sqlite://<path>?mode=ro&immutable=1`.

```sql
CREATE TABLE metadata (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
-- Stores: schema_version, content_hash, embedding_model_id, embedding_dims, built_at

CREATE TABLE search_documents (
    doc_id       INTEGER PRIMARY KEY,
    kind         TEXT NOT NULL CHECK (kind IN ('cue', 'knowledge', 'hotspot')),
    stop_id      TEXT NOT NULL,
    node_id      TEXT NOT NULL,
    cue_id       TEXT,
    lang         TEXT NOT NULL CHECK (lang IN ('cs', 'en')),
    timestamp_ms INTEGER NOT NULL DEFAULT 0,
    title        TEXT NOT NULL,
    search_terms TEXT NOT NULL DEFAULT '',
    excerpt      TEXT NOT NULL,
    citation_ids TEXT NOT NULL DEFAULT '[]' -- JSON array of citation IDs
);

CREATE INDEX idx_search_docs_target ON search_documents(stop_id, node_id, cue_id, lang);

-- CRITICAL for Czech: remove_diacritics 2 folds carons/rings/acute accents
-- (e.g. věznice -> veznice, Mařatice -> maratice, Hradiště -> hradiste, Baťův -> batuv)
CREATE VIRTUAL TABLE search_fts USING fts5(
    title,
    search_terms,
    excerpt,
    content='search_documents',
    content_rowid='doc_id',
    tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE search_embeddings (
    doc_id   INTEGER PRIMARY KEY REFERENCES search_documents(doc_id) ON DELETE CASCADE,
    model_id TEXT NOT NULL,
    dims     INTEGER NOT NULL,
    vector   BLOB NOT NULL -- L2-normalized little-endian f32[dims]
);
```

> **Note on Czech Stemming:** SQLite FTS5 has no built-in Czech stemmer (`porter` is English-only). Using `tokenize='unicode61 remove_diacritics 2'` solves diacritics completely, while the `search_terms` column carries curated Czech inflectional lemmas/synonyms (e.g., *věznice, věznici, vězení, kriminál*) and safe prefix matching (`token*` for length >= 5). Phase 3 `multilingual-e5-small` embeddings bridge remaining Czech inflections and CS↔EN cross-lingual queries via RRF.

### 4.2 Mutable Events DB — `DATA_DIR/events.db`
Opened with `PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;`.

```sql
CREATE TABLE events (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id    TEXT NOT NULL,            -- 'seed', 'ics:<host>', 'json:<host>'
    external_uid TEXT NOT NULL,            -- UID from iCalendar or stable seed key
    title_cs     TEXT NOT NULL,
    title_en     TEXT NOT NULL,
    desc_cs      TEXT NOT NULL DEFAULT '',
    desc_en      TEXT NOT NULL DEFAULT '',
    venue        TEXT NOT NULL DEFAULT '',
    category     TEXT NOT NULL DEFAULT 'general',
    start_at     TEXT NOT NULL,            -- ISO 8601 / RFC 3339 UTC
    end_at       TEXT,
    url          TEXT,
    content_hash TEXT NOT NULL,            -- SHA-256 for idempotent change detection
    updated_at   TEXT NOT NULL,
    UNIQUE(source_id, external_uid)
);

CREATE INDEX idx_events_start_at ON events(start_at);

CREATE TABLE sync_state (
    source_id       TEXT PRIMARY KEY,
    last_attempt_at TEXT NOT NULL,
    last_success_at TEXT,
    last_error      TEXT,
    etag            TEXT,
    last_modified   TEXT,
    items_upserted  INTEGER NOT NULL DEFAULT 0
);
```

---

## 5. Hybrid Search RRF Design (`POST /api/search`)

### 5.1 Request & Response Contract

```json
// Request: POST /api/search
{
  "query": "kdy bylo zalozeno hradiste",
  "lang": "cs",
  "limit": 5
}

// Response: 200 OK
{
  "mode": "fts5_only", // or "hybrid_ort" when ort session is active
  "query_ms": 1.8,
  "results": [
    {
      "stop_id": "city-center",
      "node_id": "intro",
      "cue_id": "c1",
      "timestamp_ms": 0,
      "kind": "cue",
      "title": "Masarykovo náměstí — Ostrov na řece Moravě",
      "excerpt": "V roce 1257 založil král Přemysl Otakar II. na ostrově v řece Moravě nové královské město.",
      "citations": ["cit_uh_gis"],
      "score": 0.0328,
      "signals": { "fts_rank": 1, "vec_rank": 1 }
    }
  ]
}
```

### 5.2 Retrieval Pipeline
1. **Sanitize & Normalize:** Trim whitespace, cap query length at 256 chars, strip FTS5 operator syntax (`" * ^ NEAR OR AND NOT ( )`) to prevent malformed queries.
2. **Lexical Branch (SQLite FTS5 BM25):**
   - Queries `search_fts` filtering `search_documents.lang` (preferred, or cross-language fallback if fewer than `limit` hits).
   - Weighted BM25: `bm25(search_fts, 3.0, 1.5, 2.0)` (`title` highest, `excerpt` second, `search_terms` third).
   - If strict phrase/token match yields `< 3` hits, run a second pass appending `*` prefix wildcards to tokens of length >= 5 chars (capped at 6 tokens).
   - Takes top `K = 25` candidates.
3. **Dense Vector Branch (`ort = "=2.0.0-rc.15"`, Phase 3):**
   - Abstracted behind `trait Embedder: Send + Sync`:
     - **`NoopEmbedder`** (Phase 1–2 or `ENABLE_ORT=false`): returns `None`, so search runs cleanly in `"fts5_only"` mode.
     - **`OnnxEmbedder`** (Phase 3, `ENABLE_ORT=true`): initializes `let env = ort::init().build()?;` and passes `&env` into `Session::builder(&env)?` (**never** global statics, required since `ort` `rc.14`). Caps threads via `.with_intra_threads(ORT_INTRA_THREADS)?.with_inter_threads(1)?`.
   - Model: **`intfloat/multilingual-e5-small`** (INT8 ONNX, 384d, MIT license). Prepends `"query: "` for visitor queries and `"passage: "` for indexed documents; applies attention-masked mean pooling + L2 normalization.
   - All document vectors are loaded at startup into one contiguous `Vec<f32>` matrix (~`500 * 384 * 4 bytes ≈ 768 KB` RAM). Exact dot-product scan runs in `< 0.3 ms` with zero external vector DB. Takes top `K = 25` candidates.
4. **Reciprocal Rank Fusion (RRF):**
   - For every candidate document `d` appearing in FTS5 and/or vector rankings:
     $$\text{score}(d) = \frac{w_{\text{fts}}}{k + \text{rank}_{\text{fts}}(d)} + \frac{w_{\text{vec}}}{k + \text{rank}_{\text{vec}}(d)}$$
     with `k = 60`, `w_fts = 1.0`, `w_vec = 1.0` (1-based ranks; omitted term contributes `0`).
   - Deduplicate by `(stop_id, node_id, cue_id)` keeping the highest score, sort descending, truncate to `limit` (default `5`, max `15`).
5. **Automated Recall Evaluation (`cargo test`):**
   - Maintain `content/search_eval.json` with ~20 CS/EN queries covering: diacritic-free Czech (`veznice 1950`, `Batuv kanal`, `Maratice sklepy`), inflected Czech (`ve věznici`, `vinařství`), English (`royal island 1257`, `prison national memorial`), and cross-lingual (`where is wine heritage?` matching CS/EN docs).
   - Gate: **Recall@3 >= 0.85** in FTS5 mode (Phase 1) and **>= 0.92** in hybrid `ort` mode (Phase 3).

---

## 6. API Surface, Event Ingestion & Observability (`guide-api`)

Built on **`axum = "0.8.9"`** (`/{param}` route syntax), `tokio` (graceful `SIGTERM` shutdown), `sqlx`, `tower-http`, `tracing` + `tracing-subscriber` (JSON logs).

| Method & Route | Purpose | Key Headers / Status |
| :--- | :--- | :--- |
| `GET /healthz` | Liveness probe (process alive) | `200 OK` `{ "status": "ok" }` (no DB/ORT calls) |
| `GET /readyz` | Readiness / Cloud Run startup probe | `200 OK` if SQLite RO + RW reachable (& ORT loaded when `REQUIRE_ORT=true`), else `503` |
| `GET /metrics` | Prometheus text exposition | Request counts, latency buckets, search mode counts, events sync timestamps, process RSS bytes |
| `GET /api/tours` | Tour index, eras, presets, stop summaries | `ETag` + `Cache-Control: public, max-age=300` |
| `GET /api/tours/{stop_id}` | Full stop story graph + resolved citation refs | `404` if unknown, `ETag` + `Cache-Control: public, max-age=300` |
| `GET /api/events` | Upcoming seasonal events (`?category=&from=&to=`) | Reads `events.db`; triggers non-blocking background refresh if stale (`> 6h`) |
| `POST /api/search` | Grounded FTS5 / hybrid `ort` search with jump targets | `200 OK`, `400` on invalid/empty query |
| `GET /assets/{*path}` | Audio, images, map SVGs (`ServeDir`) | HTTP `Range` → `206 Partial Content`, `Accept-Ranges: bytes`, immutable cache on hashed/versioned assets |
| `GET /{*path}` | Preact PWA static files + SPA `index.html` fallback | Strict security headers (`X-Content-Type-Options`, `Referrer-Policy`, CSP) |

### Background Event Ingestion (`EventSource` Trait)
- `#[async_trait] trait EventSource { fn source_id(&self) -> &str; async fn fetch(&self) -> Result<Vec<NormalizedEvent>>; }`
- Implementations: `SeedEventSource` (`content/events/seed.json`, always loaded first), `IcsEventSource` (parses RFC 5545 `VEVENT` with `icalendar` crate), `JsonEventSource`.
- Idempotent upsert keyed on `(source_id, external_uid)`: only updates `updated_at` and row columns when `content_hash` changes.
- Uses HTTP `If-None-Match` / `If-Modified-Since` and per-source timeout (`10s`); upstream errors record `sync_state.last_error` without wiping existing seeded or cached events.

---

## 7. Tablet-First PWA & Audio Timeline Architecture (`web/`)

Stack: **Preact + Vite + TypeScript + `vite-plugin-pwa`** (zero heavyweight UI frameworks).

### 7.1 Single Deterministic Timeline State Machine (`web/src/engine/timeline.ts`)
Pure TypeScript reducer with zero DOM/audio imports (fully unit-testable in Vitest):
- State: `{ stopId, nodeId, lang, status: 'idle'|'playing'|'paused'|'buffering'|'ended', currentTimeMs, durationMs, activeCueId, activeKeyframe, visibleHotspotIds, audioUnlocked }`.
- Transitions: `LOAD_NODE`, `PLAY`, `PAUSE`, `SEEK_MS`, `SEEK_CUE`, `TICK_AUDIO_CLOCK`, `SWITCH_LANG`, `CHOOSE_BRANCH`, `SET_BUFFERING`, `ENDED`.
- **Language switch & seek invariant:** Switching CS ↔ EN on the same node preserves relative progress by matching `activeCueId` (falling back to proportional timestamp if cue counts differ) so the transcript, map era, and hotspots remain strictly synchronized.

### 7.2 Safari / iPadOS-Safe Web Audio Mixer & Dual Clock Modes (`web/src/engine/mixer.ts`)
- **Explicit unlock:** Creates/resumes `AudioContext` synchronously inside the user's Play button pointer/click gesture.
- **Mode A — Timed-Transcript + Ambient (Phase 1–2):** When a node has `mode: "timed_transcript"` (no `.webm`/`.m4a` narration tracks yet), a monotonic `requestAnimationFrame` clock drives `TICK_AUDIO_CLOCK` against exact `cue_timings.json` boundaries while `AudioBufferSourceNode` → `GainNode` plays subtle ambient loops.
- **Mode B — Narration Master Clock (Phase 3):** When narration tracks are present, a standard `<audio>` element streams dual `<source>` tags (**AAC `.m4a` + Opus `.webm`**) for reliable iPadOS Safari Range seeking and fallback. `audio.currentTime * 1000` becomes the master clock driving `TICK_AUDIO_CLOCK` with zero drift.
- **Ambient soundscapes:** Short seamless loops decoded into `AudioBufferSourceNode` → `GainNode` so smooth volume ducking (e.g., dipping to `0.08` under speech and rising to `0.22` between cues/pauses) works cleanly on iPadOS where `HTMLAudioElement.volume` is read-only. Avoids `MediaElementAudioSourceNode` routing over Range-streamed narration to prevent Safari seek glitches.
- **Tab backgrounding:** Listens to `visibilitychange`, `pagehide`, and `audioCtx.onstatechange` to pause and resync gracefully without runaway timers or desynced cues.

### 7.3 Interactive Time-Layer Map, 3D Scan Viewer & Tablet UX
- **Visual Identity:** **Warm Moravian Archival Heritage** — CSS custom properties for parchment/limestone surfaces, terracotta-brick & Morava slate-blue accents, editorial serif display font + crisp sans UI body, optimized for daylight tablet readability.
- **Default Locale:** Opens in **Czech (`cs`)** on first visit, with a prominent one-tap **`CZ / EN`** toggle persisted in `localStorage` without losing cue position, map camera, or active era.
- **Custom 2D/2.5D Stage:** Stacked SVG/Canvas layers (`era_1257`, `era_1720`, `era_1900`, `era_today`, anchored on `era_1720` for Stop 1) with pointer-events pan/pinch-zoom, smooth opacity blending via era scrubber slider, and stop pins anchored to normalized `[0..1000]` coordinates.
- **Pluggable `model_3d` Viewer:** Opens inside a lightweight modal/drawer only when a visitor taps a 3D hotspot (keeping main map startup fast and honoring the no-GIS/Three.js main stage rule):
  - `provider: "glb"`: lazy-loads `@google/model-viewer` only on demand for local `.glb` scans (ready for phone LiDAR/photogrammetry captures).
  - `provider: "sketchfab"`: renders a sandboxed, attributed Sketchfab `<iframe>` (e.g., ~1720 *Ungarish Hradisch* and `@slovackemuzeum` scans) with an offline/CSP fallback poster image + source link.
- **Responsive Layout & Gesture Arbitration:**
  - **Landscape / Desktop (`>= 960px`):** Split-pane (map stage left, story/transcript/search/events drawer right).
  - **Portrait / Compact Tablets:** Full-bleed map stage with draggable bottom sheet. Explicit `touch-action: none` on map canvas vs. `touch-action: pan-y` on scrollable transcript/sheet bodies prevents accidental pan/scroll hijacking.
- **Accessibility & Compliance:**
  - Clickable synchronized transcript, full keyboard controls (`Space` play/pause, `←/→` skip cue, `Esc` close sheet/modal, `M` mute).
  - `prefers-reduced-motion: reduce` switches camera pans/era transitions to gentle opacity crossfades.
  - Persistent, compact **AI-generated voiceover disclosure** in the player bar and Credits view citing **`Supertone/supertonic-3` (BigScience OpenRAIL-M)** alongside historical source citations (`CREDITS.md`).
- **Service Worker (`vite-plugin-pwa`):** Precaches app shell + map SVGs; runtime `CacheFirst` (bounded LRU) for visited audio/image chapters; `NetworkFirst` for `/api/events` and `/api/tours`; `NetworkOnly` for `/api/search`.

---

## 8. Offline Bilingual TTS Pipeline (`tools/tts-gen/`, Phase 3)

- **Sequencing:** Skipped in Phase 1–2 (timed-transcript + ambient Web Audio mode uses exact `*.timings.json` with zero `ffmpeg` requirement). Activated in **Phase 3** once stop copy is finalized and `ffmpeg` is installed.
- **Model:** **`Supertone/supertonic-3`** (99M ONNX Runtime, CPU-friendly, supports Czech `cs` and English `en`). *(Note: `Kokoro-82M` does not support Czech.)*
- **Deterministic Per-Cue Flow:**
  1. Read `content/tours/stops/<stop_id>.json` and iterate each node × language × cue (using `tts_text` when provided, else `text`).
  2. Synthesize each cue to WAV separately; normalize loudness (`loudnorm` target `-16 LUFS`) and apply `20 ms` head/tail micro-fades to prevent seam clicks.
  3. Stitch cues with exact deterministic pauses (`400 ms` default inter-cue gap) via `ffmpeg`, updating `*.timings.json` to `"mode": "tts_audio"` with true post-stitch `(start_ms, end_ms)` boundaries, `"generator": "Supertone/supertonic-3"`, and `"license": "OpenRAIL-M"`.
  4. Encode dual web outputs: **Opus (`48 kbps` mono `.webm`)** + **AAC (`64 kbps` mono `.m4a`)** for universal desktop + iPadOS Safari compatibility.
- **Dev Fallback:** `tools/tts-gen/` also supports generating updated `timed_transcript` timing files from word counts when `ffmpeg` / weights aren't available.

---

## 9. Phased Roadmap, Prerequisites & Verification Gates

### Implementation Phases
- **Phase 1 — Vertical Slice (City Center, ~1720 Anchor):** Workspace crates (`guide-common`, `guide-validate`, `guide-api`), JSON schemas, `content/tours/stops/city-center.json` (CS-default / EN branching, `timed_transcript` `*.timings.json` — zero `ffmpeg` needed), `guide-api` serving `guide_content.db` (lean FTS5, `NoopEmbedder`) + `events.db` seeded from curated `seed.json`, and Preact PWA (Warm Moravian Archival Heritage theme) playing Stop 1 end-to-end with ambient Web Audio.
- **Phase 2 — Time-Layer Map, Interactive Beats, 3D Scan Viewer & Tablet Polish:** Custom pan/zoom era-layer SVG/Canvas stage (`era_1720` anchor + `1257 → 1900 → Today`), era scrubber, draggable "then vs. now" slider, cutaway/callout hotspots, pluggable `model_3d` viewer (lazy `<model-viewer>` `.glb` + attributed Sketchfab embeds for ~1720 town & `@slovackemuzeum`), branching UI, landscape/portrait touch arbitration, Service Worker caching, and `prefers-reduced-motion`.
- **Phase 3 — Stops 2–5, Bilingual TTS, `.ics` Worker & Optional Hybrid `ort` Search:** Author Former Prison, Mariánské náměstí / Slovácké muzeum, Mařatice / Park Rochus, and Baťův kanál; build & run `tools/tts-gen/` (`Supertone/supertonic-3` + `ffmpeg`, OpenRAIL-M disclosure); enable live pluggable `.ics`/JSON `EventSource` worker + stale-while-revalidate; wire optional `intfloat/multilingual-e5-small` INT8 via `ort = "=2.0.0-rc.15"` behind `ENABLE_ORT` and benchmark RSS/cold-start before deciding on Cloud Run activation.
- **Phase 4 — Container Hardening, CI & Cloud Run Deploy:** Multi-stage non-root `Dockerfile`, `docker-compose.yml` + `deploy/Caddyfile`, GitHub Actions Linux Docker build + smoke-test CI (no local Docker required on Windows), `Procfile` export for Antigravity no-card Starter Tier (`osonly24`), `/healthz` + `/readyz` + `/metrics`, live Standard Cloud Run deployment (`europe-west1`), `docs/DEPLOY.md`, and `CREDITS.md` finalization.

### Local Workstation Prerequisites
- **Already installed:** `rustc 1.98.1` / `cargo 1.98.1`, `node v26.14.0` / `npm 11.21.3`, `python 3.13.14`.
- **Needed later (not blocking Phases 1–2):**
  - `ffmpeg` — only in Phase 3 when running real `Supertone/supertonic-3` audio generation.
  - `docker` — optional (GitHub Actions & Google Cloud Build handle Linux `Dockerfile` builds remotely).
  - `gcloud` CLI — optional when deploying to Cloud Run from terminal (or deploy via Cloud Build / Antigravity Cloud integration).

### Standing Verification Commands (`AGENTS.md`)
- `cargo run -p guide-validate`
- `cargo test --workspace`
- `cargo clippy --workspace --all-targets -- -D warnings`
- `cd web && npm run check && npm run test && npm run build`
- `docker compose build && docker compose up -d` + automated smoke test against `/healthz`, `/readyz`, `/api/tours`, `/api/events`, and `POST /api/search`.
