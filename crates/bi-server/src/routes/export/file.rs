//! The workbook on disk: its folder, the zipping, and the response that
//! sends it. Everything the export makes lives in one temporary folder,
//! which goes when the response ends, whatever way it ends.

use std::fs::File;
use std::io::{self, Read};
use std::path::PathBuf;

use axum::body::{Body, Bytes};
use axum::http::{HeaderMap, HeaderValue, header};
use axum::response::{IntoResponse, Response};
use bi_engine::limits::CHUNK_SIZE;
use bi_engine::xlsx::Book;
use futures_util::stream;
use tempfile::TempDir;
use tokio::sync::OwnedSemaphorePermit;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::slot::{Slot, hold};
use crate::state::AppState;

const CONTENT_TYPE: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const FILE_NAME: &str = "export.xlsx";

/// A workbook being filled, and the folder its temporary files are in.
pub(super) struct Work {
    dir: TempDir,
    pub(super) book: Book,
}

impl Work {
    pub(super) fn new(state: &AppState) -> Result<Self, AppError> {
        let dir = tempfile::Builder::new()
            .prefix("mijhar-export-")
            .tempdir_in(&state.exports.dir)
            .map_err(|error| {
                tracing::warn!(kind = ?error.kind(), "export folder could not be made");
                AppError::Internal("export folder could not be made")
            })?;
        let book = Book::new(dir.path())?;
        Ok(Self { dir, book })
    }

    /// Zips the workbook beside its temporary files. Zipping is CPU work
    /// over a file, so it runs on the blocking pool; it owns the folder
    /// while it runs, so a client that leaves cannot remove it from under
    /// the zipper, and the folder goes when the zipper is done.
    pub(super) async fn save(self) -> Result<Saved, AppError> {
        let Self { dir, mut book } = self;
        let path = dir.path().join(FILE_NAME);
        let zipped = tokio::task::spawn_blocking(move || {
            let saved = book.save(&path);
            drop(book);
            (dir, path, saved)
        })
        .await
        .map_err(|_| AppError::Internal("the zipper stopped"))?;
        let (dir, path, saved) = zipped;
        saved?;
        Ok(Saved { dir, path })
    }
}

/// A finished file and its folder.
pub(super) struct Saved {
    dir: TempDir,
    path: PathBuf,
}

impl Saved {
    pub(super) async fn deliver(
        self,
        state: &AppState,
        browser: BrowserAccess,
        slot: Slot,
        headers: HeaderMap,
        disposition: &str,
        permit: Option<OwnedSemaphorePermit>,
    ) -> Result<Response, AppError> {
        let response = self.respond(headers, disposition, permit)?;
        browser.deliver(&state.pool, hold(response, slot)).await
    }

    /// The file as the body, in chunks of 64 KB, with the headers a download
    /// needs added to `headers`. The folder, and `permit` if there is one,
    /// are released after the last chunk or when the client goes away.
    pub(super) fn respond(
        self,
        mut headers: HeaderMap,
        disposition: &str,
        permit: Option<OwnedSemaphorePermit>,
    ) -> Result<Response, AppError> {
        let file = File::open(&self.path).map_err(|_| AppError::Internal("export unreadable"))?;
        let length = file
            .metadata()
            .map_err(|_| AppError::Internal("export unreadable"))?
            .len();
        headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(CONTENT_TYPE));
        headers.insert(
            header::CONTENT_DISPOSITION,
            HeaderValue::try_from(disposition)
                .map_err(|_| AppError::Internal("export file name is not a header value"))?,
        );
        headers.insert(header::CONTENT_LENGTH, HeaderValue::from(length));
        let held = Held {
            file,
            _dir: self.dir,
            _permit: permit,
        };
        Ok((headers, file_body(held)).into_response())
    }
}

/// What the body owns until it ends.
struct Held {
    file: File,
    _dir: TempDir,
    _permit: Option<OwnedSemaphorePermit>,
}

fn file_body(held: Held) -> Body {
    Body::from_stream(stream::unfold(Some(held), |held| async move {
        let mut held = held?;
        let read = tokio::task::spawn_blocking(move || {
            let chunk = read_chunk(&mut held.file);
            (held, chunk)
        })
        .await;
        match read {
            Ok((_, Ok(chunk))) if chunk.is_empty() => None,
            Ok((held, Ok(chunk))) => Some((Ok(Bytes::from(chunk)), Some(held))),
            Ok((_, Err(error))) => Some((Err(error), None)),
            Err(_) => Some((Err(io::Error::other("the file reader stopped")), None)),
        }
    }))
}

