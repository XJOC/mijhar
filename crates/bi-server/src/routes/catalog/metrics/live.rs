//! The same placements must switch revisions together, never on preview.

mod fixture;

use axum::body::{Body, to_bytes};
use axum::http::{Method, StatusCode, header};
use bi_store::models::{Dashboard, Role};
use bi_store::repos::catalog::{Metric, Model};
use bi_store::repos::permissions;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::state::AppState;
use crate::test_support::{self, api_request, call, fixtures, signed_in};

const PREVIEW: &str = "catalog/metrics/preview";
const APPLY: &str = "catalog/metrics/apply";
const DECEMBER: (&str, &str) = ("2026-12-01", "2026-12-31");

#[tokio::test]
async fn net_sales_follow_one_reviewed_revision_and_independent_board_grants() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let admin = Session {
        state: &state,
        cookie,
    };
    let model = approve(&admin).await;
    let metric = publish(&admin, &model).await;
    let sales = fixture::board(pool, "Sales", 1).await;
    let branches = fixture::board(pool, "Branches", 2).await;
    let author = fixture::author(&state, &model, &sales, &branches).await;
    let all = place(&author, &model, &metric, &sales, None).await;
    let mut draft = json!(metric);
    draft["formula"]["discounts"] = json!(key(&model, "discount"));
    let partial = admin.post(PREVIEW, &draft).await;
    assert_eq!(partial["uses"].as_array().unwrap().len(), 1);
    assert_eq!(partial["uses"][0]["widget_id"], all);

    // Adding a use invalidates a review even when the first total is unchanged.
    let riyadh = place(&author, &model, &metric, &branches, Some("الرياض")).await;
    assert_ne!(all, riyadh);
    let cards = [all, riyadh];
    let stale = json!({"review_id":partial["review_id"], "draft":draft});
    admin.conflict(APPLY, stale).await;

    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, user.id, sales.folder_id).await;
    fixtures::grant_folder(pool, user.id, branches.folder_id).await;
    let grants = permissions::for_user(pool, user.id).await.unwrap();
    assert!(grants.databases.is_empty() && grants.build_folders.is_empty());
    let reader = Session {
        state: &state,
        cookie,
    };
    check_access(&reader, &author, &model, &sales, all).await;
    admin.december(cards, ["19000", "11200"]).await;
    reader.december(cards, ["19000", "11200"]).await;

    review_discount(&admin, &reader, &draft, cards).await;
    reader.december(cards, ["18000", "10600"]).await;
    check_periods(&reader, cards).await;
    withdraw(&admin, &reader, user.id, branches.folder_id, &model, cards).await;
}

async fn approve(admin: &Session<'_>) -> Model {
    let draft = fixture::model_draft(&admin.state.pool).await;
    let review = admin.post("catalog/models/preview", &draft).await;
    assert_eq!(review["affected"], json!([]));
    let sample = &review["sample"];
    assert_eq!(sample["truncated"], false);
    assert_eq!(sample["rows"].as_array().unwrap().len(), 5);
    let body = json!({"review_id":review["review_id"], "draft":draft});
    let saved = admin.post("catalog/models/apply", &body).await;
    let model: Model = serde_json::from_value(saved).unwrap();
    assert!(model.active);
    assert_eq!(model.revision, 1);
    model
}

fn key<'a>(model: &'a Model, column: &str) -> &'a str {
    let fields = &model.definition.fields;
    &fields.iter().find(|f| f.column == column).unwrap().key
}

async fn publish(admin: &Session<'_>, model: &Model) -> Metric {
    let draft = json!({
        "revision":0, "model_id":model.id, "name":"Net sales",
        "formula":{"unit":"riyal", "gross":key(model, "gross"), "returns":key(model, "refund")}
    });
    let review = admin.post(PREVIEW, &draft).await;
    assert_eq!(review["uses"], json!([]));
    let body = json!({"review_id":review["review_id"], "draft":draft});
    let metric: Metric = serde_json::from_value(admin.post(APPLY, &body).await).unwrap();
    assert_eq!(metric.revision, 1);
    assert_eq!(metric.model_id, model.id);
    assert_eq!(json!(metric.formula), draft["formula"]);
    metric
}

