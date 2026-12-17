//! The same live database, with a full catalog and two narrower grants.

mod hidden;
mod narrow;
mod revoke;
mod views;

use super::*;
use crate::test_support::roles;
use bi_store::repos::permissions::selection::{SelectedColumn, SelectedTable};
use serde_json::Value;
use sqlx::{Connection, MySqlConnection};

const TABLE: &str = "sales_orders";
const PAGE: &str = "page=1&per_page=3&sort_by=amount&sort_dir=asc";
const SORT: &str = "sort_by=amount&sort_dir=asc";

struct Reader {
    cookie: String,
    user: i64,
    role: i64,
    names: &'static [&'static str],
}

struct Live {
    _dir: tempfile::TempDir,
    state: AppState,
    project: i64,
    sales: Reader,
    matching: Reader,
    admin: String,
    integer: String,
}

#[tokio::test]
async fn alternating_grants_keep_physical_order_and_every_row_in_both_formats() {
    let live = setup().await;
    for reader in [&live.matching, &live.sales, &live.matching] {
        let (rows, csv) = if reader.role == live.sales.role {
            (
                json!([["ألف", 50], ["باء", 70], ["ألف", 100]]),
                "ألف,50\r\nباء,70\r\nألف,100\r\n",
            )
        } else {
            (
                json!([[2, "ألف", 50, 20], [3, "باء", 70, 35], [1, "ألف", 100, 40]]),
                "2,ألف,50,20\r\n3,باء,70,35\r\n1,ألف,100,40\r\n",
            )
        };
        live.page(reader, PAGE, rows, "false").await;
        live.file(reader, SORT, csv, "3").await;
        live.page(reader, "page=2&per_page=3", json!([]), "false")
            .await;
        live.file(reader, "filter_col=city&filter_val=missing", "", "0")
            .await;
    }
}

#[tokio::test]
async fn selected_search_filter_and_sort_agree_before_paging() {
    let live = setup().await;
    let query = "search_col=city&search=%D8%A3&sort_by=amount&sort_dir=desc";
    live.page(
        &live.sales,
        &format!("page=1&per_page=1&{query}"),
        json!([["ألف", 100]]),
        "true",
    )
    .await;
    live.file(&live.sales, query, "ألف,100\r\nألف,50\r\n", "2")
        .await;
}

impl Live {
    async fn read(&self, reader: &Reader, uri: &str) -> (HeaderMap, Vec<u8>) {
        let (status, headers, body) = raw(&self.state, &reader.cookie, uri).await;
        assert_eq!(status, StatusCode::OK, "{uri}");
        assert_eq!(headers["cache-control"], "private, no-store");
        check_hidden(reader, &headers, &body);
        (headers, body)
    }

    async fn page(&self, reader: &Reader, query: &str, rows: Value, next: &str) {
        let uri = rows_uri(self.project, TABLE, query);
        let (headers, bytes) = self.read(reader, &uri).await;
        assert_eq!(headers["x-has-next"], next);
        assert_eq!(
            rows_of(&bytes),
            json!({"columns":reader.names,"rows":rows,"truncated":false})
        );
    }

    async fn file(&self, reader: &Reader, query: &str, rows: &str, count: &str) {
        let uri = export_uri(self.project, TABLE, query);
        let (headers, bytes) = self.read(reader, &uri).await;
        assert_eq!(headers["content-type"], "text/csv; charset=utf-8");
        assert_eq!(
            headers["content-disposition"],
            "attachment; filename*=UTF-8''sales_orders.csv"
        );
        assert_eq!(headers["x-row-count"], count);
        assert!(!headers.contains_key("x-truncated"));
        let expected = format!("\u{feff}{}\r\n{rows}", reader.names.join(","));
        assert_eq!(bytes, expected.as_bytes());
    }
}

fn check_hidden(reader: &Reader, headers: &HeaderMap, body: &[u8]) {
    let text = format!("{headers:?} {}", std::str::from_utf8(body).unwrap()).to_lowercase();
    for word in [
        "phone",
        "payroll",
        "hidden_pay_82",
        "secret",
        "private_alias",
        "missing_field",
    ] {
        assert!(!text.contains(word), "leaked {word}");
    }
    for name in ["cost", "amount"] {
        if !reader.names.contains(&name) {
            assert!(!text.contains(name));
        }
    }
}

async fn setup() -> Live {
    let (dir, state, admin, project) = admin_on_live_db(5000).await;
    let pool = &state.pool;
    sqlx::query("UPDATE projects SET db_name = 'projection_race' WHERE id = ?")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Reports", 0).await;
    let sales = reader(pool, folder.id, project, "sales", &["city", "amount"]).await;
    let matching = reader(
        pool,
        folder.id,
        project,
        "matching",
        &["id", "city", "amount", "cost"],
    )
    .await;
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    let integer = integer_type("projection_race", TABLE, "amount").await;
    for viewer in [&sales, &matching] {
        sqlx::query(
            "INSERT INTO role_field_scopes(role_id,project_id,mode,selection_json)
                     VALUES (?,?,'selected',?)",
        )
        .bind(viewer.role)
        .bind(project)
        .bind(selection(viewer.names, &integer))
        .execute(pool)
        .await
        .unwrap();
    }
    let live = Live {
        _dir: dir,
        state,
        project,
        sales,
        matching,
        admin,
        integer,
    };
    live.warm().await;
    live
}

impl Live {
    async fn warm(&self) {
        let sent = get(&self.state, &self.admin, &schema_uri(self.project)).await;
        assert_eq!(sent.status, StatusCode::OK);
        let tables = sent.body["tables"].as_array().unwrap();
        assert!(tables.iter().any(|t| t["name"] == "payroll"));
        let sales = tables.iter().find(|t| t["name"] == TABLE).unwrap();
        assert_eq!(sales["columns"][2]["name"], "phone");
        assert!(sales["approx_rows"].is_u64());
    }
}

async fn reader(
    pool: &sqlx::SqlitePool,
    folder: i64,
    project: i64,
    name: &str,
    names: &'static [&'static str],
) -> Reader {
    let role = roles::role(pool, name, &[(folder, true)], &[project]).await;
    sqlx::query("UPDATE role_projects SET builder_only=1 WHERE role_id=? AND project_id=?")
        .bind(role)
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    let (user, cookie) = roles::holder(pool, &format!("{name}@example.com"), role).await;
    Reader {
        role,
        user: user.id,
        cookie,
        names,
    }
}

fn selection(names: &[&str], integer: &str) -> String {
    // Reverse the grant so returning grant order fails on either server.
    let columns = names
        .iter()
        .rev()
        .map(|&name| SelectedColumn {
            name: name.into(),
            column_type: if name == "city" {
                "varchar(80)"
            } else {
                integer
            }
            .into(),
        })
        .collect();
    serde_json::to_string(&[SelectedTable {
        name: TABLE.into(),
        columns,
    }])
    .unwrap()
}

async fn integer_type(database: &str, table: &str, column: &str) -> String {
    let url = std::env::var("MIJHAR_TEST_URL")
        .map_err(|_| ())
        .expect("test reader URL required");
    let mut conn = MySqlConnection::connect(&url)
        .await
        .map_err(|_| ())
        .expect("test reader connection failed");
    let ty: String = sqlx::query_scalar(
        "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?",
    )
    .bind(database)
    .bind(table)
    .bind(column)
    .fetch_one(&mut conn)
    .await
    .unwrap();
    assert!(matches!(ty.as_str(), "int" | "int(11)"));
    ty
}
