import { useRef, useState } from 'preact/hooks';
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
  open: boolean;
  sheetSnap: 'story' | 'full';
  onCycleSnap: () => void;
  onSetSnap: (snap: 'story' | 'full') => void;
  onClose: () => void;
  onSeekCue: (cueId: string) => void;
  onPromoteHotspot: (hs: Hotspot) => void;
  onChooseBranch: (targetNodeId: string) => void;
  onReturnToEntry: () => void;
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
  open,
  sheetSnap,
  onCycleSnap,
  onSetSnap,
  onClose,
  onSeekCue,
  onPromoteHotspot,
  onChooseBranch,
  onReturnToEntry,
}: StoryDrawerProps) {
  const [showCitations, setShowCitations] = useState(false);
  const dragStartY = useRef<number | null>(null);
  const didSwipe = useRef(false);
  const timingMap = new Map(timings.cues.map((c) => [c.id, c]));

  const onHandlePointerDown = (e: PointerEvent) => {
    dragStartY.current = e.clientY;
    didSwipe.current = false;
  };

  const onHandlePointerUp = (e: PointerEvent) => {
    if (dragStartY.current === null) return;
    const dy = e.clientY - dragStartY.current;
    dragStartY.current = null;
    if (dy > 55) {
      didSwipe.current = true;
      onClose();
    } else if (dy < -45) {
      didSwipe.current = true;
      onSetSnap('full');
    }
  };

  return (
    <aside
      class={`story-drawer snap-${sheetSnap} ${open ? '' : 'closed'}`}
      aria-hidden={!open}
      aria-label={lang === 'cs' ? 'Kronika a vyprávění' : 'Chronicle and transcript'}
    >
      <button
        type="button"
        class="sheet-handle"
        aria-label={lang === 'cs' ? 'Změnit výšku panelu nebo táhnutím dolů skrýt' : 'Resize sheet or swipe down to hide'}
        onPointerDown={onHandlePointerDown}
        onPointerUp={onHandlePointerUp}
        onPointerCancel={() => {
          dragStartY.current = null;
        }}
        onClick={() => {
          if (didSwipe.current) {
            didSwipe.current = false;
            return;
          }
          onCycleSnap();
        }}
      >
        <span class="sheet-handle-bar" />
      </button>

      <div class="story-scroll">
        <div class="drawer-header">
          <p class="kicker">
            {lang === 'cs' ? 'Zastávka 1 · Historické centrum' : 'Stop 1 · Historic City Center'}
          </p>
          <button
            type="button"
            class="drawer-close-btn"
            aria-label={lang === 'cs' ? 'Skrýt panel Kroniky' : 'Hide Chronicle drawer'}
            onClick={onClose}
          >
            ✕ {lang === 'cs' ? 'Skrýt' : 'Hide'}
          </button>
        </div>

        <div>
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
