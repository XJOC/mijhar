mod common;

use bi_store::StoreError;
use bi_store::repos::permissions::for_user_in;
use bi_store::repos::permissions::selection::{
    SelectedColumn, SelectedTable, selected_in, validate,
};
use common::TestResult;
use sqlx::{Executor, SqliteConnection};

const SETUP: &str = r#"
INSERT INTO projects (id, name, slug, env_url_key, db_name)
VALUES (1, 'Sales', 'sales', 'SALES_URL', 'sales');
INSERT INTO roles (id, name) VALUES (10, 'Readers'), (11, 'Authors');
INSERT INTO users (id, email) VALUES (1, 'a@example.test'), (2, 'b@example.test');
INSERT INTO user_roles (user_id, role_id) VALUES (1, 10), (2, 11);
INSERT INTO role_projects (role_id, project_id, builder_only) VALUES (10, 1, 1), (11, 1, 0);
INSERT INTO field_sources (project_id, source_revision) VALUES (1, 7);
INSERT INTO role_field_scopes VALUES (11, 1, 'all', NULL),
(10, 1, 'selected', '[{"name":"orders","columns":[{"name":"مدينة","column_type":"varchar(80)"},{"name":"a`b","column_type":"decimal(10,2) unsigned"}]}]');
"#;

async fn replace(conn: &mut SqliteConnection, json: &str) -> TestResult<()> {
    sqlx::query("UPDATE role_field_scopes SET selection_json = ? WHERE role_id = 10")
        .bind(json)
        .execute(conn)
        .await?;
    Ok(())
}

#[tokio::test]
async fn exact_snapshot_without_general_access() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut tx = pool.begin().await?;
    tx.execute(SETUP).await?;
    let selection = selected_in(&mut tx, 1, 1).await?.unwrap();
    assert_eq!((selection.project_id, selection.source_revision), (1, 7));
    assert_eq!(
        serde_json::to_string(&selection.tables)?,
        r#"[{"name":"orders","columns":[{"name":"مدينة","column_type":"varchar(80)"},{"name":"a`b","column_type":"decimal(10,2) unsigned"}]}]"#
    );
    assert!(for_user_in(&mut tx, 1).await?.databases.is_empty());
    for (user, project) in [(2, 1), (1, 2), (3, 1)] {
        assert!(selected_in(&mut tx, user, project).await?.is_none());
    }
    replace(
        &mut tx,
        r#"[{"name":"orders","columns":[{"name":"مدينة","column_type":"varchar(80)"}]}]"#,
    )
    .await?;
    let reduced = selected_in(&mut tx, 1, 1).await?.unwrap();
    assert_eq!(reduced.tables[0].columns, selection.tables[0].columns[..1]);
    Ok(())
}

#[tokio::test]
async fn requires_the_current_active_account_grant_and_ready_source() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    for change in [
        "UPDATE users SET is_active = 0 WHERE id = 1",
        "UPDATE projects SET is_active = 0",
        "UPDATE field_sources SET suspended = 1",
        "UPDATE user_roles SET role_id = 11 WHERE user_id = 1",
        "DELETE FROM role_field_scopes WHERE role_id = 10",
        "DELETE FROM role_projects WHERE role_id = 10",
        "PRAGMA ignore_check_constraints = ON; UPDATE field_sources SET source_revision = 0",
        "DROP TRIGGER sql_grant_update; UPDATE role_projects SET builder_only = 0 WHERE role_id = 10",
    ] {
        let mut tx = pool.begin().await?;
        assert!(selected_in(&mut tx, 1, 1).await?.is_some());
        tx.execute(change).await?;
        assert!(selected_in(&mut tx, 1, 1).await?.is_none(), "{change}");
        tx.rollback().await?;
    }
    Ok(())
}

#[tokio::test]
async fn damaged_selection_is_never_partially_accepted() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut tx = pool.begin().await?;
    tx.execute(SETUP).await?;
    tx.execute("PRAGMA ignore_check_constraints = ON").await?;
    for json in [
        "{",
        "[]",
        "null",
        r#"[{"name":"t","columns":[]}]"#,
        r#"[{"name":"t","columns":[{"name":"x"}]}]"#,
        r#"[{"name":"t","columns":[{"name":"x","column_type":"int","sql":1}]}]"#,
        r#"[{"name":"t","columns":[{"name":"x","column_type":"int"}],"all":true}]"#,
        r#"[{"name":"t","name":"z","columns":[{"name":"x","column_type":"int"}]}]"#,
        r#"[["t",[{"name":"x","column_type":"int"}]]]"#,
        r#"[{"name":"t","columns":[["x","int"]]}]"#,
        r#"[{"name":"t","columns":[{"name":"x","column_type":"int"},{"name":"x","column_type":"text"}]}]"#,
    ] {
        replace(&mut tx, json).await?;
        assert!(selected_in(&mut tx, 1, 1).await.is_err());
    }
    Ok(())
}

fn table(id: usize, count: usize) -> SelectedTable {
    SelectedTable {
        name: format!("t{id}"),
        columns: (0..count)
            .map(|i| SelectedColumn {
                name: format!("c{i}"),
                column_type: "int".into(),
            })
            .collect(),
    }
}

#[test]
fn rejects_duplicates_empty_names_wildcards_and_invalid_types() {
    assert!(validate(&[]).is_err());
    assert!(validate(&[table(0, 0)]).is_err());
    assert!(validate(&[table(0, 1), table(0, 2)]).is_err());
    for invalid in ["", " ", "*", "a\0b", "x\n"] {
        let mut t = table(0, 1);
        t.name = invalid.into();
        assert!(validate(&[t]).is_err());
        let mut t = table(0, 1);
        t.columns[0].name = invalid.into();
        assert!(validate(&[t]).is_err());
        let mut t = table(0, 1);
        t.columns[0].column_type = invalid.into();
        assert!(validate(&[t]).is_err());
    }
}

#[tokio::test]
async fn limits_apply_to_the_whole_selection_at_read_and_save() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut tx = pool.begin().await?;
    tx.execute(SETUP).await?;
    tx.execute("PRAGMA ignore_check_constraints = ON").await?;
    let mut full: Vec<_> = (0..64).map(|i| table(i, 8)).collect();
    let padding = 65536 - serde_json::to_vec(&full)?.len();
    full[0].columns[0]
        .column_type
        .push_str(&"a".repeat(padding));
    validate(&full)?;
    let json = serde_json::to_string(&full)?;
    assert_eq!(json.len(), 65536);
    replace(&mut tx, &json).await?;
    assert_eq!(selected_in(&mut tx, 1, 1).await?.unwrap().tables, full);
    replace(&mut tx, &format!("{json} ")).await?;
    assert!(selected_in(&mut tx, 1, 1).await.is_err());

    full[0].columns[0].column_type.push('b');
    for over in [
        full,
        (0..65).map(|i| table(i, 1)).collect(),
        vec![table(0, 512), table(1, 1)],
    ] {
        assert!(matches!(validate(&over), Err(StoreError::InvalidInput)));
        replace(&mut tx, &serde_json::to_string(&over)?).await?;
        assert!(selected_in(&mut tx, 1, 1).await.is_err());
    }
    Ok(())
}
