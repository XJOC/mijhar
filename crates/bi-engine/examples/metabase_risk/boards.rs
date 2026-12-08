//! Counts what the dashboards of a Metabase export use besides their
//! questions: tabs, text, heading and link cards, click behaviors, series
//! and filters. Counts only: no tab, filter or dashboard name, no value
//! and no text card's text.

use std::collections::BTreeMap;
use std::fmt;

use serde_json::Value;

use crate::census::MISSING;
use crate::markdown::{self, FEATURES};
use crate::parity::{add_one, write_counts};

#[derive(Debug, Default, PartialEq)]
pub(crate) struct Boards {
    dashboards: usize,
    with_tabs: usize,
    tabs: usize,
    virtual_cards: BTreeMap<String, usize>,
    text_cards: usize,
    /// Text cards using each of `markdown::FEATURES`, in that order.
    features: [usize; 8],
    plain_text: usize,
    clicks: usize,
    column_clicks: usize,
    click_types: BTreeMap<String, usize>,
    link_types: BTreeMap<String, usize>,
    with_series: usize,
    filters: usize,
    filter_types: BTreeMap<String, usize>,
    value_sources: BTreeMap<String, usize>,
    with_default: usize,
    multi_select: BTreeMap<String, usize>,
    linked: usize,
}

/// The string at `key`, or `(missing)` when it is absent or null.
fn name<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or(MISSING)
}

/// The list at `key`, or nothing when it is absent or null.
fn list<'a>(value: &'a Value, key: &str) -> &'a [Value] {
    value
        .get(key)
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

impl Boards {
    /// Counts one `dashboards/<id>.json`. Older Metabase versions call the
    /// dashcards list `ordered_cards`.
    pub(crate) fn add(&mut self, dashboard: &Value) {
        self.dashboards += 1;
        let tabs = list(dashboard, "tabs").len();
        self.with_tabs += usize::from(tabs > 0);
        self.tabs += tabs;
        let cards = match list(dashboard, "dashcards") {
            [] => list(dashboard, "ordered_cards"),
            cards => cards,
        };
        for card in cards {
            self.add_card(card);
        }
        for filter in list(dashboard, "parameters") {
            self.add_filter(filter);
        }
    }

    fn add_card(&mut self, card: &Value) {
        self.with_series += usize::from(!list(card, "series").is_empty());
        let Some(settings) = card.get("visualization_settings") else {
            return;
        };
        if let Some(virtual_card) = settings.get("virtual_card") {
            let display = name(virtual_card, "display");
            add_one(&mut self.virtual_cards, display);
            if display == "text" {
                self.add_text(name(settings, "text"));
            }
        }
        if let Some(click) = settings.get("click_behavior") {
            self.add_click(click);
        }
        let columns = settings.get("column_settings").and_then(Value::as_object);
        for column in columns.into_iter().flat_map(|c| c.values()) {
            if let Some(click) = column.get("click_behavior") {
                self.add_click(click);
                self.column_clicks += 1;
            }
        }
    }

    /// Scans the text for Markdown features; the text itself goes no
    /// further than this function.
    fn add_text(&mut self, text: &str) {
        self.text_cards += 1;
        let found = markdown::features(text);
        for (count, seen) in self.features.iter_mut().zip(found) {
            *count += usize::from(seen);
        }
        self.plain_text += usize::from(!found.contains(&true));
    }

    fn add_click(&mut self, click: &Value) {
        self.clicks += 1;
        add_one(&mut self.click_types, name(click, "type"));
        if let Some(link_type) = click.get("linkType").and_then(Value::as_str) {
            add_one(&mut self.link_types, link_type);
        }
    }

    fn add_filter(&mut self, filter: &Value) {
        self.filters += 1;
        add_one(&mut self.filter_types, name(filter, "type"));
        add_one(&mut self.value_sources, name(filter, "values_source_type"));
        self.with_default += usize::from(filter.get("default").is_some_and(|d| !d.is_null()));
        let multi = match filter.get("isMultiSelect").and_then(Value::as_bool) {
            Some(true) => "true",
            Some(false) => "false",
            None => MISSING,
        };
        add_one(&mut self.multi_select, multi);
        self.linked += usize::from(!list(filter, "filteringParameters").is_empty());
    }

    fn write_cards(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(f, "virtual cards by display:")?;
        write_counts(f, 2, &self.virtual_cards)?;
        writeln!(f, "text cards: {}", self.text_cards)?;
        for (feature, count) in FEATURES.iter().zip(self.features) {
            writeln!(f, "  {feature}: {count}")?;
        }
        writeln!(f, "  none of these: {}", self.plain_text)?;
        writeln!(f, "click behaviors: {}", self.clicks)?;
        writeln!(f, "  on one column: {}", self.column_clicks)?;
        writeln!(f, "  by type:")?;
        write_counts(f, 4, &self.click_types)?;
        writeln!(f, "  by linkType:")?;
        write_counts(f, 4, &self.link_types)?;
        writeln!(f, "dashcards with series: {}", self.with_series)
    }

    fn write_filters(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(f, "dashboard filters: {}", self.filters)?;
        writeln!(f, "  by type:")?;
        write_counts(f, 4, &self.filter_types)?;
        writeln!(f, "  by values_source_type:")?;
        write_counts(f, 4, &self.value_sources)?;
        writeln!(f, "  with a default: {}", self.with_default)?;
        writeln!(f, "  by isMultiSelect:")?;
        write_counts(f, 4, &self.multi_select)?;
        writeln!(
            f,
            "  linked to another filter (filteringParameters): {}",
            self.linked
        )
    }
}

impl fmt::Display for Boards {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(
            f,
            "dashboards with tabs: {} of {}",
            self.with_tabs, self.dashboards
        )?;
        writeln!(f, "  tabs: {}", self.tabs)?;
        self.write_cards(f)?;
        self.write_filters(f)
    }
}
