use super::{check, check_for, linked_filters};
use crate::EngineError;
use crate::source::SourceKind::{MySql, Postgres, Sqlite};
use crate::template::{BindValue, VarKind, Variable, render_for};

const DB: &str = "demo";
const REGIONS: &str =
    "SELECT DISTINCT region_id FROM branches WHERE region_id IS NOT NULL ORDER BY region_id";
const CITIES: &str =
    "SELECT DISTINCT city_id FROM branches WHERE city_id IS NOT NULL ORDER BY city_id";

#[test]
fn rejects_extra_predicate_on_city_source() {
    let city = "SELECT DISTINCT city_id FROM branches \
                WHERE city_id IS NOT NULL AND orders > 0 ORDER BY city_id";
    assert_eq!(check(REGIONS, DB), Ok(()));
    assert_eq!(check(city, DB), Ok(()));
    assert_eq!(
        linked_filters(REGIONS, city, DB, MySql),
        Err(EngineError::SqlUnsupported)
    );
}

#[test]
fn accepts_the_pair_without_the_extra_predicate() {
    let pair = linked_filters(REGIONS, CITIES, DB, MySql).unwrap();
    assert_eq!(pair.table, "branches");
    assert_eq!(pair.parent_key, "region_id");
    assert_eq!(pair.child_key, "city_id");
    assert_eq!(pair.parent_label, None);
    assert_eq!(pair.child_label, None);
    assert_eq!(
        pair.child_sql,
        "SELECT DISTINCT `city_id` FROM `branches` WHERE `city_id` IS NOT NULL \
         AND `region_id` = {{parent}} ORDER BY `city_id`"
    );
}

#[test]
fn accepts_imported_names_and_independent_labels() {
    let parent = "SELECT DISTINCT `region id`, `region name` FROM `branches` \
                  WHERE `region id` IS NOT NULL ORDER BY `region id`";
    let child = "SELECT DISTINCT `city_id` FROM `branches` \
                 WHERE `city_id` IS NOT NULL ORDER BY `city_id`";
    let pair = linked_filters(parent, child, DB, MySql).unwrap();
    assert_eq!(pair.parent_key, "region id");
    assert_eq!(pair.parent_label.as_deref(), Some("region name"));
    assert_eq!(pair.child_label, None);
    assert!(pair.child_sql.contains("AND `region id` = {{parent}}"));
    assert!(!pair.child_sql.contains("region name"));

    let child = "select distinct city_id, city_name from branches \
                 where city_id is not null order by city_id asc;";
    let pair = linked_filters(REGIONS, child, DB, MySql).unwrap();
    assert_eq!(pair.parent_label, None);
    assert_eq!(pair.child_label.as_deref(), Some("city_name"));
}

fn parent(values: &[String]) -> Variable<'_> {
    Variable {
        name: "parent",
        kind: VarKind::Text,
        multiple: false,
        values,
    }
}

#[test]
fn filters_before_ordering_with_one_text_bind_in_each_dialect() {
    let values = ["west' OR 1=1 -- {{parent}}".to_owned()];
    let dialects = [(MySql, '`', "?"), (Postgres, '"', "$1"), (Sqlite, '"', "?")];
    for (kind, quote, marker) in dialects {
        let source = |key: &str| {
            format!(
                "SELECT DISTINCT {quote}{key}_id{quote}, {quote}{key}_name{quote} \
                 FROM {quote}branches{quote} WHERE {quote}{key}_id{quote} IS NOT NULL \
                 ORDER BY {quote}{key}_id{quote}"
            )
        };
        let pair = linked_filters(&source("region"), &source("city"), DB, kind).unwrap();
        assert_eq!(pair.parent_label.as_deref(), Some("region_name"));
        assert_eq!(pair.child_label.as_deref(), Some("city_name"));
        let out = render_for(&pair.child_sql, &[parent(&values)], kind).unwrap();
        assert_eq!(out.binds, [BindValue::Text(values[0].clone())]);
        assert_eq!(
            out.sql,
            format!(
                "SELECT DISTINCT {quote}city_id{quote}, {quote}city_name{quote} \
                 FROM {quote}branches{quote} WHERE {quote}city_id{quote} IS NOT NULL \
                 AND {quote}region_id{quote} = {marker} ORDER BY {quote}city_id{quote}"
            )
        );
        assert_eq!(check_for(&out.sql, DB, kind), Ok(()));
    }
}

