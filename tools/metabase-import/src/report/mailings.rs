//! The report lines for alerts and dashboard subscriptions: how many were
//! created paused, what each lost on the way, and which were not created.

use std::fmt::{self, Formatter};

use crate::mailings::{Changed, Lost, MailOption, Mailed, SkipReason};

pub(super) fn section(f: &mut Formatter<'_>, mailed: &Mailed, applied: bool) -> fmt::Result {
    writeln!(f, "\n## التنبيهات والتقارير المجدولة\n")?;
    if mailed.absent {
        return writeln!(
            f,
            "هذا التصدير أقدم من نقل التنبيهات والاشتراكات: أعد التصدير بالسكربت الحالي لنقلها."
        );
    }
    totals(f, mailed, applied)?;
    losses(f, mailed)?;
    skipped(f, mailed)?;
    unmoved(f, mailed)
}

fn totals(f: &mut Formatter<'_>, mailed: &Mailed, applied: bool) -> fmt::Result {
    let verb = if applied {
        "أُنشئت موقوفة"
    } else {
        "ستُنشأ موقوفة"
    };
    writeln!(f, "* تنبيهات {verb}: {}", mailed.alerts.len())?;
    writeln!(f, "* تقارير مجدولة {verb}: {}", mailed.reports.len())?;
    writeln!(f, "* تنبيهات موجودة من قبل: {}", mailed.existing_alerts)?;
    writeln!(
        f,
        "* تقارير مجدولة موجودة من قبل: {}",
        mailed.existing_reports
    )?;
    if mailed.alerts.is_empty() && mailed.reports.is_empty() {
        return Ok(());
    }
    if let Some((_, email)) = &mailed.creator {
        writeln!(f, "* منشئها المسجّل: {email}")?;
    }
    writeln!(
        f,
        "* لا يصل أي بريد حتى يشغّلها المدير. الساعات كما هي في Metabase، وتُقرأ بتوقيت REPORTS_UTC_OFFSET."
    )?;
    writeln!(
        f,
        "* صلاحية المستلمين لا تُفحص هنا. امنح كل مستلم مجلد اللوحة قبل التشغيل، وإلا رفض الخادم الحفظ."
    )?;
    if !mailed.alerts.is_empty() {
        writeln!(
            f,
            "* شرط الهدف «فوق» في مِجهَر أكبر من الحد تماماً، وكان في Metabase يشمل بلوغه. والقيم الافتراضية لمتغيرات SQL لا تُنقل."
        )?;
    }
    Ok(())
}

fn losses(f: &mut Formatter<'_>, mailed: &Mailed) -> fmt::Result {
    writeln!(f, "\n### نُقلت ناقصة\n")?;
    let alerts = mailed
        .alerts
        .iter()
        .map(|a| ("تنبيه", a.metabase_id, &a.name, &a.dashboard.1, &a.lost));
    let reports = mailed
        .reports
        .iter()
        .map(|r| ("تقرير", r.metabase_id, &r.name, &r.dashboard.1, &r.lost));
    let mut any = false;
    for (kind, id, name, dashboard, lost) in alerts.chain(reports) {
        if lost.is_empty() {
            continue;
        }
        any = true;
        writeln!(f, "* {kind} «{name}» (رقم {id}) على لوحة «{dashboard}»:")?;
        for item in lost {
            writeln!(f, "  * {}", lost_line(item))?;
        }
    }
    if !any {
        writeln!(f, "لا شيء.")?;
    }
    Ok(())
}

fn skipped(f: &mut Formatter<'_>, mailed: &Mailed) -> fmt::Result {
    writeln!(f, "\n### لم تُنقل\n")?;
    if mailed.skipped.is_empty() {
        return writeln!(f, "لا شيء.");
    }
    for item in &mailed.skipped {
        let kind = if item.report {
            "اشتراك"
        } else {
            "تنبيه"
        };
        writeln!(
            f,
            "* {kind} «{}» (رقم {}): {}",
            item.name,
            item.metabase_id,
            skip_reason(&item.reason)
        )?;
        for lost in &item.lost {
            writeln!(f, "  * {}", lost_line(lost))?;
        }
    }
    Ok(())
}

/// Written only when there is something to name: an export that does not
/// carry the options cannot say that no subscription had them.
fn unmoved(f: &mut Formatter<'_>, mailed: &Mailed) -> fmt::Result {
    if mailed.unmoved.is_empty() {
        return Ok(());
    }
    writeln!(f, "\n### خيارات لا تُنقل\n")?;
    writeln!(f, "تقرير مِجهَر يُرسل ولو كانت نتائجه فارغة، وبلا مرفقات.\n")?;
    for item in &mailed.unmoved {
        let options: Vec<&str> = item.options.iter().map(|o| mail_option(*o)).collect();
        writeln!(
            f,
            "* اشتراك «{}» (رقم {}): {}",
            item.name,
            item.metabase_id,
            options.join("، ")
        )?;
    }
    Ok(())
}

