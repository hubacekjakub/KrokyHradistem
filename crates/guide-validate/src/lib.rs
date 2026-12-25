use anyhow::{bail, Context, Result};
use guide_common::{
    CompareManifest, EraLayer, Hotspot, KnowledgeFile, Lang, LocalizedText, MapAnchor,
    Model3dProvider, NodeTimings, RoutePreset, SearchEvalFile, SeedEventsFile, StopGraph,
    TourManifest,
};
use schemars::schema_for;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct LoadedContent {
    pub manifest: TourManifest,
    pub stops: HashMap<String, StopGraph>,
    pub timings: HashMap<(String, String, Lang), NodeTimings>,
    pub knowledge: Vec<KnowledgeFile>,
    pub seed_events: SeedEventsFile,
    pub compare_manifest: Option<CompareManifest>,
    pub search_eval: Option<SearchEvalFile>,
}

#[derive(Debug, Clone, Serialize)]
pub struct StaticExportSummary {
    pub stops_exported: usize,
    pub search_docs: usize,
    pub events_exported: usize,
    pub assets_copied: usize,
    pub has_compare: bool,
}

#[derive(Debug, Serialize)]
struct StaticStopSummary {
    id: String,
    order: u32,
    is_vertical_slice: bool,
    title: LocalizedText,
    summary: LocalizedText,
    map_anchor: MapAnchor,
    default_era_id: String,
    estimated_duration_sec: u32,
}

#[derive(Debug, Serialize)]
struct StaticToursResponse {
    tour_id: String,
    title: LocalizedText,
    default_era_id: String,
    eras: Vec<EraLayer>,
    route_presets: Vec<RoutePreset>,
    stops: Vec<StaticStopSummary>,
}

#[derive(Debug, Serialize)]
struct StaticCityEventDto {
    source_id: String,
    external_uid: String,
    title: LocalizedText,
    description: LocalizedText,
    venue: String,
    category: String,
    start_at: String,
    end_at: Option<String>,
    url: Option<String>,
}

#[derive(Debug, Serialize)]
struct StaticEventsResponse {
    events: Vec<StaticCityEventDto>,
}

#[derive(Debug, Serialize)]
struct StaticSearchDoc {
    kind: &'static str,
    stop_id: String,
    node_id: String,
    cue_id: Option<String>,
    lang: Lang,
    timestamp_ms: u64,
    title: String,
    search_terms: String,
    excerpt: String,
    citations: Vec<String>,
}

#[derive(Debug, Serialize)]
struct StaticSearchIndex {
    schema_version: u32,
    docs: Vec<StaticSearchDoc>,
}

fn ensure_non_empty(label: &str, value: &str) -> Result<()> {
    if value.trim().is_empty() {
        bail!("{label} must not be empty");
    }
    Ok(())
}

fn ensure_localized(label: &str, text: &LocalizedText) -> Result<()> {
    ensure_non_empty(&format!("{label}.cs"), &text.cs)?;
    ensure_non_empty(&format!("{label}.en"), &text.en)?;
    Ok(())
}

fn ensure_asset_exists(assets_dir: &Path, rel: &str, label: &str) -> Result<PathBuf> {
    if rel.trim().is_empty() || rel.contains("..") || rel.starts_with('/') {
        bail!("{label} has invalid relative asset path: '{rel}'");
    }
    let full = assets_dir.join(rel);
    if !full.is_file() {
        bail!("{label} references missing asset: '{}' ({})", rel, full.display());
    }
    Ok(full)
}

fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> Result<T> {
    let raw = fs::read_to_string(path)
        .with_context(|| format!("failed to read {}", path.display()))?;
    serde_json::from_str(&raw).with_context(|| format!("failed to parse JSON {}", path.display()))
}

