//! The names the team gave tables and columns in Metabase. Metabase shows a
//! `display_name` for each; when it is only the raw name spelled out (the
//! default) it says nothing, and when it differs, someone wrote it. Those
//! become the project's names (`schema_labels`), never replacing one the
//! project already has.

use std::collections::{BTreeMap, HashMap};

use bi_store::repos::schema_labels::{self, ColumnLabel, TableLabels};

use crate::classify::Targets;
use crate::mbql::{Catalog, FieldInfo, TableInfo};

/// A label is 1 to 60 characters; a longer one is cut at the sixtieth.
const LABEL_CHARS: usize = 60;
/// A table or column name is 1 to 64 characters in the project's index.
const NAME_CHARS: usize = 64;
/// A table takes this many column names.
const MAX_COLUMNS: usize = 1000;

/// The names a project's tables already have, by project.
pub(crate) type Held = HashMap<i64, Vec<TableLabels>>;

/// What the import writes for one project: each table whose names change,
/// with all its names, the ones it had included.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ProjectLabels {
    pub(crate) project_id: i64,
    pub(crate) tables: Vec<TableLabels>,
}

/// The names to write, and counts for the report.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Labels {
    pub(crate) projects: Vec<ProjectLabels>,
    /// Tables and columns of the mapped databases the export names.
    pub(crate) examined: usize,
    /// Names that will be written.
    pub(crate) moved: usize,
    /// Of those, the ones cut to 60 characters.
    pub(crate) truncated: usize,
    /// Names someone wrote in Metabase where the project already has one.
    pub(crate) kept: usize,
    /// Names the project's index cannot hold: too long, or past a limit.
    pub(crate) left_out: usize,
}

/// A table being filled in: what it had, and what it gains.
struct Draft {
    table: TableLabels,
    changed: bool,
}

pub(crate) fn plan(catalog: &Catalog, targets: &Targets, held: &Held) -> Labels {
    let mut planner = Planner {
        held,
        drafts: BTreeMap::new(),
        totals: held
            .iter()
            .map(|(project, tables)| (*project, count(tables)))
            .collect(),
        out: Labels::default(),
    };
    for (table_id, table) in catalog.tables() {
        let Some(target) = table.database.and_then(|db| targets.get(&db)) else {
            continue;
        };
        planner.table(target.project_id, table);
        for column in catalog.columns_of(table_id) {
            planner.column(target.project_id, &table.name, column);
        }
    }
    planner.finish()
}

struct Planner<'h> {
    held: &'h Held,
    drafts: BTreeMap<(i64, String), Draft>,
    /// The names each project holds now, with the ones planned.
    totals: HashMap<i64, usize>,
    out: Labels,
}

