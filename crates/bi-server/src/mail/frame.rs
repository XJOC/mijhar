//! The frame every message shares: a 600px white card on a light ground, in
//! tables and inline styles, which every mail client draws. A message is
//! built into a buffer capped at 256 KB, and nothing in it is fetched from
//! elsewhere: no image, no tracking.

use super::format::escape;

/// The most a message's HTML may take.
pub const MAX_HTML_BYTES: usize = 256 * 1024;
/// A value from the database is cut to this many characters in a message.
pub const MAX_CELL_CHARS: usize = 120;

// The light palette, always: a mail client does not follow the app's theme.
pub const INK: &str = "#15181d";
pub const INK_2: &str = "#3a414b";
pub const MUTED: &str = "#5f6672";
pub const SEAM: &str = "#e2e5e9";
pub const GROUND: &str = "#f3f4f6";
pub const PANEL_2: &str = "#f6f7f9";
pub const ACCENT: &str = "#0e7799";
pub const WARN: &str = "#946200";
/// The dot of a card that failed.
pub const CORAL: &str = "#c4452d";

const CLOSE: &str = "</td></tr></table></td></tr></table></body></html>";

/// A message as it goes out and as it is previewed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rendered {
    pub subject: String,
    pub preheader: String,
    pub html: String,
    pub text: String,
}

/// The buffer the HTML is written into. A write that would pass the cap is
/// dropped whole, so the message ends early instead of growing; room for the
/// closing tags is always kept, so it still ends well formed.
pub struct Page {
    html: String,
}

impl Page {
    /// The document up to the inside of the card.
    pub fn open(subject: &str, preheader: &str) -> Self {
        let mut page = Self::empty();
        page.push(&format!(
            "<!DOCTYPE html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\">\
             <meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
             <title>{}</title></head>\
             <body style=\"margin:0;padding:0;background:{GROUND};\">",
            escape(subject)
        ));
        // The preview text a mail client shows beside the subject; it stays
        // out of the page itself.
        page.element(
            "div",
            "display:none;max-height:0;overflow:hidden;opacity:0;",
            &escape(preheader),
        );
        page.push(&format!(
            "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" dir=\"rtl\" \
             style=\"background:{GROUND};\"><tr><td align=\"center\" style=\"padding:24px 12px;\">\
             <table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" dir=\"rtl\" \
             style=\"max-width:600px;background:#ffffff;border:1px solid {SEAM};border-radius:8px;\
             font-family:Tahoma,Arial,sans-serif;color:{INK};\"><tr><td style=\"padding:24px;text-align:right;\">"
        ));
        page
    }

    fn empty() -> Self {
        Self {
            html: String::with_capacity(8 * 1024),
        }
    }

    pub fn push(&mut self, piece: &str) {
        if self.html.len() + piece.len() + CLOSE.len() <= MAX_HTML_BYTES {
            self.html.push_str(piece);
        }
    }

    /// An element with an inline style, and `inner` already escaped.
    pub fn element(&mut self, tag: &str, style: &str, inner: &str) {
        self.push(&format!("<{tag} style=\"{style}\">{inner}</{tag}>"));
    }

    /// Whether the cap has been reached, so a caller can stop adding blocks.
    pub fn is_full(&self) -> bool {
        self.html.len() + CLOSE.len() >= MAX_HTML_BYTES
    }

    /// Whether `bytes` more still fit, with the closing tags after them.
    pub fn has_room(&self, bytes: usize) -> bool {
        self.html.len() + bytes + CLOSE.len() <= MAX_HTML_BYTES
    }

    pub fn finish(mut self) -> String {
        self.html.push_str(CLOSE);
        self.html
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_write_past_the_cap_is_dropped_whole_and_the_page_still_closes() {
        let mut page = Page::empty();
        let piece = "x".repeat(100_000);
        page.push(&piece);
        page.push(&piece);
        page.push(&piece);
        assert_eq!(page.html.len(), 200_000);
        page.push("short");
        assert_eq!(page.html.len(), 200_005);
        page.push(&piece);
        assert_eq!(page.html.len(), 200_005);
        let html = page.finish();
        assert!(html.ends_with("</body></html>"));
        assert!(html.len() <= MAX_HTML_BYTES);
    }

    #[test]
    fn filling_the_page_to_the_brim_still_leaves_it_closed_within_the_cap() {
        let mut page = Page::open("s", "p");
        // Pieces of 997 bytes stop fitting a little short of the cap; single
        // bytes then fill what is left.
        for size in [997, 1] {
            let mut guard = 0;
            while !page.is_full() && guard < MAX_HTML_BYTES {
                let before = page.html.len();
                page.push(&"y".repeat(size));
                guard += 1;
                if page.html.len() == before {
                    break;
                }
            }
        }
        let html = page.finish();
        assert!(html.len() <= MAX_HTML_BYTES, "{}", html.len());
        assert!(html.ends_with("</body></html>"));
    }

    #[test]
    fn the_subject_and_preheader_are_escaped() {
        let html = Page::open("<b>&", "\"<i>").finish();
        assert!(html.contains("<title>&lt;b&gt;&amp;</title>"), "{html}");
        assert!(html.contains("&quot;&lt;i&gt;"), "{html}");
        assert!(!html.contains("<b>") && !html.contains("<i>"));
    }
}
