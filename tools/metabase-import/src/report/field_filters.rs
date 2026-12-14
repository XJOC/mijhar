//! The Field Filter part of the report: how many moved cards had theirs
//! rewritten, how many cards were left out and why, and the time zone note.

use std::fmt::{self, Formatter};

use crate::classify::Skip;
use crate::field_filter::FieldFilterSkip;
use crate::plan::Plan;

/// MySQL compares a `TIMESTAMP` column in the session's time zone, which
/// follows the database server; Metabase used its report time zone.
const TIME_ZONE: &str = "تنبيه: أعمدة TIMESTAMP في Field Filters المحوَّلة تُقارن بمنطقة \
    خادم القاعدة الزمنية، كأي استعلام في مِجهَر، لا بمنطقة تقرير Metabase. إن اختلفت \
    المنطقتان فقد يختلف حد اليوم بينهما.";

/// Inside a Metabase block the whole block drops out when any value is
/// empty, so a date range there needs both ends; Metabase applied one end.
const RANGE_IN_BLOCK: &str = "تنبيه: نطاق التاريخ داخل [[ ]] يُطبَّق حين يُملأ طرفاه معاً، \
    وطرف واحد وحده يحذف الشرط كله.";

const EXPORT_AGAIN: &str = "أعد التصدير بالسكربت الحالي";
const SET_ALIAS: &str = "حدّد الاسم في خيار المتغير في Metabase ثم أعد التصدير";
const FIX_ALIAS: &str =
    "اكتبه في Metabase اسماً واحداً أو اسمين بينهما نقطة، مثل o.created_at، ثم أعد التصدير";

pub(super) fn section(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    writeln!(f, "\n## Field Filters\n")?;
    let converted = plan.widgets_with_field_filters;
    writeln!(f, "* بطاقات جديدة حُوِّل فيها Field Filter: {converted}")?;
    let in_block = plan.widgets_with_field_filters_in_block;
    writeln!(f, "  * منها داخل [[ ]]: {in_block}")?;
    let aliased = plan.widgets_with_field_filter_alias;
    writeln!(f, "  * منها باسم مستعار للجدول: {aliased}")?;
    // In the order they first appear, so the report reads the same on
    // every run.
    let mut counts: Vec<(String, usize)> = Vec::new();
    for card in &plan.skipped_cards {
        let Skip::FieldFilter(reason) = &card.reason else {
            continue;
        };
        let (what, _) = describe(reason);
        match counts.iter_mut().find(|(seen, _)| *seen == what) {
            Some((_, count)) => *count += 1,
            None => counts.push((what, 1)),
        }
    }
    let skipped: usize = counts.iter().map(|(_, count)| count).sum();
    writeln!(f, "* بطاقات لم تُنقل بسبب Field Filter: {skipped}")?;
    for (what, count) in &counts {
        writeln!(f, "  * {what}: {count}")?;
    }
    if converted > 0 {
        writeln!(f, "* {TIME_ZONE}")?;
    }
    if in_block > 0 {
        writeln!(f, "* {RANGE_IN_BLOCK}")?;
    }
    Ok(())
}

/// Why one card was left out, with what the owner can do about it.
pub(super) fn reason(reason: &FieldFilterSkip) -> String {
    match describe(reason) {
        (what, "") => format!("يستعمل Field Filter لا يُحوَّل: {what}"),
        (what, advice) => format!("يستعمل Field Filter لا يُحوَّل: {what}. {advice}"),
    }
}