fn check_dag(stop: &StopGraph) -> Result<()> {
    let node_map: HashMap<&str, &guide_common::StoryNode> =
        stop.nodes.iter().map(|n| (n.id.as_str(), n)).collect();

    if !node_map.contains_key(stop.entry_node_id.as_str()) {
        bail!(
            "stop '{}': entry_node_id '{}' not found in nodes",
            stop.stop_id,
            stop.entry_node_id
        );
    }

    // Validate all choice targets exist
    for node in &stop.nodes {
        for choice in &node.choices {
            if !node_map.contains_key(choice.target_node_id.as_str()) {
                bail!(
                    "stop '{}' node '{}' choice '{}': unknown target_node_id '{}'",
                    stop.stop_id,
                    node.id,
                    choice.id,
                    choice.target_node_id
                );
            }
        }
    }

    // Reachability DFS + cycle detection
    let mut visited = HashSet::new();
    let mut stack = HashSet::new();

    fn dfs<'a>(
        node_id: &'a str,
        node_map: &HashMap<&'a str, &'a guide_common::StoryNode>,
        visited: &mut HashSet<&'a str>,
        stack: &mut HashSet<&'a str>,
        stop_id: &str,
    ) -> Result<()> {
        if stack.contains(node_id) {
            bail!("stop '{stop_id}': cycle detected involving node '{node_id}'");
        }
        if visited.contains(node_id) {
            return Ok(());
        }
        stack.insert(node_id);
        let node = node_map[node_id];
        for choice in &node.choices {
            dfs(choice.target_node_id.as_str(), node_map, visited, stack, stop_id)?;
        }
        stack.remove(node_id);
        visited.insert(node_id);
        Ok(())
    }

    dfs(
        stop.entry_node_id.as_str(),
        &node_map,
        &mut visited,
        &mut stack,
        &stop.stop_id,
    )?;

    for node in &stop.nodes {
        if !visited.contains(node.id.as_str()) {
            bail!(
                "stop '{}': orphan unreachable node '{}'",
                stop.stop_id,
                node.id
            );
        }
    }

    Ok(())
}

fn validate_timings(
    node: &guide_common::StoryNode,
    timings: &NodeTimings,
    stop_id: &str,
    lang: Lang,
) -> Result<()> {
    if timings.stop_id != stop_id || timings.node_id != node.id || timings.lang != lang {
        bail!(
            "timings header mismatch for stop='{}' node='{}' lang='{}' (got '{}'/'{}'/'{}')",
            stop_id,
            node.id,
            lang.as_str(),
            timings.stop_id,
            timings.node_id,
            timings.lang.as_str()
        );
    }

    if node.cues.len() != timings.cues.len() {
        bail!(
            "stop '{}' node '{}' ({}): cue count mismatch (story={}, timings={})",
            stop_id,
            node.id,
            lang.as_str(),
            node.cues.len(),
            timings.cues.len()
        );
    }

    let mut prev_end = 0u64;
    for (idx, (cue, timing)) in node.cues.iter().zip(timings.cues.iter()).enumerate() {
        if cue.id != timing.id {
            bail!(
                "stop '{}' node '{}' ({}) cue #{}: id mismatch (story='{}', timings='{}')",
                stop_id,
                node.id,
                lang.as_str(),
                idx,
                cue.id,
                timing.id
            );
        }
        if timing.start_ms >= timing.end_ms {
            bail!(
                "stop '{}' node '{}' ({}) cue '{}': start_ms ({}) must be < end_ms ({})",
                stop_id,
                node.id,
                lang.as_str(),
                cue.id,
                timing.start_ms,
                timing.end_ms
            );
        }
        if idx > 0 && timing.start_ms < prev_end {
            bail!(
                "stop '{}' node '{}' ({}) cue '{}': overlaps previous cue (start_ms={} < prev_end={})",
                stop_id,
                node.id,
                lang.as_str(),
                cue.id,
                timing.start_ms,
                prev_end
            );
        }
        if timing.end_ms > timings.duration_ms {
            bail!(
                "stop '{}' node '{}' ({}) cue '{}': end_ms ({}) exceeds duration_ms ({})",
                stop_id,
                node.id,
                lang.as_str(),
                cue.id,
                timing.end_ms,
                timings.duration_ms
            );
        }
        prev_end = timing.end_ms;
    }

    Ok(())
}

