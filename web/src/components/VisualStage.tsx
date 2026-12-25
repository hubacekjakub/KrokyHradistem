import { Suspense, lazy } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { assetUrl } from '../api/client';
import type { Hotspot, Lang } from '../types/guide';

const GlbViewer = lazy(() =>
  import('./GlbViewer').then((m) => ({ default: m.GlbViewer })),
);

interface VisualStageProps {
  lang: Lang;
  hotspot: Hotspot;
  hotspots: Hotspot[];
  onSelectHotspot: (hs: Hotspot) => void;
  onBackToMap: () => void;
}

interface MapyPreset {
  id: string;
  label: { cs: string; en: string };
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
}

const MAPY_PRESETS: MapyPreset[] = [
  {
    id: 'square-reduta',
    label: { cs: 'Masarykovo nám. & Reduta', en: 'Masaryk Sq. & Reduta' },
    x: 17.4596,
    y: 49.0694,
    z: 18,
    pitch: 52,
    yaw: 22,
  },
  {
    id: 'marianske',
    label: { cs: 'Mariánské nám. & Klášter', en: 'Mariánské Sq. & Monastery' },
    x: 17.4608,
    y: 49.0706,
    z: 18,
    pitch: 50,
    yaw: -38,
  },
  {
    id: 'island-overview',
    label: { cs: 'Celý ostrov a Morava', en: 'Whole Island & Morava' },
    x: 17.4598,
    y: 49.0697,
    z: 16.5,
    pitch: 44,
    yaw: 12,
  },
];

function buildMapyEmbedUrl(lang: Lang, preset: MapyPreset): string {
  const locale = lang === 'cs' ? 'cs' : 'en';
  return `https://mapy.com/${locale}/letecka?m3d=1&x=${preset.x}&y=${preset.y}&z=${preset.z}&pitch=${preset.pitch}&yaw=${preset.yaw}&frame=1`;
}

