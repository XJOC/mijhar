//! The HTML of the alert message: tables and inline styles only, which every
//! mail client draws, written into a buffer with a cap.

use super::super::format::{clip, escape};
use super::super::value::{Reading, Sample};
use super::{
    ACCENT, AlertMail, Facts, GROUND, INK, INK_2, MAX_CELL_CHARS, MAX_HTML_BYTES, MUTED, PANEL_2,
    SEAM, WARN, rows_phrase,
};

/// The buffer the HTML is written into. A write that would pass the cap is
/// dropped whole, so the message ends early instead of growing.
pub(super) struct Page {
    html: String,
}

impl Page {
    fn push(&mut self, piece: &str) {
        if self.html.len() + piece.len() <= MAX_HTML_BYTES {
            self.html.push_str(piece);
        }
    }

    /// An element with an inline style, and `inner` already escaped.
    fn element(&mut self, tag: &str, style: &str, inner: &str) {
        self.push(&format!("<{tag} style=\"{style}\">{inner}</{tag}>"));
    }
}

pub(super) fn build(mail: &AlertMail, facts: &Facts) -> String {
    let mut page = Page {
        html: String::with_capacity(8 * 1024),
    };
    page.push(&format!(
        "<!DOCTYPE html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\">\
         <meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
         <title>{}</title></head>\
         <body style=\"margin:0;padding:0;background:{GROUND};\">",
        escape(&facts.subject)
    ));
    // The preview text a mail client shows beside the subject; it stays out
    // of the page itself.
    page.element(
        "div",
        "display:none;max-height:0;overflow:hidden;opacity:0;",
        &escape(&facts.preheader),
    );
    page.push(&format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" dir=\"rtl\" \
         style=\"background:{GROUND};\"><tr><td align=\"center\" style=\"padding:24px 12px;\">\
         <table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" dir=\"rtl\" \
         style=\"max-width:600px;background:#ffffff;border:1px solid {SEAM};border-radius:8px;\
         font-family:Tahoma,Arial,sans-serif;color:{INK};\"><tr><td style=\"padding:24px;text-align:right;\">"
    ));
    head(&mut page, mail, facts);
    match &mail.reading {
        Reading::Number(_) => number_block(&mut page, mail, facts),
        Reading::Rows(sample) => rows_block(&mut page, sample),
    }
    foot(&mut page, mail, facts);
    page.push("</td></tr></table></td></tr></table></body></html>");
    page.html
}

fn head(page: &mut Page, mail: &AlertMail, facts: &Facts) {
    page.element(
        "div",
        &format!("font-size:13px;color:{MUTED};"),
        &format!(
            "مجهر · {}",
            escape(&clip(&mail.project_name, MAX_CELL_CHARS))
        ),
    );
    page.element(
        "div",
        "font-size:22px;font-weight:600;margin:8px 0 4px;",
        &escape(&clip(&mail.alert_name, MAX_CELL_CHARS)),
    );
    page.element(
        "div",
        &format!("font-size:14px;color:{INK_2};margin-bottom:16px;"),
        &escape(&format!("تحقق الشرط {}", facts.when)),
    );
    page.push(&format!(
        "<a href=\"{}\" style=\"display:inline-block;background:{ACCENT};color:#ffffff;\
         text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;\">{}</a>",
        escape(&mail.open_url),
        escape(&format!(
            "افتح «{}» بهذه الفلاتر",
            clip(&mail.dashboard_title, MAX_CELL_CHARS)
        ))
    ));
}

fn number_block(page: &mut Page, mail: &AlertMail, facts: &Facts) {
    page.push(&format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" \
         style=\"margin-top:20px;background:{PANEL_2};border-radius:6px;\">\
         <tr><td style=\"padding:16px;\">"
    ));
    page.push(&format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr>\
         <td style=\"font-family:Menlo,Consolas,monospace;font-size:26px;font-weight:600;\" dir=\"ltr\" align=\"right\">{}</td>\
         <td style=\"font-size:14px;color:{INK_2};\" align=\"left\">{}</td></tr></table>",
        escape(&facts.figure),
        escape(facts.limit_line.as_deref().unwrap_or_default())
    ));
    if let Some(distance) = &facts.distance {
        track(page, mail);
        page.element(
            "div",
            &format!("font-size:14px;font-weight:600;color:{WARN};margin-top:8px;"),
            &escape(&format!("▲ {distance}")),
        );
    }
    if let Some(previous) = &facts.previous_line {
        page.element(
            "div",
            &format!("font-size:13px;color:{MUTED};margin-top:4px;"),
            &escape(previous),
        );
    }
    page.push("</td></tr></table>");
}