async fn place(
    author: &Session<'_>,
    model: &Model,
    metric: &Metric,
    board: &Dashboard,
    branch: Option<&str>,
) -> i64 {
    let mut bindings = json!({"date_field":key(model, "sale_day"), "from":"start", "to":"end"});
    if let Some(value) = branch {
        bindings["branch_field"] = json!(key(model, "branch"));
        bindings["branch_value"] = json!(value);
    }
    let body = json!({
        "metric_id":metric.id, "revision":metric.revision, "dashboard_id":board.id,
        "title":"Net sales", "bindings":bindings
    });
    let placed = author
        .request("catalog/place", Some(body), StatusCode::CREATED)
        .await;
    placed["widget_id"].as_i64().unwrap()
}

async fn check_access(
    reader: &Session<'_>,
    author: &Session<'_>,
    model: &Model,
    sales: &Dashboard,
    widget: i64,
) {
    let source = format!("questions/{}", model.question_id);
    let question = author.request(&source, None, StatusCode::OK).await;
    assert!(question["builder"].is_object());
    assert!(question.get("sql_query").is_none());
    let denied = reader.request(&source, None, StatusCode::FORBIDDEN).await;
    assert_eq!(denied, json!({"code":"forbidden"}));
    let list = format!(
        "catalog/metrics?model_id={}&folder_id={}",
        model.id, sales.folder_id
    );
    let hidden = reader.request(&list, None, StatusCode::NOT_FOUND).await;
    assert_eq!(hidden, json!({"code":"not_found"}));

    let path = format!("dashboards/{}?peek=1", sales.id);
    let page = reader.request(&path, None, StatusCode::OK).await;
    assert_eq!(page["can_build"], false);
    let card = &page["widgets"][0];
    assert_eq!(card["id"], widget);
    assert_eq!(card["shared_metric"], true);
    assert!(card["project_id"].is_null());
    for field in ["builder", "sql_query", "metric_id", "bindings", "formula"] {
        assert!(card.get(field).is_none(), "{field}");
    }
    let export = format!("widgets/{widget}/export.csv");
    let denied = reader
        .request(
            &export,
            Some(period(DECEMBER)),
            StatusCode::UNPROCESSABLE_ENTITY,
        )
        .await;
    assert_eq!(denied, json!({"code":"invalid_input"}));
}

async fn review_discount(
    admin: &Session<'_>,
    reader: &Session<'_>,
    draft: &Value,
    cards: [i64; 2],
) {
    let denied = reader
        .request(PREVIEW, Some(draft.clone()), StatusCode::FORBIDDEN)
        .await;
    assert_eq!(denied, json!({"code":"forbidden"}));
    let expected = json!([
        {"widget_id":cards[0], "dashboard":"Sales", "scope":"* · 2026-12-01 – 2026-12-31",
         "before":"19000", "after":"18000", "delta":"-1000"},
        {"widget_id":cards[1], "dashboard":"Branches", "scope":"الرياض · 2026-12-01 – 2026-12-31",
         "before":"11200", "after":"10600", "delta":"-600"}
    ]);
    let review = admin.post(PREVIEW, draft).await;
    assert_eq!(review["uses"], expected);
    reader.december(cards, ["19000", "11200"]).await;
    let discard = json!({"review_id":review["review_id"]});
    admin
        .request("catalog/discard", Some(discard), StatusCode::NO_CONTENT)
        .await;
    let cancelled = json!({"review_id":review["review_id"], "draft":draft});
    admin.conflict(APPLY, cancelled).await;
    admin.december(cards, ["19000", "11200"]).await;

    let review = admin.post(PREVIEW, draft).await;
    assert_eq!(review["uses"], expected);
    let body = json!({"review_id":review["review_id"], "draft":draft});
    let denied = reader
        .request(APPLY, Some(body.clone()), StatusCode::FORBIDDEN)
        .await;
    assert_eq!(denied, json!({"code":"forbidden"}));
    let pending = reader.pending(cards[0]).await;
    let updated: Metric = serde_json::from_value(admin.post(APPLY, &body).await).unwrap();
    assert_eq!(draft["id"], updated.id);
    assert_eq!(draft["model_id"], updated.model_id);
    assert_eq!(updated.revision, 2);
    assert_eq!(json!(updated.formula), draft["formula"]);
    assert!(to_bytes(pending, 64 * 1024).await.is_err());
    admin.conflict(APPLY, body).await;
}

