use crate::query::cache::Owner;
use crate::state::AppState;
use crate::test_support::{self, call, fixtures, signed_in};
use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::{folders, questions, trash, widgets::WidgetInput};
use serde_json::json;

#[tokio::test]
async fn protected_board_and_question_keep_independent_folders() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let library = fixtures::folder(pool, "Library", 0).await.id;
    let boards = fixtures::folder(pool, "Boards", 1).await.id;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    let filter = fixtures::values_filter("city", other, "SELECT 2");
    let board = fixtures::dashboard_with_filters(pool, boards, vec![filter])
        .await
        .id;
    let card = fixtures::widget(pool, board, main, "Shared", 0).await;
    questions::save_card(pool, card.id, library, &[])
        .await
        .unwrap();
    let q = questions::list(pool, &[library]).await.unwrap()[0].id;
    fixtures::grant_folder(pool, user.id, boards).await;
    fixtures::grant_database(pool, user.id, other).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let read = async |path: &str| {
        call(&state, Method::GET, path, &cookie, None)
            .await
            .unwrap()
    };
    let uri = format!("/api/v1/dashboards/{board}");
    for path in [&uri, &format!("{uri}?peek=1")] {
        let denied = read(path).await;
        assert_eq!(denied.status, StatusCode::FORBIDDEN);
        assert_eq!(denied.body, json!({"code":"forbidden"}));
    }
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'all', NULL)")
        .bind(fixtures::role_id(pool, &format!("own {}", user.id)).await)
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let page = read(&uri).await;
    assert_eq!(page.status, StatusCode::OK);
    assert_eq!(
        page.body["widgets"][0]["question"],
        json!({"id":q,"open":false})
    );
    assert_eq!(
        read(&format!("/api/v1/questions/{q}")).await.status,
        StatusCode::FORBIDDEN
    );
}

