//! Alerts and dashboard subscriptions become paused alerts and scheduled
//! reports. The export in `fixtures/mailings/export` is what the script
//! tests expect of `fixtures/mailings/api`; `fixtures/mailings/old` holds
//! the alerts as an older Metabase answers them.

mod common;

use std::collections::BTreeMap;
use std::error::Error;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use bi_store::json_fields::{AlertValue, ColumnPick, NoColumn, Pick};
use bi_store::models::User;
use bi_store::repos::alerts::{self, Alert, Frequency, Op, Repeat};
use bi_store::repos::reports::{self, Cadence, Report};
use bi_store::repos::users;
use common::{TestResult, create_project, stdout};
use sqlx::SqlitePool;
use tempfile::TempDir;

fn fixture(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/mailings")
        .join(name)
}

fn run(export: &Path, db: &Path, extra: &[&str]) -> io::Result<Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(export)
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop"])
        .args(extra)
        .output()
}

/// A viewer on "مشاهد", the role that grants nothing.
async fn viewer(pool: &SqlitePool, email: &str) -> TestResult<User> {
    let role = sqlx::query_scalar("SELECT id FROM roles WHERE name = 'مشاهد'")
        .fetch_one(pool)
        .await?;
    Ok(users::create(pool, email, "Viewer", role).await?)
}

/// A mijhar with the project and, when asked, an admin and a viewer whose
/// addresses the export names.
struct Mijhar {
    dir: TempDir,
    db: PathBuf,
    pool: SqlitePool,
    users: Vec<User>,
}

impl Mijhar {
    async fn new(with_admin: bool) -> TestResult<Self> {
        let dir = tempfile::tempdir()?;
        let db = dir.path().join("mijhar.db");
        let pool = bi_store::db::open(&db).await?;
        create_project(&pool, "shop").await?;
        let mut made = Vec::new();
        if with_admin {
            made.push(users::create_admin(&pool, "admin@example.com", "Admin").await?);
        }
        made.push(viewer(&pool, "Viewer@example.com").await?);
        Ok(Self {
            dir,
            db,
            pool,
            users: made,
        })
    }

    fn id(&self, email: &str) -> TestResult<i64> {
        let user = self.users.iter().find(|u| u.email == email);
        Ok(user.ok_or("no such user")?.id)
    }

    fn import(&self, export: &Path, extra: &[&str]) -> TestResult<String> {
        stdout(run(export, &self.db, extra))
    }

    /// A copy of the export with `file` replaced, or removed.
    fn copy_of_export(&self, changes: &[(&str, Option<&str>)]) -> TestResult<PathBuf> {
        let to = self.dir.path().join("export");
        let _ = fs::remove_dir_all(&to);
        fs::create_dir_all(to.join("dashboards"))?;
        for name in [
            "cards.json",
            "fields.json",
            "alerts.json",
            "subscriptions.json",
            "dashboards/1.json",
        ] {
            fs::copy(fixture("export").join(name), to.join(name))?;
        }
        for (name, from) in changes {
            match from {
                Some(from) => drop(fs::copy(fixture(from), to.join(name))?),
                None => fs::remove_file(to.join(name))?,
            }
        }
        Ok(to)
    }

    /// The alerts by the title of the card each watches.
    async fn alerts(&self) -> TestResult<BTreeMap<String, Alert>> {
        let held = alerts::list(&self.pool, None).await?;
        Ok(held
            .into_iter()
            .map(|a| (a.card_title.clone(), a))
            .collect())
    }

    async fn reports(&self) -> TestResult<BTreeMap<String, Report>> {
        let held = reports::list(&self.pool).await?;
        Ok(held.into_iter().map(|r| (r.name.clone(), r)).collect())
    }

    async fn recipients_of_alert(&self, id: i64) -> TestResult<Vec<i64>> {
        let held = alerts::recipients(&self.pool, id).await?;
        let mut ids: Vec<i64> = held.iter().map(|r| r.user_id).collect();
        ids.sort_unstable();
        Ok(ids)
    }
}

