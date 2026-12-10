//! Rule 16 of section 7: what an admin set on a dashboard, or wrote in SQL,
//! holds against anyone else who builds there, so that nothing others see or
//! receive, and nothing that SQL leans on, changes silently. An admin is never
//! locked.

use bi_engine::template;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::Role;
use bi_store::repos::locks::DashboardLocks;
use serde::Serialize;

use crate::error::AppError;
use crate::rbac::is_admin;

/// Why a builder may not change or delete a dashboard.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Lock {
    PublicLink,
    Alerts,
    Schedules,
}

/// The lock on a dashboard and everything on it: one with a public link shows
/// to people with no account.
pub fn edit_lock(role: Role, set: &DashboardLocks) -> Option<Lock> {
    (!is_admin(role) && set.public_link).then_some(Lock::PublicLink)
}

/// The lock on deleting a dashboard: whatever the admin set on it would go
/// with it.
pub fn delete_lock(role: Role, set: &DashboardLocks) -> Option<Lock> {
    if is_admin(role) {
        return None;
    }
    edit_lock(role, set)
        .or_else(|| (!set.alert_cards.is_empty()).then_some(Lock::Alerts))
        .or_else(|| set.schedule.then_some(Lock::Schedules))
}

/// A dashboard that cannot be deleted does not move either: its recipients
/// are judged by the folder it is in. Nor does one holding the admin's SQL,
/// whose readers are judged the same way.
pub fn move_locked(role: Role, set: &DashboardLocks) -> bool {
    delete_lock(role, set).is_some() || (!is_admin(role) && set.admin_sql)
}

/// The saved filters are the admin's to change or remove while SQL they wrote,
/// an alert or a scheduled report on the dashboard reads them.
pub fn filters_locked(role: Role, set: &DashboardLocks) -> bool {
    !is_admin(role) && (set.admin_sql || set.schedule || !set.alert_cards.is_empty())
}

/// Whether `sent` changes or removes a saved filter that is locked: any of
/// them while `filters_locked`, and one whose values come from a query at any
/// time. Moving one in the list changes none, and neither does adding one,
/// unless the admin's SQL among `written` (the SQL on the dashboard's cards)
/// names it: the new filter would choose what that SQL reads.
pub fn filter_change_locked(
    role: Role,
    set: &DashboardLocks,
    saved: &[DashboardFilter],
    sent: &[DashboardFilter],
    written: &[String],
) -> bool {
    if is_admin(role) {
        return false;
    }
    let all = filters_locked(role, set);
    let changed = saved
        .iter()
        .filter(|filter| all || filter.values_query.is_some())
        .any(|filter| !sent.iter().any(|new| same_filter(new, filter)));
    let named = |name: &str| {
        written
            .iter()
            .any(|sql| template::names(sql).any(|read| read == name))
    };
    let added_named = set.admin_sql
        && sent
            .iter()
            .filter(|new| !saved.iter().any(|old| old.name == new.name))
            .any(|new| named(&new.name));
    changed || added_named
}

/// Equal in everything someone who is not an admin writes: the values query is
/// not theirs to send, and a save keeps the stored one.
fn same_filter(sent: &DashboardFilter, saved: &DashboardFilter) -> bool {
    // Named one by one, so a new field cannot pass unjudged.
    let DashboardFilter {
        name,
        label,
        kind,
        multiple,
        allowed_values,
        values_query: _,
        range_to,
    } = sent;
    (name, label, kind, multiple, allowed_values, range_to)
        == (
            &saved.name,
            &saved.label,
            &saved.kind,
            &saved.multiple,
            &saved.allowed_values,
            &saved.range_to,
        )
}

/// An admin writes a card's rows source for the database the card reads.
pub fn database_locked(
    role: Role,
    rows_sql: Option<&str>,
    saved: Option<i64>,
    sent: Option<i64>,
) -> bool {
    !is_admin(role) && rows_sql.is_some() && saved != sent
}

/// A card with an alert is neither changed nor deleted.
pub fn card_locked(role: Role, set: &DashboardLocks, widget_id: i64) -> bool {
    !is_admin(role)
        && set
            .alert_cards
            .iter()
            .any(|card| card.widget_id == widget_id)
}

