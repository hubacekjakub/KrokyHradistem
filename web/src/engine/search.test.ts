import { describe, expect, it } from 'vitest';
import searchEval from '../../../content/search_eval.json';
import {
  foldDiacritics,
  searchStaticIndex,
  tokenize,
  type StaticSearchIndex,
} from './search';
import type { Lang } from '../types/guide';

const indexModules = import.meta.glob('../../public/data/search_index.json', {
  eager: true,
}) as Record<string, { default?: StaticSearchIndex } | StaticSearchIndex>;

function loadExportedIndex(): StaticSearchIndex | null {
  const entry = Object.values(indexModules)[0];
  if (!entry) return null;
  return 'default' in entry && entry.default ? entry.default : (entry as StaticSearchIndex);
}

describe('client BM25 search', () => {
  it('folds Czech diacritics accurately', () => {
    expect(foldDiacritics('Uherské Hradiště — Mařatice')).toBe('uherske hradiste — maratice');
    expect(foldDiacritics('Barokní pevnost & Baťův kanál')).toBe('barokni pevnost & batuv kanal');
    expect(tokenize('Kdy bylo založeno Hradiště?')).toEqual([
      'kdy',
      'bylo',
      'zalozeno',
      'hradiste',
    ]);
  });

  it('matches Czech inflections and accent-free queries', () => {
    const mini: StaticSearchIndex = {
      schema_version: 1,
      docs: [
        {
          kind: 'cue',
          stop_id: 'city-center',
          node_id: 'intro',
          cue_id: 'c1',
          lang: 'cs',
          timestamp_ms: 0,
          title: 'Centrum města — Barokní pevnost',
          search_terms: 'pevnost bastiony vodní příkopy 1720',
          excerpt: 'Vojenské opevnění kolem roku 1720 obepínalo ostrov na řece Moravě.',
          citations: [],
        },
        {
          kind: 'cue',
          stop_id: 'city-center',
          node_id: 'living-square',
          cue_id: 'c2',
          lang: 'cs',
          timestamp_ms: 9000,
          title: 'Centrum města — Živé náměstí',
          search_terms: 'slavnosti vína filmová škola LFŠ',
          excerpt: 'Masarykovo náměstí hostí Letní filmovou školu i Slovácké slavnosti vína.',
          citations: [],
        },
      ],
    };

    const hit = searchStaticIndex(mini, 'vodni prikop opevneni', 'cs', 3);
    expect(hit.mode).toBe('client_bm25');
    expect(hit.results[0]?.node_id).toBe('intro');
    expect(hit.results[0]?.cue_id).toBe('c1');
  });

  it('achieves >= 0.85 Recall@3 on content/search_eval.json', () => {
    const index = loadExportedIndex();
    if (!index) {
      const isCi = Boolean(
        (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
          ?.CI,
      );
      if (isCi) {
        throw new Error(
          'Missing web/public/data/search_index.json — run guide-validate --export-static web/public first',
        );
      }
      return;
    }

    let hits = 0;
    const misses: string[] = [];

    for (const tc of searchEval.cases) {
      const resp = searchStaticIndex(index, tc.query, tc.lang as Lang, 3);
      const matched = resp.results.some(
        (r) =>
          r.stop_id === tc.expected_stop_id &&
          r.node_id === tc.expected_node_id &&
          r.cue_id === tc.expected_cue_id,
      );
      if (matched) {
        hits += 1;
      } else {
        misses.push(
          `${tc.id} (${tc.query}) -> got ${resp.results.map((r) => `${r.node_id}/${r.cue_id}`).join(', ')}`,
        );
      }
    }

    const recall = hits / searchEval.cases.length;
    expect(
      recall,
      `Recall@3 was ${(recall * 100).toFixed(1)}% (${hits}/${searchEval.cases.length}). Misses:\n${misses.join('\n')}`,
    ).toBeGreaterThanOrEqual(0.85);
  });
});
