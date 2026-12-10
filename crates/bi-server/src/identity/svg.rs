//! SVG logos: the size of one, and the refusal of one that holds anything
//! active. The browser shows a logo through `<img>`, where nothing in it runs,
//! and it is served under a policy that allows no script; this is the third
//! guard, against a file opened on its own.

use super::IdentityError;
use super::logo::Inspected;

const BOM: &[u8] = b"\xEF\xBB\xBF";
const SVG_NAMESPACE: &str = "http://www.w3.org/2000/svg";
/// The largest side an SVG may claim.
const MAX_SIDE: f64 = 100_000.0;
/// Refused wherever they appear. Entity and attribute-list declarations are
/// among them because they can put markup or an attribute where the checks of
/// tags below would not see it.
const FORBIDDEN: [&str; 5] = [
    "<script",
    "<foreignobject",
    "javascript:",
    "<!entity",
    "<!attlist",
];

/// A start tag or a processing instruction.
struct Tag<'a> {
    name: &'a str,
    attributes: Vec<(&'a str, &'a str)>,
}

/// An SVG is a file that starts with `<svg` or `<?xml`, after a byte order
/// mark if it has one.
pub fn inspect(bytes: &[u8]) -> Result<Inspected, IdentityError> {
    let bytes = bytes.strip_prefix(BOM).unwrap_or(bytes);
    if !bytes.starts_with(b"<svg") && !bytes.starts_with(b"<?xml") {
        return Err(IdentityError::LogoType);
    }
    // Only ASCII is looked for, which a lossy reading keeps.
    let text = String::from_utf8_lossy(bytes);
    if is_active(&text) {
        return Err(IdentityError::LogoUnsafe);
    }
    let (width, height) = size(&text).ok_or(IdentityError::LogoType)?;
    Ok(Inspected {
        mime: "image/svg+xml",
        width,
        height,
    })
}

/// A script, a foreign object, a `javascript:` address, an event attribute, a
/// link out of the file or an animation that writes one, in any letter case;
/// markup of another namespace; a style that loads from outside the file.
fn is_active(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    if FORBIDDEN.iter().any(|forbidden| lower.contains(forbidden)) {
        return true;
    }
    // Split from the file as written: the markers of a comment or a CDATA
    // section are matched in their own case.
    let tags = tags(text);
    let folded = |name: &str| local(name).to_ascii_lowercase();
    let active = tags.iter().any(|tag| {
        matches!(folded(tag.name).as_str(), "script" | "foreignobject")
            || tag.attributes.iter().any(|&(name, value)| {
                let name = folded(name);
                name.starts_with("on")
                    || (name == "href" && !value.starts_with('#'))
                    || (name == "attributename" && folded(unescaped_xml(value).trim()) == "href")
            })
    });
    active || is_foreign(&tags) || loads_from_outside(text)
}

/// An element of a namespace other than SVG's, which a browser opening the
/// file may give a meaning of its own (XHTML's `<iframe>`): one whose prefix
/// is unbound or bound to another namespace anywhere in the file, or any
/// default namespace but SVG's. Attributes of other namespaces, which editors
/// write, stay.
fn is_foreign(tags: &[Tag<'_>]) -> bool {
    let elements = || tags.iter().filter(|tag| !tag.name.starts_with('?'));
    let bound: Vec<(&str, &str)> = elements()
        .flat_map(|tag| tag.attributes.iter())
        .filter_map(|&(name, uri)| Some((name.strip_prefix("xmlns")?, uri)))
        .collect();
    let foreign_default = bound
        .iter()
        .any(|&(prefix, uri)| prefix.is_empty() && uri != SVG_NAMESPACE);
    foreign_default
        || elements().any(|tag| {
            let Some((prefix, _)) = tag.name.split_once(':') else {
                return false;
            };
            let mut uris = bound
                .iter()
                .filter(|&&(name, _)| name.strip_prefix(':') == Some(prefix))
                .map(|&(_, uri)| uri)
                .peekable();
            uris.peek().is_none() || uris.any(|uri| uri != SVG_NAMESPACE)
        })
}

/// A stylesheet import, an image set, or a `url(` that leaves the file,
/// wherever CSS is read: a `<style>`, a `style` attribute or a presentation
/// attribute such as `fill`. Read after the escapes an XML reader and then a
/// CSS reader decode, so neither hides one.
fn loads_from_outside(text: &str) -> bool {
    let css = unescaped_css(&unescaped_xml(text)).to_ascii_lowercase();
    let quote_or_space = |c: char| c.is_ascii_whitespace() || c == '"' || c == '\'';
    css.contains("@import")
        || css.contains("image-set(")
        || css
            .split("url(")
            .skip(1)
            .any(|address| !address.trim_start_matches(quote_or_space).starts_with('#'))
}

/// `text` with the character references and predefined entities an XML
/// reader replaces turned into their characters. Declared entities are
/// refused before this is read, so none is left that a reader would expand.
fn unescaped_xml(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let (decoded, used) = reference(rest).unwrap_or(('&', 1));
        out.push(decoded);
        rest = &rest[used..];
    }
    out.push_str(rest);
    out
}

/// The character the reference that starts `text` stands for, and the
/// length of the reference.
fn reference(text: &str) -> Option<(char, usize)> {
    let end = text.find(';')?;
    let decoded = match text.get(1..end)? {
        "lt" => '<',
        "gt" => '>',
        "amp" => '&',
        "quot" => '"',
        "apos" => '\'',
        name => {
            let number = name.strip_prefix('#')?;
            let code = match number.strip_prefix(['x', 'X']) {
                Some(hex) => u32::from_str_radix(hex, 16).ok()?,
                None => number.parse().ok()?,
            };
            char::from_u32(code)?
        }
    };
    Some((decoded, end + 1))
}

