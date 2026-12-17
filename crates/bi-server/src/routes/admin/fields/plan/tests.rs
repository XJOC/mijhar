use super::super::model::{RoleState, TableInput};
use super::*;
use bi_store::{
    models::Project,
    repos::permissions::selection::{SelectedColumn, SelectedTable},
};

fn snapshot(state: State) -> Snapshot {
    let project = Project {
        id: 5,
        kind: "mysql".into(),
        is_active: true,
        db_name: "sample".into(),
        name: "Demo".into(),
        slug: "demo".into(),
        env_url_key: None,
        db_host: None,
        db_port: None,
        db_user: None,
        db_password_enc: None,
        max_connections: 1,
        max_rows: 100,
        max_bytes: 4096,
        query_timeout_ms: 500,
        created_at: Default::default(),
    };
    let roles = [2, 1]
        .into_iter()
        .map(|id| RoleState {
            id,
            name: format!("Role {id}"),
            users: 0,
            grant: Grant {
                role_id: id,
                mode: if id == 1 { Mode::All } else { Mode::None },
                builder_only: (id == 1).then_some(true),
                tables: vec![],
            },
        })
        .collect();
    Snapshot {
        project,
        state,
        revision: 7,
        write_revision: 9,
        source_revision: if state == State::Legacy { 0 } else { 2 },
        roles,
    }
}

fn catalog() -> Catalog {
    Catalog {
        fingerprint: [1; 32],
        tables: vec![SelectedTable {
            name: "Orders".into(),
            columns: ["مدينة", "amount"]
                .into_iter()
                .map(|name| SelectedColumn {
                    name: name.into(),
                    column_type: "varchar(20)".into(),
                })
                .collect(),
        }],
    }
}

fn decision(role_id: i64, mode: Mode) -> Decision {
    Decision {
        role_id,
        mode,
        builder_only: (mode != Mode::None).then_some(true),
        tables: (mode == Mode::Selected).then(|| {
            vec![TableInput {
                name: "Orders".into(),
                columns: vec!["amount".into(), "مدينة".into()],
            }]
        }),
    }
}

fn draft() -> Draft {
    Draft {
        revision: 7,
        roles: vec![decision(2, Mode::None), decision(1, Mode::Selected)],
    }
}

#[test]
fn activation_only_retains_or_reduces_access() {
    let run = |d: &Draft| build(snapshot(State::Legacy), d, &catalog());
    let mut d = draft();
    let plan = run(&d).unwrap();
    assert_eq!(plan.after[0].role_id, 1);
    assert_eq!(plan.after[0].tables, catalog().tables);
    d.roles[0] = decision(2, Mode::Selected);
    assert!(run(&d).is_err());
    d.roles[0] = decision(2, Mode::All);
    assert!(run(&d).is_err());
    d.roles[0] = decision(2, Mode::None);
    d.roles[1] = decision(1, Mode::All);
    assert!(run(&d).is_ok());
    d.roles[1].builder_only = Some(false);
    assert!(run(&d).is_err());
    let mut before = snapshot(State::Legacy);
    before.roles[1].grant.builder_only = Some(false);
    assert!(build(before, &d, &catalog()).is_ok());
    d.roles[1] = decision(1, Mode::None);
    assert!(run(&d).is_ok());
}

#[test]
fn exact_role_coverage_and_explicit_reapproval() {
    for state in [State::Legacy, State::Suspended, State::Protected] {
        let run = |d: &Draft| build(snapshot(state), d, &catalog());
        let mut d = draft();
        assert!(run(&d).is_ok());
        d.roles[0] = decision(1, Mode::None);
        assert!(run(&d).is_err());
        d.roles[0] = decision(3, Mode::None);
        assert!(run(&d).is_err());
        d.roles.remove(0);
        assert_eq!(run(&d).is_ok(), state == State::Protected);
        d.roles.clear();
        assert!(run(&d).is_err());
    }
}

#[test]
fn later_grant_preserves_omitted_selection_even_if_catalog_changed() {
    let mut before = snapshot(State::Protected);
    let tables = catalog().tables;
    before.roles[1].grant.mode = Mode::Selected;
    before.roles[1].grant.tables = tables.clone();
    let mut d = Draft {
        revision: 7,
        roles: vec![decision(2, Mode::All)],
    };
    d.roles[0].builder_only = Some(false);
    let mut fresh = catalog();
    fresh.tables.clear();
    let plan = build(before, &d, &fresh).unwrap();
    assert_eq!(plan.after[0].tables, tables);
    assert_eq!(plan.after[1].builder_only, Some(false));
}

#[test]
fn malformed_decisions_are_not_coerced() {
    let run = |d: &Draft| build(snapshot(State::Protected), d, &catalog());
    let mut d = draft();
    d.roles[0].builder_only = Some(true);
    assert!(run(&d).is_err());
    d.roles[0] = decision(2, Mode::All);
    d.roles[0].builder_only = None;
    assert!(run(&d).is_err());
    d.roles[0] = decision(2, Mode::None);
    for level in [None, Some(false)] {
        d.roles[1].builder_only = level;
        assert!(run(&d).is_err());
    }
    d.roles[1].builder_only = Some(true);
    d.roles[1].mode = Mode::All;
    assert!(run(&d).is_err());
    d.roles[1].mode = Mode::Selected;
    d.roles[1].tables = None;
    assert!(run(&d).is_err());
    d.roles[1].tables = Some(vec![]);
    assert!(run(&d).is_err());
}

