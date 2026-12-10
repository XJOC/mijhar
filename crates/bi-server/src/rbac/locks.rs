//! Rule 16 of section 7: what an admin set on a dashboard holds against anyone
//! else who builds there, so that nothing others see or receive changes
//! silently. An admin is never locked.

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
    use bi_store::models::Role;
    use bi_store::repos::locks::{AlertCard, DashboardLocks};

    use super::*;

    /// Cards 1 (tab 10) and 2 (no tab) have alerts; card 3 has none.
    fn alerted() -> DashboardLocks {
        let card = |widget_id, tab_id| AlertCard { widget_id, tab_id };
        DashboardLocks {
            public_link: false,
            schedule: false,
            alert_cards: vec![card(1, Some(10)), card(2, None)],
        }
    }

    fn locks(public_link: bool, schedule: bool, alerts: bool) -> DashboardLocks {
        DashboardLocks {
            public_link,
            schedule,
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
        }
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