/// The limit track in table cells, which every mail client draws: the filled
/// share is the number against twice the limit, so the limit is the middle.
fn track(page: &mut Page, mail: &AlertMail) {
    let share = match (&mail.reading, mail.limit.as_deref()) {
        (Reading::Number(value), Some(limit)) => fill_percent(value, limit),
        _ => return,
    };
    page.push(&format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" \
         style=\"margin-top:12px;\"><tr>\
         <td width=\"{share}%\" height=\"10\" style=\"background:{WARN};font-size:0;line-height:0;\">&nbsp;</td>\
         <td width=\"{rest}%\" height=\"10\" style=\"background:{SEAM};font-size:0;line-height:0;\">&nbsp;</td>\
         </tr></table>",
        rest = 100 - share
    ));
}

/// 0 to 100, from the value against twice the limit. Only the width of a
/// bar rests on it, so a float is enough here and nowhere else.
pub(super) fn fill_percent(value: &str, limit: &str) -> u32 {
    let (Ok(value), Ok(limit)) = (value.parse::<f64>(), limit.parse::<f64>()) else {
        return 50;
    };
    if limit <= 0.0 {
        return 50;
    }
    let share = (value / (limit * 2.0) * 100.0).clamp(1.0, 99.0);
    // Between 1 and 99, so the cast cannot truncate anything that matters.
    share.round() as u32
}

fn rows_block(page: &mut Page, sample: &Sample) {
    page.element(
        "div",
        "margin-top:20px;font-size:22px;font-weight:600;",
        &escape(&rows_phrase(sample)),
    );
    page.push(&format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"6\" cellspacing=\"0\" \
         style=\"margin-top:12px;border:1px solid {SEAM};font-size:13px;\"><tr>"
    ));
    for name in &sample.columns {
        page.element(
            "th",
            &format!("text-align:right;background:{PANEL_2};color:{INK_2};border-bottom:1px solid {SEAM};"),
            &escape(&clip(name, 40)),
        );
    }
    page.push("</tr>");
    for row in &sample.rows {
        page.push("<tr>");
        for cell in row {
            page.element(
                "td",
                &format!("text-align:right;border-bottom:1px solid {SEAM};"),
                &escape(&clip(cell, MAX_CELL_CHARS)),
            );
        }
        page.push("</tr>");
    }
    page.push("</table>");
    let shown = sample.rows.len();
    if sample.more || usize::try_from(sample.count).is_ok_and(|count| count > shown) {
        page.element(
            "div",
            &format!("font-size:13px;color:{MUTED};margin-top:6px;"),
            &escape(&format!("أول {shown} صفوف. الجدول كاملاً في اللوحة.")),
        );
    }
}

fn foot(page: &mut Page, mail: &AlertMail, facts: &Facts) {
    if !facts.filters_line.is_empty() {
        page.element(
            "div",
            &format!("font-size:13px;color:{INK_2};margin-top:16px;"),
            &escape(&facts.filters_line),
        );
    }
    page.push(&format!(
        "<div style=\"border-top:1px solid {SEAM};margin-top:20px;padding-top:12px;font-size:12px;color:{MUTED};line-height:1.7;\">"
    ));
    page.element("div", "", &escape(&facts.rule_line));
    page.push(&format!(
        "<div>{} <a href=\"{}\" style=\"color:{ACCENT};\">أوقف وصوله إليّ</a></div>",
        escape(&format!("أضافك إليه {}.", clip(&mail.added_by, 80))),
        escape(&mail.leave_url)
    ));
    page.element("div", "", &escape(&facts.foot_line));
    page.push("</div>");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_write_past_the_cap_is_dropped_whole() {
        let mut page = Page {
            html: String::new(),
        };
        let piece = "x".repeat(100_000);
        page.push(&piece);
        page.push(&piece);
        page.push(&piece);
        assert_eq!(page.html.len(), 200_000);
        page.push("short");
        assert_eq!(page.html.len(), 200_005);
        page.push(&piece);
        assert_eq!(page.html.len(), 200_005);
    }

    #[test]
    fn the_track_is_a_share_between_one_and_ninety_nine_percent() {
        assert_eq!(fill_percent("53", "50"), 53);
        assert_eq!(fill_percent("100", "50"), 99);
        assert_eq!(fill_percent("0", "50"), 1);
        assert_eq!(fill_percent("-5", "50"), 1);
        assert_eq!(fill_percent("5", "0"), 50);
        assert_eq!(fill_percent("x", "50"), 50);
    }
}
