//! The HTML of the report message: tables and inline styles only, which every
//! mail client draws, written into a buffer with a cap.

use bi_store::decimal::Decimal;

use super::{Facts, ReportMail, change_words};
use crate::mail::format::{clip, escape, grouped};
use crate::mail::frame::{ACCENT, CORAL, INK_2, MAX_CELL_CHARS, MUTED, PANEL_2, Page, SEAM};
use crate::reports::blocks::{Bars, Body, Number, Pair, Section, Table};

/// Room kept free before a section is added, so the foot always fits after
/// it: a section is at most about 10 KB.
const SECTION_ROOM: usize = 15 * 1024;
const MONO: &str = "font-family:Menlo,Consolas,monospace;";
/// The characters of a figure that fit half the narrowest phone. A longer one
/// cannot wrap, so it would push the row past the card and lose its digits.
const HALF_ROW: usize = 7;

/// The page, and how many sections it holds; later ones did not fit under
/// the cap.
pub(super) fn build(mail: &ReportMail, facts: &Facts) -> (String, usize) {
    let mut page = Page::open(&facts.subject, &facts.preheader);
    head(&mut page, mail, facts);
    let shown = sections(&mut page, mail);
    if shown < mail.sections.len() {
        page.element(
            "div",
            &format!("font-size:13px;color:{MUTED};margin-top:16px;"),
            "بقية البطاقات في اللوحة.",
        );
    }
    foot(&mut page, mail, facts);
    (page.finish(), shown)
}

fn head(page: &mut Page, mail: &ReportMail, facts: &Facts) {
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
        &escape(&clip(&mail.report_name, MAX_CELL_CHARS)),
    );
    for (line, style) in [
        (&facts.dates_line, format!("font-size:14px;color:{INK_2};")),
        (
            &facts.filters_line,
            format!("font-size:13px;color:{MUTED};margin-top:2px;"),
        ),
    ] {
        if !line.is_empty() {
            page.element("div", &style, &escape(line));
        }
    }
    page.push(&format!(
        "<div style=\"margin-top:16px;\"><a href=\"{}\" style=\"display:inline-block;background:{ACCENT};\
         color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;\">\
         افتح اللوحة بهذه الأرقام</a></div>",
        escape(&mail.open_url)
    ));
}

/// Adds the sections that fit; consecutive short numbers share a row two by
/// two, and a long one takes a row of its own.
fn sections(page: &mut Page, mail: &ReportMail) -> usize {
    let mut cells: Vec<String> = Vec::new();
    for (at, section) in mail.sections.iter().enumerate() {
        if !page.has_room(SECTION_ROOM) {
            flush(page, &mut cells);
            return at;
        }
        match section {
            Section::Card {
                title,
                money,
                body: Body::Number(number),
                ..
            } => {
                let long = number
                    .value
                    .as_deref()
                    .is_some_and(|value| grouped(value).chars().count() > HALF_ROW);
                if long {
                    flush(page, &mut cells);
                }
                cells.push(number_cell(title, mail.unit_of(*money), number));
                if long || cells.len() == 2 {
                    flush(page, &mut cells);
                }
            }
            Section::Heading(text) => {
                flush(page, &mut cells);
                page.element(
                    "div",
                    &format!("font-size:16px;font-weight:600;margin-top:24px;color:{INK_2};"),
                    &escape(&clip(text, MAX_CELL_CHARS)),
                );
            }
            Section::Card {
                title, money, body, ..
            } => {
                flush(page, &mut cells);
                page.element(
                    "div",
                    &format!("font-size:14px;font-weight:500;color:{INK_2};margin-top:20px;"),
                    &escape(&clip(title, MAX_CELL_CHARS)),
                );
                card_body(page, mail, mail.unit_of(*money), body);
            }
        }
    }
    flush(page, &mut cells);
    mail.sections.len()
}

fn card_body(page: &mut Page, mail: &ReportMail, unit: &str, body: &Body) {
    match body {
        Body::Bars(bars) => bars_block(page, bars, unit),
        Body::Series(points) => rows_block(page, points, None, unit),
        Body::Table(table) => table_block(page, table, &mail.amount_unit),
        Body::Failed(code) => failed_block(page, mail, code),
        Body::Number(_) => {}
    }
}

