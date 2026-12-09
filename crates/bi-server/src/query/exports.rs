//! Where dashboard workbooks are prepared, and the one place at a time they
//! may be: a workbook of many cards takes disk and a long run, so a second
//! request is refused rather than queued.

use std::path::PathBuf;
use std::sync::Arc;

use tokio::sync::{OwnedSemaphorePermit, Semaphore, TryAcquireError};

use crate::error::AppError;

#[derive(Debug, Clone)]
pub struct Exports {
    gate: Arc<Semaphore>,
    /// The folder each export makes its own temporary folder in.
    pub dir: PathBuf,
}

impl Exports {
    pub fn new(dir: PathBuf) -> Self {
        Self {
            gate: Arc::new(Semaphore::new(1)),
            dir,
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