#[tokio::test]
async fn sqlite_returns_only_the_selected_regions_distinct_cities_in_order() {
    use futures_util::TryStreamExt;
    use sqlx::sqlite::SqliteConnection;
    use sqlx::{AssertSqlSafe, Connection};

    let mut db = SqliteConnection::connect("sqlite::memory:").await.unwrap();
    sqlx::raw_sql(
        "CREATE TABLE branches (region_id TEXT, city_id TEXT, city_name TEXT);
         INSERT INTO branches VALUES
         ('east', 'khobar', 'Khobar'), ('east', 'khobar', 'Khobar'),
         ('east', 'shared', 'Port'), ('west', 'jeddah', 'Jeddah'),
         ('west', 'shared', 'Port'), ('west', 'wharf', 'Port'), ('north', NULL, NULL);",
    )
    .execute(&mut db)
    .await
    .unwrap();

    let child = CITIES.replacen("city_id", "city_id, city_name", 1);
    let pair = linked_filters(REGIONS, &child, "main", Sqlite).unwrap();
    let east = [("khobar", "Khobar"), ("shared", "Port")];
    let west = [("jeddah", "Jeddah"), ("shared", "Port"), ("wharf", "Port")];
    for (region, cities) in [
        ("east", east.as_slice()),
        ("west", west.as_slice()),
        ("north", &[]),
        ("west' OR 1=1 --", &[]),
    ] {
        let values = [region.to_owned()];
        let out = render_for(&pair.child_sql, &[parent(&values)], Sqlite).unwrap();
        check_for(&out.sql, "main", Sqlite).unwrap();
        let [BindValue::Text(value)] = out.binds.as_slice() else {
            panic!("expected one text bind");
        };
        let mut rows = sqlx::query_as::<_, (String, String)>(AssertSqlSafe(out.sql))
            .bind(value.as_str())
            .fetch(&mut db);
        for &expected in cities {
            let (id, name) = rows.try_next().await.unwrap().unwrap();
            assert_eq!((id.as_str(), name.as_str()), expected);
        }
        assert_eq!(rows.try_next().await.unwrap(), None);
    }
}

#[test]
fn never_drops_the_required_parent() {
    let pair = linked_filters(REGIONS, CITIES, DB, MySql).unwrap();
    let sql = &pair.child_sql;
    assert_eq!(
        render_for(sql, &[], MySql),
        Err(EngineError::TemplateUndefinedVariable)
    );
    let empty = [String::new()];
    for values in [empty.as_slice(), &[]] {
        assert_eq!(
            render_for(sql, &[parent(values)], MySql),
            Err(EngineError::TemplateMissingValue)
        );
    }
    let values = ["west".to_owned(), "east".to_owned()];
    assert_eq!(
        render_for(sql, &[parent(&values)], MySql),
        Err(EngineError::TemplateNotMultiple)
    );
}

#[test]
fn rejects_other_tables_and_the_same_key() {
    for city in [
        CITIES.replace("branches", "offices"),
        CITIES.replace("branches", "demo.branches"),
        CITIES.replace("city_id", "REGION_ID"),
        REGIONS.to_owned(),
    ] {
        assert_eq!(
            linked_filters(REGIONS, &city, DB, MySql),
            Err(EngineError::SqlUnsupported),
            "{city}"
        );
    }
}

