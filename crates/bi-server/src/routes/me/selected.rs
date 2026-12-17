use std::collections::{BTreeMap, BTreeSet};

use bi_store::models::FieldSourceState;
use bi_store::repos::permissions::selection::{Selection, selected_in};
use bi_store::repos::recent_views::{self, Kind};
use sqlx::SqliteConnection;

use super::{RecentAccess, table_target};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::{
    self,
    browse::{self, BrowseScope},
};
use crate::routes::explorer::discovery::selected_catalog;
use crate::state::AppState;

fn usable(selection: &Selection) -> bool {
    selection
        .tables
        .iter()
        .flat_map(|table| &table.columns)
        .all(|column| !column.column_type.eq_ignore_ascii_case("unknown"))
}

impl RecentAccess {
    fn candidates<'a>(
        &self,
        targets: impl Iterator<Item = &'a str>,
    ) -> BTreeMap<i64, BTreeSet<&'a str>> {
        let mut groups = BTreeMap::<_, BTreeSet<_>>::new();
        for (id, table) in targets.filter_map(table_target) {
            if self.perms.field_sources.get(&id) == Some(&FieldSourceState::Ready)
                && !rbac::uses_database(self.role, &self.perms, id)
            {
                groups.entry(id).or_default().insert(table);
            }
        }
        groups
    }

    pub(super) fn include_pinned<'a>(
        &mut self,
        selection: &Selection,
        names: impl IntoIterator<Item = &'a str>,
    ) {
        let allowed = self.selected.entry(selection.project_id).or_default();
        for name in names {
            if selection.tables.iter().any(|table| table.name == name) {
                allowed.insert(name.to_owned());
            }
        }
    }

    pub(super) async fn verify_history(
        &mut self,
        state: &AppState,
        browser: &BrowserAccess,
    ) -> Result<(), AppError> {
        if self.perms.field_sources.is_empty() || rbac::is_admin(self.role) {
            return Ok(());
        }
        let targets = recent_views::table_targets(
            &mut *state
                .pool
                .acquire()
                .await
                .map_err(bi_store::StoreError::from)?,
            browser.user.id,
        )
        .await?;
        for (id, names) in self.candidates(targets.iter().map(String::as_str)) {
            browser.recheck(&state.pool).await?;
            let (project, selection) = match browse::load(&state.pool, &browser.user, id).await {
                Ok((project, BrowseScope::Selected(selection))) => (project, selection),
                Ok((_, BrowseScope::Full)) | Err(AppError::Forbidden) => continue,
                Err(error) => return Err(error),
            };
            if !usable(&selection)
                || !selection
                    .tables
                    .iter()
                    .any(|table| names.contains(table.name.as_str()))
            {
                continue;
            }
            let catalog = selected_catalog(state, browser, &project, &selection).await;
            browser.recheck(&state.pool).await?;
            if let Ok(catalog) = catalog {
                self.include_pinned(
                    &selection,
                    names
                        .into_iter()
                        .filter(|name| catalog.table(name).is_some()),
                );
            }
        }
        Ok(())
    }

    // The explorer already proved the new table on the successful request.
    // Keep older grants locally for pruning; listing always proves them again.
    pub(super) async fn local_history(
        &mut self,
        conn: &mut SqliteConnection,
        user: i64,
        kind: Kind,
        target: &str,
    ) -> Result<(), AppError> {
        if self.perms.field_sources.is_empty() || rbac::is_admin(self.role) {
            return Ok(());
        }
        let targets = recent_views::table_targets(conn, user).await?;
        let opened = (kind == Kind::Table).then_some(target);
        for (id, names) in self.candidates(targets.iter().map(String::as_str).chain(opened)) {
            if let Some(selection) = selected_in(conn, user, id).await? {
                if !usable(&selection) {
                    return Err(AppError::Forbidden);
                }
                self.include_pinned(&selection, names);
            }
        }
        Ok(())
    }
}
