//! The names an admin gives a project's tables and columns: written one
//! table at a time, read for the whole project, and held to their limits.

mod common;

use bi_store::StoreError;
use bi_store::repos::schema_labels::{self, ColumnLabel, LabelsError, TableLabels};
use sqlx::SqlitePool;

fn column(name: &str, label: &str) -> ColumnLabel {
    ColumnLabel {
        name: name.to_owned(),
        label: label.to_owned(),
    }
}

async fn save(
    pool: &SqlitePool,
    project_id: i64,
    table: &str,
    label: Option<&str>,
    columns: &[ColumnLabel],
) -> Result<TableLabels, LabelsError> {
    schema_labels::replace_table(pool, project_id, table, label, columns).await
}

fn refused<T: std::fmt::Debug>(result: Result<T, LabelsError>) -> bool {
    matches!(result, Err(LabelsError::Refused(_)))
}

#[tokio::test]
async fn a_project_with_no_names_lists_none() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    assert!(
        schema_labels::list(&pool, project.id)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn a_table_is_written_and_listed_by_name_with_its_columns_by_name() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let saved = save(
        &pool,
        project.id,
        "orders",
        Some("الطلبات"),
        &[
            column("total", "المجموع"),
            column("created_at", "تاريخ الإنشاء"),
        ],
    )
    .await
    .unwrap();
    // The answer is what a list returns for the table.
    save(
        &pool,
        project.id,
        "customers",
        None,
        &[column("id", "الرقم")],
    )
    .await
    .unwrap();

    let all = schema_labels::list(&pool, project.id).await.unwrap();
    let names: Vec<&str> = all.iter().map(|table| table.name.as_str()).collect();
    assert_eq!(names, ["customers", "orders"]);
    assert_eq!(all[1], saved);
    assert_eq!(saved.label.as_deref(), Some("الطلبات"));
    let columns: Vec<&str> = saved.columns.iter().map(|c| c.name.as_str()).collect();
    assert_eq!(columns, ["created_at", "total"]);
    // Columns only: the table itself has no name.
    assert_eq!(all[0].label, None);
    assert_eq!(all[0].columns, [column("id", "الرقم")]);
}

#[tokio::test]
async fn saving_a_table_replaces_its_names_and_leaves_the_others() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let other = common::project(&pool, "hr").await.unwrap();
    save(
        &pool,
        project.id,
        "orders",
        Some("A"),
        &[column("a", "A1"), column("b", "B1")],
    )
    .await
    .unwrap();
    save(&pool, project.id, "items", Some("I"), &[])
        .await
        .unwrap();
    save(
        &pool,
        other.id,
        "orders",
        Some("Other"),
        &[column("a", "X")],
    )
    .await
    .unwrap();

    let again = save(&pool, project.id, "orders", None, &[column("b", "B2")])
        .await
        .unwrap();
    assert_eq!(again.label, None);
    assert_eq!(again.columns, [column("b", "B2")]);
    let all = schema_labels::list(&pool, project.id).await.unwrap();
    assert_eq!(all.len(), 2);
    assert_eq!(all[1].name, "orders");
    assert_eq!(all[1].columns, [column("b", "B2")]);
    assert_eq!(all[0].label.as_deref(), Some("I"));
    let theirs = schema_labels::list(&pool, other.id).await.unwrap();
    assert_eq!(theirs[0].label.as_deref(), Some("Other"));
}

#[tokio::test]
async fn no_label_and_no_columns_deletes_the_table_names() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    save(&pool, project.id, "orders", Some("A"), &[column("a", "A1")])
        .await
        .unwrap();
    let gone = save(&pool, project.id, "orders", None, &[]).await.unwrap();
    assert_eq!(
        (gone.name.as_str(), gone.label, gone.columns),
        ("orders", None, vec![])
    );
    assert!(
        schema_labels::list(&pool, project.id)
            .await
            .unwrap()
            .is_empty()
    );
    // Deleting what is not there is fine.
    save(&pool, project.id, "nothing", None, &[]).await.unwrap();
}

#[tokio::test]
async fn a_label_is_stored_without_the_spaces_around_it() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let saved = save(
        &pool,
        project.id,
        "orders",
        Some("  Orders\t "),
        &[column("a", " A ")],
    )
    .await
    .unwrap();
    assert_eq!(saved.label.as_deref(), Some("Orders"));
    assert_eq!(saved.columns, [column("a", "A")]);
}