/// The part of the report under `heading`, up to the next section.
fn section<'a>(text: &'a str, heading: &str) -> Result<&'a str, Box<dyn Error>> {
    let rest = text.split(heading).nth(1).ok_or("no such section")?;
    Ok(rest.split("\n##").next().unwrap_or(rest))
}

fn count_of(text: &str) -> TestResult<(usize, usize)> {
    let count = |label: &str| -> TestResult<usize> {
        let line = text.lines().find(|line| line.starts_with(label));
        let number = line.and_then(|line| line.rsplit(": ").next());
        Ok(number.ok_or("no count")?.parse()?)
    };
    Ok((
        count("* تنبيهات أُنشئت موقوفة")?,
        count("* تقارير مجدولة أُنشئت موقوفة")?,
    ))
}

async fn assert_the_three_alerts(mijhar: &Mijhar) -> TestResult<()> {
    let held = mijhar.alerts().await?;
    let viewer = mijhar.id("viewer@example.com")?;
    let admin = mijhar.id("admin@example.com")?;
    assert_eq!(
        held.keys().collect::<Vec<_>>(),
        ["Late orders", "Orders today", "Revenue by day"]
    );
    for alert in held.values() {
        assert!(alert.paused_at.is_some(), "{}", alert.name);
        assert_eq!(alert.next_check_at, None);
        assert_eq!(alert.name, alert.card_title);
        assert_eq!(alert.created_by, admin);
        assert!(alert.filters.0.is_empty());
    }

    let progress = &held["Orders today"];
    assert_eq!(
        (progress.op, progress.limit.as_deref()),
        (Op::Gt, Some("50"))
    );
    assert_eq!(progress.value, AlertValue::Card(NoColumn {}));
    assert_eq!(
        (progress.frequency, progress.hour, progress.repeat),
        (Frequency::Daily, Some(9), Repeat::Once)
    );
    let ids = mijhar.recipients_of_alert(progress.id).await?;
    assert_eq!(ids, [viewer]);

    let line = &held["Revenue by day"];
    assert_eq!((line.op, line.limit.as_deref()), (Op::Lt, Some("1000")));
    let column = ColumnPick {
        column: "total".to_owned(),
        pick: Pick::Min,
    };
    assert_eq!(line.value, AlertValue::Column(column));
    // Weekly in Metabase, daily here.
    assert_eq!(
        (line.frequency, line.hour, line.repeat),
        (Frequency::Daily, Some(8), Repeat::Daily)
    );

    let table = &held["Late orders"];
    assert_eq!((table.op, table.limit.as_deref()), (Op::Rows, None));
    assert_eq!((table.frequency, table.hour), (Frequency::Hourly, None));
    let ids = mijhar.recipients_of_alert(table.id).await?;
    assert_eq!(ids, [admin, viewer]);
    Ok(())
}

#[tokio::test]
async fn alerts_are_created_paused_with_their_condition_schedule_and_users() {
    let mijhar = Mijhar::new(true).await.unwrap();
    let text = mijhar.import(&fixture("export"), &["--apply"]).unwrap();
    assert_eq!(count_of(&text).unwrap(), (3, 2), "{text}");
    assert_the_three_alerts(&mijhar).await.unwrap();
}

#[tokio::test]
async fn an_older_metabase_gives_the_same_alerts() {
    let mijhar = Mijhar::new(true).await.unwrap();
    let export = mijhar
        .copy_of_export(&[("alerts.json", Some("old/alerts.json"))])
        .unwrap();
    mijhar.import(&export, &["--apply"]).unwrap();
    assert_the_three_alerts(&mijhar).await.unwrap();
}

