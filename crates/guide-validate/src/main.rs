use anyhow::Result;
use clap::Parser;
use guide_validate::{build_content_db, export_schemas, validate_workspace};
use std::path::PathBuf;

#[derive(Debug, Parser)]
#[command(name = "guide-validate", about = "Validate KrokyHradistem content & build search DB")]
struct Args {
    #[arg(long, default_value = "content")]
    content_dir: PathBuf,

    #[arg(long, default_value = "assets")]
    assets_dir: PathBuf,

    #[arg(long)]
    build_db: Option<PathBuf>,

    #[arg(long)]
    export_schemas: bool,

    #[arg(long)]
    check_only: bool,
}

#[tokio::main]
async fn main() -> Result<()> {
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
        && let Some(db_path) = args.build_db
    {
        let doc_count = build_content_db(&loaded, &db_path).await?;
        println!("Built content DB: {} ({doc_count} FTS5 documents)", db_path.display());
    }

    Ok(())
}
