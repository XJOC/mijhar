//! The files the import reads, written as the filtered elements arrive, with
//! the count of each list and the size of the whole export capped.

use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;

use serde_json::Value;

use super::FetchError;

/// The filtered export. A real one is a few megabytes, and the import reads
/// it into memory.
pub(super) const MAX_EXPORT_BYTES: u64 = 64 * 1024 * 1024;

/// What is left of `MAX_EXPORT_BYTES`.
#[derive(Debug, Clone, Copy)]
pub(super) struct Budget(pub(super) u64);

impl Budget {
    fn take(&mut self, bytes: usize) -> Result<(), FetchError> {
        self.0 = self
            .0
            .checked_sub(bytes as u64)
            .ok_or(FetchError::ExportTooLarge)?;
        Ok(())
    }

    /// Writes one filtered object to its own file.
    pub(super) fn file(&mut self, path: &Path, value: &Value) -> Result<(), FetchError> {
        let bytes = serde_json::to_vec(value).map_err(|e| FetchError::Write(e.into()))?;
        self.take(bytes.len())?;
        std::fs::write(path, bytes).map_err(FetchError::Write)
    }
}

/// One JSON array written element by element.
pub(super) struct ArrayFile {
    writer: BufWriter<File>,
    what: &'static str,
    limit: usize,
    pub(super) count: usize,
    pub(super) budget: Budget,
}

impl ArrayFile {
    /// `what` names the list in the message of an exceeded `limit`.
    pub(super) fn create(
        path: &Path,
        what: &'static str,
        limit: usize,
        budget: Budget,
    ) -> Result<Self, FetchError> {
        let mut writer = BufWriter::new(File::create(path).map_err(FetchError::Write)?);
        writer.write_all(b"[").map_err(FetchError::Write)?;
        Ok(Self {
            writer,
            what,
            limit,
            count: 0,
            budget,
        })
    }

    pub(super) fn push(&mut self, value: &Value) -> Result<(), FetchError> {
        if self.count == self.limit {
            return Err(FetchError::TooMany {
                what: self.what,
                limit: self.limit,
            });
        }
        let bytes = serde_json::to_vec(value).map_err(|e| FetchError::Write(e.into()))?;
        self.budget.take(bytes.len() + 1)?;
        let comma: &[u8] = if self.count == 0 { b"" } else { b"," };
        self.writer.write_all(comma).map_err(FetchError::Write)?;
        self.writer.write_all(&bytes).map_err(FetchError::Write)?;
        self.count += 1;
        Ok(())
    }

    /// Closes the array: how many elements it holds and what is left of the
    /// budget.
    pub(super) fn finish(mut self) -> Result<(usize, Budget), FetchError> {
        self.writer.write_all(b"]").map_err(FetchError::Write)?;
        self.writer.flush().map_err(FetchError::Write)?;
        Ok((self.count, self.budget))
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_list_stops_at_its_count_and_at_the_budget() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.json");
        let mut file = ArrayFile::create(&path, "cards", 2, Budget(100)).unwrap();
        file.push(&json!(1)).unwrap();
        file.push(&json!(2)).unwrap();
        assert!(matches!(
            file.push(&json!(3)),
            Err(FetchError::TooMany { limit: 2, .. })
        ));
        assert_eq!(file.finish().unwrap().0, 2);
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "[1,2]");

        let mut small = ArrayFile::create(&path, "cards", 9, Budget(4)).unwrap();
        assert!(matches!(
            small.push(&json!("abcdef")),
            Err(FetchError::ExportTooLarge)
        ));
    }
}
