//! What a subscription asks of Metabase's mail that a mijhar report cannot
//! do is named in the report, whatever becomes of the subscription.

mod common;

use std::fs;
use std::path::Path;
use std::process::Command;

use bi_store::repos::users;
use common::{TestResult, create_project, stdout};

const HEADING: &str = "### خيارات لا تُنقل";

/// Three subscriptions written by hand: one that moves, one that moves
/// with neither option, and one whose dashboard is not in the export.
const SUBSCRIPTIONS: &str = r#"[
 {"id": 21, "name": "Weekly sales", "dashboard_id": 1, "parameters": [],
  "skip_if_empty": true, "csv": true, "xlsx": false,
  "channels": [{"type": "email", "recipients": ["viewer@example.com"], "unresolved": 0,
                "schedules": [{"every": "daily", "hour": 6}]}]},
 {"id": 22, "name": "Plain", "dashboard_id": 1, "parameters": [],
  "skip_if_empty": false, "csv": false, "xlsx": false,
  "channels": [{"type": "email", "recipients": ["viewer@example.com"], "unresolved": 0,
                "schedules": [{"every": "daily", "hour": 6}]}]},
 {"id": 23, "name": "Gone board", "dashboard_id": 99, "parameters": [],
  "xlsx": true,
  "channels": [{"type": "email", "recipients": ["viewer@example.com"], "unresolved": 0,
                "schedules": [{"every": "daily", "hour": 6}]}]}
]"#;

fn import(export: &Path, db: &Path) -> TestResult<String> {
    let output = Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(export)
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop", "--apply"])
        .output();
    stdout(output)
}

#[tokio::test]
async fn skip_if_empty_and_attachments_are_named_on_every_run() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await.unwrap();
    create_project(&pool, "shop").await.unwrap();
    users::create_admin(&pool, "admin@example.com", "Admin")
        .await
        .unwrap();
    let role = sqlx::query_scalar("SELECT id FROM roles WHERE name = 'مشاهد'")
        .fetch_one(&pool)
        .await
        .unwrap();
    users::create(&pool, "viewer@example.com", "Viewer", role)
        .await
        .unwrap();

    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/mailings/export");
    let export = dir.path().join("export");
    fs::create_dir_all(export.join("dashboards")).unwrap();
    for name in ["cards.json", "fields.json", "dashboards/1.json"] {
        fs::copy(from.join(name), export.join(name)).unwrap();
    }
    fs::write(export.join("subscriptions.json"), SUBSCRIPTIONS).unwrap();

    // The second run finds the reports already there and still names them.
    for _ in 0..2 {
        let text = import(&export, &db).unwrap();
        let named = text.split(HEADING).nth(1).expect("the section");
        let named = named.split("\n##").next().unwrap_or(named);
        assert!(
            named.contains(
                "* اشتراك «Weekly sales» (رقم 21): لا ترسل إن كانت النتائج فارغة، مرفقات CSV\n"
            ),
            "{named}"
        );
        assert!(
            named.contains("* اشتراك «Gone board» (رقم 23): مرفقات Excel"),
            "{named}"
        );
        assert!(!named.contains("Plain"), "{named}");
    }

    // An export made before the script saved them gets no section.
    let before = r#"[{"id": 24, "name": "Old pulse", "dashboard_id": null,
                      "parameters": [], "channels": []}]"#;
    fs::write(export.join("subscriptions.json"), before).unwrap();
    let text = import(&export, &db).unwrap();
    assert!(!text.contains(HEADING), "{text}");
}
