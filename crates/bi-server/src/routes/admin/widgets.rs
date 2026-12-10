//! `/admin/widgets`. The list is `GET /dashboards/:id`. A widget stays on the
//! dashboard it was created on. Its SQL is stored as written; `server-query`
//! checks it when it runs.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::StoreError;
use bi_store::builder::BuilderDef;
use bi_store::json_fields::{Click, VisualConfig};
use bi_store::models::{ChartType, Widget};
use bi_store::repos::projects;
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::widget_rules::{HEIGHTS, WIDTHS, content_fits, visual_config_fits};
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::admin::tabs as tabs_route;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct WidgetBody {
    id: i64,
    dashboard_id: i64,
    /// `null` on a dashboard without tabs.
    tab_id: Option<i64>,
    title: String,
    chart_type: ChartType,
    /// Admins only. The field is left out, not `null`, for everyone else.
    #[serde(skip_serializing_if = "Option::is_none")]
    sql_query: Option<String>,
    /// The text of a text or heading card, for everyone who opens the
    /// dashboard; `null` for every other type.
    body: Option<String>,
    visual_config: VisualConfig,
    /// Admins only, like `sql_query`: left out for everyone else. The inner
    /// `None` is a card without a rows source, written as `null`.
    #[serde(skip_serializing_if = "Option::is_none")]
    rows_sql: Option<Option<String>>,
    /// Whether a click on a mark can open rows: a rows source exists and the
    /// card's click setting is not `off`. Everyone who opens the board gets
    /// it, so the browser decides what is clickable without the SQL.
    rows: bool,
    position: i64,
    width: i64,
    height: i64,
    /// The card's cell on the four columns, both `null` until its tab is
    /// arranged.
    col: Option<i64>,
    row: Option<i64>,
    /// The database the widget reads from; `null` for a text or heading
    /// card, which reads none.
    project_id: Option<i64>,
    /// Admins only: the definition, or `null` for a SQL card. The field is
    /// left out, not `null`, for everyone else.
    #[serde(skip_serializing_if = "Option::is_none")]
    builder: Option<Option<BuilderDef>>,
    /// Admins only, on cards that run a query: how many alerts the card has.
    #[serde(skip_serializing_if = "Option::is_none")]
    alerts: Option<CardAlerts>,
}

/// What the dashboard shows beside a card that has alerts.
#[derive(Debug, Clone, Copy, Default, Serialize)]
pub struct CardAlerts {
    count: i64,
    met: i64,
    failed: i64,
}

impl From<bi_store::repos::alerts::CardAlerts> for CardAlerts {
    fn from(found: bi_store::repos::alerts::CardAlerts) -> Self {
        Self {
            count: found.count,
            met: found.met,
            failed: found.failed,
        }
    }
}

impl WidgetBody {
    /// `for_admin` is true for admins only: the SQL and the builder definition
    /// are theirs.
    pub fn new(widget: Widget, for_admin: bool) -> Self {
        Self {
            id: widget.id,
            dashboard_id: widget.dashboard_id,
            tab_id: widget.tab_id,
            title: widget.title,
            chart_type: widget.chart_type,
            sql_query: for_admin.then_some(widget.sql_query),
            body: widget.body,
            rows: widget.rows_sql.is_some() && widget.visual_config.click != Some(Click::Off),
            rows_sql: for_admin.then_some(widget.rows_sql),
            visual_config: widget.visual_config,
            position: widget.position,
            width: widget.width,
            height: widget.height,
            col: widget.place.map(|place| place.col),
            row: widget.place.map(|place| place.row),
            project_id: widget.project_id,
            builder: for_admin.then_some(widget.builder),
            alerts: None,
        }
    }

