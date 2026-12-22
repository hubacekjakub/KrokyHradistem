import { useState } from 'preact/hooks';
import { formatTimeMs } from '../engine/timeline';
import type { Hotspot, Lang, NodeTimings, StopGraph, StoryNode } from '../types/guide';

interface StoryDrawerProps {
  lang: Lang;
  stop: StopGraph;
  node: StoryNode;
  timings: NodeTimings;
  activeCueId: string | null;
  visibleHotspotIds: string[];
  onSeekCue: (cueId: string) => void;
  onOpenHotspot: (hs: Hotspot) => void;
  onChooseBranch: (targetNodeId: string) => void;
  onReturnToEntry: () => void;
}

export function StoryDrawer({
  lang,
  stop,
  node,
  timings,
  activeCueId,
  visibleHotspotIds,
  onSeekCue,
  onOpenHotspot,
  onChooseBranch,
  onReturnToEntry,
}: StoryDrawerProps) {
  const [showCitations, setShowCitations] = useState(false);
  const timingMap = new Map(timings.cues.map((c) => [c.id, c]));
  const visibleSet = new Set(visibleHotspotIds);

  return (
    <aside class="story-drawer" aria-label={lang === 'cs' ? 'Vyprávění a přepis' : 'Story and transcript'}>
      <div>
        <p class="kicker">
          {lang === 'cs' ? 'Zastávka 1 · Historické centrum' : 'Stop 1 · Historic City Center'}
        </p>
        <h1 class="stop-title">{stop.title[lang]}</h1>
        <p class="node-subtitle">{node.title[lang]}</p>
      </div>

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

      {node.hotspots.length > 0 && (
        <div class="hotspot-row">
          {node.hotspots.map((hs) => {
            const is3d = hs.kind === 'model_3d';
            const unlocked = visibleSet.has(hs.id);
            return (
              <button
                key={hs.id}
                type="button"
                class={`hotspot-chip ${is3d ? 'is-3d' : ''}`}
                style={{ opacity: unlocked ? 1 : 0.72 }}
                onClick={() => onOpenHotspot(hs)}
              >
                <span aria-hidden="true">{is3d ? '◇' : hs.kind === 'then_now' ? '◧' : 'ⓘ'}</span>
                <span>{hs.label[lang]}</span>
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
              {lang === 'cs' ? 'Zpět na začátek (Barokní pevnost ~1720)' : 'Return to start (Baroque Fortress ~1720)'}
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
    </aside>
  );
}