/// A tab deleted with its cards takes their alerts with it.
pub fn tab_delete_locked(role: Role, set: &DashboardLocks, tab_id: i64) -> bool {
    !is_admin(role)
        && set
            .alert_cards
            .iter()
            .any(|card| card.tab_id == Some(tab_id))
}

pub fn require_unlocked(locked: bool) -> Result<(), AppError> {
    if locked {
        Err(AppError::EditLocked)
    } else {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::{FilterKind, ValuesQuery};
    use bi_store::models::Role;
    use bi_store::repos::locks::{AlertCard, DashboardLocks};

    use super::*;

    /// Cards 1 (tab 10) and 2 (no tab) have alerts; card 3 has none.
    fn alerted() -> DashboardLocks {
        let card = |widget_id, tab_id| AlertCard { widget_id, tab_id };
        DashboardLocks {
            public_link: false,
            schedule: false,
            admin_sql: false,
            alert_cards: vec![card(1, Some(10)), card(2, None)],
        }
    }

    fn locks(public_link: bool, schedule: bool, alerts: bool) -> DashboardLocks {
        DashboardLocks {
            public_link,
            schedule,
            admin_sql: false,
            alert_cards: if alerts {
                alerted().alert_cards
            } else {
                Vec::new()
            },
        }
    }

    #[test]
    fn only_a_public_link_locks_editing_and_all_three_lock_deleting() {
        use Lock::{Alerts, PublicLink, Schedules};
        // Link, schedule, alerts; editing, deleting.
        type Case = (bool, bool, bool, Option<Lock>, Option<Lock>);
        let cases: [Case; 8] = [
            (false, false, false, None, None),
            (true, false, false, Some(PublicLink), Some(PublicLink)),
            (false, true, false, None, Some(Schedules)),
            (false, false, true, None, Some(Alerts)),
            // The first reason named is the one to clear first.
            (true, true, true, Some(PublicLink), Some(PublicLink)),
            (false, true, true, None, Some(Alerts)),
            (true, true, false, Some(PublicLink), Some(PublicLink)),
            (true, false, true, Some(PublicLink), Some(PublicLink)),
        ];
        for (link, schedule, alerts, edit, delete) in cases {
            let set = locks(link, schedule, alerts);
            assert_eq!(edit_lock(Role::Viewer, &set), edit, "{set:?}");
            assert_eq!(delete_lock(Role::Viewer, &set), delete, "{set:?}");
            assert_eq!(edit_lock(Role::Admin, &set), None);
            assert_eq!(delete_lock(Role::Admin, &set), None);
            // Moving is locked by what locks deleting.
            assert_eq!(move_locked(Role::Viewer, &set), delete.is_some());
            assert!(!move_locked(Role::Admin, &set));
        }
    }

    #[test]
    fn saved_filters_are_locked_by_the_admins_sql_an_alert_or_a_report() {
        let sql = |set: DashboardLocks| DashboardLocks {
            admin_sql: true,
            ..set
        };
        for (set, locked) in [
            (locks(false, false, false), false),
            // A public link locks the whole dashboard by itself.
            (locks(true, false, false), false),
            (sql(locks(false, false, false)), true),
            (locks(false, true, false), true),
            (locks(false, false, true), true),
        ] {
            assert_eq!(filters_locked(Role::Viewer, &set), locked, "{set:?}");
            assert!(!filters_locked(Role::Admin, &set));
        }
    }

    fn filter(name: &str) -> DashboardFilter {
        DashboardFilter {
            name: name.to_owned(),
            label: name.to_owned(),
            kind: FilterKind::Text,
            multiple: true,
            allowed_values: Vec::new(),
            values_query: None,
            range_to: None,
        }
    }

    fn queried(name: &str) -> DashboardFilter {
        DashboardFilter {
            values_query: Some(ValuesQuery {
                project_id: 1,
                sql: "SELECT 1".to_owned(),
            }),
            ..filter(name)
        }
    }

    #[test]
    fn the_admins_sql_keeps_the_dashboard_in_its_folder() {
        let set = DashboardLocks {
            admin_sql: true,
            ..locks(false, false, false)
        };
        assert!(move_locked(Role::Viewer, &set));
        assert!(!move_locked(Role::Admin, &set));
        assert_eq!(delete_lock(Role::Viewer, &set), None);
    }

    #[test]
    fn a_new_filter_the_admins_sql_names_is_locked() {
        let sql = DashboardLocks {
            admin_sql: true,
            ..locks(false, false, false)
        };
        let written = [
            "SELECT 1 [[WHERE a = {{ region }}]]".to_owned(),
            "SELECT 2 WHERE b IN ({{branch}})".to_owned(),
        ];
        let saved = [filter("city")];
        let add = |set: &DashboardLocks, name: &str| {
            let sent = [filter("city"), filter(name)];
            assert!(!filter_change_locked(
                Role::Admin,
                set,
                &saved,
                &sent,
                &written
            ));
            filter_change_locked(Role::Viewer, set, &saved, &sent, &written)
        };
        assert!(add(&sql, "region") && add(&sql, "branch"));
        assert!(!add(&sql, "town"));
        // Without the admin's SQL, `written` is the builder's own.
        assert!(!add(&locks(false, true, false), "region"));
        // A saved filter the SQL names stays as it is, and is no new one.
        let named = [filter("region")];
        let kept = [filter("region"), filter("town")];
        assert!(!filter_change_locked(
            Role::Viewer,
            &sql,
            &named,
            &kept,
            &written
        ));
    }

    #[test]
    fn a_locked_filter_is_neither_changed_nor_removed() {
        let (free, held) = (locks(false, false, false), locks(false, true, false));
        let saved = [filter("city"), queried("branch")];
        let change = |set: &DashboardLocks, sent: &[DashboardFilter]| {
            assert!(!filter_change_locked(Role::Admin, set, &saved, sent, &[]));
            filter_change_locked(Role::Viewer, set, &saved, sent, &[])
        };
        // Sent without its query, as someone who may not write it sends it,
        // added to, and in another order.
        let kept = [filter("new"), filter("branch"), filter("city")];
        assert!(!change(&held, &kept) && !change(&free, &kept));
        let mut relabelled = filter("city");
        relabelled.label = "Town".to_owned();
        let without = [filter("branch")];
        for sent in [&[relabelled.clone(), filter("branch")][..], &without] {
            assert!(change(&held, sent), "{sent:?}");
            assert!(!change(&free, sent), "{sent:?}");
        }
        let mut other = filter("branch");
        other.multiple = false;
        // The filter with a query is locked whatever stands on the dashboard.
        for sent in [&[filter("city"), other][..], &[filter("city")]] {
            assert!(change(&held, sent) && change(&free, sent), "{sent:?}");
        }
    }

    #[test]
    fn a_rows_source_keeps_its_database() {
        let rows = Some("SELECT 1");
        assert!(database_locked(Role::Viewer, rows, Some(1), Some(2)));
        assert!(database_locked(Role::Viewer, rows, Some(1), None));
        assert!(!database_locked(Role::Viewer, rows, Some(1), Some(1)));
        assert!(!database_locked(Role::Viewer, None, Some(1), Some(2)));
        assert!(!database_locked(Role::Admin, rows, Some(1), Some(2)));
    }

    #[test]
    fn an_alert_locks_its_card_and_the_tab_that_would_take_it() {
        let set = alerted();
        let locked: Vec<i64> = (1..=3)
            .filter(|&card| card_locked(Role::Viewer, &set, card))
            .collect();
        assert_eq!(locked, [1, 2]);
        assert!(tab_delete_locked(Role::Viewer, &set, 10));
        assert!(!tab_delete_locked(Role::Viewer, &set, 11));
        for card in 1..=3 {
            assert!(!card_locked(Role::Admin, &set, card));
        }
        assert!(!tab_delete_locked(Role::Admin, &set, 10));
    }

    #[test]
    fn a_lock_is_named_as_the_contract_names_it() {
        let named = [Lock::PublicLink, Lock::Alerts, Lock::Schedules].map(|lock| {
            let text = serde_json::to_value(lock).unwrap();
            text.as_str().unwrap().to_owned()
        });
        assert_eq!(named, ["public_link", "alerts", "schedules"]);
    }

    #[test]
    fn a_lock_is_refused_with_its_own_code() {
        assert!(require_unlocked(false).is_ok());
        let refused = require_unlocked(true).unwrap_err();
        assert_eq!(refused.code(), "edit_locked");
    }
}
