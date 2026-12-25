//! The cards a report sends, in the order the dashboard shows them. A card
//! left out of the report, and a text card, are not here; a card added to
//! the dashboard later is.

use bi_store::StoreError;
use bi_store::models::{ChartType, Dashboard};
use bi_store::repos::{dashboards, public_links, tabs, widgets};
use sqlx::{SqliteExecutor, SqlitePool};

use crate::error::AppError;
use crate::mail::format::amount_unit;
use crate::query::unattended::{require_independent, require_mail_card};
use crate::rbac::content::unprotected_dashboard;
use crate::routes::access::project_name;
use crate::routes::card::Card;

/// One piece of the message, before its rows are read.
#[derive(Debug)]
pub(crate) enum Item {
    Heading(String),
    /// A card, by its place in `Loaded::cards`.
    Card(usize),
}

#[derive(Debug)]
pub(crate) struct Loaded {
    pub dashboard: Dashboard,
    pub(super) revision: i64,
    /// The name of the project the dashboard is in.
    pub project_name: String,
    /// What follows an amount (`amount_unit`).
    pub(super) amount_unit: String,
    /// The cards that run a query, each with its database.
    pub cards: Vec<Card>,
    pub items: Vec<Item>,
}

impl Loaded {
    pub(crate) async fn revision<'e>(pool: impl SqliteExecutor<'e>) -> Result<i64, AppError> {
        Ok(
            sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
                .fetch_one(pool)
                .await
                .map_err(StoreError::from)?,
        )
    }

    pub(crate) async fn check(
        pool: &SqlitePool,
        dashboard: i64,
        revision: i64,
    ) -> Result<(), AppError> {
        if !unprotected_dashboard(pool, dashboard).await? || Self::revision(pool).await? != revision
        {
            return Err(AppError::Forbidden);
        }
        Ok(())
    }

    pub(super) async fn unchanged(&self, pool: &SqlitePool) -> Result<(), AppError> {
        if Self::revision(pool).await? != self.revision {
            return Err(AppError::Forbidden);
        }
        Ok(())
    }

    pub(crate) async fn recheck(&self, pool: &SqlitePool) -> Result<(), AppError> {
        if shareable_board(pool, self.dashboard.id, self.revision).await? != self.dashboard {
            return Err(AppError::Conflict);
        }
        Ok(())
    }

    /// After rendering, a replacement can itself be shareable without
    /// authorizing the old message. Never substitute its content or grants.
    pub(super) async fn check_delivery(&self, pool: &SqlitePool) -> Result<(), AppError> {
        for card in &self.cards {
            let current = widgets::get(pool, card.found.widget.id).await?;
            require_mail_card(&current.widget)?;
            require_independent(&current.question_filters)?;
            if current != card.found {
                return Err(AppError::Conflict);
            }
        }
        self.recheck(pool).await
    }
}

// Opening the run records a failure even when a saved filter is no longer
// usable. Before reading or sending any cards, check the whole board in
// one snapshot: a hidden period need not advance the permission revision.
async fn shareable_board(
    pool: &SqlitePool,
    dashboard: i64,
    revision: i64,
) -> Result<Dashboard, AppError> {
    if !unprotected_dashboard(pool, dashboard).await? {
        return Err(AppError::Forbidden);
    }
    let mut tx = pool.begin().await.map_err(StoreError::from)?;
    if Loaded::revision(&mut *tx).await? != revision {
        return Err(AppError::Forbidden);
    }
    public_links::require_shareable(&mut tx, dashboard).await?;
    let board = dashboards::get(&mut *tx, dashboard).await?;
    tx.commit().await.map_err(StoreError::from)?;
    Ok(board)
}

