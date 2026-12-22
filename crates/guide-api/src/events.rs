use anyhow::{Context, Result};
use async_trait::async_trait;
use chrono::{NaiveDate, NaiveDateTime, Utc};
use guide_common::{CityEventDto, LocalizedText, SeedEventsFile, sha256_hex};
use icalendar::{Calendar, CalendarComponent, Component, DatePerhapsTime, EventLike};
use sqlx::{Row, SqlitePool};
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

#[derive(Debug, Clone)]
pub struct NormalizedEvent {
    pub source_id: String,
    pub external_uid: String,
    pub title_cs: String,
    pub title_en: String,
    pub desc_cs: String,
    pub desc_en: String,
    pub venue: String,
    pub category: String,
    pub start_at: String,
    pub end_at: Option<String>,
    pub url: Option<String>,
}

impl NormalizedEvent {
    pub fn content_hash(&self) -> String {
        let payload = format!(
            "{}|{}|{}|{}|{}|{}|{}|{}|{}",
            self.title_cs,
            self.title_en,
            self.desc_cs,
            self.desc_en,
            self.venue,
            self.category,
            self.start_at,
            self.end_at.as_deref().unwrap_or(""),
            self.url.as_deref().unwrap_or("")
        );
        sha256_hex(&payload)
    }
}

#[async_trait]
pub trait EventSource: Send + Sync {
    fn source_id(&self) -> &str;
    async fn fetch(&self) -> Result<Vec<NormalizedEvent>>;
}

pub struct SeedEventSource {
    path: PathBuf,
}

impl SeedEventSource {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }
}

#[async_trait]
impl EventSource for SeedEventSource {
    fn source_id(&self) -> &str {
        "seed"
    }

    async fn fetch(&self) -> Result<Vec<NormalizedEvent>> {
        let raw = fs::read_to_string(&self.path)
            .with_context(|| format!("failed to read seed events {}", self.path.display()))?;
        let file: SeedEventsFile = serde_json::from_str(&raw)?;
        Ok(file
            .events
            .into_iter()
            .map(|ev| NormalizedEvent {
                source_id: "seed".to_string(),
                external_uid: ev.external_uid,
                title_cs: ev.title.cs,
                title_en: ev.title.en,
                desc_cs: ev.description.cs,
                desc_en: ev.description.en,
                venue: ev.venue,
                category: ev.category,
                start_at: ev.start_at,
                end_at: ev.end_at,
                url: ev.url,
            })
            .collect())
    }
}

pub struct IcsEventSource {
    source_id: String,
    url: String,
    client: reqwest::Client,
}

impl IcsEventSource {
    pub fn new(url: String) -> Result<Self> {
        let host = url
            .split("://")
            .nth(1)
            .unwrap_or(&url)
            .split('/')
            .next()
            .unwrap_or("feed");
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .user_agent("KrokyHradistem/0.1 (+event-sync)")
            .build()?;
        Ok(Self {
            source_id: format!("ics:{host}"),
            url,
            client,
        })
    }
}

#[async_trait]
impl EventSource for IcsEventSource {
    fn source_id(&self) -> &str {
        &self.source_id
    }

    async fn fetch(&self) -> Result<Vec<NormalizedEvent>> {
        let body = self
            .client
            .get(&self.url)
            .send()
            .await?
            .error_for_status()?
            .text()
            .await?;
        parse_ics_events(&self.source_id, &body)
    }
}

pub fn parse_ics_events(source_id: &str, ics_text: &str) -> Result<Vec<NormalizedEvent>> {
    let calendar: Calendar = ics_text
        .parse()
        .map_err(|e: String| anyhow::anyhow!("invalid iCalendar payload: {e}"))?;

    let mut out = Vec::new();
    for component in calendar.components {
        if let CalendarComponent::Event(ev) = component {
            let summary = ev.get_summary().unwrap_or("Událost").trim().to_string();
            let uid = ev
                .get_uid()
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| sha256_hex(&format!("{source_id}:{summary}")));
            let desc = ev.get_description().unwrap_or("").trim().to_string();
            let venue = ev.get_location().unwrap_or("Uherské Hradiště").trim().to_string();
            let start_at = ev
                .get_start()
                .map(format_ical_date)
                .unwrap_or_else(|| Utc::now().to_rfc3339());
            let end_at = ev.get_end().map(format_ical_date);
            let url = ev.get_url().map(ToOwned::to_owned);

            out.push(NormalizedEvent {
                source_id: source_id.to_string(),
                external_uid: uid,
                title_cs: summary.clone(),
                title_en: summary,
                desc_cs: desc.clone(),
                desc_en: desc,
                venue,
                category: "general".to_string(),
                start_at,
                end_at,
                url,
            });
        }
    }
    Ok(out)
}

fn format_ical_date(d: DatePerhapsTime) -> String {
    match d {
        DatePerhapsTime::Date(naive) => format_naive_date(naive),
        DatePerhapsTime::DateTime(dt) => match dt {
            icalendar::CalendarDateTime::Floating(ndt) => format_naive_dt(ndt),
            icalendar::CalendarDateTime::Utc(udt) => udt.to_rfc3339(),
            icalendar::CalendarDateTime::WithTimezone { date_time, .. } => format_naive_dt(date_time),
        },
    }
}

fn format_naive_date(d: NaiveDate) -> String {
    d.and_hms_opt(0, 0, 0)
        .map(|dt| format!("{}Z", dt.format("%Y-%m-%dT%H:%M:%S")))
        .unwrap_or_else(|| d.to_string())
}

fn format_naive_dt(dt: NaiveDateTime) -> String {
    format!("{}Z", dt.format("%Y-%m-%dT%H:%M:%S"))
}

