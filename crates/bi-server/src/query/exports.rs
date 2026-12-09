//! Where dashboard workbooks are prepared, and the one place at a time they
//! may be: a workbook of many cards takes disk and a long run, so a second
//! request is refused rather than queued.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use tokio::sync::{OwnedSemaphorePermit, Semaphore, TryAcquireError};

use crate::error::AppError;

#[derive(Debug, Clone)]
pub struct Exports {
    gate: Arc<Semaphore>,
    /// The folder each export makes its own temporary folder in.
    pub dir: PathBuf,
    /// The whole of a dashboard workbook: its cards, and zipping the file.
    pub budget: Duration,
    /// What the cells of one workbook may add up to, counted as CSV counts.
    pub room: usize,
}

/// Past this a dashboard workbook is given up (`504 export_timeout`).
const BUDGET: Duration = Duration::from_secs(120);
/// 64 MB of cell text: a workbook holds about that much before it is zipped.
const ROOM: usize = 64 * 1024 * 1024;

impl Exports {
    pub fn new(dir: PathBuf) -> Self {
        Self {
            gate: Arc::new(Semaphore::new(1)),
            dir,
            budget: BUDGET,
            room: ROOM,
        }
    }

    /// The only place for a dashboard workbook, or `export_busy`. It is held
    /// until the response body is sent or dropped.
    pub fn try_take(&self) -> Result<OwnedSemaphorePermit, AppError> {
        Arc::clone(&self.gate)
            .try_acquire_owned()
            .map_err(|error| match error {
                TryAcquireError::NoPermits => AppError::ExportBusy,
                // Nothing here closes the semaphore.
                TryAcquireError::Closed => AppError::Internal("export gate closed"),
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_one_workbook_at_a_time() {
        let exports = Exports::new(std::env::temp_dir());
        let first = exports.try_take().unwrap();
        assert!(matches!(exports.try_take(), Err(AppError::ExportBusy)));
        drop(first);
        assert!(exports.try_take().is_ok());
    }
}
