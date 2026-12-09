//! The words inside a workbook. The file is a document the reader keeps, not
//! a screen, so its text is Arabic whatever language the page was in; the
//! sentences live here and nowhere else.

pub(super) const ABOUT_SHEET: &str = "عن الملف";
pub(super) const EXPORTED_AT: &str = "وقت التصدير";
pub(super) const EXPORTED_BY: &str = "صدّره";
pub(super) const FILTERS: &str = "الفلاتر";
pub(super) const NO_FILTERS: &str = "بلا فلاتر";
pub(super) const NO_TAB: &str = "-";
pub(super) const HEAD: [&str; 4] = ["الورقة", "التبويب", "الصفوف", "ملاحظة"];

/// The cause code of a card the workbook size cap left out.
pub(super) const TOO_LARGE: &str = "export_too_large";

/// A number with thousands separators, as the page shows rows.
pub(super) fn grouped(n: u64) -> String {
    let digits = n.to_string();
    let mut out = String::with_capacity(digits.len() + digits.len() / 3);
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(ch);
    }
    out
}

pub(super) fn cut_note(rows: u64) -> String {
    format!("مقطوعة عند {} صف", grouped(rows))
}

/// Why a card has no sheet, for the overview. The page translates the same
/// codes from the report header; this is the file's own copy.
pub(super) fn failure_note(code: &str) -> &'static str {
    match code {
        "forbidden" => "لا تملك صلاحية هذه البطاقة",
        "project_inactive" => "مشروع البطاقة معطّل",
        "query_timeout" => "استغرق الاستعلام أكثر من المسموح",
        "source_unavailable" | "source_not_configured" => "تعذّر الوصول إلى قاعدة بيانات البطاقة",
        TOO_LARGE => "بلغ الملف الحد الأقصى لحجمه فتُركت البطاقة",
        _ => "تعذّر تشغيل البطاقة",
    }
}

/// The last line: the cards in scope that hold text and have no rows.
pub(super) fn left_out(count: usize) -> String {
    match count {
        0 => String::new(),
        1 => "بطاقة نص أو عنوان واحدة لا تُصدَّر".to_owned(),
        2 => "بطاقتا نص أو عنوان لا تُصدَّران".to_owned(),
        3..=10 => format!("{count} بطاقات نص أو عنوان لا تُصدَّر"),
        _ => format!("{count} بطاقة نص أو عنوان لا تُصدَّر"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_are_grouped_by_thousands() {
        assert_eq!(grouped(0), "0");
        assert_eq!(grouped(999), "999");
        assert_eq!(grouped(5000), "5,000");
        assert_eq!(grouped(1_234_567), "1,234,567");
    }

    #[test]
    fn the_left_out_line_agrees_with_its_number() {
        assert_eq!(left_out(0), "");
        assert!(left_out(1).contains("واحدة"));
        assert!(left_out(2).starts_with("بطاقتا"));
        assert!(left_out(4).starts_with("4 بطاقات"));
        assert!(left_out(12).starts_with("12 بطاقة"));
    }
}
