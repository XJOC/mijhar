//! Lowercase hex, for session ids, their hashes and values carried in
//! cookies, where only a narrow set of characters is allowed.

use std::fmt::Write as _;

pub fn encode(bytes: &[u8]) -> String {
    let mut text = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        // Writing to a `String` cannot fail.
        let _ = write!(text, "{byte:02x}");
    }
    text
}

/// `None` for an odd length or any character outside `0-9a-fA-F`.
pub fn decode(text: &str) -> Option<Vec<u8>> {
    // Checked up front because `from_str_radix` would also accept a `+`.
    if !text.len().is_multiple_of(2) || !text.bytes().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    text.as_bytes()
        .chunks(2)
        .map(|pair| {
            let pair = std::str::from_utf8(pair).ok()?;
            u8::from_str_radix(pair, 16).ok()
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips() {
        let bytes = b"/dashboards/3?from=2026-01-01";
        assert_eq!(decode(&encode(bytes)).unwrap(), bytes);
        assert_eq!(encode(&[0, 15, 255]), "000fff");
    }

    #[test]
    fn rejects_malformed_text() {
        for bad in ["a", "zz", "0g", "+1", "é0"] {
            assert!(decode(bad).is_none(), "{bad}");
        }
    }
}
