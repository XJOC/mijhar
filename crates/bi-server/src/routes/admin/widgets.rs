//! `/admin/widgets`. The list is `GET /dashboards/:id`. A widget stays on the
//! dashboard it was created on. Its SQL is stored as written; `server-query`
//! checks it when it runs.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::StoreError;
use bi_store::json_fields::{Goal, Range, VisualConfig};
use bi_store::models::{ChartType, Widget};
use bi_store::repos::projects;
use bi_store::repos::widgets::{self, WidgetInput};
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::admin::tabs as tabs_route;
use crate::routes::input::{Decimal, JsonBody, PathParams, not_blank, require};
use crate::state::AppState;

/// The grid has four columns and rows of one fixed height; a widget spans one
/// to three of those rows (section 9 of the plan).
const WIDTHS: std::ops::RangeInclusive<i64> = 1..=4;
const HEIGHTS: std::ops::RangeInclusive<i64> = 1..=3;

/// Lengths of a text card's and a heading's `body`, in characters, as the
/// schema's `CHECK` counts them.
const TEXT_CHARS: std::ops::RangeInclusive<usize> = 1..=5000;
const HEADING_CHARS: std::ops::RangeInclusive<usize> = 1..=120;
/// A heading spans the whole grid and one row.
const HEADING_WIDTH: i64 = 4;
const HEADING_HEIGHT: i64 = 1;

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
    position: i64,
    width: i64,
    height: i64,
    /// The project the widget reads from: always a number, the dashboard's
    /// project when the widget names none.
    project_id: i64,
}

impl WidgetBody {
    pub fn new(widget: Widget, project_id: i64, show_sql: bool) -> Self {
        Self {
            id: widget.id,
            dashboard_id: widget.dashboard_id,
            tab_id: widget.tab_id,
            title: widget.title,
            chart_type: widget.chart_type,
            sql_query: show_sql.then_some(widget.sql_query),
            body: widget.body,
            visual_config: widget.visual_config,
            position: widget.position,
            width: widget.width,
            height: widget.height,
            project_id,
        }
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
    /// Missing or `null` means the dashboard's project.
    #[serde(default)]
    project_id: Option<i64>,
    /// Missing or `null` means no tab, which only a dashboard without tabs allows.
    #[serde(default)]
    tab_id: Option<i64>,
    #[serde(default)]
    body: Option<String>,
}

impl WidgetUpdate {
    fn validate(self) -> Result<WidgetInput, AppError> {
        require(
            WIDTHS.contains(&self.width)
                && HEIGHTS.contains(&self.height)
                && money_is_valid(&self.visual_config.money)
                && settings_fit(self.chart_type, &self.visual_config)
                && self.content_is_valid(),
        )?;
        Ok(WidgetInput {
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
        })
    }

