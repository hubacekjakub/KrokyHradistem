use anyhow::{Context, Result};
use guide_common::EVENTS_DB_SCHEMA_SQL;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};
use sqlx::SqlitePool;
use std::fs;
use std::path::Path;
use std::time::Duration;

/// Open the immutable baked content & FTS5 search database read-only.
pub async fn open_content_db(path: &Path) -> Result<SqlitePool> {
    if !path.is_file() {
        anyhow::bail!(
            "content DB not found at {} — run `cargo run -p guide-validate -- --build-db {}` first",
            path.display(),
            path.display()
        );
    }
    let opts = SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .pragma("query_only", "ON")
        .busy_timeout(Duration::from_secs(5));

    SqlitePoolOptions::new()
        .max_connections(4)
        .connect_with(opts)
        .await
        .with_context(|| format!("failed to open content DB {}", path.display()))
}

/// Open the mutable events database in WAL mode and apply idempotent schema DDL.
pub async fn open_events_db(data_dir: &Path) -> Result<SqlitePool> {
    fs::create_dir_all(data_dir)
        .with_context(|| format!("failed to create DATA_DIR {}", data_dir.display()))?;
    let db_path = data_dir.join("events.db");
    let opts = SqliteConnectOptions::new()
        .filename(&db_path)
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(Duration::from_secs(5));

    let pool = SqlitePoolOptions::new()
        .max_connections(4)
        .connect_with(opts)
        .await
        .with_context(|| format!("failed to open events DB {}", db_path.display()))?;

    sqlx::raw_sql(EVENTS_DB_SCHEMA_SQL).execute(&pool).await?;
    Ok(pool)
}