impl Planner<'_> {
    /// The table's draft: what the project has for it, or nothing.
    fn draft(&mut self, project: i64, table: &str) -> &mut Draft {
        let held = self.held;
        self.drafts
            .entry((project, table.to_owned()))
            .or_insert_with(|| Draft {
                table: held
                    .get(&project)
                    .and_then(|tables| tables.iter().find(|t| t.name == table))
                    .cloned()
                    .unwrap_or_else(|| TableLabels {
                        name: table.to_owned(),
                        label: None,
                        columns: Vec::new(),
                    }),
                changed: false,
            })
    }

    /// Whether the project's index takes one more name.
    fn room(&self, project: i64) -> bool {
        self.totals.get(&project).copied().unwrap_or(0) < project_cap()
    }

    fn table(&mut self, project: i64, table: &TableInfo) {
        self.out.examined += 1;
        let Candidate::Label { text, cut } = candidate(&table.name, table.display_name.as_deref())
        else {
            return;
        };
        let (has, fits) = (
            self.draft(project, &table.name).table.label.is_some(),
            fits(&table.name) && self.room(project),
        );
        if has {
            self.out.kept += 1;
        } else if !fits {
            self.out.left_out += 1;
        } else {
            let draft = self.draft(project, &table.name);
            draft.table.label = Some(text);
            draft.changed = true;
            self.added(project, cut);
        }
    }

    fn column(&mut self, project: i64, table: &str, column: &FieldInfo) {
        self.out.examined += 1;
        let Candidate::Label { text, cut } =
            candidate(&column.name, column.display_name.as_deref())
        else {
            return;
        };
        let room = self.room(project);
        let draft = self.draft(project, table);
        if draft.table.columns.iter().any(|c| c.name == column.name) {
            self.out.kept += 1;
        } else if !fits(&column.name)
            || !fits(table)
            || draft.table.columns.len() >= MAX_COLUMNS
            || !room
        {
            self.out.left_out += 1;
        } else {
            draft.table.columns.push(ColumnLabel {
                name: column.name.clone(),
                label: text,
            });
            draft.changed = true;
            self.added(project, cut);
        }
    }

    fn added(&mut self, project: i64, cut: bool) {
        *self.totals.entry(project).or_default() += 1;
        self.out.moved += 1;
        self.out.truncated += usize::from(cut);
    }

    /// The tables that gained a name, by project.
    fn finish(self) -> Labels {
        let mut by_project: BTreeMap<i64, Vec<TableLabels>> = BTreeMap::new();
        for ((project, _), draft) in self.drafts {
            if draft.changed {
                by_project.entry(project).or_default().push(draft.table);
            }
        }
        let mut out = self.out;
        out.projects = by_project
            .into_iter()
            .map(|(project_id, tables)| ProjectLabels { project_id, tables })
            .collect();
        out
    }
}

/// How many names a project holds at most, as the store counts them.
fn project_cap() -> usize {
    usize::try_from(schema_labels::MAX_PER_PROJECT).unwrap_or(usize::MAX)
}

fn count(tables: &[TableLabels]) -> usize {
    tables
        .iter()
        .map(|t| usize::from(t.label.is_some()) + t.columns.len())
        .sum()
}

fn fits(name: &str) -> bool {
    (1..=NAME_CHARS).contains(&name.chars().count())
}

enum Candidate {
    /// Metabase's own spelling of the name, or nothing.
    Same,
    Label {
        text: String,
        cut: bool,
    },
}

/// The name only when it says more than the raw name does: letters and
/// digits alone, in lower case, are what it is compared by.
fn candidate(name: &str, display: Option<&str>) -> Candidate {
    let Some(display) = display else {
        return Candidate::Same;
    };
    let one_line: String = display
        .chars()
        .map(|c| if c == '\n' || c == '\r' { ' ' } else { c })
        .collect();
    let shown = one_line.trim();
    if shown.is_empty() || bare(shown) == bare(name) {
        return Candidate::Same;
    }
    let cut = shown.chars().count() > LABEL_CHARS;
    let text: String = shown.chars().take(LABEL_CHARS).collect();
    Candidate::Label {
        text: text.trim_end().to_owned(),
        cut,
    }
}

