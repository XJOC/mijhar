//! The alert's message: HTML and plain text from one description, written by
//! the same function for the send and the preview, so the preview is the
//! email. The HTML is built in a buffer capped at 256 KB, every value passes
//! through `escape`, and nothing in it is fetched from elsewhere: no image,
//! no tracking, and the only links go to this server.

use bi_store::decimal::Decimal;
use bi_store::repos::alerts::{Op, Repeat};
use sqlx::types::chrono::NaiveDateTime;

use super::format::{clip, clock, day, grouped};
use super::value::{Reading, Sample};
use crate::dates::UtcOffset;

/// The most a message's HTML may take.
pub const MAX_HTML_BYTES: usize = 256 * 1024;
pub(super) const MAX_CELL_CHARS: usize = 120;

// The light palette, always: a mail client does not follow the app's theme.
pub(super) const INK: &str = "#15181d";
pub(super) const INK_2: &str = "#3a414b";
pub(super) const MUTED: &str = "#5f6672";
pub(super) const SEAM: &str = "#e2e5e9";
pub(super) const GROUND: &str = "#f3f4f6";
pub(super) const PANEL_2: &str = "#f6f7f9";
pub(super) const ACCENT: &str = "#0e7799";
pub(super) const WARN: &str = "#946200";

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
        html: html::build(mail, &facts),
        text: text(mail, &facts),
    }
}

/// The sentences both versions share, worked out once.
pub(super) struct Facts {
    pub(super) subject: String,
    pub(super) preheader: String,
    pub(super) when: String,
    /// The figure with its unit; empty for a table.
    pub(super) figure: String,
    /// "الحد: فوق 50"
    pub(super) limit_line: Option<String>,
    /// "فوق الحد بـ 3"
    pub(super) distance: Option<String>,
    pub(super) previous_line: Option<String>,
    pub(super) filters_line: String,
    pub(super) rule_line: String,
    pub(super) foot_line: String,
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

pub(super) fn rows_phrase(sample: &Sample) -> String {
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

mod html;

#[cfg(test)]
mod tests;
