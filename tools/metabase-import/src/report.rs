//! The Arabic report: totals first, then the lists behind them.

mod builder;
mod field_filters;
mod folders;
mod labels;
mod mailings;
mod parity;
mod projects;
mod questions;
mod share;

use std::fmt::{self, Display, Formatter};

use crate::classify::Skip;
use crate::collections::LeftOut;
use crate::plan::{DashboardSkip, Plan, PlannedDashboard};

pub(crate) struct Report<'a> {
    pub(crate) plan: &'a Plan,
    /// Whether the plan was written (`--apply`) or only tried.
    pub(crate) applied: bool,
}

impl Display for Report<'_> {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        writeln!(f, "# تقرير نقل Metabase\n")?;
        if self.applied {
            writeln!(
                f,
                "الوضع: كتابة. كُتبت الأسئلة الجديدة وكل ما في قسم اللوحات الجديدة.\n"
            )?;
        } else {
            writeln!(
                f,
                "الوضع: تجربة بلا كتابة أي محتوى من Metabase في قاعدة مِجهَر. \
                 لحفظه أعد التشغيل مع `--apply`.\n\
                 قد يترقّى ملف قاعدة مِجهَر عند فتحه، إذ تُطبَّق الترحيلات المعلّقة حتى في المعاينة. \
                 خذ نسخة احتياطية منه قبل المعاينة الأولى وقبل `--apply`.\n"
            )?;
        }
        self.totals(f)?;
        folders::section(f, &self.plan.folders)?;
        questions::section(f, self.plan)?;
        projects::section(f, &self.plan.projects, self.applied)?;
        field_filters::section(f, self.plan)?;
        builder::section(f, self.plan)?;
        labels::section(f, self.plan)?;
        share::section(f, self.plan)?;
        mailings::section(f, &self.plan.mailed, self.applied)?;
        self.new_dashboards(f)?;
        self.skipped_dashboards(f, true)?;
        self.skipped_dashboards(f, false)?;
        self.skipped_cards(f)
    }
}

impl Report<'_> {
    fn totals(&self, f: &mut Formatter<'_>) -> fmt::Result {
        let plan = self.plan;
        let existing = plan
            .skipped_dashboards
            .iter()
            .filter(|d| is_existing(&d.reason))
            .count();
        let widgets: usize = plan.dashboards.iter().map(|d| d.cards().count()).sum();
        let filters: usize = plan.dashboards.iter().map(|d| d.input.filters.len()).sum();
        let shared = plan
            .dashboards
            .iter()
            .filter(|d| d.projects.len() > 1)
            .count();
        writeln!(f, "## الأرقام\n")?;
        writeln!(f, "* لوحات جديدة: {}", plan.dashboards.len())?;
        writeln!(f, "* لوحات مشتركة بين أكثر من قاعدة: {shared}")?;
        writeln!(f, "* لوحات موجودة من قبل (تُخطّيت): {existing}")?;
        writeln!(
            f,
            "* لوحات لم تُنقل: {}",
            plan.skipped_dashboards.len() - existing
        )?;
        writeln!(f, "* بطاقات جديدة: {widgets}")?;
        writeln!(f, "* بطاقات لم تُنقل: {}", plan.skipped_cards.len())?;
        parity::retyped(f, plan)?;
        writeln!(f, "* فلاتر: {filters}")?;
        parity::numbers(f, plan)?;
        folders::numbers(f, &plan.folders)
    }

    fn new_dashboards(&self, f: &mut Formatter<'_>) -> fmt::Result {
        writeln!(f, "\n## اللوحات الجديدة\n")?;
        if self.plan.dashboards.is_empty() {
            writeln!(f, "لا شيء.")?;
        }
        for planned in &self.plan.dashboards {
            dashboard(f, planned)?;
        }
        Ok(())
    }

    fn skipped_dashboards(&self, f: &mut Formatter<'_>, existing: bool) -> fmt::Result {
        let heading = if existing {
            "اللوحات الموجودة من قبل (تُخطّيت)"
        } else {
            "اللوحات التي لم تُنقل"
        };
        writeln!(f, "\n## {heading}\n")?;
        let mut any = false;
        for skipped in &self.plan.skipped_dashboards {
            if is_existing(&skipped.reason) == existing {
                any = true;
                let reason = dashboard_reason(&skipped.reason);
                writeln!(f, "* «{}» (رقم {}): {reason}", skipped.title, skipped.id)?;
            }
        }
        if !any {
            writeln!(f, "لا شيء.")?;
        }
        Ok(())
    }

    fn skipped_cards(&self, f: &mut Formatter<'_>) -> fmt::Result {
        writeln!(f, "\n## البطاقات التي لم تُنقل\n")?;
        if self.plan.skipped_cards.is_empty() {
            writeln!(f, "لا شيء.")?;
        }
        for card in &self.plan.skipped_cards {
            write!(f, "* بطاقة رقم {}", card.id)?;
            if !card.name.is_empty() {
                write!(f, " «{}»", card.name)?;
            }
            if let Some(dashboard) = &card.dashboard {
                write!(f, " في لوحة «{dashboard}»")?;
            }
            write!(f, ": {}", card_reason(&card.reason))?;
            // Refused on a dashboard, a question can still move without
            // that dashboard's filters.
            let mut saved = self.plan.questions.planned.iter();
            if saved.any(|question| question.card_id == card.id) {
                write!(f, ". السؤال نفسه محفوظ في مجلده")?;
            }
            writeln!(f)?;
        }
        Ok(())
    }
}

