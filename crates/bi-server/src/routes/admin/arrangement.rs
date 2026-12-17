//! `PUT /admin/dashboards/:id/arrangement`: where the cards of one tab sit
//! and how big they are. The rules, and the one transaction, are
//! `bi_store::repos::arrangement`'s; this file reads the body and answers.
//! Arranging is a change to the dashboard: whoever builds in its folder may,
//! under the dashboard's own lock.
//!
//! No card is run and no cached result is dropped: a place changes no data.

use axum::extract::State;
use axum::http::StatusCode;
use bi_store::repos::arrangement::{self, Placement};
use serde::Deserialize;

use crate::error::AppError;
use crate::routes::admin::tabs as tabs_route;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, PathParams};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Arrangement {
    /// Missing or `null` for a dashboard without tabs.
    #[serde(default)]
    tab_id: Option<i64>,
    /// Every card of the tab, each once.
    widgets: Vec<Placement>,
}

pub async fn save(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(dashboard_id): PathParams<i64>,
    JsonBody(body): JsonBody<Arrangement>,
) -> Result<StatusCode, AppError> {
    user.dashboard(&state.pool, dashboard_id).await?;
    user.require_editable(&state.pool, dashboard_id).await?;
    arrangement::save_at(
        &state.pool,
        dashboard_id,
        body.tab_id,
        &body.widgets,
        user.revision(),
    )
    .await
    .map_err(tabs_route::refused)?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use bi_store::repos::tabs;
    use serde_json::{Value, json};

    use crate::test_support::{self, call, fixtures, signed_in};

    struct Board {
        cookie: String,
        database: i64,
        dashboard: i64,
        a: i64,
        b: i64,
    }

    /// A board without tabs holding cards "a" and "b", 2×2 each, not arranged.
    async fn board(state: &crate::state::AppState) -> Board {
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let database = fixtures::project(&state.pool, "sales", true).await.id;
        let folder = fixtures::folder(&state.pool, "Main", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue")
            .await
            .id;
        let a = fixtures::widget(&state.pool, dashboard, database, "a", 0).await;
        let b = fixtures::widget(&state.pool, dashboard, database, "b", 1).await;
        Board {
            cookie,
            database,
            dashboard,
            a: a.id,
            b: b.id,
        }
    }

    fn uri(dashboard: i64) -> String {
        format!("/api/v1/admin/dashboards/{dashboard}/arrangement")
    }

    fn at(id: i64, col: i64, row: i64, width: i64, height: i64) -> Value {
        json!({ "id": id, "col": col, "row": row, "width": width, "height": height })
    }

    /// (title, col, row, width, height) of the cards as the dashboard reads.
    async fn read(state: &crate::state::AppState, board: &Board) -> Vec<Value> {
        let uri = format!("/api/v1/dashboards/{}", board.dashboard);
        let sent = call(state, Method::GET, &uri, &board.cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        let widgets = sent.body["widgets"].as_array().unwrap();
        widgets
            .iter()
            .map(|w| json!([w["title"], w["col"], w["row"], w["width"], w["height"]]))
            .collect()
    }

    #[tokio::test]
    async fn a_saved_arrangement_reads_back_in_reading_order() {
        let (_dir, state) = test_support::state().await.unwrap();
        let board = board(&state).await;
        assert_eq!(
            read(&state, &board).await,
            [
                json!(["a", null, null, 2, 2]),
                json!(["b", null, null, 2, 2])
            ]
        );

        // A dashboard without tabs may leave `tab_id` out.
        for body in [
            json!({ "tab_id": null, "widgets": [at(board.a, 3, 2, 2, 1), at(board.b, 1, 1, 1, 3)] }),
            json!({ "widgets": [at(board.a, 3, 2, 2, 1), at(board.b, 1, 1, 1, 3)] }),
        ] {
            let sent = call(
                &state,
                Method::PUT,
                &uri(board.dashboard),
                &board.cookie,
                Some(body),
            )
            .await
            .unwrap();
            assert_eq!(sent.status, StatusCode::NO_CONTENT);
            assert_eq!(sent.body, Value::Null);
        }
        assert_eq!(
            read(&state, &board).await,
            [json!(["b", 1, 1, 1, 3]), json!(["a", 3, 2, 2, 1])]
        );
    }

    #[tokio::test]
    async fn each_broken_rule_has_its_answer_and_writes_nothing() {
        let (_dir, state) = test_support::state().await.unwrap();
        let board = board(&state).await;
        let before = read(&state, &board).await;
        let (a, b) = (at(board.a, 1, 1, 2, 1), at(board.b, 3, 1, 2, 1));
        let cases = [
            (json!({ "widgets": [a] }), StatusCode::CONFLICT, "conflict"),
            (
                json!({ "widgets": [a, b, at(999, 1, 2, 1, 1)] }),
                StatusCode::CONFLICT,
                "conflict",
            ),
            (
                json!({ "widgets": [a, at(board.b, 2, 1, 2, 1)] }),
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_input",
            ),
            (
                json!({ "widgets": [a, at(board.b, 24, 1, 2, 1)] }),
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_input",
            ),
            (
                json!({ "tab_id": 999, "widgets": [a, b] }),
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_input",
            ),
            (
                json!({ "widgets": [a, b], "version": 1 }),
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_input",
            ),
            (
                json!({ "widgets": [a, { "id": board.b, "col": 3, "row": 1 }] }),
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_input",
            ),
        ];
        for (body, status, code) in cases {
            let sent = call(
                &state,
                Method::PUT,
                &uri(board.dashboard),
                &board.cookie,
                Some(body.clone()),
            )
            .await
            .unwrap();
            assert_eq!(sent.status, status, "{body}");
            assert_eq!(sent.body, json!({ "code": code }), "{body}");
        }
        assert_eq!(read(&state, &board).await, before);

        let body = json!({ "widgets": [] });
        let sent = call(&state, Method::PUT, &uri(999), &board.cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn the_widget_routes_keep_an_arranged_tab_whole() {
        let (_dir, state) = test_support::state().await.unwrap();
        let board = board(&state).await;
        let tab = tabs::add(&state.pool, board.dashboard, "Second", Some("First"))
            .await
            .unwrap();
        let first = tabs::list(&state.pool, board.dashboard).await.unwrap()[0].id;
        assert_ne!(first, tab.id);
        let places = json!({
            "tab_id": first,
            "widgets": [at(board.a, 1, 1, 2, 2), at(board.b, 3, 1, 2, 2)]
        });
        let sent = call(
            &state,
            Method::PUT,
            &uri(board.dashboard),
            &board.cookie,
            Some(places),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);

        let mut card = json!({
            "title": "a", "chart_type": "table", "sql_query": "SELECT 1",
            "visual_config": { "x": null, "y": [] }, "position": 0, "width": 3, "height": 2,
            "project_id": board.database, "tab_id": first
        });
        let one = format!("/api/v1/admin/widgets/{}", board.a);
        let sent = call(&state, Method::PUT, &one, &board.cookie, Some(card.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));

        card["width"] = json!(1);
        let sent = call(&state, Method::PUT, &one, &board.cookie, Some(card.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(
            (&sent.body["col"], &sent.body["row"]),
            (&json!(1), &json!(1))
        );

        card["title"] = json!("new");
        card["dashboard_id"] = json!(board.dashboard);
        let sent = call(
            &state,
            Method::POST,
            "/api/v1/admin/widgets",
            &board.cookie,
            Some(card),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        assert_eq!(
            (&sent.body["col"], &sent.body["row"], &sent.body["position"]),
            (&json!(1), &json!(3), &json!(2))
        );
    }
}
