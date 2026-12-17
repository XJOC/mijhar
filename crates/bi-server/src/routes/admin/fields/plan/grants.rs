use super::{AppError, Decision, Grant, Mode, State, selection::Index};

pub(super) fn resolve(
    state: State,
    old: &Grant,
    decision: &Decision,
    index: &Index<'_>,
) -> Result<Grant, AppError> {
    let Decision {
        role_id,
        mode,
        builder_only,
        tables,
    } = decision;
    let tables = match (mode, builder_only, tables.as_deref()) {
        (Mode::None, None, None) | (Mode::All, Some(_), None) => Vec::new(),
        (Mode::Selected, Some(true), Some(input)) => index.select(input)?,
        _ => return Err(AppError::InvalidInput),
    };

    // Once protected, a new grant needs an explicit reviewed decision. Conversion
    // itself must never turn folder visibility into a database or SQL grant.
    if state == State::Legacy
        && *mode != Mode::None
        && (old.mode != Mode::All
            || old.builder_only.is_none()
            || (*builder_only == Some(false) && old.builder_only != Some(false)))
    {
        return Err(AppError::InvalidInput);
    }
    Ok(Grant {
        role_id: *role_id,
        mode: *mode,
        builder_only: *builder_only,
        tables,
    })
}