/// Validate the entire `content/` and `assets/` tree and return loaded data on success.
pub fn validate_workspace(content_dir: &Path, assets_dir: &Path) -> Result<LoadedContent> {
    let manifest_path = content_dir.join("tours").join("tour.json");
    let manifest: TourManifest = read_json(&manifest_path)?;
    ensure_localized("tour.title", &manifest.title)?;

    if manifest.eras.is_empty() {
        bail!("tour.json must define at least one era");
    }

    let mut era_ids = HashSet::new();
    for era in &manifest.eras {
        ensure_non_empty("era.id", &era.id)?;
        if !era_ids.insert(era.id.clone()) {
            bail!("duplicate era id '{}'", era.id);
        }
        ensure_localized(&format!("era.{}.label", era.id), &era.label)?;
        ensure_asset_exists(assets_dir, &era.layer_asset, &format!("era.{}.layer_asset", era.id))?;
    }

    if !era_ids.contains(&manifest.default_era_id) {
        bail!("tour.default_era_id '{}' not found in eras", manifest.default_era_id);
    }

    let stop_ids_in_manifest: HashSet<String> =
        manifest.stops.iter().map(|s| s.id.clone()).collect();
    if stop_ids_in_manifest.is_empty() {
        bail!("tour.json must include at least one stop");
    }

    for preset in &manifest.route_presets {
        ensure_localized(&format!("preset.{}.label", preset.id), &preset.label)?;
        for sid in &preset.stop_ids {
            if !stop_ids_in_manifest.contains(sid) {
                bail!(
                    "route preset '{}' references unknown stop_id '{}'",
                    preset.id,
                    sid
                );
            }
        }
    }

    let mut stops = HashMap::new();
    let mut timings_map = HashMap::new();
    let mut cue_index: HashMap<(String, String, String), ()> = HashMap::new();

    for entry in &manifest.stops {
        let stop_path = content_dir.join("tours").join(&entry.file);
        let stop: StopGraph = read_json(&stop_path)?;

        if stop.stop_id != entry.id {
            bail!(
                "stop file '{}' has stop_id '{}' != manifest id '{}'",
                entry.file,
                stop.stop_id,
                entry.id
            );
        }
        ensure_localized(&format!("stop.{}.title", stop.stop_id), &stop.title)?;
        ensure_localized(&format!("stop.{}.summary", stop.stop_id), &stop.summary)?;

        if !era_ids.contains(&stop.default_era_id) {
            bail!(
                "stop '{}': unknown default_era_id '{}'",
                stop.stop_id,
                stop.default_era_id
            );
        }

        let mut citation_ids = HashSet::new();
        for cit in &stop.citations {
            ensure_non_empty("citation.id", &cit.id)?;
            ensure_non_empty("citation.title", &cit.title)?;
            ensure_non_empty("citation.publisher", &cit.publisher)?;
            ensure_non_empty("citation.license", &cit.license)?;
            if !citation_ids.insert(cit.id.clone()) {
                bail!("stop '{}': duplicate citation id '{}'", stop.stop_id, cit.id);
            }
        }

        let mut node_ids = HashSet::new();
        for node in &stop.nodes {
            ensure_non_empty("node.id", &node.id)?;
            if !node_ids.insert(node.id.clone()) {
                bail!("stop '{}': duplicate node id '{}'", stop.stop_id, node.id);
            }
            ensure_localized(&format!("node.{}.title", node.id), &node.title)?;
            if node.cues.is_empty() {
                bail!("stop '{}' node '{}': must have at least one cue", stop.stop_id, node.id);
            }

            let mut node_cue_ids = HashSet::new();
            for cue in &node.cues {
                ensure_non_empty("cue.id", &cue.id)?;
                if !node_cue_ids.insert(cue.id.clone()) {
                    bail!(
                        "stop '{}' node '{}': duplicate cue id '{}'",
                        stop.stop_id,
                        node.id,
                        cue.id
                    );
                }
                ensure_localized(
                    &format!("stop.{}.node.{}.cue.{}.text", stop.stop_id, node.id, cue.id),
                    &cue.text,
                )?;
                for cid in &cue.citation_ids {
                    if !citation_ids.contains(cid) {
                        bail!(
                            "stop '{}' node '{}' cue '{}': unknown citation_id '{}'",
                            stop.stop_id,
                            node.id,
                            cue.id,
                            cid
                        );
                    }
                }
                cue_index.insert((stop.stop_id.clone(), node.id.clone(), cue.id.clone()), ());
            }

            // Validate audio & timings for both CS and EN
            for lang in [Lang::Cs, Lang::En] {
                let track = node.audio.get(lang);
                let timings_path = ensure_asset_exists(
                    assets_dir,
                    &track.timings,
                    &format!("stop.{}.node.{}.audio.{}.timings", stop.stop_id, node.id, lang.as_str()),
                )?;
                if let Some(opus) = &track.opus {
                    ensure_asset_exists(
                        assets_dir,
                        opus,
                        &format!("stop.{}.node.{}.audio.{}.opus", stop.stop_id, node.id, lang.as_str()),
                    )?;
                }
                if let Some(aac) = &track.aac {
                    ensure_asset_exists(
                        assets_dir,
                        aac,
                        &format!("stop.{}.node.{}.audio.{}.aac", stop.stop_id, node.id, lang.as_str()),
                    )?;
                }
                let timings: NodeTimings = read_json(&timings_path)?;
                validate_timings(node, &timings, &stop.stop_id, lang)?;
                timings_map.insert((stop.stop_id.clone(), node.id.clone(), lang), timings);
            }

            for kf in &node.keyframes {
                if !node_cue_ids.contains(&kf.at_cue_id) {
                    bail!(
                        "stop '{}' node '{}': keyframe references unknown cue '{}'",
                        stop.stop_id,
                        node.id,
                        kf.at_cue_id
                    );
                }
                if !era_ids.contains(&kf.era_id) {
                    bail!(
                        "stop '{}' node '{}': keyframe references unknown era '{}'",
                        stop.stop_id,
                        node.id,
                        kf.era_id
                    );
                }
            }

            for hs in &node.hotspots {
                ensure_non_empty("hotspot.id", hs.id())?;
                if !node_cue_ids.contains(hs.at_cue_id()) {
                    bail!(
                        "stop '{}' node '{}' hotspot '{}': unknown at_cue_id '{}'",
                        stop.stop_id,
                        node.id,
                        hs.id(),
                        hs.at_cue_id()
                    );
                }
                ensure_localized(
                    &format!("hotspot.{}.label", hs.id()),
                    hs.label(),
                )?;
                for cid in hs.citation_ids() {
                    if !citation_ids.contains(cid) {
                        bail!(
                            "stop '{}' node '{}' hotspot '{}': unknown citation_id '{}'",
                            stop.stop_id,
                            node.id,
                            hs.id(),
                            cid
                        );
                    }
                }
                match hs {
                    Hotspot::Callout { body, .. } => {
                        ensure_localized(&format!("hotspot.{}.body", hs.id()), body)?;
                    }
                    Hotspot::ThenNow {
                        before_asset,
                        after_asset,
                        thumb_asset,
                        before_label,
                        after_label,
                        attribution,
                        license,
                        ..
                    } => {
                        ensure_asset_exists(assets_dir, before_asset, &format!("hotspot.{}.before_asset", hs.id()))?;
                        ensure_asset_exists(assets_dir, after_asset, &format!("hotspot.{}.after_asset", hs.id()))?;
                        if let Some(thumb) = thumb_asset {
                            ensure_asset_exists(assets_dir, thumb, &format!("hotspot.{}.thumb_asset", hs.id()))?;
                        }
                        ensure_localized(&format!("hotspot.{}.before_label", hs.id()), before_label)?;
                        ensure_localized(&format!("hotspot.{}.after_label", hs.id()), after_label)?;
                        ensure_non_empty(&format!("hotspot.{}.attribution", hs.id()), attribution)?;
                        ensure_non_empty(&format!("hotspot.{}.license", hs.id()), license)?;
                    }
                    Hotspot::Cutaway {
                        svg_asset,
                        thumb_asset,
                        description,
                        attribution,
                        license,
                        ..
                    } => {
                        ensure_asset_exists(assets_dir, svg_asset, &format!("hotspot.{}.svg_asset", hs.id()))?;
                        if let Some(thumb) = thumb_asset {
                            ensure_asset_exists(assets_dir, thumb, &format!("hotspot.{}.thumb_asset", hs.id()))?;
                        }
                        ensure_localized(&format!("hotspot.{}.description", hs.id()), description)?;
                        ensure_non_empty(&format!("hotspot.{}.attribution", hs.id()), attribution)?;
                        ensure_non_empty(&format!("hotspot.{}.license", hs.id()), license)?;
                    }
                    Hotspot::Model3d {
                        provider,
                        embed_url,
                        glb_asset,
                        poster_asset,
                        thumb_asset,
                        description,
                        attribution,
                        license,
                        ..
                    } => {
                        ensure_asset_exists(assets_dir, poster_asset, &format!("hotspot.{}.poster_asset", hs.id()))?;
                        if let Some(thumb) = thumb_asset {
                            ensure_asset_exists(assets_dir, thumb, &format!("hotspot.{}.thumb_asset", hs.id()))?;
                        }
                        ensure_localized(&format!("hotspot.{}.description", hs.id()), description)?;
                        ensure_non_empty(&format!("hotspot.{}.attribution", hs.id()), attribution)?;
                        ensure_non_empty(&format!("hotspot.{}.license", hs.id()), license)?;
                        match provider {
                            Model3dProvider::Sketchfab => {
                                let url = embed_url.as_deref().unwrap_or("");
                                if !url.starts_with("https://sketchfab.com/models/") {
                                    bail!(
                                        "hotspot '{}' (sketchfab) must have valid embed_url starting with https://sketchfab.com/models/",
                                        hs.id()
                                    );
                                }
                            }
                            Model3dProvider::Glb => {
                                let glb = glb_asset.as_deref().unwrap_or("");
                                ensure_asset_exists(assets_dir, glb, &format!("hotspot.{}.glb_asset", hs.id()))?;
                            }
                            Model3dProvider::Mapy => {
                                let url = embed_url.as_deref().unwrap_or("");
                                if !url.starts_with("https://mapy.com/")
                                    && !url.starts_with("https://frame.mapy.cz/")
                                {
                                    bail!(
                                        "hotspot '{}' (mapy) must have valid embed_url starting with https://mapy.com/ or https://frame.mapy.cz/",
                                        hs.id()
                                    );
                                }
                            }
                        }
                    }
                }
            }

            for choice in &node.choices {
                ensure_localized(&format!("choice.{}.label", choice.id), &choice.label)?;
            }
        }

        check_dag(&stop)?;
        for lm in &stop.map_landmarks {
            ensure_non_empty("landmark.id", &lm.id)?;
            ensure_localized(&format!("landmark.{}.label", lm.id), &lm.label)?;
            ensure_localized(&format!("landmark.{}.summary", lm.id), &lm.summary)?;
            if !era_ids.contains(&lm.era_id) {
                bail!("stop '{}' landmark '{}': unknown era_id '{}'", stop.stop_id, lm.id, lm.era_id);
            }
            if let Some(nid) = &lm.jump_node_id
                && !node_ids.contains(nid)
            {
                bail!("stop '{}' landmark '{}': unknown jump_node_id '{}'", stop.stop_id, lm.id, nid);
            }
        }
        stops.insert(stop.stop_id.clone(), stop);
    }

    // Optional compare manifest (Lightroom-style /compare telemetry)
    let compare_path = content_dir.join("compare_manifest.json");
    let compare_manifest = if compare_path.is_file() {
        let cm: CompareManifest = read_json(&compare_path)?;
        for item in &cm.items {
            ensure_localized(&format!("compare.{}.title", item.id), &item.title)?;
            ensure_asset_exists(assets_dir, &item.raw_asset, &format!("compare.{}.raw_asset", item.id))?;
            ensure_asset_exists(assets_dir, &item.web_asset, &format!("compare.{}.web_asset", item.id))?;
            ensure_asset_exists(assets_dir, &item.thumb_asset, &format!("compare.{}.thumb_asset", item.id))?;
        }
        Some(cm)
    } else {
        None
    };

    // Validate knowledge snippets
    let mut knowledge = Vec::new();
    let knowledge_dir = content_dir.join("knowledge");
    if knowledge_dir.is_dir() {
        let mut entries: Vec<_> = fs::read_dir(&knowledge_dir)?
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.extension().is_some_and(|ext| ext == "json"))
            .collect();
        entries.sort();

        for path in entries {
            let kf: KnowledgeFile = read_json(&path)?;
            for s in &kf.snippets {
                ensure_non_empty("knowledge.id", &s.id)?;
                ensure_localized(&format!("knowledge.{}.title", s.id), &s.title)?;
                ensure_localized(&format!("knowledge.{}.excerpt", s.id), &s.excerpt)?;
                let key = (s.stop_id.clone(), s.node_id.clone(), s.cue_id.clone());
                if !cue_index.contains_key(&key) {
                    bail!(
                        "knowledge snippet '{}' jump target ({}/{}/{}) does not exist",
                        s.id,
                        s.stop_id,
                        s.node_id,
                        s.cue_id
                    );
                }
            }
            knowledge.push(kf);
        }
    }

    // Validate seeded events
    let seed_path = content_dir.join("events").join("seed.json");
    let seed_events: SeedEventsFile = read_json(&seed_path)?;
    for ev in &seed_events.events {
        ensure_non_empty("event.external_uid", &ev.external_uid)?;
        ensure_localized(&format!("event.{}.title", ev.external_uid), &ev.title)?;
        ensure_localized(&format!("event.{}.description", ev.external_uid), &ev.description)?;
        ensure_non_empty(&format!("event.{}.venue", ev.external_uid), &ev.venue)?;
        ensure_non_empty(&format!("event.{}.start_at", ev.external_uid), &ev.start_at)?;
    }

    // Optional search eval file
    let eval_path = content_dir.join("search_eval.json");
    let search_eval = if eval_path.is_file() {
        let ef: SearchEvalFile = read_json(&eval_path)?;
        Some(ef)
    } else {
        None
    };

    Ok(LoadedContent {
        manifest,
        stops,
        timings: timings_map,
        knowledge,
        seed_events,
        compare_manifest,
        search_eval,
    })
}