/// The numbers waiting for a row: one or two, seamed.
fn flush(page: &mut Page, cells: &mut Vec<String>) {
    if cells.is_empty() {
        return;
    }
    let span = if cells.len() == 1 {
        " colspan=\"2\""
    } else {
        ""
    };
    let width = if cells.len() == 1 { "100%" } else { "50%" };
    let mut row = String::new();
    for cell in cells.drain(..) {
        row.push_str(&format!(
            "<td{span} width=\"{width}\" valign=\"top\" style=\"padding:12px;border:1px solid {SEAM};\">{cell}</td>"
        ));
    }
    page.push(&format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" \
         style=\"margin-top:20px;border-collapse:collapse;\"><tr>{row}</tr></table>"
    ));
}

fn number_cell(title: &str, unit: &str, number: &Number) -> String {
    let mut out = format!(
        "<div style=\"font-size:13px;font-weight:500;color:{INK_2};\">{}</div>",
        escape(&clip(title, 60))
    );
    let figure = number.value.as_deref().map_or_else(
        || "—".to_owned(),
        |value| format!("{}{unit}", grouped(value)),
    );
    out.push_str(&format!(
        "<div dir=\"ltr\" style=\"{MONO}font-size:22px;font-weight:600;text-align:right;margin-top:4px;\">{}</div>",
        escape(&figure)
    ));
    let mut notes = Vec::new();
    notes.extend(change_words(number, unit));
    if let Some(goal) = &number.goal {
        notes.push(format!("الهدف: {}{unit}", grouped(goal)));
    }
    if let Some((min, max)) = &number.range {
        notes.push(format!("المدى: {} – {}", grouped(min), grouped(max)));
    }
    for note in notes {
        out.push_str(&format!(
            "<div style=\"font-size:13px;color:{MUTED};margin-top:4px;\">{}</div>",
            escape(&note)
        ));
    }
    if let (Some(value), Some(goal)) = (&number.value, &number.goal) {
        out.push_str(&track(share(value, goal.parse().unwrap_or(0.0)), ACCENT));
    }
    out
}

/// A bar in table cells, which every mail client draws.
fn track(percent: u32, color: &str) -> String {
    format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" \
         style=\"margin-top:6px;\"><tr>\
         <td width=\"{percent}%\" height=\"8\" style=\"background:{color};font-size:0;line-height:0;\">&nbsp;</td>\
         <td width=\"{rest}%\" height=\"8\" style=\"background:{SEAM};font-size:0;line-height:0;\">&nbsp;</td>\
         </tr></table>",
        rest = 100 - percent
    )
}

/// 1 to 100: `value` against `whole`. Only the width of a bar rests on it,
/// so a float is enough here and nowhere else.
fn share(value: &str, whole: f64) -> u32 {
    let Ok(value) = value.parse::<f64>() else {
        return 1;
    };
    if whole <= 0.0 {
        return 1;
    }
    // Between 1 and 100, so the cast cannot truncate anything that matters.
    (value / whole * 100.0).clamp(1.0, 100.0).round() as u32
}

fn bars_block(page: &mut Page, bars: &Bars, unit: &str) {
    let others = bars.others.as_ref().map(|(sum, count)| {
        (
            Pair {
                label: format!("أخرى ({count})"),
                value: sum.clone(),
            },
            MUTED,
        )
    });
    if bars.top.is_empty() {
        empty_line(page);
        return;
    }
    rows_block(page, &bars.top, others, unit);
}

/// A row per value: the label at the start, the figure at the end, and the
/// bar under them against the largest value of the block.
fn rows_block(page: &mut Page, rows: &[Pair], others: Option<(Pair, &str)>, unit: &str) {
    if rows.is_empty() {
        empty_line(page);
        return;
    }
    let largest = rows
        .iter()
        .filter_map(|pair| pair.value.parse::<f64>().ok())
        .fold(0.0, f64::max);
    for pair in rows {
        page.push(&row(pair, unit, largest, ACCENT));
    }
    if let Some((pair, color)) = others {
        page.push(&row(&pair, unit, largest, color));
    }
}

fn row(pair: &Pair, unit: &str, largest: f64, color: &str) -> String {
    format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" \
         style=\"margin-top:10px;\"><tr>\
         <td style=\"font-size:14px;\">{}</td>\
         <td dir=\"ltr\" align=\"left\" style=\"{MONO}font-size:14px;\">{}</td></tr></table>{}",
        escape(&clip(&pair.label, MAX_CELL_CHARS)),
        escape(&format!("{}{unit}", grouped(&pair.value))),
        track(share(&pair.value, largest), color)
    )
}

fn empty_line(page: &mut Page) {
    page.element(
        "div",
        &format!("font-size:13px;color:{MUTED};margin-top:8px;"),
        "لا صفوف في هذه البطاقة.",
    );
}

