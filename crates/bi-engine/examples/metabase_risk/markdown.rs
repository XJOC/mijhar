//! Finds which Markdown features a dashboard text card uses, so the text
//! cards can be designed for the ones in use. The text is scanned line by
//! line and never kept or printed.

/// The features in print order. `features` answers in the same order.
pub(crate) const FEATURES: [&str; 8] = [
    "markdown heading",
    "bold or italic",
    "link",
    "list",
    "image",
    "table",
    "code",
    "html tag",
];

/// Which of `FEATURES` the text uses.
pub(crate) fn features(text: &str) -> [bool; 8] {
    let mut found = [false; 8];
    for line in text.lines() {
        let checks = [
            heading(line),
            emphasis(line, '*') || emphasis(line, '_'),
            link(line),
            list_item(line),
            line.contains("![") || line.contains("<img"),
            table_rule(line),
            line.contains('`'),
            html_tag(line),
        ];
        for (seen, check) in found.iter_mut().zip(checks) {
            *seen |= check;
        }
    }
    found
}

/// `# Title` to `###### Title`.
fn heading(line: &str) -> bool {
    let marks = line.trim_start().trim_start_matches('#');
    let level = line.trim_start().len() - marks.len();
    (1..=6).contains(&level) && (marks.is_empty() || marks.starts_with(' '))
}

/// `- item`, `* item`, `+ item`, `1. item` or `1) item`.
fn list_item(line: &str) -> bool {
    let line = line.trim_start();
    if ["- ", "* ", "+ "].iter().any(|mark| line.starts_with(mark)) {
        return true;
    }
    let number = line.trim_start_matches(|c: char| c.is_ascii_digit());
    number.len() < line.len() && (number.starts_with(". ") || number.starts_with(") "))
}

/// A table's rule under its header row, such as `|---|:--:|`.
fn table_rule(line: &str) -> bool {
    let line = line.trim();
    line.contains('|') && line.contains('-') && line.chars().all(|c| "|-: ".contains(c))
}

/// `[text](target)` that is not an image, or a bare web address.
fn link(line: &str) -> bool {
    let labelled = line.match_indices("](").any(|(end, _)| {
        line[..end]
            .rfind('[')
            .is_some_and(|start| !line[..start].ends_with('!'))
    });
    let bare = ["http://", "https://"].iter().any(|scheme| {
        line.match_indices(scheme)
            .any(|(at, _)| !line[..at].ends_with('('))
    });
    labelled || bare
}

/// Text between two `mark`s that touch it, as in `**bold**` or `_italic_`.
/// An underscore inside a word, as in `created_at`, does not count.
fn emphasis(line: &str, mark: char) -> bool {
    let chars: Vec<char> = line.chars().collect();
    let mut open = false;
    for (i, &c) in chars.iter().enumerate() {
        if c != mark {
            continue;
        }
        let before = i.checked_sub(1).and_then(|j| chars.get(j)).copied();
        let after = chars.get(i + 1).copied();
        let word = |side: Option<char>| mark == '_' && side.is_some_and(char::is_alphanumeric);
        let touches = |side: Option<char>| side.is_some_and(|s| !s.is_whitespace() && s != mark);
        if open && touches(before) && !word(after) {
            return true;
        }
        open |= touches(after) && !word(before);
    }
    false
}

/// `<b>`, `</div>` or `<span class="x">`. An address in angle brackets,
/// such as `<https://example.org>`, is a link instead.
fn html_tag(line: &str) -> bool {
    line.match_indices('<').any(|(at, _)| {
        let rest = &line[at + 1..];
        let rest = rest.strip_prefix('/').unwrap_or(rest);
        let name = rest.len()
            - rest
                .trim_start_matches(|c: char| c.is_ascii_alphanumeric())
                .len();
        rest.starts_with(|c: char| c.is_ascii_alphabetic())
            && rest[name..].starts_with(['>', ' ', '/'])
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_feature_is_found_on_its_own() {
        let samples = [
            "## Sales",
            "a **b** and _c_",
            "see [the report](https://x.example)",
            "1. first",
            "![chart](https://x.example/i.png)",
            "|:--|--:|",
            "run `total`",
            "<br>",
        ];
        for (index, sample) in samples.iter().enumerate() {
            let expected: Vec<bool> = (0..8).map(|i| i == index).collect();
            assert_eq!(features(sample).to_vec(), expected, "{sample}");
        }
    }

    #[test]
    fn plain_text_has_no_feature() {
        let plain = "#5 in created_at, 2 * 3 < 7, a - b, <https://x.example> ok";
        assert_eq!(
            features(plain),
            [false, false, true, false, false, false, false, false]
        );
        assert_eq!(features("no #tag, snake_case_name, *, -1"), [false; 8]);
    }
}
