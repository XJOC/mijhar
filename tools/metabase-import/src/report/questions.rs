//! The saved questions part of the report: how many there are and how the
//! dashboards use them, and each card that keeps a question of its own.

use std::collections::HashSet;
use std::fmt::{self, Formatter};

use super::{card_reason, is_existing};
use crate::charts::Change;
use crate::plan::{Apart, Plan, QuestionMatch};

const MATCH_DETAILS_LIMIT: usize = 30;

pub(super) fn section(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    writeln!(f, "\n## الأسئلة المحفوظة\n")?;
    numbers(f, plan)?;
    if plan.boards.len() > plan.dashboards.len() {
        writeln!(
            f,
            "\nأعداد المشاركة تشمل بطاقات المصدر في اللوحات المتخطاة."
        )?;
    }
    private(f, plan)?;
    loose(f, plan)?;
    let held = |d: &crate::plan::SkippedDashboard| is_existing(&d.reason);
    if plan.skipped_dashboards.iter().any(held) {
        writeln!(
            f,
            "\nاللوحات الموجودة من قبل تُترك كما هي، وبطاقاتها الخاصة لا تتحول إلى أسئلة \
             محفوظة مشتركة. للمشاركة أعد النقل على مخزن جديد."
        )?;
    }
    matching(f, plan)
}

fn numbers(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    let questions = &plan.questions;
    let new = questions.new_ones().count();
    // Two Metabase dashboards with one title in one folder are one here.
    let dashboards = |id: i64| {
        let showing = plan.boards.iter().filter(|board| {
            let mut cards = board.cards.iter();
            cards.any(|(_, widget)| widget.question_id == Some(id))
        });
        showing
            .map(|board| &board.key)
            .collect::<HashSet<_>>()
            .len()
    };
    let shown: Vec<usize> = questions.planned.iter().map(|q| dashboards(q.id)).collect();
    writeln!(f, "* أسئلة محفوظة جديدة: {new}")?;
    writeln!(
        f,
        "* أسئلة محفوظة موجودة من قبل: {}",
        questions.planned.len() - new
    )?;
    writeln!(
        f,
        "* مشتركة في أكثر من لوحة: {}",
        shown.iter().filter(|count| **count > 1).count()
    )?;
    writeln!(
        f,
        "* لا تعرضها أي لوحة: {}",
        shown.iter().filter(|count| **count == 0).count()
    )
}

fn private(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    // Sharing is planned before dashboard titles are checked.
    let new_boards: HashSet<_> = plan
        .dashboards
        .iter()
        .map(|board| board.metabase_id)
        .collect();
    let apart = plan
        .questions
        .apart
        .iter()
        .filter(|card| new_boards.contains(&card.dashboard_id));
    writeln!(
        f,
        "* بطاقات على اللوحات بقيت خاصة: {}",
        apart.clone().count()
    )?;
    for card in apart {
        writeln!(
            f,
            "  * «{}» في لوحة «{}»: {} (سؤال Metabase رقم {}، لوحة رقم {})",
            card.card,
            card.dashboard,
            reason(&card.reason),
            card.card_id,
            card.dashboard_id,
        )?;
    }
    Ok(())
}

fn matching(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    let questions = &plan.questions.planned;
    let by_match = |kind| questions.iter().filter(move |q| q.matched == Some(kind));
    let exact = by_match(QuestionMatch::SameSql).count();
    let different = by_match(QuestionMatch::UniqueTitle).count();
    if exact + different == 0 {
        return Ok(());
    }
    writeln!(f, "\n### مطابقة الأسئلة الموجودة\n")?;
    writeln!(
        f,
        "تقارن المطابقة نص الاستعلام دون تشغيله للتحقق من النتائج.\n"
    )?;
    writeln!(f, "* تطابق نص الاستعلام: {exact}")?;
    writeln!(f, "* تطابق العنوان الفريد مع اختلاف نص الاستعلام: {different}")?;
    let details = [QuestionMatch::UniqueTitle, QuestionMatch::SameSql]
        .into_iter()
        .flat_map(|kind| by_match(kind).map(move |q| (kind, q)))
        .take(MATCH_DETAILS_LIMIT);
    for (kind, question) in details {
        let reason = match kind {
            QuestionMatch::SameSql => "تطابق النص",
            QuestionMatch::UniqueTitle => {
                "تطابق العنوان الفريد في المجلد وتطابقت القاعدة، وأُبقي النص المحلي"
            }
        };
        let uses = plan
            .dashboards
            .iter()
            .filter(|board| {
                board
                    .cards()
                    .any(|card| card.question_id == Some(question.id))
            })
            .count();
        let trash = if question.trashed {
            "؛ في المهملات"
        } else {
            ""
        };
        writeln!(
            f,
            "* سؤال Metabase رقم {} ← سؤال مِجهَر رقم {}. {reason}؛ لوحات جديدة تشير إليه: {uses}{trash}",
            question.card_id, question.id
        )?;
    }
    let omitted = (exact + different).saturating_sub(MATCH_DETAILS_LIMIT);
    if omitted > 0 {
        writeln!(f, "* مطابقات إضافية أُدرجت في العدد دون تفاصيل: {omitted}")?;
    }
    Ok(())
}

