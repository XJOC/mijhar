//! The report section for table and column names: counts only.

use std::fmt::{self, Formatter};

use crate::plan::Plan;

pub(super) fn section(f: &mut Formatter<'_>, plan: &Plan) -> fmt::Result {
    let labels = &plan.labels;
    if labels.examined == 0 {
        return Ok(());
    }
    writeln!(f, "\n## أسماء الجداول والأعمدة\n")?;
    writeln!(f, "* جداول وأعمدة فُحصت أسماؤها: {}", labels.examined)?;
    writeln!(
        f,
        "* أسماء كتبها فريقكم في Metabase ونُقلت: {}",
        labels.moved
    )?;
    writeln!(f, "  * منها مقصوصة إلى 60 حرفاً: {}", labels.truncated)?;
    writeln!(
        f,
        "* أسماء لم تُنقل لأن للقاعدة اسماً لها من قبل: {}",
        labels.kept
    )?;
    writeln!(
        f,
        "* أسماء لم تُنقل لأن الفهرس لا يحملها (طويلة أو فوق الحد): {}",
        labels.left_out
    )
}

#[cfg(test)]
mod tests {
    use crate::labels::Labels;
    use crate::plan::Plan;
    use crate::report::Report;

    fn report(labels: Labels) -> String {
        let plan = Plan {
            labels,
            ..Plan::default()
        };
        Report {
            plan: &plan,
            applied: false,
        }
        .to_string()
    }

    #[test]
    fn the_section_gives_the_counts() {
        let labels = Labels {
            examined: 40,
            moved: 9,
            truncated: 2,
            kept: 3,
            left_out: 1,
            ..Labels::default()
        };
        let text = report(labels);
        for line in [
            "## أسماء الجداول والأعمدة",
            "* جداول وأعمدة فُحصت أسماؤها: 40\n",
            "* أسماء كتبها فريقكم في Metabase ونُقلت: 9\n",
            "  * منها مقصوصة إلى 60 حرفاً: 2\n",
            "* أسماء لم تُنقل لأن للقاعدة اسماً لها من قبل: 3\n",
            "(طويلة أو فوق الحد): 1\n",
        ] {
            assert!(text.contains(line), "{line}\n{text}");
        }
    }

    #[test]
    fn an_export_with_no_names_to_look_at_has_no_section() {
        assert!(!report(Labels::default()).contains("أسماء الجداول والأعمدة"));
    }
}
