//! SQLite's plan for each read of the log: every one must find its rows
//! through an index of `013`, none by reading the whole log.

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{QueryBuilder, Row, Sqlite, SqlitePool};

use super::filter::{GroupKey, LogFilter, UserFilter};
use super::runs::{self, Cursor, Sort};
use super::{around, facets, groups};
use crate::models::{QuerySource, QueryStatus};

async fn pool() -> (tempfile::TempDir, SqlitePool) {
    let dir = tempfile::tempdir().unwrap();
    let pool = crate::db::open(&dir.path().join("app.db")).await.unwrap();
    (dir, pool)
}

/// The plan of the statement `push` writes.
async fn plan(pool: &SqlitePool, push: impl FnOnce(&mut QueryBuilder<Sqlite>)) -> Vec<String> {
    let mut query = QueryBuilder::new("EXPLAIN QUERY PLAN ");
    push(&mut query);
    let rows = query.build().fetch_all(pool).await.unwrap();
    rows.iter()
        .map(|row| row.get::<String, _>("detail"))
        .collect()
}

/// The lines of the plan that read the log, each of which must search it
/// through `index`.
fn assert_searches(plan: &[String], index: &str, what: &str) {
    let reads: Vec<_> = plan
        .iter()
        .filter(|line| line.starts_with("SEARCH l ") || line.starts_with("SCAN l"))
        .collect();
    assert!(!reads.is_empty(), "{what} reads the log nowhere: {plan:#?}");
    for line in reads {
        assert!(
            line.starts_with("SEARCH l USING ") && line.contains(index),
            "{what}: expected {index}, got {plan:#?}"
        );
    }
}

/// Every filter a route can build, with the index that must serve it.
fn cases() -> Vec<(&'static str, LogFilter, &'static str)> {
    let all = LogFilter::since(NaiveDateTime::default());
    let by = |group| LogFilter {
        group: Some(group),
        ..all.clone()
    };
    vec![
        ("the period", all.clone(), "idx_query_logs_created"),
        (
            "status and source",
            LogFilter {
                statuses: vec![QueryStatus::Error, QueryStatus::Timeout],
                sources: vec![QuerySource::Dashboard, QuerySource::Export],
                ..all.clone()
            },
            "idx_query_logs_created",
        ),
        (
            "a user",
            LogFilter {
                user: Some(UserFilter::Id(1)),
                ..all.clone()
            },
            "idx_query_logs_user",
        ),
        (
            "deleted users",
            LogFilter {
                user: Some(UserFilter::Deleted),
                ..all.clone()
            },
            "idx_query_logs_user",
        ),
        (
            "a database",
            LogFilter {
                project_id: Some(1),
                ..all.clone()
            },
            "idx_query_logs_project",
        ),
        ("a card", by(GroupKey::Card(1)), "idx_query_logs_widget"),
        (
            "table browsing",
            by(GroupKey::Own(QuerySource::Explorer, 1)),
            "idx_query_logs_project",
        ),
        (
            "saved questions",
            by(GroupKey::Own(QuerySource::Question, 1)),
            "idx_query_logs_project",
        ),
        (
            "deleted cards",
            by(GroupKey::Deleted(1)),
            "idx_query_logs_project",
        ),
    ]
}

#[tokio::test]
async fn a_page_and_its_count_search_an_index() {
    let (_dir, pool) = pool().await;
    let after = Cursor {
        duration_ms: 5,
        created_at: NaiveDateTime::default(),
        id: 9,
    };
    for (what, filter, index) in cases() {
        let counted = plan(&pool, |query| runs::push_count(query, &filter)).await;
        assert_searches(&counted, index, what);
        for sort in [Sort::Time, Sort::Duration] {
            for cursor in [None, Some(after)] {
                let page = plan(&pool, |query| {
                    runs::push_page(query, &filter, sort, cursor, 51);
                })
                .await;
                assert_searches(&page, index, what);
            }
        }
    }
}

type Push = fn(&mut QueryBuilder<Sqlite>, &LogFilter);

#[tokio::test]
async fn the_groups_search_an_index() {
    let (_dir, pool) = pool().await;
    let queries: [(&str, Push); 4] = [
        ("figures", groups::push_figures),
        ("strips", |query, filter| {
            groups::push_strips(query, filter, "[]")
        }),
        ("streaks", |query, filter| {
            groups::push_streaks(query, filter, "[]")
        }),
        ("tallies", |query, filter| {
            groups::push_tallies(query, filter, "[]")
        }),
    ];
    for (what, filter, index) in cases() {
        for (name, push) in queries {
            let planned = plan(&pool, |query| push(query, &filter)).await;
            assert_searches(&planned, index, &format!("{name} of {what}"));
        }
    }
}

#[tokio::test]
async fn the_counts_of_the_filters_search_an_index() {
    let (_dir, pool) = pool().await;
    for (what, filter, index) in cases() {
        // The count of a filter's own values leaves it out, and so its index.
        let without = |left_out: bool| match left_out {
            true => "idx_query_logs_created",
            false => index,
        };
        let queries: [(&str, Push, &str); 4] = [
            ("statuses", facets::push_statuses, index),
            ("sources", facets::push_sources, index),
            ("users", facets::push_users, without(filter.user.is_some())),
            (
                "databases",
                facets::push_databases,
                without(filter.project_id.is_some()),
            ),
        ];
        for (name, push, index) in queries {
            let planned = plan(&pool, |query| push(query, &filter)).await;
            assert_searches(&planned, index, &format!("{name} of {what}"));
        }
    }
}

#[tokio::test]
async fn the_strip_around_a_run_searches_an_index() {
    let (_dir, pool) = pool().await;
    let run = (NaiveDateTime::default(), 9);
    let cases = [
        (GroupKey::Card(1), "idx_query_logs_widget"),
        (
            GroupKey::Own(QuerySource::Editor, 1),
            "idx_query_logs_project",
        ),
        (GroupKey::Deleted(1), "idx_query_logs_project"),
    ];
    for (key, index) in cases {
        for side in [around::Side::Older, around::Side::Newer] {
            let planned = plan(&pool, |query| around::push_side(query, key, run, side)).await;
            assert_searches(&planned, index, &format!("{side:?} of {key}"));
        }
    }
}

/// A card's question and dashboard are views since the trash (`020`). Each is
/// merged into the read and searched by its key, never built whole.
#[tokio::test]
async fn the_card_joins_search_their_tables_by_key() {
    let (_dir, pool) = pool().await;
    for (what, filter, _) in cases() {
        let page = plan(&pool, |query| {
            runs::push_page(query, &filter, Sort::Time, None, 51);
        })
        .await;
        let groups = plan(&pool, |query| groups::push_figures(query, &filter)).await;
        for planned in [page, groups] {
            for table in ["questions_all", "dashboards_all"] {
                let search = format!("SEARCH {table} USING INTEGER PRIMARY KEY");
                assert!(
                    planned.iter().any(|line| line.starts_with(&search)),
                    "{what}: {planned:#?}"
                );
            }
            let built = [
                "MATERIALIZE q",
                "MATERIALIZE d",
                "CO-ROUTINE q",
                "CO-ROUTINE d",
            ];
            assert!(
                !planned
                    .iter()
                    .any(|line| built.iter().any(|view| line.starts_with(view))),
                "{what}: {planned:#?}"
            );
        }
    }
}
