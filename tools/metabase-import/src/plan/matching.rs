//! Finds the planned questions mijhar already has, so a second run writes
//! none of them twice. Metabase's id is not kept, so a question is known by
//! its folder, title, database and SQL.

use std::collections::{HashMap, HashSet};

use super::PlannedQuestion;
use crate::collections::FolderPath;

/// A saved question mijhar holds, as far as matching reads it.
#[derive(Debug)]
pub(crate) struct HeldQuestion {
    pub(crate) id: i64,
    pub(crate) title: String,
    pub(crate) project_id: i64,
    pub(crate) sql: String,
}

/// Gives each planned question mijhar has the id it has there. The ones that
/// match in all four come first. Then a title that stands alone in its folder
/// on both sides is the same question whatever its SQL, which the admin may
/// have changed since, and the plan takes the SQL mijhar holds.
pub(super) fn assign(
    mut planned: Vec<&mut PlannedQuestion>,
    held: &HashMap<FolderPath, Vec<HeldQuestion>>,
) {
    let mut taken = HashSet::new();
    for question in &mut planned {
        let content = &question.content;
        let found = held.get(&question.folder).into_iter().flatten().find(|h| {
            !taken.contains(&h.id)
                && h.title == content.title
                && Some(h.project_id) == content.project_id
                && h.sql == content.sql_query
        });
        if let Some(found) = found {
            taken.insert(found.id);
            question.id = found.id;
        }
    }
    let mut titled: HashMap<(FolderPath, String), usize> = HashMap::new();
    for question in &planned {
        let key = (question.folder.clone(), question.content.title.clone());
        *titled.entry(key).or_default() += 1;
    }
    for question in planned {
        let key = (question.folder.clone(), question.content.title.clone());
        if question.id > 0 || titled.get(&key) != Some(&1) {
            continue;
        }
        let in_folder = held.get(&question.folder).into_iter().flatten();
        let mut same = in_folder.filter(|h| h.title == question.content.title);
        let (Some(only), None) = (same.next(), same.next()) else {
            continue;
        };
        if Some(only.project_id) == question.content.project_id && taken.insert(only.id) {
            question.id = only.id;
            question.content.sql_query.clone_from(&only.sql);
        }
    }
}

#[cfg(test)]
mod tests {
    use bi_store::models::ChartType;
    use bi_store::repos::widgets::WidgetInput;

    use super::*;

    fn planned(id: i64, title: &str, sql: &str) -> PlannedQuestion {
        PlannedQuestion {
            card_id: id,
            folder: vec!["Sales".to_owned()],
            content: WidgetInput {
                title: title.to_owned(),
                chart_type: ChartType::Table,
                sql_query: sql.to_owned(),
                project_id: Some(1),
                ..WidgetInput::placing(0, None, 0, 1, 1)
            },
            filters: Vec::new(),
            id,
        }
    }

    fn held(rows: &[(i64, &str, &str)]) -> HashMap<FolderPath, Vec<HeldQuestion>> {
        let rows = rows.iter().map(|&(id, title, sql)| HeldQuestion {
            id,
            title: title.to_owned(),
            project_id: 1,
            sql: sql.to_owned(),
        });
        HashMap::from([(vec!["Sales".to_owned()], rows.collect())])
    }

    fn run(mut questions: Vec<PlannedQuestion>, held: &[(i64, &str, &str)]) -> Vec<(i64, String)> {
        assign(questions.iter_mut().collect(), &self::held(held));
        let ids = questions.into_iter();
        ids.map(|q| (q.id, q.content.sql_query)).collect()
    }

    fn pairs(expected: &[(i64, &str)]) -> Vec<(i64, String)> {
        let rows = expected.iter();
        rows.map(|&(id, sql)| (id, sql.to_owned())).collect()
    }

    #[test]
    fn the_same_sql_matches_before_a_title_alone() {
        let questions = vec![planned(-1, "a", "SELECT 1"), planned(-2, "b", "SELECT 2")];
        let got = run(questions, &[(7, "b", "SELECT 2"), (8, "a", "SELECT 10")]);
        // `a` was edited in mijhar, and stands alone there and in Metabase.
        assert_eq!(got, pairs(&[(8, "SELECT 10"), (7, "SELECT 2")]));
    }

    #[test]
    fn a_title_two_questions_share_matches_by_sql_alone() {
        let questions = vec![planned(-1, "a", "SELECT 1"), planned(-2, "a", "SELECT 2")];
        let got = run(questions, &[(7, "a", "SELECT 2")]);
        assert_eq!(got, pairs(&[(-1, "SELECT 1"), (7, "SELECT 2")]));
        // Two of one title in mijhar: an edited one is not guessed at.
        let got = run(
            vec![planned(-1, "a", "SELECT 3")],
            &[(7, "a", "SELECT 1"), (8, "a", "SELECT 2")],
        );
        assert_eq!(got, pairs(&[(-1, "SELECT 3")]));
    }

    #[test]
    fn each_question_mijhar_has_stands_for_one() {
        let questions = vec![planned(-1, "a", "SELECT 1"), planned(-2, "a", "SELECT 1")];
        let got = run(questions, &[(7, "a", "SELECT 1")]);
        assert_eq!(got, pairs(&[(7, "SELECT 1"), (-2, "SELECT 1")]));
    }

    #[test]
    fn another_database_is_another_question() {
        let mut other = planned(-1, "a", "SELECT 1");
        other.content.project_id = Some(2);
        let got = run(vec![other], &[(7, "a", "SELECT 1")]);
        assert_eq!(got, pairs(&[(-1, "SELECT 1")]));
    }
}
