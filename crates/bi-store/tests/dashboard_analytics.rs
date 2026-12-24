mod common;

use std::time::Duration;

use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, FilterKind};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::trash::access_revision;
use serde_json::json;

fn dates() -> DashboardInput {
    let date = |name: &str| DashboardFilter {
        name: name.into(),
        label: name.into(),
        kind: FilterKind::Date,
        multiple: false,
        allowed_values: vec![],
        default_values: vec![],
        values_query: None,
        range_to: (name == "first").then(|| "last".into()),
        depends_on: None,
    };
    DashboardInput {
        title: "Daily".into(),
        description: String::new(),
        filters: vec![date("first"), date("last")],
    }
}

#[tokio::test]
async fn a_period_committed_while_the_edit_waits_keeps_its_pair() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let folder = common::folder(&pool, "Sales").await?.id;
    let project = common::project(&pool, "orders").await?.id;
    let saved = dashboards::create(&pool, folder, &dates()).await?;
    let card = common::card(&pool, saved.id, None, project).await?;
    let revision = access_revision(&pool).await?;
    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await?;
    let config = json!({
        "x":"day","y":["net"],"click":"off","kpi_mode":"series",
        "period":{"from":"first","to":"last","time_zone":"UTC","comparison":"previous",
                  "coverage_start":"2025-01-01","coverage_end":"2025-12-31"}
    });
    sqlx::query(
        "UPDATE questions_all SET visual_config_json = ?
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
    .bind(config.to_string())
    .bind(card)
    .execute(&mut *writer)
    .await?;
    let mut edit = dates();
    edit.filters.clear();
    let change = edit.update_on(&pool, &saved, folder, revision, |_| true);
    let mut pending = std::pin::pin!(change);
    assert!(
        tokio::time::timeout(Duration::from_millis(30), &mut pending)
            .await
            .is_err()
    );
    writer.commit().await?;
    assert_eq!(access_revision(&pool).await?, revision);
    assert!(pending.await?.is_none());
    let late = edit
        .update_on(&pool, &saved, folder, revision, |_| true)
        .await?;
    assert!(late.is_none());
    assert_eq!(dashboards::get(&pool, saved.id).await?, saved);
    let mut kept = dates();
    kept.filters[0].label = "Start date".into();
    let invalid = kept
        .update_on(&pool, &saved, folder, revision, |_| false)
        .await;
    assert!(matches!(invalid, Err(StoreError::InvalidInput)));
    assert_eq!(dashboards::get(&pool, saved.id).await?, saved);
    let accepted = kept
        .update_on(&pool, &saved, folder, revision, |_| true)
        .await?;
    assert!(accepted.is_some());
    Ok(())
}

#[tokio::test]
async fn a_reviewed_filter_edit_cannot_replace_a_newer_definition() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let folder = common::folder(&pool, "Sales").await?.id;
    let saved = dashboards::create(&pool, folder, &dates()).await?;
    let revision = access_revision(&pool).await?;
    // Keep the same timestamp, as two edits in one second would.
    let mut current = dates();
    current.filters[0].name = "from_today".into();
    sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
        .bind(serde_json::to_string(&current.filters)?)
        .bind(saved.id)
        .execute(&pool)
        .await?;
    assert_eq!(access_revision(&pool).await?, revision);
    let mut edit = dates();
    edit.title = "Replaced".into();
    let stale = edit
        .update_on(&pool, &saved, folder, revision, |_| true)
        .await;
    assert!(matches!(stale, Err(StoreError::Conflict)));
    let fresh = dashboards::get(&pool, saved.id).await?;
    assert_eq!(fresh.filters, current.filters);
    assert_eq!(fresh.title, saved.title);
    Ok(())
}
