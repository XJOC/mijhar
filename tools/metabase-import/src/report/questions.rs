//! The saved questions part of the report: how many there are and how the
//! dashboards use them, and each card that keeps a question of its own.

use std::collections::HashSet;
use std::fmt::{self, Formatter};

use super::{card_reason, is_existing};
use crate::charts::{Change, Ignored};
use crate::plan::{Apart, Plan};

pub(super) fn section(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    writeln!(f, "\n## الأسئلة المحفوظة\n")?;
    numbers(f, plan)?;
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
    Ok(())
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
    let apart = &plan.questions.apart;
    writeln!(f, "* بطاقات على اللوحات بقيت خاصة: {}", apart.len())?;
    for card in apart {
        writeln!(
            f,
            "  * «{}» في لوحة «{}»: {}",
            card.card,
            card.dashboard,
            reason(&card.reason)
        )?;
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
            let what = match kind {
                Ignored::Stacking => "التكديس",
                Ignored::Comparison => "مقارنة غير الفترة السابقة",
            };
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
        Apart::Held => "السؤال الموجود في مِجهَر لا يأخذ ربط فلاترها".to_owned(),
        Apart::Trashed => "سؤالها في المهملات".to_owned(),
        Apart::NotSaved(skip) => format!("لم يُحفظ سؤالاً: {}", card_reason(skip)),
    }
}
