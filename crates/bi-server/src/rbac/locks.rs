//! Rule 16 of section 7: what an admin set on a dashboard, and the SQL written
//! there on a database someone does not use, hold against whoever else builds
//! there, so that nothing others see or receive, and nothing that SQL leans on,
//! changes silently. An admin is never locked.

use bi_engine::template;
use bi_store::json_fields::{DashboardFilter, ValuesQuery};
use bi_store::models::{Role, UserPermissions};
use bi_store::repos::locks::{DashboardLocks, QuestionLocks};
use serde::Serialize;

use crate::error::AppError;
use crate::rbac::{is_admin, writes_sql};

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

/// The lock on a saved question: what a dashboard shows to people with no
/// account, and what an alert watches, is not changed from the question
/// either, whether or not the user sees that dashboard.
pub fn question_lock(role: Role, set: &QuestionLocks) -> Option<Lock> {
    if is_admin(role) {
        return None;
    }
    set.public_link
        .then_some(Lock::PublicLink)
        .or_else(|| set.alerts.then_some(Lock::Alerts))
}

/// Whether `sent` changes saved filters of a question that are not the user's
/// to change. One who does not use the question's database (`writes` false)
/// changes none of them and adds none. One who does keeps off those whose
/// values come from a database they do not use, as on a dashboard.
pub fn question_filters_locked(
    role: Role,
    perms: &UserPermissions,
    writes: bool,
    saved: &[DashboardFilter],
    sent: &[DashboardFilter],
) -> bool {
    if is_admin(role) {
        return false;
    }
    if writes {
        return filter_change_locked(role, perms, &DashboardLocks::default(), saved, sent, &[]);
    }
    let uses = |id| writes_sql(role, perms, id);
    saved.len() != sent.len()
        || saved
            .iter()
            .any(|filter| !sent.iter().any(|new| same_filter(new, filter, uses)))
}

/// Cards of the dashboard hold SQL of a database the user does not use.
pub fn foreign_sql(role: Role, perms: &UserPermissions, set: &DashboardLocks) -> bool {
    set.sql_databases
        .iter()
        .any(|&id| !writes_sql(role, perms, id))
}

/// A dashboard that cannot be deleted does not move either: its recipients
/// are judged by the folder it is in. Nor does one holding SQL the user could
/// not write, whose readers are judged the same way.
pub fn move_locked(role: Role, perms: &UserPermissions, set: &DashboardLocks) -> bool {
    delete_lock(role, set).is_some() || foreign_sql(role, perms, set)
}

/// The saved filters are not the user's to change or remove while an alert, a
/// scheduled report or SQL they could not write reads them.
pub fn filters_locked(role: Role, perms: &UserPermissions, set: &DashboardLocks) -> bool {
    !is_admin(role)
        && (set.schedule || !set.alert_cards.is_empty() || foreign_sql(role, perms, set))
}

/// The values query a filter is saved with: the one sent, or, when none is
/// sent, a saved one of a database the user does not use, which is not theirs
/// to remove.
pub fn kept_query<'a>(
    sent: Option<&'a ValuesQuery>,
    saved: Option<&'a ValuesQuery>,
    uses: impl Fn(i64) -> bool,
) -> Option<&'a ValuesQuery> {
    sent.or_else(|| saved.filter(|query| !uses(query.project_id)))
}