#[tokio::test]
async fn subscriptions_become_paused_reports_with_their_rhythm_and_filters() {
    let mijhar = Mijhar::new(true).await.unwrap();
    mijhar.import(&fixture("export"), &["--apply"]).unwrap();
    let held = mijhar.reports().await.unwrap();
    assert_eq!(
        held.keys().collect::<Vec<_>>(),
        ["First Monday", "Weekly sales"]
    );
    for report in held.values() {
        assert!(report.paused_at.is_some() && report.next_run_at.is_none());
        let recipients = reports::recipients(&mijhar.pool, report.id).await.unwrap();
        let ids: Vec<i64> = recipients.iter().map(|r| r.user_id).collect();
        assert_eq!(ids, [mijhar.id("viewer@example.com").unwrap()]);
    }

    let weekly = &held["Weekly sales"];
    assert_eq!((weekly.cadence, weekly.hour), (Cadence::Weekly, 7));
    assert_eq!(weekly.weekdays.days(), [0]);
    let expected = [
        ("city", "Riyadh"),
        ("created_from", "@day:7"),
        ("created_to", "@day:1"),
        // The filter's default, which Metabase sent with the mail.
        ("since", "@day:1"),
    ]
    .map(|(name, value)| (name.to_owned(), vec![value.to_owned()]));
    assert_eq!(weekly.filters.0, expected.into());

    let monthly = &held["First Monday"];
    assert_eq!((monthly.cadence, monthly.hour), (Cadence::Monthly, 6));
    assert_eq!(monthly.month_day, Some(1));
}

#[tokio::test]
async fn the_report_names_what_was_lost_and_what_was_not_created() {
    let mijhar = Mijhar::new(true).await.unwrap();
    let text = mijhar.import(&fixture("export"), &["--apply"]).unwrap();

    let partial = section(&text, "### نُقلت ناقصة").unwrap();
    let progress = "* تنبيه «Orders today» (رقم 11) على لوحة «Sales board»:\n  \
        * قناة Slack لا تُنقل\n  \
        * مستلم ليس مستخدماً في مِجهَر: outsider@example.net\n";
    assert!(partial.contains(progress), "{partial}");
    let line = "* تنبيه «Revenue by day» (رقم 12) على لوحة «Sales board»:\n  \
        * الإيقاع: كان أسبوعياً، وصار يومياً\n";
    assert!(partial.contains(line), "{partial}");
    assert!(!partial.contains("Late orders"), "{partial}");
    assert!(partial.contains("* تقرير «First Monday» (رقم 22)"));
    assert!(partial.contains("مثل أول اثنين"));
    // Only the report without a city has a card that cannot run.
    assert_eq!(
        partial
            .matches("البطاقة «Orders by city» تحتاج قيمة")
            .count(),
        1,
        "{partial}"
    );

    let skipped = section(&text, "### لم تُنقل").unwrap();
    for line in [
        "* تنبيه «Revenue by day» (رقم 14): شرط «ظهرت نتائج»",
        "* تنبيه «Orders today» (رقم 15): بلا قناة بريد (قنواته: webhook)",
        "* تنبيه «Lonely» (رقم 16): بطاقته ليست في أي لوحة",
        "* تنبيه «Orders today» (رقم 17): لا مستلم فيه مستخدم في مِجهَر",
        "* اشتراك «Gone board» (رقم 23): لوحته لم تُنقل",
        "* اشتراك «Old pulse» (رقم 24): ليس اشتراك لوحة",
    ] {
        assert!(skipped.contains(line), "{line}\n{skipped}");
    }
}

#[tokio::test]
async fn a_dry_run_writes_nothing_and_a_second_run_creates_nothing() {
    let mijhar = Mijhar::new(true).await.unwrap();
    let text = mijhar.import(&fixture("export"), &[]).unwrap();
    assert!(text.contains("* تنبيهات ستُنشأ موقوفة: 3\n"), "{text}");
    assert!(text.contains("* تقارير مجدولة ستُنشأ موقوفة: 2\n"));
    assert!(mijhar.alerts().await.unwrap().is_empty());
    assert!(mijhar.reports().await.unwrap().is_empty());

    mijhar.import(&fixture("export"), &["--apply"]).unwrap();
    let text = mijhar.import(&fixture("export"), &["--apply"]).unwrap();
    assert_eq!(count_of(&text).unwrap(), (0, 0), "{text}");
    assert!(text.contains("* تنبيهات موجودة من قبل: 3\n"), "{text}");
    assert!(text.contains("* تقارير مجدولة موجودة من قبل: 2\n"));
    assert_eq!(alerts::list(&mijhar.pool, None).await.unwrap().len(), 3);
    assert_eq!(reports::list(&mijhar.pool).await.unwrap().len(), 2);
}

