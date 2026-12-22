use anyhow::Result;
use guide_common::{
    Lang, RRF_K, RankedDoc, SearchHit, SearchResponse, SearchSignals, build_fts_prefix_query,
    build_fts_query, combine_rrf,
};
use sqlx::{Row, SqlitePool};
use std::collections::HashSet;
use std::time::Instant;

/// Abstraction over optional server-side dense embedding models (`ort` in Phase 3).
pub trait Embedder: Send + Sync {
    fn mode(&self) -> &'static str;
    fn is_ready(&self) -> bool;
    fn embed_query(&self, _text: &str) -> Result<Option<Vec<f32>>> {
        Ok(None)
    }
}

/// Default Phase 1–2 embedder running lean FTS5-only search with zero ML RAM overhead.
pub struct NoopEmbedder;

impl Embedder for NoopEmbedder {
    fn mode(&self) -> &'static str {
        "fts5_only"
    }

    fn is_ready(&self) -> bool {
        true
    }
}

async fn run_fts_query(
    pool: &SqlitePool,
    fts_expr: &str,
    lang: Lang,
    limit: i64,
) -> Result<Vec<RankedDoc>> {
    let rows = sqlx::query(
        r#"
        SELECT d.doc_id
        FROM search_fts
        JOIN search_documents d ON d.doc_id = search_fts.rowid
        WHERE search_fts MATCH ?1 AND d.lang = ?2
        ORDER BY bm25(search_fts, 3.0, 1.5, 2.0) ASC
        LIMIT ?3
        "#,
    )
    .bind(fts_expr)
    .bind(lang.as_str())
    .bind(limit)
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .enumerate()
        .map(|(idx, row)| RankedDoc {
            doc_id: row.get("doc_id"),
            rank: idx + 1,
        })
        .collect())
}

pub async fn execute_search(
    pool: &SqlitePool,
    embedder: &dyn Embedder,
    raw_query: &str,
    lang: Lang,
    limit: usize,
) -> Result<SearchResponse> {
    let started = Instant::now();
    let clamped_limit = limit.clamp(1, 15);
    let candidate_k = 25i64;

    let mut fts_ranked = match build_fts_query(raw_query) {
        Some(expr) => run_fts_query(pool, &expr, lang, candidate_k).await?,
        None => Vec::new(),
    };

    // Prefix fallback for simple Czech/English inflection when exact matches are sparse.
    if fts_ranked.len() < 3
        && let Some(prefix_expr) = build_fts_prefix_query(raw_query)
    {
        let fallback = run_fts_query(pool, &prefix_expr, lang, candidate_k).await?;
        let seen: HashSet<i64> = fts_ranked.iter().map(|r| r.doc_id).collect();
        for item in fallback {
            if !seen.contains(&item.doc_id) {
                let next_rank = fts_ranked.len() + 1;
                fts_ranked.push(RankedDoc {
                    doc_id: item.doc_id,
                    rank: next_rank,
                });
            }
        }
    }

    // Phase 3 hook: dense vector branch runs when an `ort` Embedder is enabled.
    let vec_ranked: Vec<RankedDoc> = Vec::new();
    let _ = embedder.embed_query(raw_query)?;

    let fused = combine_rrf(&fts_ranked, &vec_ranked, 1.0, 1.0, RRF_K);

    let mut results = Vec::new();
    let mut seen_targets: HashSet<(String, String, Option<String>)> = HashSet::new();

    for entry in fused {
        if results.len() >= clamped_limit {
            break;
        }
        let row = sqlx::query(
            r#"
            SELECT kind, stop_id, node_id, cue_id, timestamp_ms, title, excerpt, citation_ids
            FROM search_documents
            WHERE doc_id = ?1
            "#,
        )
        .bind(entry.doc_id)
        .fetch_optional(pool)
        .await?;

        if let Some(r) = row {
            let stop_id: String = r.get("stop_id");
            let node_id: String = r.get("node_id");
            let cue_id: Option<String> = r.get("cue_id");
            let target_key = (stop_id.clone(), node_id.clone(), cue_id.clone());
            if !seen_targets.insert(target_key) {
                continue;
            }
            let citations_raw: String = r.get("citation_ids");
            let citations: Vec<String> =
                serde_json::from_str(&citations_raw).unwrap_or_default();

            results.push(SearchHit {
                stop_id,
                node_id,
                cue_id,
                timestamp_ms: r.get::<i64, _>("timestamp_ms").max(0) as u64,
                kind: r.get("kind"),
                title: r.get("title"),
                excerpt: r.get("excerpt"),
                citations,
                score: (entry.score * 10000.0).round() / 10000.0,
                signals: SearchSignals {
                    fts_rank: entry.fts_rank,
                    vec_rank: entry.vec_rank,
                },
            });
        }
    }

    Ok(SearchResponse {
        mode: embedder.mode().to_string(),
        query_ms: (started.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0,
        results,
    })
}
