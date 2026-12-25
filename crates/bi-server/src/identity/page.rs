//! The first page as the organization's identity shows it: its name, its tab
//! icon and its colours are written into `index.html` before any script runs,
//! so Mijhar's own never flash first.

use bi_store::models::{LogoMeta, LogoSlot};
use sha2::{Digest, Sha256};

use super::palette::{self, Themed, Tokens};
use super::{Brand, DEFAULT_NAME, RIYAL, logo_url};
use crate::auth::hex;

/// Where the tab icon is served when no square logo can be it.
pub const ICON_PATH: &str = "/identity-icon.svg";

/// `None` while the identity is Mijhar's: the page is served as built.
pub fn personalise(page: &str, brand: &Brand) -> Option<String> {
    let logo = brand.logos.iter().find(|logo| logo.slot == LogoSlot::Light);
    let own = brand.name == DEFAULT_NAME && brand.primary.is_none() && logo.is_none();
    if own && brand.currency == RIYAL {
        return None;
    }
    let titled = replace(page, "<title>", "</title>", &escape(&brand.name));
    let mut page = if own {
        titled
    } else {
        with_icon(&titled, &icon_link(brand, logo))
    };
    if brand.currency != RIYAL {
        // On the root before any script runs, so no amount is drawn in riyals first.
        let root = format!("<html data-currency=\"{}\"", escape(&brand.currency));
        page = page.replacen("<html", &root, 1);
    }
    if let Some(tokens) = &brand.tokens
        && let Some(end) = page.find("</head>")
    {
        // Last in the head, after the bundle's stylesheet, so it wins.
        page.insert_str(end, &style(tokens));
    }
    Some(page)
}

/// The article "ال" is skipped, as the web's monograms do (`initialOf`), or
/// most Arabic names would give the same "ا".
fn letter_of(name: &str) -> String {
    let name = name.trim();
    let word = name.strip_prefix("ال").filter(|rest| !rest.is_empty());
    let first = word.unwrap_or(name).chars().next();
    first
        .map(|c| c.to_uppercase().collect())
        .unwrap_or_default()
}

/// The tab icon of an identity without a square logo: the name's letter on the
/// accent.
pub fn letter_icon(brand: &Brand) -> String {
    let (fill, ink) = palette::icon_colors(brand.tokens.as_ref());
    let letter = escape(&letter_of(&brand.name));
    format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\">\
         <rect width=\"64\" height=\"64\" rx=\"12\" fill=\"{fill}\"/>\
         <text x=\"32\" y=\"33\" font-family=\"system-ui, sans-serif\" font-size=\"38\" \
         font-weight=\"600\" text-anchor=\"middle\" dominant-baseline=\"central\" \
         fill=\"{ink}\">{letter}</text></svg>"
    )
}

/// The square logo, else the letter. The address changes with what it shows,
/// because browsers keep a tab icon long.
fn icon_link(brand: &Brand, logo: Option<&LogoMeta>) -> String {
    // Over 1.5 to 1 a logo is wide, and unreadable at the size of a tab icon.
    let square = logo.filter(|logo| logo.width.saturating_mul(2) <= logo.height.saturating_mul(3));
    let (mime, href) = match square {
        Some(logo) => (logo.mime.as_str(), logo_url(logo)),
        None => {
            let version = hex::encode(&Sha256::digest(letter_icon(brand).as_bytes()));
            ("image/svg+xml", format!("{ICON_PATH}?v={version}"))
        }
    };
    format!("<link rel=\"icon\" type=\"{mime}\" href=\"{href}\" />")
}

/// The tokens over the ones `tokens.css` sets, for both themes, and for a
/// light device before the bundle has chosen a theme. Every value is a colour
/// the server derived, so nothing a user typed reaches the CSS. The id lets
/// the UI replace the element when the identity is saved.
fn style(tokens: &Themed<Tokens>) -> String {
    let values = |tokens: &Tokens| {
        format!(
            "--color-accent:{};--color-accent-text:{};--color-on-accent:{}",
            tokens.accent, tokens.accent_text, tokens.on_accent
        )
    };
    let (dark, light) = (values(&tokens.dark), values(&tokens.light));
    format!(
        "<style id=\"identity-tokens\">:root{{{dark}}}\
         :root[data-theme='light'],[data-theme='light']{{{light}}}\
         @media (prefers-color-scheme:light){{:root:not([data-theme]){{{light}}}}}</style>"
    )
}

/// `page` with what stands between `open` and `close` replaced; as it is when
/// either is missing.
fn replace(page: &str, open: &str, close: &str, content: &str) -> String {
    let Some((before, rest)) = page.split_once(open) else {
        return page.to_owned();
    };
    match rest.split_once(close) {
        Some((_, after)) => format!("{before}{open}{content}{close}{after}"),
        None => page.to_owned(),
    }
}

/// The page with `link` as its one icon link.
fn with_icon(page: &str, link: &str) -> String {
    if let Some(start) = page.find("<link rel=\"icon\"")
        && let Some(length) = page[start..].find('>')
    {
        let (before, rest) = page.split_at(start);
        return format!("{before}{link}{}", &rest[length + 1..]);
    }
    page.replacen("</head>", &format!("{link}</head>"), 1)
}

/// For text and quoted attributes in HTML and SVG.
fn escape(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for character in text.chars() {
        match character {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            other => escaped.push(other),
        }
    }
    escaped
}

#[cfg(test)]
#[path = "page_tests.rs"]
mod tests;

#[cfg(test)]
mod letter_tests {
    use super::letter_of;

    #[test]
    fn the_article_is_skipped_so_arabic_names_do_not_all_give_the_same_letter() {
        assert_eq!(letter_of("الرواسي"), "ر");
        assert_eq!(letter_of("  المتجر "), "م");
        assert_eq!(letter_of("ال"), "ا");
        assert_eq!(letter_of("مِجهَر"), "م");
        assert_eq!(letter_of("acme"), "A");
        assert_eq!(letter_of(""), "");
    }
}
