//! The only two ways a name or a value enters the SQL: a name between
//! backticks, or a text between quotes. Both refuse what cannot be written
//! safely, so nothing the question's author typed can change the query.

use crate::mbql::refusal::Refusal;

/// `` `name` ``. A backtick in the name cannot be quoted, so it is refused.
pub(super) fn quote(name: &str) -> Result<String, Refusal> {
    if name.contains('`') || name.contains('\0') {
        return Err(Refusal::Backtick(name.to_owned()));
    }
    Ok(format!("`{name}`"))
}

/// A text between single quotes, with `'` doubled and `\` escaped. The
/// engine's template would read `{{` and `[[` in it as its own syntax, so a
/// value holding either is refused.
pub(super) fn text(value: &str) -> Result<String, Refusal> {
    if value.contains("{{") || value.contains("[[") || value.contains('\0') {
        return Err(Refusal::Placeholder);
    }
    let mut out = String::with_capacity(value.len() + 2);
    out.push('\'');
    for c in value.chars() {
        match c {
            '\'' => out.push_str("''"),
            '\\' => out.push_str("\\\\"),
            other => out.push(other),
        }
    }
    out.push('\'');
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_go_between_backticks_and_a_backtick_is_refused() {
        assert_eq!(quote("order items").unwrap(), "`order items`");
        assert_eq!(quote("a`b"), Err(Refusal::Backtick("a`b".to_owned())));
        assert!(quote("a\0b").is_err());
    }

    #[test]
    fn texts_are_escaped_and_placeholders_refused() {
        assert_eq!(text("plain").unwrap(), "'plain'");
        assert_eq!(text("it's").unwrap(), "'it''s'");
        assert_eq!(text(r"a\b").unwrap(), r"'a\\b'");
        assert_eq!(text(r"50%_\'").unwrap(), r"'50%_\\'''");
        assert_eq!(text("{{x}}"), Err(Refusal::Placeholder));
        assert_eq!(text("a [[b"), Err(Refusal::Placeholder));
        assert_eq!(text("مرحبا").unwrap(), "'مرحبا'");
        assert!(text("a\0b").is_err());
    }
}