/// Up to one chunk from the file; empty at its end.
fn read_chunk(file: &mut File) -> io::Result<Vec<u8>> {
    let mut chunk = vec![0; CHUNK_SIZE];
    let mut filled = 0;
    while filled < CHUNK_SIZE {
        let slot = chunk.get_mut(filled..).unwrap_or_default();
        let n = file.read(slot)?;
        if n == 0 {
            break;
        }
        filled += n;
    }
    chunk.truncate(filled);
    Ok(chunk)
}

#[cfg(test)]
mod tests {
    use axum::body::to_bytes;
    use futures_util::StreamExt;

    use super::*;
    use crate::query::exports::Exports;
    use crate::test_support;

    async fn state_in(exports: &std::path::Path) -> (tempfile::TempDir, AppState) {
        let (dir, mut state) = test_support::state().await.unwrap();
        state.exports = Exports::new(exports.to_path_buf());
        (dir, state)
    }

    fn entries(dir: &std::path::Path) -> usize {
        std::fs::read_dir(dir).unwrap().count()
    }

    /// A workbook of one empty sheet, zipped.
    async fn saved(state: &AppState) -> Saved {
        let mut work = Work::new(state).unwrap();
        let sheet = work.book.sheet("Data").unwrap();
        work.book.add(sheet);
        work.save().await.unwrap()
    }

    #[tokio::test]
    async fn a_saved_workbook_is_sent_as_a_zip_and_its_folder_goes_with_the_body() {
        let base = tempfile::tempdir().unwrap();
        let (_dir, state) = state_in(base.path()).await;
        let saved = saved(&state).await;
        assert_eq!(
            entries(base.path()),
            1,
            "one folder while the response lives"
        );
        let response = saved
            .respond(HeaderMap::new(), "attachment; filename=\"x.xlsx\"", None)
            .unwrap();
        assert_eq!(response.headers()[header::CONTENT_TYPE], CONTENT_TYPE);
        let length: usize = response.headers()[header::CONTENT_LENGTH]
            .to_str()
            .unwrap()
            .parse()
            .unwrap();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        assert_eq!(body.len(), length);
        assert!(body.starts_with(b"PK\x03\x04"));
        assert_eq!(
            entries(base.path()),
            0,
            "nothing left once the body is read"
        );
    }

    #[tokio::test]
    async fn a_file_larger_than_a_chunk_is_sent_in_chunks() {
        let base = tempfile::tempdir().unwrap();
        let dir = tempfile::Builder::new().tempdir_in(base.path()).unwrap();
        let path = dir.path().join(FILE_NAME);
        let content: Vec<u8> = (0..200_000u32).map(|n| (n % 251) as u8).collect();
        std::fs::write(&path, &content).unwrap();
        let response = Saved { dir, path }
            .respond(HeaderMap::new(), "attachment", None)
            .unwrap();
        let mut frames = response.into_body().into_data_stream();
        let mut got = Vec::new();
        let mut count = 0;
        while let Some(frame) = frames.next().await {
            let frame = frame.unwrap();
            assert!(frame.len() <= CHUNK_SIZE);
            got.extend_from_slice(&frame);
            count += 1;
        }
        assert_eq!(count, 4);
        assert_eq!(got, content);
        assert_eq!(entries(base.path()), 0);
    }

    #[tokio::test]
    async fn a_client_that_leaves_removes_the_folder_and_frees_the_place() {
        let base = tempfile::tempdir().unwrap();
        let (_dir, state) = state_in(base.path()).await;
        let permit = state.exports.try_take().unwrap();
        let response = saved(&state)
            .await
            .respond(HeaderMap::new(), "attachment", Some(permit))
            .unwrap();
        assert!(
            state.exports.try_take().is_err(),
            "the place is held by the body"
        );
        drop(response);
        assert_eq!(entries(base.path()), 0);
        assert!(state.exports.try_take().is_ok());
    }

    #[tokio::test]
    async fn a_workbook_that_is_never_saved_leaves_nothing() {
        let base = tempfile::tempdir().unwrap();
        let (_dir, state) = state_in(base.path()).await;
        let mut work = Work::new(&state).unwrap();
        let sheet = work.book.sheet("Data").unwrap();
        work.book.add(sheet);
        assert_eq!(entries(base.path()), 1);
        drop(work);
        assert_eq!(entries(base.path()), 0);
    }

    #[tokio::test]
    async fn a_folder_that_cannot_be_made_is_an_error_not_a_panic() {
        let base = tempfile::tempdir().unwrap();
        let (_dir, state) = state_in(&base.path().join("missing")).await;
        assert!(matches!(Work::new(&state), Err(AppError::Internal(_))));
    }
}
