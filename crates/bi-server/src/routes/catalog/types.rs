use bi_store::repos::catalog::{Meaning, MetricBindings, MetricFormula, ModelStep};
use serde::{Deserialize, Deserializer, Serialize};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ModelsQuery {
    pub(crate) project_id: i64,
    pub(crate) folder_id: i64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ModelQuery {
    pub(crate) model_id: i64,
    pub(crate) folder_id: i64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Apply<T> {
    pub(crate) review_id: String,
    pub(crate) draft: T,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Review {
    pub(crate) review_id: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ModelDraft {
    pub(crate) question_id: i64,
    pub(crate) project_id: i64,
    pub(crate) folder_id: i64,
    pub(crate) revision: i64,
    pub(crate) name: String,
    pub(crate) description: String,
    pub(crate) grain: String,
    #[serde(deserialize_with = "draft_fields")]
    pub(crate) fields: Vec<FieldDraft>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct FieldDraft {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) key: Option<String>,
    pub(crate) column: String,
    pub(crate) label: String,
    pub(crate) description: String,
    pub(crate) meaning: Meaning,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) unit: Option<String>,
}

fn draft_fields<'de, D: Deserializer<'de>>(de: D) -> Result<Vec<FieldDraft>, D::Error> {
    let fields = Vec::<FieldDraft>::deserialize(de)?;
    if fields.len() > 200 {
        return Err(serde::de::Error::custom("too many model fields"));
    }
    Ok(fields)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Stop {
    pub(crate) id: i64,
    pub(crate) revision: i64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct NewDerived {
    pub(crate) model_id: i64,
    pub(crate) revision: i64,
    pub(crate) folder_id: i64,
    pub(crate) name: String,
    pub(crate) step: ModelStep,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct MetricDraft {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) id: Option<i64>,
    pub(crate) revision: i64,
    pub(crate) model_id: i64,
    pub(crate) name: String,
    pub(crate) formula: MetricFormula,
}

#[derive(Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct MetricReview {
    pub(crate) review_id: String,
    pub(crate) uses: Vec<Impact>,
}

#[derive(Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Impact {
    pub(crate) widget_id: i64,
    pub(crate) dashboard: String,
    pub(crate) scope: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) before: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) after: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) delta: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct NewPlacement {
    pub(crate) metric_id: i64,
    pub(crate) revision: i64,
    pub(crate) dashboard_id: i64,
    #[serde(default)]
    pub(crate) tab_id: Option<i64>,
    pub(crate) title: String,
    pub(crate) bindings: MetricBindings,
}

#[derive(Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Placed {
    pub(crate) widget_id: i64,
}

#[cfg(test)]
mod tests {
    use serde_json::{from_value, json, to_value};

    use super::*;

    #[test]
    fn model_drafts_limit_fields_and_reject_server_owned_stamps() {
        let field = json!({
            "column": "city", "label": "City", "description": "", "meaning": "dimension"
        });
        let mut draft = json!({
            "question_id": 3, "project_id": 1, "folder_id": 2, "revision": 0,
            "name": "Shipments", "description": "", "grain": "One shipment",
            "fields": vec![field.clone(); 200]
        });
        let model = from_value::<ModelDraft>(draft.clone()).unwrap();
        assert_eq!(model.fields.len(), 200);
        assert_eq!(model.fields[0].key, None);
        assert_eq!(model.fields[0].unit, None);
        draft["fields"] = json!(vec![field.clone(); 201]);
        assert!(from_value::<ModelDraft>(draft.clone()).is_err());
        draft["fields"] = json!([field]);
        draft["fields"][0]["stamp"] = json!("client-stamp");
        assert!(from_value::<ModelDraft>(draft).is_err());
    }

    #[test]
    fn applying_a_metric_requires_only_the_review_and_typed_draft() {
        let draft = json!({
            "model_id": 3, "revision": 0, "name": "Net",
            "formula": {"unit": "riyal", "gross": "f1", "returns": "f2"}
        });
        let mut body = json!({"review_id": "review", "draft": draft});
        let approval = from_value::<Apply<MetricDraft>>(body.clone()).unwrap();
        assert_eq!(approval.draft.id, None);
        body["uses"] = json!([]);
        assert!(from_value::<Apply<MetricDraft>>(body).is_err());
        assert!(from_value::<Review>(json!({"review_id": "r", "draft": draft})).is_err());
    }

    #[test]
    fn impact_keeps_exact_amounts_and_omits_unavailable_values() {
        let impact = Impact {
            widget_id: 4,
            dashboard: "Sales".into(),
            scope: "East".into(),
            before: None,
            after: Some("9007199254740993.50".into()),
            delta: None,
        };
        assert_eq!(
            to_value(impact).unwrap(),
            json!({
                "widget_id": 4, "dashboard": "Sales", "scope": "East",
                "after": "9007199254740993.50"
            })
        );
    }
}
