//! The alert's message: HTML and plain text from one description, written by
//! the same function for the send and the preview, so the preview is the
//! email. The HTML is built in a buffer capped at 256 KB, every value passes
//! through `escape`, and nothing in it is fetched from elsewhere: no image,
//! no tracking, and the only links go to this server.

use bi_store::decimal::Decimal;
use bi_store::repos::alerts::{Op, Repeat};
use sqlx::types::chrono::NaiveDateTime;

use super::format::{clip, clock, day, escape, grouped};
use super::value::{Reading, Sample};
use crate::dates::UtcOffset;

/// The most a message's HTML may take.
pub const MAX_HTML_BYTES: usize = 256 * 1024;
const MAX_CELL_CHARS: usize = 120;

// The light palette, always: a mail client does not follow the app's theme.
const INK: &str = "#15181d";
const INK_2: &str = "#3a414b";
const MUTED: &str = "#5f6672";
const SEAM: &str = "#e2e5e9";
const GROUND: &str = "#f3f4f6";
const PANEL_2: &str = "#f6f7f9";
const ACCENT: &str = "#0e7799";
const WARN: &str = "#946200";

/// The number before this one, for "which way is it moving".
#[derive(Debug, Clone)]
pub struct Previous {
    pub value: String,
    pub at: NaiveDateTime,
}

