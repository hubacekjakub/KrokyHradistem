export type Lang = 'cs' | 'en';

export interface LocalizedText {
  cs: string;
  en: string;
}

export interface Citation {
  id: string;
  title: string;
  publisher: string;
  year?: number | null;
  url?: string | null;
  license: string;
}

export interface EraLayer {
  id: string;
  year: number;
  label: LocalizedText;
  layer_asset: string;
}

export interface RoutePreset {
  id: string;
  label: LocalizedText;
  stop_ids: string[];
}

export interface MapAnchor {
  x: number;
  y: number;
  default_zoom: number;
}

export interface CameraTarget {
  x: number;
  y: number;
  zoom: number;
}

export interface StopSummary {
  id: string;
  order: number;
  is_vertical_slice: boolean;
  title: LocalizedText;
  summary: LocalizedText;
  map_anchor: MapAnchor;
  default_era_id: string;
  estimated_duration_sec: number;
}

export interface ToursResponse {
  tour_id: string;
  title: LocalizedText;
  default_era_id: string;
  eras: EraLayer[];
  route_presets: RoutePreset[];
  stops: StopSummary[];
}

export interface AudioTrack {
  opus?: string | null;
  aac?: string | null;
  timings: string;
}

export interface StoryCue {
  id: string;
  text: LocalizedText;
  search_terms: string[];
  citation_ids: string[];
}

export interface MapKeyframe {
  at_cue_id: string;
  era_id: string;
  era_blend: number;
  camera: CameraTarget;
  transition_ms: number;
}

export interface MapLandmark {
  id: string;
  number?: string | null;
  x: number;
  y: number;
  era_id: string;
  label: LocalizedText;
  summary: LocalizedText;
  jump_node_id?: string | null;
  jump_cue_id?: string | null;
  hotspot_id?: string | null;
}

export type Hotspot =
  | {
      kind: 'callout';
      id: string;
      at_cue_id: string;
      label: LocalizedText;
      body: LocalizedText;
      citation_ids: string[];
    }
  | {
      kind: 'then_now';
      id: string;
      at_cue_id: string;
      label: LocalizedText;
      before_asset: string;
      after_asset: string;
      thumb_asset?: string | null;
      before_label: LocalizedText;
      after_label: LocalizedText;
      attribution: string;
      license: string;
      citation_ids: string[];
    }
  | {
      kind: 'cutaway';
      id: string;
      at_cue_id: string;
      label: LocalizedText;
      svg_asset: string;
      thumb_asset?: string | null;
      description: LocalizedText;
      attribution: string;
      license: string;
      citation_ids: string[];
    }
  | {
      kind: 'model_3d';
      id: string;
      at_cue_id: string;
      label: LocalizedText;
      provider: 'sketchfab' | 'glb' | 'mapy';
      embed_url?: string | null;
      source_url?: string | null;
      glb_asset?: string | null;
      poster_asset: string;
      thumb_asset?: string | null;
      description: LocalizedText;
      attribution: string;
      license: string;
      citation_ids: string[];
    };

export interface BranchChoice {
  id: string;
  target_node_id: string;
  label: LocalizedText;
}

export interface StoryNode {
  id: string;
  title: LocalizedText;
  audio: { cs: AudioTrack; en: AudioTrack };
  ambient_track_id?: string | null;
  ambient_gain: number;
  cues: StoryCue[];
  keyframes: MapKeyframe[];
  hotspots: Hotspot[];
  choices: BranchChoice[];
}

export interface StopGraph {
  schema_version: number;
  stop_id: string;
  title: LocalizedText;
  summary: LocalizedText;
  map_anchor: MapAnchor;
  default_era_id: string;
  entry_node_id: string;
  estimated_duration_sec: number;
  citations: Citation[];
  map_landmarks?: MapLandmark[];
  nodes: StoryNode[];
}

export interface CompareItem {
  id: string;
  title: LocalizedText;
  used_in: LocalizedText;
  notes: LocalizedText;
  attribution: string;
  license: string;
  source_url: string;
  raw_asset: string;
  raw_format: string;
  raw_width: number;
  raw_height: number;
  raw_bytes: number;
  web_asset: string;
  web_format: string;
  web_width: number;
  web_height: number;
  web_bytes: number;
  thumb_asset: string;
  thumb_bytes: number;
  savings_pct: number;
}

export interface CompareManifest {
  schema_version: number;
  total_raw_bytes: number;
  total_web_bytes: number;
  total_thumb_bytes: number;
  overall_savings_pct: number;
  items: CompareItem[];
}

export interface CueTiming {
  id: string;
  start_ms: number;
  end_ms: number;
}

export interface NodeTimings {
  schema_version: number;
  stop_id: string;
  node_id: string;
  lang: Lang;
  mode: 'timed_transcript' | 'tts_audio';
  duration_ms: number;
  generator?: string | null;
  license?: string | null;
  cues: CueTiming[];
}

export interface SearchHit {
  stop_id: string;
  node_id: string;
  cue_id?: string | null;
  timestamp_ms: number;
  kind: string;
  title: string;
  excerpt: string;
  citations: string[];
  score: number;
}

export interface SearchResponse {
  mode: string;
  query_ms: number;
  results: SearchHit[];
}

export interface CityEventDto {
  source_id: string;
  external_uid: string;
  title: LocalizedText;
  description: LocalizedText;
  venue: string;
  category: string;
  start_at: string;
  end_at?: string | null;
  url?: string | null;
}
