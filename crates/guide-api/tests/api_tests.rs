use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use guide_api::db::{open_content_db, open_events_db};
use guide_api::events::{
    SeedEventSource, events_count, parse_ics_events, sync_all_sources, upsert_events,
};
use guide_api::{load_compare_manifest, load_tours};
use guide_api::routes::{AppState, Metrics, build_router};
use guide_api::search::NoopEmbedder;
use guide_common::{SearchEvalFile, SearchResponse};
use guide_validate::{build_content_db, validate_workspace};
use http_body_util::BodyExt;
use std::path::PathBuf;
use std::sync::Arc;
use tempfile::TempDir;
use tower::ServiceExt;

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

async fn setup_test_app() -> (axum::Router, TempDir) {
    let root = repo_root();
    let content_dir = root.join("content");
    let assets_dir = root.join("assets");
    let tmp = TempDir::new().expect("tempdir");
    let content_db_path = tmp.path().join("guide_content.db");

    let loaded = validate_workspace(&content_dir, &assets_dir).expect("validate content");
    build_content_db(&loaded, &content_db_path)
        .await
        .expect("build content db");

    let content_db = open_content_db(&content_db_path).await.expect("open ro");
    let events_db = open_events_db(tmp.path()).await.expect("open rw");
    let sources: Arc<Vec<Box<dyn guide_api::events::EventSource>>> = Arc::new(vec![Box::new(
        SeedEventSource::new(content_dir.join("events/seed.json")),
    )]);
    sync_all_sources(&events_db, &sources).await;

    let (manifest, stops) = load_tours(&content_dir).expect("load tours");
    let compare_manifest = load_compare_manifest(&content_dir).map(Arc::new);
    let state = AppState {
        content_db,
        events_db,
        manifest: Arc::new(manifest),
        stops: Arc::new(stops),
        compare_manifest,
        embedder: Arc::new(NoopEmbedder),
        require_ort: false,
        event_sources: sources,
        sync_interval_secs: 21600,
        metrics: Arc::new(Metrics::default()),
    };

    let router = build_router(state, tmp.path().join("static"), assets_dir);
    (router, tmp)
}

