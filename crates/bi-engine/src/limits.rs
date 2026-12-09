//! Read limits: the bounded buffer every result is written into while rows are
//! read, so `max_bytes` is the memory a result really takes, and the cap on
//! queries running at once.

use std::fmt;

use tokio::sync::{Semaphore, SemaphorePermit};

use crate::EngineError;

/// Size of one output chunk. Fixed so a large result never reallocates and
/// copies what it already holds, and each chunk goes out as one body frame.
pub const CHUNK_SIZE: usize = 64 * 1024;

/// Per-project read limits, checked while rows are written.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limits {
    pub max_rows: u64,
    /// Size of the encoded output (JSON or CSV), not of the raw rows.
    pub max_bytes: usize,
}

/// One cell, borrowed from the row being read, so no cell owns a `String`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Cell<'a> {
    Null,
    Int(i64),
    UInt(u64),
    /// Exact digits of a `DECIMAL`, such as `-12.50`; it never goes through
    /// `f64`.
    Decimal(&'a str),
    Float(f64),
    Text(&'a str),
    /// A `DATE` as `2024-02-29`. CSV and JSON write it as text; Excel makes a
    /// date cell of it.
    Date(&'a str),
    /// A `DATETIME` or `TIMESTAMP` as `2024-02-29 07:08:09`, with a fraction
    /// only when it is not zero.
    DateTime(&'a str),
    Bool(bool),
}

/// A finished result, sent chunk by chunk as the response body.
#[derive(Debug)]
pub struct Output {
    pub chunks: Vec<Vec<u8>>,
    pub rows: u64,
    pub truncated: bool,
}

/// Server-wide cap on queries running at once. Each running query holds up to
/// `max_bytes` of output, so peak memory stays near `slots × max_bytes`.
#[derive(Debug)]
pub struct QueryLimiter(Semaphore);

impl QueryLimiter {
    pub fn new(slots: usize) -> Self {
        // Zero slots would block every query forever, and `Semaphore::new`
        // panics above `MAX_PERMITS`.
        Self(Semaphore::new(slots.clamp(1, Semaphore::MAX_PERMITS)))
    }

    /// Waits for a free slot. The slot is released when the permit drops.
    pub async fn acquire(&self) -> Result<SemaphorePermit<'_>, EngineError> {
        // Acquiring fails only on a closed semaphore; nothing here closes it.
        self.0.acquire().await.map_err(|_| EngineError::Unavailable)
    }
}

/// Chunked buffer that keeps whole rows only: a row that does not fit is taken
/// out entirely, so the output stays valid JSON or CSV when it is cut.
#[derive(Debug)]
pub(crate) struct RowBuffer {
    chunks: Vec<Vec<u8>>,
    len: usize,
    max_bytes: usize,
    /// Bytes the header and rows may use; the rest of `max_bytes` is kept for
    /// the closing bytes, which must always fit.
    row_cap: usize,
    max_rows: u64,
    rows: u64,
    row_start: usize,
    overflow: bool,
    truncated: bool,
}

impl RowBuffer {
    pub(crate) fn new(limits: Limits, reserved: usize) -> Self {
        Self {
            chunks: Vec::new(),
            len: 0,
            max_bytes: limits.max_bytes,
            row_cap: limits.max_bytes.saturating_sub(reserved),
            max_rows: limits.max_rows,
            rows: 0,
            row_start: 0,
            overflow: false,
            truncated: false,
        }
    }

    /// Fails when the header alone is over the limit: there is no valid
    /// output to return then, not even an empty one.
    pub(crate) fn end_header(&self) -> Result<(), EngineError> {
        if self.overflow {
            return Err(EngineError::OutputTooSmall);
        }
        Ok(())
    }

    /// Returns false once the output is cut. Hitting `max_rows` only cuts it
    /// when a further row exists, so exactly `max_rows` rows is not truncated.
    pub(crate) fn begin_row(&mut self) -> bool {
        if self.truncated {
            return false;
        }
        if self.rows >= self.max_rows {
            self.truncated = true;
            return false;
        }
        self.row_start = self.len;
        true
    }

    /// Returns false when the row did not fit; it is then removed and the
    /// output is cut.
    pub(crate) fn end_row(&mut self) -> bool {
        if self.overflow {
            self.rollback(self.row_start);
            self.overflow = false;
            self.truncated = true;
            return false;
        }
        self.rows += 1;
        true
    }

    pub(crate) fn rows(&self) -> u64 {
        self.rows
    }

    pub(crate) fn truncated(&self) -> bool {
        self.truncated
    }

    /// Bytes past the limit are dropped and the current row is marked, so
    /// cell encoders need no error path.
    pub(crate) fn push(&mut self, bytes: &[u8]) {
        if self.overflow {
            return;
        }
        if bytes.len() > self.row_cap.saturating_sub(self.len) {
            self.overflow = true;
            return;
        }
        self.append(bytes);
    }

    /// Writes a number or other `Display` value without an intermediate
    /// `String`.
    pub(crate) fn push_display(&mut self, value: impl fmt::Display) {
        // Never fails: `write_str` below always returns Ok and tracks overflow
        // itself.
        let _ = fmt::write(self, format_args!("{value}"));
    }

    /// Appends the closing bytes into the space kept by `new` and hands over
    /// the chunks.
    pub(crate) fn finish(mut self, closing: &[u8]) -> Output {
        self.append(closing);
        self.chunks.retain(|chunk| !chunk.is_empty());
        Output {
            chunks: self.chunks,
            rows: self.rows,
            truncated: self.truncated,
        }
    }

    fn append(&mut self, mut bytes: &[u8]) {
        while !bytes.is_empty() {
            let room = self
                .chunks
                .last()
                .map_or(0, |chunk| chunk.capacity() - chunk.len());
            if room == 0 {
                // The last chunk is no bigger than what is left of the limit,
                // so the allocation stays within `max_bytes`.
                let size = self.max_bytes.saturating_sub(self.len).clamp(1, CHUNK_SIZE);
                self.chunks.push(Vec::with_capacity(size));
                continue;
            }
            let (now, rest) = bytes.split_at(room.min(bytes.len()));
            if let Some(chunk) = self.chunks.last_mut() {
                chunk.extend_from_slice(now);
            }
            self.len += now.len();
            bytes = rest;
        }
    }

    fn rollback(&mut self, mark: usize) {
        let mut seen = 0;
        let mut keep = 0;
        for chunk in &mut self.chunks {
            keep += 1;
            if seen + chunk.len() >= mark {
                chunk.truncate(mark - seen);
                break;
            }
            seen += chunk.len();
        }
        self.chunks.truncate(keep);
        self.len = mark;
    }
}

impl fmt::Write for RowBuffer {
    fn write_str(&mut self, s: &str) -> fmt::Result {
        self.push(s.as_bytes());
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    fn limits(max_rows: u64, max_bytes: usize) -> Limits {
        Limits {
            max_rows,
            max_bytes,
        }
    }

    fn joined(output: &Output) -> Vec<u8> {
        output.chunks.concat()
    }

    /// Writes rows made of `parts` pushes of `part` bytes until the buffer
    /// refuses one, and returns the bytes it accepted.
    fn fill(buf: &mut RowBuffer, parts: usize, part: usize) -> Vec<u8> {
        let mut expected = Vec::new();
        let mut n: u8 = 0;
        while buf.begin_row() {
            let mut row = Vec::new();
            for _ in 0..parts {
                let bytes = vec![n; part];
                buf.push(&bytes);
                row.extend_from_slice(&bytes);
            }
            n = n.wrapping_add(1);
            if buf.end_row() {
                expected.extend_from_slice(&row);
            }
        }
        expected
    }

    #[test]
    fn bytes_keep_their_order_across_chunks() {
        let mut buf = RowBuffer::new(limits(u64::MAX, 10 * CHUNK_SIZE), 0);
        let mut expected = Vec::new();
        for i in 0..200u32 {
            let row: Vec<u8> = (0..1000u32).map(|j| ((i * 7 + j) % 251) as u8).collect();
            assert!(buf.begin_row());
            buf.push(&row);
            assert!(buf.end_row());
            expected.extend_from_slice(&row);
        }
        let output = buf.finish(b"");
        assert!(output.chunks.len() > 3);
        assert_eq!(joined(&output), expected);
        assert_eq!(output.rows, 200);
        assert!(!output.truncated);
    }

    #[test]
    fn stops_at_max_rows_exactly() {
        let mut buf = RowBuffer::new(limits(3, 1024), 0);
        let expected = fill(&mut buf, 1, 4);
        let output = buf.finish(b"");
        assert_eq!(output.rows, 3);
        assert!(output.truncated);
        assert_eq!(joined(&output), expected);
        assert_eq!(expected.len(), 12);
    }

    #[test]
    fn exactly_max_rows_is_not_truncated() {
        let mut buf = RowBuffer::new(limits(3, 1024), 0);
        for _ in 0..3 {
            assert!(buf.begin_row());
            buf.push(b"row");
            assert!(buf.end_row());
        }
        let output = buf.finish(b"");
        assert_eq!(output.rows, 3);
        assert!(!output.truncated);
    }

    #[test]
    fn stops_at_max_bytes_without_passing_it() {
        let mut buf = RowBuffer::new(limits(u64::MAX, 100), 0);
        let expected = fill(&mut buf, 1, 30);
        let output = buf.finish(b"");
        assert_eq!(output.rows, 3);
        assert!(output.truncated);
        assert_eq!(joined(&output), expected);
        assert!(joined(&output).len() <= 100);
    }

    #[test]
    fn a_row_that_does_not_fit_is_removed_whole() {
        // Each row is two pushes; the cut row's first push crosses a chunk
        // boundary and fits, its second push does not.
        let max_bytes = CHUNK_SIZE + 500;
        let mut buf = RowBuffer::new(limits(u64::MAX, max_bytes), 0);
        let expected = fill(&mut buf, 2, 700);
        let output = buf.finish(b"");
        assert!(output.truncated);
        assert_eq!(output.rows, (max_bytes / 1400) as u64);
        assert_eq!(joined(&output), expected);
    }

    #[test]
    fn closing_bytes_use_the_kept_space() {
        let mut buf = RowBuffer::new(limits(u64::MAX, 100), 10);
        let mut expected = fill(&mut buf, 1, 30);
        expected.extend_from_slice(b"0123456789");
        let output = buf.finish(b"0123456789");
        assert_eq!(output.rows, 3);
        assert_eq!(joined(&output), expected);
        assert!(joined(&output).len() <= 100);
    }

    #[test]
    fn memory_stays_within_one_chunk_of_max_bytes() {
        for max_bytes in [100, CHUNK_SIZE, 3 * CHUNK_SIZE + 123, 10 * CHUNK_SIZE] {
            let mut buf = RowBuffer::new(limits(u64::MAX, max_bytes), 0);
            fill(&mut buf, 3, 333);
            let reserved: usize = buf.chunks.iter().map(Vec::capacity).sum();
            assert!(
                reserved <= max_bytes + CHUNK_SIZE,
                "{reserved} for {max_bytes}"
            );
            assert!(buf.chunks.iter().all(|c| c.capacity() <= CHUNK_SIZE));
        }
    }

    #[test]
    fn a_header_over_the_limit_is_an_error() {
        let mut buf = RowBuffer::new(limits(10, 8), 0);
        buf.push(b"too long for eight");
        assert_eq!(buf.end_header(), Err(EngineError::OutputTooSmall));
    }

    #[tokio::test]
    async fn with_two_slots_the_third_query_waits_for_a_release() {
        let limiter = QueryLimiter::new(2);
        let first = limiter.acquire().await.unwrap();
        let _second = limiter.acquire().await.unwrap();

        let third = limiter.acquire();
        tokio::pin!(third);
        let waited = tokio::time::timeout(Duration::from_millis(50), &mut third).await;
        assert!(
            waited.is_err(),
            "third query ran while two slots were taken"
        );

        drop(first);
        let woken = tokio::time::timeout(Duration::from_secs(5), &mut third).await;
        assert!(woken.unwrap().is_ok());
    }

    #[tokio::test]
    async fn zero_slots_still_lets_one_query_run() {
        let limiter = QueryLimiter::new(0);
        let permit = tokio::time::timeout(Duration::from_secs(5), limiter.acquire()).await;
        assert!(permit.unwrap().is_ok());
    }
}
