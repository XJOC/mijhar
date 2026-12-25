mod assistant;
mod mail;

use super::*;
use crate::test_support::{api_request, send};

#[tokio::test]
async fn activation_matches_channel_preview_and_restoring_sql_never_restores_tokens() {
    let live = Live::new().await;
    let mail = mail::Channels::create(&live).await;
    let links = assistant::Links::create(&live).await;
    mail.open_cached(&live).await;

    let settings = live.get("").await;
    let roles: Vec<_> = settings["roles"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| {
            let id = r["id"].as_i64().unwrap();
            if [live.sales.id, live.matching.id].contains(&id) {
                json!({"role_id":id,"mode":"selected","builder_only":true,
                "tables":[{"name":"sales_orders","columns":["city"]}]})
            } else {
                json!({"role_id":id,"mode":"none"})
            }
        })
        .collect();
    let (confirm, items) = preview(
        &live,
        json!({"revision":settings["revision"],"roles":roles}),
    )
    .await;
    mail.check_preview(&items);
    links.check_preview(&live, &items);
    links.check_storage(&live, false).await;
    mail.check_storage(&live, false).await;

    let revision = live.commit(confirm).await;
    links.check_storage(&live, true).await;
    links.check_access(&live).await;
    mail.blocked(&live).await;

    let (restore, _) = preview(
        &live,
        json!({"revision":revision,"roles":[
            {"role_id":live.sales.id,"mode":"all","builder_only":false},
            {"role_id":live.matching.id,"mode":"all","builder_only":false}
        ]}),
    )
    .await;
    live.write(Method::PUT, "", restore, StatusCode::OK).await;
    let board = format!("/api/v1/dashboards/{}?peek=1", live.board);
    live.read(&live.sales.cookie, &board, StatusCode::OK).await;
    links.check_storage(&live, true).await;
    links.check_access(&live).await;
    mail.blocked(&live).await;
}

async fn preview(live: &Live, mut draft: Value) -> (Value, Vec<Value>) {
    let mut page = live
        .write(Method::POST, "/preview", draft.clone(), StatusCode::OK)
        .await;
    let items = page["impact"]["items"].as_array_mut().unwrap();
    let items = std::mem::take(items);
    assert_eq!(page["impact"]["total"], items.len());
    assert!(page["next"].is_null());
    draft["review"] = page["review"].take();
    draft["confirm_losses"] = json!(true);
    (draft, items)
}

fn impact(items: &[Value], kind: &str, id: i64, title: &str, effect: &str, count: i64) {
    let mut matching = items.iter().filter(|i| i["kind"] == kind && i["id"] == id);
    let item = matching.next().unwrap();
    assert!(matching.next().is_none());
    assert_eq!(item["effect"], effect);
    assert_eq!(item["count"], count);
    assert_eq!(item["title"], title);
}