#[tokio::test]
async fn a_project_that_does_not_exist_is_not_found() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    for (label, columns) in [(Some("A"), vec![]), (None, vec![])] {
        let result = save(&pool, 99, "orders", label, &columns).await;
        assert!(matches!(
            result,
            Err(LabelsError::Store(StoreError::NotFound))
        ));
    }
}

#[tokio::test]
async fn the_lengths_and_the_shape_of_every_name_are_held() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let id = common::project(&pool, "sales").await.unwrap().id;
    let long = |n: usize| "م".repeat(n);

    // The edges that pass.
    save(
        &pool,
        id,
        &long(64),
        Some(&long(60)),
        &[column(&long(64), &long(60))],
    )
    .await
    .unwrap();

    assert!(refused(save(&pool, id, "", Some("A"), &[]).await));
    assert!(refused(save(&pool, id, &long(65), Some("A"), &[]).await));
    for label in ["", "   ", "\t", "a\nb", "a\rb", "a\n", &long(61)] {
        assert!(
            refused(save(&pool, id, "t", Some(label), &[]).await),
            "{label:?}"
        );
        assert!(
            refused(save(&pool, id, "t", None, &[column("c", label)]).await),
            "{label:?}"
        );
    }
    assert!(refused(
        save(&pool, id, "t", None, &[column("", "A")]).await
    ));
    assert!(refused(
        save(&pool, id, "t", None, &[column(&long(65), "A")]).await
    ));
    let twice = [column("a", "A"), column("a", "B")];
    assert!(refused(save(&pool, id, "t", None, &twice).await));
    // Nothing from the refused saves was written.
    assert_eq!(schema_labels::list(&pool, id).await.unwrap().len(), 1);
}

#[tokio::test]
async fn a_table_takes_a_thousand_columns_and_not_one_more() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let id = common::project(&pool, "sales").await.unwrap().id;
    let many =
        |n: usize| -> Vec<ColumnLabel> { (0..n).map(|i| column(&format!("c{i}"), "x")).collect() };
    save(&pool, id, "t", Some("T"), &many(1000)).await.unwrap();
    assert!(refused(save(&pool, id, "t", Some("T"), &many(1001)).await));
    assert_eq!(
        schema_labels::list(&pool, id).await.unwrap()[0]
            .columns
            .len(),
        1000
    );
}

/// 20999 names of one table, so one more name makes 21000.
async fn nearly_full(pool: &SqlitePool, project_id: i64) -> Result<(), sqlx::Error> {
    sqlx::query(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20999) \
         INSERT INTO schema_labels (project_id, table_name, column_name, label) \
         SELECT ?, 'bulk', 'c' || i, 'x' FROM n",
    )
    .bind(project_id)
    .execute(pool)
    .await?;
    Ok(())
}

#[tokio::test]
async fn a_project_holds_twenty_one_thousand_names_and_not_one_more() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let id = common::project(&pool, "sales").await.unwrap().id;
    nearly_full(&pool, id).await.unwrap();

    save(&pool, id, "orders", Some("Orders"), &[])
        .await
        .unwrap();
    let over = save(&pool, id, "items", Some("Items"), &[]).await;
    assert!(refused(over));
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM schema_labels WHERE project_id = ?")
        .bind(id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 21000);

    // Replacing a table counts what it had: the same size still fits.
    save(&pool, id, "orders", Some("Orders 2"), &[])
        .await
        .unwrap();
    // And a project that is full still lets a table shrink or go.
    save(&pool, id, "orders", None, &[]).await.unwrap();
    save(&pool, id, "items", Some("Items"), &[]).await.unwrap();
}

#[tokio::test]
async fn another_projects_names_do_not_count_toward_the_limit() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let full = common::project(&pool, "sales").await.unwrap().id;
    let empty = common::project(&pool, "hr").await.unwrap().id;
    nearly_full(&pool, full).await.unwrap();
    save(&pool, empty, "a", Some("A"), &[]).await.unwrap();
    save(&pool, empty, "b", Some("B"), &[]).await.unwrap();
    save(&pool, full, "a", Some("A"), &[]).await.unwrap();
}