fn dashboard(f: &mut Formatter<'_>, planned: &PlannedDashboard) -> fmt::Result {
    writeln!(
        f,
        "* «{}» (رقم {}) إلى «{}». البطاقات: {}، والفلاتر: {}",
        planned.input.title,
        planned.metabase_id,
        planned.folder.join(" / "),
        planned.cards().count(),
        planned.input.filters.len()
    )?;
    if planned.projects.len() > 1 {
        let counts: Vec<String> = planned
            .projects
            .iter()
            .map(|p| format!("{} {}", p.slug, p.cards))
            .collect();
        writeln!(f, "  * بطاقاتها من كل قاعدة: {}", counts.join("، "))?;
    }
    parity::details(f, planned)?;
    if !planned.unmapped.is_empty() {
        let names = planned.unmapped.join("، ");
        writeln!(
            f,
            "  * فلاتر أُضيفت لمتغيرات لا يملؤها فلتر في Metabase: {names}"
        )?;
    }
    if !planned.conflicts.is_empty() {
        let names = planned.conflicts.join("، ");
        writeln!(
            f,
            "  * متغيرات بالاسم نفسه وبنوع مختلف بين البطاقات، وأُخذ نوع أولها: {names}"
        )?;
    }
    if !planned.dropped.is_empty() {
        let names = planned.dropped.join("، ");
        writeln!(
            f,
            "  * فلاتر Metabase غير مربوطة بمتغير SQL ولم تُنقل: {names}"
        )?;
    }
    Ok(())
}

fn is_existing(reason: &DashboardSkip) -> bool {
    matches!(reason, DashboardSkip::Exists { .. })
}

fn dashboard_reason(reason: &DashboardSkip) -> String {
    match reason {
        DashboardSkip::Exists { folder } => {
            format!(
                "لوحة بالعنوان نفسه في «{}» موجودة في مِجهَر",
                folder.join(" / ")
            )
        }
        DashboardSkip::Duplicate { folder } => {
            format!("تكرر العنوان في «{}» داخل خطة النقل", folder.join(" / "))
        }
        DashboardSkip::LeftOut(LeftOut::Personal) => "في مجموعة شخصية".to_owned(),
        DashboardSkip::LeftOut(LeftOut::Archived) => "في مجموعة مؤرشفة".to_owned(),
        DashboardSkip::NoCards => "لا بطاقة فيها قابلة للنقل".to_owned(),
    }
}