/// A missing dashboard is `NotFound`. `hidden` are ids of cards to leave out.
pub(crate) async fn load(
    pool: &SqlitePool,
    dashboard_id: i64,
    hidden: &[i64],
) -> Result<Loaded, AppError> {
    let revision = Loaded::revision(pool).await?;
    let dashboard = shareable_board(pool, dashboard_id, revision).await?;
    let mut found = widgets::list(pool, dashboard_id).await?;
    // Tabs come in their own order, and a card of no tab comes first.
    let tab_order = tabs::list(pool, dashboard_id).await?;
    let place = |tab: Option<i64>| {
        tab.and_then(|id| tab_order.iter().position(|t| t.id == id))
            .map_or(0, |at| at + 1)
    };
    found.sort_by_key(|w| (place(w.tab_id), w.position, w.id));
    let mut cards = Vec::new();
    let mut items = Vec::new();
    for widget in found.iter().filter(|w| !hidden.contains(&w.id)) {
        require_mail_card(widget)?;
        match widget.chart_type {
            ChartType::Text => {}
            ChartType::Heading => {
                let text = widget.body.as_deref().unwrap_or(&widget.title);
                items.push(Item::Heading(text.to_owned()));
            }
            _ => {
                let card = Card::load(pool, widget.id).await?;
                if card.dashboard != dashboard || card.found.widget != *widget {
                    return Err(AppError::Conflict);
                }
                require_independent(&card.found.question_filters)?;
                items.push(Item::Card(cards.len()));
                cards.push(card);
            }
        }
    }
    let loaded = Loaded {
        revision,
        project_name: project_name(pool, dashboard.folder_id).await?,
        amount_unit: amount_unit(pool).await?,
        dashboard,
        cards,
        items,
    };
    loaded.recheck(pool).await?;
    Ok(loaded)
}

#[cfg(test)]
mod tests {
    use bi_store::models::Role;
    use bi_store::repos::reports::{self, RunStatus, RunTrigger};
    use serde_json::json;

    use super::{Loaded, load};
    use crate::error::AppError;
    use crate::mail::Target;
    use crate::mail::config::MailConfig;
    use crate::query::unattended::branch_filters;
    use crate::reports::run::check_recipient;
    use crate::reports::{begin, execute};
    use crate::test_support::{self, fixtures, locks};

    #[tokio::test]
    async fn delivery_rechecks_eligibility_without_requiring_a_revision_change() {
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let admin = fixtures::user(pool, "editor@example.test", "Editor", Role::Admin)
            .await
            .unwrap();
        let target = Target {
            user_id: admin.id,
            name: admin.name,
            email: admin.email,
        };
        let folder = fixtures::folder(pool, "Sales", 0).await.id;
        let project = fixtures::project(pool, "sales", true).await.id;
        let filters = branch_filters(project, false);
        let board = fixtures::dashboard_with_filters(pool, folder, filters).await;
        let card = fixtures::widget(pool, board.id, project, "Total", 0).await;
        locks::schedule_on(pool, board.id, admin.id).await;
        let report = reports::list(pool).await.unwrap().remove(0);
        let loaded = load(pool, board.id, &[]).await.unwrap();
        let check = || check_recipient(&state, &report, &loaded, &target);
        check().await.unwrap();
        for linked in [true, false] {
            sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
                .bind(serde_json::to_string(&branch_filters(project, linked)).unwrap())
                .bind(board.id)
                .execute(pool)
                .await
                .unwrap();
            assert_eq!(loaded.revision, Loaded::revision(pool).await.unwrap());
            assert_eq!(check().await.is_err(), linked);
        }
        // Another ordinary question can still be shareable in its own right.
        // It cannot authorize the message assembled from the previous query.
        sqlx::query(
            "UPDATE questions_all SET sql_query = 'SELECT 2'
             WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
        )
        .bind(card.id)
        .execute(pool)
        .await
        .unwrap();
        assert!(matches!(check().await, Err(AppError::Conflict)));
        let loaded = load(pool, board.id, &[]).await.unwrap();
        let check = || check_recipient(&state, &report, &loaded, &target);
        check().await.unwrap();
        make_private(pool, card.id).await;
        assert_eq!(loaded.revision, Loaded::revision(pool).await.unwrap());
        assert_eq!(check().await.unwrap_err().code(), "invalid_input");
        assert!(fixtures::query_logs(pool).await.is_empty());
    }

