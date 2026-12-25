# Stage 1: Build Preact PWA frontend
FROM node:22-slim AS web-builder
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run check && npm run test && npm run build

# Stage 2: Build Rust binaries & validate/compile immutable content DB
FROM rust:1-bookworm AS rust-builder
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates/ ./crates/
COPY content/ ./content/
COPY assets/ ./assets/
RUN cargo build --release --locked -p guide-validate -p guide-api \
    && mkdir -p /out \
    && ./target/release/guide-validate --content-dir content --assets-dir assets --build-db /out/guide_content.db

# Stage 3: Minimal hardened non-root runtime (glibc for future ort ONNX Runtime)
FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --create-home --shell /usr/sbin/nologin appuser

WORKDIR /app
COPY --from=rust-builder --chown=appuser:appuser /src/target/release/guide-api /app/guide-api
COPY --from=rust-builder --chown=appuser:appuser /out/guide_content.db /app/data/guide_content.db
COPY --from=web-builder --chown=appuser:appuser /src/web/dist /app/web/dist
COPY --chown=appuser:appuser assets/ /app/assets/
COPY --chown=appuser:appuser content/ /app/content/

ENV PORT=8080 \
    STATIC_DIR=/app/web/dist \
    ASSETS_DIR=/app/assets \
    CONTENT_DIR=/app/content \
    CONTENT_DB_PATH=/app/data/guide_content.db \
    DATA_DIR=/tmp/krokyhradistem \
    SEED_EVENTS_PATH=/app/content/events/seed.json \
    LOG_FORMAT=json

USER appuser
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["/app/guide-api", "--healthcheck"]

ENTRYPOINT ["/app/guide-api"]