#[test]
fn exact_names_nonempty_and_unambiguous() {
    let run = |d: &Draft, c: &Catalog| build(snapshot(State::Protected), d, c);
    for names in [vec![], vec!["Amount"], vec!["*"], vec!["amount", "amount"]] {
        let mut d = draft();
        d.roles[1].tables.as_mut().unwrap()[0].columns =
            names.into_iter().map(String::from).collect();
        assert!(run(&d, &catalog()).is_err());
    }
    let mut d = draft();
    let tables = d.roles[1].tables.as_mut().unwrap();
    tables.push(tables[0].clone());
    assert!(run(&d, &catalog()).is_err());
    let mut c = catalog();
    c.tables[0].name = "orders".into();
    assert!(run(&draft(), &c).is_err());
    let mut c = catalog();
    c.tables[0].columns[0].name = "amount".into();
    assert!(run(&draft(), &c).is_err());
}

#[test]
fn identifier_and_encoded_type_limits() {
    let mut d = draft();
    let mut c = catalog();
    for length in [64, 65] {
        let name = "م".repeat(length);
        d.roles[1].tables.as_mut().unwrap()[0].name = name.clone();
        c.tables[0].name = name;
        assert_eq!(
            build(snapshot(State::Protected), &d, &c).is_ok(),
            length == 64
        );
    }
    let mut c = catalog();
    for kind in [String::new(), "int\n".into(), "x".repeat(65536)] {
        c.tables[0].columns[0].column_type = kind;
        assert!(build(snapshot(State::Protected), &draft(), &c).is_err());
    }
}

#[test]
fn stale_or_unavailable_source() {
    let mut d = draft();
    d.revision -= 1;
    assert!(matches!(
        build(snapshot(State::Protected), &d, &catalog()),
        Err(AppError::Conflict)
    ));
    let mut s = snapshot(State::Legacy);
    s.project.kind = "sqlite".into();
    assert!(matches!(
        build(s, &draft(), &catalog()),
        Err(AppError::Engine(EngineError::SourceKindUnsupported))
    ));
    let mut s = snapshot(State::Protected);
    s.project.is_active = false;
    assert!(matches!(
        build(s, &draft(), &catalog()),
        Err(AppError::ProjectInactive)
    ));
}

#[test]
fn stable_role_order_and_review_binding() {
    let stamp = |s, d: &Draft, c: &Catalog| build(s, d, c).unwrap().fingerprint;
    let before = || snapshot(State::Protected);
    let mut d = draft();
    let expected = stamp(before(), &d, &catalog());
    d.roles.reverse();
    let mut s = before();
    s.roles.reverse();
    assert_eq!(expected, stamp(s, &d, &catalog()));
    let mut s = before();
    s.write_revision += 1;
    assert_ne!(expected, stamp(s, &d, &catalog()));
    let mut s = before();
    s.roles[1].grant.builder_only = Some(false);
    assert_ne!(expected, stamp(s, &d, &catalog()));
    let mut c = catalog();
    c.fingerprint[0] += 1;
    assert_ne!(expected, stamp(before(), &d, &c));
    let mut c = catalog();
    c.tables[0].columns[0].column_type = "text".into();
    assert_ne!(expected, stamp(before(), &d, &c));
    d.roles.pop();
    assert_ne!(expected, stamp(before(), &d, &catalog()));
}

#[test]
fn per_role_limits_include_all_tables() {
    for (count, width, allowed) in [(64, 8, true), (65, 1, false), (3, 171, false)] {
        let mut c = catalog();
        c.tables = (0..count)
            .map(|i| SelectedTable {
                name: format!("t{i}"),
                columns: (0..width)
                    .map(|j| SelectedColumn {
                        name: format!("c{j}"),
                        column_type: "int".into(),
                    })
                    .collect(),
            })
            .collect();
        let mut d = draft();
        d.roles[1].tables = Some(
            c.tables
                .iter()
                .rev()
                .map(|t| TableInput {
                    name: t.name.clone(),
                    columns: t.columns.iter().map(|col| col.name.clone()).collect(),
                })
                .collect(),
        );
        let result = build(snapshot(State::Suspended), &d, &c);
        assert_eq!(result.is_ok(), allowed);
        if let Ok(plan) = result {
            assert_eq!(plan.after[0].tables, c.tables);
        }
    }
}

#[test]
fn reapproval_requires_all_roles_and_a_fresh_selection() {
    let mut s = snapshot(State::Suspended);
    s.roles[1].grant.mode = Mode::Selected;
    s.roles[1].grant.tables = catalog().tables;
    let mut c = catalog();
    c.tables[0].columns.pop();
    assert!(build(s, &draft(), &c).is_err());
    let mut d = draft();
    d.roles[1] = decision(1, Mode::All);
    d.roles.remove(0);
    assert!(build(snapshot(State::Suspended), &d, &catalog()).is_err());
}

#[test]
fn ambiguous_snapshot_or_catalog_is_rejected() {
    let mut s = snapshot(State::Protected);
    s.roles[0].id = 1;
    s.roles[0].grant.role_id = 1;
    assert!(build(s, &draft(), &catalog()).is_err());
    let mut c = catalog();
    c.tables.push(c.tables[0].clone());
    assert!(build(snapshot(State::Protected), &draft(), &c).is_err());
}
