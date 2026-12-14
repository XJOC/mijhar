//! The report lines for what the import moves beyond SQL cards: tabs, text
//! and heading cards, the new chart types and where filter values come from.

use std::collections::BTreeMap;
use std::fmt::{self, Formatter};

use bi_store::models::ChartType;

use crate::charts::Ignored;
use crate::filter_values::ValuesSkip;
use crate::plan::{Plan, PlannedDashboard, TabSkip};
use crate::text_cards::TextSkip;

impl Ignored {
    pub(super) fn description(self) -> &'static str {
        match self {
            Self::Stacking => "التكديس",
            Self::Comparison => "مقارنة غير الفترة السابقة",
            Self::ChartOptions => "جزء من إعدادات الرسم الإضافية",
        }
    }
}

// Count placements, like the dashboard totals. Keys borrow the display
// names from the size-limited card export, one entry per distinct type.
pub(super) fn retyped(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    let mut counts = BTreeMap::new();
    for (_, display) in plan.dashboards.iter().flat_map(|board| &board.retyped) {
        *counts.entry(display.as_str()).or_insert(0usize) += 1;
    }
    let total: usize = counts.values().sum();
    writeln!(f, "* بطاقات صارت جدولاً لأن نوع رسمها غير مدعوم: {total}")?;
    for (display, count) in counts {
        writeln!(f, "  * {display}: {count}")?;
    }
    Ok(())
}

/// Counts for the totals section.
pub(super) fn numbers(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    let dashboards = &plan.dashboards;
    let count = |chart_type: ChartType| -> usize {
        dashboards
            .iter()
            .flat_map(PlannedDashboard::cards)
            .filter(|w| w.chart_type == chart_type)
            .count()
    };
    let sum = |each: fn(&PlannedDashboard) -> usize| -> usize { dashboards.iter().map(each).sum() };
    let filters = || dashboards.iter().flat_map(|d| &d.input.filters);
    writeln!(
        f,
        "* لوحات بتبويبات: {}",
        sum(|d| usize::from(!d.tabs.is_empty()))
    )?;
    writeln!(f, "* تبويبات جديدة: {}", sum(|d| d.tabs.len()))?;
    writeln!(f, "* بطاقات عنوان: {}", count(ChartType::Heading))?;
    writeln!(f, "* بطاقات نص: {}", count(ChartType::Text))?;
    writeln!(
        f,
        "* بطاقات صارت kpi لأن إعدادها لا يمر بالفحص: {}",
        sum(|d| d.downgraded.len())
    )?;
    writeln!(
        f,
        "* فلاتر بقائمة قيم ثابتة: {}",
        filters().filter(|f| !f.allowed_values.is_empty()).count()
    )?;
    writeln!(
        f,
        "* فلاتر بقائمة قيم من استعلام: {}",
        filters().filter(|f| f.values_query.is_some()).count()
    )
}

/// The lines under one new dashboard.
pub(super) fn details(f: &mut Formatter<'_>, planned: &PlannedDashboard) -> fmt::Result {
    for (title, display) in &planned.retyped {
        writeln!(
            f,
            "  * «{title}» صارت جدولاً، ونوعها في Metabase هو {display}"
        )?;
    }
    for (name, reason) in &planned.tabs_skipped {
        let why = match reason {
            TabSkip::NoCards => "لم تُنقل أي بطاقة منه",
            TabSkip::OnlyOne => "بقي وحده، والتبويب الواحد لا يُنشأ فنُقلت اللوحة بلا تبويبات",
        };
        writeln!(f, "  * تبويب «{name}» لم يُنشأ: {why}")?;
    }
    if planned.headings_as_text > 0 {
        writeln!(
            f,
            "  * عناوين صارت بطاقات نص لأنها أطول من 120 حرفاً أو فيها سطر جديد: {}",
            planned.headings_as_text
        )?;
    }
    for skip in &planned.text_left_out {
        writeln!(f, "  * بطاقة بلا سؤال لم تُنقل: {}", text_reason(skip))?;
    }
    for (title, display) in &planned.downgraded {
        writeln!(
            f,
            "  * «{title}» صارت kpi لأن إعدادات {display} فيها لا تمر بفحص مجهر"
        )?;
    }
    for (title, kind) in &planned.ignored {
        let what = kind.description();
        writeln!(f, "  * «{title}»: {what} لا يُنقل")?;
    }
    for label in &planned.values.applied {
        writeln!(f, "  * الفلتر «{label}» تُنقل قيمته الافتراضية للوحة الجديدة")?;
    }
    for label in &planned.values.defaults {
        writeln!(
            f,
            "  * الفلتر «{label}» له قيمة افتراضية في Metabase، ولا تُنقل"
        )?;
    }
    for (label, skip) in &planned.values.left_out {
        writeln!(
            f,
            "  * الفلتر «{label}» بلا قائمة قيم من استعلام: {}",
            values_reason(*skip)
        )?;
    }
    Ok(())
}

fn text_reason(skip: &TextSkip) -> String {
    match skip {
        TextSkip::Iframe => "iframe".to_owned(),
        TextSkip::Link => "رابط".to_owned(),
        TextSkip::Empty => "نصها فارغ".to_owned(),
        TextSkip::TooLong => "نصها أطول مما تحمله بطاقة نص (5000 حرف)".to_owned(),
        TextSkip::Other(display) if display.is_empty() => "نوع غير معروف".to_owned(),
        TextSkip::Other(display) => format!("نوع غير مدعوم: {display}"),
    }
}

fn values_reason(skip: ValuesSkip) -> &'static str {
    match skip {
        ValuesSkip::NoColumn => "لا عمود مربوط به",
        ValuesSkip::SeveralColumns => "مربوط بأكثر من عمود",
        ValuesSkip::Backtick => "اسم العمود أو الجدول فيه علامة `",
        ValuesSkip::CardSource => "قيمه من سؤال في Metabase",
    }
}
