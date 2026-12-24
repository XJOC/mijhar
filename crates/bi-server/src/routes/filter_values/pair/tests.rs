use bi_engine::explorer::{Column, Table};
use bi_engine::source::SourceKind;

use super::*;
use crate::test_support::fixtures;

const REGION: &str = "SELECT DISTINCT region_id, region_name FROM branches \
                      WHERE region_id IS NOT NULL ORDER BY region_id";
const CITY: &str = "SELECT DISTINCT city_id, city_name FROM branches \
                    WHERE city_id IS NOT NULL ORDER BY city_id";

fn pair() -> [DashboardFilter; 2] {
    let mut region = fixtures::values_filter("region", 3, REGION);
    let mut city = fixtures::values_filter("city", 3, CITY);
    region.multiple = false;
    city.multiple = false;
    city.depends_on = Some("region".into());
    [region, city]
}

#[test]
fn only_one_unambiguous_edge_in_either_order() {
    let [region, city] = pair();
    let mut cycle = region.clone();
    cycle.depends_on = Some("city".into());
    let mut itself = city.clone();
    itself.depends_on = Some("city".into());
    let mut third = city.clone();
    third.name = "third".into();
    let mut chain = third.clone();
    chain.depends_on = Some("city".into());
    for invalid in [
        vec![city.clone()],
        vec![region.clone(), itself],
        vec![cycle, city.clone()],
        vec![region.clone(), region.clone(), city.clone()],
        vec![region.clone(), city.clone(), third],
        vec![region.clone(), city.clone(), chain],
    ] {
        assert!(matches!(queries(&invalid), Err(AppError::InvalidInput)));
    }
    assert!(queries(std::slice::from_ref(&region)).unwrap().is_none());
    let reversed = [city, region];
    let (parent, child) = queries(&reversed).unwrap().unwrap();
    assert_eq!((parent.sql.as_str(), child.sql.as_str()), (REGION, CITY));
}

#[test]
fn both_ends_are_single_text_queries_on_the_same_database() {
    for i in 0..2 {
        let mut wrong = pair();
        wrong[i].multiple = true;
        assert!(queries(&wrong).is_err());
        let mut wrong = pair();
        wrong[i].kind = FilterKind::Number;
        assert!(queries(&wrong).is_err());
        let mut wrong = pair();
        wrong[i].values_query = None;
        assert!(queries(&wrong).is_err());
        let mut wrong = pair();
        wrong[i].allowed_values.push("east".into());
        assert!(queries(&wrong).is_err());
        let mut wrong = pair();
        wrong[i].values_query.as_mut().unwrap().project_id = 4;
        assert!(queries(&wrong).is_err());
    }
}

fn catalog() -> Catalog {
    let columns = ["region_id", "region_name", "city_id", "city_name"].map(|name| Column {
        name: name.into(),
        data_type: "varchar".into(),
        nullable: true,
        primary_key: false,
    });
    Catalog {
        tables: vec![Table {
            name: "branches".into(),
            view: false,
            approx_rows: None,
            columns: columns.into(),
            relations: vec![],
        }],
    }
}

#[test]
fn the_catalog_must_confirm_the_base_table_keys_and_optional_labels() {
    let linked = guard::linked_filters(REGION, CITY, "sales", SourceKind::MySql).unwrap();
    assert!(matches_catalog(&linked, &catalog()));
    for i in 0..4 {
        let mut schema = catalog();
        schema.tables[0].columns[i].data_type = "decimal".into();
        assert!(!matches_catalog(&linked, &schema));
        schema.tables[0].columns.remove(i);
        assert!(!matches_catalog(&linked, &schema));
    }
    let mut schema = catalog();
    schema.tables[0].view = true;
    assert!(!matches_catalog(&linked, &schema));
    schema.tables.clear();
    assert!(!matches_catalog(&linked, &schema));
    let keys = guard::linked_filters(
        &REGION.replace(", region_name", ""),
        &CITY.replace(", city_name", ""),
        "sales",
        SourceKind::MySql,
    )
    .unwrap();
    assert!(matches_catalog(&keys, &catalog()));
}
