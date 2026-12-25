use anyhow::Result;
use clap::Parser;
use guide_validate::{export_schemas, export_static_site, validate_workspace};
use std::path::PathBuf;

#[derive(Debug, Parser)]
#[command(name = "guide-validate", about = "Validate KrokyHradistem content & export static PWA data")]
struct Args {
    #[arg(long, default_value = "content")]
    content_dir: PathBuf,

    #[arg(long, default_value = "assets")]
    assets_dir: PathBuf,

    #[arg(long)]
    export_static: Option<PathBuf>,

    #[arg(long)]
    export_schemas: bool,

    #[arg(long)]
    check_only: bool,
}

fn main() -> Result<()> {
    let args = Args::parse();

    if args.export_schemas {
        let schema_dir = args.content_dir.join("schema");
        export_schemas(&schema_dir)?;
        println!("Exported JSON Schemas to {}", schema_dir.display());
    }

    let loaded = validate_workspace(&args.content_dir, &args.assets_dir)?;
    let stop_count = loaded.stops.len();
    let node_count: usize = loaded.stops.values().map(|s| s.nodes.len()).sum();
    let snippet_count: usize = loaded.knowledge.iter().map(|k| k.snippets.len()).sum();
    println!(
        "Content valid: {stop_count} stop(s), {node_count} node(s), {snippet_count} knowledge snippet(s), {} seeded event(s)",
        loaded.seed_events.events.len()
    );

    if !args.check_only
        && let Some(out_dir) = args.export_static
    {
        let summary = export_static_site(&loaded, &args.assets_dir, &out_dir)?;
        println!(
            "Exported static site to {}: {} stop(s), {} search doc(s), {} event(s), {} asset file(s)",
            out_dir.display(),
            summary.stops_exported,
            summary.search_docs,
            summary.events_exported,
            summary.assets_copied
        );
    }

    Ok(())
}