/// Idempotently upsert normalized events; only updates rows when `content_hash` changes.
/// Returns the number of inserted or modified rows.
pub async fn upsert_events(
    pool: &SqlitePool,
    source_id: &str,
    events: &[NormalizedEvent],
) -> Result<usize> {
    let now = Utc::now().to_rfc3339();
    let mut changed = 0usize;
    let mut tx = pool.begin().await?;

    for ev in events {
        let hash = ev.content_hash();
        let existing: Option<String> = sqlx::query_scalar(
            "SELECT content_hash FROM events WHERE source_id = ? AND external_uid = ?",
        )
        .bind(&ev.source_id)
        .bind(&ev.external_uid)
        .fetch_optional(&mut *tx)
        .await?;

        match existing {
            Some(old_hash) if old_hash == hash => {}
            Some(_) => {
                sqlx::query(
                    r#"
                    UPDATE events
                    SET title_cs = ?, title_en = ?, desc_cs = ?, desc_en = ?,
                        venue = ?, category = ?, start_at = ?, end_at = ?, url = ?,
                        content_hash = ?, updated_at = ?
                    WHERE source_id = ? AND external_uid = ?
                    "#,
                )
                .bind(&ev.title_cs)
                .bind(&ev.title_en)
                .bind(&ev.desc_cs)
                .bind(&ev.desc_en)
                .bind(&ev.venue)
                .bind(&ev.category)
                .bind(&ev.start_at)
                .bind(&ev.end_at)
                .bind(&ev.url)
                .bind(&hash)
                .bind(&now)
                .bind(&ev.source_id)
                .bind(&ev.external_uid)
                .execute(&mut *tx)
                .await?;
                changed += 1;
            }
            None => {
                sqlx::query(
                    r#"
                    INSERT INTO events
                        (source_id, external_uid, title_cs, title_en, desc_cs, desc_en,
                         venue, category, start_at, end_at, url, content_hash, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    "#,
                )
                .bind(&ev.source_id)
                .bind(&ev.external_uid)
                .bind(&ev.title_cs)
                .bind(&ev.title_en)
                .bind(&ev.desc_cs)
                .bind(&ev.desc_en)
                .bind(&ev.venue)
                .bind(&ev.category)
                .bind(&ev.start_at)
                .bind(&ev.end_at)
                .bind(&ev.url)
                .bind(&hash)
                .bind(&now)
                .execute(&mut *tx)
                .await?;
                changed += 1;
            }
        }
    }

    sqlx::query(
        r#"
        INSERT INTO sync_state (source_id, last_attempt_at, last_success_at, last_error, items_upserted)
        VALUES (?, ?, ?, NULL, ?)
        ON CONFLICT(source_id) DO UPDATE SET
            last_attempt_at = excluded.last_attempt_at,
            last_success_at = excluded.last_success_at,
            last_error = NULL,
            items_upserted = excluded.items_upserted
        "#,
    )
    .bind(source_id)
    .bind(&now)
    .bind(&now)
    .bind(changed as i64)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(changed)
}

pub async fn record_sync_error(pool: &SqlitePool, source_id: &str, err: &str) -> Result<()> {
    let now = Utc::now().to_rfc3339();
    sqlx::query(
        r#"
        INSERT INTO sync_state (source_id, last_attempt_at, last_error)
        VALUES (?, ?, ?)
        ON CONFLICT(source_id) DO UPDATE SET
            last_attempt_at = excluded.last_attempt_at,
            last_error = excluded.last_error
        "#,
    )
    .bind(source_id)
    .bind(&now)
    .bind(err)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn sync_all_sources(pool: &SqlitePool, sources: &[Box<dyn EventSource>]) {
    for src in sources {
        match src.fetch().await {
            Ok(events) => match upsert_events(pool, src.source_id(), &events).await {
                Ok(n) => {
                    tracing::info!(source = src.source_id(), upserted = n, total = events.len(), "events synced");
                }
                Err(e) => {
                    tracing::error!(source = src.source_id(), error = %e, "failed to upsert events");
                }
            },
            Err(e) => {
                tracing::warn!(source = src.source_id(), error = %e, "event source fetch failed");
                let _ = record_sync_error(pool, src.source_id(), &e.to_string()).await;
            }
        }
    }
}

pub async fn list_events(
    pool: &SqlitePool,
    category: Option<&str>,
    from: Option<&str>,
    to: Option<&str>,
) -> Result<Vec<CityEventDto>> {
    let rows = sqlx::query(
        r#"
        SELECT source_id, external_uid, title_cs, title_en, desc_cs, desc_en,
               venue, category, start_at, end_at, url
        FROM events
        WHERE (?1 IS NULL OR category = ?1)
          AND (?2 IS NULL OR start_at >= ?2)
          AND (?3 IS NULL OR start_at <= ?3)
        ORDER BY start_at ASC
        LIMIT 200
        "#,
    )
    .bind(category)
    .bind(from)
    .bind(to)
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| CityEventDto {
            source_id: r.get("source_id"),
            external_uid: r.get("external_uid"),
            title: LocalizedText {
                cs: r.get("title_cs"),
                en: r.get("title_en"),
            },
            description: LocalizedText {
                cs: r.get("desc_cs"),
                en: r.get("desc_en"),
            },
            venue: r.get("venue"),
            category: r.get("category"),
            start_at: r.get("start_at"),
            end_at: r.get("end_at"),
            url: r.get("url"),
        })
        .collect())
}

pub async fn events_count(pool: &SqlitePool) -> Result<i64> {
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM events")
        .fetch_one(pool)
        .await?;
    Ok(count)
}