#[test]
fn respects_identifier_case_and_quoting() {
    let upper = REGIONS.to_ascii_uppercase();
    let quoted = CITIES.replace("city_id", r#""City""Id""#);
    let pair = linked_filters(&upper, &quoted, DB, Postgres).unwrap();
    assert_eq!(pair.table, "branches");
    assert_eq!(pair.parent_key, "region_id");
    assert_eq!(pair.child_key, "City\"Id");
    assert_eq!(
        pair.child_sql,
        concat!(
            r#"SELECT DISTINCT "City""Id" FROM "branches" WHERE "City""Id" IS NOT NULL "#,
            r#"AND "region_id" = {{parent}} ORDER BY "City""Id""#
        )
    );
    assert!(linked_filters(&upper, REGIONS, DB, Postgres).is_err());
    assert!(linked_filters(&upper, CITIES, DB, MySql).is_err());
    assert!(linked_filters(&upper, CITIES, DB, Sqlite).is_ok());
    assert!(linked_filters(&upper, REGIONS, DB, Sqlite).is_err());
}

#[test]
fn rejects_variables_and_template_syntax_disguised_as_columns() {
    for key in ["@city", "`{{parent}}`", "`[[city]]`"] {
        let child = CITIES.replace("city_id", key);
        assert!(linked_filters(REGIONS, &child, DB, MySql).is_err(), "{key}");
    }
}

#[test]
fn rejects_keys_that_postgres_would_truncate_to_the_same_name() {
    let prefix = "k".repeat(63);
    let parent = REGIONS.replace("region_id", &format!("{prefix}_region"));
    let child = CITIES.replace("city_id", &format!("{prefix}_city"));
    assert_eq!(
        linked_filters(&parent, &child, DB, Postgres),
        Err(EngineError::SqlUnsupported)
    );
}

#[test]
fn rejects_unsupported_shapes_on_either_side() {
    for city in [
        CITIES.replace("DISTINCT ", ""),
        CITIES.replacen("city_id", "LOWER(city_id)", 1),
        CITIES.replacen("city_id", "city_id AS id", 1),
        CITIES.replacen("city_id", "city_id, UPPER(city_name)", 1),
        CITIES.replacen("city_id", "city_id, city_name, orders", 1),
        CITIES.replace(
            "branches",
            "branches JOIN offices ON offices.id = office_id",
        ),
        CITIES.replace("branches", "branches AS b"),
        CITIES.replace("branches", "(SELECT * FROM branches) AS b"),
        CITIES.replace("WHERE city_id IS NOT NULL ", ""),
        CITIES.replace("WHERE city_id", "WHERE region_id"),
        CITIES.replace("IS NOT NULL", "IS NULL"),
        CITIES.replace("IS NOT NULL", "IS NOT NULL AND orders > 0"),
        CITIES.replace("ORDER BY", "GROUP BY city_id ORDER BY"),
        CITIES.replace("ORDER BY city_id", "ORDER BY city_name"),
        CITIES.replace("ORDER BY city_id", ""),
        format!("{CITIES} DESC"),
        format!("{CITIES}, city_name"),
        format!("{CITIES} LIMIT 1"),
        format!("WITH branches AS (SELECT * FROM offices) {CITIES}"),
    ] {
        for (parent, child) in [(REGIONS, city.as_str()), (city.as_str(), REGIONS)] {
            assert_eq!(
                linked_filters(parent, child, DB, MySql),
                Err(EngineError::SqlUnsupported),
                "{parent} / {child}"
            );
        }
    }
}

#[test]
fn keeps_guard_errors_on_both_sources() {
    use EngineError::{
        SqlExecutableComment, SqlForbiddenFunction, SqlForeignDatabase, SqlMultipleStatements,
    };

    for (kind, bad, error) in [
        (MySql, "SELECT 1 /*! + 2 */", SqlExecutableComment),
        (Postgres, "SELECT pg_sleep(1)", SqlForbiddenFunction),
        (Sqlite, "SELECT * FROM sqlite_master", SqlForeignDatabase),
        (MySql, "SELECT 1; SELECT 2", SqlMultipleStatements),
    ] {
        for (parent, child) in [(REGIONS, bad), (bad, CITIES)] {
            let result = linked_filters(parent, child, DB, kind);
            assert_eq!(result.as_ref(), Err(&error), "{bad}");
        }
    }
}
