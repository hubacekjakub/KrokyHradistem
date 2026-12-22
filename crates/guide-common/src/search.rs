use sha2::{Digest, Sha256};
use std::collections::HashMap;

pub const RRF_K: f64 = 60.0;

/// Compute a deterministic SHA-256 hex digest for event deduplication / content metadata.
pub fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

/// Extract clean alphanumeric tokens safe to pass into SQLite FTS5 `MATCH`.
/// Caps input at 256 chars and drops punctuation / FTS5 operators.
pub fn tokenize_query(raw: &str) -> Vec<String> {
    let trimmed: String = raw.chars().take(256).collect();
    trimmed
        .split(|c: char| !c.is_alphanumeric())
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .filter(|s| !matches!(s.as_str(), "and" | "or" | "not" | "near"))
        .collect()
}

/// Build an exact OR-joined FTS5 match query (broad enough for natural questions).
pub fn build_fts_query(raw: &str) -> Option<String> {
    let tokens = tokenize_query(raw);
    if tokens.is_empty() {
        return None;
    }
    let parts: Vec<String> = tokens.into_iter().take(12).map(|t| format!("\"{t}\"")).collect();
    Some(parts.join(" OR "))
}

/// Build a prefix fallback FTS5 query appending `*` to longer tokens (>= 5 chars)
/// to handle simple Czech/English inflection misses when strict matching returns too few hits.
pub fn build_fts_prefix_query(raw: &str) -> Option<String> {
    let tokens = tokenize_query(raw);
    if tokens.is_empty() {
        return None;
    }
    let parts: Vec<String> = tokens
        .into_iter()
        .take(6)
        .map(|t| {
            if t.chars().count() >= 5 {
                format!("{t}*")
            } else {
                format!("\"{t}\"")
            }
        })
        .collect();
    Some(parts.join(" OR "))
}

/// Ranked document ID + 1-based rank.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RankedDoc {
    pub doc_id: i64,
    pub rank: usize,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RrfEntry {
    pub doc_id: i64,
    pub score: f64,
    pub fts_rank: Option<usize>,
    pub vec_rank: Option<usize>,
}

/// Combine lexical (FTS5) and optional dense vector rankings via Reciprocal Rank Fusion.
pub fn combine_rrf(
    fts_ranked: &[RankedDoc],
    vec_ranked: &[RankedDoc],
    w_fts: f64,
    w_vec: f64,
    k: f64,
) -> Vec<RrfEntry> {
    let mut map: HashMap<i64, RrfEntry> = HashMap::new();

    for item in fts_ranked {
        let entry = map.entry(item.doc_id).or_insert(RrfEntry {
            doc_id: item.doc_id,
            score: 0.0,
            fts_rank: None,
            vec_rank: None,
        });
        entry.fts_rank = Some(item.rank);
        entry.score += w_fts / (k + item.rank as f64);
    }

    for item in vec_ranked {
        let entry = map.entry(item.doc_id).or_insert(RrfEntry {
            doc_id: item.doc_id,
            score: 0.0,
            fts_rank: None,
            vec_rank: None,
        });
        entry.vec_rank = Some(item.rank);
        entry.score += w_vec / (k + item.rank as f64);
    }

    let mut out: Vec<RrfEntry> = map.into_values().collect();
    out.sort_by(|a, b| b.score.total_cmp(&a.score).then_with(|| a.doc_id.cmp(&b.doc_id)));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_fts5_operators() {
        assert_eq!(
            build_fts_query("kdy bylo \"hradiste\" AND (1720)*?"),
            Some("\"kdy\" OR \"bylo\" OR \"hradiste\" OR \"1720\"".to_string())
        );
        assert_eq!(build_fts_query("   *** () "), None);
    }

    #[test]
    fn builds_prefix_query_for_longer_tokens() {
        assert_eq!(
            build_fts_prefix_query("veznici 1720"),
            Some("veznici* OR \"1720\"".to_string())
        );
    }

    #[test]
    fn rrf_rewards_documents_in_both_rankings() {
        let fts = vec![
            RankedDoc { doc_id: 1, rank: 1 },
            RankedDoc { doc_id: 2, rank: 2 },
        ];
        let vec = vec![
            RankedDoc { doc_id: 2, rank: 1 },
            RankedDoc { doc_id: 3, rank: 2 },
        ];
        let fused = combine_rrf(&fts, &vec, 1.0, 1.0, RRF_K);
        assert_eq!(fused[0].doc_id, 2);
        assert_eq!(fused[0].fts_rank, Some(2));
        assert_eq!(fused[0].vec_rank, Some(1));
    }
}
