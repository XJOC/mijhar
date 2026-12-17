use super::*;
use serde::de::DeserializeOwned;
use serde_json::{Value, from_str, json, to_value};

fn round_trip<T: DeserializeOwned + Serialize>(value: Value) {
    let parsed: T = serde_json::from_value(value.clone()).unwrap();
    assert_eq!(to_value(parsed).unwrap(), value);
}

fn rejects<T: DeserializeOwned>(raw: &str) {
    assert!(from_str::<T>(raw).is_err(), "accepted {raw}");
}

fn strict<T: DeserializeOwned + Serialize>(value: Value, positional: Value) {
    round_trip::<T>(value.clone());
    rejects::<T>(&positional.to_string());
    rejects::<T>("null");
    let fields = value.as_object().unwrap();
    for (key, item) in fields {
        let mut missing = fields.clone();
        missing.remove(key);
        rejects::<T>(&Value::Object(missing).to_string());
        let duplicate = format!(r#"{{"{key}":{item},{}"#, &value.to_string()[1..]);
        rejects::<T>(&duplicate);
    }
    let mut extra = value;
    extra["extra"] = json!(1);
    rejects::<T>(&extra.to_string());
}

#[test]
fn required_fields_and_named_objects_at_every_level() {
    strict::<TableInput>(json!({"name":"t","columns":["c"]}), json!(["t", ["c"]]));
    strict::<Decision>(
        json!({"role_id":2,"mode":"none"}),
        json!([2, "selected", true, [{"name":"t","columns":["c"]}]]),
    );
    strict::<Draft>(json!({"revision":1,"roles":[]}), json!([1, []]));
    strict::<Preview>(json!({"revision":1,"roles":[]}), json!([1, [], "cursor"]));
    strict::<Confirm>(
        json!({"revision":1,"roles":[],"review":"test","confirm_losses":true}),
        json!([1, [], "test", true]),
    );
    strict::<Revoke>(
        json!({"revision":1,"role_id":2,"remove":"all"}),
        json!([1, 2, "all"]),
    );
    strict::<Suspend>(json!({"revision":1}), json!([1]));
}

#[test]
fn preview_accepts_names_only_and_omits_absent_options() {
    round_trip::<Preview>(json!({"revision":i64::MAX,"next":"cursor","roles":[
        {"role_id":1,"mode":"none"},
        {"role_id":2,"mode":"all","builder_only":false},
        {"role_id":3,"mode":"selected","builder_only":true,
         "tables":[{"name":"t","columns":["c"]}]}
    ]}));
    rejects::<Preview>(r#"{"revision":1,"roles":[[2,"none",null,null]]}"#);
    rejects::<Preview>(r#"{"revision":1,"roles":[],"next":null}"#);
    rejects::<Decision>(r#"{"role_id":2,"mode":"none","builder_only":null}"#);
    rejects::<Decision>(r#"{"role_id":2,"mode":"none","tables":null}"#);
    rejects::<Confirm>(r#"{"revision":1,"roles":[],"review":"test","confirm_losses":1}"#);
}

#[test]
fn both_table_lists_require_named_objects_and_string_columns() {
    let tables = json!([{"name":"t","columns":["c"]}]);
    round_trip::<Revoke>(json!({"revision":1,"role_id":2,"remove":tables}));
    for invalid in [
        r#"[["t",["c"]]]"#,
        r#"[{"name":"t"}]"#,
        r#"[{"name":"t","columns":["c"],"column_type":"int"}]"#,
        r#"[{"name":"t","columns":[{"name":"c","column_type":"int"}]}]"#,
        r#"[{"name":"t","name":"u","columns":["c"]}]"#,
    ] {
        rejects::<Decision>(&format!(
            r#"{{"role_id":2,"mode":"selected","builder_only":true,"tables":{invalid}}}"#
        ));
        rejects::<Revoke>(&format!(
            r#"{{"revision":1,"role_id":2,"remove":{invalid}}}"#
        ));
    }
}

#[test]
fn only_exact_wire_values_are_accepted() {
    for invalid in [r#""All""#, r#"{"all":null}"#, "null", "1", "false"] {
        rejects::<Mode>(invalid);
        rejects::<Remove>(invalid);
    }
    for invalid in [r#""none""#, r#"{"tables":[]}"#, r#"["all"]"#] {
        rejects::<Remove>(invalid);
    }
    for (state, name) in [
        (State::Legacy, "legacy"),
        (State::Protected, "protected"),
        (State::Suspended, "suspended"),
    ] {
        assert_eq!(to_value(state).unwrap(), name);
    }
}

#[test]
fn impact_exposes_only_page_and_total() {
    let impact = Impact {
        items: vec![ImpactItem {
            kind: "role".into(),
            id: 1,
            title: "test".into(),
            role_id: Some(2),
            effect: "hide".into(),
            count: 3,
        }],
        total: 101,
    };
    assert_eq!(
        to_value(impact).unwrap(),
        json!({"items":[
        {"kind":"role","id":1,"title":"test","role_id":2,"effect":"hide","count":3}
    ],"total":101})
    );
}
