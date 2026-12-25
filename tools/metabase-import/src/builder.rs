//! A question built in the query builder, on a dashboard: its SQL comes from
//! the translator, and the dashboard's filters mapped to its columns become
//! optional blocks in that SQL, so the card moves like a SQL card.

use std::borrow::Cow;

use bi_store::builder::BuilderDef;
use bi_store::json_fields::VisualConfig;

use crate::classify::{self, NativeCard, Skip, Targets};
use crate::export::{Card, DashCard, Dashboard, Parameter};
use crate::mbql::{self, Context, Param, ParamKind, Refusal, Unfit};

/// What a translated question returns, for choosing the chart's axes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Output {
    pub(crate) columns: Vec<String>,
    /// How many of the first columns group the rows; the summaries follow.
    pub(crate) breakouts: usize,
    /// Which of those hold dates.
    pub(crate) dates: Vec<bool>,
    pub(crate) aggregations: usize,
    /// Fallback for translations that could not produce a builder definition.
    pub(crate) non_additive_alias: Option<String>,
    /// The question as the builder writes it, or why it cannot. The card's
    /// SQL is the translator's either way.
    pub(crate) definition: Result<BuilderDef, Unfit>,
}

pub(crate) fn classify<'a>(
    card: &'a Card,
    dashcard: &DashCard,
    dashboard: &Dashboard,
    ctx: &Context<'_>,
    targets: &'a Targets,
) -> Result<NativeCard<'a>, Skip> {
    // The database first: an unmapped one is the reason to report.
    classify::mapped_database(card, targets)?;
    let params = params(dashcard, dashboard).map_err(Skip::Builder)?;
    translate(card, &params, ctx, targets)
}

/// The card with `params` as the optional blocks of its SQL, checked as a
/// SQL card is.
pub(crate) fn translate<'a>(
    card: &'a Card,
    params: &[Param],
    ctx: &Context<'_>,
    targets: &'a Targets,
) -> Result<NativeCard<'a>, Skip> {
    let (database, target) = classify::mapped_database(card, targets)?;
    if let Some(destination) = target.unsupported_translation_target() {
        return Err(Skip::Builder(Refusal::Destination(destination)));
    }
    let translated = mbql::translate(ctx, card, params).map_err(Skip::Builder)?;
    classify::check_sql(&translated.sql, &translated.variables, target)?;
    let columns = translated.columns.unwrap_or_default();
    let groups = columns.iter().take(translated.breakouts);
    let dates = groups.map(|column| column.ty.is_temporal()).collect();
    Ok(NativeCard {
        card,
        sql: Cow::Owned(translated.sql),
        variables: translated.variables,
        field_filters: 0,
        field_filter_in_block: false,
        field_filter_aliased: false,
        database,
        target,
        builder: Some(Output {
            columns: columns.into_iter().map(|column| column.name).collect(),
            breakouts: translated.breakouts,
            dates,
            aggregations: translated.aggregations,
            non_additive_alias: if translated.definition.is_err() {
                translated.non_additive_alias
            } else {
                None
            },
            definition: translated.definition,
        }),
        question: None,
    })
}

/// One `Param` per dashboard filter mapped to the card. A mapping whose
/// filter the dashboard does not define is a leftover and is ignored.
pub(crate) fn params(dashcard: &DashCard, dashboard: &Dashboard) -> Result<Vec<Param>, Refusal> {
    let mut out: Vec<Param> = Vec::new();
    for mapping in &dashcard.parameter_mappings {
        let Some(parameter) = dashboard
            .parameters
            .iter()
            .find(|p| p.id == mapping.parameter_id)
        else {
            continue;
        };
        if out.iter().any(|p| p.id == parameter.id) {
            return Err(Refusal::Cannot(
                "one dashboard filter mapped twice on a card",
            ));
        }
        let kind = ParamKind::of(parameter.kind.as_deref())?;
        let label = parameter.name.as_deref().unwrap_or(&parameter.id);
        let name = variable_name(parameter);
        out.push(Param::new(
            &parameter.id,
            &name,
            label,
            kind,
            &mapping.target,
        )?);
    }
    Ok(out)
}

