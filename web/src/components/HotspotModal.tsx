import { useState } from 'preact/hooks';
import type { Hotspot, Lang } from '../types/guide';

interface HotspotModalProps {
  lang: Lang;
  hotspot: Hotspot;
  onClose: () => void;
}

export function HotspotModal({ lang, hotspot, onClose }: HotspotModalProps) {
  const [sliderPct, setSliderPct] = useState(50);
  const [loadEmbed, setLoadEmbed] = useState(true);

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={hotspot.label[lang]}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div class="modal-card">
        <div class="modal-header">
          <div>
            <h2 class="modal-title">{hotspot.label[lang]}</h2>
            {'attribution' in hotspot && (
              <p class="modal-sub">
                {hotspot.attribution} · {hotspot.license}
              </p>
            )}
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
          {hotspot.kind === 'callout' && <p style={{ margin: 0, lineHeight: 1.6 }}>{hotspot.body[lang]}</p>}

          {hotspot.kind === 'then_now' && (
            <>
              <div class="compare-stage">
                <img src={`/assets/${hotspot.after_asset}`} alt={hotspot.after_label[lang]} class="compare-img" />
                <img
                  src={`/assets/${hotspot.before_asset}`}
                  alt={hotspot.before_label[lang]}
                  class="compare-img"
                  style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                />
                <div class="compare-divider" style={{ left: `${sliderPct}%` }} />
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
                  src={`/assets/${hotspot.poster_asset}`}
                  alt={hotspot.label[lang]}
                  class="sketchfab-frame"
                  style={{ objectFit: 'contain' }}
                />
              )}
              <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.55 }}>{hotspot.description[lang]}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', fontSize: '12px' }}>
                {hotspot.provider === 'sketchfab' && (
                  <button
                    type="button"
                    class="pill-btn"
                    onClick={() => setLoadEmbed((v) => !v)}
                  >
                    {loadEmbed
                      ? lang === 'cs'
                        ? 'Zobrazit náhradní obrázek'
                        : 'Show fallback poster'
                      : lang === 'cs'
                        ? 'Načíst interaktivní 3D'
                        : 'Load interactive 3D'}
                  </button>
                )}
                {hotspot.source_url && (
                  <a href={hotspot.source_url} target="_blank" rel="noreferrer" class="pill-btn" style={{ textDecoration: 'none' }}>
                    {lang === 'cs' ? 'Zdroj na Sketchfabu ↗' : 'View on Sketchfab ↗'}
                  </a>
                )}
              </div>
            </>
          )}

          {hotspot.kind === 'cutaway' && (
            <>
              <img
                src={`/assets/${hotspot.svg_asset}`}
                alt={hotspot.label[lang]}
                style={{ width: '100%', borderRadius: '10px', border: '1px solid var(--uh-border)' }}
              />
              <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.55 }}>{hotspot.description[lang]}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