async fn check_periods(reader: &Session<'_>, cards: [i64; 2]) {
    for widget in cards {
        let path = format!("widgets/{widget}/run");
        let november = period(("2026-11-01", "2026-11-30"));
        assert_eq!(reader.post(&path, &november).await, result(json!([])));
        let zero = period(("2027-01-02", "2027-01-02"));
        assert_eq!(reader.post(&path, &zero).await, result(json!([["0"]])));
        // One missing discount invalidates the whole range, even with a complete row.
        reader
            .conflict(&path, period(("2027-01-01", "2027-01-02")))
            .await;
    }
    reader.december(cards, ["18000", "10600"]).await;
}

async fn withdraw(
    admin: &Session<'_>,
    reader: &Session<'_>,
    user: i64,
    branch_folder: i64,
    model: &Model,
    [all, riyadh]: [i64; 2],
) {
    let pool = &reader.state.pool;
    let pending = reader.pending(riyadh).await;
    fixtures::revoke_folder(pool, user, branch_folder).await;
    assert!(to_bytes(pending, 64 * 1024).await.is_err());
    let logs = fixtures::query_logs(pool).await;
    let last = logs.last().unwrap();
    assert_eq!(last.user_id, Some(user));
    assert_eq!(last.widget_id, Some(riyadh));
    assert_eq!(last.project_id, model.project_id);
    for action in ["run", "export.csv"] {
        let path = format!("widgets/{riyadh}/{action}");
        let denied = reader
            .request(&path, Some(period(DECEMBER)), StatusCode::FORBIDDEN)
            .await;
        assert_eq!(denied, json!({"code":"forbidden"}));
    }
    assert_eq!(fixtures::query_logs(pool).await, logs);
    reader.amount(all, "18000").await;
    admin.december([all, riyadh], ["18000", "10600"]).await;

    let pending = reader.pending(all).await;
    let stop = json!({"id":model.id, "revision":model.revision});
    admin
        .request("catalog/models/stop", Some(stop), StatusCode::NO_CONTENT)
        .await;
    assert!(to_bytes(pending, 64 * 1024).await.is_err());
    let logs = fixtures::query_logs(pool).await;
    for (session, widget) in [(admin, all), (admin, riyadh), (reader, all)] {
        let path = format!("widgets/{widget}/run");
        session.conflict(&path, period(DECEMBER)).await;
    }
    assert_eq!(fixtures::query_logs(pool).await, logs);
}

fn period((from, to): (&str, &str)) -> Value {
    json!({"filters":{"start":[from], "end":[to]}})
}

fn result(rows: Value) -> Value {
    json!({"columns":["net_sales"], "rows":rows, "truncated":false})
}

struct Session<'a> {
    state: &'a AppState,
    cookie: String,
}

impl Session<'_> {
    async fn request(&self, path: &str, body: Option<Value>, expected: StatusCode) -> Value {
        let uri = format!("/api/v1/{path}");
        let method = if body.is_some() {
            Method::POST
        } else {
            Method::GET
        };
        let sent = call(self.state, method, &uri, &self.cookie, body)
            .await
            .unwrap();
        assert_eq!(sent.status, expected, "{path} {:?}", sent.body.get("code"));
        sent.body
    }

    async fn post(&self, path: &str, body: &Value) -> Value {
        self.request(path, Some(body.clone()), StatusCode::OK).await
    }

    async fn conflict(&self, path: &str, body: Value) {
        let error = self.request(path, Some(body), StatusCode::CONFLICT).await;
        assert_eq!(error, json!({"code":"conflict"}));
    }

    async fn amount(&self, widget: i64, expected: &str) {
        let path = format!("widgets/{widget}/run");
        let answer = self.post(&path, &period(DECEMBER)).await;
        assert_eq!(answer, result(json!([[expected]])), "{path}");
    }

    async fn december(&self, widgets: [i64; 2], amounts: [&str; 2]) {
        for (widget, expected) in widgets.into_iter().zip(amounts) {
            self.amount(widget, expected).await;
        }
    }

    async fn pending(&self, widget: i64) -> Body {
        let uri = format!("/api/v1/widgets/{widget}/run");
        let request = api_request(
            Method::POST,
            &uri,
            Some(&self.cookie),
            Some(period(DECEMBER)),
        );
        let response = crate::routes::router(self.state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers()[header::CACHE_CONTROL],
            "private, no-store"
        );
        response.into_body()
    }
}
