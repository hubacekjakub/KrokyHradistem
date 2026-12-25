import { useState } from 'preact/hooks';
import { assetUrl } from '../api/client';
import { formatTimeMs } from '../engine/timeline';
import type { Hotspot, Lang, NodeTimings, StopGraph, StoryNode } from '../types/guide';

interface StoryDrawerProps {
  lang: Lang;
  stop: StopGraph;
  node: StoryNode;
  timings: NodeTimings;
  activeCueId: string | null;
  selectedHotspotId: string | null;
  sheetSnap: 'peek' | 'story' | 'full';
  onCycleSnap: () => void;
  onSeekCue: (cueId: string) => void;
  onPromoteHotspot: (hs: Hotspot) => void;
  onChooseBranch: (targetNodeId: string) => void;
  onReturnToEntry: () => void;
  onOpenSearch: () => void;
  onOpenEvents: () => void;
  onOpenCompare: () => void;
  onToggleLang: () => void;
}

function getBeatThumb(hs: Hotspot): string | null {
  if (hs.kind === 'model_3d') return assetUrl(hs.thumb_asset ?? hs.poster_asset);
  if (hs.kind === 'then_now') return assetUrl(hs.thumb_asset ?? hs.before_asset);
  if (hs.kind === 'cutaway') return assetUrl(hs.thumb_asset ?? hs.svg_asset);
  return null;
}

export function StoryDrawer({
  lang,
  stop,
  node,
  timings,
  activeCueId,
  selectedHotspotId,
  sheetSnap,
  onCycleSnap,
  onSeekCue,
  onPromoteHotspot,
  onChooseBranch,
  onReturnToEntry,
  onOpenSearch,
  onOpenEvents,
  onOpenCompare,
  onToggleLang,
}: StoryDrawerProps) {
  const [showCitations, setShowCitations] = useState(false);
  const timingMap = new Map(timings.cues.map((c) => [c.id, c]));

  return (
    <aside
      class={`story-drawer snap-${sheetSnap}`}
      aria-label={lang === 'cs' ? 'Kronika a vyprávění' : 'Chronicle and transcript'}
    >
      <button
        type="button"
        class="sheet-handle"
        aria-label={lang === 'cs' ? 'Změnit výšku panelu' : 'Resize story drawer'}
        onClick={onCycleSnap}
      >
        <span class="sheet-handle-bar" />
      </button>

      <div class="story-scroll">
        {/* Single calm utility bar inside the Chronicle panel */}
        <div class="kronika-utility-bar">
          <div class="utility-group">
            <button type="button" class="utility-btn" onClick={onOpenSearch}>
              {lang === 'cs' ? 'Hledat' : 'Search'}
            </button>
            <button type="button" class="utility-btn" onClick={onOpenEvents}>
              {lang === 'cs' ? 'Události' : 'Events'}
            </button>
            <button type="button" class="utility-btn" onClick={onOpenCompare}>
              {lang === 'cs' ? 'Srovnání dat' : 'Compare'}
            </button>
          </div>
          <button
            type="button"
            class="lang-pill"
            aria-label={lang === 'cs' ? 'Switch to English' : 'Přepnout do češtiny'}
            onClick={onToggleLang}
          >
            {lang === 'cs' ? 'CZ / en' : 'cs / EN'}
          </button>
        </div>

        <div>
          <p class="kicker">
            {lang === 'cs' ? 'Zastávka 1 · Historické centrum' : 'Stop 1 · Historic City Center'}
          </p>
          <h1 class="stop-title">{stop.title[lang]}</h1>
          <p class="node-subtitle">{node.title[lang]}</p>
        </div>

        {/* Hairline editorial reading stream */}
        <div class="cue-list" role="list">
          {node.cues.map((cue) => {
            const isActive = cue.id === activeCueId;
            const timing = timingMap.get(cue.id);
            return (
              <button
                key={cue.id}
                type="button"
                role="listitem"
                class={`cue-item ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'step' : undefined}
                onClick={() => onSeekCue(cue.id)}
              >
                <span class="cue-meta">
                  {timing ? formatTimeMs(timing.start_ms) : '00:00'}
                  {isActive ? (lang === 'cs' ? ' · Právě čte' : ' · Active') : ''}
                </span>
                {cue.text[lang]}
              </button>
            );
          })}
        </div>

        {/* Inline Archival Beat Cards — promote straight to left stage */}
        {node.hotspots.length > 0 && (
          <div class="beat-card-grid">
            {node.hotspots.map((hs) => {
              const thumb = getBeatThumb(hs);
              const isSelected = hs.id === selectedHotspotId;
              return (
                <button
                  key={hs.id}
                  type="button"
                  class={`beat-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => onPromoteHotspot(hs)}
                >
                  {thumb ? (
                    <img src={thumb} alt="" class="beat-thumb" loading="lazy" decoding="async" />
                  ) : (
                    <span class="beat-thumb" aria-hidden="true">ⓘ</span>
                  )}
                  <span class="beat-card-body">
                    <span class="beat-card-title">{hs.label[lang]}</span>
                    <span class="beat-card-meta" style={{ display: 'block' }}>
                      {hs.kind === 'model_3d'
                        ? lang === 'cs'
                          ? '◇ 3D model · Otevřít na scéně →'
                          : '◇ 3D Model · Show on stage →'
                        : hs.kind === 'then_now'
                          ? lang === 'cs'
                            ? '◧ Srovnání · Otevřít na scéně →'
                            : '◧ Comparison · Show on stage →'
                          : lang === 'cs'
                            ? 'ⓘ Poznámka · Otevřít na scéně →'
                            : 'ⓘ Detail note · Show on stage →'}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div class="branch-section">
          <h2 class="branch-heading">
            {lang === 'cs' ? 'Kam pokračovat dál?' : 'Where to next?'}
          </h2>
          {node.choices.length > 0 ? (
            node.choices.map((ch) => (
              <button
                key={ch.id}
                type="button"
                class="branch-btn"
                onClick={() => onChooseBranch(ch.target_node_id)}
              >
                <span>{ch.label[lang]}</span>
                <span class="branch-arrow" aria-hidden="true">→</span>
              </button>
            ))
          ) : (
            <button type="button" class="branch-btn" onClick={onReturnToEntry}>
              <span>
                {lang === 'cs'
                  ? 'Zpět na začátek (Linckův plán 1716)'
                  : 'Return to start (Linck Plan 1716)'}
              </span>
              <span class="branch-arrow" aria-hidden="true">↺</span>
            </button>
          )}
        </div>

        <div class="citations-box">
          <button
            type="button"
            class="citations-toggle"
            aria-expanded={showCitations}
            onClick={() => setShowCitations((v) => !v)}
          >
            {showCitations
              ? lang === 'cs'
                ? 'Skrýt zdroje a licence ▲'
                : 'Hide sources & licenses ▲'
              : lang === 'cs'
                ? `Zdroje a licence (${stop.citations.length}) ▼`
                : `Sources & licenses (${stop.citations.length}) ▼`}
          </button>
          {showCitations && (
            <ul class="citations-list">
              {stop.citations.map((cit) => (
                <li key={cit.id}>
                  <strong>{cit.title}</strong> — {cit.publisher}
                  {cit.year ? ` (${cit.year})` : ''} · {cit.license}
                  {cit.url && (
                    <>
                      {' '}
                      <a href={cit.url} target="_blank" rel="noreferrer">
                        {lang === 'cs' ? 'Odkaz' : 'Link'}
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}
