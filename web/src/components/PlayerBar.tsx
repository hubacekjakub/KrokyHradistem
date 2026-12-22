import { formatTimeMs } from '../engine/timeline';
import type { Lang, NodeTimings, StoryNode } from '../types/guide';

interface PlayerBarProps {
  lang: Lang;
  node: StoryNode;
  timings: NodeTimings;
  status: 'idle' | 'playing' | 'paused' | 'ended';
  currentTimeMs: number;
  durationMs: number;
  muted: boolean;
  onTogglePlay: () => void;
  onPrevCue: () => void;
  onNextCue: () => void;
  onSeekMs: (ms: number) => void;
  onToggleMute: () => void;
}

export function PlayerBar({
  lang,
  node,
  timings,
  status,
  currentTimeMs,
  durationMs,
  muted,
  onTogglePlay,
  onPrevCue,
  onNextCue,
  onSeekMs,
  onToggleMute,
}: PlayerBarProps) {
  const isPlaying = status === 'playing';
  const modeLabel =
    timings.mode === 'tts_audio'
      ? lang === 'cs'
        ? 'AI hlas (OpenRAIL-M)'
        : 'AI Voice (OpenRAIL-M)'
      : lang === 'cs'
        ? 'Fáze 1: Časovaný přepis'
        : 'Phase 1: Timed transcript';

  return (
    <footer class="player-bar" aria-label={lang === 'cs' ? 'Ovládání přehrávače' : 'Timeline player controls'}>
      <div class="player-controls">
        <button
          type="button"
          class="skip-btn"
          aria-label={lang === 'cs' ? 'Předchozí úsek' : 'Previous cue'}
          onClick={onPrevCue}
        >
          ‹
        </button>
        <button
          type="button"
          class="play-btn"
          aria-label={isPlaying ? (lang === 'cs' ? 'Pozastavit' : 'Pause') : lang === 'cs' ? 'Přehrát' : 'Play'}
          onClick={onTogglePlay}
        >
          {isPlaying ? '❚❚' : '▶'}
        </button>
        <button
          type="button"
          class="skip-btn"
          aria-label={lang === 'cs' ? 'Další úsek' : 'Next cue'}
          onClick={onNextCue}
        >
          ›
        </button>
        <div class="player-info">
          <div class="player-title">{node.title[lang]}</div>
          <div class="player-time">
            {formatTimeMs(currentTimeMs)} / {formatTimeMs(durationMs)}
          </div>
        </div>
      </div>

      <div class="progress-wrap">
        <input
          type="range"
          min={0}
          max={Math.max(1, durationMs)}
          step={100}
          value={Math.min(currentTimeMs, durationMs)}
          aria-label={lang === 'cs' ? 'Časová osa kapitoly' : 'Chapter timeline'}
          onInput={(e) => onSeekMs(Number((e.currentTarget as HTMLInputElement).value))}
        />
      </div>

      <div class="player-badges">
        <button
          type="button"
          class="pill-btn"
          aria-pressed={muted}
          aria-label={muted ? (lang === 'cs' ? 'Zapnout zvuk' : 'Unmute ambient') : lang === 'cs' ? 'Ztlumit zvuk' : 'Mute ambient'}
          onClick={onToggleMute}
        >
          {muted ? (lang === 'cs' ? '🔇 Ztlumeno' : '🔇 Muted') : lang === 'cs' ? '🔊 Ambient' : '🔊 Ambient'}
        </button>
        <span class="mode-badge">{modeLabel}</span>
      </div>
    </footer>
  );
}
