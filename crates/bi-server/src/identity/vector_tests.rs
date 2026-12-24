//! `tests/fixtures/identity_vectors.json`, which the browser's derivation runs
//! too: brand colours in, theme tokens or a refusal out. The rule was first
//! written in the approved comp (`docs/design/identity-comp.html`); the values
//! are for the grounds of `styles/tokens.css`.

use bi_store::models::ChartMode;
use serde::Deserialize;
use serde_json::{Value, json};

use super::palette;
use super::{Colors, check_colors};

const VECTORS: &str = include_str!("../../tests/fixtures/identity_vectors.json");

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Table {
    #[serde(rename = "note")]
    _note: String,
    cases: Vec<Case>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Case {
    name: String,
    primary: Option<String>,
    second: Option<String>,
    tokens: Value,
    second_fills: Value,
    error: Option<String>,
}

fn table() -> Vec<Case> {
    serde_json::from_str::<Table>(VECTORS).unwrap().cases
}

#[test]
fn every_vector_gives_its_tokens_or_its_refusal() {
    let cases = table();
    assert!(cases.len() >= 30);
    for case in &cases {
        let name = &case.name;
        let (primary, second) = (case.primary.as_deref(), case.second.as_deref());
        match check_colors(primary, second, ChartMode::Follow) {
            Err(error) => {
                assert_eq!(Some(error.code()), case.error.as_deref(), "{name}");
                assert_eq!(case.second_fills, Value::Null, "{name}");
            }
            Ok(Colors { primary, second }) => {
                assert_eq!(None, case.error.as_deref(), "{name}");
                let tokens = primary.map(|brand| palette::tokens(brand).unwrap());
                assert_eq!(json!(tokens), case.tokens, "{name}");
                let fills = second.map(|c| palette::second_fills(c, tokens.as_ref()).unwrap());
                assert_eq!(json!(fills), case.second_fills, "{name}");
            }
        }
    }
}

/// A refused second colour still shows the brand's tokens in the table, so the
/// preview can be checked against it.
#[test]
fn a_refused_second_colour_keeps_the_brand_tokens() {
    let refused: Vec<Case> = table()
        .into_iter()
        .filter(|case| {
            case.error
                .as_deref()
                .is_some_and(|code| code.starts_with("identity_second_color"))
        })
        .collect();
    assert!(refused.len() >= 5);
    for case in refused {
        let brand = check_colors(case.primary.as_deref(), None, ChartMode::Follow)
            .unwrap()
            .primary;
        let tokens = brand.map(|brand| palette::tokens(brand).unwrap());
        assert_eq!(json!(tokens), case.tokens, "{}", case.name);
    }
}

#[test]
fn the_second_colour_is_not_judged_while_charts_use_the_fixed_palette() {
    let near = Some("#2747A8");
    assert!(check_colors(near, near, ChartMode::Follow).is_err());
    let kept = check_colors(near, near, ChartMode::Fixed).unwrap();
    assert_eq!(kept.second, kept.primary);
    // It must still be a colour.
    assert!(check_colors(near, Some("blue"), ChartMode::Fixed).is_err());
}
