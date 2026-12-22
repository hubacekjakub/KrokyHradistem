import { useMemo, useRef, useState } from 'preact/hooks';
import type { EraLayer, Hotspot, Lang, MapKeyframe, StopSummary } from '../types/guide';

interface MapStageProps {
  lang: Lang;
  brandTitle: string;
  eras: EraLayer[];
  activeEraId: string;
  onSelectEra: (eraId: string) => void;
  stops: StopSummary[];
  activeStopId: string;
  activeKeyframe: MapKeyframe | null;
  onToggleLang: () => void;
  onOpenSearch: () => void;
  onOpenEvents: () => void;
  onOpenHotspot: (hs: Hotspot) => void;
  featured3dHotspot?: Hotspot | null;
}

export function MapStage({
  lang,
  brandTitle,
  eras,
  activeEraId,
  onSelectEra,
  stops,
  activeStopId,
  activeKeyframe,
  onToggleLang,
  onOpenSearch,
  onOpenEvents,
  onOpenHotspot,
  featured3dHotspot,
}: MapStageProps) {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoomOffset, setZoomOffset] = useState(0);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const activeEraIdx = Math.max(
    0,
    eras.findIndex((e) => e.id === activeEraId),
  );
  const activeEra = eras[activeEraIdx] ?? eras[0];

  const baseCamera = activeKeyframe?.camera ?? { x: 500, y: 500, zoom: 1.05 };
  const effectiveZoom = Math.max(0.85, Math.min(2.2, baseCamera.zoom + zoomOffset));

  const transformStyle = useMemo(() => {
    const camShiftX = (500 - baseCamera.x) * 0.45 + pan.x;
    const camShiftY = (500 - baseCamera.y) * 0.45 + pan.y;
    return `translate(${camShiftX}px, ${camShiftY}px) scale(${effectiveZoom})`;
  }, [baseCamera.x, baseCamera.y, effectiveZoom, pan.x, pan.y]);

  const onPointerDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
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
    dragRef.current = null;
  };

  return (
    <section class="map-stage" aria-label={lang === 'cs' ? 'Historická mapa města' : 'Historical town map'}>
      <div class="map-top-bar">
        <div class="brand-card">
          <div class="brand-row">
            <span class="brand-dot" aria-hidden="true" />
            <span class="brand-title">{brandTitle}</span>
            {activeEra && (
              <span class="era-badge">{activeEra.year === 2026 ? (lang === 'cs' ? 'Dnes' : 'Today') : `~${activeEra.year}`}</span>
            )}
          </div>
          {activeEra && <p class="brand-sub">{activeEra.label[lang]}</p>}
        </div>

        <div class="top-actions">
          {featured3dHotspot && (
            <button
              type="button"
              class="pill-btn pill-btn-slate"
              onClick={() => onOpenHotspot(featured3dHotspot)}
            >
              <span aria-hidden="true">◇</span>
              <span>{lang === 'cs' ? '3D model ~1720' : '3D Model ~1720'}</span>
            </button>
          )}
          <button type="button" class="pill-btn" onClick={onOpenSearch}>
            {lang === 'cs' ? 'Hledat' : 'Search'}
          </button>
          <button type="button" class="pill-btn" onClick={onOpenEvents}>
            {lang === 'cs' ? 'Události' : 'Events'}
          </button>
          <button
            type="button"
            class="pill-btn"
            aria-label={lang === 'cs' ? 'Switch to English' : 'Přepnout do češtiny'}
            onClick={onToggleLang}
          >
            {lang === 'cs' ? 'EN' : 'CZ'}
          </button>
        </div>
      </div>

      <div
        class="map-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div class="map-canvas" style={{ transform: transformStyle }}>
          {eras.map((era) => (
            <img
              key={era.id}
              src={`/assets/${era.layer_asset}`}
              alt={era.label[lang]}
              class="map-layer-img"
              style={{ opacity: era.id === activeEra?.id ? 1 : 0 }}
              draggable={false}
            />
          ))}

          {stops.map((stop) => (
            <button
              key={stop.id}
              type="button"
              class="stop-pin"
              style={{
                left: `${stop.map_anchor.x / 10}%`,
                top: `${stop.map_anchor.y / 10}%`,
              }}
              aria-current={stop.id === activeStopId ? 'location' : undefined}
              onClick={() => {
                setPan({ x: 0, y: 0 });
                setZoomOffset(0);
              }}
            >
              <span class="stop-pin-dot" />
              <span class="stop-pin-label">
                {stop.order} · {lang === 'cs' ? 'Centrum' : 'Center'}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div class="map-zoom-controls" aria-label={lang === 'cs' ? 'Ovládání přiblížení' : 'Zoom controls'}>
        <button
          type="button"
          class="zoom-btn"
          aria-label={lang === 'cs' ? 'Přiblížit' : 'Zoom in'}
          onClick={() => setZoomOffset((z) => Math.min(0.9, z + 0.2))}
        >
          +
        </button>
        <button
          type="button"
          class="zoom-btn"
          aria-label={lang === 'cs' ? 'Oddálit' : 'Zoom out'}
          onClick={() => setZoomOffset((z) => Math.max(-0.35, z - 0.2))}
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

      <div class="era-scrubber-wrap">
        <div class="era-scrubber">
          <div class="era-scrubber-head">
            <span>{lang === 'cs' ? 'Časová vrstva mapy' : 'Map time layer'}</span>
            <strong>
              {activeEra?.year === 2026 ? (lang === 'cs' ? 'Dnes' : 'Today') : activeEra ? `~${activeEra.year}` : ''}
            </strong>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, eras.length - 1)}
            step={1}
            value={activeEraIdx}
            aria-label={lang === 'cs' ? 'Posuvník časových vrstev' : 'Era layer slider'}
            onInput={(e) => {
              const idx = Number((e.currentTarget as HTMLInputElement).value);
              const nextEra = eras[idx];
              if (nextEra) onSelectEra(nextEra.id);
            }}
          />
          <div class="era-ticks">
            {eras.map((era, idx) => (
              <button
                key={era.id}
                type="button"
                class={`era-tick ${idx === activeEraIdx ? 'active' : ''}`}
                onClick={() => onSelectEra(era.id)}
              >
                {era.year === 2026 ? (lang === 'cs' ? 'Dnes' : 'Today') : era.year === 1720 ? '~1720' : era.year}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
