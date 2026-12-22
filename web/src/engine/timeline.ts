import type { Lang, MapKeyframe, NodeTimings, StoryNode } from '../types/guide';

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'ended';

export interface TimelineState {
  stopId: string;
  nodeId: string;
  lang: Lang;
  status: PlaybackStatus;
  currentTimeMs: number;
  durationMs: number;
  activeCueId: string | null;
  activeKeyframe: MapKeyframe | null;
  eraOverrideId: string | null;
  visibleHotspotIds: string[];
  audioUnlocked: boolean;
}

export type TimelineAction =
  | {
      type: 'LOAD_NODE';
      stopId: string;
      node: StoryNode;
      timings: NodeTimings;
      lang: Lang;
      startTimeMs?: number;
      autoPlay?: boolean;
    }
  | { type: 'PLAY'; unlockAudio?: boolean }
  | { type: 'PAUSE' }
  | { type: 'TICK_CLOCK'; timeMs: number; node: StoryNode; timings: NodeTimings }
  | { type: 'SEEK_MS'; timeMs: number; node: StoryNode; timings: NodeTimings }
  | { type: 'SEEK_CUE'; cueId: string; node: StoryNode; timings: NodeTimings }
  | { type: 'SWITCH_LANG'; lang: Lang; node: StoryNode; timings: NodeTimings }
  | { type: 'SET_ERA_OVERRIDE'; eraId: string | null }
  | { type: 'ENDED' };

export function initialTimelineState(lang: Lang = 'cs'): TimelineState {
  return {
    stopId: '',
    nodeId: '',
    lang,
    status: 'idle',
    currentTimeMs: 0,
    durationMs: 0,
    activeCueId: null,
    activeKeyframe: null,
    eraOverrideId: null,
    visibleHotspotIds: [],
    audioUnlocked: false,
  };
}

function resolveCueId(timeMs: number, timings: NodeTimings): string | null {
  if (timings.cues.length === 0) return null;
  for (const cue of timings.cues) {
    if (timeMs >= cue.start_ms && timeMs <= cue.end_ms) {
      return cue.id;
    }
  }
  // Between cues: stay on the most recently passed cue, or the first cue before t=0.
  let last = timings.cues[0].id;
  for (const cue of timings.cues) {
    if (timeMs >= cue.start_ms) {
      last = cue.id;
    } else {
      break;
    }
  }
  return last;
}

function resolveKeyframe(
  cueId: string | null,
  node: StoryNode,
  timings: NodeTimings,
): MapKeyframe | null {
  if (node.keyframes.length === 0) return null;
  if (!cueId) return node.keyframes[0];

  const cueOrder = new Map<string, number>();
  timings.cues.forEach((c, idx) => cueOrder.set(c.id, idx));
  const activeIdx = cueOrder.get(cueId) ?? 0;

  let chosen = node.keyframes[0];
  let bestIdx = -1;
  for (const kf of node.keyframes) {
    const idx = cueOrder.get(kf.at_cue_id) ?? 0;
    if (idx <= activeIdx && idx >= bestIdx) {
      bestIdx = idx;
      chosen = kf;
    }
  }
  return chosen;
}

function resolveHotspots(cueId: string | null, node: StoryNode, timings: NodeTimings): string[] {
  if (!cueId) return [];
  const cueOrder = new Map<string, number>();
  timings.cues.forEach((c, idx) => cueOrder.set(c.id, idx));
  const activeIdx = cueOrder.get(cueId) ?? 0;
  return node.hotspots
    .filter((hs) => (cueOrder.get(hs.at_cue_id) ?? 0) <= activeIdx)
    .map((hs) => hs.id);
}

function applyTime(
  state: TimelineState,
  timeMs: number,
  node: StoryNode,
  timings: NodeTimings,
): TimelineState {
  const clamped = Math.max(0, Math.min(timeMs, timings.duration_ms));
  const activeCueId = resolveCueId(clamped, timings);
  const activeKeyframe = resolveKeyframe(activeCueId, node, timings);
  const visibleHotspotIds = resolveHotspots(activeCueId, node, timings);
  const status = clamped >= timings.duration_ms && state.status === 'playing' ? 'ended' : state.status;

  return {
    ...state,
    currentTimeMs: clamped,
    durationMs: timings.duration_ms,
    activeCueId,
    activeKeyframe,
    visibleHotspotIds,
    status,
  };
}

export function timelineReducer(state: TimelineState, action: TimelineAction): TimelineState {
  switch (action.type) {
    case 'LOAD_NODE': {
      const startMs = Math.max(0, Math.min(action.startTimeMs ?? 0, action.timings.duration_ms));
      const base: TimelineState = {
        ...state,
        stopId: action.stopId,
        nodeId: action.node.id,
        lang: action.lang,
        status: action.autoPlay ? 'playing' : 'paused',
        eraOverrideId: null,
        currentTimeMs: startMs,
        durationMs: action.timings.duration_ms,
      };
      return applyTime(base, startMs, action.node, action.timings);
    }
    case 'PLAY':
      return {
        ...state,
        status: 'playing',
        currentTimeMs: state.status === 'ended' ? 0 : state.currentTimeMs,
        audioUnlocked: state.audioUnlocked || Boolean(action.unlockAudio),
      };
    case 'PAUSE':
      return { ...state, status: 'paused' };
    case 'ENDED':
      return { ...state, status: 'ended', currentTimeMs: state.durationMs };
    case 'TICK_CLOCK':
      if (state.status !== 'playing') return state;
      return applyTime(state, action.timeMs, action.node, action.timings);
    case 'SEEK_MS':
      return applyTime(
        { ...state, status: state.status === 'ended' ? 'paused' : state.status },
        action.timeMs,
        action.node,
        action.timings,
      );
    case 'SEEK_CUE': {
      const target = action.timings.cues.find((c) => c.id === action.cueId);
      if (!target) return state;
      return applyTime(
        { ...state, eraOverrideId: null, status: state.status === 'ended' ? 'paused' : state.status },
        target.start_ms,
        action.node,
        action.timings,
      );
    }
    case 'SWITCH_LANG': {
      // Preserve active cue position across CS <-> EN switches.
      const prevCue = state.activeCueId
        ? action.timings.cues.find((c) => c.id === state.activeCueId)
        : undefined;
      const ratio = state.durationMs > 0 ? state.currentTimeMs / state.durationMs : 0;
      const nextTime = prevCue ? prevCue.start_ms : Math.round(ratio * action.timings.duration_ms);
      return applyTime({ ...state, lang: action.lang }, nextTime, action.node, action.timings);
    }
    case 'SET_ERA_OVERRIDE':
      return { ...state, eraOverrideId: action.eraId };
  }
}

export function formatTimeMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
