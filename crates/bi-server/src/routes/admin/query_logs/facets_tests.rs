//! The counts behind the filter menus of the log.

use serde_json::json;

use super::groups_tests::revenue_history;
use super::test_data::{Entry, world};

#[tokio::test]
async fn facets_count_each_value_under_the_other_filters() {
    let w = world().await;
    revenue_history(&w).await;
    let browse = Entry {
        source: "explorer",
        project: w.beta,
        user: Some(w.sara.id),
        ..w.run(10)
    };
    w.log(browse).await;
    let editor = Entry {
        source: "editor",
        user: Some(w.omar.id),
        status: "error",
        code: Some("query_failed"),
        ..w.run(20)
    };
    w.log(editor).await;
    sqlx::query("DELETE FROM users WHERE id = ?")
        .bind(w.omar.id)
        .execute(&w.state.pool)
        .await
        .unwrap();

    let facets = w.ok("/groups").await["facets"].clone();
    assert_eq!(
        facets["status"],
        json!({ "ok": 3, "error": 2, "timeout": 2, "blocked": 0, "truncated": 1 })
    );
    assert_eq!(
        facets["source"],
        json!({ "dashboard": 3, "explorer": 1, "editor": 1, "export": 1,
                "drill": 1, "public": 1, "schedule": 0, "alert": 0, "question": 0 })
    );
    // Omar is gone: his runs and the error without a user are "deleted";
    // the public run is nobody's and is in no row.
    assert_eq!(
        facets["user"],
        json!([
            { "id": w.sara.id, "name": "Test", "email": "sara@x.com", "runs": 3 },
            { "id": 0, "name": null, "email": null, "runs": 4 },
        ])
    );
    assert_eq!(
        facets["project"],
        json!([
            { "id": w.alpha, "name": "alpha", "runs": 7 },
            { "id": w.beta, "name": "beta", "runs": 1 },
        ])
    );

    let query = format!("/groups?status=error&project={}&user=0", w.alpha);
    let facets = w.ok(&query).await["facets"].clone();
    // Each list leaves its own filter out and keeps the others.
    assert_eq!(facets["status"]["timeout"], 2);
    assert_eq!(facets["status"]["error"], 2);
    assert_eq!(facets["source"]["editor"], 1);
    assert_eq!(facets["source"]["dashboard"], 1);
    assert_eq!(
        facets["project"],
        json!([{ "id": w.alpha, "name": "alpha", "runs": 2 }])
    );
    assert_eq!(
        facets["user"],
        json!([{ "id": 0, "name": null, "email": null, "runs": 2 }])
    );
}
