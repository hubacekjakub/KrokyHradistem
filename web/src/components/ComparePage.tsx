import { useEffect, useRef, useState } from 'preact/hooks';
import { assetUrl, fetchCompareManifest } from '../api/client';
import type { CompareItem, CompareManifest, Lang } from '../types/guide';

interface ComparePageProps {
  lang: Lang;
  onToggleLang: () => void;
  onBack: () => void;
}

function fmtKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function ComparePage({ lang, onToggleLang, onBack }: ComparePageProps) {
  const [manifest, setManifest] = useState<CompareManifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [mode, setMode] = useState<'side' | 'wipe'>('side');
  const [syncLock, setSyncLock] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [wipePct, setWipePct] = useState(50);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    let active = true;
    fetchCompareManifest()
      .then((m) => {
        if (active) setManifest(m);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : 'Failed to load compare data');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!manifest) return;
      if (e.key === 'ArrowRight') {
        setSelectedIdx((i) => (i + 1) % manifest.items.length);
      } else if (e.key === 'ArrowLeft') {
        setSelectedIdx((i) => (i - 1 + manifest.items.length) % manifest.items.length);
      } else if (e.key === 'Escape') {
        onBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [manifest, onBack]);

  const item: CompareItem | undefined = manifest?.items[selectedIdx];

  const onPointerDown = (e: PointerEvent) => {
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

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((z) => Math.max(1, Math.min(4, z + delta)));
  };

  const imgTransform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;

  return (
    <div class="compare-shell">
      <header class="compare-topbar">
        <div class="compare-topbar-left">
          <button type="button" class="cmp-btn" onClick={onBack}>
            ← {lang === 'cs' ? 'Zpět do atlasu' : 'Back to Atlas'}
          </button>
          <div>
            <h1 class="cmp-title">
              {lang === 'cs'
                ? 'Srovnání dat (Lightroom Compare)'
                : 'Data Comparison (Lightroom Loupe)'}
            </h1>
            {manifest && (
              <p class="cmp-sub">
                {lang === 'cs'
                  ? `Celkem: ${fmtKB(manifest.total_raw_bytes)} → ${fmtKB(manifest.total_web_bytes)} WebP (−${manifest.overall_savings_pct.toFixed(1)} %) · miniatury ${fmtKB(manifest.total_thumb_bytes)}`
                  : `Total: ${fmtKB(manifest.total_raw_bytes)} → ${fmtKB(manifest.total_web_bytes)} WebP (−${manifest.overall_savings_pct.toFixed(1)}%) · thumbs ${fmtKB(manifest.total_thumb_bytes)}`}
              </p>
            )}
          </div>
        </div>

        <div class="compare-topbar-right">
          <div class="cmp-seg">
            <button
              type="button"
              class={`cmp-seg-btn ${mode === 'side' ? 'active' : ''}`}
              onClick={() => setMode('side')}
            >
              {lang === 'cs' ? 'Vedle sebe' : 'Side by Side'}
            </button>
            <button
              type="button"
              class={`cmp-seg-btn ${mode === 'wipe' ? 'active' : ''}`}
              onClick={() => setMode('wipe')}
            >
              {lang === 'cs' ? 'Rozdělit' : 'Split Wipe'}
            </button>
          </div>

          <button
            type="button"
            class={`cmp-btn ${syncLock ? 'active' : ''}`}
            aria-pressed={syncLock}
            onClick={() => setSyncLock((v) => !v)}
          >
            {syncLock ? '🔒 Sync' : '🔓 Free'}
          </button>

          <div class="cmp-seg">
            {[1, 1.8, 2.8].map((z) => (
              <button
                key={z}
                type="button"
                class={`cmp-seg-btn ${Math.abs(zoom - z) < 0.2 ? 'active' : ''}`}
                onClick={() => {
                  setZoom(z);
                  if (z === 1) setPan({ x: 0, y: 0 });
                }}
              >
                {z === 1 ? 'Fit' : `${z}×`}
              </button>
            ))}
          </div>

          <button type="button" class="cmp-btn" onClick={onToggleLang}>
            {lang === 'cs' ? 'EN' : 'CZ'}
          </button>
        </div>
      </header>

      <main class="compare-main">
        {error && <p class="cmp-status">{error}</p>}
        {!error && !item && (
          <p class="cmp-status">{lang === 'cs' ? 'Načítám telemetrii…' : 'Loading comparison telemetry…'}</p>
        )}

        {item && mode === 'side' && (
          <div class="compare-loupe-grid">
            <div class="loupe-pane">
              <div class="loupe-label">
                <span>{lang === 'cs' ? 'ZDROJ · ORIGINÁL' : 'SOURCE · ORIGINAL'}</span>
                <span class="loupe-badge-raw">
                  {item.raw_format} · {fmtKB(item.raw_bytes)}
                </span>
              </div>
              <div
                class="loupe-canvas"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onWheel={onWheel}
              >
                <img
                  src={assetUrl(item.raw_asset)}
                  alt={`Raw: ${item.title[lang]}`}
                  class="loupe-img"
                  style={{ transform: imgTransform }}
                  draggable={false}
                />
              </div>
              <div class="loupe-exif">
                <span>{item.raw_width} × {item.raw_height} px</span>
                <span>{item.raw_asset}</span>
              </div>
            </div>

            <div class="loupe-pane">
              <div class="loupe-label">
                <span>{lang === 'cs' ? 'WEB · OPTIMALIZOVÁNO' : 'WEB · OPTIMIZED'}</span>
                <span class="loupe-badge-web">
                  {item.web_format} · {fmtKB(item.web_bytes)} (−{item.savings_pct.toFixed(1)}%)
                </span>
              </div>
              <div
                class="loupe-canvas"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onWheel={onWheel}
              >
                <img
                  src={assetUrl(item.web_asset)}
                  alt={`Optimized: ${item.title[lang]}`}
                  class="loupe-img"
                  style={{ transform: syncLock ? imgTransform : 'scale(1)' }}
                  draggable={false}
                />
              </div>
              <div class="loupe-exif">
                <span>
                  {item.web_width} × {item.web_height} px · thumb {fmtKB(item.thumb_bytes)}
                </span>
                <span>{item.web_asset}</span>
              </div>
            </div>
          </div>
        )}

        {item && mode === 'wipe' && (
          <div class="compare-wipe-wrap">
            <div class="compare-wipe-stage">
              <img
                src={assetUrl(item.web_asset)}
                alt={item.title[lang]}
                class="loupe-img"
                draggable={false}
              />
              <img
                src={assetUrl(item.raw_asset)}
                alt={`Raw: ${item.title[lang]}`}
                class="loupe-img"
                style={{ clipPath: `inset(0 ${100 - wipePct}% 0 0)` }}
                draggable={false}
              />
              <div class="compare-divider" style={{ left: `${wipePct}%` }} />
              <div class="compare-knob" style={{ left: `${wipePct}%` }}>⇆</div>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={wipePct}
              style={{ width: '100%', accentColor: '#C49A45' }}
              onInput={(e) => setWipePct(Number((e.currentTarget as HTMLInputElement).value))}
            />
            <div class="loupe-exif">
              <span>{lang === 'cs' ? `Vlevo: Originál (${fmtKB(item.raw_bytes)})` : `Left: Original (${fmtKB(item.raw_bytes)})`}</span>
              <span>{lang === 'cs' ? `Vpravo: WebP (${fmtKB(item.web_bytes)}, −${item.savings_pct.toFixed(1)}%)` : `Right: WebP (${fmtKB(item.web_bytes)}, −${item.savings_pct.toFixed(1)}%)`}</span>
            </div>
          </div>
        )}

        {item && (
          <section class="compare-meta-strip">
            <div class="compare-meta-main">
              <strong>{item.title[lang]}</strong>
              <span class="cmp-used-pill">{item.used_in[lang]}</span>
              <p>{item.notes[lang]}</p>
            </div>
            <div class="compare-meta-side">
              <span>{item.attribution}</span>
              <span>{item.license}</span>
              <a href={item.source_url} target="_blank" rel="noreferrer">
                {item.source_url.includes('cuzk') ? 'ČÚZK Geoportál ↗' : 'Wikimedia Commons ↗'}
              </a>
            </div>
          </section>
        )}

        {/* Live 3D City Model & Blender Budget Summary */}
        <section class="compare-3d-strip">
          <strong>{lang === 'cs' ? '3D modely města (Live .glb + Mapy.com 3D)' : '3D City Models (Live .glb + Mapy.com 3D)'}</strong>
          <span>
            {lang === 'cs'
              ? 'uh-city-today.glb: 1.12 MB · 804 budov · 16.9k tris · 1024px Ortofoto (ČÚZK CC BY 4.0)  |  Blender presety: mobile ≤ 25k · desktop ≤ 60k · hero ≤ 100k tris'
              : 'uh-city-today.glb: 1.12 MB · 804 buildings · 16.9k tris · 1024px Ortofoto (ČÚZK CC BY 4.0)  |  Blender budgets: mobile ≤ 25k · desktop ≤ 60k · hero ≤ 100k tris'}
          </span>
        </section>
      </main>

      {manifest && (
        <footer class="compare-filmstrip" aria-label={lang === 'cs' ? 'Filmový pás snímků' : 'Asset filmstrip'}>
          {manifest.items.map((it, idx) => (
            <button
              key={it.id}
              type="button"
              class={`filmstrip-card ${idx === selectedIdx ? 'active' : ''}`}
              onClick={() => {
                setSelectedIdx(idx);
                setPan({ x: 0, y: 0 });
                setZoom(1);
              }}
            >
              <img src={assetUrl(it.thumb_asset)} alt={it.title[lang]} loading="lazy" decoding="async" />
              <span class="filmstrip-meta">
                <span class="filmstrip-name">{it.id}</span>
                <span class="filmstrip-save">−{it.savings_pct.toFixed(0)}%</span>
              </span>
            </button>
          ))}
        </footer>
      )}
    </div>
  );
}
