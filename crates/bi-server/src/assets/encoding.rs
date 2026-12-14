//! Static files are compressed once in the web build. Only clients that
//! cannot use that representation need a decoder, and only for this body.

use std::borrow::Cow;
use std::convert::Infallible;
use std::future::ready;

use axum::body::Body;
use axum::http::{HeaderMap, HeaderValue, Request, StatusCode, header};
use axum::response::{IntoResponse, Response};
use tower::{ServiceExt, service_fn};
use tower_http::decompression::Decompression;

use super::{etag, respond};

#[derive(Debug, PartialEq)]
enum Coding {
    Gzip,
    Identity,
    Unacceptable,
}

fn quality(parameter: Option<&str>) -> f32 {
    let Some(parameter) = parameter else {
        return 1.0;
    };
    parameter
        .trim()
        .split_once('=')
        .filter(|(key, _)| key.trim().eq_ignore_ascii_case("q"))
        .and_then(|(_, value)| value.trim().parse::<f32>().ok())
        .filter(|q| (0.0..=1.0).contains(q))
        .unwrap_or(0.0)
}

/// An explicit coding overrides '*'. Identity is allowed by default, even
/// when the client lists only an unsupported algorithm (RFC 9110 §12.5.3).
fn choose(request: &HeaderMap) -> Coding {
    let (mut gzip, mut identity, mut wildcard) = (None, None, None);
    for value in request.get_all(header::ACCEPT_ENCODING) {
        let Ok(line) = value.to_str() else { continue };
        for item in line.split(',') {
            let mut parts = item.trim().splitn(2, ';');
            let name = parts.next().unwrap_or_default().trim();
            let q = quality(parts.next());
            if name.eq_ignore_ascii_case("gzip") || name.eq_ignore_ascii_case("x-gzip") {
                gzip = Some(q);
            } else if name.eq_ignore_ascii_case("identity") {
                identity = Some(q);
            } else if name == "*" {
                wildcard = Some(q);
            }
        }
    }
    let q = gzip.or(wildcard).unwrap_or(0.0);
    if q > 0.0 && q >= identity.unwrap_or(0.0) {
        Coding::Gzip
    } else if identity.or(wildcard) == Some(0.0) {
        Coding::Unacceptable
    } else {
        Coding::Identity
    }
}

pub(super) async fn serve(
    name: &str,
    data: Cow<'static, [u8]>,
    hash: &[u8; 32],
    request: &HeaderMap,
) -> Response {
    let coding = choose(request);
    let mut response = if coding == Coding::Unacceptable {
        StatusCode::NOT_ACCEPTABLE.into_response()
    } else {
        // Strong validators distinguish the two representations of a URL.
        let tag = etag(hash, coding == Coding::Gzip);
        let mut response = respond(name, data, &tag, request);
        if response.status() == StatusCode::OK {
            response
                .headers_mut()
                .insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
            if coding == Coding::Identity {
                response = decode(response).await;
            }
        }
        response
    };
    response
        .headers_mut()
        .append(header::VARY, HeaderValue::from_static("Accept-Encoding"));
    response
}

/// Decode only the local file, in chunks. Applying middleware to the whole
/// router would also affect API responses and personalised HTML.
async fn decode(mut response: Response) -> Response {
    let file =
        service_fn(move |_: Request<()>| ready(Ok::<_, Infallible>(std::mem::take(&mut response))));
    let Ok(decoded) = Decompression::new(file).oneshot(Request::new(())).await;
    decoded.map(Body::new)
}

#[cfg(test)]
mod tests {
    use axum::body::to_bytes;

    use super::*;

    fn headers(value: &'static str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(header::ACCEPT_ENCODING, HeaderValue::from_static(value));
        headers
    }

    #[test]
    fn respects_explicit_refusal_and_preferences() {
        assert_eq!(choose(&HeaderMap::new()), Coding::Identity);
        assert_eq!(choose(&headers("")), Coding::Identity);
        assert_eq!(choose(&headers("br, GZip; q=0.7")), Coding::Gzip);
        assert_eq!(choose(&headers("gzip;q=0, *")), Coding::Identity);
        assert_eq!(
            choose(&headers("gzip;q=0.3, identity;q=0.5")),
            Coding::Identity
        );
        assert_eq!(choose(&headers("gzip;q=invalid")), Coding::Identity);
        assert_eq!(choose(&headers("br, *;q=0")), Coding::Unacceptable);
        assert_eq!(choose(&headers("br, *;q=0, identity")), Coding::Identity);
        assert_eq!(
            choose(&headers("identity;q=0, gzip;q=0")),
            Coding::Unacceptable
        );
        let mut multiple = headers("*;q=0");
        multiple.append(header::ACCEPT_ENCODING, HeaderValue::from_static("gzip"));
        assert_eq!(choose(&multiple), Coding::Gzip);
    }

    async fn response(request: &HeaderMap) -> Response {
        // One complete gzip member for "hello".
        const DATA: &[u8] = &[
            31, 139, 8, 0, 0, 0, 0, 0, 0, 19, 203, 72, 205, 201, 201, 7, 0, 134, 166, 16, 54, 5, 0,
            0, 0,
        ];
        serve("assets/file.js", Cow::Borrowed(DATA), &[0; 32], request).await
    }

    #[tokio::test]
    async fn the_same_url_can_be_cached_and_revalidated_in_either_encoding() {
        let mut request = headers("gzip");
        let zipped = response(&request).await;
        let tag = zipped.headers()[header::ETAG].clone();
        assert_eq!(zipped.headers()[header::CONTENT_ENCODING], "gzip");
        assert_eq!(zipped.headers()[header::VARY], "Accept-Encoding");
        assert_eq!(to_bytes(zipped.into_body(), 30).await.unwrap().len(), 25);
        request.insert(header::IF_NONE_MATCH, tag.clone());
        let unchanged = response(&request).await;
        assert_eq!(unchanged.status(), StatusCode::NOT_MODIFIED);
        assert_eq!(unchanged.headers()[header::VARY], "Accept-Encoding");
        request.remove(header::ACCEPT_ENCODING);
        let plain = response(&request).await;
        assert_eq!(plain.status(), StatusCode::OK);
        assert_ne!(plain.headers()[header::ETAG], tag);
        request.insert(header::IF_NONE_MATCH, plain.headers()[header::ETAG].clone());
        assert_eq!(response(&request).await.status(), StatusCode::NOT_MODIFIED);
        assert!(!plain.headers().contains_key(header::CONTENT_ENCODING));
        assert_eq!(&to_bytes(plain.into_body(), 5).await.unwrap()[..], b"hello");
    }
}
