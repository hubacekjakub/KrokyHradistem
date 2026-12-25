import { Suspense, lazy } from 'preact/compat';
import { useCallback, useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { fetchStop, fetchTimings, fetchTours } from './api/client';
import { MapStage } from './components/MapStage';
import { PlayerBar } from './components/PlayerBar';
import { StoryDrawer } from './components/StoryDrawer';
import { AmbientMixer } from './engine/mixer';
import { initialTimelineState, timelineReducer } from './engine/timeline';
import type {
  Hotspot,
  Lang,
  MapLandmark,
  NodeTimings,
  SearchHit,
  StopGraph,
  ToursResponse,
} from './types/guide';

// Code-split secondary views so initial Atlas load stays lean
const ComparePage = lazy(() =>
  import('./components/ComparePage').then((m) => ({ default: m.ComparePage })),
);
const ExploreModal = lazy(() =>
  import('./components/ExploreModal').then((m) => ({ default: m.ExploreModal })),
);

function readInitialLang(): Lang {
  try {
    const saved = localStorage.getItem('kroky-lang');
    if (saved === 'en' || saved === 'cs') return saved;
  } catch {
    // ignore storage errors
  }
  return 'cs';
}

function readInitialView(): 'atlas' | 'compare' {
  if (typeof window === 'undefined') return 'atlas';
  if (
    window.location.hash.startsWith('#/compare') ||
    window.location.pathname.endsWith('/compare')
  ) {
    return 'compare';
  }
  return 'atlas';
}

export function App() {
  const [view, setView] = useState<'atlas' | 'compare'>(readInitialView);
  const [lang, setLang] = useState<Lang>(readInitialLang);
  const [tours, setTours] = useState<ToursResponse | null>(null);
  const [stop, setStop] = useState<StopGraph | null>(null);
  const [timings, setTimings] = useState<NodeTimings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const [stageMode, setStageMode] = useState<'map' | 'visual'>('map');
  const [promotedHotspot, setPromotedHotspot] = useState<Hotspot | null>(null);
  const [eraPos, setEraPos] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024,
  );
  const [sheetSnap, setSheetSnap] = useState<'story' | 'full'>('story');
  const [exploreTab, setExploreTab] = useState<'search' | 'events' | null>(null);

  const [timeline, dispatch] = useReducer(timelineReducer, lang, initialTimelineState);
  const mixerRef = useRef<AmbientMixer | null>(null);
  const clockStartRef = useRef<{ wallMs: number; timelineMs: number } | null>(null);

  const activeNode = stop?.nodes.find((n) => n.id === timeline.nodeId) ?? stop?.nodes[0] ?? null;

  // Browser hash/history sync for #/compare route (subpath-safe on GitHub Pages)
  useEffect(() => {
    const onRoute = () => setView(readInitialView());
    window.addEventListener('hashchange', onRoute);
    window.addEventListener('popstate', onRoute);
    return () => {
      window.removeEventListener('hashchange', onRoute);
      window.removeEventListener('popstate', onRoute);
    };
  }, []);

  const navigate = useCallback((next: 'atlas' | 'compare') => {
    setView(next);
    const targetHash = next === 'compare' ? '#/compare' : '#/';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, []);

  // Initial load
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const toursData = await fetchTours();
        const firstStopId = toursData.stops[0]?.id;
        if (!firstStopId) throw new Error('No stops available');
        const stopData = await fetchStop(firstStopId);
        const entryNode =
          stopData.nodes.find((n) => n.id === stopData.entry_node_id) ?? stopData.nodes[0];
        const entryTimings = await fetchTimings(entryNode.audio[lang].timings);
        if (!active) return;

        setTours(toursData);
        setStop(stopData);
        setTimings(entryTimings);
        setPromotedHotspot(entryNode.hotspots[0] ?? null);
        const startEraIdx = Math.max(
          0,
          toursData.eras.findIndex((e) => e.id === stopData.default_era_id),
        );
        setEraPos(startEraIdx * 100);
        dispatch({
          type: 'LOAD_NODE',
          stopId: stopData.stop_id,
          node: entryNode,
          timings: entryTimings,
          lang,
          autoPlay: false,
        });
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load guide');
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync continuous eraPos whenever active keyframe changes
  useEffect(() => {
    if (!tours || !timeline.activeKeyframe || timeline.eraOverrideId) return;
    const idx = tours.eras.findIndex((e) => e.id === timeline.activeKeyframe?.era_id);
    if (idx >= 0) setEraPos(idx * 100);
  }, [tours, timeline.activeKeyframe, timeline.eraOverrideId]);

  useEffect(() => {
    mixerRef.current = new AmbientMixer();
    const onVisibility = () => {
      if (document.hidden) {
        dispatch({ type: 'PAUSE' });
        mixerRef.current?.suspend();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      mixerRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    mixerRef.current?.setPlaying(
      timeline.status === 'playing',
      activeNode?.ambient_gain ?? 0.14,
    );
  }, [timeline.status, activeNode?.ambient_gain]);

  useEffect(() => {
    if (timeline.status !== 'playing' || !activeNode || !timings) {
      clockStartRef.current = null;
      return;
    }
    clockStartRef.current = { wallMs: performance.now(), timelineMs: timeline.currentTimeMs };
    let rafId = 0;
    const step = (now: number) => {
      if (!clockStartRef.current) return;
      const elapsed = now - clockStartRef.current.wallMs;
      dispatch({
        type: 'TICK_CLOCK',
        timeMs: clockStartRef.current.timelineMs + elapsed,
        node: activeNode,
        timings,
      });
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [timeline.status, activeNode, timings, timeline.nodeId, timeline.lang]);

  const loadNode = useCallback(
    async (targetStopId: string, targetNodeId: string, startMs = 0, autoPlay = true) => {
      const targetStop =
        stop && stop.stop_id === targetStopId ? stop : await fetchStop(targetStopId);
      const targetNode =
        targetStop.nodes.find((n) => n.id === targetNodeId) ?? targetStop.nodes[0];
      const targetTimings = await fetchTimings(targetNode.audio[lang].timings);
      setStop(targetStop);
      setTimings(targetTimings);
      setPromotedHotspot(targetNode.hotspots[0] ?? null);
      setStageMode('map');
      dispatch({
        type: 'LOAD_NODE',
        stopId: targetStop.stop_id,
        node: targetNode,
        timings: targetTimings,
        lang,
        startTimeMs: startMs,
        autoPlay,
      });
    },
    [lang, stop],
  );

  const handleToggleLang = useCallback(async () => {
    const nextLang: Lang = lang === 'cs' ? 'en' : 'cs';
    try {
      localStorage.setItem('kroky-lang', nextLang);
    } catch {
      // ignore
    }
    document.documentElement.lang = nextLang;
    setLang(nextLang);
    if (!activeNode) return;
    const nextTimings = await fetchTimings(activeNode.audio[nextLang].timings);
    setTimings(nextTimings);
    dispatch({
      type: 'SWITCH_LANG',
      lang: nextLang,
      node: activeNode,
      timings: nextTimings,
    });
    if (clockStartRef.current) {
      clockStartRef.current = { wallMs: performance.now(), timelineMs: timeline.currentTimeMs };
    }
  }, [activeNode, lang, timeline.currentTimeMs]);

  const handleTogglePlay = useCallback(() => {
    if (timeline.status === 'playing') {
      dispatch({ type: 'PAUSE' });
    } else {
      mixerRef.current?.unlock();
      dispatch({ type: 'PLAY', unlockAudio: true });
    }
  }, [timeline.status]);

  const handleSeekCue = useCallback(
    (cueId: string) => {
      if (!activeNode || !timings) return;
      dispatch({ type: 'SEEK_CUE', cueId, node: activeNode, timings });
      const target = timings.cues.find((c) => c.id === cueId);
      if (target && clockStartRef.current) {
        clockStartRef.current = { wallMs: performance.now(), timelineMs: target.start_ms };
      }
    },
    [activeNode, timings],
  );

  const handleSkipCue = useCallback(
    (delta: number) => {
      if (!timings || timings.cues.length === 0) return;
      const idx = Math.max(
        0,
        timings.cues.findIndex((c) => c.id === timeline.activeCueId),
      );
      const nextIdx = Math.max(0, Math.min(timings.cues.length - 1, idx + delta));
      handleSeekCue(timings.cues[nextIdx].id);
    },
    [handleSeekCue, timeline.activeCueId, timings],
  );

  const handleSeekMs = useCallback(
    (ms: number) => {
      if (!activeNode || !timings) return;
      dispatch({ type: 'SEEK_MS', timeMs: ms, node: activeNode, timings });
      if (clockStartRef.current) {
        clockStartRef.current = { wallMs: performance.now(), timelineMs: ms };
      }
    },
    [activeNode, timings],
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mixerRef.current?.unlock();
      mixerRef.current?.setMuted(next, timeline.status === 'playing', activeNode?.ambient_gain ?? 0.14);
      return next;
    });
  }, [activeNode?.ambient_gain, timeline.status]);

  const handleChangeEraPos = useCallback(
    (pos: number) => {
      setEraPos(pos);
      if (!tours) return;
      const nearest = tours.eras[Math.round(pos / 100)];
      if (nearest) dispatch({ type: 'SET_ERA_OVERRIDE', eraId: nearest.id });
    },
    [tours],
  );

  const handlePromoteHotspot = useCallback((hs: Hotspot) => {
    setPromotedHotspot(hs);
    setStageMode('visual');
    setSheetSnap('story');
    if (typeof window !== 'undefined' && window.innerWidth < 960) {
      setDrawerOpen(false);
    }
  }, []);

  const handleSelectLandmark = useCallback(
    (lm: MapLandmark) => {
      if (!stop) return;
      if (lm.jump_node_id && lm.jump_node_id !== timeline.nodeId) {
        void loadNode(stop.stop_id, lm.jump_node_id, 0, false);
        return;
      }
      if (lm.jump_cue_id) {
        handleSeekCue(lm.jump_cue_id);
      }
      if (lm.hotspot_id) {
        const hs = stop.nodes.flatMap((n) => n.hotspots).find((h) => h.id === lm.hotspot_id);
        if (hs) setPromotedHotspot(hs);
      }
    },
    [handleSeekCue, loadNode, stop, timeline.nodeId],
  );

  const handleJumpToHit = useCallback(
    (hit: SearchHit) => {
      void loadNode(hit.stop_id, hit.node_id, hit.timestamp_ms, false);
    },
    [loadNode],
  );

  const handleCycleSnap = useCallback(() => {
    setSheetSnap((s) => (s === 'story' ? 'full' : 'story'));
  }, []);

  useEffect(() => {
    if (view === 'compare') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') {
          setExploreTab(null);
          setStageMode('map');
        }
        return;
      }
      if (e.key === 'Escape') {
        if (exploreTab) setExploreTab(null);
        else if (stageMode === 'visual') setStageMode('map');
        else if (drawerOpen && window.innerWidth < 960) setDrawerOpen(false);
      } else if (e.key.toLowerCase() === 'b') {
        setDrawerOpen((v) => !v);
      } else if (e.key === ' ') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        handleSkipCue(-1);
      } else if (e.key === 'ArrowRight') {
        handleSkipCue(1);
      } else if (e.key.toLowerCase() === 'm') {
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, exploreTab, handleSkipCue, handleToggleMute, handleTogglePlay, stageMode, view]);

  if (view === 'compare') {
    return (
      <Suspense
        fallback={
          <main class="status-screen">
            <p>{lang === 'cs' ? 'Načítám srovnání dat…' : 'Loading comparison view…'}</p>
          </main>
        }
      >
        <ComparePage
          lang={lang}
          onToggleLang={() => void handleToggleLang()}
          onBack={() => navigate('atlas')}
        />
      </Suspense>
    );
  }

  if (error) {
    return (
      <main class="status-screen">
        <h1>Kroky Hradištěm</h1>
        <p>{error}</p>
      </main>
    );
  }

  if (!tours || !stop || !activeNode || !timings) {
    return (
      <main class="status-screen">
        <h1 style={{ fontFamily: 'var(--font-editorial)', margin: 0 }}>Kroky Hradištěm</h1>
        <p style={{ color: 'var(--uh-muted)' }}>
          {lang === 'cs' ? 'Načítám archivní mapy města…' : 'Loading archival maps…'}
        </p>
      </main>
    );
  }

  return (
    <div class="app-shell">
      <div class={`workspace-grid ${drawerOpen ? 'drawer-open' : ''}`}>
        <MapStage
          lang={lang}
          brandTitle={tours.title[lang]}
          eras={tours.eras}
          landmarks={stop.map_landmarks ?? []}
          hotspots={activeNode.hotspots}
          eraPos={eraPos}
          onChangeEraPos={handleChangeEraPos}
          stageMode={stageMode}
          onSetStageMode={setStageMode}
          promotedHotspot={promotedHotspot}
          onSelectHotspot={setPromotedHotspot}
          activeKeyframe={timeline.activeKeyframe}
          onSelectLandmark={handleSelectLandmark}
          drawerOpen={drawerOpen}
          onToggleDrawer={() => setDrawerOpen((v) => !v)}
          onOpenSearch={() => setExploreTab('search')}
          onOpenEvents={() => setExploreTab('events')}
          onOpenCompare={() => navigate('compare')}
          onToggleLang={() => void handleToggleLang()}
        />

        <StoryDrawer
          lang={lang}
          stop={stop}
          node={activeNode}
          timings={timings}
          activeCueId={timeline.activeCueId}
          selectedHotspotId={stageMode === 'visual' ? promotedHotspot?.id ?? null : null}
          open={drawerOpen}
          sheetSnap={sheetSnap}
          onCycleSnap={handleCycleSnap}
          onSetSnap={setSheetSnap}
          onClose={() => setDrawerOpen(false)}
          onSeekCue={handleSeekCue}
          onPromoteHotspot={handlePromoteHotspot}
          onChooseBranch={(targetId) => void loadNode(stop.stop_id, targetId, 0, true)}
          onReturnToEntry={() => void loadNode(stop.stop_id, stop.entry_node_id, 0, false)}
        />
      </div>

      <PlayerBar
        lang={lang}
        node={activeNode}
        timings={timings}
        status={timeline.status}
        currentTimeMs={timeline.currentTimeMs}
        durationMs={timeline.durationMs}
        muted={muted}
        onTogglePlay={handleTogglePlay}
        onPrevCue={() => handleSkipCue(-1)}
        onNextCue={() => handleSkipCue(1)}
        onSeekMs={handleSeekMs}
        onToggleMute={handleToggleMute}
      />

      {exploreTab && (
        <Suspense fallback={null}>
          <ExploreModal
            lang={lang}
            initialTab={exploreTab}
            onJumpToHit={handleJumpToHit}
            onClose={() => setExploreTab(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