#[tokio::test]
async fn probes_tours_events_and_range_work() {
    let (app, _tmp) = setup_test_app().await;

    // /healthz
    let resp = app
        .clone()
        .oneshot(Request::get("/healthz").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    // /readyz
    let resp = app
        .clone()
        .oneshot(Request::get("/readyz").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    // /metrics
    let resp = app
        .clone()
        .oneshot(Request::get("/metrics").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let text = String::from_utf8(body.to_vec()).unwrap();
    assert!(text.contains("kroky_events_stored 6"));

    // /api/tours
    let resp = app
        .clone()
        .oneshot(Request::get("/api/tours").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let tours_json: serde_json::Value =
        serde_json::from_slice(&resp.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(tours_json["default_era_id"], "era_1720");
    assert_eq!(tours_json["stops"][0]["id"], "city-center");

    // /api/tours/city-center & 404
    let resp = app
        .clone()
        .oneshot(
            Request::get("/api/tours/city-center")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    let resp = app
        .clone()
        .oneshot(
            Request::get("/api/tours/nonexistent")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::NOT_FOUND);

    // /api/events
    let resp = app
        .clone()
        .oneshot(Request::get("/api/events?category=film").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let ev_json: serde_json::Value =
        serde_json::from_slice(&resp.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(ev_json["events"].as_array().unwrap().len(), 1);

    // HTTP Range request -> 206 Partial Content + immutable cache header
    let resp = app
        .clone()
        .oneshot(
            Request::get("/assets/maps/uh-1716-plan.webp")
                .header(header::RANGE, "bytes=0-31")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::PARTIAL_CONTENT);
    assert!(
        resp.headers()
            .get(header::CACHE_CONTROL)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|cc| cc.contains("immutable"))
    );
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(bytes.len(), 32);

    // /api/tours ETag -> 304 Not Modified
    let resp = app
        .clone()
        .oneshot(Request::get("/api/tours").body(Body::empty()).unwrap())
        .await
        .unwrap();
    let etag = resp.headers().get(header::ETAG).unwrap().to_str().unwrap().to_string();
    let resp_304 = app
        .clone()
        .oneshot(
            Request::get("/api/tours")
                .header(header::IF_NONE_MATCH, etag)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(resp_304.status(), StatusCode::NOT_MODIFIED);

    // /api/compare returns real measured manifest
    let resp = app
        .oneshot(Request::get("/api/compare").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let cm: serde_json::Value =
        serde_json::from_slice(&resp.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(cm["items"].as_array().unwrap().len(), 6);
}

#[tokio::test]
async fn search_eval_meets_recall_at_3_gate() {
    let (app, _tmp) = setup_test_app().await;
    let eval_raw = std::fs::read_to_string(repo_root().join("content/search_eval.json")).unwrap();
    let eval: SearchEvalFile = serde_json::from_str(&eval_raw).unwrap();

    let mut hits = 0usize;
    let mut misses = Vec::new();

    for case in &eval.cases {
        let payload = serde_json::json!({
            "query": case.query,
            "lang": case.lang,
            "limit": 3
        });
        let resp = app
            .clone()
            .oneshot(
                Request::post("/api/search")
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(Body::from(payload.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        assert!(resp.headers().contains_key("server-timing"));
        let search_resp: SearchResponse =
            serde_json::from_slice(&resp.into_body().collect().await.unwrap().to_bytes()).unwrap();
        assert_eq!(search_resp.mode, "fts5_only");

        let matched = search_resp.results.iter().any(|r| {
            r.stop_id == case.expected_stop_id
                && r.node_id == case.expected_node_id
                && case
                    .expected_cue_id
                    .as_ref()
                    .is_none_or(|c| r.cue_id.as_deref() == Some(c.as_str()))
        });
        if matched {
            hits += 1;
        } else {
            misses.push(format!("{}: got {:?}", case.id, search_resp.results.iter().map(|r| (&r.node_id, &r.cue_id)).collect::<Vec<_>>()));
        }
    }

    let recall = hits as f64 / eval.cases.len() as f64;
    assert!(
        recall >= 0.85,
        "Recall@3 {recall:.2} below 0.85 gate. Misses: {misses:?}"
    );
}

#[tokio::test]
async fn ics_parsing_and_idempotent_upsert() {
    let tmp = TempDir::new().unwrap();
    let pool = open_events_db(tmp.path()).await.unwrap();

    let ics = "\
BEGIN:VCALENDAR\r\n\
VERSION:2.0\r\n\
PRODID:-//KrokyHradistem//Test//CS\r\n\
BEGIN:VEVENT\r\n\
UID:uh-test-event-1@example.org\r\n\
DTSTART:20270601T160000Z\r\n\
DTEND:20270601T180000Z\r\n\
SUMMARY:Večer na Redutě\r\n\
LOCATION:Reduta, Uherské Hradiště\r\n\
DESCRIPTION:Komentovaná prohlídka\r\n\
END:VEVENT\r\n\
END:VCALENDAR\r\n";

    let parsed = parse_ics_events("ics:test", ics).expect("parse ics");
    assert_eq!(parsed.len(), 1);

    let first = upsert_events(&pool, "ics:test", &parsed).await.unwrap();
    assert_eq!(first, 1);
    assert_eq!(events_count(&pool).await.unwrap(), 1);

    // Second identical upsert must be a no-op (changed = 0, still 1 row)
    let second = upsert_events(&pool, "ics:test", &parsed).await.unwrap();
    assert_eq!(second, 0);
    assert_eq!(events_count(&pool).await.unwrap(), 1);

    // Modified summary updates the existing row in place
    let mut updated = parsed;
    updated[0].title_cs = "Večer na Redutě — změna programu".into();
    let third = upsert_events(&pool, "ics:test", &updated).await.unwrap();
    assert_eq!(third, 1);
    assert_eq!(events_count(&pool).await.unwrap(), 1);
}
