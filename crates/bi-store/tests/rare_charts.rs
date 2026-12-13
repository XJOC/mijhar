use bi_store::json_fields::{PivotTotals, VisualConfig};
use bi_store::models::ChartType;
use bi_store::widget_rules::visual_config_fits;

fn base() -> VisualConfig {
    VisualConfig {
        x: Some("region".into()),
        y: vec!["sales".into()],
        ..Default::default()
    }
}

#[test]
fn rare_settings_are_typed_round_trip_and_cannot_leak_into_other_types() {
    let mut pivot = base();
    pivot.col_col = Some("month".into());
    pivot.totals = Some(PivotTotals {
        rows: true,
        cols: false,
    });
    let mut flow = base();
    flow.target = Some("month".into());
    let mut steps = base();
    steps.first_is_total = Some(false);
    steps.end_total = Some(true);
    for (kind, config) in [
        (ChartType::Pivot, pivot),
        (ChartType::Sankey, flow),
        (ChartType::Waterfall, steps),
        (ChartType::Map, base()),
    ] {
        let raw = serde_json::to_string(&config).unwrap();
        let saved: VisualConfig = serde_json::from_str(&raw).unwrap();
        assert_eq!(saved, config);
        assert!(visual_config_fits(kind, &saved));
        if kind != ChartType::Map {
            assert!(!visual_config_fits(ChartType::Table, &saved));
        }
        {
            let mut bad = saved;
            bad.y[0] = "region".into();
            assert!(!visual_config_fits(kind, &bad));
            bad.y = vec!["sales".into(), "cost".into()];
            assert!(!visual_config_fits(kind, &bad));
        }
    }
}

#[test]
fn second_dimension_must_be_distinct_and_present() {
    for name in ["", " ", "region", "sales"] {
        let mut pivot = base();
        pivot.col_col = Some(name.into());
        assert!(!visual_config_fits(ChartType::Pivot, &pivot));
        let mut flow = base();
        flow.target = Some(name.into());
        assert!(!visual_config_fits(ChartType::Sankey, &flow));
    }
    let raw = r#"{"x":"region","y":["sales"],"col_col":"month","totals":{"rows":true,"cols":true,"unknown":false}}"#;
    assert!(serde_json::from_str::<VisualConfig>(raw).is_err());
}