export function VisualStage({
  lang,
  hotspot,
  hotspots,
  onSelectHotspot,
  onBackToMap,
}: VisualStageProps) {
  const [sliderPct, setSliderPct] = useState(50);
  const [loadEmbed, setLoadEmbed] = useState(true);
  const [mapyPresetId, setMapyPresetId] = useState(MAPY_PRESETS[0].id);

  // Reset embed visibility when switching hotspots
  useEffect(() => {
    setLoadEmbed(true);
  }, [hotspot.id]);

  const activeMapyPreset =
    MAPY_PRESETS.find((p) => p.id === mapyPresetId) ?? MAPY_PRESETS[0];

  return (
    <div class="visual-stage">
      <div class="matte-frame visual-frame-card">
        <div class="visual-frame-head">
          <div>
            <h2 class="visual-frame-title">{hotspot.label[lang]}</h2>
            {'attribution' in hotspot && (
              <p class="visual-frame-caption">
                {hotspot.attribution} · {hotspot.license}
              </p>
            )}
          </div>
          <button type="button" class="pill-btn" onClick={onBackToMap}>
            ← {lang === 'cs' ? 'Zpět na mapu' : 'Back to map'}
          </button>
        </div>

        {hotspots.length > 1 && (
          <div
            class="visual-switcher-strip"
            role="tablist"
            aria-label={lang === 'cs' ? 'Přepínač 3D modelů a srovnání' : '3D & comparison switcher'}
          >
            {hotspots.map((hs) => {
              const icon = hs.kind === 'model_3d' ? '◇' : hs.kind === 'then_now' ? '◧' : 'ⓘ';
              const isSelected = hs.id === hotspot.id;
              return (
                <button
                  key={hs.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  class={`visual-tab-btn ${isSelected ? 'active' : ''}`}
                  onClick={() => onSelectHotspot(hs)}
                >
                  <span aria-hidden="true">{icon}</span>
                  <span>{hs.label[lang]}</span>
                </button>
              );
            })}
          </div>
        )}

        {hotspot.kind === 'model_3d' && (
          <>
            {hotspot.provider === 'glb' && hotspot.glb_asset && loadEmbed ? (
              <Suspense
                fallback={
                  <img
                    src={assetUrl(hotspot.poster_asset)}
                    alt={hotspot.label[lang]}
                    class="sketchfab-frame"
                    style={{ objectFit: 'cover' }}
                  />
                }
              >
                <GlbViewer
                  src={assetUrl(hotspot.glb_asset)}
                  poster={assetUrl(hotspot.poster_asset)}
                  alt={hotspot.label[lang]}
                  lang={lang}
                />
              </Suspense>
            ) : hotspot.provider === 'mapy' && loadEmbed ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <iframe
                  key={`${lang}-${activeMapyPreset.id}`}
                  title={hotspot.label[lang]}
                  class="sketchfab-frame"
                  src={buildMapyEmbedUrl(lang, activeMapyPreset)}
                  allow="fullscreen; accelerometer; gyroscope"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {MAPY_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      class={`pill-btn ${activeMapyPreset.id === preset.id ? 'pill-btn-slate' : ''}`}
                      onClick={() => setMapyPresetId(preset.id)}
                    >
                      {preset.label[lang]}
                    </button>
                  ))}
                </div>
              </div>
            ) : hotspot.provider === 'sketchfab' && hotspot.embed_url && loadEmbed ? (
              <iframe
                title={hotspot.label[lang]}
                class="sketchfab-frame"
                src={hotspot.embed_url}
                allow="autoplay; fullscreen; xr-spatial-tracking"
                loading="lazy"
                sandbox="allow-scripts allow-same-origin allow-popups"
              />
            ) : (
              <img
                src={assetUrl(hotspot.poster_asset)}
                alt={hotspot.label[lang]}
                class="sketchfab-frame"
                style={{ objectFit: 'contain' }}
              />
            )}
            <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.55, color: 'var(--uh-ink)' }}>
              {hotspot.description[lang]}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
              <button type="button" class="pill-btn" onClick={() => setLoadEmbed((v) => !v)}>
                {loadEmbed
                  ? lang === 'cs'
                    ? 'Zobrazit náhradní plán / obrázek'
                    : 'Show fallback archival image'
                  : lang === 'cs'
                    ? 'Načíst interaktivní 3D'
                    : 'Load interactive 3D'}
              </button>
              {hotspot.source_url && (
                <a
                  href={hotspot.source_url}
                  target="_blank"
                  rel="noreferrer"
                  class="pill-btn pill-btn-slate"
                  style={{ textDecoration: 'none' }}
                >
                  {hotspot.provider === 'mapy'
                    ? lang === 'cs'
                      ? 'Otevřít na Mapy.com ↗'
                      : 'Open on Mapy.com ↗'
                    : hotspot.provider === 'glb'
                      ? lang === 'cs'
                        ? 'ČÚZK Geoportál ↗'
                        : 'ČÚZK Geoportal ↗'
                      : lang === 'cs'
                        ? 'Otevřít na Sketchfabu ↗'
                        : 'View on Sketchfab ↗'}
                </a>
              )}
            </div>
          </>
        )}

        {hotspot.kind === 'then_now' && (
          <>
            <div class="compare-stage">
              <img
                src={assetUrl(hotspot.after_asset)}
                alt={hotspot.after_label[lang]}
                class="compare-img"
              />
              <img
                src={assetUrl(hotspot.before_asset)}
                alt={hotspot.before_label[lang]}
                class="compare-img"
                style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
              />
              <div class="compare-divider" style={{ left: `${sliderPct}%` }} />
              <div class="compare-knob" style={{ left: `${sliderPct}%` }} aria-hidden="true">
                ⇆
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={sliderPct}
              aria-label={lang === 'cs' ? 'Porovnání kdysi a dnes' : 'Then and now comparison slider'}
              style={{ width: '100%', accentColor: 'var(--uh-terracotta)' }}
              onInput={(e) => setSliderPct(Number((e.currentTarget as HTMLInputElement).value))}
            />
            <div class="compare-labels">
              <span>{hotspot.before_label[lang]}</span>
              <span>{hotspot.after_label[lang]}</span>
            </div>
          </>
        )}

        {hotspot.kind === 'callout' && (
          <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.65, fontFamily: 'var(--font-editorial)' }}>
            {hotspot.body[lang]}
          </p>
        )}

        {hotspot.kind === 'cutaway' && (
          <>
            <img
              src={assetUrl(hotspot.svg_asset)}
              alt={hotspot.label[lang]}
              style={{ width: '100%', borderRadius: '10px', border: '1px solid var(--uh-border)' }}
            />
            <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.55 }}>{hotspot.description[lang]}</p>
          </>
        )}
      </div>
    </div>
  );
}