/// Export canonical JSON Schemas into `content/schema/`.
pub fn export_schemas(schema_dir: &Path) -> Result<()> {
    fs::create_dir_all(schema_dir)?;
    let schemas: [(&str, String); 6] = [
        ("tour.schema.json", serde_json::to_string_pretty(&schema_for!(TourManifest))?),
        ("stop.schema.json", serde_json::to_string_pretty(&schema_for!(StopGraph))?),
        ("timings.schema.json", serde_json::to_string_pretty(&schema_for!(NodeTimings))?),
        ("knowledge.schema.json", serde_json::to_string_pretty(&schema_for!(KnowledgeFile))?),
        ("events-seed.schema.json", serde_json::to_string_pretty(&schema_for!(SeedEventsFile))?),
        ("search-eval.schema.json", serde_json::to_string_pretty(&schema_for!(SearchEvalFile))?),
    ];
    for (name, content) in schemas {
        fs::write(schema_dir.join(name), content)?;
    }
    Ok(())
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(value)?;
    fs::write(path, json).with_context(|| format!("failed to write {}", path.display()))?;
    Ok(())
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<usize> {
    fs::create_dir_all(dst)?;
    let mut copied = 0usize;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        let src_path = entry.path();
        let dst_path = dst.join(entry.file_name());
        if file_type.is_dir() {
            copied += copy_dir_recursive(&src_path, &dst_path)?;
        } else if file_type.is_file() {
            fs::copy(&src_path, &dst_path).with_context(|| {
                format!("failed to copy {} -> {}", src_path.display(), dst_path.display())
            })?;
            copied += 1;
        }
    }
    Ok(copied)
}

