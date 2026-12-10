//! Reading an answer: a list one element at a time as it arrives, so memory
//! holds one element and not the response, or one object under the byte cap.

use std::fmt;
use std::io::{self, BufReader, Read};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use reqwest::Response;
use serde::de::{self, Deserializer, SeqAccess, Visitor};
use serde_json::Value;
use tokio::runtime::Handle;

use super::FetchError;
use super::client::MAX_BODY_BYTES;

/// One element of a list. Parsed JSON takes many times the bytes it was sent
/// in, so this is what bounds the parser's memory.
const MAX_ELEMENT_BYTES: u64 = 8 * 1024 * 1024;
/// One whole object: a dashboard carries a copy of each of its questions.
const MAX_OBJECT_BYTES: u64 = 32 * 1024 * 1024;

/// A response body as a blocking reader, for the JSON parser.
struct Body {
    response: Response,
    runtime: Handle,
    chunk: Vec<u8>,
    at: usize,
    left: u64,
    /// Handed to the parser since the last element ended.
    element: Arc<AtomicU64>,
    failed: Option<FetchError>,
}

impl Read for Body {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        while self.at == self.chunk.len() {
            let next = self.runtime.block_on(self.response.chunk());
            let chunk = match next {
                Ok(Some(chunk)) => chunk.to_vec(),
                Ok(None) => return Ok(0),
                Err(source) => {
                    self.failed = Some(FetchError::Body(source.without_url()));
                    return Err(io::Error::other("the answer stopped"));
                }
            };
            let Some(left) = self.left.checked_sub(chunk.len() as u64) else {
                self.failed = Some(FetchError::TooLarge);
                return Err(io::Error::other("the answer is too large"));
            };
            (self.left, self.chunk, self.at) = (left, chunk, 0);
        }
        let rest = &self.chunk[self.at..];
        let count = rest.len().min(out.len());
        out[..count].copy_from_slice(&rest[..count]);
        self.at += count;
        let handed = self.element.fetch_add(count as u64, Ordering::Relaxed);
        if handed + count as u64 > MAX_ELEMENT_BYTES {
            self.failed = Some(FetchError::TooLarge);
            return Err(io::Error::other("one element is too large"));
        }
        Ok(count)
    }
}

struct Elements<'a, F> {
    each: &'a mut F,
    element: &'a AtomicU64,
    failed: &'a mut Option<FetchError>,
}

impl<'de, F: FnMut(Value) -> Result<(), FetchError>> Visitor<'de> for Elements<'_, F> {
    type Value = ();

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("a list")
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<(), A::Error> {
        while let Some(element) = seq.next_element::<Value>()? {
            self.element.store(0, Ordering::Relaxed);
            if let Err(error) = (self.each)(element) {
                *self.failed = Some(error);
                return Err(de::Error::custom("stopped"));
            }
        }
        Ok(())
    }
}

/// Parses a list and gives `each` its elements one by one.
fn parse<F>(mut body: Body, path: &str, mut each: F) -> Result<(), FetchError>
where
    F: FnMut(Value) -> Result<(), FetchError>,
{
    let mut failed = None;
    let element = Arc::clone(&body.element);
    let parsed = {
        let mut json = serde_json::Deserializer::from_reader(BufReader::new(&mut body));
        let visitor = Elements {
            each: &mut each,
            element: &element,
            failed: &mut failed,
        };
        json.deserialize_seq(visitor).and_then(|()| json.end())
    };
    // The reason from the reader or from `each` says more than the parser's.
    if let Some(error) = body.failed.or(failed) {
        return Err(error);
    }
    parsed.map_err(|error| unreadable(path, &error))
}

fn unreadable(path: &str, error: &serde_json::Error) -> FetchError {
    FetchError::Parse {
        path: path.to_owned(),
        line: error.line(),
        column: error.column(),
    }
}

/// Reads the list `response` answers with into `state`, one element at a
/// time. The parser blocks, so it runs on a blocking thread.
pub(super) async fn list<S: Send + 'static>(
    response: Response,
    path: &str,
    mut state: S,
    each: impl Fn(&mut S, Value) -> Result<(), FetchError> + Send + 'static,
) -> Result<S, FetchError> {
    let body = Body {
        response,
        runtime: Handle::current(),
        chunk: Vec::new(),
        at: 0,
        left: MAX_BODY_BYTES,
        element: Arc::default(),
        failed: None,
    };
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || {
        parse(body, &path, |element| each(&mut state, element))?;
        Ok(state)
    })
    .await
    .map_err(|_| FetchError::Stopped)?
}

/// The whole of an answer that is one object.
pub(super) async fn object(mut response: Response, path: &str) -> Result<Value, FetchError> {
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|source| FetchError::Body(source.without_url()))?
    {
        if body.len() as u64 + chunk.len() as u64 > MAX_OBJECT_BYTES {
            return Err(FetchError::TooLarge);
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|error| unreadable(path, &error))
}
