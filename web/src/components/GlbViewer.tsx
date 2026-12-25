import { useEffect, useRef, useState } from 'preact/hooks';
import type { Lang } from '../types/guide';

declare module 'preact' {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': JSX.HTMLAttributes<HTMLElement> & {
        src?: string;
        poster?: string;
        alt?: string;
        loading?: 'auto' | 'lazy' | 'eager';
        'camera-controls'?: boolean;
        'auto-rotate'?: boolean;
        'auto-rotate-delay'?: string | number;
        'rotation-per-second'?: string;
        'shadow-intensity'?: string | number;
        'shadow-softness'?: string | number;
        exposure?: string | number;
        'camera-orbit'?: string;
        'camera-target'?: string;
        'min-camera-orbit'?: string;
        'max-camera-orbit'?: string;
        'interaction-prompt'?: string;
        'touch-action'?: string;
      };
    }
  }
}

interface GlbViewerProps {
  src: string;
  poster: string;
  alt: string;
  lang: Lang;
}

interface CameraPreset {
  id: string;
  label: { cs: string; en: string };
  orbit: string;
  target: string;
}

const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'overview',
    label: { cs: 'Celé centrum', en: 'Full Center' },
    orbit: '28deg 54deg 118%',
    target: '0m 0.05m 0m',
  },
  {
    id: 'square',
    label: { cs: 'Masarykovo nám. & Reduta', en: 'Masaryk Sq. & Reduta' },
    orbit: '-18deg 46deg 62%',
    target: '0.1m 0.08m 0.9m',
  },
  {
    id: 'top',
    label: { cs: 'Ptačí pohled', en: 'Top-Down' },
    orbit: '0deg 14deg 108%',
    target: '0m 0m 0m',
  },
];

export function GlbViewer({ src, poster, alt, lang }: GlbViewerProps) {
  const viewerRef = useRef<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [activePreset, setActivePreset] = useState('overview');

  useEffect(() => {
    let active = true;
    void import('@google/model-viewer').then(() => {
      if (active) setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const applyPreset = (preset: CameraPreset) => {
    setActivePreset(preset.id);
    const el = viewerRef.current;
    if (!el) return;
    el.setAttribute('camera-orbit', preset.orbit);
    el.setAttribute('camera-target', preset.target);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <model-viewer
        ref={(node: HTMLElement | null) => {
          viewerRef.current = node;
        }}
        src={src}
        poster={poster}
        alt={alt}
        loading="eager"
        camera-controls
        auto-rotate={autoRotate || undefined}
        auto-rotate-delay="1200"
        rotation-per-second="10deg"
        shadow-intensity="0.85"
        shadow-softness="0.7"
        exposure="1.05"
        camera-orbit="28deg 54deg 118%"
        camera-target="0m 0.05m 0m"
        min-camera-orbit="auto 12deg 35%"
        max-camera-orbit="auto 82deg 185%"
        interaction-prompt="auto"
        touch-action="pan-y"
        class="sketchfab-frame"
        style={{
          background: 'linear-gradient(180deg, #F2EBD9 0%, #E5DAC5 100%)',
          width: '100%',
        }}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
        {CAMERA_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            class={`pill-btn ${activePreset === preset.id ? 'pill-btn-slate' : ''}`}
            onClick={() => applyPreset(preset)}
          >
            {preset.label[lang]}
          </button>
        ))}
        <button
          type="button"
          class={`pill-btn ${autoRotate ? 'pill-btn-slate' : ''}`}
          aria-pressed={autoRotate}
          onClick={() => setAutoRotate((v) => !v)}
        >
          {lang === 'cs' ? (autoRotate ? '⏸ Otáčení' : '↻ Otáčet') : autoRotate ? '⏸ Rotating' : '↻ Auto-rotate'}
        </button>
        {!ready && (
          <span style={{ fontSize: '11px', color: 'var(--uh-muted)', fontFamily: 'var(--font-mono)' }}>
            {lang === 'cs' ? 'Načítám 3D engine…' : 'Loading 3D engine…'}
          </span>
        )}
      </div>
    </div>
  );
}
