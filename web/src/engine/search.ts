import type { Lang, SearchHit, SearchResponse } from '../types/guide';

export interface StaticSearchDoc {
  kind: 'cue' | 'knowledge' | 'hotspot';
  stop_id: string;
  node_id: string;
  cue_id?: string | null;
  lang: Lang;
  timestamp_ms: number;
  title: string;
  search_terms: string;
  excerpt: string;
  citations: string[];
}

export interface StaticSearchIndex {
  schema_version: number;
  docs: StaticSearchDoc[];
}

const STOP_WORDS = new Set([
  'v',
  've',
  'na',
  'se',
  'a',
  'i',
  'o',
  'u',
  's',
  'z',
  'k',
  'do',
  'od',
  'po',
  'je',
  'to',
  'the',
  'of',
  'in',
  'to',
  'and',
  'or',
  'is',
  'on',
  'at',
]);

/** Fold Czech/Latin diacritics and lowercase for accent-insensitive search. */
export function foldDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Tokenize a folded string into clean alphanumeric terms, dropping tiny stop words. */
export function tokenize(input: string): string[] {
  const folded = foldDiacritics(input.slice(0, 256));
  const raw = folded.match(/[\p{L}\p{N}]+/gu) ?? [];
  const filtered = raw.filter((tok) => tok.length > 0 && !STOP_WORDS.has(tok));
  return filtered.length > 0 ? filtered : raw;
}

function tokenMatchScore(queryTok: string, fieldTokens: string[]): number {
  let best = 0;
  const stemLen = queryTok.length >= 4 ? Math.min(queryTok.length, 5) : queryTok.length;
  const queryStem = queryTok.slice(0, stemLen);

  for (const docTok of fieldTokens) {
    if (docTok === queryTok) {
      return 1.0;
    }
    if (
      queryTok.length >= 3 &&
      (docTok.startsWith(queryTok) ||
        (docTok.length >= 4 && queryTok.length >= 4 && docTok.startsWith(queryStem)))
    ) {
      best = Math.max(best, 0.65);
    }
  }
  return best;
}

function scoreField(queryTok: string, fieldTokens: string[], weight: number): number {
  if (fieldTokens.length === 0) return 0;
  const match = tokenMatchScore(queryTok, fieldTokens);
  if (match === 0) return 0;
  // Mild BM25-style length saturation
  const lenNorm = 1 / (0.65 + 0.35 * Math.min(fieldTokens.length / 18, 3.0));
  return match * weight * lenNorm;
}

function scoreDocs(
  docs: StaticSearchDoc[],
  queryFolded: string,
  queryTokens: string[],
): SearchHit[] {
  const byTarget = new Map<string, SearchHit>();

  for (const doc of docs) {
    const titleFolded = foldDiacritics(doc.title);
    const termsFolded = foldDiacritics(doc.search_terms);
    const excerptFolded = foldDiacritics(doc.excerpt);

    const titleTokens = tokenize(titleFolded);
    const termsTokens = tokenize(termsFolded);
    const excerptTokens = tokenize(excerptFolded);

    let score = 0;
    let matchedCount = 0;

    for (const qt of queryTokens) {
      const sTitle = scoreField(qt, titleTokens, 4.0);
      const sTerms = scoreField(qt, termsTokens, 3.2);
      const sExcerpt = scoreField(qt, excerptTokens, 1.6);
      const tokenTotal = sTitle + sTerms + sExcerpt;
      if (tokenTotal > 0) {
        matchedCount += 1;
        score += tokenTotal;
      }
    }

    if (matchedCount === 0) continue;

    // Coverage bonus rewards hits matching more of the visitor's query terms
    score += (matchedCount / queryTokens.length) * 2.0;

    // Exact folded phrase bonus
    if (queryFolded.length >= 3) {
      if (
        titleFolded.includes(queryFolded) ||
        termsFolded.includes(queryFolded) ||
        excerptFolded.includes(queryFolded)
      ) {
        score += 3.5;
      }
    }

    if (doc.kind === 'knowledge') {
      score *= 1.15;
    }

    const key = `${doc.stop_id}::${doc.node_id}::${doc.cue_id ?? ''}`;
    const existing = byTarget.get(key);
    if (!existing || score > existing.score) {
      byTarget.set(key, {
        stop_id: doc.stop_id,
        node_id: doc.node_id,
        cue_id: doc.cue_id ?? null,
        timestamp_ms: doc.timestamp_ms,
        kind: doc.kind,
        title: doc.title,
        excerpt: doc.excerpt,
        citations: doc.citations,
        score: Number(score.toFixed(4)),
      });
    }
  }

  return Array.from(byTarget.values()).sort((a, b) => b.score - a.score);
}

/** Run instant client-side diacritic-folded BM25-like search over the exported static index. */
export function searchStaticIndex(
  index: StaticSearchIndex,
  query: string,
  lang: Lang,
  limit = 6,
): SearchResponse {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const trimmed = query.trim();
  const queryFolded = foldDiacritics(trimmed);
  const queryTokens = tokenize(trimmed);

  if (!trimmed || queryTokens.length === 0) {
    return { mode: 'client_bm25', query_ms: 0, results: [] };
  }

  const langDocs = index.docs.filter((d) => d.lang === lang);
  let ranked = scoreDocs(langDocs, queryFolded, queryTokens);
  if (ranked.length === 0) {
    ranked = scoreDocs(index.docs, queryFolded, queryTokens);
  }

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    mode: 'client_bm25',
    query_ms: Number((end - start).toFixed(2)),
    results: ranked.slice(0, Math.max(1, limit)),
  };
}