fn bare(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::classify::Target;

    fn targets() -> Targets {
        let shop = Target {
            project_id: 7,
            slug: "shop".to_owned(),
            db_name: "shop".to_owned(),
        };
        HashMap::from([(2, shop)])
    }

    fn catalog(display: [&str; 4]) -> Catalog {
        let [table, column, other_table, other_column] = display;
        let field = |id, name: &str, display: &str, table_id| {
            json!({"id": id, "name": name, "base_type": "type/Text", "table_id": table_id,
                   "display_name": display})
        };
        Catalog::from_json(
            json!([
                field(1, "created_at", column, 10),
                field(2, "id", "ID", 10),
                field(3, "x", other_column, 11)
            ]),
            json!([{"id": 10, "name": "orders", "db_id": 2, "display_name": table},
                   {"id": 11, "name": "elsewhere", "db_id": 9, "display_name": other_table}]),
        )
    }

    type Written = (String, Option<String>, Vec<(String, String)>);

    fn written(labels: &Labels) -> Vec<Written> {
        labels.projects[0]
            .tables
            .iter()
            .map(|t| {
                let columns = t.columns.iter().map(|c| (c.name.clone(), c.label.clone()));
                (t.name.clone(), t.label.clone(), columns.collect())
            })
            .collect()
    }

    #[test]
    fn a_name_that_only_spells_the_raw_name_out_is_not_moved() {
        let same = catalog(["Orders", "Created At", "Elsewhere", "X"]);
        let labels = plan(&same, &targets(), &Held::new());
        assert!(labels.projects.is_empty());
        // Two tables are in the export, one in a database nobody mapped.
        assert_eq!((labels.examined, labels.moved), (3, 0));
    }

    #[test]
    fn a_name_the_team_wrote_is_moved_to_the_project_of_its_database() {
        let wrote = catalog(["الطلبات", "تاريخ الإنشاء", "Other", "Other X"]);
        let labels = plan(&wrote, &targets(), &Held::new());
        assert_eq!(labels.projects[0].project_id, 7);
        assert_eq!(
            written(&labels),
            [(
                "orders".to_owned(),
                Some("الطلبات".to_owned()),
                vec![("created_at".to_owned(), "تاريخ الإنشاء".to_owned())]
            )]
        );
        assert_eq!((labels.moved, labels.truncated, labels.kept), (2, 0, 0));
        assert_eq!(labels.examined, 3);
    }

    #[test]
    fn a_name_the_project_already_has_is_kept_and_the_rest_is_added() {
        let wrote = catalog(["الطلبات", "تاريخ الإنشاء", "-", "-"]);
        let held = Held::from([(
            7,
            vec![TableLabels {
                name: "orders".to_owned(),
                label: Some("Mine".to_owned()),
                columns: vec![ColumnLabel {
                    name: "id".to_owned(),
                    label: "Key".to_owned(),
                }],
            }],
        )]);
        let labels = plan(&wrote, &targets(), &held);
        assert_eq!(
            written(&labels),
            [(
                "orders".to_owned(),
                Some("Mine".to_owned()),
                vec![
                    ("id".to_owned(), "Key".to_owned()),
                    ("created_at".to_owned(), "تاريخ الإنشاء".to_owned())
                ]
            )]
        );
        assert_eq!((labels.moved, labels.kept), (1, 1));
    }

    #[test]
    fn a_name_over_sixty_characters_is_cut_and_counted() {
        let long = "ا".repeat(70);
        let wrote = catalog([&long, "Created At", "-", "-"]);
        let labels = plan(&wrote, &targets(), &Held::new());
        let label = labels.projects[0].tables[0].label.clone().unwrap();
        assert_eq!(label.chars().count(), 60);
        assert_eq!((labels.moved, labels.truncated), (1, 1));
    }

    #[test]
    fn a_name_the_index_cannot_hold_is_left_out_and_counted() {
        let long_name = "n".repeat(65);
        let catalog = Catalog::from_json(
            json!([{"id": 1, "name": long_name, "base_type": "type/Text", "table_id": 10,
                    "display_name": "Long"}]),
            json!([{"id": 10, "name": "orders", "db_id": 2, "display_name": "orders"}]),
        );
        let labels = plan(&catalog, &targets(), &Held::new());
        assert!(labels.projects.is_empty());
        assert_eq!((labels.moved, labels.left_out), (0, 1));
    }

    #[test]
    fn spaces_and_line_breaks_around_a_name_go_and_an_empty_name_is_nothing() {
        let wrote = catalog(["  Sales\norders ", "\n", "-", "-"]);
        let labels = plan(&wrote, &targets(), &Held::new());
        assert_eq!(
            labels.projects[0].tables[0].label.as_deref(),
            Some("Sales orders")
        );
        assert!(labels.projects[0].tables[0].columns.is_empty());
    }
}
