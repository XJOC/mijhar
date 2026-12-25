use super::super::model::Grant;
use super::*;
use crate::rbac::FolderAccess;
use audience::Audience;
use content::Dependencies;
use dependencies::{Entry, Records};

fn reduced(old: &Grant, new: &Grant) -> bool {
    match (old.mode, new.mode) {
        (Mode::None, _) => false,
        (_, Mode::None) | (Mode::All, Mode::Selected) => true,
        (Mode::All, Mode::All) => old.builder_only == Some(false) && new.builder_only == Some(true),
        (Mode::Selected, Mode::All) => false,
        (Mode::Selected, Mode::Selected) => old.tables.iter().any(|table| {
            !new.tables.iter().any(|other| {
                table.name == other.name
                    && table
                        .columns
                        .iter()
                        .all(|column| other.columns.contains(column))
            })
        }),
    }
}

fn visible(entry: &Entry, folders: &FolderAccess) -> bool {
    // Private questions have no page. Only builders see a trash entry.
    entry.folder.is_some_and(|folder| {
        if entry.trash {
            folders.builds(folder)
        } else {
            folders.sees(folder)
        }
    })
}

pub(super) fn collect(
    plan: &Plan,
    audience: Audience,
    records: &Records,
    before: &Dependencies,
    after: &Dependencies,
) -> Result<Vec<ImpactItem>, AppError> {
    let project = plan.before.project.id;
    let mut items = Vec::new();
    for (role_id, viewers) in audience.roles {
        let folders = FolderAccess::new(viewers.role, &viewers.permissions, &audience.tree);
        let start = items.len();
        for (kind, entries, old, new) in [
            (
                "question",
                &records.questions,
                &before.questions,
                &after.questions,
            ),
            (
                "dashboard",
                &records.dashboards,
                &before.dashboards,
                &after.dashboards,
            ),
        ] {
            for (&id, entry) in entries {
                if !visible(entry, &folders) {
                    continue;
                }
                let was = viewers.sees(old.get(&id), project, false);
                let now = viewers.sees(new.get(&id), project, true);
                let effect = match (was, now) {
                    (false, false) => continue,
                    (false, true) => "gain",
                    (true, false) => "hide",
                    (true, true) => "keep",
                };
                append(
                    &mut items,
                    entry,
                    ImpactItem {
                        kind: kind.into(),
                        id,
                        title: entry.title.clone(),
                        role_id: Some(role_id),
                        effect: effect.into(),
                        count: viewers.count,
                    },
                )?;
            }
        }
        if let Ok(index) = plan.before.roles.binary_search_by_key(&role_id, |r| r.id) {
            let loss = items[start..]
                .iter()
                .any(|item| item.effect == "hide" && item.count > 0);
            if items.len() >= MAX_ITEMS {
                return Err(AppError::InvalidInput);
            }
            items.push(summary(plan, index, loss)?);
        }
    }
    Ok(items)
}

fn append(items: &mut Vec<ImpactItem>, entry: &Entry, item: ImpactItem) -> Result<(), AppError> {
    if items.len() + 1 + usize::from(entry.has_filters) + entry.placements.len() > MAX_ITEMS {
        return Err(AppError::InvalidInput);
    }
    // Listing a deleted board does not expose its filters or cards.
    let count = if entry.trash { 0 } else { item.count };
    if entry.has_filters {
        items.push(ImpactItem {
            kind: "filter".into(),
            count,
            ..item.clone()
        });
    }
    for &id in &entry.placements {
        items.push(ImpactItem {
            kind: "placement".into(),
            id,
            count,
            ..item.clone()
        });
    }
    items.push(item);
    Ok(())
}

fn summary(plan: &Plan, index: usize, content_loss: bool) -> Result<ImpactItem, AppError> {
    let role = &plan.before.roles[index];
    let grant = plan
        .after
        .get(index)
        .filter(|g| g.role_id == role.id)
        .ok_or(AppError::Conflict)?;
    // A suspended database shows nobody anything, so a role let in again is held
    // against what was saved for it, and one that gets less is told so.
    let loss = content_loss || reduced(&role.grant, grant);
    Ok(ImpactItem {
        kind: "role".into(),
        id: role.id,
        title: role.name.clone(),
        role_id: Some(role.id),
        effect: if loss { "hide" } else { "keep" }.into(),
        count: role.users,
    })
}
