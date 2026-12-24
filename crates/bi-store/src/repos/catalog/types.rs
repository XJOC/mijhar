use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Model {
    pub id: i64,
    pub question_id: i64,
    pub project_id: i64,
    pub revision: i64,
    pub active: bool,
    pub definition: ModelDefinition,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModelDefinition {
    pub name: String,
    pub description: String,
    pub grain: String,
    pub row_stamp: String,
    pub fields: Vec<ModelField>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModelField {
    pub key: String,
    pub column: String,
    pub label: String,
    pub description: String,
    pub data_type: String,
    pub meaning: Meaning,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    pub stamp: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Meaning {
    Identifier,
    Dimension,
    Date,
    Quantity,
    Money,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModelQuestion {
    pub id: i64,
    pub model_id: i64,
    pub folder_id: i64,
    pub name: String,
    pub step: ModelStep,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModelStep {
    pub operation: Operation,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub field: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_field: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter_value: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Operation {
    Count,
    Sum,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Metric {
    pub id: i64,
    pub model_id: i64,
    pub revision: i64,
    pub name: String,
    pub formula: MetricFormula,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MetricFormula {
    pub unit: String,
    pub gross: String,
    pub returns: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub discounts: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MetricUse {
    pub widget_id: i64,
    pub metric_id: i64,
    pub bindings: MetricBindings,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MetricBindings {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch_field: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch_value: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date_field: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn references_have_no_hidden_query_or_alternate_operation() {
        let step: ModelStep = serde_json::from_str(r#"{"operation":"count"}"#).unwrap();
        assert_eq!(step.operation, Operation::Count);
        assert_eq!(
            serde_json::to_string(&step).unwrap(),
            r#"{"operation":"count"}"#
        );
        assert!(serde_json::from_str::<ModelStep>(r#"{"operation":"Count"}"#).is_err());
        assert!(serde_json::from_str::<ModelStep>(r#"{"operation":"count","sql":""}"#).is_err());
        assert!(serde_json::from_str::<MetricBindings>(r#"{"project_id":2}"#).is_err());
        let formula = r#"{"unit":"riyal","gross":"a","returns":"b","expression":"x"}"#;
        assert!(serde_json::from_str::<MetricFormula>(formula).is_err());
        let field = r#"{"key":"a","column":"n","label":"N","description":"number",
            "data_type":"int","meaning":"identifier","stamp":"s","query":""}"#;
        assert!(serde_json::from_str::<ModelField>(field).is_err());
    }
}