/// What a message says. Everything here is text from the database or the
/// request; none of it is trusted.
#[derive(Debug, Clone)]
pub struct AlertMail {
    pub alert_name: String,
    pub project_name: String,
    pub dashboard_title: String,
    pub op: Op,
    pub limit: Option<String>,
    pub repeat: Repeat,
    pub reading: Reading,
    pub previous: Option<Previous>,
    /// ` ر.س` after the figure when the column holds money.
    pub money: bool,
    /// `(filter label, its values)` for the line under the limit.
    pub filters: Vec<(String, String)>,
    /// The dashboard, opened with the same filters.
    pub open_url: String,
    /// The page where a recipient stops the alert.
    pub leave_url: String,
    pub added_by: String,
    pub checked_at: NaiveDateTime,
    pub offset: UtcOffset,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rendered {
    pub subject: String,
    pub preheader: String,
    pub html: String,
    pub text: String,
}

pub fn render(mail: &AlertMail) -> Rendered {
    let facts = Facts::of(mail);
    Rendered {
        subject: facts.subject.clone(),
        preheader: facts.preheader.clone(),
        html: html(mail, &facts),
        text: text(mail, &facts),
    }
}

/// The sentences both versions share, worked out once.
struct Facts {
    subject: String,
    preheader: String,
    when: String,
    /// The figure with its unit; empty for a table.
    figure: String,
    /// "الحد: فوق 50"
    limit_line: Option<String>,
    /// "فوق الحد بـ 3"
    distance: Option<String>,
    previous_line: Option<String>,
    filters_line: String,
    rule_line: String,
    foot_line: String,
}

impl Facts {
    fn of(mail: &AlertMail) -> Self {
        let when = format!(
            "{} الساعة {}",
            day(mail.checked_at, mail.offset),
            clock(mail.checked_at, mail.offset)
        );
        let unit = if mail.money { " ر.س" } else { "" };
        let figure = match &mail.reading {
            Reading::Number(value) => format!("{}{unit}", grouped(value)),
            Reading::Rows(_) => String::new(),
        };
        let limit = mail.limit.as_deref().map(grouped);
        let limit_line = limit.as_ref().map(|limit| {
            let word = if mail.op == Op::Lt {
                "تحت"
            } else {
                "فوق"
            };
            format!("الحد: {word} {limit}{unit}")
        });
        let distance = distance(mail, unit);
        let previous_line = mail.previous.as_ref().map(|previous| {
            format!(
                "الفحص السابق: {}{unit} الساعة {}",
                grouped(&previous.value),
                clock(previous.at, mail.offset)
            )
        });
        let (subject, preheader) = subject_and_preheader(mail, &figure, &limit, &distance, &when);
        Self {
            subject,
            preheader,
            when,
            figure,
            limit_line,
            distance,
            previous_line,
            filters_line: filters_line(&mail.filters),
            rule_line: rule_line(mail, unit),
            foot_line: format!(
                "فُحص {} من مشروع «{}». بواسطة مجهر",
                day_and_clock(mail),
                clip(&mail.project_name, MAX_CELL_CHARS)
            ),
        }
    }
}

fn day_and_clock(mail: &AlertMail) -> String {
    format!(
        "{} الساعة {}",
        day(mail.checked_at, mail.offset),
        clock(mail.checked_at, mail.offset)
    )
}

/// "فوق الحد بـ 3": a word and a figure, never a sign, which a mail client
/// sets on the wrong side of the figure in right-to-left text.
fn distance(mail: &AlertMail, unit: &str) -> Option<String> {
    let (Reading::Number(value), Some(limit)) = (&mail.reading, mail.limit.as_deref()) else {
        return None;
    };
    let gap = Decimal::parse(value)?.plus(&Decimal::parse(limit)?.negated());
    let text = gap.to_string();
    let size = text.strip_prefix('-').unwrap_or(&text);
    Some(match (gap.is_positive(), text.starts_with('-')) {
        (true, _) => format!("فوق الحد بـ {}{unit}", grouped(size)),
        (_, true) => format!("تحت الحد بـ {}{unit}", grouped(size)),
        _ => "عند الحد تماماً".to_owned(),
    })
}

fn subject_and_preheader(
    mail: &AlertMail,
    figure: &str,
    limit: &Option<String>,
    distance: &Option<String>,
    when: &str,
) -> (String, String) {
    let name = clip(&mail.alert_name, MAX_CELL_CHARS);
    match (&mail.reading, limit) {
        (Reading::Rows(sample), _) => (
            format!("تنبيه: {name}، ظهرت صفوف"),
            format!("{} {when}.", rows_phrase(sample)),
        ),
        (Reading::Number(_), Some(limit)) => (
            format!("تنبيه: {name}، {figure} والحد {limit}"),
            match (distance, &mail.previous) {
                (Some(distance), Some(previous)) => {
                    format!(
                        "{distance} {when}. الفحص السابق {}.",
                        grouped(&previous.value)
                    )
                }
                (Some(distance), None) => format!("{distance} {when}."),
                _ => format!("{when}."),
            },
        ),
        (Reading::Number(_), None) => (format!("تنبيه: {name}، {figure}"), format!("{when}.")),
    }
}

fn rows_phrase(sample: &Sample) -> String {
    match (sample.count, sample.more) {
        (1, false) => "ظهر صف واحد".to_owned(),
        (count, false) => format!("ظهرت {count} صفوف"),
        (_, true) => "ظهرت صفوف كثيرة".to_owned(),
    }
}

fn filters_line(filters: &[(String, String)]) -> String {
    if filters.is_empty() {
        return String::new();
    }
    let parts: Vec<String> = filters
        .iter()
        .map(|(label, values)| format!("{}: {}", clip(label, 60), clip(values, 100)))
        .collect();
    format!("{}. الرقم محسوب بهذه الفلاتر دائماً.", parts.join("، "))
}

/// What the alert does, in the second person.
fn rule_line(mail: &AlertMail, unit: &str) -> String {
    let again = match mail.repeat {
        Repeat::Daily => "ويتكرر مرة كل يوم ما دام الشرط متحققاً",
        Repeat::Once => "ولا يتكرر",
    };
    match (mail.op, mail.limit.as_deref()) {
        (Op::Gt, Some(limit)) => format!(
            "يصلك بريد حين يزيد الرقم على {}{unit}، {again} حتى يعود الرقم إلى {}{unit} أو أقل.",
            grouped(limit),
            grouped(limit)
        ),
        (Op::Lt, Some(limit)) => format!(
            "يصلك بريد حين ينقص الرقم عن {}{unit}، {again} حتى يعود الرقم إلى {}{unit} أو أكثر.",
            grouped(limit),
            grouped(limit)
        ),
        _ => format!("يصلك بريد حين تظهر صفوف في البطاقة، {again} حتى تختفي."),
    }
}

fn text(mail: &AlertMail, facts: &Facts) -> String {
    let mut lines = vec![
        clip(&mail.alert_name, MAX_CELL_CHARS),
        format!("تحقق الشرط {}", facts.when),
        String::new(),
    ];
    match &mail.reading {
        Reading::Number(_) => {
            lines.push(facts.figure.clone());
            lines.extend(facts.limit_line.clone());
            lines.extend(facts.distance.clone());
            lines.extend(facts.previous_line.clone());
        }
        Reading::Rows(sample) => {
            lines.push(rows_phrase(sample));
            lines.extend(sample_text(sample));
        }
    }
    if !facts.filters_line.is_empty() {
        lines.push(String::new());
        lines.push(facts.filters_line.clone());
    }
    lines.push(String::new());
    lines.push(format!(
        "افتح «{}» بهذه الفلاتر: {}",
        clip(&mail.dashboard_title, MAX_CELL_CHARS),
        mail.open_url
    ));
    lines.push(String::new());
    lines.push(facts.rule_line.clone());
    lines.push(format!(
        "أضافك إليه {}. أوقف وصوله إليّ: {}",
        clip(&mail.added_by, 80),
        mail.leave_url
    ));
    lines.push(facts.foot_line.clone());
    lines.join("\n")
}

fn sample_text(sample: &Sample) -> Vec<String> {
    let mut lines = vec![
        sample
            .columns
            .iter()
            .map(|c| clip(c, 40))
            .collect::<Vec<_>>()
            .join(" | "),
    ];
    lines.extend(sample.rows.iter().map(|row| {
        row.iter()
            .map(|cell| clip(cell, MAX_CELL_CHARS))
            .collect::<Vec<_>>()
            .join(" | ")
    }));
    lines
}

/// The buffer the HTML is written into. A write that would pass the cap is
/// dropped whole, so the message ends early instead of growing.
struct Page {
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

fn html(mail: &AlertMail, facts: &Facts) -> String {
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
fn fill_percent(value: &str, limit: &str) -> u32 {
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
mod tests;
