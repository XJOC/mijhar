//! The report lines for sharing and clicking: what Metabase had that the
//! import does not carry over, and what the admin does about each.

use std::fmt::{self, Formatter};

use crate::plan::Plan;

pub(super) fn section(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    let share = &plan.share;
    writeln!(f, "\n## المشاركة والنقر\n")?;
    writeln!(
        f,
        "* لوحات كان لها رابط عام في Metabase: {}",
        share.public_links.len()
    )?;
    for name in &share.public_links {
        writeln!(f, "  * «{name}»")?;
    }
    if !share.public_links.is_empty() {
        writeln!(
            f,
            "  * الأداة لا تنشئ رابطاً عاماً: رابط Metabase يشير إلى الخادم القديم، وفتح البيانات تلقائياً \
             ليس مقصوداً. أنشئ الرابط من الإدارة لكل لوحة تريدها."
        )?;
    }
    writeln!(f, "* لوحات فعّلت التضمين: {}", share.embedding)?;
    writeln!(f, "* إعدادات التضمين وصلاحيات التنزيل في Metabase لا تُنقل.")?;
    writeln!(
        f,
        "* بطاقات نقرها يذهب إلى لوحة أو سؤال أو رابط، ولا يُنقل: {}",
        share.go_to_clicks.len()
    )?;
    for (dashboard, card) in &share.go_to_clicks {
        writeln!(f, "  * «{card}» في لوحة «{dashboard}»")?;
    }
    writeln!(
        f,
        "* أسئلة SQL بلا مصدر صفوف: {}. النقر عليها يفلتر اللوحة وحدها حتى يكتب المدير مصدر الصفوف من المحرر.",
        share.sql_without_rows
    )
}
