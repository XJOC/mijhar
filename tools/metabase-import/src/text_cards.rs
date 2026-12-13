//! Text and heading cards of a dashboard: the cards that hold no question.
//! The limits are `bi_store::widget_rules`', so the import and the admin
//! routes agree on what a card may carry.

use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::widgets::WidgetInput;
use bi_store::widget_rules::content_fits;

use crate::convert;
use crate::export::DashCard;

/// A heading spans the whole grid and one row.
use bi_store::widget_rules::COLUMNS as HEADING_WIDTH;
const HEADING_HEIGHT: i64 = 1;

/// Why a card without a question is not moved. Rendered by `report.rs`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum TextSkip {
    Iframe,
    Link,
    /// A text or heading with no text.
    Empty,
    /// A text longer than a text card holds.
    TooLong,
    /// Another kind of card; holds its `virtual_card.display`, if any.
    Other(String),
}

#[derive(Debug)]
pub(crate) struct TextCard {
    pub(crate) input: WidgetInput,
    /// A heading too long, or with a line break, kept as a text card.
    pub(crate) heading_as_text: bool,
}

pub(crate) fn card(dashcard: &DashCard) -> Result<TextCard, TextSkip> {
    let settings = dashcard.visualization_settings.as_ref();
    let display = settings
        .and_then(|s| s.virtual_card.as_ref())
        .and_then(|v| v.display.as_deref())
        .unwrap_or_default();
    let body = settings.and_then(|s| s.text.as_deref()).unwrap_or_default();
    let kinds: &[ChartType] = match display {
        "heading" => &[ChartType::Heading, ChartType::Text],
        "text" => &[ChartType::Text],
        "iframe" => return Err(TextSkip::Iframe),
        "link" => return Err(TextSkip::Link),
        other => return Err(TextSkip::Other(other.to_owned())),
    };
    for &chart_type in kinds {
        let input = input(dashcard, chart_type, body);
        if content_fits(&input) {
            let heading_as_text = display == "heading" && chart_type == ChartType::Text;
            return Ok(TextCard {
                input,
                heading_as_text,
            });
        }
    }
    Err(if body.is_empty() {
        TextSkip::Empty
    } else {
        TextSkip::TooLong
    })
}

fn input(dashcard: &DashCard, chart_type: ChartType, body: &str) -> WidgetInput {
    let (width, height) = match chart_type {
        ChartType::Heading => (HEADING_WIDTH, HEADING_HEIGHT),
        _ => (
            convert::width(dashcard.size_x),
            convert::height(dashcard.size_y),
        ),
    };
    WidgetInput {
        question_id: None,
        builder: None,
        tab_id: None,
        title: String::new(),
        chart_type,
        sql_query: String::new(),
        body: Some(body.to_owned()),
        visual_config: VisualConfig::default(),
        position: 0,
        width,
        height,
        project_id: None,
        rows_sql: None,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;

    fn dashcard(display: &str, text: Value) -> DashCard {
        serde_json::from_value(json!({
            "card_id": null, "card": {}, "size_x": 12, "size_y": 6,
            "visualization_settings": {"virtual_card": {"display": display}, "text": text}
        }))
        .unwrap()
    }

    fn moved(display: &str, text: &str) -> TextCard {
        card(&dashcard(display, json!(text))).unwrap()
    }

    #[test]
    fn a_heading_spans_the_grid_in_one_row() {
        let heading = moved("heading", "Sales");
        assert_eq!(heading.input.chart_type, ChartType::Heading);
        assert_eq!(heading.input.body.as_deref(), Some("Sales"));
        assert_eq!((heading.input.width, heading.input.height), (24, 1));
        assert!(!heading.heading_as_text);
    }

    #[test]
    fn a_text_keeps_its_text_as_it_is_and_the_size_it_had() {
        let text = moved("text", "  # Notes\n\nline two  ");
        assert_eq!(text.input.chart_type, ChartType::Text);
        assert_eq!(text.input.body.as_deref(), Some("  # Notes\n\nline two  "));
        assert_eq!((text.input.width, text.input.height), (12, 2));
        assert_eq!(text.input.title, "");
    }

    #[test]
    fn a_heading_with_a_line_break_or_over_120_characters_is_a_text_card() {
        for body in ["two\nlines".to_owned(), "ب".repeat(121)] {
            let card = moved("heading", &body);
            assert_eq!(card.input.chart_type, ChartType::Text, "{body}");
            assert!(card.heading_as_text);
            assert_eq!(card.input.body.as_deref(), Some(body.as_str()));
        }
        assert_eq!(
            moved("heading", &"ب".repeat(120)).input.chart_type,
            ChartType::Heading
        );
    }

    #[test]
    fn a_text_over_5000_characters_or_empty_is_not_moved() {
        let long = dashcard("text", json!("ب".repeat(5001)));
        assert_eq!(card(&long).unwrap_err(), TextSkip::TooLong);
        assert!(card(&dashcard("text", json!("ب".repeat(5000)))).is_ok());
        assert_eq!(
            card(&dashcard("text", json!(""))).unwrap_err(),
            TextSkip::Empty
        );
        assert_eq!(
            card(&dashcard("heading", Value::Null)).unwrap_err(),
            TextSkip::Empty
        );
        let long_heading = dashcard("heading", json!("a\n".repeat(3000)));
        assert_eq!(card(&long_heading).unwrap_err(), TextSkip::TooLong);
    }

    #[test]
    fn an_iframe_a_link_and_anything_else_are_not_moved() {
        let reason = |display: &str| card(&dashcard(display, json!("x"))).unwrap_err();
        assert_eq!(reason("iframe"), TextSkip::Iframe);
        assert_eq!(reason("link"), TextSkip::Link);
        assert_eq!(reason("action"), TextSkip::Other("action".to_owned()));
        let bare: DashCard = serde_json::from_value(json!({"card_id": null, "card": {}})).unwrap();
        assert_eq!(card(&bare).unwrap_err(), TextSkip::Other(String::new()));
    }
}
