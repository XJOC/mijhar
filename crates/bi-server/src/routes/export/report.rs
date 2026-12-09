//! What goes into the response headers of a dashboard workbook: the report of
//! what was left out, and the file name.

use axum::http::{HeaderName, HeaderValue};
use serde::Serialize;

pub(super) const REPORT: HeaderName = HeaderName::from_static("x-export-report");

/// The header's room, and the longest title it carries.
const REPORT_MAX_BYTES: usize = 4096;
const TITLE_MAX_CHARS: usize = 60;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub(super) struct Report {
    /// Sheets in the file, the overview included.
    pub sheets: usize,
    pub failed: Vec<Failed>,
    pub truncated: Vec<Cut>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub(super) struct Failed {
    pub id: i64,
    pub title: String,
    pub code: &'static str,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub(super) struct Cut {
    pub id: i64,
    pub title: String,
    pub rows: u64,
}

impl Report {
    /// URL-encoded JSON that fits the header. Titles are cut first; if the
    /// list is still too long, its last entries are dropped, since the
    /// overview sheet of the file names every card.
    pub(super) fn header(mut self) -> Option<HeaderValue> {
        for entry in &mut self.failed {
            entry.title = cut_title(&entry.title);
        }
        for entry in &mut self.truncated {
            entry.title = cut_title(&entry.title);
        }
        loop {
            let json = serde_json::to_string(&self).ok()?;
            let encoded = percent_encode(&json);
            if encoded.len() <= REPORT_MAX_BYTES {
                return HeaderValue::try_from(encoded).ok();
            }
            if self.failed.len() >= self.truncated.len() {
                self.failed.pop()?;
            } else {
                self.truncated.pop()?;
            }
        }
    }
}

fn cut_title(title: &str) -> String {
    match title.char_indices().nth(TITLE_MAX_CHARS) {
        Some((end, _)) => title.get(..end).unwrap_or(title).to_owned(),
        None => title.to_owned(),
    }
}

/// Everything but the unreserved characters, so the value is plain ASCII.
pub(super) fn percent_encode(text: &str) -> String {
    use std::fmt::Write as _;
    let mut out = String::with_capacity(text.len() * 2);
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(byte));
        } else {
            // Writing to a `String` cannot fail.
            let _ = write!(out, "%{byte:02X}");
        }
    }
    out
}

/// A file name from a title: the characters file systems refuse become a
/// dash, as the page does for CSV, and an empty title falls back to `fallback`.
pub(super) fn file_stem(title: &str, fallback: &str) -> String {
    let safe: String = title
        .chars()
        .map(|c| {
            if c < ' ' || "\\/:*?\"<>|".contains(c) {
                '-'
            } else {
                c
            }
        })
        .collect();
    let safe = safe.trim();
    if safe.is_empty() {
        fallback.to_owned()
    } else {
        safe.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn decoded(value: &HeaderValue) -> serde_json::Value {
        let text = value.to_str().unwrap();
        let mut bytes = Vec::new();
        let raw = text.as_bytes();
        let mut i = 0;
        while i < raw.len() {
            if raw[i] == b'%' {
                bytes.push(u8::from_str_radix(&text[i + 1..i + 3], 16).unwrap());
                i += 3;
            } else {
                bytes.push(raw[i]);
                i += 1;
            }
        }
        serde_json::from_slice(&bytes).unwrap()
    }

    #[test]
    fn the_report_is_encoded_json_with_the_contract_keys() {
        let value = Report {
            sheets: 3,
            failed: vec![Failed {
                id: 5,
                title: "الإيرادات".into(),
                code: "query_timeout",
            }],
            truncated: vec![Cut {
                id: 7,
                title: "Orders".into(),
                rows: 5000,
            }],
        }
        .header()
        .unwrap();
        assert!(value.to_str().unwrap().is_ascii());
        assert_eq!(
            decoded(&value),
            serde_json::json!({
                "sheets": 3,
                "failed": [{ "id": 5, "title": "الإيرادات", "code": "query_timeout" }],
                "truncated": [{ "id": 7, "title": "Orders", "rows": 5000 }],
            })
        );
    }

    #[test]
    fn titles_are_cut_at_sixty_characters() {
        let long = "ب".repeat(100);
        let value = Report {
            sheets: 2,
            failed: vec![Failed {
                id: 1,
                title: long,
                code: "forbidden",
            }],
            truncated: Vec::new(),
        }
        .header()
        .unwrap();
        let title = decoded(&value)["failed"][0]["title"]
            .as_str()
            .unwrap()
            .to_owned();
        assert_eq!(title.chars().count(), 60);
    }

    #[test]
    fn a_report_over_four_kilobytes_drops_its_last_entries() {
        let failed = (0..40)
            .map(|id| Failed {
                id,
                title: "ب".repeat(60),
                code: "query_failed",
            })
            .collect();
        let value = Report {
            sheets: 41,
            failed,
            truncated: Vec::new(),
        }
        .header()
        .unwrap();
        assert!(value.len() <= 4096);
        let kept = decoded(&value)["failed"].as_array().unwrap().len();
        assert!(kept > 0 && kept < 40, "{kept}");
        assert_eq!(decoded(&value)["failed"][0]["id"], 0);
    }

    #[test]
    fn file_names_lose_what_file_systems_refuse() {
        assert_eq!(
            file_stem("مبيعات: الشهر/الأول", "dashboard-3"),
            "مبيعات- الشهر-الأول"
        );
        assert_eq!(file_stem("  ", "dashboard-3"), "dashboard-3");
        assert_eq!(file_stem("a\"b<c>|d\\e", "x"), "a-b-c--d-e");
        assert_eq!(
            percent_encode("مبيعات.xlsx"),
            "%D9%85%D8%A8%D9%8A%D8%B9%D8%A7%D8%AA.xlsx"
        );
    }
}
