import { useState } from 'preact/hooks';
import { assetUrl } from '../api/client';
import type { Hotspot, Lang } from '../types/guide';

interface VisualStageProps {
  lang: Lang;
  hotspot: Hotspot;
  onBackToMap: () => void;
}

export function VisualStage({ lang, hotspot, onBackToMap }: VisualStageProps) {
  const [sliderPct, setSliderPct] = useState(50);
  const [loadEmbed, setLoadEmbed] = useState(true);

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

        {hotspot.kind === 'model_3d' && (
          <>
            {hotspot.provider === 'sketchfab' && hotspot.embed_url && loadEmbed ? (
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
              {hotspot.provider === 'sketchfab' && (
                <button type="button" class="pill-btn" onClick={() => setLoadEmbed((v) => !v)}>
                  {loadEmbed
                    ? lang === 'cs'
                      ? 'Zobrazit náhradní plán / obrázek'
                      : 'Show fallback archival image'
                    : lang === 'cs'
                      ? 'Načíst interaktivní 3D'
                      : 'Load interactive 3D'}
                </button>
              )}
              {hotspot.source_url && (
                <a
                  href={hotspot.source_url}
                  target="_blank"
                  rel="noreferrer"
                  class="pill-btn pill-btn-slate"
                  style={{ textDecoration: 'none' }}
                >
                  {lang === 'cs' ? 'Otevřít na Sketchfabu ↗' : 'View on Sketchfab ↗'}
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
