use super::*;
use bi_store::repos::{
    recent_views,
    schema_labels::{self, ColumnLabel},
};

#[tokio::test]
async fn a_warm_full_catalog_never_widens_discovery_or_loses_the_selected_table() {
    let live = setup().await;
    seed_labels(&live).await;
    for reader in [&live.sales, &live.matching, &live.sales] {
        let schema = live.view(reader, &schema_uri(live.project)).await;
        let columns: Vec<_> = reader
            .names
            .iter()
            .map(|&name| {
                json!({
                    "name":name, "type": if name == "city" {"varchar"} else {"int"},
                    "primary_key": name=="id"
                })
            })
            .collect();
        assert_eq!(
            schema,
            json!({"tables":[{
                "name":TABLE, "columns":columns, "approx_rows":null, "relations":[]
            }]})
        );

        let uri = format!("/api/v1/projects/{}/labels", live.project);
        let labels: Vec<_> = ["amount", "city", "cost", "id"]
            .iter()
            .filter(|name| reader.names.contains(name))
            .map(|&name| {
                json!({
                    "name":name, "label":format!("label_{name}")
                })
            })
            .collect();
        assert_eq!(
            live.view(reader, &uri).await,
            json!({"tables":[{
                "name":TABLE, "label":"Orders", "columns":labels
            }]})
        );

        let index = live.view(reader, "/api/v1/search/index").await;
        assert_eq!(
            index["databases"],
            json!([{
                "id":live.project, "name":"live", "tables_unavailable":false,
                "tables":[{"name":TABLE,"approx_rows":null}]
            }])
        );
        let tree = live.view(reader, "/api/v1/workspace/tree").await;
        assert_eq!(
            tree["databases"],
            json!([{
                "id":live.project,"name":"live","kind":"mysql","is_active":true,
                "builder_only":true,"field_scope":"selected"
            }])
        );
    }
    live.warm().await;
}

#[tokio::test]
async fn recent_views_hide_older_wider_access_and_keep_successful_opens() {
    let live = setup().await;
    for reader in [&live.sales, &live.matching] {
        live.read(reader, &rows_uri(live.project, TABLE, PAGE))
            .await;
        for table in ["payroll", "missing_field"] {
            let target = format!("{}/{table}", live.project);
            recent_views::record(
                &live.state.pool,
                reader.user,
                recent_views::Kind::Table,
                &target,
            )
            .await
            .unwrap();
        }
        let recent = live.view(reader, "/api/v1/me/recent").await;
        assert_eq!(recent.as_array().unwrap().len(), 1);
        assert_eq!(recent[0]["kind"], "table");
        assert_eq!(recent[0]["project_id"], live.project);
        assert_eq!(recent[0]["table"], TABLE);
    }
}

impl Live {
    async fn view(&self, reader: &Reader, uri: &str) -> Value {
        rows_of(&self.read(reader, uri).await.1)
    }
}

async fn seed_labels(live: &Live) {
    let pool = &live.state.pool;
    let columns: Vec<_> = ["id", "city", "amount", "cost", "phone", "missing_field"]
        .into_iter()
        .map(|name| ColumnLabel {
            name: name.into(),
            label: format!("label_{name}"),
        })
        .collect();
    schema_labels::replace_table(pool, live.project, TABLE, Some("Orders"), &columns)
        .await
        .unwrap();
    schema_labels::replace_table(pool, live.project, "payroll", Some("Private_alias"), &[])
        .await
        .unwrap();
}
