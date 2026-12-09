//! The report section for questions built in the query builder: how many
//! became SQL and why each other one did not.

use std::collections::BTreeMap;
use std::fmt::{self, Formatter};

use crate::classify::Skip;
use crate::plan::Plan;

pub(super) fn section(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    let mut reasons: BTreeMap<String, usize> = BTreeMap::new();
    for card in &plan.skipped_cards {
        if let Skip::Builder(refusal) = &card.reason {
            *reasons.entry(refusal.to_string()).or_default() += 1;
        }
    }
    let refused: usize = reasons.values().sum();
    if plan.translated == 0 && refused == 0 {
        return Ok(());
    }
    writeln!(f, "\n## الأسئلة المبنية بالواجهة\n")?;
    writeln!(f, "* بطاقات تُرجمت إلى SQL: {}", plan.translated)?;
    writeln!(f, "* بطاقات رُفضت: {refused}")?;
    list(f, &reasons)?;
    writeln!(f, "* بطاقات بتعريف للمنشئ: {}", plan.with_definition)?;
    writeln!(
        f,
        "* بطاقات بلا تعريف، SQL وحده: {}",
        plan.without_definition.len()
    )?;
    let mut unfit: BTreeMap<String, usize> = BTreeMap::new();
    for why in &plan.without_definition {
        *unfit.entry(why.to_string()).or_default() += 1;
    }
    list(f, &unfit)
}

/// The reasons, the most common first.
fn list(f: &mut Formatter<'_>, reasons: &BTreeMap<String, usize>) -> fmt::Result {
    let mut by_count: Vec<(&String, &usize)> = reasons.iter().collect();
    by_count.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
    for (reason, count) in by_count {
        writeln!(f, "  * {count} بسبب: {reason}")?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mbql::{Refusal, Unfit};
    use crate::plan::SkippedCard;
    use crate::report::Report;

    fn refused(id: i64, reason: Refusal) -> SkippedCard {
        SkippedCard {
            id,
            name: format!("q{id}"),
            dashboard: Some("Sales".to_owned()),
            reason: Skip::Builder(reason),
        }
    }

    #[test]
    fn the_section_counts_each_reason_and_lists_each_card_with_its_first_reason() {
        let metric = Refusal::Unsupported("metric".to_owned());
        let plan = Plan {
            translated: 3,
            skipped_cards: vec![
                refused(1, metric.clone()),
                refused(2, Refusal::UnknownClause("regex".to_owned())),
                refused(3, metric),
            ],
            ..Plan::default()
        };
        let text = Report {
            plan: &plan,
            applied: false,
        }
        .to_string();
        assert!(text.contains("## الأسئلة المبنية بالواجهة"), "{text}");
        assert!(text.contains("* بطاقات تُرجمت إلى SQL: 3"), "{text}");
        assert!(text.contains("* بطاقات رُفضت: 3"), "{text}");
        assert!(
            text.contains("  * 2 بسبب: `metric` is not translated"),
            "{text}"
        );
        assert!(
            text.contains("  * 1 بسبب: the clause `regex` is not in the translation rules"),
            "{text}"
        );
        assert!(text.contains("* بطاقة رقم 1 «q1» في لوحة «Sales»: سؤال مبني بالواجهة لا يُترجم: `metric` is not translated"), "{text}");
    }

    #[test]
    fn the_section_counts_the_cards_with_and_without_a_definition_and_the_first_reason() {
        let plan = Plan {
            translated: 5,
            with_definition: 2,
            without_definition: vec![
                Unfit::Shape("an OR or a NOT between conditions"),
                Unfit::Shape("a question with more than one stage"),
                Unfit::Shape("an OR or a NOT between conditions"),
            ],
            ..Plan::default()
        };
        let text = Report {
            plan: &plan,
            applied: false,
        }
        .to_string();
        assert!(text.contains("* بطاقات بتعريف للمنشئ: 2\n"), "{text}");
        assert!(text.contains("* بطاقات بلا تعريف، SQL وحده: 3\n"), "{text}");
        let first = "  * 2 بسبب: an OR or a NOT between conditions\n  * 1 بسبب: a question with";
        assert!(text.contains(first), "{text}");
    }

    #[test]
    fn a_plan_without_builder_questions_has_no_section() {
        let text = Report {
            plan: &Plan::default(),
            applied: false,
        }
        .to_string();
        assert!(!text.contains("الأسئلة المبنية بالواجهة"), "{text}");
    }
}