/// `text` with CSS escapes turned into their characters: a backslash and up
/// to six hex digits, which one white space may follow, or a backslash and
/// the character it keeps from being read as syntax.
fn unescaped_css(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        let mut code = 0;
        let mut digits = 0;
        while let Some(digit) = chars.peek().and_then(|next| next.to_digit(16)) {
            if digits == 6 {
                break;
            }
            code = code * 16 + digit;
            digits += 1;
            chars.next();
        }
        if digits > 0 {
            chars.next_if(char::is_ascii_whitespace);
            out.push(char::from_u32(code).unwrap_or(char::REPLACEMENT_CHARACTER));
        } else if let Some(kept) = chars.next() {
            out.push(kept);
        }
    }
    out
}

/// `width` and `height` of the root in pixels, else the shape of its
/// `viewBox`.
fn size(text: &str) -> Option<(u32, u32)> {
    let root = tags(text)
        .into_iter()
        .find(|tag| !tag.name.starts_with('?'))?;
    if local(root.name) != "svg" {
        return None;
    }
    let attribute = |wanted: &str| {
        let found = root.attributes.iter().find(|(name, _)| *name == wanted);
        found.map(|(_, value)| *value)
    };
    let given = |name| attribute(name).and_then(length);
    match (given("width"), given("height")) {
        (Some(width), Some(height)) => Some((side(width)?, side(height)?)),
        _ => {
            let mut numbers = attribute("viewBox")?
                .split(|c: char| c == ',' || c.is_ascii_whitespace())
                .filter(|part| !part.is_empty())
                .skip(2);
            let width = length(numbers.next()?)?;
            let height = length(numbers.next()?)?;
            Some((side(width)?, side(height)?))
        }
    }
}

/// A positive number of pixels; other units say nothing here.
fn length(value: &str) -> Option<f64> {
    let value = value.trim();
    let number: f64 = value.strip_suffix("px").unwrap_or(value).parse().ok()?;
    (number.is_finite() && number > 0.0).then_some(number)
}

fn side(length: f64) -> Option<u32> {
    // The cast is exact: the value is a whole number from 1 to `MAX_SIDE`.
    (length <= MAX_SIDE).then(|| length.round().max(1.0) as u32)
}

/// The name without its namespace prefix.
fn local(name: &str) -> &str {
    name.rsplit(':').next().unwrap_or(name)
}

/// Every start tag and processing instruction, read the way an XML parser
/// splits the file: nothing inside a comment or a CDATA section is one, and a
/// quoted value never ends one.
fn tags(mut rest: &str) -> Vec<Tag<'_>> {
    let mut found = Vec::new();
    while let Some(start) = rest.find('<') {
        rest = &rest[start + 1..];
        if let Some(inside) = rest.strip_prefix("!--") {
            rest = after(inside, "-->");
        } else if let Some(inside) = rest.strip_prefix("![CDATA[") {
            rest = after(inside, "]]>");
        } else if rest.starts_with('!') {
            rest = skip_declaration(rest);
        } else if rest.starts_with('?') {
            let end = rest.find("?>").unwrap_or(rest.len());
            found.push(start_tag(&rest[..end]).0);
            rest = after(&rest[end..], "?>");
        } else if !rest.starts_with('/') {
            let (tag, remaining) = start_tag(rest);
            found.push(tag);
            rest = remaining;
        }
    }
    found
}

fn after<'a>(text: &'a str, end: &str) -> &'a str {
    text.find(end).map_or("", |at| &text[at + end.len()..])
}

/// What follows a `<!DOCTYPE` up to its end or its internal subset, whose
/// quoted names may hold `<`.
fn skip_declaration(mut rest: &str) -> &str {
    while let Some(at) = rest.find(['"', '\'', '>', '[']) {
        let found = &rest[at..at + 1];
        rest = &rest[at + 1..];
        match found {
            "\"" | "'" => rest = after(rest, found),
            _ => return rest,
        }
    }
    ""
}

/// The tag that starts `text`, just past its `<`, and what follows it.
fn start_tag(text: &str) -> (Tag<'_>, &str) {
    let ends_name = |c: char| c.is_ascii_whitespace() || matches!(c, '/' | '>' | '<' | '=');
    let (name, mut rest) = text.split_at(text.find(ends_name).unwrap_or(text.len()));
    let mut attributes = Vec::new();
    loop {
        rest = rest.trim_start_matches(|c: char| c.is_ascii_whitespace() || c == '/' || c == '=');
        if rest.is_empty() || rest.starts_with(['>', '<']) {
            return (Tag { name, attributes }, rest);
        }
        let (attribute, after_name) = rest.split_at(rest.find(ends_name).unwrap_or(rest.len()));
        let (value, after_value) = attribute_value(after_name);
        attributes.push((attribute, value));
        rest = after_value;
    }
}

/// The value after an attribute's name, empty without one, and what follows.
fn attribute_value(text: &str) -> (&str, &str) {
    let trimmed = text.trim_start_matches(|c: char| c.is_ascii_whitespace());
    let Some(value) = trimmed.strip_prefix('=') else {
        return ("", trimmed);
    };
    let value = value.trim_start_matches(|c: char| c.is_ascii_whitespace());
    for quote in ['"', '\''] {
        if let Some(quoted) = value.strip_prefix(quote) {
            return quoted.split_once(quote).unwrap_or((quoted, ""));
        }
    }
    let end = value.find(|c: char| c.is_ascii_whitespace() || c == '>');
    value.split_at(end.unwrap_or(value.len()))
}

#[cfg(test)]
#[path = "svg_tests.rs"]
mod tests;