fn table_block(page: &mut Page, table: &Table, unit: &str) {
    if table.rows.is_empty() {
        empty_line(page);
        return;
    }
    page.push(&format!(
        "<table role=\"presentation\" width=\"100%\" cellpadding=\"6\" cellspacing=\"0\" \
         style=\"margin-top:10px;border:1px solid {SEAM};font-size:13px;\"><tr>"
    ));
    for name in &table.columns {
        page.element(
            "th",
            &format!("text-align:right;background:{PANEL_2};color:{INK_2};border-bottom:1px solid {SEAM};"),
            &escape(&clip(name, 40)),
        );
    }
    page.push("</tr>");
    for row in &table.rows {
        page.push("<tr>");
        for (cell, money) in row.iter().zip(&table.money) {
            // A missing amount, or one the card names, is no number to put a unit beside.
            let text = if *money && Decimal::parse(cell).is_some() {
                format!("{}{}", grouped(cell), unit)
            } else {
                cell.clone()
            };
            page.element(
                "td",
                &format!("text-align:right;border-bottom:1px solid {SEAM};"),
                &escape(&clip(&text, MAX_CELL_CHARS)),
            );
        }
        page.push("</tr>");
    }
    page.push("</table>");
    if let Some(line) = table_note(table) {
        page.element(
            "div",
            &format!("font-size:13px;color:{MUTED};margin-top:6px;"),
            &escape(&line),
        );
    }
}

/// "أول 5 صفوف من 50، وفي اللوحة أعمدة أخرى. الجدول كاملاً في اللوحة"
pub(super) fn table_note(table: &Table) -> Option<String> {
    let shown = table.rows.len();
    let has_more_rows = table.cut || usize::try_from(table.count).is_ok_and(|count| count > shown);
    if !has_more_rows {
        return table
            .more_columns
            .then(|| "أعمدة أخرى في اللوحة".to_owned());
    }
    let total = if table.cut {
        format!("أكثر من {}", grouped(&table.count.to_string()))
    } else {
        grouped(&table.count.to_string())
    };
    let columns = if table.more_columns {
        "، وفي اللوحة أعمدة أخرى"
    } else {
        ""
    };
    Some(format!(
        "أول {shown} صفوف من {total}{columns}. الجدول كاملاً في اللوحة"
    ))
}

fn failed_block(page: &mut Page, mail: &ReportMail, code: &str) {
    page.push(&format!(
        "<div style=\"margin-top:8px;font-size:14px;\"><span style=\"color:{CORAL};\">●</span> \
         <span style=\"font-weight:600;\">تعذّرت وقت الإرسال</span></div>"
    ));
    page.element(
        "div",
        &format!("font-size:13px;color:{INK_2};margin-top:2px;"),
        &escape(&format!("{}، فلم تُضمَّن أرقامها.", cause_words(code))),
    );
    page.push(&format!(
        "<div style=\"margin-top:4px;font-size:13px;\"><a href=\"{}\" style=\"color:{ACCENT};\">افتحها في اللوحة</a></div>",
        escape(&mail.open_url)
    ));
}

/// The cause of a card that failed, in plain words and not as a code.
pub(super) fn cause_words(code: &str) -> &'static str {
    match code {
        "query_timeout" => "استغرق استعلامها أكثر من الوقت المسموح",
        "source_unavailable" | "unavailable" | "source_not_configured" | "project_inactive" => {
            "تعذّر الوصول إلى قاعدة بياناتها"
        }
        "forbidden" => "لا يحق للمستلمين تشغيلها",
        c if c.starts_with("sql_") || c.starts_with("template_") || c == "query_failed" => {
            "فشل استعلامها"
        }
        _ => "حدث خطأ أثناء حساب أرقامها",
    }
}

fn foot(page: &mut Page, mail: &ReportMail, facts: &Facts) {
    page.push(&format!(
        "<div style=\"border-top:1px solid {SEAM};margin-top:24px;padding-top:12px;font-size:12px;color:{MUTED};line-height:1.7;\">"
    ));
    page.element("div", "", &escape(&facts.schedule_line));
    page.push(&format!(
        "<div>{} <a href=\"{}\" style=\"color:{ACCENT};\">أوقف وصوله إليّ</a></div>",
        escape(&facts.added_line),
        escape(&mail.leave_url)
    ));
    page.element("div", "", &escape(&facts.foot_line));
    page.push("</div>");
}
