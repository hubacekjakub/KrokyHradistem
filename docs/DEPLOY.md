# Deployment Runbook — KrokyHradistem (GitHub Pages)

**Live URL:** `https://hubacekjakub.github.io/KrokyHradistem/`

**Architecture:** Zero-backend static Progressive Web App (PWA) compiled at build time by `guide-validate` (Rust) + Vite (Preact/TypeScript) and published via GitHub Actions (`.github/workflows/pages.yml`).

---

## Automated Build & Deploy Pipeline

Every push to `main` (plus a daily cron at `04:17 UTC` for event refreshes) runs:
1. `cargo run -p guide-validate -- --export-static web/public` — validates schemas, CS/EN parity, DAG reachability, cue timings, landmark coordinates, and asset paths, then emits static JSON bundles under `web/public/data/` and copies `assets/` to `web/public/assets/`.
2. `python3 tools/sync_events.py --out web/public/data/events.json` — merges curated `content/events/seed.json` with any comma-separated `.ics` URLs configured in the `EVENTS_ICS_URLS` repository variable/secret (gracefully falls back to seed data if unset or unreachable).
3. `cargo test --workspace` & `cargo clippy --workspace --all-targets -- -D warnings`.
4. `cd web && npm ci && npm run check && npm run test` — TypeScript strict check, timeline unit tests, and CS/EN `Recall@3 >= 0.85` search evaluation against `content/search_eval.json`.
5. `VITE_BASE_PATH="/KrokyHradistem/" npm run build` — compiles the subpath-safe PWA bundle (`dist/`), copies `index.html` to `404.html`, and adds `.nojekyll`.
6. `actions/deploy-pages@v4` publishes `web/dist` to GitHub Pages (HTTPS, Brotli/Gzip, HTTP `Range` `206` support via Fastly CDN).

## Local Development

```powershell
# 1. Validate content & generate web/public/{data,assets}
cargo run -p guide-validate -- --export-static web/public

# 2. Run Rust & frontend checks
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cd web
npm run check
npm run test

# 3. Start local Vite dev server (root base path '/')
npm run dev

# 4. Test exact GitHub Pages subpath build locally
$env:VITE_BASE_PATH = '/KrokyHradistem/'
npm run build
```

## Trade-Offs vs. Earlier Stateful Container Architecture

Moving from the original Rust `axum` + SQLite + Docker/Caddy design to **GitHub Pages Only** trades live server capabilities for **\$0 always-on hosting, zero maintenance, global CDN speed, and instant CI deployments**:

| Capability | Previously (Rust `guide-api` + Docker) | Now (GitHub Pages Static PWA) |
|---|---|---|
| **Runtime Server & Ops** | `axum 0.8` container, Caddy TLS, `/healthz`, `/readyz`, `/metrics`, `Server-Timing` | **Removed** — served as static files from GitHub Pages CDN |
| **Search** | SQLite FTS5 BM25 + optional server-side `ort` ONNX dense embeddings (RRF) | **Client-side diacritic-folded BM25** (`web/src/engine/search.ts`) over static `search_index.json` (no semantic vector embeddings) |
| **City Events Sync** | Always-on background Rust task upserting `.ics` feeds into SQLite WAL | **Build-time / daily cron** GitHub Actions script (`tools/sync_events.py`) writing static `events.json` |
| **Persistent State / Writes** | Writable `events.db` (SQLite WAL) for dynamic server-side updates | **Read-only static JSON** (no server-side mutations, forms, or user accounts) |
| **HTTP Headers & Caching** | Custom `ETag`, `304`, `Cache-Control: immutable`, Brotli via `tower-http` | **GitHub Pages CDN defaults** (HTTPS, gzip/Brotli, HTTP `Range` `206` supported; custom headers cannot be overridden) |
| **Routing** | Server SPA fallback for clean paths (`/compare`) | **Hash routing (`#/compare`)** + `404.html` fallback for subpath `/KrokyHradistem/` |
| **Repository Visibility** | Could stay private | **Public** required for free GitHub Pages |
