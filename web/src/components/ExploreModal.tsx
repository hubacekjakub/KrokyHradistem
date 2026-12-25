import { useEffect, useState } from 'preact/hooks';
import { fetchEvents, searchGuide } from '../api/client';
import type { CityEventDto, Lang, SearchHit } from '../types/guide';

interface ExploreModalProps {
  lang: Lang;
  initialTab: 'search' | 'events';
  onJumpToHit: (hit: SearchHit) => void;
  onClose: () => void;
}

export function ExploreModal({ lang, initialTab, onJumpToHit, onClose }: ExploreModalProps) {
  const [tab, setTab] = useState<'search' | 'events'>(initialTab);
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [events, setEvents] = useState<CityEventDto[]>([]);
  const [category, setCategory] = useState('');
  const [loadingEvents, setLoadingEvents] = useState(false);

  useEffect(() => {
    if (tab !== 'events') return;
    let active = true;
    setLoadingEvents(true);
    fetchEvents(category || undefined)
      .then((list) => {
        if (active) setEvents(list);
      })
      .catch(() => {
        if (active) setEvents([]);
      })
      .finally(() => {
        if (active) setLoadingEvents(false);
      });
    return () => {
      active = false;
    };
  }, [tab, category]);

  const handleSearch = async (e: Event) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError(null);
    try {
      const resp = await searchGuide(trimmed, lang, 6);
      setHits(resp.results);
      setSearchMode(resp.mode);
    } catch {
      setSearchError(lang === 'cs' ? 'Vyhledávání se nezdařilo.' : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'cs' ? 'Hledat a události' : 'Search and events'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div class="modal-card">
        <div class="modal-header">
          <div>
            <h2 class="modal-title">
              {tab === 'search'
                ? lang === 'cs'
                  ? 'Zeptat se průvodce'
                  : 'Ask the Guide'
                : lang === 'cs'
                  ? 'Události v Uherském Hradišti'
                  : 'Events in Uherské Hradiště'}
            </h2>
            <p class="modal-sub">
              {tab === 'search'
                ? lang === 'cs'
                  ? 'Rychlé vyhledávání v češtině i bez diakritiky přímo v prohlížeči (např. „1257“, „pevnost“, „Reduta“)'
                  : 'Instant offline-ready Czech/English search jumping straight to the exact cue & era'
                : lang === 'cs'
                  ? 'Sezónní přehled města (statický kalendář aktualizovaný přes GitHub Actions)'
                  : 'Seasonal city calendar (static feed refreshed via GitHub Actions)'}
            </p>
          </div>
          <button
            type="button"
            class="modal-close"
            aria-label={lang === 'cs' ? 'Zavřít' : 'Close'}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div class="modal-body">
          <div class="tab-strip">
            <button
              type="button"
              class={`tab-btn ${tab === 'search' ? 'active' : ''}`}
              onClick={() => setTab('search')}
            >
              {lang === 'cs' ? 'Hledat v příběhu' : 'Search story'}
            </button>
            <button
              type="button"
              class={`tab-btn ${tab === 'events' ? 'active' : ''}`}
              onClick={() => setTab('events')}
            >
              {lang === 'cs' ? 'Události ve městě' : 'City events'}
            </button>
          </div>

          {tab === 'search' ? (
            <>
              <form class="search-form" onSubmit={handleSearch}>
                <input
                  type="search"
                  class="search-input"
                  value={query}
                  placeholder={
                    lang === 'cs'
                      ? 'Např. kdy bylo zalozeno hradiste...'
                      : 'e.g. baroque fortress 1720...'
                  }
                  onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
                />
                <button type="submit" class="search-submit" disabled={searching}>
                  {searching ? '...' : lang === 'cs' ? 'Najít' : 'Search'}
                </button>
              </form>

              {searchError && <p style={{ color: 'var(--uh-terracotta)', fontSize: '13px', margin: 0 }}>{searchError}</p>}
              {searchMode && (
                <p style={{ fontSize: '12px', color: 'var(--uh-muted)', margin: 0, fontFamily: 'var(--font-mono)' }}>
                  mode: {searchMode} · {hits.length} {lang === 'cs' ? 'výsledků' : 'result(s)'}
                </p>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {hits.map((hit, idx) => (
                  <button
                    key={`${hit.stop_id}-${hit.node_id}-${hit.cue_id ?? idx}`}
                    type="button"
                    class="result-card"
                    onClick={() => {
                      onJumpToHit(hit);
                      onClose();
                    }}
                  >
                    <div class="result-title">{hit.title}</div>
                    <p class="result-excerpt">{hit.excerpt}</p>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {[
                  ['', lang === 'cs' ? 'Vše' : 'All'],
                  ['festival', 'Festival'],
                  ['film', lang === 'cs' ? 'Film / LFŠ' : 'Film / LFŠ'],
                  ['wine', lang === 'cs' ? 'Víno' : 'Wine'],
                  ['lecture', lang === 'cs' ? 'Přednášky' : 'Lectures'],
                  ['exhibition', lang === 'cs' ? 'Výstavy' : 'Exhibitions'],
                  ['market', lang === 'cs' ? 'Trhy' : 'Markets'],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    class={`pill-btn ${category === val ? 'pill-btn-slate' : ''}`}
                    onClick={() => setCategory(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {loadingEvents ? (
                <p style={{ fontSize: '13px', color: 'var(--uh-muted)' }}>
                  {lang === 'cs' ? 'Načítám události…' : 'Loading events…'}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {events.map((ev) => (
                    <article key={`${ev.source_id}-${ev.external_uid}`} class="event-card">
                      <div class="result-title">{ev.title[lang]}</div>
                      <div class="event-meta">
                        <span>{ev.start_at.slice(0, 10)}</span>
                        <span>· {ev.venue}</span>
                        <span>· {ev.category}</span>
                      </div>
                      <p class="result-excerpt">{ev.description[lang]}</p>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
