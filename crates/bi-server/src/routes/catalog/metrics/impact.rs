use bi_store::StoreError;
use bi_store::json_fields::DashboardFilter;
use bi_store::repos::catalog::{MetricBindings, MetricPlacement};
use bi_store::repos::{dashboards, permissions, widgets};
use sqlx::types::chrono::NaiveDateTime;

use super::super::placement;
use super::calculation::{self, Amounts, Preview};
use super::snapshot::{Snapshot, defaults};
use super::source::Source;
use super::{Assessment, Impact, MetricDraft};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::cache;
use crate::query::filters::FilterValues;
use crate::routes::build::BuildUser;
use crate::routes::filter_values::check_board;
use crate::state::AppState;

pub(super) async fn calculate(
    state: &AppState,
    browser: &BrowserAccess,
    user: &BuildUser,
    draft: &MetricDraft,
    snapshot: &Snapshot,
    source: &Source,
    now: NaiveDateTime,
) -> Result<Assessment, AppError> {
    let comparison = Comparison {
        state,
        browser,
        user,
        draft,
        snapshot,
        source,
    };
    let mut result = Assessment {
        revision: user.revision(),
        snapshot: snapshot.stamp,
        source: cache::definition(
            &source.project,
            (&source.def, &source.row_stamp, &source.columns),
        )?,
        unplaced: None,
        uses: Vec::with_capacity(snapshot.placements.len()),
    };
    if snapshot.placements.is_empty() {
        let totals = comparison
            .amounts(&MetricBindings::default(), &[], &FilterValues::new())
            .await?;
        result.unplaced = Some((totals.before, totals.after, totals.delta));
    }
    for item in &snapshot.placements {
        // A missing, hidden or broken use must not reveal preceding boards.
        let impact = comparison
            .for_card(item, now)
            .await
            .map_err(|_| AppError::Conflict)?;
        result.uses.push(impact);
    }
    Ok(result)
}

struct Comparison<'a> {
    state: &'a AppState,
    browser: &'a BrowserAccess,
    user: &'a BuildUser,
    draft: &'a MetricDraft,
    snapshot: &'a Snapshot,
    source: &'a Source,
}

impl Comparison<'_> {
    async fn for_card(
        &self,
        item: &MetricPlacement,
        now: NaiveDateTime,
    ) -> Result<Impact, AppError> {
        let pool = &self.state.pool;
        let board = dashboards::get(pool, item.dashboard_id).await?;
        let found = widgets::get_with_builder(pool, item.widget_id).await?;
        let card = found.widget;
        if board.folder_id != item.folder_id
            || found.folder_id != item.folder_id
            || !found.question_filters.is_empty()
            || card.dashboard_id != board.id
            || card.tab_id != item.tab_id
            || card.project_id != Some(self.snapshot.model.project_id)
            || !placement::is_metric(pool, &card).await?
        {
            return Err(AppError::Conflict);
        }
        let values = defaults(&board.filters, now, self.state.config.utc_offset)?;
        check_board(self.state, &self.browser.user, board.id, &values).await?;
        let totals = self
            .amounts(&item.bindings, &board.filters, &values)
            .await?;
        check_board(self.state, &self.browser.user, board.id, &values).await?;
        Ok(Impact {
            widget_id: card.id,
            dashboard: board.title,
            scope: scope(&item.bindings, &values),
            before: totals.before,
            after: totals.after,
            delta: totals.delta,
        })
    }

    async fn amounts(
        &self,
        bindings: &MetricBindings,
        filters: &[DashboardFilter],
        values: &FilterValues,
    ) -> Result<Amounts, AppError> {
        // A channel lock can change without revoking the browser session.
        {
            let mut conn = self.state.pool.acquire().await.map_err(StoreError::from)?;
            permissions::require_revision(&mut conn, self.user.revision()).await?;
        }
        self.browser.recheck(&self.state.pool).await?;
        let input = Preview {
            source: self.source,
            model: &self.snapshot.model,
            before: self
                .snapshot
                .previous
                .as_ref()
                .map(|metric| &metric.formula),
            after: &self.draft.formula,
            bindings,
            filters,
            values,
        };
        calculation::preview(self.state, self.browser, input).await
    }
}

fn scope(bindings: &MetricBindings, values: &FilterValues) -> String {
    // Keep literal branch names distinct from the all-branches marker and
    // from the date separator the client uses to localize the scope.
    let branch = match bindings.branch_value.as_deref() {
        Some(name) if name == "*" || name.contains(" · ") => format!("“{name}”"),
        Some(name) => name.to_owned(),
        None => "*".to_owned(),
    };
    let date = |name: &String| values.get(name)?.first().map(String::as_str);
    let start = bindings.from.as_ref().and_then(date);
    let end = bindings.to.as_ref().and_then(date);
    match (start, end) {
        (None, None) => branch,
        (start, end) => format!(
            "{branch} · {} – {}",
            start.unwrap_or("…"),
            end.unwrap_or("…")
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dates::UtcOffset;
    use crate::test_support::fixtures::date_filter;

    #[test]
    fn scope_uses_the_actual_branch_and_resolved_period_only() {
        let mut from = date_filter("from");
        let mut to = date_filter("to");
        from.range_to = Some("to".into());
        from.default_values = vec!["@month:0".into()];
        to.default_values = vec!["@day:0".into()];
        let now = "2026-12-04T21:00:00".parse().unwrap();
        let offset = UtcOffset::parse("+03:00").unwrap();
        let values = defaults(&[from, to], now, offset).unwrap();
        let mut bindings = MetricBindings::default();
        assert_eq!(scope(&bindings, &values), "*");
        bindings.date_field = Some("day".into());
        bindings.from = Some("from".into());
        bindings.to = Some("to".into());
        assert_eq!(scope(&bindings, &values), "* · 2026-12-01 – 2026-12-05");
        bindings.branch_field = Some("city".into());
        bindings.branch_value = Some("Riyadh".into());
        assert_eq!(
            scope(&bindings, &values),
            "Riyadh · 2026-12-01 – 2026-12-05"
        );
        bindings.branch_value = Some("*".into());
        assert_eq!(scope(&bindings, &values), "“*” · 2026-12-01 – 2026-12-05");
    }
}
