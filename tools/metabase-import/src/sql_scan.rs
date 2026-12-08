//! Finds the `{{name}}` uses in a SQL text that the template would replace,
//! and in `tables.rs` the aliases a query gives its tables.
//! Strings, quoted names and comments are skipped by the same rules as
//! `bi_engine::template`, whose lexer is private to the engine: a tag the
//! template leaves alone must be left alone here too.

mod tables;

use std::ops::Range;

pub(crate) use tables::table_aliases;

/// One `{{name}}` outside strings and comments.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct TagUse<'a> {
    /// Trimmed, as the template reads it.
    pub(crate) name: &'a str,
    /// From the first `{` to just past the last `}`.
    pub(crate) range: Range<usize>,
    /// Inside an optional block `[[ ... ]]`.
    pub(crate) in_block: bool,
}

pub(crate) fn tag_uses(sql: &str) -> Vec<TagUse<'_>> {
    let bytes = sql.as_bytes();
    let mut uses = Vec::new();
    let mut in_block = false;
    // Every index sits on an ASCII byte or at the end, so slicing `sql` at
    // one is always on a char boundary.
    let mut i = 0;
    while let Some(&byte) = bytes.get(i) {
        i = match (byte, bytes.get(i + 1).copied()) {
            (b'\'' | b'"' | b'`', _) => skip_quoted(bytes, i),
            (b'#', _) => skip_line(bytes, i),
            (b'-', Some(b'-')) if is_dash_comment(bytes, i) => skip_line(bytes, i),
            (b'/', Some(b'*')) => find(bytes, i + 2, b"*/").map_or(bytes.len(), |end| end + 2),
            (b'[', Some(b'[')) => {
                in_block = true;
                i + 2
            }
            (b']', Some(b']')) if in_block => {
                in_block = false;
                i + 2
            }
            (b'{', Some(b'{')) => {
                // An unclosed `{{` is the template's error to report.
                let Some(close) = find(bytes, i + 2, b"}}") else {
                    break;
                };
                let name = sql.get(i + 2..close).unwrap_or_default().trim();
                uses.push(TagUse {
                    name,
                    range: i..close + 2,
                    in_block,
                });
                close + 2
            }
            _ => i + 1,
        };
    }
    uses
}

/// Index just past the closing quote. `''` doubles a quote everywhere; a
/// backslash escapes only inside string literals, as in MySQL's default mode.
fn skip_quoted(bytes: &[u8], start: usize) -> usize {
    let quote = bytes.get(start).copied();
    let mut i = start + 1;
    while let Some(&byte) = bytes.get(i) {
        if byte == b'\\' && quote != Some(b'`') {
            i += 2;
        } else if Some(byte) == quote {
            if bytes.get(i + 1).copied() != quote {
                return i + 1;
            }
            i += 2;
        } else {
            i += 1;
        }
    }
    bytes.len()
}

/// MySQL only treats `--` as a comment when whitespace or a control character
/// follows, so `5--1` stays arithmetic.
fn is_dash_comment(bytes: &[u8], i: usize) -> bool {
    bytes.get(i + 2).is_none_or(|&c| c <= b' ')
}

fn skip_line(bytes: &[u8], start: usize) -> usize {
    find(bytes, start, b"\n").map_or(bytes.len(), |end| end + 1)
}

fn find(bytes: &[u8], from: usize, needle: &[u8]) -> Option<usize> {
    bytes
        .get(from..)?
        .windows(needle.len())
        .position(|w| w == needle)
        .map(|n| from + n)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(sql: &str) -> Vec<&str> {
        tag_uses(sql).iter().map(|u| u.name).collect()
    }

    #[test]
    fn finds_each_use_with_its_place() {
        let sql = "SELECT 1 WHERE {{ a }} AND {{a}} [[AND x = {{b}}]] AND {{c}}";
        let uses = tag_uses(sql);
        let found: Vec<_> = uses.iter().map(|u| (u.name, u.in_block)).collect();
        assert_eq!(
            found,
            [("a", false), ("a", false), ("b", true), ("c", false)]
        );
        assert_eq!(&sql[uses[0].range.clone()], "{{ a }}");
        assert_eq!(&sql[uses[3].range.clone()], "{{c}}");
    }

    #[test]
    fn skips_strings_and_quoted_names() {
        let sql = "SELECT '{{a}}', 'it''s {{b}}', 'x\\' {{c}}', \"{{d}}\", `{{e}}` WHERE {{f}}";
        assert_eq!(names(sql), ["f"]);
    }

    #[test]
    fn skips_comments() {
        let sql = "SELECT 1 -- {{a}}\nWHERE {{b}} # {{c}}\n/* {{d}} */ AND 5--{{e}}";
        assert_eq!(names(sql), ["b", "e"]);
    }

    #[test]
    fn brackets_in_strings_open_no_block() {
        let uses = tag_uses("SELECT '[[' WHERE {{a}}");
        assert!(!uses[0].in_block);
    }

    #[test]
    fn an_unclosed_tag_ends_the_scan() {
        assert_eq!(names("SELECT {{a}} WHERE {{b"), ["a"]);
        assert!(names("SELECT '{{a}}").is_empty());
        assert!(names("SELECT 1 /* {{a}}").is_empty());
    }

    #[test]
    fn multibyte_text_keeps_ranges_on_char_boundaries() {
        let sql = "SELECT 'مجهر' AS اسم WHERE {{تاريخ}}";
        let uses = tag_uses(sql);
        assert_eq!(uses[0].name, "تاريخ");
        assert_eq!(&sql[uses[0].range.clone()], "{{تاريخ}}");
    }
}
