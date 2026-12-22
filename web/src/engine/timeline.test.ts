import { describe, expect, it } from 'vitest';
import { initialTimelineState, timelineReducer } from './timeline';
import type { NodeTimings, StoryNode } from '../types/guide';

const node: StoryNode = {
  id: 'intro',
  title: { cs: 'Úvod', en: 'Intro' },
  audio: {
    cs: { timings: 'a.json' },
    en: { timings: 'b.json' },
  },
  ambient_gain: 0.18,
  cues: [
    { id: 'c1', text: { cs: 'První', en: 'First' }, search_terms: [], citation_ids: [] },
    { id: 'c2', text: { cs: 'Druhý', en: 'Second' }, search_terms: [], citation_ids: [] },
  ],
  keyframes: [
    { at_cue_id: 'c1', era_id: 'era_1720', era_blend: 1, camera: { x: 500, y: 500, zoom: 1.1 }, transition_ms: 800 },
    { at_cue_id: 'c2', era_id: 'era_1257', era_blend: 1, camera: { x: 480, y: 490, zoom: 1.3 }, transition_ms: 800 },
  ],
  hotspots: [
    {
      kind: 'callout',
      id: 'h1',
      at_cue_id: 'c2',
      label: { cs: 'Detail', en: 'Detail' },
      body: { cs: 'Popis', en: 'Description' },
      citation_ids: [],
    },
  ],
  choices: [],
};

const csTimings: NodeTimings = {
  schema_version: 1,
  stop_id: 'city-center',
  node_id: 'intro',
  lang: 'cs',
  mode: 'timed_transcript',
  duration_ms: 10000,
  cues: [
    { id: 'c1', start_ms: 0, end_ms: 4500 },
    { id: 'c2', start_ms: 5000, end_ms: 10000 },
  ],
};

const enTimings: NodeTimings = {
  ...csTimings,
  lang: 'en',
  duration_ms: 12000,
  cues: [
    { id: 'c1', start_ms: 0, end_ms: 5500 },
    { id: 'c2', start_ms: 6000, end_ms: 12000 },
  ],
};

describe('timelineReducer', () => {
  it('loads node with initial cue and keyframe', () => {
    const s = timelineReducer(initialTimelineState('cs'), {
      type: 'LOAD_NODE',
      stopId: 'city-center',
      node,
      timings: csTimings,
      lang: 'cs',
    });
    expect(s.activeCueId).toBe('c1');
    expect(s.activeKeyframe?.era_id).toBe('era_1720');
    expect(s.visibleHotspotIds).toEqual([]);
  });

  it('reveals hotspots and updates era keyframe when seeking to c2', () => {
    let s = timelineReducer(initialTimelineState('cs'), {
      type: 'LOAD_NODE',
      stopId: 'city-center',
      node,
      timings: csTimings,
      lang: 'cs',
    });
    s = timelineReducer(s, { type: 'SEEK_CUE', cueId: 'c2', node, timings: csTimings });
    expect(s.currentTimeMs).toBe(5000);
    expect(s.activeCueId).toBe('c2');
    expect(s.activeKeyframe?.era_id).toBe('era_1257');
    expect(s.visibleHotspotIds).toEqual(['h1']);
  });

  it('preserves active cue when switching Czech to English', () => {
    let s = timelineReducer(initialTimelineState('cs'), {
      type: 'LOAD_NODE',
      stopId: 'city-center',
      node,
      timings: csTimings,
      lang: 'cs',
    });
    s = timelineReducer(s, { type: 'SEEK_CUE', cueId: 'c2', node, timings: csTimings });
    s = timelineReducer(s, { type: 'SWITCH_LANG', lang: 'en', node, timings: enTimings });
    expect(s.lang).toBe('en');
    expect(s.activeCueId).toBe('c2');
    expect(s.currentTimeMs).toBe(6000);
    expect(s.durationMs).toBe(12000);
  });

  it('marks playback ended when clock reaches duration', () => {
    let s = timelineReducer(initialTimelineState('cs'), {
      type: 'LOAD_NODE',
      stopId: 'city-center',
      node,
      timings: csTimings,
      lang: 'cs',
      autoPlay: true,
    });
    s = timelineReducer(s, { type: 'TICK_CLOCK', timeMs: 10500, node, timings: csTimings });
    expect(s.status).toBe('ended');
    expect(s.currentTimeMs).toBe(10000);
  });
});
