import { useMemo, useRef, useState } from 'preact/hooks';
import { assetUrl } from '../api/client';
import { VisualStage } from './VisualStage';
import type { EraLayer, Hotspot, Lang, MapKeyframe, MapLandmark } from '../types/guide';

interface MapStageProps {
  lang: Lang;
  brandTitle: string;
  eras: EraLayer[];
  landmarks: MapLandmark[];
  hotspots: Hotspot[];
  eraPos: number; // Continuous 0..((eras.length - 1) * 100)
  onChangeEraPos: (pos: number) => void;
  stageMode: 'map' | 'visual';
  onSetStageMode: (mode: 'map' | 'visual') => void;
  promotedHotspot: Hotspot | null;
  onSelectHotspot: (hs: Hotspot) => void;
  activeKeyframe: MapKeyframe | null;
  onSelectLandmark: (lm: MapLandmark) => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onOpenSearch: () => void;
  onOpenEvents: () => void;
  onOpenCompare: () => void;
  onToggleLang: () => void;
}

interface LayerState {
  visible: boolean;
  opacity: number; // 0..1
}

function eraShortLabel(era: EraLayer, lang: Lang): string {
  if (era.id === 'era_today_ztm') return 'ZTM10';
  if (era.id === 'era_today') return lang === 'cs' ? 'Ortofoto' : 'Ortho';
  if (era.year >= 2015) return lang === 'cs' ? 'Dnes' : 'Today';
  return String(era.year);
}

function interpolateYear(eras: EraLayer[], pos: number, lang: Lang): string {
  if (eras.length === 0) return '';
  const maxIdx = eras.length - 1;
  const p = Math.max(0, Math.min(maxIdx, pos / 100));
  const lo = Math.min(maxIdx - 1, Math.floor(p));
  const hi = Math.min(maxIdx, lo + 1);
  const frac = p - lo;
  if (eras[lo].year >= 2015 || (eras[hi].year >= 2015 && frac >= 0.5)) {
    return eraShortLabel(eras[Math.round(p)], lang);
  }
  const yr = Math.round(eras[lo].year + (eras[hi].year - eras[lo].year) * frac);
  return String(yr);
}

