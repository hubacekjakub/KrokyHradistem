pub mod schema;
pub mod search;

pub use schema::*;
pub use search::*;

/// SQLite DDL for the immutable content & search database (`guide_content.db`).
pub const CONTENT_DB_SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS metadata (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS search_documents (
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
    citation_ids TEXT NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_search_docs_target
    ON search_documents(stop_id, node_id, cue_id, lang);

-- CRITICAL for Czech: remove_diacritics 2 folds carons/rings/acute accents
-- (e.g. věznice -> veznice, Mařatice -> maratice, Hradiště -> hradiste, Baťův -> batuv).
CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
    title,
    search_terms,
    excerpt,
    content='search_documents',
    content_rowid='doc_id',
    tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE IF NOT EXISTS search_embeddings (
    doc_id   INTEGER PRIMARY KEY REFERENCES search_documents(doc_id) ON DELETE CASCADE,
    model_id TEXT NOT NULL,
    dims     INTEGER NOT NULL,
    vector   BLOB NOT NULL
);
"#;

/// SQLite DDL for the mutable events database (`DATA_DIR/events.db`).
pub const EVENTS_DB_SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS events (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id    TEXT NOT NULL,
    external_uid TEXT NOT NULL,
    title_cs     TEXT NOT NULL,
    title_en     TEXT NOT NULL,
    desc_cs      TEXT NOT NULL DEFAULT '',
    desc_en      TEXT NOT NULL DEFAULT '',
    venue        TEXT NOT NULL DEFAULT '',
    category     TEXT NOT NULL DEFAULT 'general',
    start_at     TEXT NOT NULL,
    end_at       TEXT,
    url          TEXT,
    content_hash TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    UNIQUE(source_id, external_uid)
);

CREATE INDEX IF NOT EXISTS idx_events_start_at ON events(start_at);

CREATE TABLE IF NOT EXISTS sync_state (
    source_id       TEXT PRIMARY KEY,
    last_attempt_at TEXT NOT NULL,
    last_success_at TEXT,
    last_error      TEXT,
    etag            TEXT,
    last_modified   TEXT,
    items_upserted  INTEGER NOT NULL DEFAULT 0
);
"#;