fn loose(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    for question in &plan.questions.loose {
        let title = &question.title;
        let display = &question.display;
        match question.change {
            Some(Change::Table) => writeln!(
                f,
                "* السؤال «{title}» (بلا لوحة) صار جدولاً، ونوعه في Metabase هو {display}"
            )?,
            Some(Change::Kpi) => writeln!(
                f,
                "* السؤال «{title}» (بلا لوحة) صار kpi لأن إعدادات {display} فيه لا تمر بفحص مجهر"
            )?,
            None => {}
        }
        for kind in &question.ignored {
            let what = kind.description();
            writeln!(f, "* السؤال «{title}» (بلا لوحة): {what} لا يُنقل")?;
        }
    }
    Ok(())
}

fn reason(apart: &Apart) -> String {
    match apart {
        Apart::Mapping => {
            "ربط فلاترها يخالف ربط بطاقة قبلها: الاسم نفسه على عمود أو نوع آخر".to_owned()
        }
        Apart::BoardFilter => "في إحدى اللوحات فلتر باسم متغير لا تربطه هذه البطاقة، \
             ومشاركة السؤال كانت ستغيّر الأرقام"
            .to_owned(),
        Apart::Union(skip) => format!(
            "رُفض ربط لوحاتها معاً ({})، فالسؤال المحفوظ بلا فلاتر",
            card_reason(skip)
        ),
        Apart::Held => "السؤال الموجود في مِجهَر لا يأخذ ربط فلاترها. ربطها به كان سيفقد \
             فلترًا من البطاقة أو يطبّق عليها فلترًا لا تربطه"
            .to_owned(),
        Apart::Trashed => "سؤالها في المهملات".to_owned(),
        Apart::NotSaved(skip) => format!("لم يُحفظ سؤالاً: {}", card_reason(skip)),
    }
}

#[cfg(test)]
mod tests {
    use bi_store::repos::widgets::WidgetInput;

    use super::*;
    use crate::plan::PlannedQuestion;
    use crate::report::Report;

    fn question(card_id: i64, kind: QuestionMatch, trashed: bool) -> PlannedQuestion {
        PlannedQuestion {
            card_id,
            folder: vec!["private_folder".into()],
            content: WidgetInput {
                title: "private_title".into(),
                sql_query: "SELECT 'private_literal'".into(),
                ..WidgetInput::placing(0, None, 0, 1, 1)
            },
            filters: Vec::new(),
            id: card_id + 100,
            trashed,
            matched: Some(kind),
        }
    }

    #[test]
    fn matching_details_prioritise_differences_and_are_bounded() {
        let mut plan = Plan::default();
        plan.questions
            .planned
            .extend((1..=31).map(|id| question(id, QuestionMatch::SameSql, false)));
        plan.questions
            .planned
            .push(question(32, QuestionMatch::UniqueTitle, true));
        let report = Report {
            plan: &plan,
            applied: false,
        }
        .to_string();
        assert!(report.contains("* تطابق نص الاستعلام: 31"));
        assert!(report.contains("* تطابق العنوان الفريد مع اختلاف نص الاستعلام: 1"));
        assert!(report.contains("سؤال Metabase رقم 32 ← سؤال مِجهَر رقم 132."));
        assert!(report.contains("لوحات جديدة تشير إليه: 0؛ في المهملات"));
        assert!(report.contains("* مطابقات إضافية أُدرجت في العدد دون تفاصيل: 2"));
        assert_eq!(
            report.matches("* سؤال Metabase رقم ").count(),
            MATCH_DETAILS_LIMIT
        );
        assert!(!report.contains("private_"));
    }
}