fn card_reason(reason: &Skip) -> String {
    match reason {
        Skip::GuiQuestion => "سؤال مبني بالواجهة، بلا SQL".to_owned(),
        Skip::Unrecognized => "شكل استعلام لا تعرفه الأداة".to_owned(),
        Skip::FieldFilter(reason) => field_filters::reason(reason),
        Skip::Snippet => "يستعمل snippet".to_owned(),
        Skip::CardReference => "يشير إلى سؤال آخر".to_owned(),
        Skip::UnsupportedVariable(kind) => format!("متغير من نوع غير مدعوم: {kind}"),
        Skip::VariableInString => "متغير داخل علامات اقتباس، مثل '%{{x}}%'، لا يُستبدل. \
            أخرجه منها، مثل CONCAT('%', {{x}}, '%')، ثم أنشئ البطاقة يدوياً"
            .to_owned(),
        Skip::UnmappedDatabase(Some(id)) => {
            format!("قاعدتها في Metabase رقم {id}، ولا خيار --map لها")
        }
        Skip::UnmappedDatabase(None) => "لا قاعدة لها في التصدير".to_owned(),
        Skip::Rejected(code) => format!("رفضها فحص SQL برمز {code}"),
        Skip::LeftOut(LeftOut::Personal) => "في مجموعة شخصية، ولا لوحة منقولة تعرضها".to_owned(),
        Skip::LeftOut(LeftOut::Archived) => "في مجموعة مؤرشفة، ولا لوحة منقولة تعرضها".to_owned(),
        Skip::Content => "لا تمر بفحص مِجهَر للسؤال المحفوظ: اسم فارغ أو إعداد غير مقبول".to_owned(),
        Skip::MissingCard => "اللوحة تشير إليها، وليست في ملف البطاقات".to_owned(),
        Skip::Builder(refusal) => format!("سؤال مبني بالواجهة لا يُترجم: {refusal}"),
    }
}

#[cfg(test)]
mod tests {
    use bi_store::repos::dashboards::DashboardInput;

    use super::*;
    use crate::filter_values::ValueNotes;
    use crate::plan::{ProjectCards, SkippedCard, SkippedDashboard};
    use crate::projects::Resolved;
    use crate::text_cards::TextSkip;

    fn cards(slug: &str, cards: usize) -> ProjectCards {
        ProjectCards {
            slug: slug.to_owned(),
            cards,
        }
    }

    fn plan() -> Plan {
        let planned = PlannedDashboard {
            metabase_id: 1,
            folder: vec!["Sales".to_owned()],
            input: DashboardInput {
                title: "Sales".to_owned(),
                description: String::new(),
                filters: Vec::new(),
            },
            widgets: Vec::new(),
            tabs: Vec::new(),
            tabs_skipped: Vec::new(),
            projects: vec![cards("shop", 1)],
            retyped: vec![
                ("Funnel".to_owned(), "sankey".to_owned()),
                ("Regions".to_owned(), "map".to_owned()),
                ("Flow".to_owned(), "sankey".to_owned()),
            ],
            downgraded: Vec::new(),
            ignored: Vec::new(),
            text_left_out: vec![TextSkip::Link, TextSkip::Iframe],
            headings_as_text: 0,
            values: ValueNotes::default(),
            unmapped: Vec::new(),
            conflicts: Vec::new(),
            dropped: vec!["Unused".to_owned()],
        };
        Plan {
            questions: crate::plan::Questions::default(),
            dashboards: vec![planned],
            skipped_dashboards: vec![SkippedDashboard {
                id: 2,
                title: "Ops".to_owned(),
                reason: DashboardSkip::Exists {
                    folder: vec!["Ops".to_owned()],
                },
            }],
            skipped_cards: vec![SkippedCard {
                id: 3,
                name: "Builder".to_owned(),
                dashboard: Some("Sales".to_owned()),
                reason: Skip::GuiQuestion,
            }],
            folders: crate::plan::Folders::default(),
            widgets_with_field_filters: 0,
            widgets_with_field_filters_in_block: 0,
            widgets_with_field_filter_alias: 0,
            translated: 0,
            moved_into: Default::default(),
            projects: Resolved::default(),
            with_definition: 0,
            without_definition: Vec::new(),
            labels: crate::labels::Labels::default(),
            share: crate::plan::Share::default(),
            boards: Vec::new(),
            mailed: crate::mailings::Mailed::default(),
        }
    }

