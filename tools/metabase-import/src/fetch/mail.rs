//! Alerts and dashboard subscriptions. Metabase answers them with whole
//! records: the Slack channel, the webhook with its address and headers, the
//! creator, the card's results. Nothing is copied whole: each field is built
//! by name, and of a recipient only the email address is read, from an email
//! channel only. The rules are those of `scripts/metabase-export.jq`.

use std::collections::BTreeSet;

use serde_json::{Value, json};

use super::filter::Shape;

/// The value of `key`, or null.
fn at(value: &Value, key: &str) -> Value {
    value.get(key).cloned().unwrap_or(Value::Null)
}

fn text(value: &Value, key: &str) -> Value {
    value
        .get(key)
        .filter(|v| v.is_string())
        .cloned()
        .unwrap_or(Value::Null)
}

fn number(value: &Value, key: &str) -> Value {
    value
        .get(key)
        .filter(|v| v.is_number())
        .cloned()
        .unwrap_or(Value::Null)
}

fn is_true(value: &Value, key: &str) -> bool {
    value.get(key) == Some(&Value::Bool(true))
}

fn is_false(value: &Value, key: &str) -> bool {
    value.get(key) == Some(&Value::Bool(false))
}

/// The items of the list under `key`; none when it is absent or not a list.
fn list<'a>(value: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    value
        .get(key)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
}

/// "channel/email" in the newer API, "email" in the older one.
fn channel_name(channel: &Value) -> &str {
    let name = channel.get("channel_type").and_then(Value::as_str);
    let name = name.unwrap_or("unknown");
    name.strip_prefix("channel/").unwrap_or(name)
}

fn emails<'a>(values: impl IntoIterator<Item = Option<&'a Value>>) -> BTreeSet<String> {
    values
        .into_iter()
        .filter_map(|v| v?.as_str())
        .filter(|address| address.contains('@'))
        .map(str::to_owned)
        .collect()
}

/// The addresses one recipient of the newer API stands for: a user, an
/// address typed by hand, or the members of a group.
fn recipient_emails(recipient: &Value) -> BTreeSet<String> {
    let user = recipient.get("user").and_then(|u| u.get("email"));
    let typed = recipient.get("details").and_then(|d| d.get("value"));
    let members = recipient
        .get("permissions_group")
        .into_iter()
        .flat_map(|group| list(group, "members"))
        .map(|member| member.get("email"));
    emails([user, typed].into_iter().chain(members))
}

/// One channel of the newer API. A recipient that gives no address, such as a
/// group whose members the response does not list, is counted.
fn handler(channel: &Value, schedules: &[Value]) -> Value {
    let kind = channel_name(channel);
    let found: Vec<_> = if kind == "email" {
        list(channel, "recipients").map(recipient_emails).collect()
    } else {
        Vec::new()
    };
    let unresolved = found.iter().filter(|one| one.is_empty()).count();
    let recipients: BTreeSet<String> = found.into_iter().flatten().collect();
    json!({"type": kind, "recipients": recipients, "unresolved": unresolved,
           "schedules": schedules})
}

fn notification_alert(alert: &Value) -> Result<Value, Shape> {
    let schedules: Vec<Value> = list(alert, "subscriptions")
        .filter(|s| s.get("type") == Some(&json!("notification-subscription/cron")))
        .map(|s| json!({"cron": text(s, "cron_schedule")}))
        .collect();
    let payload = at(alert, "payload");
    let card = named_card(at(&payload, "card_id"))?;
    let channels: Vec<Value> = list(alert, "handlers")
        .filter(|h| !is_false(h, "active"))
        .map(|h| handler(h, &schedules))
        .collect();
    Ok(json!({"id": at(alert, "id"), "card_id": card,
              "condition": text(&payload, "send_condition"),
              "send_once": is_true(&payload, "send_once"), "channels": channels}))
}

fn named_card(id: Value) -> Result<Value, Shape> {
    match id {
        Value::Null | Value::Bool(false) => Err(Shape("an alert names no card".to_owned())),
        id => Ok(id),
    }
}

/// The newer list also holds Metabase's own mails: those give `None`.
pub(super) fn from_notification(alert: &Value) -> Result<Option<Value>, Shape> {
    let of_a_card = alert.get("payload_type") == Some(&json!("notification/card"));
    if !of_a_card || is_false(alert, "active") {
        return Ok(None);
    }
    notification_alert(alert).map(Some)
}

/// One channel of the older API, with its own schedule.
fn pulse_channel(channel: &Value) -> Value {
    let kind = channel_name(channel);
    let recipients = if kind == "email" {
        emails(list(channel, "recipients").map(|r| r.get("email")))
    } else {
        BTreeSet::new()
    };
    json!({"type": kind, "recipients": recipients, "unresolved": 0,
           "schedules": [{"every": text(channel, "schedule_type"),
                          "hour": number(channel, "schedule_hour"),
                          "day": text(channel, "schedule_day"),
                          "frame": text(channel, "schedule_frame")}]})
}

fn pulse_channels(pulse: &Value) -> Vec<Value> {
    list(pulse, "channels")
        .filter(|channel| !is_false(channel, "enabled"))
        .map(pulse_channel)
        .collect()
}

pub(super) fn from_legacy_alert(alert: &Value) -> Result<Option<Value>, Shape> {
    if is_true(alert, "archived") {
        return Ok(None);
    }
    let card = named_card(at(&at(alert, "card"), "id"))?;
    let condition = if alert.get("alert_condition") == Some(&json!("rows")) {
        "has_result"
    } else if is_true(alert, "alert_above_goal") {
        "goal_above"
    } else {
        "goal_below"
    };
    Ok(Some(
        json!({"id": at(alert, "id"), "card_id": card, "condition": condition,
                   "send_once": is_true(alert, "alert_first_only"),
                   "channels": pulse_channels(alert)}),
    ))
}

/// A filter value is text, a number or a list of them.
fn filter_value(value: Value) -> Value {
    let scalar = |v: &Value| v.is_string() || v.is_number() || v.is_boolean();
    match value {
        Value::Array(items) => Value::Array(items.into_iter().filter(scalar).collect()),
        value if scalar(&value) => value,
        _ => Value::Null,
    }
}

pub(super) fn from_subscription(pulse: &Value) -> Result<Option<Value>, Shape> {
    if is_true(pulse, "archived") {
        return Ok(None);
    }
    let parameters: Vec<Value> = list(pulse, "parameters")
        .map(|p| json!({"id": at(p, "id"), "value": filter_value(at(p, "value"))}))
        .collect();
    let attached = |key: &str| list(pulse, "cards").any(|card| is_true(card, key));
    Ok(Some(json!({
        "id": at(pulse, "id"),
        "name": text(pulse, "name"),
        "dashboard_id": number(pulse, "dashboard_id"),
        "parameters": parameters,
        "channels": pulse_channels(pulse),
        "skip_if_empty": is_true(pulse, "skip_if_empty"),
        "csv": attached("include_csv"),
        "xlsx": attached("include_xls"),
    })))
}
