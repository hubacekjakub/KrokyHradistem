# Deployment Runbook — KrokyHradistem

Two first-class deployment targets share one self-contained Rust + Preact container (`Dockerfile`).

---

## Option A — Google Cloud Run (`europe-west1`, Recommended Free-Tier Demo)

No local Docker required — Google Cloud Build compiles the `Dockerfile` directly from GitHub (`hubacekjakub/KrokyHradistem`) or via CLI:

### 1. Continuous Deploy from GitHub (Cloud Console — 1 minute)
1. Open [Google Cloud Run Console](https://console.cloud.google.com/run) → **Create Service**.
2. Choose **Continuously deploy from a repository (Source or Function)** → connect **`hubacekjakub/KrokyHradistem`**, branch **`main`**, build type **`Dockerfile`**.
3. Set:
   - Region: **`europe-west1`**
   - Memory: **`512 MiB`** *(Phase 1–2 FTS5-only uses `< 50 MB` RSS! Raise to `1 GiB` when enabling `ENABLE_ORT=true` in Phase 3)*
   - Min instances: **`0`**, Max instances: **`1`** (stays cleanly inside the free monthly tier)
   - Authentication: **Allow unauthenticated invocations**
   - Startup probe: HTTP GET **`/readyz`** port `8080`
   - Liveness probe: HTTP GET **`/healthz`** port `8080`

### 2. CLI Deploy (if `gcloud` is installed)
```bash
gcloud run deploy kroky-hradistem \
  --source . \
  --region europe-west1 \
  --allow-unauthenticated \
  --memory 512Mi \
  --min-instances 0 \
  --max-instances 1 \
  --port 8080
```

---

## Option B — VPS / Self-Hosted Production (`docker compose` + Caddy)

```bash
docker compose build && docker compose up -d
curl -fsS http://127.0.0.1/healthz
curl -fsS http://127.0.0.1/readyz
curl -fsS http://127.0.0.1/api/compare
```

Update `deploy/Caddyfile` (`:80` → your domain) for automatic Let's Encrypt HTTPS, `zstd`/`gzip`, and HTTP Range streaming.

### SQLite WAL Backup & Restore
`guide_content.db` is immutable and rebuilt deterministically from `content/` + `assets/`. Only `events.db` is mutable:

```bash
# Consistent online snapshot of WAL-mode SQLite
docker exec kroky-guide-api sqlite3 /data/events.db ".backup '/tmp/events-backup.db'" 2>/dev/null \
  || cp /var/lib/docker/volumes/*_events_data/_data/events.db ./events-backup.db

# Restore (stop container, replace events.db, restart)
docker compose stop guide-api
cp ./events-backup.db /var/lib/docker/volumes/*_events_data/_data/events.db
docker compose start guide-api
```
*(In Cloud Run scale-to-zero mode, `/tmp/krokyhradistem/events.db` automatically re-seeds idempotently from `content/events/seed.json` on cold start.)*

---

## Health, Metrics & Security Headers
- `GET /healthz` — Liveness probe (process alive, zero I/O). Also invoked by `guide-api --healthcheck`.
- `GET /readyz` — Readiness / startup probe (verifies `guide_content.db` RO + `events.db` WAL).
- `GET /metrics` — Prometheus exposition (`kroky_http_requests_total`, `kroky_search_requests_total`, `kroky_events_stored`, `kroky_events_last_sync_epoch`).
- Compression: **Brotli (`br`) + Gzip** via `tower-http`.
- Caching: `Cache-Control: public, max-age=31536000, immutable` on `/assets/*`, `ETag` + `304 Not Modified` on `/api/tours`, `/api/tours/{id}`, `/api/compare`, and `Server-Timing: fts5;dur=<ms>` on `POST /api/search`.