    /// Fills the alert counts of a card that runs a query; `found` is the
    /// dashboard's counts, and a card with none has zeros.
    pub fn with_alerts(mut self, found: &[bi_store::repos::alerts::CardAlerts]) -> Self {
        if !self.chart_type.is_text() {
            let own = found.iter().find(|c| c.widget_id == self.id);
            self.alerts = Some(own.map_or_else(CardAlerts::default, |c| (*c).into()));
        }
        self
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewWidget {
    dashboard_id: i64,
    title: String,
    chart_type: ChartType,
    sql_query: String,
    visual_config: VisualConfig,
    position: i64,
    width: i64,
    height: i64,
    #[serde(default)]
    project_id: Option<i64>,
    #[serde(default)]
    tab_id: Option<i64>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    rows_sql: Option<String>,
    /// Missing or `null` means a card written as SQL.
    #[serde(default)]
    builder: Option<BuilderDef>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WidgetUpdate {
    title: String,
    chart_type: ChartType,
    sql_query: String,
    visual_config: VisualConfig,
    position: i64,
    width: i64,
    height: i64,
    /// The database a query card reads; missing or `null` for a text card.
    #[serde(default)]
    project_id: Option<i64>,
    /// Missing or `null` means no tab, which only a dashboard without tabs allows.
    #[serde(default)]
    tab_id: Option<i64>,
    #[serde(default)]
    body: Option<String>,
    /// Missing or `null` means no rows source.
    #[serde(default)]
    rows_sql: Option<String>,
    /// Missing or `null` detaches the card from the builder.
    #[serde(default)]
    builder: Option<BuilderDef>,
}

impl WidgetUpdate {
    fn validate(self) -> Result<WidgetInput, AppError> {
        let input = WidgetInput {
            title: self.title,
            chart_type: self.chart_type,
            sql_query: self.sql_query,
            visual_config: self.visual_config,
            position: self.position,
            width: self.width,
            height: self.height,
            project_id: self.project_id,
            tab_id: self.tab_id,
            body: self.body,
            rows_sql: self.rows_sql,
            builder: self.builder,
        };
        require(
            WIDTHS.contains(&input.width)
                && HEIGHTS.contains(&input.height)
                && visual_config_fits(input.chart_type, &input.visual_config)
                && content_fits(&input),
        )?;
        Ok(input)
    }
}

/// A project that does not exist is a bad value in the body, not a missing
/// entity: the store alone would answer `not_found`, like a missing
/// dashboard or widget. Shared by the widget and dashboard routes.
pub(super) async fn project_must_exist(state: &AppState, project_id: i64) -> Result<(), AppError> {
    match projects::get(&state.pool, project_id).await {
        Ok(_) => Ok(()),
        Err(StoreError::NotFound) => Err(AppError::InvalidInput),
        Err(other) => Err(other.into()),
    }
}

/// The saved widget as the routes answer it.
async fn saved(state: &AppState, id: i64) -> Result<Json<WidgetBody>, AppError> {
    let found = widgets::get_with_builder(&state.pool, id).await?;
    Ok(Json(WidgetBody::new(found.widget, true)))
}

pub async fn create(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<NewWidget>,
) -> Result<(StatusCode, Json<WidgetBody>), AppError> {
    let fields = WidgetUpdate {
        title: body.title,
        chart_type: body.chart_type,
        sql_query: body.sql_query,
        visual_config: body.visual_config,
        position: body.position,
        width: body.width,
        height: body.height,
        project_id: body.project_id,
        tab_id: body.tab_id,
        body: body.body,
        rows_sql: body.rows_sql,
        builder: body.builder,
    };
    let input = fields.validate()?;
    if let Some(project_id) = input.project_id {
        project_must_exist(&state, project_id).await?;
    }
    let widget = widgets::create(&state.pool, body.dashboard_id, &input)
        .await
        .map_err(tabs_route::refused)?;
    Ok((StatusCode::CREATED, saved(&state, widget.id).await?))
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<WidgetUpdate>,
) -> Result<Json<WidgetBody>, AppError> {
    let input = body.validate()?;
    // A missing widget is `not_found` before its project is looked at, as it
    // was when the widget's dashboard was read first.
    widgets::get(&state.pool, id).await?;
    if let Some(project_id) = input.project_id {
        project_must_exist(&state, project_id).await?;
    }
    let widget = widgets::update(&state.pool, id, &input)
        .await
        .map_err(tabs_route::refused)?;
    state.cache.forget_widget(id);
    saved(&state, widget.id).await
}

pub async fn delete(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    widgets::delete(&state.pool, id).await?;
    state.cache.forget_widget(id);
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use bi_store::repos::widgets;
    use serde_json::{Value, json};

    use crate::test_support::{self, call, fixtures, signed_in};

    const URI: &str = "/api/v1/admin/widgets";

    /// The one database each test creates first, which its cards read.
    const DATABASE: i64 = 1;

    fn body(dashboard_id: i64) -> Value {
        json!({
            "dashboard_id": dashboard_id, "title": "Total", "chart_type": "bar",
            "sql_query": "SELECT 1", "visual_config": { "x": "day", "y": ["total"], "money": ["total"] },
            "position": 0, "width": 2, "height": 3, "project_id": DATABASE
        })
    }

    #[tokio::test]
    async fn create_update_and_delete_a_widget() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, "Main", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        let sent = call(&state, Method::POST, URI, &cookie, Some(body(dashboard.id)))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let id = sent.body["id"].as_i64().unwrap();
        let mut expected = body(dashboard.id);
        expected["id"] = json!(id);
        expected["project_id"] = json!(DATABASE);
        expected["tab_id"] = Value::Null;
        expected["body"] = Value::Null;
        expected["rows_sql"] = Value::Null;
        expected["rows"] = json!(false);
        expected["builder"] = Value::Null;
        expected["col"] = Value::Null;
        expected["row"] = Value::Null;
        assert_eq!(sent.body, expected);

        let mut update = body(dashboard.id);
        update.as_object_mut().unwrap().remove("dashboard_id");
        update["chart_type"] = json!("kpi");
        update["width"] = json!(4);
        update["height"] = json!(1);
        let uri = format!("{URI}/{id}");
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(update))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(
            (
                &sent.body["chart_type"],
                &sent.body["width"],
                &sent.body["height"]
            ),
            (&json!("kpi"), &json!(4), &json!(1))
        );

        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn bad_widget_input_is_invalid() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let cases = [
            ("chart_type", json!("donut")),
            ("width", json!(0)),
            ("width", json!(5)),
            ("title", json!(" ")),
            ("sql_query", json!("")),
            (
                "visual_config",
                json!({ "x": null, "y": [], "color": "red" }),
            ),
            (
                "visual_config",
                json!({ "x": "day", "y": ["total"], "money": [" "] }),
            ),
            (
                "visual_config",
                json!({ "x": "day", "y": ["total"], "money": ["total", "total"] }),
            ),
            ("extra", json!(true)),
        ];
        for (key, value) in cases {
            let mut body = body(1);
            body[key] = value;
            let sent = call(&state, Method::POST, URI, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{key}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{key}");
        }
    }

    #[tokio::test]
    async fn height_outside_one_to_three_or_missing_is_invalid() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, "Main", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        let widget = fixtures::widget(&state.pool, dashboard.id, project.id, "Total", 0).await;
        let mut fields = body(dashboard.id);
        fields.as_object_mut().unwrap().remove("dashboard_id");
        let put_uri = format!("{URI}/{}", widget.id);
        for (method, uri, valid) in [
            (Method::POST, URI, body(dashboard.id)),
            (Method::PUT, put_uri.as_str(), fields),
        ] {
            let mut missing = valid.clone();
            missing.as_object_mut().unwrap().remove("height");
            let mut bad = vec![missing];
            for height in [0, 4] {
                let mut outside = valid.clone();
                outside["height"] = json!(height);
                bad.push(outside);
            }
            for sent_body in bad {
                let sent = call(
                    &state,
                    method.clone(),
                    uri,
                    &cookie,
                    Some(sent_body.clone()),
                )
                .await
                .unwrap();
                assert_eq!(
                    sent.status,
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "{method} {sent_body}"
                );
                assert_eq!(
                    sent.body,
                    json!({ "code": "invalid_input" }),
                    "{method} {sent_body}"
                );
            }
        }
        let stored = widgets::list(&state.pool, dashboard.id).await.unwrap();
        assert_eq!(stored.len(), 1);
        assert_eq!(stored[0].height, widget.height);
    }

    #[tokio::test]
    async fn widget_on_a_missing_dashboard_is_not_found() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        fixtures::project(&state.pool, "sales", true).await;
        let sent = call(&state, Method::POST, URI, &cookie, Some(body(999)))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn missing_widget_is_not_found_before_its_project_is_checked() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let mut fields = body(999);
        fields["project_id"] = json!(999);
        fields.as_object_mut().unwrap().remove("dashboard_id");
        let sent = call(
            &state,
            Method::PUT,
            &format!("{URI}/999"),
            &cookie,
            Some(fields),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }
}