/// The variable's name: the filter's slug when it is a plain word, else its
/// id. A link carries the name, and some names are the page's own.
fn variable_name(parameter: &Parameter) -> String {
    let plain = |s: &str| {
        s.chars().next().is_some_and(|c| c.is_ascii_lowercase())
            && s.chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
            && s.len() <= 40
            && !classify::is_link_param(s)
    };
    match parameter.slug.as_deref() {
        Some(slug) if plain(slug) => slug.to_owned(),
        _ => {
            let id: String = parameter
                .id
                .chars()
                .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
                .collect();
            format!("filter_{id}")
        }
    }
}

/// The chart's axes: the ones Metabase saved when every column they name is
/// in the result, else the first grouping column and the summaries.
pub(crate) fn axes(saved: VisualConfig, output: &Output) -> VisualConfig {
    let names: Vec<&String> = saved.x.iter().chain(&saved.y).collect();
    if !names.is_empty() && names.iter().all(|name| output.columns.contains(name)) {
        return saved;
    }
    let x = if output.breakouts > 0 {
        output.columns.first().cloned()
    } else {
        None
    };
    let y = output
        .columns
        .iter()
        .skip(output.breakouts)
        .take(output.aggregations)
        .cloned()
        .collect();
    VisualConfig { x, y, ..saved }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn output(columns: &[&str], breakouts: usize, aggregations: usize) -> Output {
        Output {
            columns: columns.iter().map(|c| (*c).to_owned()).collect(),
            breakouts,
            dates: vec![false; breakouts],
            aggregations,
            non_additive_alias: None,
            definition: Err(Unfit::Shape("a test question")),
        }
    }

    fn saved(x: Option<&str>, y: &[&str]) -> VisualConfig {
        VisualConfig {
            x: x.map(str::to_owned),
            y: y.iter().map(|c| (*c).to_owned()).collect(),
            ..Default::default()
        }
    }

    #[test]
    fn saved_axes_stay_when_every_name_is_a_column() {
        let out = output(&["status", "count", "sum"], 1, 2);
        let kept = saved(Some("status"), &["sum"]);
        assert_eq!(axes(kept.clone(), &out), kept);
    }

    #[test]
    fn other_axes_become_the_first_grouping_column_and_the_summaries() {
        let out = output(&["month", "status", "count", "sum"], 2, 2);
        let expected = saved(Some("month"), &["count", "sum"]);
        assert_eq!(axes(saved(Some("CREATED_AT"), &["count"]), &out), expected);
        assert_eq!(axes(saved(None, &[]), &out), expected);
        assert_eq!(axes(saved(Some("month"), &["total"]), &out), expected);
    }

    #[test]
    fn rows_without_a_summary_leave_the_axes_to_the_browser() {
        let out = output(&["id", "total"], 0, 0);
        assert_eq!(axes(saved(Some("gone"), &[]), &out), saved(None, &[]));
        let only_summary = output(&["count"], 0, 1);
        assert_eq!(
            axes(saved(None, &[]), &only_summary),
            saved(None, &["count"])
        );
    }

    fn parameter(slug: Option<&str>, id: &str) -> Parameter {
        serde_json::from_value(serde_json::json!({"id": id, "slug": slug})).unwrap()
    }

    #[test]
    fn a_variable_is_named_by_the_slug_or_else_the_id() {
        assert_eq!(
            variable_name(&parameter(Some("date_range"), "a1")),
            "date_range"
        );
        assert_eq!(variable_name(&parameter(Some("tab"), "a1")), "filter_a1");
        assert_eq!(variable_name(&parameter(Some("card"), "a1")), "filter_a1");
        assert_eq!(
            variable_name(&parameter(Some("Date Range"), "a1")),
            "filter_a1"
        );
        assert_eq!(variable_name(&parameter(Some("2nd"), "a1")), "filter_a1");
        assert_eq!(variable_name(&parameter(None, "x-9{}")), "filter_x_9__");
    }
}
