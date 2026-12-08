//! Phase 1 risk report over a Metabase export, and the counts Metabase
//! parity needs before the translator and the question builder are built.
//!
//! Usage: `cargo run -p bi-engine --example metabase_risk -- target/metabase-export`

mod analysis;
mod boards;
mod census;
mod charts;
mod dashboards;
mod gui;
mod markdown;
mod mbql;
mod parity;
mod scope;

use std::error::Error;
use std::path::PathBuf;

fn main() -> Result<(), Box<dyn Error>> {
    let dir = std::env::args_os()
        .nth(1)
        .map(PathBuf::from)
        .ok_or("usage: metabase_risk <export-dir>")?;
    let report = analysis::analyze(&dir)?;
    // The report ends with a newline of its own.
    print!("{report}");
    Ok(())
}
