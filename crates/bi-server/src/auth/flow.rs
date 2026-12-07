//! What the OIDC flow cookie carries between `start` and `callback`, and the
//! rule for where the browser may land after signing in.

use openidconnect::url::form_urlencoded;
use openidconnect::{Nonce, PkceCodeVerifier};

use crate::auth::hex;

/// Where a sign-in lands when no usable `return_to` was given.
const HOME: &str = "/";
/// Keeps the flow cookie well under the 4 KB browsers allow; the path is
/// stored as hex, which doubles it.
const MAX_RETURN_TO: usize = 1024;

/// What the callback must check against, and where to go once it passes.
pub struct PendingLogin {
    pub state: String,
    pub nonce: Nonce,
    pub verifier: PkceCodeVerifier,
    pub return_to: String,
}

impl PendingLogin {
    /// State, nonce and verifier are base64url and the path is hex; none of
    /// them contains `.`, so the cookie joins the four with it.
    pub fn encode(&self) -> String {
        format!(
            "{}.{}.{}.{}",
            self.state,
            self.nonce.secret(),
            self.verifier.secret(),
            hex::encode(self.return_to.as_bytes())
        )
    }

    pub fn decode(raw: &str) -> Option<Self> {
        let mut parts = raw.split('.');
        let (Some(state), Some(nonce), Some(verifier), Some(return_to), None) = (
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
        ) else {
            return None;
        };
        if [state, nonce, verifier, return_to]
            .iter()
            .any(|part| part.is_empty())
        {
            return None;
        }
        let return_to = String::from_utf8(hex::decode(return_to)?).ok()?;
        Some(Self {
            state: state.to_owned(),
            nonce: Nonce::new(nonce.to_owned()),
            verifier: PkceCodeVerifier::new(verifier.to_owned()),
            // Checked again on the way out: the cookie is ours, but the rule
            // costs nothing and must hold for every redirect.
            return_to: safe_return_to(Some(&return_to)),
        })
    }
}

/// Only a path on this site is accepted: one leading `/` not followed by `/`
/// or `\` (either would make it `//host`, another site), printable ASCII
/// only (no control characters, no spaces, no backslash anywhere), and at
/// most `MAX_RETURN_TO` bytes. Anything else, or nothing, lands on `/`.
pub fn safe_return_to(raw: Option<&str>) -> String {
    match raw {
        Some(path) if is_local_path(path) => path.to_owned(),
        _ => HOME.to_owned(),
    }
}

/// Where a failed sign-in sends the browser. A usable `return_to` rides
/// along, so that trying again still lands on the page first asked for;
/// `/` is where the login page goes anyway, so it is left out.
pub fn login_error_target(code: &str, return_to: Option<&str>) -> String {
    let mut target = format!("/login?error={code}");
    let path = safe_return_to(return_to);
    if path != HOME {
        target.push_str("&return_to=");
        target.extend(form_urlencoded::byte_serialize(path.as_bytes()));
    }
    target
}

fn is_local_path(path: &str) -> bool {
    let bytes = path.as_bytes();
    bytes.len() <= MAX_RETURN_TO
        && bytes.first() == Some(&b'/')
        && !matches!(bytes.get(1), Some(b'/' | b'\\'))
        && bytes.iter().all(|&c| c.is_ascii_graphic() && c != b'\\')
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pending(return_to: &str) -> PendingLogin {
        PendingLogin {
            state: "st".to_owned(),
            nonce: Nonce::new("no".to_owned()),
            verifier: PkceCodeVerifier::new("ve".to_owned()),
            return_to: return_to.to_owned(),
        }
    }

    #[test]
    fn pending_login_survives_the_cookie() {
        let path = "/dashboards/3?from=2026-01-01&ids=1,2;3";
        let decoded = PendingLogin::decode(&pending(path).encode()).unwrap();
        assert_eq!(decoded.state, "st");
        assert_eq!(decoded.nonce.secret(), "no");
        assert_eq!(decoded.verifier.secret(), "ve");
        assert_eq!(decoded.return_to, path);
    }

    #[test]
    fn the_cookie_value_has_no_characters_a_cookie_forbids() {
        let encoded = pending("/a b;c,d\"e").encode();
        assert!(
            encoded
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'.')
        );
    }

    #[test]
    fn malformed_flow_cookie_is_ignored() {
        for raw in [
            "",
            "a.b",
            "a.b.c",
            "a.b.c.2f.e",
            "a..c.2f",
            "a.b.c.",
            "a.b.c.zz",
        ] {
            assert!(PendingLogin::decode(raw).is_none(), "{raw}");
        }
    }

    #[test]
    fn a_tampered_return_to_in_the_cookie_lands_home() {
        let raw = format!("a.b.c.{}", hex::encode(b"//evil.example.com"));
        assert_eq!(PendingLogin::decode(&raw).unwrap().return_to, "/");
    }

    #[test]
    fn the_error_target_encodes_a_usable_return_to() {
        assert_eq!(
            login_error_target("oidc_provider", Some("/a/b?x=1&y=%2F#z")),
            "/login?error=oidc_provider&return_to=%2Fa%2Fb%3Fx%3D1%26y%3D%252F%23z"
        );
    }

    #[test]
    fn the_error_target_leaves_out_home_and_refused_paths() {
        for return_to in [None, Some("/"), Some("//evil.example.com"), Some("/a b")] {
            assert_eq!(
                login_error_target("oidc_provider", return_to),
                "/login?error=oidc_provider",
                "{return_to:?}"
            );
        }
    }

    #[test]
    fn local_paths_are_kept_as_they_are() {
        for path in ["/", "/dashboards/3?from=2026-01-01", "/a/b#c", "/%2F%2Fx"] {
            assert_eq!(safe_return_to(Some(path)), path);
        }
    }

    #[test]
    fn anything_else_lands_home() {
        let too_long = format!("/{}", "a".repeat(MAX_RETURN_TO));
        let refused = [
            "",
            "dashboards",
            "//evil.example.com",
            "/\\evil.example.com",
            "https://evil.example.com",
            "javascript:alert(1)",
            "/a\nb",
            "/a\rb",
            "/a\tb",
            "/a\u{0}b",
            "/a\u{7f}b",
            "/a\u{85}b",
            "/a b",
            "/a\\b",
            "/لوحة",
            &too_long,
        ];
        for path in refused {
            assert_eq!(safe_return_to(Some(path)), "/", "{path:?}");
        }
        assert_eq!(safe_return_to(None), "/");
    }
}