    #[test]
    fn totals_come_before_the_lists() {
        let plan = plan();
        let text = Report {
            plan: &plan,
            applied: false,
        }
        .to_string();
        let totals = text.find("## الأرقام").unwrap();
        let field_filters = text.find("## Field Filters").unwrap();
        let lists = text.find("## اللوحات الجديدة").unwrap();
        assert!(totals < field_filters && field_filters < lists);
        assert!(text.contains("* لوحات جديدة: 1"));
        assert!(text.contains("* لوحات موجودة من قبل (تُخطّيت): 1"));
        assert!(text.contains("* لوحات لم تُنقل: 0"));
        assert!(text.contains("تجربة بلا كتابة أي محتوى من Metabase"));
        assert!(text.contains("الترحيلات المعلّقة حتى في المعاينة"));
        assert!(text.contains("خذ نسخة احتياطية"));
        assert!(text.contains("لحفظه أعد التشغيل مع `--apply`"));
    }

    #[test]
    fn lists_name_each_item_and_its_reason() {
        let mut plan = plan();
        plan.skipped_dashboards.push(SkippedDashboard {
            id: 4,
            title: "Sales".to_owned(),
            reason: DashboardSkip::Duplicate {
                folder: vec!["Sales".to_owned()],
            },
        });
        let text = Report {
            plan: &plan,
            applied: true,
        }
        .to_string();
        assert!(text.contains("الوضع: كتابة"));
        assert!(text.contains("غير مدعوم: 3\n  * map: 1\n  * sankey: 2\n"));
        assert!(text.contains("«Funnel» صارت جدولاً، ونوعها في Metabase هو sankey"));
        assert!(text.contains("* بطاقة بلا سؤال لم تُنقل: رابط"));
        assert!(text.contains("* بطاقة بلا سؤال لم تُنقل: iframe"));
        assert!(text.contains("لم تُنقل: Unused"));
        assert!(text.contains("* بطاقة رقم 3 «Builder» في لوحة «Sales»: سؤال مبني بالواجهة"));
        assert!(text.contains("«Ops» (رقم 2): لوحة بالعنوان نفسه"));
        assert!(text.contains("* لوحات موجودة من قبل (تُخطّيت): 1\n"));
        assert!(text.contains("* لوحات لم تُنقل: 1\n"));
        assert!(text.contains("«Sales» (رقم 4): تكرر العنوان في «Sales» داخل خطة النقل"));
    }

    #[test]
    fn a_shared_dashboard_lists_its_cards_per_project() {
        let mut plan = plan();
        let report = |plan: &Plan| {
            Report {
                plan,
                applied: false,
            }
            .to_string()
        };
        let text = report(&plan);
        assert!(text.contains("* لوحات مشتركة بين أكثر من قاعدة: 0\n"));
        assert!(!text.contains("بطاقاتها من كل قاعدة"));

        plan.dashboards[0].projects = vec![cards("shop", 2), cards("crm", 1)];
        let text = report(&plan);
        assert!(text.contains("* لوحات مشتركة بين أكثر من قاعدة: 1\n"));
        let line = "البطاقات: 0، والفلاتر: 0\n  * بطاقاتها من كل قاعدة: shop 2، crm 1\n";
        assert!(text.contains(line), "{text}");
    }

    #[test]
    fn a_variable_inside_a_string_has_its_own_reason() {
        let reason = card_reason(&Skip::VariableInString);
        assert!(reason.contains("داخل علامات اقتباس"), "{reason}");
        assert!(reason.contains("CONCAT('%', {{x}}, '%')"), "{reason}");
        assert!(!reason.contains("template_variable_in_string"), "{reason}");
    }
}