#[tokio::test]
async fn a_revision_change_before_the_body_prevents_delivery_and_visit() {
    use axum::http::header;
    use tower::ServiceExt;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Boards", 0).await.id;
    fixtures::grant_folder(pool, user.id, folder).await;
    let board = fixtures::dashboard(pool, folder, "Orders").await.id;
    let uri = format!("/api/v1/dashboards/{board}");
    let request = test_support::api_request(Method::GET, &uri, Some(&cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    assert!(
        axum::body::to_bytes(response.into_body(), 64 * 1024)
            .await
            .is_err()
    );
    assert!(
        bi_store::repos::recent_views::list(pool, user.id)
            .await
            .unwrap()
            .is_empty()
    );
}

async fn place(pool: &sqlx::SqlitePool, dashboard_id: i64, q: i64, project_id: i64) -> Owner {
    let input = WidgetInput::placing(q, None, 0, 2, 2);
    let widget = questions::add_to_dashboard(pool, dashboard_id, &input, &[])
        .await
        .unwrap();
    Owner {
        project_id,
        dashboard_id,
        widget_id: widget.id,
    }
}

async fn warm_totals(state: &AppState, owner: Owner) {
    let data =
        json!({"columns":["city","amount"],"rows":[["ألف",150],["باء",70]],"truncated":false});
    let output = bi_engine::limits::Output {
        chunks: vec![data.to_string().into_bytes()],
        rows: 2,
        truncated: false,
    };
    let (revision, key) = test_support::warm_widget(state, owner, Default::default(), output).await;
    assert!(
        state
            .cache
            .get_at(revision, owner.widget_id, &key)
            .is_some()
    );
}

async fn run_totals(state: &AppState, cookie: &str, owner: Owner) {
    let uri = format!("/api/v1/widgets/{}/run", owner.widget_id);
    let sent = call(
        state,
        Method::POST,
        &uri,
        cookie,
        Some(json!({"filters":{}})),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([["ألف", 150], ["باء", 70]]));
}

async fn blocked_placement(state: &AppState, cookie: &str, owner: Owner) {
    let board = format!("/api/v1/dashboards/{}", owner.dashboard_id);
    let widget = format!("/api/v1/widgets/{}", owner.widget_id);
    let drill = json!({"filters":{}, "by":{"column":"city","value":"ألف"}});
    let run = json!({"filters":{}});
    for (uri, body) in [
        (board.clone(), None),
        (format!("{board}?peek=1"), None),
        (format!("{board}/filters/city/values"), None),
        (format!("{board}/export.xlsx"), Some(run.clone())),
        (format!("{widget}/run"), Some(run.clone())),
        (format!("{widget}/export.csv"), Some(run.clone())),
        (format!("{widget}/export.xlsx"), Some(run)),
        (format!("{widget}/rows"), Some(drill.clone())),
        (format!("{widget}/rows.csv"), Some(drill)),
    ] {
        let method = if body.is_some() {
            Method::POST
        } else {
            Method::GET
        };
        let sent = call(state, method, &uri, cookie, body).await.unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{uri}");
        assert_eq!(sent.body, json!({"code":"forbidden"}), "{uri}");
    }
}

fn totals(folder_id: i64, project_id: i64) -> questions::QuestionInput {
    questions::QuestionInput {
        folder_id,
        project_id,
        title: "City totals".into(),
        chart_type: bi_store::models::ChartType::Table,
        sql_query: "SELECT 'ألف' AS city, 150 AS amount UNION ALL SELECT 'باء', 70".into(),
        rows_sql: Some("SELECT 'ألف' AS city, 150 AS amount".into()),
        builder: None,
        visual_config: Default::default(),
        filters: vec![],
    }
}

#[tokio::test]
async fn only_the_placement_with_the_second_filter_loses_its_definition_and_cached_total() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_, admin) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Boards", 0).await.id;
    fixtures::grant_folder(pool, user.id, folder).await;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    let q = questions::create(pool, &totals(folder, main))
        .await
        .unwrap()
        .id;
    let visible = fixtures::dashboard(pool, folder, "Visible").await.id;
    let filters = vec![
        fixtures::values_filter("city", main, "SELECT 'ألف'"),
        fixtures::values_filter("region", other, "SELECT 'Private region'"),
    ];
    let mixed = fixtures::dashboard_with_filters(pool, folder, filters)
        .await
        .id;
    let allowed = place(pool, visible, q, main).await;
    let blocked = place(pool, mixed, q, main).await;
    warm_totals(&state, blocked).await;
    run_totals(&state, &cookie, blocked).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let uri = format!("/api/v1/dashboards/{mixed}?peek=1");
    let definition = call(&state, Method::GET, &uri, &admin, None).await.unwrap();
    assert_eq!(definition.body["title"], "Filtered");
    assert_eq!(
        definition.body["widgets"][0]["sql_query"],
        totals(folder, main).sql_query
    );
    for restored in [false, true] {
        if restored {
            trash::trash_dashboard(pool, mixed).await.unwrap();
            trash::restore(pool, trash::Kind::Dashboard, mixed)
                .await
                .unwrap();
        }
        warm_totals(&state, blocked).await;
        blocked_placement(&state, &cookie, blocked).await;
        check_original(&state, &cookie, q, visible, folder).await;
        warm_totals(&state, allowed).await;
        run_totals(&state, &cookie, allowed).await;
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn moving_a_parent_then_changing_the_original_rechecks_both_placements() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let root = fixtures::folder(pool, "Library", 0).await.id;
    let private = fixtures::folder(pool, "Private", 1).await.id;
    let child = fixtures::subfolder(pool, root, "Sales", 0).await.id;
    fixtures::grant_folder(pool, user.id, root).await;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let q = questions::create(pool, &totals(root, main))
        .await
        .unwrap()
        .id;
    let a = fixtures::dashboard(pool, root, "First").await.id;
    let b = fixtures::dashboard(pool, child, "Second").await.id;
    let first = place(pool, a, q, main).await;
    let second = place(pool, b, q, main).await;
    let uri = format!("/api/v1/questions/{q}");
    let page = || call(&state, Method::GET, &uri, &cookie, None);
    for parent in [root, private, root] {
        folders::update(
            pool,
            child,
            &folders::FolderInput {
                parent_id: Some(parent),
                name: "Sales".into(),
                sort_order: 0,
            },
        )
        .await
        .unwrap();
        let sent = page().await.unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["hidden_dashboards"], i64::from(parent == private));
        warm_totals(&state, first).await;
        run_totals(&state, &cookie, first).await;
        warm_totals(&state, second).await;
        if parent == private {
            blocked_placement(&state, &cookie, second).await;
        } else {
            run_totals(&state, &cookie, second).await;
        }
    }
    questions::update(pool, q, &totals(root, other))
        .await
        .unwrap();
    let denied = page().await.unwrap();
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    assert_eq!(denied.body, json!({"code":"forbidden"}));
    for owner in [first, second] {
        blocked_placement(&state, &cookie, owner).await;
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
}

async fn check_original(state: &AppState, cookie: &str, q: i64, visible: i64, folder: i64) {
    let page = call(
        state,
        Method::GET,
        &format!("/api/v1/questions/{q}"),
        cookie,
        None,
    )
    .await
    .unwrap();
    assert_eq!(page.status, StatusCode::OK);
    assert_eq!(page.body["title"], "City totals");
    assert_eq!(
        page.body["dashboards"],
        json!([{"id":visible,"title":"Visible","folder_id":folder}])
    );
    assert!(!page.body.to_string().contains("Filtered"));
}

#[cfg(feature = "live-db")]
#[path = "field_dashboard_tests/aggregate.rs"]
mod aggregate;
