use super::*;
use bi_store::repos::recent_views;

#[tokio::test]
async fn denied_and_unknown_names_return_the_same_error_without_files_or_visits() {
    let live = setup().await;
    for reader in [&live.sales, &live.matching] {
        for path in [rows_uri, export_uri] {
            for table in ["payroll", "missing_field"] {
                let uri = path(live.project, table, "page=1&per_page=3");
                live.forbidden(reader, &uri).await;
            }
            for column in ["phone", "missing_field", "cost", "id"] {
                if reader.names.contains(&column) {
                    continue;
                }
                for param in [
                    format!("sort_by={column}&sort_dir=asc"),
                    format!("filter_col={column}&filter_val=1"),
                    format!("search_col={column}&search="),
                    format!("search_col={column}&search=a"),
                ] {
                    let uri = path(live.project, TABLE, &format!("page=1&per_page=3&{param}"));
                    live.forbidden(reader, &uri).await;
                }
            }
        }
        assert!(
            recent_views::list(&live.state.pool, reader.user)
                .await
                .unwrap()
                .is_empty()
        );
    }
}

#[tokio::test]
async fn incomplete_parameter_pairs_still_return_invalid_input_for_selected_readers() {
    let live = setup().await;
    for path in [rows_uri, export_uri] {
        for param in ["sort_by=amount", "search_col=city", "filter_col=city"] {
            let uri = path(live.project, TABLE, &format!("page=1&per_page=3&{param}"));
            live.denied(
                &live.sales,
                &uri,
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_input",
            )
            .await;
        }
    }
    assert!(fixtures::query_logs(&live.state.pool).await.is_empty());
    assert!(
        recent_views::list(&live.state.pool, live.sales.user)
            .await
            .unwrap()
            .is_empty()
    );
}

impl Live {
    pub(super) async fn forbidden(&self, reader: &Reader, uri: &str) {
        self.denied(reader, uri, StatusCode::FORBIDDEN, "forbidden")
            .await;
    }

    async fn denied(&self, reader: &Reader, uri: &str, expected: StatusCode, code: &str) {
        let (status, headers, bytes) = raw(&self.state, &reader.cookie, uri).await;
        assert_eq!(status, expected, "{uri}");
        check_hidden(reader, &headers, &bytes);
        for key in [
            "content-disposition",
            "x-row-count",
            "x-has-next",
            "x-truncated",
        ] {
            assert!(!headers.contains_key(key));
        }
        assert_eq!(rows_of(&bytes), json!({"code":code}));
    }
}

#[tokio::test]
async fn folder_builders_cannot_preview_selected_sources_even_with_allowed_columns() {
    let live = setup().await;
    let uri = format!("/api/v1/projects/{}/preview-sql", live.project);
    for reader in [&live.sales, &live.matching] {
        for body in [
            json!({"sql":"SELECT city FROM sales_orders","filters":[],"values":{}}),
            json!({"builder":{
                "version":1,"table":TABLE,"joins":[],"computed":[],"conditions":[],
                "measures":[],"breakdowns":[],"columns":[{"table":TABLE,"name":"city"}],
                "sort":[],"limit":null
            },"filters":[],"values":{}}),
        ] {
            let sent = call(&live.state, Method::POST, &uri, &reader.cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(outcome(&sent), (StatusCode::FORBIDDEN, "forbidden"));
        }
    }
    assert!(fixtures::query_logs(&live.state.pool).await.is_empty());
}