    #[tokio::test]
    async fn recheck_cannot_transfer_a_draft_to_a_newer_independent_definition() {
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let folder = fixtures::folder(pool, "Sales", 0).await.id;
        let board = fixtures::dashboard(pool, folder, "Sales").await.id;
        let project = fixtures::project(pool, "sales", true).await.id;
        fixtures::widget(pool, board, project, "Total", 0).await;
        let loaded = load(pool, board, &[]).await.unwrap();
        let next = [fixtures::text_filter("city")];
        sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
            .bind(serde_json::to_string(&next).unwrap())
            .bind(board)
            .execute(pool)
            .await
            .unwrap();
        assert_eq!(loaded.revision, Loaded::revision(pool).await.unwrap());
        assert!(matches!(
            loaded.recheck(pool).await,
            Err(AppError::Conflict)
        ));
        let fresh = load(pool, board, &[]).await.unwrap();
        assert_eq!(fresh.dashboard.filters, next);
        assert_eq!(fresh.cards.len(), 1);
        fresh.recheck(pool).await.unwrap();
    }

    #[tokio::test]
    async fn a_hidden_period_stops_the_whole_queued_report_before_any_card_runs() {
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let admin = fixtures::user(pool, "editor@example.test", "Editor", Role::Admin)
            .await
            .unwrap();
        let folder = fixtures::folder(pool, "Sales", 0).await.id;
        let board = fixtures::dashboard(pool, folder, "Sales").await.id;
        let project = fixtures::project(pool, "sales", true).await.id;
        fixtures::widget(pool, board, project, "First", 0).await;
        let hidden = fixtures::widget(pool, board, project, "Last", 1).await.id;
        locks::schedule_on(pool, board, admin.id).await;
        let mut report = reports::list(pool).await.unwrap().remove(0);
        sqlx::query("UPDATE report_schedules SET hidden_widgets_json = ? WHERE id = ?")
            .bind(json!([hidden]).to_string())
            .bind(report.id)
            .execute(pool)
            .await
            .unwrap();
        report = reports::get(pool, report.id).await.unwrap();
        let loaded = load(pool, board, &report.hidden_widgets).await.unwrap();
        assert_eq!(loaded.cards.len(), 1);
        let now = crate::dates::now();
        let run = begin(&state, &report, RunTrigger::Manual, now)
            .await
            .unwrap();
        make_private(pool, hidden).await;
        assert_eq!(loaded.revision, Loaded::revision(pool).await.unwrap());
        assert!(loaded.recheck(pool).await.is_err());
        assert!(load(pool, board, &[hidden]).await.is_err());
        let mail = MailConfig::parse(
            Some("smtp://mail.invalid"),
            None,
            None,
            Some("sender@example.test"),
        )
        .unwrap()
        .unwrap();
        let turn = state.mail_turn.take().await.unwrap();
        let job = (run, RunTrigger::Manual);
        execute(&state, &mail, &turn, &report, job, now)
            .await
            .unwrap();
        let result = reports::run(pool, report.id, run).await.unwrap();
        assert_eq!(result.status, RunStatus::Failed);
        assert_eq!(result.error_code.as_deref(), Some("invalid_input"));
        assert!(result.failed_widgets.is_empty());
        assert_eq!(result.sent_count, 0);
        assert!(fixtures::query_logs(pool).await.is_empty());
    }

    async fn make_private(pool: &sqlx::SqlitePool, widget: i64) {
        let period = json!({
            "from":"first","to":"last","time_zone":"UTC","comparison":"previous",
            "coverage_start":"2025-01-01","coverage_end":"2025-12-31"
        });
        sqlx::query(
            "UPDATE questions_all
             SET visual_config_json = json_set(visual_config_json, '$.period', json(?))
             WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
        )
        .bind(period.to_string())
        .bind(widget)
        .execute(pool)
        .await
        .unwrap();
    }
}
