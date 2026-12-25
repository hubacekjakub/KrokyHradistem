use crate::events::{EventSource, events_count, list_events, sync_all_sources};
use crate::search::{Embedder, execute_search};
use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::IntoResponse,
    routing::{get, post},
};
use guide_common::{
    CompareManifest, SearchRequest, StopGraph, StopSummary, TourManifest, ToursResponse, sha256_hex,
};
use serde::Deserialize;
use sqlx::SqlitePool;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicI64, AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tower_http::{
    compression::CompressionLayer,
    cors::CorsLayer,
    services::{ServeDir, ServeFile},
    set_header::SetResponseHeaderLayer,
    trace::TraceLayer,
};

#[derive(Default)]
pub struct Metrics {
    pub http_requests_total: AtomicU64,
    pub search_requests_total: AtomicU64,
    pub last_events_sync_epoch: AtomicI64,
}

#[derive(Clone)]
pub struct AppState {
    pub content_db: SqlitePool,
    pub events_db: SqlitePool,
    pub manifest: Arc<TourManifest>,
    pub stops: Arc<HashMap<String, StopGraph>>,
    pub compare_manifest: Option<Arc<CompareManifest>>,
    pub embedder: Arc<dyn Embedder>,
    pub require_ort: bool,
    pub event_sources: Arc<Vec<Box<dyn EventSource>>>,
    pub sync_interval_secs: u64,
    pub metrics: Arc<Metrics>,
}

#[derive(Debug, Deserialize)]
pub struct EventsQuery {
    pub category: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
}

fn now_epoch() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn build_router(state: AppState, static_dir: PathBuf, assets_dir: PathBuf) -> Router {
    let index_html = static_dir.join("index.html");
    let spa_service = ServeDir::new(&static_dir).not_found_service(ServeFile::new(index_html));
    let assets_service = ServeDir::new(&assets_dir);

    let assets_router = Router::new()
        .fallback_service(assets_service)
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=31536000, immutable"),
        ));

    Router::new()
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz))
        .route("/metrics", get(metrics_handler))
        .route("/api/tours", get(get_tours))
        .route("/api/tours/{stop_id}", get(get_stop))
        .route("/api/compare", get(get_compare))
        .route("/api/events", get(get_events))
        .route("/api/search", post(post_search))
        .nest("/assets", assets_router)
        .fallback_service(spa_service)
        .layer(CompressionLayer::new())
        .layer(CorsLayer::permissive())
        .layer(SetResponseHeaderLayer::if_not_present(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::REFERRER_POLICY,
            HeaderValue::from_static("strict-origin-when-cross-origin"),
        ))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

fn json_with_etag<T: serde::Serialize>(
    req_headers: &HeaderMap,
    cache_control: &'static str,
    value: &T,
) -> axum::response::Response {
    let body = serde_json::to_vec(value).unwrap_or_else(|_| b"{}".to_vec());
    let etag = format!("\"{}\"", &sha256_hex(&String::from_utf8_lossy(&body))[..16]);

    if req_headers
        .get(header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|inm| inm == etag || inm == "*")
    {
        return (
            StatusCode::NOT_MODIFIED,
            [
                (header::ETAG, etag),
                (header::CACHE_CONTROL, cache_control.to_string()),
            ],
        )
            .into_response();
    }

    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/json".to_string()),
            (header::ETAG, etag),
            (header::CACHE_CONTROL, cache_control.to_string()),
        ],
        body,
    )
        .into_response()
}

async fn healthz() -> impl IntoResponse {
    (StatusCode::OK, Json(serde_json::json!({ "status": "ok" })))
}

async fn readyz(State(state): State<AppState>) -> impl IntoResponse {
    state.metrics.http_requests_total.fetch_add(1, Ordering::Relaxed);
    let content_ok = sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.content_db)
        .await
        .is_ok();
    let events_ok = sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.events_db)
        .await
        .is_ok();
    let ort_ok = !state.require_ort || state.embedder.is_ready();

    let status = if content_ok && events_ok && ort_ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };

    (
        status,
        Json(serde_json::json!({
            "status": if status == StatusCode::OK { "ready" } else { "not_ready" },
            "content_db": content_ok,
            "events_db": events_ok,
            "search_mode": state.embedder.mode(),
            "ort_ready": state.embedder.is_ready(),
        })),
    )
}

async fn metrics_handler(State(state): State<AppState>) -> impl IntoResponse {
    let ev_count = events_count(&state.events_db).await.unwrap_or(0);
    let reqs = state.metrics.http_requests_total.load(Ordering::Relaxed);
    let searches = state.metrics.search_requests_total.load(Ordering::Relaxed);
    let last_sync = state.metrics.last_events_sync_epoch.load(Ordering::Relaxed);
    let body = format!(
        "# HELP kroky_http_requests_total Total tracked API requests\n\
         # TYPE kroky_http_requests_total counter\n\
         kroky_http_requests_total {reqs}\n\
         # HELP kroky_search_requests_total Total search requests\n\
         # TYPE kroky_search_requests_total counter\n\
         kroky_search_requests_total{{mode=\"{mode}\"}} {searches}\n\
         # HELP kroky_events_stored Number of events in SQLite events.db\n\
         # TYPE kroky_events_stored gauge\n\
         kroky_events_stored {ev_count}\n\
         # HELP kroky_events_last_sync_epoch Last successful events sync unix timestamp\n\
         # TYPE kroky_events_last_sync_epoch gauge\n\
         kroky_events_last_sync_epoch {last_sync}\n",
        mode = state.embedder.mode()
    );

    (
        StatusCode::OK,
        [(
            header::CONTENT_TYPE,
            "text/plain; version=0.0.4; charset=utf-8",
        )],
        body,
    )
}