export function MapStage({
  lang,
  brandTitle,
  eras,
  landmarks,
  hotspots,
  eraPos,
  onChangeEraPos,
  stageMode,
  onSetStageMode,
  promotedHotspot,
  onSelectHotspot,
  activeKeyframe,
  onSelectLandmark,
  drawerOpen,
  onToggleDrawer,
  onOpenSearch,
  onOpenEvents,
  onOpenCompare,
  onToggleLang,
}: MapStageProps) {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoomOffset, setZoomOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customLayers, setCustomLayers] = useState<Record<string, LayerState>>({});
  const [showLandmarks, setShowLandmarks] = useState(true);
  const [activeLandmark, setActiveLandmark] = useState<MapLandmark | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const maxPos = Math.max(0, (eras.length - 1) * 100);
  const nearestIdx = Math.round(Math.max(0, Math.min(maxPos, eraPos)) / 100);
  const activeLabel = eras[nearestIdx]?.label[lang] ?? '';
  const readout = customMode
    ? lang === 'cs'
      ? 'Vlastní mix'
      : 'Custom mix'
    : interpolateYear(eras, eraPos, lang);

  // Resolve each data layer's independent visibility & opacity
  const layerOpacityMap = useMemo(() => {
    const out: Record<string, number> = {};
    eras.forEach((era, idx) => {
      if (customMode) {
        const st = customLayers[era.id];
        out[era.id] = st ? (st.visible ? st.opacity : 0) : idx === nearestIdx ? 1 : 0;
      } else {
        out[era.id] = Math.max(0, 1 - Math.abs(eraPos / 100 - idx));
      }
    });
    return out;
  }, [customLayers, customMode, eraPos, eras, nearestIdx]);

  const enterCustomFromCurrent = () => {
    if (!customMode) {
      const seed: Record<string, LayerState> = {};
      eras.forEach((era, idx) => {
        const op = Math.max(0, 1 - Math.abs(eraPos / 100 - idx));
        seed[era.id] = { visible: op > 0.05, opacity: op > 0.05 ? Number(op.toFixed(2)) : 0.6 };
      });
      setCustomLayers(seed);
      setCustomMode(true);
    }
  };

  const toggleLayerVisible = (eraId: string) => {
    enterCustomFromCurrent();
    setCustomLayers((prev) => {
      const cur = prev[eraId] ?? { visible: false, opacity: 0.7 };
      return { ...prev, [eraId]: { ...cur, visible: !cur.visible } };
    });
  };

  const setLayerOpacity = (eraId: string, opacity: number) => {
    enterCustomFromCurrent();
    setCustomLayers((prev) => ({
      ...prev,
      [eraId]: { visible: opacity > 0.01, opacity },
    }));
  };

  const handleRulerChange = (pos: number) => {
    setCustomMode(false);
    onChangeEraPos(pos);
  };

  const baseCamera = activeKeyframe?.camera ?? { x: 500, y: 500, zoom: 1.0 };
  const effectiveZoom = Math.max(0.85, Math.min(3.2, baseCamera.zoom + zoomOffset));

  const transformStyle = useMemo(() => {
    const camShiftX = (500 - baseCamera.x) * 0.35 + pan.x;
    const camShiftY = (500 - baseCamera.y) * 0.35 + pan.y;
    return `translate(${camShiftX}px, ${camShiftY}px) scale(${effectiveZoom})`;
  }, [baseCamera.x, baseCamera.y, effectiveZoom, pan.x, pan.y]);

  const onPointerDown = (e: PointerEvent) => {
    if (stageMode !== 'map' || (e.target as HTMLElement).closest('button, .layers-popover')) return;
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

  const activeLayerCount =
    eras.filter((e) => (layerOpacityMap[e.id] ?? 0) > 0.02).length + (showLandmarks && landmarks.length > 0 ? 1 : 0);

  return (
    <section
      class="living-stage"
      aria-label={lang === 'cs' ? 'Scéna — historické mapy a 3D modely' : 'Living stage — historical maps and 3D models'}
    >
      <div class="stage-top-bar">
        <div class="brand-badge">
          <span class="brand-dot" aria-hidden="true" />
          <span class="brand-title">{brandTitle}</span>
          <span class="era-badge">{readout}</span>
        </div>

        <div class="stage-top-right">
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

          {stageMode === 'map' && (
            <button
              type="button"
              class={`pill-btn ${layersOpen ? 'pill-btn-slate' : ''}`}
              aria-expanded={layersOpen}
              onClick={() => setLayersOpen((v) => !v)}
            >
              <span aria-hidden="true">▤</span>
              <span class="btn-label-hide-sm">
                {lang === 'cs' ? 'Vrstvy' : 'Layers'} ({activeLayerCount})
              </span>
            </button>
          )}

          <div class="top-utility-group" role="toolbar" aria-label={lang === 'cs' ? 'Nástroje průvodce' : 'Guide tools'}>
            <button
              type="button"
              class="utility-pill"
              title={lang === 'cs' ? 'Hledat v příběhu' : 'Search story'}
              onClick={onOpenSearch}
            >
              <span aria-hidden="true">⌕</span>
              <span class="btn-label-hide-md">{lang === 'cs' ? 'Hledat' : 'Search'}</span>
            </button>
            <button
              type="button"
              class="utility-pill"
              title={lang === 'cs' ? 'Události ve městě' : 'City events'}
              onClick={onOpenEvents}
            >
              <span aria-hidden="true">◷</span>
              <span class="btn-label-hide-md">{lang === 'cs' ? 'Události' : 'Events'}</span>
            </button>
            <button
              type="button"
              class="utility-pill"
              title={lang === 'cs' ? 'Lightroom srovnání dat' : 'Lightroom data comparison'}
              onClick={onOpenCompare}
            >
              <span aria-hidden="true">◧</span>
              <span class="btn-label-hide-md">{lang === 'cs' ? 'Srovnání' : 'Compare'}</span>
            </button>
            <button
              type="button"
              class="utility-pill utility-lang"
              aria-label={lang === 'cs' ? 'Switch to English' : 'Přepnout do češtiny'}
              onClick={onToggleLang}
            >
              {lang === 'cs' ? 'CZ' : 'EN'}
            </button>
          </div>

          <button
            type="button"
            class={`drawer-toggle-btn ${drawerOpen ? 'open' : ''}`}
            aria-expanded={drawerOpen}
            title={lang === 'cs' ? 'Zobrazit nebo skrýt Kroniku (klávesa B)' : 'Toggle Chronicle drawer (B)'}
            onClick={onToggleDrawer}
          >
            <span aria-hidden="true">{drawerOpen ? '✕' : '▤'}</span>
            <span>{lang === 'cs' ? 'Kronika' : 'Chronicle'}</span>
          </button>
        </div>
      </div>

      {stageMode === 'visual' && promotedHotspot ? (
        <VisualStage
          lang={lang}
          hotspot={promotedHotspot}
          hotspots={hotspots}
          onSelectHotspot={onSelectHotspot}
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
                const opacity = layerOpacityMap[era.id] ?? 0;
                const isHero = era.id === 'era_1720';
                // Performance: only mount/fetch layers that are visible or preloaded hero layer
                if (opacity <= 0.01 && !isHero && !layersOpen) return null;
                return (
                  <img
                    key={era.id}
                    src={assetUrl(era.layer_asset)}
                    alt={era.label[lang]}
                    class="map-layer-img"
                    style={{ opacity }}
                    decoding={isHero ? 'sync' : 'async'}
                    fetchPriority={isHero ? 'high' : idx === nearestIdx ? 'auto' : 'low'}
                    draggable={false}
                  />
                );
              })}

              {/* Separate Interactive Data Layer: Linck 1716 Legend Landmarks */}
              {showLandmarks &&
                landmarks.map((lm) => {
                  const baseOpacity = layerOpacityMap[lm.era_id] ?? 0;
                  if (baseOpacity < 0.25 && !customMode) return null;
                  const isActive = activeLandmark?.id === lm.id;
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      class={`landmark-pin ${isActive ? 'active' : ''}`}
                      style={{ left: `${lm.x / 10}%`, top: `${lm.y / 10}%` }}
                      title={lm.label[lang]}
                      aria-label={lm.label[lang]}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveLandmark(lm);
                        onSelectLandmark(lm);
                      }}
                    >
                      {lm.number ?? '•'}
                    </button>
                  );
                })}
            </div>

            {/* Selected Landmark Callout Pill */}
            {activeLandmark && (
              <div class="landmark-tooltip" role="status">
                <div>
                  <strong>
                    {activeLandmark.number ? `${activeLandmark.number} · ` : ''}
                    {activeLandmark.label[lang]}
                  </strong>
                  <p>{activeLandmark.summary[lang]}</p>
                </div>
                <button
                  type="button"
                  class="zoom-btn"
                  style={{ width: '26px', height: '26px', fontSize: '12px' }}
                  aria-label={lang === 'cs' ? 'Zavřít popisek' : 'Close tooltip'}
                  onClick={() => setActiveLandmark(null)}
                >
                  ✕
                </button>
              </div>
            )}

            {/* Separate Data Layers Panel */}
            {layersOpen && (
              <div
                class="layers-popover"
                role="region"
                aria-label={lang === 'cs' ? 'Správce datových vrstev' : 'Data layers control'}
              >
                <div class="layers-head">
                  <strong>{lang === 'cs' ? 'Datové vrstvy' : 'Data layers'}</strong>
                  <button
                    type="button"
                    class="layers-reset"
                    onClick={() => {
                      setCustomMode(false);
                      setShowLandmarks(true);
                    }}
                  >
                    {lang === 'cs' ? 'Časová osa' : 'Follow era'}
                  </button>
                </div>

                <div class="layers-list">
                  {eras.map((era) => {
                    const op = layerOpacityMap[era.id] ?? 0;
                    const visible = op > 0.01;
                    return (
                      <div key={era.id} class="layer-row">
                        <div class="layer-row-top">
                          <label class="layer-check">
                            <input
                              type="checkbox"
                              checked={visible}
                              onChange={() => toggleLayerVisible(era.id)}
                            />
                            <span>
                              <span class="layer-year">{eraShortLabel(era, lang)}</span>{' '}
                              {era.label[lang]}
                            </span>
                          </label>
                          <span class="layer-pct">{Math.round(op * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(op * 100)}
                          aria-label={era.label[lang]}
                          onInput={(e) => setLayerOpacity(era.id, Number((e.currentTarget as HTMLInputElement).value) / 100)}
                        />
                      </div>
                    );
                  })}

                  {landmarks.length > 0 && (
                    <div class="layer-row layer-row-overlay">
                      <label class="layer-check">
                        <input
                          type="checkbox"
                          checked={showLandmarks}
                          onChange={(e) => setShowLandmarks((e.currentTarget as HTMLInputElement).checked)}
                        />
                        <span>
                          <span class="layer-year">1–9</span>{' '}
                          {lang === 'cs' ? 'Body legendy 1716 (interaktivní)' : '1716 legend pins (interactive)'}
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}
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
                <span>
                  {customMode
                    ? lang === 'cs'
                      ? 'Vlastní prolínání vrstev'
                      : 'Custom layer blend'
                    : activeLabel}
                </span>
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
                onInput={(e) => handleRulerChange(Number((e.currentTarget as HTMLInputElement).value))}
              />
              <div class="era-ticks">
                {eras.map((era, idx) => (
                  <button
                    key={era.id}
                    type="button"
                    class={`era-tick ${!customMode && idx === nearestIdx ? 'active' : ''}`}
                    onClick={() => handleRulerChange(idx * 100)}
                  >
                    {eraShortLabel(era, lang)}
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
