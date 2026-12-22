pub mod config;
pub mod db;
pub mod events;
pub mod routes;
pub mod search;

use anyhow::{Context, Result};
use guide_common::{StopGraph, TourManifest};
use std::collections::HashMap;
use std::fs;
use std::path::Path;

/// Load tour manifest and all stop JSON graphs from `content_dir`.
pub fn load_tours(content_dir: &Path) -> Result<(TourManifest, HashMap<String, StopGraph>)> {
    let manifest_path = content_dir.join("tours").join("tour.json");
    let raw = fs::read_to_string(&manifest_path)
        .with_context(|| format!("failed to read {}", manifest_path.display()))?;
    let manifest: TourManifest = serde_json::from_str(&raw)?;

    let mut stops = HashMap::new();
    for entry in &manifest.stops {
        let stop_path = content_dir.join("tours").join(&entry.file);
        let stop_raw = fs::read_to_string(&stop_path)
            .with_context(|| format!("failed to read {}", stop_path.display()))?;
        let stop: StopGraph = serde_json::from_str(&stop_raw)?;
        stops.insert(stop.stop_id.clone(), stop);
    }

    Ok((manifest, stops))
}