/// What stops the rewrite, short enough to count cards by, and what the
/// owner can do, if anything.
fn describe(reason: &FieldFilterSkip) -> (String, &'static str) {
    match reason {
        FieldFilterSkip::Destination(destination) => (
            format!("وجهة النقل {destination}، وتحويل فلاتر الحقول متاح لـ MySQL وMariaDB فقط"),
            "",
        ),
        FieldFilterSkip::Widget(widget) => (format!("أداة الإدخال {widget}"), ""),
        FieldFilterSkip::NoWidget => ("تصدير قديم بلا widget-type".to_owned(), EXPORT_AGAIN),
        FieldFilterSkip::NamedColumn => {
            ("عموده مذكور بالاسم لا بالرقم، فلا يُعرف جدوله".to_owned(), "")
        }
        FieldFilterSkip::NoField => ("عموده غائب عن fields.json".to_owned(), EXPORT_AGAIN),
        FieldFilterSkip::Backtick => ("علامة ` في اسم جدوله أو عموده".to_owned(), ""),
        FieldFilterSkip::SeveralNames => ("جدول الفلتر مكرر بأسماء مستعارة".to_owned(), SET_ALIAS),
        FieldFilterSkip::BadAlias => (
            "خيار الاسم المستعار في المتغير ليس اسم عمود".to_owned(),
            FIX_ALIAS,
        ),
        FieldFilterSkip::NameTaken(name) => (
            format!("يضيف المتغير {name}، وفي السؤال متغير بهذا الاسم"),
            "",
        ),
    }
}

#[cfg(test)]
mod tests {
    use std::fmt::Display;

    use super::*;
    use crate::plan::SkippedCard;

    fn skipped(id: i64, reason: Skip) -> SkippedCard {
        SkippedCard {
            id,
            name: format!("card {id}"),
            dashboard: None,
            reason,
        }
    }

    struct Section<'a>(&'a Plan);

    impl Display for Section<'_> {
        fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
            section(f, self.0)
        }
    }

    #[test]
    fn counts_rewritten_and_skipped_cards_by_reason() {
        let widget = |w: &str| Skip::FieldFilter(FieldFilterSkip::Widget(w.to_owned()));
        let plan = Plan {
            skipped_cards: vec![
                skipped(1, widget("category")),
                skipped(2, Skip::FieldFilter(FieldFilterSkip::NoWidget)),
                skipped(3, Skip::GuiQuestion),
                skipped(4, widget("category")),
                skipped(5, Skip::FieldFilter(FieldFilterSkip::SeveralNames)),
            ],
            widgets_with_field_filters: 3,
            widgets_with_field_filters_in_block: 2,
            widgets_with_field_filter_alias: 1,
            ..Plan::default()
        };
        let text = Section(&plan).to_string();
        let expected = "\n## Field Filters\n\n\
            * بطاقات جديدة حُوِّل فيها Field Filter: 3\n  \
            * منها داخل [[ ]]: 2\n  \
            * منها باسم مستعار للجدول: 1\n\
            * بطاقات لم تُنقل بسبب Field Filter: 4\n  \
            * أداة الإدخال category: 2\n  \
            * تصدير قديم بلا widget-type: 1\n  \
            * جدول الفلتر مكرر بأسماء مستعارة: 1\n";
        assert!(text.starts_with(expected), "{text}");
        assert!(text.contains("أعمدة TIMESTAMP"), "{text}");
        assert!(text.contains("يُملأ طرفاه معاً"), "{text}");
        // No card names: this part is safe to share.
        assert!(!text.contains("card "), "{text}");
    }

    #[test]
    fn the_time_zone_note_needs_a_rewritten_card() {
        let text = Section(&Plan::default()).to_string();
        assert!(text.contains("حُوِّل فيها Field Filter: 0"), "{text}");
        assert!(!text.contains("TIMESTAMP"), "{text}");
        assert!(!text.contains("طرفاه"), "{text}");
    }

    #[test]
    fn a_reason_says_what_to_do_when_the_owner_can() {
        let old = reason(&FieldFilterSkip::NoWidget);
        assert_eq!(
            old,
            "يستعمل Field Filter لا يُحوَّل: تصدير قديم بلا widget-type. أعد التصدير بالسكربت الحالي"
        );
        let taken = reason(&FieldFilterSkip::NameTaken("created_to".to_owned()));
        assert!(taken.ends_with("بهذا الاسم"), "{taken}");
        let several = reason(&FieldFilterSkip::SeveralNames);
        assert_eq!(
            several,
            "يستعمل Field Filter لا يُحوَّل: جدول الفلتر مكرر بأسماء مستعارة. \
             حدّد الاسم في خيار المتغير في Metabase ثم أعد التصدير"
        );
        let bad = reason(&FieldFilterSkip::BadAlias);
        assert!(bad.contains("ليس اسم عمود. اكتبه في Metabase"), "{bad}");
    }
}
