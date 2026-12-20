//! A Metabase dashboard's filters as mijhar dashboard filters: one for each
//! variable the moved cards use.

use std::borrow::Borrow;

use bi_store::json_fields::{DashboardFilter, pairing_is_valid};

use crate::classify::{CardVariable, NativeCard, RangeEnd};
use crate::export::{DashCard, Dashboard};
use crate::filter_defaults::{self, Binding};
use crate::filter_values::{self, Source, ValueNotes};

/// A dashboard's filters with what did not carry over cleanly.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Filters {
    pub(crate) filters: Vec<DashboardFilter>,
    /// Variables no Metabase filter fills. They still become filters,
    /// because a widget whose variable is undefined cannot run at all.
    pub(crate) unmapped: Vec<String>,
    /// Variables that share a name across cards but not a type, or where
    /// one card takes a list and another a single value; the first card's
    /// filter wins.
    pub(crate) conflicts: Vec<String>,
    /// Metabase filters linked to no SQL variable of a moved card.
    pub(crate) dropped: Vec<String>,
    pub(crate) values: ValueNotes,
    /// `(filter name, Metabase filter id)` for each filter one fills.
    pub(crate) links: Vec<(String, String)>,
}

/// One filter per SQL variable name, labelled with the Metabase filter that
/// fills its tag. Filter values reach a widget by variable name, so a date
/// range Field Filter mapped once in Metabase becomes two filters. The ends
/// of the first range are paired (`range_to`), so the viewer gets one period
/// chip over the two; a dashboard may pair only one.
pub(crate) fn filters<'a>(
    dashboard: &Dashboard,
    cards: &[(&DashCard, impl Borrow<NativeCard<'a>>)],
) -> Filters {
    let mut out = Filters::default();
    let mut used_parameters = Vec::new();
    // Beside `out.filters`: the Metabase filter that fills each one, and
    // what it is bound to across the cards.
    let mut linked: Vec<Binding<'_>> = Vec::new();
    let mut sources: Vec<Source> = Vec::new();
    for (dashcard, native) in cards {
        let native = native.borrow();
        let project_id = native.target.project_id;
        for variable in &native.variables {
            let parameter = match &variable.parameter {
                // A builder question's mapping already named its filter.
                Some(id) => dashboard.parameters.iter().find(|p| &p.id == id),
                None => dashcard
                    .parameter_mappings
                    .iter()
                    .filter(|m| m.tag() == Some(variable.tag.as_str()))
                    .find_map(|m| dashboard.parameters.iter().find(|p| p.id == m.parameter_id)),
            };
            if let Some(at) = out.filters.iter().position(|f| f.name == variable.name) {
                let existing = &out.filters[at];
                let clash =
                    (existing.kind, existing.multiple) != (variable.kind, variable.multiple);
                if clash && !out.conflicts.contains(&variable.name) {
                    out.conflicts.push(variable.name.clone());
                }
                if let Some(p) = parameter {
                    used_parameters.push(p.id.as_str());
                }
                linked[at].join(parameter, variable.range_end, clash);
                sources[at].see(project_id, variable.column.as_ref());
                continue;
            }
            let label = match parameter {
                Some(p) => {
                    used_parameters.push(p.id.as_str());
                    p.name.as_deref().unwrap_or(&variable.label)
                }
                None => {
                    out.unmapped.push(variable.name.clone());
                    variable.label.as_str()
                }
            };
            out.filters.push(new_filter(variable, label));
            linked.push(Binding::new(parameter, variable.range_end));
            let mut source = Source::default();
            source.see(project_id, variable.column.as_ref());
            sources.push(source);
        }
    }
    finish(dashboard, &mut out, &linked, &sources, &used_parameters);
    pair_first_range(&mut out.filters, cards);
    out
}

fn new_filter(variable: &CardVariable, label: &str) -> DashboardFilter {
    DashboardFilter {
        name: variable.name.clone(),
        label: format!("{label}{}", variable.label_suffix),
        kind: variable.kind,
        multiple: variable.multiple,
        allowed_values: Vec::new(),
        default_values: Vec::new(),
        values_query: None,
        range_to: None,
        depends_on: None,
    }
}

/// Writes `range_to` on the start of the first range whose two ends both
/// became filters. Left unpaired when the pair would not be valid.
fn pair_first_range<'a>(
    filters: &mut [DashboardFilter],
    cards: &[(&DashCard, impl Borrow<NativeCard<'a>>)],
) {
    let ends: Vec<_> = cards
        .iter()
        .flat_map(|(_, native)| &native.borrow().variables)
        .filter_map(|v| Some((v.tag.as_str(), v.range_end?, v.name.as_str())))
        .collect();
    let pair = ends.iter().find_map(|&(tag, end, from)| {
        let to = ends
            .iter()
            .find(|&&(other, other_end, _)| other == tag && other_end == RangeEnd::To)?;
        (end == RangeEnd::From).then_some((from, to.2))
    });
    let Some((from, to)) = pair else { return };
    let Some(start) = filters.iter().position(|filter| filter.name == from) else {
        return;
    };
    filters[start].range_to = Some(to.to_owned());
    if !pairing_is_valid(filters) {
        filters[start].range_to = None;
    }
}

/// What each Metabase filter says about its values, and the filters no
/// moved card uses.
fn finish(
    dashboard: &Dashboard,
    out: &mut Filters,
    linked: &[Binding<'_>],
    sources: &[Source],
    used_parameters: &[&str],
) {
    for ((filter, parameter), source) in out.filters.iter_mut().zip(linked).zip(sources) {
        if let Some(parameter) = parameter.parameter {
            filter_values::apply(filter, parameter, source, &mut out.values);
        }
    }
    filter_defaults::apply(
        &dashboard.parameters,
        linked,
        &mut out.filters,
        &mut out.values,
    );
    out.links = out
        .filters
        .iter()
        .zip(linked)
        .filter_map(|(filter, parameter)| {
            Some((filter.name.clone(), parameter.parameter?.id.clone()))
        })
        .collect();
    out.dropped = dashboard
        .parameters
        .iter()
        .filter(|p| !used_parameters.contains(&p.id.as_str()))
        .map(|p| p.name.clone().unwrap_or_else(|| p.id.clone()))
        .collect();
}

#[cfg(test)]
mod tests {
    use std::sync::LazyLock;

    use bi_store::json_fields::FilterKind;
    use serde_json::json;

    use super::*;
    use crate::classify::Target;
    use crate::export::Card;

    static SHOP: Target = Target::mysql(1, String::new(), String::new());

    static BLANK: LazyLock<Card> =
        LazyLock::new(|| serde_json::from_value(json!({"id": 1, "name": "c"})).unwrap());

    fn with(variables: Vec<CardVariable>) -> NativeCard<'static> {
        NativeCard {
            card: &BLANK,
            sql: "SELECT 1".into(),
            variables,
            field_filters: 0,
            field_filter_in_block: false,
            field_filter_aliased: false,
            database: 2,
            target: &SHOP,
            builder: None,
            question: None,
        }
    }

    fn native(variables: &[(&str, FilterKind)]) -> NativeCard<'static> {
        with(
            variables
                .iter()
                .map(|(name, kind)| CardVariable::plain(name, *kind, format!("{name} label")))
                .collect(),
        )
    }

    /// What `field_filter` makes of a date range Field Filter.
    fn range(tag: &str) -> Vec<CardVariable> {
        [("from", " (من)"), ("to", " (إلى)")]
            .map(|(end, label_suffix)| CardVariable {
                tag: tag.to_owned(),
                label_suffix,
                range_end: Some(if end == "from" {
                    RangeEnd::From
                } else {
                    RangeEnd::To
                }),
                ..CardVariable::plain(&format!("{tag}_{end}"), FilterKind::Date, "When".to_owned())
            })
            .into()
    }

    fn list(name: &str) -> CardVariable {
        CardVariable {
            multiple: true,
            ..CardVariable::plain(name, FilterKind::Text, format!("{name} label"))
        }
    }

    fn dashcard(value: serde_json::Value) -> DashCard {
        serde_json::from_value(value).unwrap()
    }

    fn dashboard(value: serde_json::Value) -> Dashboard {
        serde_json::from_value(value).unwrap()
    }

    fn filter(name: &str, label: &str, kind: FilterKind, multiple: bool) -> DashboardFilter {
        DashboardFilter {
            name: name.to_owned(),
            label: label.to_owned(),
            kind,
            multiple,
            allowed_values: vec![],
            default_values: Vec::new(),
            values_query: None,
            range_to: None,
            depends_on: None,
        }
    }

    #[test]
    fn a_mapped_filter_takes_the_metabase_label() {
        let board = dashboard(json!({
            "id": 1, "name": "d",
            "parameters": [{"id": "p1", "name": "Status"}, {"id": "p2", "name": "Unused"}]
        }));
        let mapped = dashcard(json!({"card_id": 1, "parameter_mappings": [
            {"parameter_id": "p1", "target": ["variable", ["template-tag", "status"]]}
        ]}));
        let cards = [(&mapped, native(&[("status", FilterKind::Text)]))];
        let out = filters(&board, &cards);
        assert_eq!(
            out.filters,
            [DashboardFilter {
                name: "status".to_owned(),
                label: "Status".to_owned(),
                kind: FilterKind::Text,
                multiple: false,
                allowed_values: vec![],
                default_values: Vec::new(),
                values_query: None,
                range_to: None,
                depends_on: None,
            }]
        );
        assert_eq!(out.dropped, ["Unused"]);
        assert!(out.unmapped.is_empty() && out.conflicts.is_empty());
    }

    #[test]
    fn a_metabase_filter_without_a_name_takes_the_variable_label() {
        let board =
            dashboard(json!({"id": 1, "name": "d", "parameters": [{"id": "p1"}, {"id": "p2"}]}));
        let mapped = dashcard(json!({"card_id": 1, "parameter_mappings": [
            {"parameter_id": "p1", "target": ["variable", ["template-tag", "status"]]}
        ]}));
        let out = filters(
            &board,
            &[(&mapped, native(&[("status", FilterKind::Text)]))],
        );
        assert_eq!(out.filters[0].label, "status label");
        assert!(out.unmapped.is_empty());
        assert_eq!(out.dropped, ["p2"]);
    }

    #[test]
    fn an_unnamed_mapped_range_keeps_both_variable_label_suffixes() {
        let board = dashboard(json!({"id": 1, "name": "d", "parameters": [{"id": "p1"}]}));
        let mapped = dashcard(json!({"card_id": 1, "parameter_mappings": [
            {"parameter_id": "p1", "target": ["dimension", ["template-tag", "created"]]}
        ]}));
        let out = filters(&board, &[(&mapped, with(range("created")))]);
        assert_eq!(out.filters[0].label, "When (من)");
        assert_eq!(out.filters[1].label, "When (إلى)");
        assert!(out.unmapped.is_empty() && out.dropped.is_empty());
    }

    #[test]
    fn an_unmapped_variable_still_gets_a_filter() {
        let board = dashboard(json!({"id": 1, "name": "d"}));
        let bare = dashcard(json!({"card_id": 1}));
        let cards = [(&bare, native(&[("since", FilterKind::Date)]))];
        let out = filters(&board, &cards);
        assert_eq!(out.filters[0].label, "since label");
        assert_eq!(out.unmapped, ["since"]);
    }

    #[test]
    fn a_shared_variable_becomes_one_filter_and_type_clashes_are_listed() {
        let board =
            dashboard(json!({"id": 1, "name": "d", "parameters": [{"id": "p", "name": "Id"}]}));
        let mapping =
            json!([{"parameter_id": "p", "target": ["variable", ["template-tag", "id"]]}]);
        let first = dashcard(json!({"card_id": 1, "parameter_mappings": mapping}));
        let second = dashcard(json!({"card_id": 2, "parameter_mappings": mapping}));
        let cards = [
            (&first, native(&[("id", FilterKind::Number)])),
            (&second, native(&[("id", FilterKind::Text)])),
        ];
        let out = filters(&board, &cards);
        assert_eq!(out.filters.len(), 1);
        assert_eq!(out.filters[0].kind, FilterKind::Number);
        assert_eq!(out.conflicts, ["id"]);
        assert!(out.dropped.is_empty());
    }

    #[test]
    fn a_range_mapped_to_two_cards_becomes_two_filters_and_text_a_list() {
        let board = dashboard(json!({"id": 1, "name": "d", "parameters": [
            {"id": "p1", "name": "Created"}, {"id": "p2", "name": "Status"}]}));
        let first = dashcard(json!({"card_id": 1, "parameter_mappings": [
            {"parameter_id": "p1", "target": ["dimension", ["template-tag", "created"]]},
            {"parameter_id": "p2", "target": ["dimension", ["template-tag", "status"]]}]}));
        let second = dashcard(json!({"card_id": 2, "parameter_mappings": [
            {"parameter_id": "p1",
             "target": ["dimension", ["template-tag", "created"], {"stage-number": 0}]}]}));
        let mut first_variables = range("created");
        first_variables.push(list("status"));
        let cards = [
            (&first, with(first_variables)),
            (&second, with(range("created"))),
        ];
        let out = filters(&board, &cards);
        assert_eq!(
            out.filters,
            [
                DashboardFilter {
                    range_to: Some("created_to".to_owned()),
                    depends_on: None,
                    ..filter("created_from", "Created (من)", FilterKind::Date, false)
                },
                filter("created_to", "Created (إلى)", FilterKind::Date, false),
                filter("status", "Status", FilterKind::Text, true),
            ]
        );
        assert!(out.unmapped.is_empty() && out.conflicts.is_empty() && out.dropped.is_empty());
    }

    #[test]
    fn only_the_first_range_of_a_dashboard_is_paired() {
        let board = dashboard(json!({"id": 1, "name": "d"}));
        let bare = dashcard(json!({"card_id": 1}));
        let mut variables = range("created");
        variables.extend(range("shipped"));
        let out = filters(&board, &[(&bare, with(variables))]);
        let pairs: Vec<_> = out
            .filters
            .iter()
            .map(|f| (f.name.as_str(), f.range_to.as_deref()))
            .collect();
        assert_eq!(
            pairs,
            [
                ("created_from", Some("created_to")),
                ("created_to", None),
                ("shipped_from", None),
                ("shipped_to", None),
            ]
        );
    }

    #[test]
    fn plain_date_variables_are_not_a_range_and_stay_unpaired() {
        let board = dashboard(json!({"id": 1, "name": "d"}));
        let bare = dashcard(json!({"card_id": 1}));
        let out = filters(
            &board,
            &[(
                &bare,
                native(&[
                    ("date_from", FilterKind::Date),
                    ("date_to", FilterKind::Date),
                ]),
            )],
        );
        assert!(out.filters.iter().all(|f| f.range_to.is_none()));
    }

    #[test]
    fn an_unmapped_range_keeps_its_end_in_the_label() {
        let board = dashboard(json!({"id": 1, "name": "d"}));
        let bare = dashcard(json!({"card_id": 1}));
        let out = filters(&board, &[(&bare, with(range("created")))]);
        let labels: Vec<_> = out.filters.iter().map(|f| f.label.as_str()).collect();
        assert_eq!(labels, ["When (من)", "When (إلى)"]);
        assert_eq!(out.unmapped, ["created_from", "created_to"]);
    }

    #[test]
    fn a_list_and_a_single_value_clash() {
        let board = dashboard(json!({"id": 1, "name": "d"}));
        let (first, second) = (
            dashcard(json!({"card_id": 1})),
            dashcard(json!({"card_id": 2})),
        );
        let cards = [
            (&first, with(vec![list("status")])),
            (&second, native(&[("status", FilterKind::Text)])),
        ];
        let out = filters(&board, &cards);
        assert!(out.filters[0].multiple);
        assert_eq!(out.conflicts, ["status"]);
    }
}
