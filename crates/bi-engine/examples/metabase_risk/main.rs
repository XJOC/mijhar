//! Phase 1 risk report over a Metabase export.
//!
//! Usage: `cargo run -p bi-engine --example metabase_risk -- target/metabase-export`

mod analysis;
mod census;

use std::error::Error;
use std::path::PathBuf;

fn main() -> Result<(), Box<dyn Error>> {
    let dir = std::env::args_os()
        .nth(1)
        .map(PathBuf::from)
        .ok_or("usage: metabase_risk <export-dir>")?;
    let report = analysis::analyze(&dir)?;
    println!("{report}");
    Ok(())
}