fn mail_option(option: MailOption) -> &'static str {
    match option {
        MailOption::SkipIfEmpty => "لا ترسل إن كانت النتائج فارغة",
        MailOption::Csv => "مرفقات CSV",
        MailOption::Xlsx => "مرفقات Excel",
    }
}

fn channel(kind: &str) -> &str {
    match kind {
        "slack" => "Slack",
        "http" => "webhook",
        "email" => "بريد ثانية",
        other => other,
    }
}

fn lost_line(lost: &Lost) -> String {
    match lost {
        Lost::NotAUser(email) => format!("مستلم ليس مستخدماً في مِجهَر: {email}"),
        Lost::Deactivated(email) => format!("مستلم حسابه معطّل: {email}"),
        Lost::OverLimit(email) => format!("مستلم فوق حد الخمسين: {email}"),
        Lost::NoAddress(count) => format!("مستلمون بلا عنوان في Metabase: {count}"),
        Lost::Channel(kind) => format!("قناة {} لا تُنقل", channel(kind)),
        Lost::Schedule(was) => schedule(was),
        Lost::Filter(name) => format!("قيمة الفلتر «{name}» لا تُنقل"),
        Lost::NeedsValue(card) => {
            format!("البطاقة «{card}» تحتاج قيمة فلتر لم تُضبط: اضبطها قبل التشغيل")
        }
    }
}

fn schedule(was: &Changed) -> String {
    let was = match was {
        Changed::Hourly => "كان كل ساعة، وصار يومياً".to_owned(),
        Changed::Weekly => "كان أسبوعياً، وصار يومياً".to_owned(),
        Changed::Monthly => "كان شهرياً، وصار يومياً".to_owned(),
        Changed::MonthlyWeekday => {
            "كان في يوم أسبوع من الشهر (مثل أول اثنين)، وصار في يوم ثابت من الشهر".to_owned()
        }
        Changed::Minutely => "كان كل بضع دقائق، وصار يومياً".to_owned(),
        Changed::Cron(cron) => format!("كان بصيغة cron «{cron}»، وصار يومياً"),
        Changed::Unknown => "موعده في Metabase غير معروف للأداة: راجعه".to_owned(),
        Changed::Several => "له أكثر من موعد، ونُقل الأول وحده".to_owned(),
    };
    format!("الإيقاع: {was}")
}

fn skip_reason(reason: &SkipReason) -> String {
    match reason {
        SkipReason::NoEmailChannel(kinds) => {
            let kinds: Vec<&str> = kinds.iter().map(|k| channel(k)).collect();
            format!("بلا قناة بريد (قنواته: {})", kinds.join("، "))
        }
        SkipReason::NoRecipients => "لا مستلم فيه مستخدم في مِجهَر".to_owned(),
        SkipReason::CardMissing => "بطاقته ليست في التصدير".to_owned(),
        SkipReason::NoDashboard => "بطاقته ليست في أي لوحة".to_owned(),
        SkipReason::CardNotMoved => "بطاقته لم تُنقل إلى لوحة في مِجهَر".to_owned(),
        SkipReason::NotDashboard => "ليس اشتراك لوحة".to_owned(),
        SkipReason::DashboardNotMoved => "لوحته لم تُنقل".to_owned(),
        SkipReason::RowsNeedTable => "شرط «ظهرت نتائج» في مِجهَر لبطاقة الجدول وحدها".to_owned(),
        SkipReason::NoGoal => "شرط هدف على بطاقة بلا هدف رقمي".to_owned(),
        SkipReason::NoColumn => "لا عمود معروف في البطاقة يُقارن بالهدف".to_owned(),
        SkipReason::UnknownCondition => "شرط لا تعرفه الأداة".to_owned(),
        SkipReason::NoAdmin => "لا مدير في مِجهَر يُسجَّل منشئاً".to_owned(),
        SkipReason::Full => "بلغ مِجهَر حده من هذا النوع".to_owned(),
        SkipReason::Trashed => "لوحته في المهملات".to_owned(),
        SkipReason::Unshareable(title) => format!(
            "لا يمكن تثبيت البريد على اللوحة المحلية «{title}» لوجود فلاتر مترابطة أو مقارنة فترات أو مقياس مشترك"
        ),
        SkipReason::Protected(title) => format!(
            "لا يمكن تثبيت البريد على اللوحة «{title}» لأنها تعتمد على مصدر محمي بصلاحيات الحقول"
        ),
    }
}