    /// What the type says the card carries: a chart has a title and SQL and
    /// no body, a text card or heading has a body and nothing else.
    fn content_is_valid(&self) -> bool {
        if !self.chart_type.is_text() {
            return not_blank(&self.title) && not_blank(&self.sql_query) && self.body.is_none();
        }
        let Some(body) = self.body.as_deref() else {
            return false;
        };
        let chars = body.chars().count();
        let shape_fits = match self.chart_type {
            ChartType::Heading => {
                HEADING_CHARS.contains(&chars)
                    && !body.contains('\n')
                    && self.width == HEADING_WIDTH
                    && self.height == HEADING_HEIGHT
            }
            _ => TEXT_CHARS.contains(&chars),
        };
        shape_fits
            && self.title.is_empty()
            && self.sql_query.is_empty()
            && self.project_id.is_none()
            && self.visual_config == VisualConfig::default()
    }
}

/// Each amount column is named once, so the editor's list and the board agree.
fn money_is_valid(columns: &[String]) -> bool {
    let mut seen = std::collections::HashSet::with_capacity(columns.len());
    columns
        .iter()
        .all(|name| not_blank(name) && seen.insert(name.as_str()))
}

/// The settings only some chart types read: each is accepted in its own
/// types and refused in the others, and a type that needs one requires it.
fn settings_fit(chart_type: ChartType, config: &VisualConfig) -> bool {
    use ChartType::{Combo, Gauge, Kpi, Progress};
    let lines_fit = |lines: &Vec<String>| lines_are_valid(lines, &config.y);
    (config.kpi_mode.is_none() || chart_type == Kpi)
        && (config.better.is_none() || matches!(chart_type, Kpi | Progress | Gauge))
        && (config.second_axis.is_none() || chart_type == Combo)
        && setting_fits(chart_type == Progress, config.goal.as_ref(), goal_is_valid)
        && setting_fits(chart_type == Gauge, config.range.as_ref(), range_is_valid)
        && setting_fits(chart_type == Combo, config.lines.as_ref(), lines_fit)
}

/// A setting its type needs is there and valid; one its type does not read is absent.
fn setting_fits<T>(needed: bool, value: Option<&T>, valid: impl Fn(&T) -> bool) -> bool {
    value.map_or(!needed, |value| needed && valid(value))
}

fn goal_is_valid(goal: &Goal) -> bool {
    match goal {
        Goal::Value { value } => Decimal::parse(value).is_some_and(|goal| goal.is_positive()),
        Goal::Column { column } => not_blank(column),
    }
}

/// Two cuts, and the four numbers rise strictly from `min` to `max`.
fn range_is_valid(range: &Range) -> bool {
    let [low, high] = range.cuts.as_slice() else {
        return false;
    };
    let numbers: Option<Vec<Decimal>> = [&range.min, low, high, &range.max]
        .into_iter()
        .map(|text| Decimal::parse(text))
        .collect();
    numbers.is_some_and(|numbers| numbers.is_sorted_by(|a, b| a < b))
}

/// Some of the `y` columns, each once, but not every one of them.
fn lines_are_valid(lines: &[String], y: &[String]) -> bool {
    let distinct: std::collections::HashSet<&str> = lines.iter().map(String::as_str).collect();
    let in_y = |name: &&str| y.iter().any(|column| column == name);
    distinct.len() == lines.len()
        && !lines.is_empty()
        && distinct.iter().all(in_y)
        && y.iter().any(|column| !distinct.contains(column.as_str()))
}

/// The project a widget names must exist: a project that does not exist is
/// a bad value in the body, not a missing entity (the store alone would
/// answer `not_found`, like a missing dashboard or widget). Its tab is
/// judged by the store, in the transaction that saves the widget.
async fn project_exists(state: &AppState, input: &WidgetInput) -> Result<(), AppError> {
    if let Some(project_id) = input.project_id {
        match projects::get(&state.pool, project_id).await {
            Ok(_) => {}
            Err(StoreError::NotFound) => return Err(AppError::InvalidInput),
            Err(other) => return Err(other.into()),
        }
    }
    Ok(())
}

/// The saved widget as the routes answer it, with the project it reads from.
async fn saved(state: &AppState, id: i64) -> Result<Json<WidgetBody>, AppError> {
    let found = widgets::get(&state.pool, id).await?;
    Ok(Json(WidgetBody::new(found.widget, found.project_id, true)))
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
    };
    let input = fields.validate()?;
    project_exists(&state, &input).await?;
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
    project_exists(&state, &input).await?;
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

    fn body(dashboard_id: i64) -> Value {
        json!({
            "dashboard_id": dashboard_id, "title": "Total", "chart_type": "bar",
            "sql_query": "SELECT 1", "visual_config": { "x": "day", "y": ["total"], "money": ["total"] },
            "position": 0, "width": 2, "height": 3
        })
    }

    #[tokio::test]
    async fn create_update_and_delete_a_widget() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        let sent = call(&state, Method::POST, URI, &cookie, Some(body(dashboard.id)))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let id = sent.body["id"].as_i64().unwrap();
        let mut expected = body(dashboard.id);
        expected["id"] = json!(id);
        expected["project_id"] = json!(project.id);
        expected["tab_id"] = Value::Null;
        expected["body"] = Value::Null;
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
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        let widget = fixtures::widget(&state.pool, dashboard.id, "Total", 0).await;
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
