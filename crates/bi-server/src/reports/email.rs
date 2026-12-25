//! The report's message: HTML and plain text from one description, written by
//! the same function for the send and the preview, so the preview is the
//! email. Every value passes through `escape`, the HTML is capped at 256 KB,
//! and the only links go to this server.

mod html;
#[cfg(test)]
mod layout_tests;
#[cfg(test)]
mod tests;
mod text;

use bi_store::decimal::Decimal;
use bi_store::repos::reports::Cadence;
use sqlx::types::chrono::NaiveDateTime;

use super::blocks::{Body, Number, Section};
use crate::dates::{ReportTime, UtcOffset};
use crate::mail::format::{clip, clock, day, grouped, hour_minute};
use crate::mail::frame::{MAX_CELL_CHARS, Rendered};

const WEEKDAYS: [&str; 7] = [
    "الأحد",
    "الاثنين",
    "الثلاثاء",
    "الأربعاء",
    "الخميس",
    "الجمعة",
    "السبت",
];

/// What a message says. Everything here is text from the database or the
/// request; none of it is trusted.
#[derive(Debug, Clone)]
pub struct ReportMail {
    pub report_name: String,
    pub project_name: String,
    /// What follows an amount, with its space.
    pub amount_unit: String,
    pub dashboard_title: String,
    pub sections: Vec<Section>,
    /// `(filter label, its values)` for the line under the title.
    pub filters: Vec<(String, String)>,
    /// The dates the date filters came to, as the subject shows them; empty
    /// when the dashboard has none.
    pub dates: Vec<String>,
    pub when: ReportTime,
    /// The dashboard, opened with the same filters.
    pub open_url: String,
    /// The page where a recipient stops the report.
    pub leave_url: String,
    pub added_by: String,
    pub sent_at: NaiveDateTime,
    pub offset: UtcOffset,
}

/// The sentences both versions share, worked out once.
pub(super) struct Facts {
    pub(super) subject: String,
    pub(super) preheader: String,
    pub(super) dates_line: String,
    pub(super) filters_line: String,
    pub(super) schedule_line: String,
    pub(super) added_line: String,
    pub(super) foot_line: String,
}

impl ReportMail {
    pub(super) fn unit_of(&self, money: bool) -> &str {
        if money { &self.amount_unit } else { "" }
    }
}

pub fn render(mail: &ReportMail) -> Rendered {
    let facts = Facts::of(mail);
    let (html, shown) = html::build(mail, &facts);
    Rendered {
        subject: facts.subject.clone(),
        preheader: facts.preheader.clone(),
        html,
        text: text::build(mail, &facts, shown),
    }
}

impl Facts {
    fn of(mail: &ReportMail) -> Self {
        let dates_line = mail.dates.join(" – ");
        let when = if dates_line.is_empty() {
            day(mail.sent_at, mail.offset)
        } else {
            dates_line.clone()
        };
        Self {
            subject: format!("{}: {when}", clip(&mail.report_name, MAX_CELL_CHARS)),
            preheader: preheader(mail),
            dates_line,
            filters_line: filters_line(&mail.filters),
            schedule_line: schedule_line(mail.when),
            added_line: added_line(&mail.added_by),
            foot_line: format!(
                "أُعدّ {} الساعة {} من مشروع «{}». بواسطة مجهر",
                day(mail.sent_at, mail.offset),
                clock(mail.sent_at, mail.offset),
                clip(&mail.project_name, MAX_CELL_CHARS)
            ),
        }
    }
}

/// The first card that is a number, with its change in words, so the figure
/// reads from the inbox list. With none, how many cards the message has.
fn preheader(mail: &ReportMail) -> String {
    let sections = &mail.sections;
    for section in sections {
        if let Section::Card {
            title,
            money,
            body:
                Body::Number(
                    number @ Number {
                        value: Some(value), ..
                    },
                ),
            ..
        } = section
        {
            let unit = mail.unit_of(*money);
            let mut line = format!("{} {}{unit}", clip(title, 60), grouped(value));
            if let Some(change) = change_words(number, unit) {
                line.push_str("، ");
                line.push_str(&change);
            }
            return line;
        }
    }
    let cards = sections
        .iter()
        .filter(|section| matches!(section, Section::Card { .. }))
        .count();
    format!("{cards} بطاقات من اللوحة")
}

/// "أعلى بـ 3,000 من 9,000": a word and a figure, never a sign, which a mail
/// client sets on the wrong side of the figure in right-to-left text.
pub(super) fn change_words(number: &Number, unit: &str) -> Option<String> {
    let (value, previous) = (number.value.as_deref()?, number.previous.as_deref()?);
    let gap = Decimal::parse(value)?.plus(&Decimal::parse(previous)?.negated());
    let text = gap.to_string();
    let size = text.strip_prefix('-').unwrap_or(&text);
    let before = format!("من {}{unit}", grouped(previous));
    Some(match (gap.is_positive(), text.starts_with('-')) {
        (true, _) => format!("أعلى بـ {}{unit} {before}", grouped(size)),
        (_, true) => format!("أقل بـ {}{unit} {before}", grouped(size)),
        _ => format!("دون تغيير {before}"),
    })
}

fn filters_line(filters: &[(String, String)]) -> String {
    let parts: Vec<String> = filters
        .iter()
        .map(|(label, values)| format!("{}: {}", clip(label, 60), clip(values, 100)))
        .collect();
    parts.join("، ")
}

/// What the report does, in the second person.
fn schedule_line(time: ReportTime) -> String {
    let hour = hour_minute(time.hour, 0);
    match time.cadence {
        Cadence::Monthly => match time.month_day {
            Some(-1) => format!("يصلك في آخر يوم من كل شهر الساعة {hour}"),
            Some(day) => format!("يصلك في اليوم {day} من كل شهر الساعة {hour}"),
            None => format!("يصلك كل شهر الساعة {hour}"),
        },
        Cadence::Daily | Cadence::Weekly => {
            let days = time.weekdays.days();
            if days.len() == 7 || days.is_empty() {
                return format!("يصلك كل يوم الساعة {hour}");
            }
            let names: Vec<&str> = days
                .iter()
                .filter_map(|d| usize::try_from(*d).ok().and_then(|d| WEEKDAYS.get(d)))
                .copied()
                .collect();
            if let [one] = names.as_slice() {
                return format!("يصلك كل أسبوع يوم {one} الساعة {hour}");
            }
            format!("يصلك أيام {} الساعة {hour}", names.join("، "))
        }
    }
}

/// Who added the reader to the report; a user with no name is the admin.
fn added_line(name: &str) -> String {
    match name.trim() {
        "" => "أضافك إليه مدير مِجهَر.".to_owned(),
        name => format!("أضافك إليه {}.", clip(name, 80)),
    }
}