/// Whether `sent` changes or removes a saved filter that is locked: any of
/// them while `filters_locked`, and one whose values come from a database the
/// user does not use at any time. Moving one in the list changes none, and
/// neither does adding one, unless SQL of such a database among `written`
/// names it: the new filter would choose what that SQL reads.
pub fn filter_change_locked(
    role: Role,
    perms: &UserPermissions,
    set: &DashboardLocks,
    saved: &[DashboardFilter],
    sent: &[DashboardFilter],
    written: &[String],
) -> bool {
    if is_admin(role) {
        return false;
    }
    let uses = |id| writes_sql(role, perms, id);
    let all = filters_locked(role, perms, set);
    let changed = saved
        .iter()
        .filter(|filter| {
            all || filter
                .values_query
                .as_ref()
                .is_some_and(|query| !uses(query.project_id))
        })
        .any(|filter| !sent.iter().any(|new| same_filter(new, filter, uses)));
    let named = |name: &str| {
        written
            .iter()
            .any(|sql| template::names(sql).any(|read| read == name))
    };
    let added_named = foreign_sql(role, perms, set)
        && sent
            .iter()
            .filter(|new| !saved.iter().any(|old| old.name == new.name))
            .any(|new| named(&new.name));
    changed || added_named
}

/// Whether saving `sent` would leave `saved` as it is.
fn same_filter(
    sent: &DashboardFilter,
    saved: &DashboardFilter,
    uses: impl Fn(i64) -> bool,
) -> bool {
    // Named one by one, so a new field cannot pass unjudged.
    let DashboardFilter {
        name,
        label,
        kind,
        multiple,
        allowed_values,
        default_values,
        values_query,
        range_to,
        depends_on,
    } = sent;
    // A query for a database the user does not use is never saved: it is
    // refused as SQL, which is judged after the lock.
    let query_stays = match values_query {
        Some(query) if !uses(query.project_id) => true,
        sent => {
            kept_query(sent.as_ref(), saved.values_query.as_ref(), uses)
                == saved.values_query.as_ref()
        }
    };
    query_stays
        && default_values == &saved.default_values
        && depends_on == &saved.depends_on
        && (name, label, kind, multiple, allowed_values, range_to)
            == (
                &saved.name,
                &saved.label,
                &saved.kind,
                &saved.multiple,
                &saved.allowed_values,
                &saved.range_to,
            )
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

/// Linked filters, metrics and period comparisons check their reader on every
/// run, and a public link or mail has none. This is no edit lock: it holds
/// for an admin too, who can delete what stands in the way.
pub fn require_unshared(shared: bool) -> Result<(), AppError> {
    if shared {
        Err(AppError::BoardShared)
    } else {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::FilterKind;
    use bi_store::models::DatabaseGrant;
    use bi_store::repos::locks::AlertCard;

    use super::*;

    /// A viewer who uses the databases `used`.
    fn using(used: &[i64]) -> UserPermissions {
        UserPermissions {
            databases: used
                .iter()
                .map(|&project_id| DatabaseGrant {
                    builder_only: false,
                    project_id,
                    is_active: true,
                })
                .collect(),
            ..UserPermissions::default()
        }
    }

    /// Cards 1 (tab 10) and 2 (no tab) have alerts; card 3 has none.
    fn alerted() -> DashboardLocks {
        let card = |widget_id, tab_id| AlertCard { widget_id, tab_id };
        DashboardLocks {
            alert_cards: vec![card(1, Some(10)), card(2, None)],
            ..DashboardLocks::default()
        }
    }

    fn locks(public_link: bool, schedule: bool, alerts: bool) -> DashboardLocks {
        DashboardLocks {
            public_link,
            schedule,
            sql_databases: Vec::new(),
            alert_cards: if alerts {
                alerted().alert_cards
            } else {
                Vec::new()
            },
        }
    }

    /// SQL on databases 1 and 2.
    fn written_sql(set: DashboardLocks) -> DashboardLocks {
        DashboardLocks {
            sql_databases: vec![1, 2],
            ..set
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
        let nothing = using(&[]);
        for (link, schedule, alerts, edit, delete) in cases {
            let set = locks(link, schedule, alerts);
            assert_eq!(edit_lock(Role::Viewer, &set), edit, "{set:?}");
            assert_eq!(delete_lock(Role::Viewer, &set), delete, "{set:?}");
            assert_eq!(edit_lock(Role::Admin, &set), None);
            assert_eq!(delete_lock(Role::Admin, &set), None);
            // Moving is locked by what locks deleting.
            assert_eq!(move_locked(Role::Viewer, &nothing, &set), delete.is_some());
            assert!(!move_locked(Role::Admin, &nothing, &set));
        }
    }

    #[test]
    fn sql_of_a_database_not_used_keeps_the_dashboard_in_its_folder() {
        let set = written_sql(locks(false, false, false));
        for (used, locked) in [
            (&[][..], true),
            (&[1], true),
            (&[2, 3], true),
            (&[1, 2], false),
        ] {
            let perms = using(used);
            assert_eq!(foreign_sql(Role::Viewer, &perms, &set), locked, "{used:?}");
            assert_eq!(move_locked(Role::Viewer, &perms, &set), locked, "{used:?}");
            assert_eq!(delete_lock(Role::Viewer, &set), None);
        }
        assert!(!move_locked(Role::Admin, &using(&[]), &set));
        // A database that is off is not used, granted or not.
        let mut off = using(&[1, 2]);
        off.databases[1].is_active = false;
        assert!(foreign_sql(Role::Viewer, &off, &set));
    }

    #[test]
    fn saved_filters_are_locked_by_sql_not_theirs_an_alert_or_a_report() {
        let both = using(&[1, 2]);
        let neither = using(&[]);
        for (set, perms, locked) in [
            (locks(false, false, false), &neither, false),
            // A public link locks the whole dashboard by itself.
            (locks(true, false, false), &neither, false),
            (written_sql(locks(false, false, false)), &neither, true),
            (written_sql(locks(false, false, false)), &both, false),
            (locks(false, true, false), &both, true),
            (locks(false, false, true), &both, true),
        ] {
            assert_eq!(filters_locked(Role::Viewer, perms, &set), locked, "{set:?}");
            assert!(!filters_locked(Role::Admin, perms, &set));
        }
    }

    fn filter(name: &str) -> DashboardFilter {
        DashboardFilter {
            name: name.to_owned(),
            label: name.to_owned(),
            kind: FilterKind::Text,
            multiple: true,
            allowed_values: Vec::new(),
            default_values: Vec::new(),
            values_query: None,
            range_to: None,
            depends_on: None,
        }
    }

    fn query(project_id: i64, sql: &str) -> ValuesQuery {
        ValuesQuery {
            project_id,
            sql: sql.to_owned(),
        }
    }

    fn queried(name: &str, project_id: i64, sql: &str) -> DashboardFilter {
        DashboardFilter {
            values_query: Some(query(project_id, sql)),
            depends_on: None,
            ..filter(name)
        }
    }

    #[test]
    fn a_new_filter_that_sql_not_theirs_names_is_locked() {
        let sql = written_sql(locks(false, false, false));
        let written = [
            "SELECT 1 [[WHERE a = {{ region }}]]".to_owned(),
            "SELECT 2 WHERE b IN ({{branch}})".to_owned(),
        ];
        let saved = [filter("city")];
        let add = |perms: &UserPermissions, set: &DashboardLocks, name: &str| {
            let sent = [filter("city"), filter(name)];
            assert!(!filter_change_locked(
                Role::Admin,
                perms,
                set,
                &saved,
                &sent,
                &written
            ));
            filter_change_locked(Role::Viewer, perms, set, &saved, &sent, &written)
        };
        let neither = using(&[]);
        assert!(add(&neither, &sql, "region") && add(&neither, &sql, "branch"));
        assert!(!add(&neither, &sql, "town"));
        // Without SQL that is not theirs, `written` is their own.
        assert!(!add(&neither, &locks(false, true, false), "region"));
        assert!(!add(&using(&[1, 2]), &sql, "region"));
        // A saved filter the SQL names stays as it is, and is no new one.
        let named = [filter("region")];
        let kept = [filter("region"), filter("town")];
        assert!(!filter_change_locked(
            Role::Viewer,
            &neither,
            &sql,
            &named,
            &kept,
            &written
        ));
    }

    #[test]
    fn a_locked_filter_is_neither_changed_nor_removed() {
        let (free, held) = (locks(false, false, false), locks(false, true, false));
        let saved = [filter("city"), queried("branch", 1, "SELECT 1")];
        let change = |used: &[i64], set: &DashboardLocks, sent: &[DashboardFilter]| {
            let perms = using(used);
            assert!(!filter_change_locked(
                Role::Admin,
                &perms,
                set,
                &saved,
                sent,
                &[]
            ));
            filter_change_locked(Role::Viewer, &perms, set, &saved, sent, &[])
        };
        // Sent without its query, as someone who does not use its database
        // sends it, added to, and in another order.
        let kept = [filter("new"), filter("branch"), filter("city")];
        assert!(!change(&[], &held, &kept) && !change(&[], &free, &kept));
        let mut relabelled = filter("city");
        relabelled.label = "Town".to_owned();
        let without = [filter("branch")];
        for sent in [&[relabelled.clone(), filter("branch")][..], &without] {
            assert!(change(&[], &held, sent), "{sent:?}");
            assert!(!change(&[], &free, sent), "{sent:?}");
        }
        let mut other = filter("branch");
        other.multiple = false;
        // The filter of a database they do not use is locked whatever stands
        // on the dashboard, and theirs once they use it.
        for sent in [&[filter("city"), other][..], &[filter("city")]] {
            assert!(
                change(&[], &held, sent) && change(&[], &free, sent),
                "{sent:?}"
            );
            assert!(!change(&[1], &free, sent), "{sent:?}");
        }
        // A user of its database changes or drops its query, unless a report
        // reads it.
        for sent in [
            [filter("city"), queried("branch", 1, "SELECT 2")],
            [filter("city"), filter("branch")],
        ] {
            assert!(!change(&[1], &free, &sent), "{sent:?}");
            assert!(change(&[1], &held, &sent), "{sent:?}");
        }
        let same = [filter("city"), queried("branch", 1, "SELECT 1")];
        assert!(!change(&[1], &held, &same));
        // A query for a database they do not use is refused as SQL, not here.
        let foreign = [filter("city"), queried("branch", 2, "SELECT 2")];
        assert!(!change(&[], &held, &foreign));
        // One of their own in place of one that is not theirs is a change.
        let replaced = [filter("city"), queried("branch", 2, "SELECT 2")];
        assert!(change(&[2], &free, &replaced));
    }

    #[test]
    fn a_filter_with_a_hidden_query_must_keep_its_parent() {
        let perms = using(&[]);
        let set = DashboardLocks::default();
        let mut saved = [
            queried("city", 1, "SELECT DISTINCT city FROM places"),
            queried("region", 1, "SELECT DISTINCT region FROM places"),
            queried("country", 1, "SELECT DISTINCT country FROM places"),
        ];
        for filter in &mut saved {
            filter.multiple = false;
        }
        let mut sent = saved.clone();
        for filter in &mut sent {
            filter.values_query = None;
        }

        let region = Some("region");
        for (before, after, locked) in [
            (None, None, false),
            (region, region, false),
            (None, region, true),
            (region, None, true),
            (region, Some("country"), true),
        ] {
            saved[0].depends_on = before.map(str::to_owned);
            sent[0].depends_on = after.map(str::to_owned);
            assert_eq!(
                filter_change_locked(Role::Viewer, &perms, &set, &saved, &sent, &[]),
                locked,
                "{before:?} -> {after:?}"
            );
        }
    }

    #[test]
    fn a_query_left_out_is_kept_only_where_it_is_not_theirs_to_remove() {
        let (saved, sent) = (query(1, "SELECT 1"), query(2, "SELECT 2"));
        let uses = |id| id == 2;
        assert_eq!(kept_query(Some(&sent), Some(&saved), uses), Some(&sent));
        assert_eq!(kept_query(None, Some(&saved), uses), Some(&saved));
        assert_eq!(kept_query(None, Some(&saved), |_| true), None);
        assert_eq!(kept_query(None, None, uses), None);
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
