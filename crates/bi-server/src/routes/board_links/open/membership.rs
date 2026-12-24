use std::cell::Cell;

use bi_engine::executor::Format;
use bi_store::json_fields::BoardLink;
use bi_store::models::{Dashboard, QuerySource};

use super::{OpenBody, Route, values};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::cache;
use crate::query::filters::FilterValues;
use crate::query::scan::{self, Cell as Value, Handlers};
use crate::routes::filter_values;
use crate::routes::input::require;
use crate::state::AppState;

pub(super) async fn source(
    state: &AppState,
    browser: &BrowserAccess,
    route: &Route,
    link: &BoardLink,
    applied: &FilterValues,
    body: &OpenBody,
) -> Result<(), AppError> {
    let board = &route.source;
    // A source pair needs the same live evidence as a widget run. The click
    // must not turn a missing parent or child into an independent list read.
    route.target.check_filters(state, browser, applied).await?;
    // Unmapped filters still constrain the mark, but cannot request SQL lists.
    let mut names = values::dynamic_names(&board.filters, applied);
    names.retain(|name| link.filters.iter().any(|pair| pair.source == *name));
    for child in &board.filters {
        if let Some(parent) = &child.depends_on {
            names.retain(|name| name != parent && name != &child.name);
        }
    }
    if !names.is_empty() {
        let proof =
            filter_values::check_values(state, &browser.user, board.id, applied, &names).await;
        browser.recheck(&state.pool).await?;
        proof?;
    }
    verify_mark(state, browser, route, applied, body).await
}

pub(super) async fn destination(
    state: &AppState,
    browser: &BrowserAccess,
    board: &Dashboard,
    effective: &FilterValues,
) -> Result<(), AppError> {
    let names = values::dynamic_names(&board.filters, effective);
    if names.is_empty() && board.filters.iter().all(|f| f.depends_on.is_none()) {
        return Ok(());
    }
    browser.recheck(&state.pool).await?;
    let proof =
        filter_values::check_values(state, &browser.user, board.id, effective, &names).await;
    browser.recheck(&state.pool).await?;
    proof
}

async fn verify_mark(
    state: &AppState,
    browser: &BrowserAccess,
    route: &Route,
    applied: &FilterValues,
    body: &OpenBody,
) -> Result<(), AppError> {
    let target = &route.target;
    let revision = cache::generation(&state.pool).await?;
    browser.recheck(&state.pool).await?;
    if !route.protected
        && let Some(chunks) = state.cache.get_at(
            revision,
            target.widget.id,
            &target.signed_key(&browser.user, applied)?,
        )
    {
        return mark(&chunks, &body.column, &body.value);
    }

    let _slot = target.checked_slot(state, browser, applied).await?;
    route.recheck(state, &browser.user).await?;
    browser.recheck(&state.pool).await?;
    let result = target
        .execute_as(
            state,
            Some(browser.user.id),
            QuerySource::Dashboard,
            applied,
            Format::Json,
        )
        .await;
    target.check_filters(state, browser, applied).await?;
    let output = result?;
    require(!output.truncated)?;
    mark(&output.chunks, &body.column, &body.value)
}

/// A hit is provisional until the entire result, including its cut flag, was read.
pub(super) fn mark<B: AsRef<[u8]>>(
    chunks: &[B],
    column: &str,
    value: &str,
) -> Result<(), AppError> {
    let layout = Cell::new(None);
    let mut found = false;
    let truncated = scan::scan(
        chunks,
        Handlers {
            on_columns: |columns: Vec<String>| {
                let mut indices = columns
                    .iter()
                    .enumerate()
                    .filter(|(_, name)| *name == column);
                let (index, _) = indices.next().ok_or(())?;
                if indices.next().is_some() || layout.get().is_some() {
                    return Err(());
                }
                layout.set(Some((index, columns.len())));
                Ok(())
            },
            on_row: |row: Vec<Value>| {
                let (index, width) = layout.get().ok_or(())?;
                if row.len() != width {
                    return Err(());
                }
                found |= match row.get(index).ok_or(())? {
                    Value::Text(text) | Value::Number(text) => text == value,
                    Value::Bool(true) => value == "true",
                    Value::Bool(false) => value == "false",
                    Value::Null => false,
                };
                Ok(())
            },
        },
    );
    require(truncated == Some(false) && found)
}
