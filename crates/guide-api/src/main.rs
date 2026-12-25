use anyhow::Result;
use guide_api::config::AppConfig;
use guide_api::db::{open_content_db, open_events_db};
use guide_api::events::{EventSource, IcsEventSource, SeedEventSource, sync_all_sources};
use guide_api::{load_compare_manifest, load_tours};
use guide_api::routes::{AppState, Metrics, build_router};
use guide_api::search::NoopEmbedder;
use std::net::SocketAddr;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<()> {
    let cfg = AppConfig::from_env();

    // Container HEALTHCHECK helper: avoids shipping curl/wget in debian:bookworm-slim.
    if std::env::args().any(|a| a == "--healthcheck") {
        let url = format!("http://127.0.0.1:{}/healthz", cfg.port);
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(3))
            .build()?;
        let ok = client
            .get(&url)
            .send()
            .await
            .is_ok_and(|r| r.status().is_success());
        if ok {
            return Ok(());
        }
        std::process::exit(1);
    }

    init_tracing(&cfg.log_format);

    let (manifest, stops) = load_tours(&cfg.content_dir)?;
    let compare_manifest = load_compare_manifest(&cfg.content_dir).map(Arc::new);
    let content_db = open_content_db(&cfg.content_db_path).await?;
    let events_db = open_events_db(&cfg.data_dir).await?;

    let mut sources: Vec<Box<dyn EventSource>> =
        vec![Box::new(SeedEventSource::new(cfg.seed_events_path.clone()))];
    for url in &cfg.events_ics_urls {
        match IcsEventSource::new(url.clone()) {
            Ok(src) => sources.push(Box::new(src)),
            Err(e) => tracing::warn!(url = %url, error = %e, "skipping invalid ICS source URL"),
        }
    }
    let sources = Arc::new(sources);
    let metrics = Arc::new(Metrics::default());

    // Always seed & perform initial sync on boot so the API is immediately populated.
    sync_all_sources(&events_db, &sources).await;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    metrics.last_events_sync_epoch.store(now, Ordering::Relaxed);

    if cfg.enable_ort {
        tracing::warn!(
            "ENABLE_ORT=true requested, but Phase 1 build ships NoopEmbedder (FTS5-only); ort activates in Phase 3"
        );
    }

    // Periodic background event sync (paused automatically by Cloud Run scale-to-zero;
    // GET /api/events also triggers non-blocking stale-while-revalidate refresh).
    {
        let bg_pool = events_db.clone();
        let bg_sources = sources.clone();
        let bg_metrics = metrics.clone();
        let interval_secs = cfg.events_sync_interval_secs.max(60);
        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Duration::from_secs(interval_secs));
            ticker.tick().await;
            loop {
                ticker.tick().await;
                sync_all_sources(&bg_pool, &bg_sources).await;
                let ts = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(0);
                bg_metrics.last_events_sync_epoch.store(ts, Ordering::Relaxed);
            }
        });
    }

    let state = AppState {
        content_db,
        events_db,
        manifest: Arc::new(manifest),
        stops: Arc::new(stops),
        compare_manifest,
        embedder: Arc::new(NoopEmbedder),
        require_ort: cfg.require_ort,
        event_sources: sources,
        sync_interval_secs: cfg.events_sync_interval_secs,
        metrics,
    };

    let app = build_router(state, cfg.static_dir.clone(), cfg.assets_dir.clone());
    let addr = SocketAddr::from(([0, 0, 0, 0], cfg.port));
    tracing::info!(
        %addr,
        static_dir = %cfg.static_dir.display(),
        assets_dir = %cfg.assets_dir.display(),
        "guide-api starting"
    );

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    tracing::info!("guide-api shut down cleanly");
    Ok(())
}

fn init_tracing(format: &str) {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,guide_api=debug,tower_http=info"));
    if format.eq_ignore_ascii_case("pretty") {
        tracing_subscriber::fmt().with_env_filter(filter).init();
    } else {
        tracing_subscriber::fmt()
            .json()
            .with_env_filter(filter)
            .init();
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}
