use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    Cs,
    En,
}

impl Lang {
    pub fn as_str(self) -> &'static str {
        match self {
            Lang::Cs => "cs",
            Lang::En => "en",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LocalizedText {
    pub cs: String,
    pub en: String,
}

impl LocalizedText {
    pub fn get(&self, lang: Lang) -> &str {
        match lang {
            Lang::Cs => &self.cs,
            Lang::En => &self.en,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, Default)]
pub struct OptionalLocalizedText {
    #[serde(default)]
    pub cs: Option<String>,
    #[serde(default)]
    pub en: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Citation {
    pub id: String,
    pub title: String,
    pub publisher: String,
    #[serde(default)]
    pub year: Option<u16>,
    #[serde(default)]
    pub url: Option<String>,
    pub license: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct EraLayer {
    pub id: String,
    pub year: u16,
    pub label: LocalizedText,
    pub layer_asset: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RoutePreset {
    pub id: String,
    pub label: LocalizedText,
    pub stop_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct StopEntry {
    pub id: String,
    pub file: String,
    pub order: u32,
    #[serde(default)]
    pub is_vertical_slice: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct TourManifest {
    pub schema_version: u32,
    pub tour_id: String,
    pub title: LocalizedText,
    pub default_era_id: String,
    pub eras: Vec<EraLayer>,
    pub route_presets: Vec<RoutePreset>,
    pub stops: Vec<StopEntry>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MapAnchor {
    pub x: f64,
    pub y: f64,
    pub default_zoom: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CameraTarget {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AudioTrack {
    #[serde(default)]
    pub opus: Option<String>,
    #[serde(default)]
    pub aac: Option<String>,
    pub timings: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct LocalizedAudio {
    pub cs: AudioTrack,
    pub en: AudioTrack,
}

impl LocalizedAudio {
    pub fn get(&self, lang: Lang) -> &AudioTrack {
        match lang {
            Lang::Cs => &self.cs,
            Lang::En => &self.en,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct StoryCue {
    pub id: String,
    pub text: LocalizedText,
    #[serde(default)]
    pub tts_text: OptionalLocalizedText,
    #[serde(default)]
    pub search_terms: Vec<String>,
    #[serde(default)]
    pub citation_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MapKeyframe {
    pub at_cue_id: String,
    pub era_id: String,
    pub era_blend: f64,
    pub camera: CameraTarget,
    pub transition_ms: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Model3dProvider {
    Sketchfab,
    Glb,
    Mapy,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MapLandmark {
    pub id: String,
    #[serde(default)]
    pub number: Option<String>,
    pub x: f64,
    pub y: f64,
    pub era_id: String,
    pub label: LocalizedText,
    pub summary: LocalizedText,
    #[serde(default)]
    pub jump_node_id: Option<String>,
    #[serde(default)]
    pub jump_cue_id: Option<String>,
    #[serde(default)]
    pub hotspot_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Hotspot {
    Callout {
        id: String,
        at_cue_id: String,
        label: LocalizedText,
        body: LocalizedText,
        #[serde(default)]
        citation_ids: Vec<String>,
    },
    ThenNow {
        id: String,
        at_cue_id: String,
        label: LocalizedText,
        before_asset: String,
        after_asset: String,
        #[serde(default)]
        thumb_asset: Option<String>,
        before_label: LocalizedText,
        after_label: LocalizedText,
        attribution: String,
        license: String,
        #[serde(default)]
        citation_ids: Vec<String>,
    },
    Cutaway {
        id: String,
        at_cue_id: String,
        label: LocalizedText,
        svg_asset: String,
        #[serde(default)]
        thumb_asset: Option<String>,
        description: LocalizedText,
        attribution: String,
        license: String,
        #[serde(default)]
        citation_ids: Vec<String>,
    },
    #[serde(rename = "model_3d")]
    Model3d {
        id: String,
        at_cue_id: String,
        label: LocalizedText,
        provider: Model3dProvider,
        #[serde(default)]
        embed_url: Option<String>,
        #[serde(default)]
        source_url: Option<String>,
        #[serde(default)]
        glb_asset: Option<String>,
        poster_asset: String,
        #[serde(default)]
        thumb_asset: Option<String>,
        description: LocalizedText,
        attribution: String,
        license: String,
        #[serde(default)]
        citation_ids: Vec<String>,
    },
}

impl Hotspot {
    pub fn id(&self) -> &str {
        match self {
            Hotspot::Callout { id, .. }
            | Hotspot::ThenNow { id, .. }
            | Hotspot::Cutaway { id, .. }
            | Hotspot::Model3d { id, .. } => id,
        }
    }

    pub fn at_cue_id(&self) -> &str {
        match self {
            Hotspot::Callout { at_cue_id, .. }
            | Hotspot::ThenNow { at_cue_id, .. }
            | Hotspot::Cutaway { at_cue_id, .. }
            | Hotspot::Model3d { at_cue_id, .. } => at_cue_id,
        }
    }

    pub fn label(&self) -> &LocalizedText {
        match self {
            Hotspot::Callout { label, .. }
            | Hotspot::ThenNow { label, .. }
            | Hotspot::Cutaway { label, .. }
            | Hotspot::Model3d { label, .. } => label,
        }
    }

    pub fn citation_ids(&self) -> &[String] {
        match self {
            Hotspot::Callout { citation_ids, .. }
            | Hotspot::ThenNow { citation_ids, .. }
            | Hotspot::Cutaway { citation_ids, .. }
            | Hotspot::Model3d { citation_ids, .. } => citation_ids,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BranchChoice {
    pub id: String,
    pub target_node_id: String,
    pub label: LocalizedText,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct StoryNode {
    pub id: String,
    pub title: LocalizedText,
    pub audio: LocalizedAudio,
    #[serde(default)]
    pub ambient_track_id: Option<String>,
    #[serde(default = "default_ambient_gain")]
    pub ambient_gain: f64,
    pub cues: Vec<StoryCue>,
    pub keyframes: Vec<MapKeyframe>,
    #[serde(default)]
    pub hotspots: Vec<Hotspot>,
    #[serde(default)]
    pub choices: Vec<BranchChoice>,
}

fn default_ambient_gain() -> f64 {
    0.18
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct StopGraph {
    pub schema_version: u32,
    pub stop_id: String,
    pub title: LocalizedText,
    pub summary: LocalizedText,
    pub map_anchor: MapAnchor,
    pub default_era_id: String,
    pub entry_node_id: String,
    pub estimated_duration_sec: u32,
    pub citations: Vec<Citation>,
    #[serde(default)]
    pub map_landmarks: Vec<MapLandmark>,
    pub nodes: Vec<StoryNode>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CompareItem {
    pub id: String,
    pub title: LocalizedText,
    pub used_in: LocalizedText,
    pub notes: LocalizedText,
    pub attribution: String,
    pub license: String,
    pub source_url: String,
    pub raw_asset: String,
    pub raw_format: String,
    pub raw_width: u32,
    pub raw_height: u32,
    pub raw_bytes: u64,
    pub web_asset: String,
    pub web_format: String,
    pub web_width: u32,
    pub web_height: u32,
    pub web_bytes: u64,
    pub thumb_asset: String,
    pub thumb_bytes: u64,
    pub savings_pct: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CompareManifest {
    pub schema_version: u32,
    pub total_raw_bytes: u64,
    pub total_web_bytes: u64,
    pub total_thumb_bytes: u64,
    pub overall_savings_pct: f64,
    pub items: Vec<CompareItem>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TimingsMode {
    TimedTranscript,
    TtsAudio,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct CueTiming {
    pub id: String,
    pub start_ms: u64,
    pub end_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct NodeTimings {
    pub schema_version: u32,
    pub stop_id: String,
    pub node_id: String,
    pub lang: Lang,
    pub mode: TimingsMode,
    pub duration_ms: u64,
    #[serde(default)]
    pub generator: Option<String>,
    #[serde(default)]
    pub license: Option<String>,
    pub cues: Vec<CueTiming>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct KnowledgeSnippet {
    pub id: String,
    pub stop_id: String,
    pub node_id: String,
    pub cue_id: String,
    pub title: LocalizedText,
    pub excerpt: LocalizedText,
    #[serde(default)]
    pub search_terms: Vec<String>,
    #[serde(default)]
    pub citation_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct KnowledgeFile {
    pub schema_version: u32,
    pub snippets: Vec<KnowledgeSnippet>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SeedEvent {
    pub external_uid: String,
    pub title: LocalizedText,
    pub description: LocalizedText,
    pub venue: String,
    pub start_at: String,
    #[serde(default)]
    pub end_at: Option<String>,
    pub category: String,
    #[serde(default)]
    pub url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SeedEventsFile {
    pub schema_version: u32,
    pub events: Vec<SeedEvent>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SearchEvalCase {
    pub id: String,
    pub query: String,
    pub lang: Lang,
    pub expected_stop_id: String,
    pub expected_node_id: String,
    #[serde(default)]
    pub expected_cue_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct SearchEvalFile {
    pub schema_version: u32,
    pub cases: Vec<SearchEvalCase>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SearchRequest {
    pub query: String,
    #[serde(default = "default_lang")]
    pub lang: Lang,
    #[serde(default = "default_search_limit")]
    pub limit: usize,
}

fn default_lang() -> Lang {
    Lang::Cs
}

fn default_search_limit() -> usize {
    5
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchSignals {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fts_rank: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vec_rank: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub stop_id: String,
    pub node_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cue_id: Option<String>,
    pub timestamp_ms: u64,
    pub kind: String,
    pub title: String,
    pub excerpt: String,
    pub citations: Vec<String>,
    pub score: f64,
    pub signals: SearchSignals,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchResponse {
    pub mode: String,
    pub query_ms: f64,
    pub results: Vec<SearchHit>,
}

/// API summary returned by `GET /api/tours`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StopSummary {
    pub id: String,
    pub order: u32,
    pub is_vertical_slice: bool,
    pub title: LocalizedText,
    pub summary: LocalizedText,
    pub map_anchor: MapAnchor,
    pub default_era_id: String,
    pub estimated_duration_sec: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToursResponse {
    pub tour_id: String,
    pub title: LocalizedText,
    pub default_era_id: String,
    pub eras: Vec<EraLayer>,
    pub route_presets: Vec<RoutePreset>,
    pub stops: Vec<StopSummary>,
}

/// Normalized event item returned by `GET /api/events`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CityEventDto {
    pub source_id: String,
    pub external_uid: String,
    pub title: LocalizedText,
    pub description: LocalizedText,
    pub venue: String,
    pub category: String,
    pub start_at: String,
    pub end_at: Option<String>,
    pub url: Option<String>,
}