async fn get_tours(
    State(state): State<AppState>,
    req_headers: HeaderMap,
) -> impl IntoResponse {
    state.metrics.http_requests_total.fetch_add(1, Ordering::Relaxed);
    let stops: Vec<StopSummary> = state
        .manifest
        .stops
        .iter()
        .filter_map(|entry| {
            state.stops.get(&entry.id).map(|stop| StopSummary {
                id: stop.stop_id.clone(),
                order: entry.order,
                is_vertical_slice: entry.is_vertical_slice,
                title: stop.title.clone(),
                summary: stop.summary.clone(),
                map_anchor: stop.map_anchor.clone(),
                default_era_id: stop.default_era_id.clone(),
                estimated_duration_sec: stop.estimated_duration_sec,
            })
        })
        .collect();

    let payload = ToursResponse {
        tour_id: state.manifest.tour_id.clone(),
        title: state.manifest.title.clone(),
        default_era_id: state.manifest.default_era_id.clone(),
        eras: state.manifest.eras.clone(),
        route_presets: state.manifest.route_presets.clone(),
        stops,
    };

    json_with_etag(&req_headers, "public, max-age=300", &payload)
}

async fn get_stop(
    State(state): State<AppState>,
    req_headers: HeaderMap,
    Path(stop_id): Path<String>,
) -> impl IntoResponse {
    state.metrics.http_requests_total.fetch_add(1, Ordering::Relaxed);
    match state.stops.get(&stop_id) {
        Some(stop) => json_with_etag(&req_headers, "public, max-age=300", stop),
        None => (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": "stop_not_found", "stop_id": stop_id })),
        )
            .into_response(),
    }
}

async fn get_compare(
    State(state): State<AppState>,
    req_headers: HeaderMap,
) -> impl IntoResponse {
    state.metrics.http_requests_total.fetch_add(1, Ordering::Relaxed);
    match &state.compare_manifest {
        Some(cm) => json_with_etag(&req_headers, "public, max-age=300", cm.as_ref()),
        None => (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": "compare_manifest_missing" })),
        )
            .into_response(),
    }
}

async fn get_events(
    State(state): State<AppState>,
    Query(query): Query<EventsQuery>,
) -> impl IntoResponse {
    state.metrics.http_requests_total.fetch_add(1, Ordering::Relaxed);

    // Non-blocking stale-while-revalidate refresh for Cloud Run scale-to-zero environments.
    let now = now_epoch();
    let last_sync = state.metrics.last_events_sync_epoch.load(Ordering::Relaxed);
    if now.saturating_sub(last_sync) > state.sync_interval_secs as i64 && !state.event_sources.is_empty() {
        let pool = state.events_db.clone();
        let sources = state.event_sources.clone();
        let metrics = state.metrics.clone();
        metrics.last_events_sync_epoch.store(now, Ordering::Relaxed);
        tokio::spawn(async move {
            sync_all_sources(&pool, &sources).await;
            metrics.last_events_sync_epoch.store(now_epoch(), Ordering::Relaxed);
        });
    }

    match list_events(
        &state.events_db,
        query.category.as_deref(),
        query.from.as_deref(),
        query.to.as_deref(),
    )
    .await
    {
        Ok(events) => (
            StatusCode::OK,
            [(header::CACHE_CONTROL, "public, max-age=60")],
            Json(serde_json::json!({ "events": events })),
        )
            .into_response(),
        Err(e) => {
            tracing::error!(error = %e, "failed to list events");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "events_query_failed" })),
            )
                .into_response()
        }
    }
}

async fn post_search(
    State(state): State<AppState>,
    Json(req): Json<SearchRequest>,
) -> impl IntoResponse {
    state.metrics.http_requests_total.fetch_add(1, Ordering::Relaxed);
    state.metrics.search_requests_total.fetch_add(1, Ordering::Relaxed);

    if req.query.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "empty_query" })),
        )
            .into_response();
    }

    match execute_search(
        &state.content_db,
        state.embedder.as_ref(),
        &req.query,
        req.lang,
        req.limit,
    )
    .await
    {
        Ok(resp) => {
            let server_timing = format!("fts5;dur={:.2}", resp.query_ms);
            let mut res = (StatusCode::OK, Json(resp)).into_response();
            if let Ok(hv) = HeaderValue::from_str(&server_timing) {
                res.headers_mut().insert(header::HeaderName::from_static("server-timing"), hv);
            }
            res
        }
        Err(e) => {
            tracing::error!(error = %e, "search query failed");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "search_failed" })),
            )
                .into_response()
        }
    }
}