/// Export validated content JSONs, client-side search index, and static assets into `out_dir`.
pub fn export_static_site(
    loaded: &LoadedContent,
    assets_dir: &Path,
    out_dir: &Path,
) -> Result<StaticExportSummary> {
    let data_dir = out_dir.join("data");
    let stops_dir = data_dir.join("stops");
    fs::create_dir_all(&stops_dir)?;

    let mut ordered_entries = loaded.manifest.stops.clone();
    ordered_entries.sort_by_key(|e| e.order);

    let mut stop_summaries = Vec::with_capacity(ordered_entries.len());
    for entry in &ordered_entries {
        let stop = &loaded.stops[&entry.id];
        stop_summaries.push(StaticStopSummary {
            id: stop.stop_id.clone(),
            order: entry.order,
            is_vertical_slice: entry.is_vertical_slice,
            title: stop.title.clone(),
            summary: stop.summary.clone(),
            map_anchor: stop.map_anchor.clone(),
            default_era_id: stop.default_era_id.clone(),
            estimated_duration_sec: stop.estimated_duration_sec,
        });
        write_json(&stops_dir.join(format!("{}.json", stop.stop_id)), stop)?;
    }

    let tours_resp = StaticToursResponse {
        tour_id: loaded.manifest.tour_id.clone(),
        title: loaded.manifest.title.clone(),
        default_era_id: loaded.manifest.default_era_id.clone(),
        eras: loaded.manifest.eras.clone(),
        route_presets: loaded.manifest.route_presets.clone(),
        stops: stop_summaries,
    };
    write_json(&data_dir.join("tours.json"), &tours_resp)?;

    let mut events: Vec<StaticCityEventDto> = loaded
        .seed_events
        .events
        .iter()
        .map(|ev| StaticCityEventDto {
            source_id: "seed".to_string(),
            external_uid: ev.external_uid.clone(),
            title: ev.title.clone(),
            description: ev.description.clone(),
            venue: ev.venue.clone(),
            category: ev.category.clone(),
            start_at: ev.start_at.clone(),
            end_at: ev.end_at.clone(),
            url: ev.url.clone(),
        })
        .collect();
    events.sort_by(|a, b| a.start_at.cmp(&b.start_at));
    let events_exported = events.len();
    write_json(&data_dir.join("events.json"), &StaticEventsResponse { events })?;

    let has_compare = if let Some(cm) = &loaded.compare_manifest {
        write_json(&data_dir.join("compare.json"), cm)?;
        true
    } else {
        false
    };

    let mut docs = Vec::new();
    for entry in &ordered_entries {
        let stop = &loaded.stops[&entry.id];
        for node in &stop.nodes {
            for lang in [Lang::Cs, Lang::En] {
                let timings = &loaded.timings[&(stop.stop_id.clone(), node.id.clone(), lang)];
                let timing_by_cue: HashMap<&str, u64> = timings
                    .cues
                    .iter()
                    .map(|c| (c.id.as_str(), c.start_ms))
                    .collect();

                for cue in &node.cues {
                    let title = format!("{} — {}", stop.title.get(lang), node.title.get(lang));
                    docs.push(StaticSearchDoc {
                        kind: "cue",
                        stop_id: stop.stop_id.clone(),
                        node_id: node.id.clone(),
                        cue_id: Some(cue.id.clone()),
                        lang,
                        timestamp_ms: timing_by_cue.get(cue.id.as_str()).copied().unwrap_or(0),
                        title,
                        search_terms: cue.search_terms.join(" "),
                        excerpt: cue.text.get(lang).to_string(),
                        citations: cue.citation_ids.clone(),
                    });
                }

                for hs in &node.hotspots {
                    let ts = timing_by_cue.get(hs.at_cue_id()).copied().unwrap_or(0);
                    let excerpt = match hs {
                        Hotspot::Callout { body, .. } => body.get(lang).to_string(),
                        Hotspot::Model3d { description, attribution, .. } => {
                            format!("{} ({})", description.get(lang), attribution)
                        }
                        Hotspot::ThenNow { before_label, after_label, attribution, .. } => {
                            format!(
                                "{} — {} / {} ({})",
                                hs.label().get(lang),
                                before_label.get(lang),
                                after_label.get(lang),
                                attribution
                            )
                        }
                        Hotspot::Cutaway { description, .. } => description.get(lang).to_string(),
                    };
                    docs.push(StaticSearchDoc {
                        kind: "hotspot",
                        stop_id: stop.stop_id.clone(),
                        node_id: node.id.clone(),
                        cue_id: Some(hs.at_cue_id().to_string()),
                        lang,
                        timestamp_ms: ts,
                        title: format!("{} — {}", stop.title.get(lang), hs.label().get(lang)),
                        search_terms: format!("{} {}", hs.label().cs, hs.label().en),
                        excerpt,
                        citations: hs.citation_ids().to_vec(),
                    });
                }
            }
        }
    }

    for kf in &loaded.knowledge {
        for s in &kf.snippets {
            for lang in [Lang::Cs, Lang::En] {
                let ts = loaded
                    .timings
                    .get(&(s.stop_id.clone(), s.node_id.clone(), lang))
                    .and_then(|t| t.cues.iter().find(|c| c.id == s.cue_id))
                    .map(|c| c.start_ms)
                    .unwrap_or(0);
                docs.push(StaticSearchDoc {
                    kind: "knowledge",
                    stop_id: s.stop_id.clone(),
                    node_id: s.node_id.clone(),
                    cue_id: Some(s.cue_id.clone()),
                    lang,
                    timestamp_ms: ts,
                    title: s.title.get(lang).to_string(),
                    search_terms: s.search_terms.join(" "),
                    excerpt: s.excerpt.get(lang).to_string(),
                    citations: s.citation_ids.clone(),
                });
            }
        }
    }

    let search_docs = docs.len();
    write_json(
        &data_dir.join("search_index.json"),
        &StaticSearchIndex { schema_version: 1, docs },
    )?;

    let out_assets = out_dir.join("assets");
    let assets_copied = copy_dir_recursive(assets_dir, &out_assets)?;

    Ok(StaticExportSummary {
        stops_exported: ordered_entries.len(),
        search_docs,
        events_exported,
        assets_copied,
        has_compare,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use guide_common::{AudioTrack, BranchChoice, LocalizedAudio, MapAnchor, StoryCue, StoryNode};

    fn sample_stop(nodes: Vec<StoryNode>) -> StopGraph {
        StopGraph {
            schema_version: 1,
            stop_id: "demo".into(),
            title: LocalizedText { cs: "Demo".into(), en: "Demo".into() },
            summary: LocalizedText { cs: "S".into(), en: "S".into() },
            map_anchor: MapAnchor { x: 100.0, y: 100.0, default_zoom: 1.0 },
            default_era_id: "era_1720".into(),
            entry_node_id: "intro".into(),
            estimated_duration_sec: 60,
            citations: vec![],
            map_landmarks: vec![],
            nodes,
        }
    }

    fn simple_node(id: &str, choices: Vec<BranchChoice>) -> StoryNode {
        StoryNode {
            id: id.into(),
            title: LocalizedText { cs: "T".into(), en: "T".into() },
            audio: LocalizedAudio {
                cs: AudioTrack { opus: None, aac: None, timings: "a.json".into() },
                en: AudioTrack { opus: None, aac: None, timings: "b.json".into() },
            },
            ambient_track_id: None,
            ambient_gain: 0.2,
            cues: vec![StoryCue {
                id: "c1".into(),
                text: LocalizedText { cs: "A".into(), en: "A".into() },
                tts_text: Default::default(),
                search_terms: vec![],
                citation_ids: vec![],
            }],
            keyframes: vec![],
            hotspots: vec![],
            choices,
        }
    }

    #[test]
    fn dag_rejects_orphan_node() {
        let stop = sample_stop(vec![simple_node("intro", vec![]), simple_node("orphan", vec![])]);
        let err = check_dag(&stop).unwrap_err().to_string();
        assert!(err.contains("orphan"), "unexpected error: {err}");
    }

    #[test]
    fn dag_rejects_cycle() {
        let stop = sample_stop(vec![
            simple_node(
                "intro",
                vec![BranchChoice {
                    id: "c1".into(),
                    target_node_id: "b".into(),
                    label: LocalizedText { cs: "Go".into(), en: "Go".into() },
                }],
            ),
            simple_node(
                "b",
                vec![BranchChoice {
                    id: "c2".into(),
                    target_node_id: "intro".into(),
                    label: LocalizedText { cs: "Back".into(), en: "Back".into() },
                }],
            ),
        ]);
        let err = check_dag(&stop).unwrap_err().to_string();
        assert!(err.contains("cycle"), "unexpected error: {err}");
    }

    #[test]
    fn timings_reject_overlap() {
        let node = simple_node("intro", vec![]);
        let mut node2 = node.clone();
        node2.cues.push(StoryCue {
            id: "c2".into(),
            text: LocalizedText { cs: "B".into(), en: "B".into() },
            tts_text: Default::default(),
            search_terms: vec![],
            citation_ids: vec![],
        });
        let timings = NodeTimings {
            schema_version: 1,
            stop_id: "demo".into(),
            node_id: "intro".into(),
            lang: Lang::Cs,
            mode: guide_common::TimingsMode::TimedTranscript,
            duration_ms: 5000,
            generator: None,
            license: None,
            cues: vec![
                guide_common::CueTiming { id: "c1".into(), start_ms: 0, end_ms: 3000 },
                guide_common::CueTiming { id: "c2".into(), start_ms: 2500, end_ms: 4500 },
            ],
        };
        let err = validate_timings(&node2, &timings, "demo", Lang::Cs)
            .unwrap_err()
            .to_string();
        assert!(err.contains("overlaps"), "unexpected error: {err}");
    }

    #[test]
    fn localized_rejects_blank_en() {
        let err = ensure_localized(
            "cue.text",
            &LocalizedText { cs: "Ahoj".into(), en: "   ".into() },
        )
        .unwrap_err()
        .to_string();
        assert!(err.contains("cue.text.en"), "unexpected error: {err}");
    }

    #[test]
    fn export_static_site_emits_expected_bundle() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..");
        let content_dir = root.join("content");
        let assets_dir = root.join("assets");
        let loaded = validate_workspace(&content_dir, &assets_dir).expect("workspace must validate");

        let tmp = std::env::temp_dir().join(format!("kroky-static-test-{}", std::process::id()));
        if tmp.exists() {
            fs::remove_dir_all(&tmp).unwrap();
        }
        let summary = export_static_site(&loaded, &assets_dir, &tmp).expect("export must succeed");
        assert!(summary.stops_exported >= 1);
        assert!(summary.search_docs >= 10);
        assert!(summary.events_exported >= 1);
        assert!(summary.assets_copied >= 1);
        assert!(summary.has_compare);

        assert!(tmp.join("data/tours.json").is_file());
        assert!(tmp.join("data/stops/city-center.json").is_file());
        assert!(tmp.join("data/events.json").is_file());
        assert!(tmp.join("data/compare.json").is_file());
        assert!(tmp.join("data/search_index.json").is_file());
        assert!(tmp.join("assets/maps/uh-1716-plan.webp").is_file());

        fs::remove_dir_all(&tmp).ok();
    }
}
