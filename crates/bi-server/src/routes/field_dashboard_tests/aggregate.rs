use super::*;
use crate::test_support::{roles, state_with_key};
use serde_json::Value;

#[tokio::test]
async fn protected_sales_board_computes_city_totals_only_for_full_access() {
    let key = crate::auth::new_session_id().unwrap();
    let (_dir, state) = state_with_key(&key).await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::live_project(pool, 5000).await.id;
    sqlx::query("UPDATE projects SET db_name = 'projection_race' WHERE id = ?")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Reports", 0).await.id;
    let (totals, phone) = sales_board(pool, folder, project).await;
    let full = roles::role(pool, "Full", &[(folder, true)], &[project]).await;
    let sales = roles::role(pool, "Sales", &[(folder, true)], &[project]).await;
    let (viewer, allowed) = roles::holder(pool, "full@example.test", full).await;
    let (_, limited) = roles::holder(pool, "sales@example.test", sales).await;
    let uri = format!("/api/v1/dashboards/{}?peek=1", totals.dashboard_id);
    let board = async |cookie: &str| {
        let sent = call(&state, Method::GET, &uri, cookie, None).await.unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["widgets"].as_array().unwrap().len(), 2);
    };
    board(&limited).await;
    protect(&state, &admin, project, full, sales).await;
    board(&allowed).await;
    let before = fixtures::query_logs(pool).await;
    run_totals(&state, &allowed, totals).await;
    let after = fixtures::query_logs(pool).await;
    assert_eq!(after.len(), before.len() + 1);
    let log = after.last().unwrap();
    assert_eq!(log.user_id, Some(viewer.id));
    assert_eq!(log.project_id, project);
    assert_eq!(log.widget_id, Some(totals.widget_id));
    assert_eq!((log.status.as_str(), log.row_count), ("ok", 2));

    for card in [totals, phone] {
        blocked_placement(&state, &limited, card).await;
    }
    assert_eq!(fixtures::query_logs(pool).await, after);
}

async fn sales_board(pool: &sqlx::SqlitePool, folder: i64, project: i64) -> (Owner, Owner) {
    let filter = fixtures::values_filter(
        "city",
        project,
        "SELECT DISTINCT city FROM projection_race.sales_orders",
    );
    let board = fixtures::dashboard_with_filters(pool, folder, vec![filter])
        .await
        .id;
    let totals = fixtures::rows_widget(
        pool,
        board,
        project,
        "SELECT city, CAST(SUM(amount) AS SIGNED) AS amount FROM projection_race.sales_orders \
         GROUP BY city ORDER BY MIN(id)",
        "SELECT city, amount, phone FROM projection_race.sales_orders",
    )
    .await;
    let phone = fixtures::widget(pool, board, project, "Phone", 1).await;
    let phone_id = phone.id;
    let input = WidgetInput {
        sql_query: "SELECT phone FROM projection_race.sales_orders".into(),
        ..fixtures::input_of(phone)
    };
    let phone = bi_store::repos::widgets::update(pool, phone_id, &input)
        .await
        .unwrap();
    let owner = |widget_id| Owner {
        project_id: project,
        dashboard_id: board,
        widget_id,
    };
    (owner(totals.id), owner(phone.id))
}

async fn protect(state: &AppState, admin: &str, project: i64, full: i64, sales: i64) {
    let uri = format!("/api/v1/admin/projects/{project}/fields");
    let request = async |method, path: &str, body| {
        let sent = call(state, method, path, admin, body).await.unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{path}");
        sent.body
    };
    let settings = request(Method::GET, &uri, None).await;
    assert_eq!(settings["state"], "legacy");
    let roles: Vec<Value> = settings["roles"]
        .as_array()
        .unwrap()
        .iter()
        .map(|role| {
            let id = role["id"].as_i64().unwrap();
            if id == full {
                json!({"role_id":id,"mode":"all","builder_only":false})
            } else if id == sales {
                json!({"role_id":id,"mode":"selected","builder_only":true,
                "tables":[{"name":"sales_orders","columns":["city","amount"]}]})
            } else {
                json!({"role_id":id,"mode":"none"})
            }
        })
        .collect();
    let mut draft = json!({"revision":settings["revision"],"roles":roles});
    let preview = request(Method::POST, &format!("{uri}/preview"), Some(draft.clone())).await;
    draft["review"] = preview["review"].clone();
    draft["confirm_losses"] = json!(true);
    request(Method::PUT, &uri, Some(draft)).await;
    let saved = request(Method::GET, &format!("{uri}?role_id={sales}"), None).await;
    assert_eq!(saved["state"], "protected");
    let selected = saved["roles"]
        .as_array()
        .unwrap()
        .iter()
        .find(|role| role["id"] == sales)
        .unwrap();
    assert_eq!(selected["mode"], "selected");
    assert_eq!(
        selected["tables"],
        json!([{"name":"sales_orders","columns":["city","amount"]}])
    );
}
