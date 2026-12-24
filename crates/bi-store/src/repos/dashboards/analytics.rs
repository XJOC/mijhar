//! Metrics have no SQL and periods bind their dates at run time. Check the
//! actual placements, including those of a withdrawn metric, before a write.

use sqlx::SqliteConnection;

use crate::StoreError;
use crate::builder::{BuilderDef, Op};
use crate::json_fields::{self, DashboardFilter, PeriodConfig, VisualConfig, pairing_is_valid};
use crate::models::Dashboard;
use crate::repos::catalog;

/// The server resolves relative dates in each period's own time zone.
/// A broken binding locks the edit, while bad defaults are invalid input.
pub async fn placement_filters_fit(
    conn: &mut SqliteConnection,
    saved: &Dashboard,
    proposed: &[DashboardFilter],
    defaults_fit: impl Fn(&PeriodConfig) -> bool,
) -> Result<bool, StoreError> {
    if saved.filters == proposed {
        return Ok(true);
    }
    // Bound the metadata held at once, not the number of cards on a board.
    const PAGE: usize = 8;
    let mut next = Some(i64::MIN);
    while let Some(start) = next {
        let rows = sqlx::query_as::<_, (i64, bool, String, Option<String>)>(
            "SELECT c.id, u.widget_id IS NOT NULL, c.visual_config_json, c.builder_json
             FROM cards c LEFT JOIN metric_uses u ON u.widget_id = c.id
             WHERE c.dashboard_id = ? AND c.id >= ?
               AND (u.widget_id IS NOT NULL
                    OR json_extract(c.visual_config_json, '$.period') IS NOT NULL)
             ORDER BY c.id LIMIT ?",
        )
        .bind(saved.id)
        .bind(start)
        .bind(PAGE as i64)
        .fetch_all(&mut *conn)
        .await?;
        next = rows.get(PAGE - 1).and_then(|row| row.0.checked_add(1));
        for (id, metric, config, builder) in rows {
            if metric && !metric_fits(conn, id, proposed).await? {
                return Ok(false);
            }
            let visual: VisualConfig = json_fields::decode(&config)?;
            if let Some(period) = visual.period {
                if !keeps_pair(proposed, &period.from, &period.to) {
                    return Ok(false);
                }
                if let Some(json) = builder
                    && !conditions_fit(&json_fields::decode(&json)?, &saved.filters, proposed)
                {
                    return Ok(false);
                }
                if !defaults_fit(&period) {
                    return Err(StoreError::InvalidInput);
                }
            }
        }
    }
    Ok(true)
}

async fn metric_fits(
    conn: &mut SqliteConnection,
    id: i64,
    filters: &[DashboardFilter],
) -> Result<bool, StoreError> {
    let Some(placement) = catalog::metric_use_in(conn, id).await? else {
        return Ok(false);
    };
    let scope = placement.bindings;
    Ok(match (scope.date_field, scope.from, scope.to) {
        (None, None, None) => true,
        (Some(_), Some(from), Some(to)) => keeps_pair(filters, &from, &to),
        _ => false,
    })
}

fn keeps_pair(filters: &[DashboardFilter], from: &str, to: &str) -> bool {
    pairing_is_valid(filters)
        && filters
            .iter()
            .any(|f| f.name == from && f.range_to.as_deref() == Some(to))
        && filters
            .iter()
            .filter(|f| f.name == from || f.name == to)
            .all(|f| f.depends_on.is_none())
}

fn conditions_fit(
    def: &BuilderDef,
    saved: &[DashboardFilter],
    proposed: &[DashboardFilter],
) -> bool {
    def.conditions
        .iter()
        .filter(|c| c.op == Op::Filter)
        .all(|c| {
            let Some(name) = c.filter.as_deref() else {
                return false;
            };
            let before = saved.iter().find(|f| f.name == name);
            let after = proposed.iter().find(|f| f.name == name);
            before
                .zip(after)
                .is_some_and(|(old, new)| old.kind == new.kind && old.multiple == new.multiple)
        })
}

/// Callers without a calendar may preserve an existing selection or clear
/// both dates. New relative selections need the server's calendar check.
pub(super) fn defaults_preserved(
    period: &PeriodConfig,
    saved: &[DashboardFilter],
    proposed: &[DashboardFilter],
) -> bool {
    let mut dates = proposed
        .iter()
        .filter(|f| f.name == period.from || f.name == period.to);
    dates.clone().all(|f| f.default_values.is_empty())
        || dates.all(|f| {
            saved
                .iter()
                .any(|old| old.name == f.name && old.default_values == f.default_values)
        })
}
