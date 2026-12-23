import { useMemo, useRef, useState } from 'preact/hooks';
import { VisualStage } from './VisualStage';
import type { EraLayer, Hotspot, Lang, MapKeyframe } from '../types/guide';

interface MapStageProps {
  lang: Lang;
  brandTitle: string;
  eras: EraLayer[];
  eraPos: number; // Continuous 0..((eras.length - 1) * 100)
  onChangeEraPos: (pos: number) => void;
  stageMode: 'map' | 'visual';
  onSetStageMode: (mode: 'map' | 'visual') => void;
  promotedHotspot: Hotspot | null;
  activeKeyframe: MapKeyframe | null;
}

function interpolateYear(eras: EraLayer[], pos: number, lang: Lang): string {
  if (eras.length === 0) return '';
  const maxIdx = eras.length - 1;
  const p = Math.max(0, Math.min(maxIdx, pos / 100));
  const lo = Math.min(maxIdx - 1, Math.floor(p));
  const hi = Math.min(maxIdx, lo + 1);
  const frac = p - lo;
  const yr = Math.round(eras[lo].year + (eras[hi].year - eras[lo].year) * frac);
  if (yr >= 2015) return lang === 'cs' ? 'Dnes' : 'Today';
  return String(yr);
}

export function MapStage({
  lang,
  brandTitle,
  eras,
  eraPos,
  onChangeEraPos,
  stageMode,
  onSetStageMode,
  promotedHotspot,
  activeKeyframe,
}: MapStageProps) {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoomOffset, setZoomOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const maxPos = Math.max(0, (eras.length - 1) * 100);
  const nearestIdx = Math.round(Math.max(0, Math.min(maxPos, eraPos)) / 100);
  const activeLabel = eras[nearestIdx]?.label[lang] ?? '';
  const readout = interpolateYear(eras, eraPos, lang);

  const baseCamera = activeKeyframe?.camera ?? { x: 500, y: 500, zoom: 1.0 };
  const effectiveZoom = Math.max(0.85, Math.min(3.2, baseCamera.zoom + zoomOffset));

  const transformStyle = useMemo(() => {
    const camShiftX = (500 - baseCamera.x) * 0.35 + pan.x;
    const camShiftY = (500 - baseCamera.y) * 0.35 + pan.y;
    return `translate(${camShiftX}px, ${camShiftY}px) scale(${effectiveZoom})`;
  }, [baseCamera.x, baseCamera.y, effectiveZoom, pan.x, pan.y]);

  const onPointerDown = (e: PointerEvent) => {
    if (stageMode !== 'map' || (e.target as HTMLElement).closest('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(true);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const onPointerUp = () => {
    setDragging(false);
    dragRef.current = null;
  };

  const onWheel = (e: WheelEvent) => {
    if (stageMode !== 'map') return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.16 : -0.16;
    setZoomOffset((z) => Math.max(-0.35, Math.min(2.1, z + delta)));
  };

  return (
    <section
      class="living-stage"
      aria-label={lang === 'cs' ? 'Scéna — historické mapy a 3D modely' : 'Living stage — historical maps and 3D models'}
    >
      {/* Minimal Top Bar: ONLY brand/era badge + Map/Visual switcher */}
      <div class="stage-top-bar">
        <div class="brand-badge">
          <span class="brand-dot" aria-hidden="true" />
          <span class="brand-title">{brandTitle}</span>
          <span class="era-badge">{readout}</span>
        </div>

        <div class="stage-switcher" role="tablist" aria-label={lang === 'cs' ? 'Přepínač scény' : 'Stage mode'}>
          <button
            type="button"
            role="tab"
            aria-selected={stageMode === 'map'}
            class={`stage-switch-btn ${stageMode === 'map' ? 'active-map' : ''}`}
            onClick={() => onSetStageMode('map')}
          >
            {lang === 'cs' ? 'Mapa vrstev' : 'Time Map'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stageMode === 'visual'}
            disabled={!promotedHotspot}
            class={`stage-switch-btn ${stageMode === 'visual' ? 'active-visual' : ''}`}
            onClick={() => onSetStageMode('visual')}
          >
            {lang === 'cs' ? '3D & Srovnání' : '3D & Compare'}
          </button>
        </div>
      </div>

      {stageMode === 'visual' && promotedHotspot ? (
        <VisualStage
          lang={lang}
          hotspot={promotedHotspot}
          onBackToMap={() => onSetStageMode('map')}
        />
      ) : (
        <>
          <div
            class="map-viewport"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
          >
            <div class={`map-canvas ${dragging ? 'dragging' : ''}`} style={{ transform: transformStyle }}>
              {eras.map((era, idx) => {
                const opacity = Math.max(0, 1 - Math.abs(eraPos / 100 - idx));
                return (
                  <img
                    key={era.id}
                    src={`/assets/${era.layer_asset}`}
                    alt={era.label[lang]}
                    class="map-layer-img"
                    style={{ opacity }}
                    draggable={false}
                  />
                );
              })}
            </div>
          </div>

          <div class="map-zoom-controls" aria-label={lang === 'cs' ? 'Ovládání přiblížení' : 'Zoom controls'}>
            <button
              type="button"
              class="zoom-btn"
              aria-label={lang === 'cs' ? 'Přiblížit' : 'Zoom in'}
              onClick={() => setZoomOffset((z) => Math.min(2.1, z + 0.28))}
            >
              +
            </button>
            <button
              type="button"
              class="zoom-btn"
              aria-label={lang === 'cs' ? 'Oddálit' : 'Zoom out'}
              onClick={() => setZoomOffset((z) => Math.max(-0.35, z - 0.28))}
            >
              −
            </button>
            <button
              type="button"
              class="zoom-btn"
              title={lang === 'cs' ? 'Obnovit pohled' : 'Reset view'}
              aria-label={lang === 'cs' ? 'Obnovit pohled' : 'Reset view'}
              onClick={() => {
                setPan({ x: 0, y: 0 });
                setZoomOffset(0);
              }}
            >
              ⌂
            </button>
          </div>

          <div class="era-ruler-wrap">
            <div class="era-ruler">
              <div class="era-ruler-head">
                <span>{activeLabel}</span>
                <strong>{readout}</strong>
              </div>
              <input
                type="range"
                class="era-range"
                min={0}
                max={maxPos}
                step={1}
                value={eraPos}
                aria-label={lang === 'cs' ? 'Plynulý posuvník časových vrstev' : 'Continuous era layer slider'}
                onInput={(e) => onChangeEraPos(Number((e.currentTarget as HTMLInputElement).value))}
              />
              <div class="era-ticks">
                {eras.map((era, idx) => (
                  <button
                    key={era.id}
                    type="button"
                    class={`era-tick ${idx === nearestIdx ? 'active' : ''}`}
                    onClick={() => onChangeEraPos(idx * 100)}
                  >
                    {era.year >= 2015 ? (lang === 'cs' ? 'Dnes' : 'Today') : era.year}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
