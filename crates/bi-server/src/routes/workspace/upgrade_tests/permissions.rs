use super::{AppState, Duration, Method, TestResult, Utc, call, json, seen, sessions};
use crate::test_support::Sent;
use axum::http::StatusCode;

pub(super) async fn check(state: &AppState, limited: bool, pass: i32) -> TestResult<()> {
    let cookies = [1, 2, 3, 4, 5].map(|user| format!("mijhar_session=legacy-{user}"));
    if pass == 1 {
        let expires = Utc::now().naive_utc() + Duration::from_secs(3600);
        for user in 1..=5 {
            let id = crate::auth::stored_id(&format!("legacy-{user}"));
            sessions::create(&state.pool, &id, user, expires).await?;
        }
    }
    let [admin, reader, analyst, source, disabled] = &cookies;
    trees(state, reader, analyst, source, limited).await?;
    for (cookie, build) in [(reader, false), (analyst, true), (admin, true)] {
        let sent = board(state, cookie, 4).await?;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["can_build"], build);
        let card = &sent.body["widgets"][0];
        assert_eq!(card["id"], 4);
        assert_eq!(card.get("sql_query").is_some(), build);
        let result = run(state, cookie, 4).await?;
        assert_eq!(result.status, StatusCode::OK);
        assert_eq!(result.body["columns"], json!(["amount"]));
        assert_eq!(result.body["rows"], json!([[50], [70]]));
    }
    for id in [1, 3] {
        assert_eq!(run(state, admin, id).await?.status, StatusCode::OK);
        for cookie in [reader, analyst, source] {
            denied(state, cookie, id, StatusCode::FORBIDDEN).await?;
        }
    }
    denied(state, source, 4, StatusCode::FORBIDDEN).await?;
    denied(state, disabled, 4, StatusCode::UNAUTHORIZED).await?;

    if pass == 2 {
        sqlx::query("UPDATE projects SET is_active=0 WHERE id=1")
            .execute(&state.pool)
            .await?;
        for cookie in [reader, analyst, admin] {
            let result = run(state, cookie, 4).await?;
            assert_eq!(result.status, StatusCode::CONFLICT);
            assert_eq!(result.body, json!({"code":"project_inactive"}));
        }
    }
    Ok(())
}

async fn trees(
    state: &AppState,
    reader: &str,
    analyst: &str,
    source: &str,
    limited: bool,
) -> TestResult<()> {
    let uri = "/api/v1/workspace/tree";
    for (cookie, build) in [(reader, false), (analyst, true)] {
        let sent = call(state, Method::GET, uri, cookie, None).await?;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(
            seen(&sent.body["projects"]),
            json!([[
                "Retail",
                true,
                false,
                [],
                [[
                    "Sales",
                    false,
                    build,
                    [],
                    [["Daily", false, build, ["Revenue"], []]]
                ]]
            ]])
        );
        let databases = sent.body["databases"].as_array().unwrap();
        assert_eq!(databases.len(), usize::from(build));
        if build {
            assert_eq!(databases[0]["id"], 1);
            assert!(databases[0].get("builder_only").is_none());
        }
    }
    let sent = call(state, Method::GET, uri, source, None).await?;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["projects"], json!([]));
    let database = &sent.body["databases"][0];
    assert_eq!(database["id"], 1);
    assert!(database.get("field_scope").is_none());
    assert_eq!(
        database.get("builder_only").and_then(|v| v.as_bool()),
        limited.then_some(true)
    );
    Ok(())
}

async fn denied(state: &AppState, cookie: &str, id: i64, status: StatusCode) -> TestResult<()> {
    for sent in [
        board(state, cookie, id).await?,
        run(state, cookie, id).await?,
    ] {
        assert_eq!(sent.status, status);
        let code = if status == StatusCode::FORBIDDEN {
            "forbidden"
        } else {
            "unauthenticated"
        };
        assert_eq!(sent.body, json!({"code":code}));
    }
    Ok(())
}

async fn board(state: &AppState, cookie: &str, id: i64) -> TestResult<Sent> {
    call(
        state,
        Method::GET,
        &format!("/api/v1/dashboards/{id}?peek=1"),
        cookie,
        None,
    )
    .await
}

async fn run(state: &AppState, cookie: &str, id: i64) -> TestResult<Sent> {
    call(
        state,
        Method::POST,
        &format!("/api/v1/widgets/{id}/run"),
        cookie,
        Some(json!({"filters":{}})),
    )
    .await
}
