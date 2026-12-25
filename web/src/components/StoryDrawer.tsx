import { useEffect, useRef, useState } from 'preact/hooks';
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
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{
    startY: number;
    startTime: number;
    pointerId: number | null;
    fromHandle: boolean;
  } | null>(null);
  const scrollTouchRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    engaged: boolean;
  } | null>(null);
  const scrollElRef = useRef<HTMLDivElement | null>(null);
  const timingMap = new Map(timings.cues.map((c) => [c.id, c]));

  useEffect(() => {
    if (!open) {
      setIsDragging(false);
      setDragY(0);
      dragRef.current = null;
      scrollTouchRef.current = null;
    }
  }, [open]);

  const computeVisualOffset = (dy: number): number => {
    if (dy >= 0) return dy;
    const isNarrow = typeof window !== 'undefined' && window.innerWidth < 960;
    if (isNarrow && sheetSnap === 'story') {
      return Math.max(-56, dy * 0.32);
    }
    return Math.max(-18, dy * 0.12);
  };

  const finishDrag = (dy: number, startTime: number, allowTapToggle: boolean) => {
    const dt = Math.max(1, performance.now() - startTime);
    const vy = dy / dt;
    const isNarrow = typeof window !== 'undefined' && window.innerWidth < 960;

    setIsDragging(false);
    setDragY(0);

    if (Math.abs(dy) < 8) {
      if (allowTapToggle && isNarrow) {
        onCycleSnap();
      }
      return;
    }

    if (isNarrow && sheetSnap === 'full' && dy > 60 && dy <= 165 && vy < 0.55) {
      onSetSnap('story');
    } else if (dy > 90 || (dy > 38 && vy > 0.45)) {
      onClose();
    } else if (isNarrow && dy < -50) {
      onSetSnap('full');
    }
  };

  const onDragZonePointerDown = (e: PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.drawer-close-btn')) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    dragRef.current = {
      startY: e.clientY,
      startTime: performance.now(),
      pointerId: e.pointerId,
      fromHandle: Boolean(target.closest('.sheet-handle')),
    };
    setIsDragging(true);
    setDragY(0);
  };

  const onDragZonePointerMove = (e: PointerEvent) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dy = e.clientY - dragRef.current.startY;
    setDragY(computeVisualOffset(dy));
  };

  const onDragZonePointerUp = (e: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    const dy = e.clientY - drag.startY;
    finishDrag(dy, drag.startTime, drag.fromHandle);
  };

  const onDragZonePointerCancel = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setIsDragging(false);
    setDragY(0);
  };

  const onScrollTouchStart = (e: TouchEvent) => {
    const el = scrollElRef.current;
    if (!el || el.scrollTop > 0 || e.touches.length !== 1) {
      scrollTouchRef.current = null;
      return;
    }
    const t = e.touches[0];
    scrollTouchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: performance.now(),
      engaged: false,
    };
  };

  const onScrollTouchMove = (e: TouchEvent) => {
    const st = scrollTouchRef.current;
    const el = scrollElRef.current;
    if (!st || !el || e.touches.length !== 1) return;

    const t = e.touches[0];
    const dy = t.clientY - st.startY;
    const dx = t.clientX - st.startX;

    if (!st.engaged) {
      if (dy < 0 || el.scrollTop > 0) {
        scrollTouchRef.current = null;
        return;
      }
      if (dy > 10 && Math.abs(dy) > Math.abs(dx)) {
        st.engaged = true;
        setIsDragging(true);
      } else {
        return;
      }
    }

    if (e.cancelable) e.preventDefault();
    setDragY(computeVisualOffset(Math.max(0, dy)));
  };

  const onScrollTouchEnd = (e: TouchEvent) => {
    const st = scrollTouchRef.current;
    scrollTouchRef.current = null;
    if (!st || !st.engaged) return;
    const t = e.changedTouches[0];
    const dy = t ? t.clientY - st.startY : dragY;
    finishDrag(Math.max(0, dy), st.startTime, false);
  };

  const onScrollTouchCancel = () => {
    if (!scrollTouchRef.current?.engaged) {
      scrollTouchRef.current = null;
      return;
    }
    scrollTouchRef.current = null;
    setIsDragging(false);
    setDragY(0);
  };

  const dragStyle =
    open && isDragging
      ? {
          transform: `translateY(${dragY}px)`,
          opacity: Math.max(0.55, 1 - Math.max(0, dragY) / 480),
        }
      : undefined;

  return (
    <aside
      class={`story-drawer snap-${sheetSnap} ${open ? '' : 'closed'} ${isDragging ? 'dragging' : ''}`}
      style={dragStyle}
      aria-hidden={!open}
      aria-label={lang === 'cs' ? 'Kronika a vyprávění' : 'Chronicle and transcript'}
    >
      <div
        class="drawer-drag-zone"
        onPointerDown={onDragZonePointerDown}
        onPointerMove={onDragZonePointerMove}
        onPointerUp={onDragZonePointerUp}
        onPointerCancel={onDragZonePointerCancel}
      >
        <button
          type="button"
          class="sheet-handle"
          aria-label={
            lang === 'cs'
              ? 'Táhnutím dolů skryjete Kroniku, klepnutím změníte výšku'
              : 'Pull down to hide Chronicle or tap to resize'
          }
        >
          <span class="sheet-handle-bar" />
        </button>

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
      </div>

      <div
        ref={scrollElRef}
        class="story-scroll"
        onTouchStart={onScrollTouchStart}
        onTouchMove={onScrollTouchMove}
        onTouchEnd={onScrollTouchEnd}
        onTouchCancel={onScrollTouchCancel}
      >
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
