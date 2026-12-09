//! The plain-text part of the report message: the same facts as the HTML, one
//! line each, for a client that shows no HTML and for the reader who prefers
//! it.

use super::html::{cause_words, table_note};
use super::{Facts, ReportMail, change_words, unit_of};
use crate::mail::format::{clip, grouped};
use crate::mail::frame::MAX_CELL_CHARS;
use crate::reports::blocks::{Body, Number, Pair, Section};

/// `shown` is how many sections the HTML held; the text says the same.
pub(super) fn build(mail: &ReportMail, facts: &Facts, shown: usize) -> String {
    let mut lines = vec![clip(&mail.report_name, MAX_CELL_CHARS)];
    lines.extend(Some(facts.dates_line.clone()).filter(|line| !line.is_empty()));
    lines.extend(Some(facts.filters_line.clone()).filter(|line| !line.is_empty()));
    lines.push(format!(
        "افتح «{}» بهذه الأرقام: {}",
        clip(&mail.dashboard_title, MAX_CELL_CHARS),
        mail.open_url
    ));
    for section in mail.sections.iter().take(shown) {
        lines.push(String::new());
        match section {
            Section::Heading(text) => lines.push(clip(text, MAX_CELL_CHARS)),
            Section::Card {
                title, money, body, ..
            } => {
                lines.push(clip(title, MAX_CELL_CHARS));
                lines.extend(body_lines(unit_of(*money), body));
            }
        }
    }
    if shown < mail.sections.len() {
        lines.push(String::new());
        lines.push("بقية البطاقات في اللوحة.".to_owned());
    }
    lines.push(String::new());
    lines.push(facts.schedule_line.clone());
    lines.push(format!(
        "أضافك إليه {}. أوقف وصوله إليّ: {}",
        clip(&mail.added_by, 80),
        mail.leave_url
    ));
    lines.push(facts.foot_line.clone());
    lines.join("\n")
}

fn body_lines(unit: &str, body: &Body) -> Vec<String> {
    match body {
        Body::Number(number) => number_lines(unit, number),
        Body::Bars(bars) => {
            let mut lines: Vec<String> =
                bars.top.iter().map(|pair| pair_line(pair, unit)).collect();
            if let Some((sum, count)) = &bars.others {
                lines.push(format!("أخرى ({count}): {}{unit}", grouped(sum)));
            }
            empty_if_none(lines)
        }
        Body::Series(points) => {
            empty_if_none(points.iter().map(|pair| pair_line(pair, unit)).collect())
        }
        Body::Table(table) => {
            if table.rows.is_empty() {
                return empty_if_none(Vec::new());
            }
            let mut lines = vec![join(&table.columns, 40)];
            lines.extend(table.rows.iter().map(|row| join(row, MAX_CELL_CHARS)));
            lines.extend(table_note(table));
            lines
        }
        Body::Failed(code) => vec![
            "تعذّرت وقت الإرسال".to_owned(),
            format!("{}، فلم تُضمَّن أرقامها.", cause_words(code)),
        ],
    }
}

fn number_lines(unit: &str, number: &Number) -> Vec<String> {
    let mut lines = vec![number.value.as_deref().map_or_else(
        || "—".to_owned(),
        |value| format!("{}{unit}", grouped(value)),
    )];
    lines.extend(change_words(number, unit));
    if let Some(goal) = &number.goal {
        lines.push(format!("الهدف: {}{unit}", grouped(goal)));
    }
    if let Some((min, max)) = &number.range {
        lines.push(format!("المدى: {} – {}", grouped(min), grouped(max)));
    }
    lines
}

fn pair_line(pair: &Pair, unit: &str) -> String {
    format!(
        "{}: {}{unit}",
        clip(&pair.label, MAX_CELL_CHARS),
        grouped(&pair.value)
    )
}

fn join(cells: &[String], max: usize) -> String {
    cells
        .iter()
        .map(|cell| clip(cell, max))
        .collect::<Vec<_>>()
        .join(" | ")
}

fn empty_if_none(lines: Vec<String>) -> Vec<String> {
    if lines.is_empty() {
        vec!["لا صفوف في هذه البطاقة.".to_owned()]
    } else {
        lines
    }
}