/// The owner imported the dashboards before the export had alerts.
#[tokio::test]
async fn a_later_export_attaches_to_the_dashboards_already_imported() {
    let mijhar = Mijhar::new(true).await.unwrap();
    let before = mijhar
        .copy_of_export(&[("alerts.json", None), ("subscriptions.json", None)])
        .unwrap();
    let text = mijhar.import(&before, &["--apply"]).unwrap();
    assert!(text.contains("أعد التصدير"), "{text}");
    assert!(mijhar.alerts().await.unwrap().is_empty());
    // The admin renamed a card since; its SQL still finds it.
    sqlx::query("UPDATE questions_all SET title = 'Overdue' WHERE title = 'Late orders'")
        .execute(&mijhar.pool)
        .await
        .unwrap();

    let text = mijhar.import(&fixture("export"), &["--apply"]).unwrap();
    assert!(
        text.contains("* لوحات موجودة من قبل (تُخطّيت): 1\n"),
        "{text}"
    );
    assert_eq!(count_of(&text).unwrap(), (3, 2), "{text}");
    let held = mijhar.alerts().await.unwrap();
    assert_eq!(held["Overdue"].name, "Late orders");
    assert_eq!(held["Overdue"].op, Op::Rows);
}

/// The dashboard three levels down: alerts and reports are found there, on
/// this run and the next.
#[tokio::test]
async fn alerts_and_reports_follow_their_dashboard_into_nested_folders() {
    let mijhar = Mijhar::new(true).await.unwrap();
    let export = mijhar.copy_of_export(&[]).unwrap();
    let collections = serde_json::json!([
        {"id": 4, "name": "Marketing", "location": "/", "personal": false},
        {"id": 7, "name": "Weekly", "location": "/4/", "personal": false},
        {"id": 9, "name": "Campaigns", "location": "/4/7/", "personal": false}
    ]);
    fs::write(export.join("collections.json"), collections.to_string()).unwrap();
    let path = export.join("dashboards/1.json");
    let mut board: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    board["collection_id"] = 9.into();
    fs::write(&path, board.to_string()).unwrap();

    mijhar.import(&export, &["--apply"]).unwrap();
    assert_eq!(
        common::contents(&mijhar.pool).await.unwrap(),
        [
            // The card on no dashboard, whose collection is the root one.
            "تحليلاتنا:",
            "Marketing:",
            "Marketing / Weekly:",
            "Marketing / Weekly / Campaigns: Sales board"
        ]
    );
    assert_the_three_alerts(&mijhar).await.unwrap();
    assert_eq!(mijhar.reports().await.unwrap().len(), 2);

    let again = mijhar.import(&export, &["--apply"]).unwrap();
    assert_eq!(count_of(&again).unwrap(), (0, 0), "{again}");
    assert_eq!(alerts::list(&mijhar.pool, None).await.unwrap().len(), 3);
    assert_eq!(reports::list(&mijhar.pool).await.unwrap().len(), 2);
}

#[tokio::test]
async fn without_an_admin_nothing_is_created_and_the_report_says_why() {
    let mijhar = Mijhar::new(false).await.unwrap();
    let text = mijhar.import(&fixture("export"), &["--apply"]).unwrap();
    assert_eq!(count_of(&text).unwrap(), (0, 0), "{text}");
    assert!(text.contains("لا مدير في مِجهَر"), "{text}");
    assert!(mijhar.alerts().await.unwrap().is_empty());
}

#[tokio::test]
async fn a_file_with_a_field_the_script_does_not_write_fails_the_import() {
    let mijhar = Mijhar::new(true).await.unwrap();
    let export = mijhar.copy_of_export(&[]).unwrap();
    let alert = r#"[{"id": 1, "card_id": 1, "condition": "has_result", "send_once": false,
        "channels": [{"type": "http", "recipients": [], "unresolved": 0, "schedules": [],
                      "url": "https://hooks.example.com/x"}]}]"#;
    fs::write(export.join("alerts.json"), alert).unwrap();
    let output = run(&export, &mijhar.db, &["--apply"]).unwrap();
    assert!(!output.status.success());
    assert!(mijhar.alerts().await.unwrap().is_empty());
}
