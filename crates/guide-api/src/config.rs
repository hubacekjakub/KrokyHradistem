use std::env;
use std::path::PathBuf;

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub port: u16,
    pub static_dir: PathBuf,
    pub assets_dir: PathBuf,
    pub content_dir: PathBuf,
    pub content_db_path: PathBuf,
    pub data_dir: PathBuf,
    pub seed_events_path: PathBuf,
    pub events_ics_urls: Vec<String>,
    pub events_sync_interval_secs: u64,
    pub enable_ort: bool,
    pub require_ort: bool,
    pub log_format: String,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let port = env::var("PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(8080);

        let content_dir = PathBuf::from(env::var("CONTENT_DIR").unwrap_or_else(|_| "content".into()));
        let data_dir = PathBuf::from(env::var("DATA_DIR").unwrap_or_else(|_| "data".into()));
        let content_db_path = PathBuf::from(
            env::var("CONTENT_DB_PATH")
                .unwrap_or_else(|_| data_dir.join("guide_content.db").to_string_lossy().into_owned()),
        );
        let seed_events_path = PathBuf::from(
            env::var("SEED_EVENTS_PATH")
                .unwrap_or_else(|_| content_dir.join("events/seed.json").to_string_lossy().into_owned()),
        );
        let events_ics_urls = env::var("EVENTS_ICS_URLS")
            .unwrap_or_default()
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .collect();
        let events_sync_interval_secs = env::var("EVENTS_SYNC_INTERVAL_SECS")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(21600);
        let enable_ort = parse_bool_env("ENABLE_ORT");
        let require_ort = parse_bool_env("REQUIRE_ORT");
        let log_format = env::var("LOG_FORMAT").unwrap_or_else(|_| "json".into());

        Self {
            port,
            static_dir: PathBuf::from(env::var("STATIC_DIR").unwrap_or_else(|_| "web/dist".into())),
            assets_dir: PathBuf::from(env::var("ASSETS_DIR").unwrap_or_else(|_| "assets".into())),
            content_dir,
            content_db_path,
            data_dir,
            seed_events_path,
            events_ics_urls,
            events_sync_interval_secs,
            enable_ort,
            require_ort,
            log_format,
        }
    }
}

fn parse_bool_env(key: &str) -> bool {
    env::var(key)
        .map(|v| matches!(v.trim().to_ascii_lowercase().as_str(), "1" | "true" | "yes"))
        .unwrap_or(false)
}
