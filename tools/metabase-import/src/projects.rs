//! Decides which mijhar project each Metabase database without `--map` goes
//! to: one that already points at the same database, a new one built from
//! the connection fields of `databases.json`, or none. Pure: the projects
//! mijhar already has come in as a slice, and nothing is written here.

use std::collections::HashSet;

use bi_store::models::Project;
use bi_store::repos::projects::{ConnectionInput, ProjectInput};

use crate::classify::{Target, Targets};
use crate::export::{Database, Export};
use crate::plan::Plan;

/// The port MySQL listens on, which Metabase leaves out when it is the default.
const DEFAULT_PORT: i64 = 3306;
/// The column defaults of `projects` (`001_init.sql`); a test checks them.
const MAX_CONNECTIONS: i64 = 3;
const MAX_ROWS: i64 = 5000;
const MAX_BYTES: i64 = 8_388_608;
const QUERY_TIMEOUT_MS: i64 = 10_000;

/// A project the import creates, with no password: the admin types it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct NewProject {
    pub(crate) name: String,
    pub(crate) slug: String,
    pub(crate) host: String,
    pub(crate) port: i64,
    pub(crate) user: String,
    pub(crate) db_name: String,
    /// Metabase reaches it through an SSH tunnel, so the address may not be
    /// reachable from mijhar's server.
    pub(crate) tunnel: bool,
    /// The Metabase databases that share this connection.
    pub(crate) databases: Vec<i64>,
    /// Negative until the project is written: a placeholder the plan can
    /// carry without clashing with a real id.
    pub(crate) project_id: i64,
}

/// A project mijhar already has, found by its connection.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ReusedProject {
    pub(crate) database: i64,
    pub(crate) database_name: String,
    pub(crate) target: Target,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Refusal {
    /// The screen cannot connect to PostgreSQL (plan 2.22), so it needs
    /// `--map` to a project that reads its URL from the environment.
    Postgres,
    /// Any engine but MySQL; `None` when the export names none.
    Engine(Option<String>),
    /// A connection field that is absent or out of the screen's limits.
    Field(&'static str),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Refused {
    pub(crate) database: i64,
    pub(crate) database_name: String,
    pub(crate) reason: Refusal,
}

/// What `databases.json` and the existing projects decide, for the
/// databases a question reads and `--map` does not name.
#[derive(Debug, Default)]
pub(crate) struct Resolved {
    pub(crate) created: Vec<NewProject>,
    pub(crate) reused: Vec<ReusedProject>,
    pub(crate) refused: Vec<Refused>,
    /// Slugs of the projects some planned dashboard reads. A project nothing
    /// moves into is neither created nor reported.
    used: HashSet<String>,
}

pub(crate) fn resolve(export: &Export, mapped: &Targets, existing: &[Project]) -> Resolved {
    let mut out = Resolved::default();
    let Some(databases) = &export.databases else {
        return out;
    };
    let read: HashSet<i64> = export.cards.iter().filter_map(database_of).collect();
    let mut taken: HashSet<String> = existing.iter().map(|p| p.slug.clone()).collect();
    let mut listed: Vec<&Database> = databases.iter().collect();
    listed.sort_by_key(|d| d.id);
    for database in listed {
        if mapped.contains_key(&database.id) || !read.contains(&database.id) {
            continue;
        }
        let name = database.name.clone().unwrap_or_default();
        let fields = match Connection::of(database) {
            Ok(fields) => fields,
            Err(reason) => {
                out.refused.push(Refused {
                    database: database.id,
                    database_name: name,
                    reason,
                });
                continue;
            }
        };
        if let Some(project) = existing.iter().find(|p| fields.matches(p)) {
            let target = Target {
                project_id: project.id,
                slug: project.slug.clone(),
                db_name: project.db_name.clone(),
            };
            out.reused.push(ReusedProject {
                database: database.id,
                database_name: name,
                target,
            });
        } else if let Some(project) = out.created.iter_mut().find(|p| fields.same_as(p)) {
            project.databases.push(database.id);
            project.tunnel |= database.tunnel;
        } else {
            let placeholder = -i64::try_from(out.created.len() + 1).unwrap_or(i64::MAX);
            let project = fields.new_project(database, &mut taken, placeholder);
            out.created.push(project);
        }
    }
    out
}

/// The Metabase database a card reads, as `classify` finds it.
fn database_of(card: &crate::export::Card) -> Option<i64> {
    card.database_id
        .or(card.dataset_query.as_ref().and_then(|query| query.database))
}

/// The connection fields a project is created from, checked against the
/// limits of the admin screen (plan section 8).
struct Connection<'a> {
    host: &'a str,
    port: i64,
    user: &'a str,
    db_name: &'a str,
}

impl<'a> Connection<'a> {
    fn of(database: &'a Database) -> Result<Self, Refusal> {
        match database.engine.as_deref() {
            Some("mysql") => {}
            Some("postgres") => return Err(Refusal::Postgres),
            other => return Err(Refusal::Engine(other.map(str::to_owned))),
        }
        let text = |value: &'a Option<String>| value.as_deref().map(str::trim).unwrap_or("");
        let host = text(&database.host);
        let user = text(&database.user);
        let db_name = text(&database.dbname);
        let port = database.port.unwrap_or(DEFAULT_PORT);
        if host.is_empty() || host.chars().count() > 255 || host.contains(char::is_whitespace) {
            return Err(Refusal::Field("host"));
        }
        if !(1..=65535).contains(&port) {
            return Err(Refusal::Field("port"));
        }
        if user.is_empty() || user.chars().count() > 80 {
            return Err(Refusal::Field("user"));
        }
        if db_name.is_empty() {
            return Err(Refusal::Field("dbname"));
        }
        Ok(Connection {
            host,
            port,
            user,
            db_name,
        })
    }

    /// The same address, port and database. Host names ignore case; the
    /// user does not matter, as the admin may have chosen another.
    fn matches(&self, project: &Project) -> bool {
        project.kind == "mysql"
            && project
                .db_host
                .as_deref()
                .is_some_and(|host| host.eq_ignore_ascii_case(self.host))
            && project.db_port == Some(self.port)
            && project.db_name == self.db_name
    }

    fn same_as(&self, project: &NewProject) -> bool {
        project.host.eq_ignore_ascii_case(self.host)
            && project.port == self.port
            && project.db_name == self.db_name
    }

    fn new_project(
        &self,
        database: &Database,
        taken: &mut HashSet<String>,
        project_id: i64,
    ) -> NewProject {
        let listed = database.name.as_deref().map(str::trim).unwrap_or("");
        let name = if listed.is_empty() {
            self.db_name
        } else {
            listed
        };
        let base = match slugify(name) {
            slug if slug.is_empty() => format!("db-{}", database.id),
            slug => slug,
        };
        let slug = unique(base, taken);
        taken.insert(slug.clone());
        NewProject {
            name: name.to_owned(),
            slug,
            host: self.host.to_owned(),
            port: self.port,
            user: self.user.to_owned(),
            db_name: self.db_name.to_owned(),
            tunnel: database.tunnel,
            databases: vec![database.id],
            project_id,
        }
    }
}

/// Lowercase Latin letters and digits, each other run becoming one `-`.
fn slugify(text: &str) -> String {
    let mut out = String::new();
    for c in text.chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c.to_ascii_lowercase());
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_end_matches('-').to_owned()
}

/// `base`, or `base-2`, `base-3` and so on, the first one not taken.
fn unique(base: String, taken: &HashSet<String>) -> String {
    if !taken.contains(&base) {
        return base;
    }
    let mut n = 2_u32;
    loop {
        let candidate = format!("{base}-{n}");
        if !taken.contains(&candidate) {
            return candidate;
        }
        n = n.saturating_add(1);
    }
}

impl Resolved {
    /// The projects to plan with: every new one under its placeholder id,
    /// so the rest of the plan does not change with the dry run.
    pub(crate) fn targets(&self) -> Targets {
        let created = self.created.iter().flat_map(|project| {
            let target = Target {
                project_id: project.project_id,
                slug: project.slug.clone(),
                db_name: project.db_name.clone(),
            };
            project
                .databases
                .iter()
                .map(move |id| (*id, target.clone()))
        });
        let reused = self.reused.iter().map(|r| (r.database, r.target.clone()));
        created.chain(reused).collect()
    }

    /// Records which projects the plan moves dashboards into.
    pub(crate) fn mark_used(&mut self, plan: &Plan) {
        self.used = plan
            .dashboards
            .iter()
            .flat_map(|d| d.projects.iter().map(|p| p.slug.clone()))
            .collect();
    }

    /// The new projects some dashboard moves into.
    pub(crate) fn new_projects(&self) -> impl Iterator<Item = &NewProject> {
        self.created.iter().filter(|p| self.used.contains(&p.slug))
    }

    pub(crate) fn new_projects_mut(&mut self) -> impl Iterator<Item = &mut NewProject> {
        let used = &self.used;
        self.created.iter_mut().filter(|p| used.contains(&p.slug))
    }

    /// The existing projects some dashboard moves into.
    pub(crate) fn reused_projects(&self) -> impl Iterator<Item = &ReusedProject> {
        self.reused
            .iter()
            .filter(|r| self.used.contains(&r.target.slug))
    }
}

impl NewProject {
    /// What `projects::create` writes: the connection fields and no password.
    pub(crate) fn input(&self) -> ProjectInput {
        ProjectInput {
            name: self.name.clone(),
            slug: self.slug.clone(),
            kind: "mysql".to_owned(),
            connection: ConnectionInput::Fields {
                host: self.host.clone(),
                port: self.port,
                user: self.user.clone(),
                password: None,
            },
            db_name: self.db_name.clone(),
            max_connections: MAX_CONNECTIONS,
            max_rows: MAX_ROWS,
            max_bytes: MAX_BYTES,
            query_timeout_ms: QUERY_TIMEOUT_MS,
            is_active: true,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use bi_store::repos::projects;
    use serde_json::{Value, json};
    use sqlx::SqlitePool;

    use super::*;
    use crate::mbql::Catalog;

    fn database(id: i64, name: &str, host: &str, dbname: &str) -> Value {
        json!({"id": id, "name": name, "engine": "mysql", "host": host, "port": null,
               "dbname": dbname, "user": "reader", "ssl": false, "tunnel": false})
    }

    /// A card on each listed Metabase database.
    fn export(databases: Option<Value>, read: &[i64]) -> Export {
        let cards: Vec<Value> = read
            .iter()
            .map(|id| json!({"id": *id + 100, "name": "card", "database_id": id}))
            .collect();
        Export {
            cards: serde_json::from_value(Value::Array(cards)).unwrap(),
            dashboards: Vec::new(),
            collections: HashMap::new(),
            catalog: Catalog::default(),
            databases: databases.map(|d| serde_json::from_value(d).unwrap()),
        }
    }

    async fn store() -> (tempfile::TempDir, SqlitePool) {
        let dir = tempfile::tempdir().unwrap();
        let pool = bi_store::db::open(&dir.path().join("mijhar.db"))
            .await
            .unwrap();
        (dir, pool)
    }

    fn input(slug: &str, connection: ConnectionInput, db_name: &str) -> ProjectInput {
        ProjectInput {
            name: slug.to_owned(),
            slug: slug.to_owned(),
            kind: "mysql".to_owned(),
            connection,
            db_name: db_name.to_owned(),
            ..NewProject::input(&sample())
        }
    }

    fn sample() -> NewProject {
        NewProject {
            name: "n".to_owned(),
            slug: "n".to_owned(),
            host: "h".to_owned(),
            port: 1,
            user: "u".to_owned(),
            db_name: "d".to_owned(),
            tunnel: false,
            databases: vec![1],
            project_id: -1,
        }
    }

    fn resolved(databases: Value, read: &[i64]) -> Resolved {
        resolve(&export(Some(databases), read), &Targets::new(), &[])
    }

    #[test]
    fn a_database_becomes_a_project_from_its_fields() {
        let out = resolved(
            json!([database(2, "Shop Analytics", "db.example.com", "shop")]),
            &[2],
        );
        let expected = NewProject {
            name: "Shop Analytics".to_owned(),
            slug: "shop-analytics".to_owned(),
            host: "db.example.com".to_owned(),
            port: 3306,
            user: "reader".to_owned(),
            db_name: "shop".to_owned(),
            tunnel: false,
            databases: vec![2],
            project_id: -1,
        };
        assert_eq!(out.created, [expected]);
        assert_eq!(out.targets()[&2].project_id, -1);
    }

    #[test]
    fn a_map_wins_and_a_database_no_question_reads_is_left_alone() {
        let databases = json!([
            database(2, "Shop", "a", "shop"),
            database(3, "Crm", "b", "crm"),
            database(4, "Idle", "c", "idle")
        ]);
        let mapped = Targets::from([(
            2,
            Target {
                project_id: 1,
                slug: "shop".to_owned(),
                db_name: "shop".to_owned(),
            },
        )]);
        let out = resolve(&export(Some(databases), &[2, 3]), &mapped, &[]);
        let slugs: Vec<_> = out.created.iter().map(|p| p.slug.as_str()).collect();
        assert_eq!(slugs, ["crm"]);
    }

    #[test]
    fn an_export_without_a_database_list_creates_nothing() {
        let out = resolve(&export(None, &[2]), &Targets::new(), &[]);
        assert!(out.created.is_empty() && out.reused.is_empty() && out.refused.is_empty());
    }

    #[test]
    fn the_name_falls_back_to_the_database_and_the_slug_to_the_id() {
        let out = resolved(
            json!([
                database(2, "  ", "a", "Sales_DB"),
                database(7, "تحليل", "b", "x")
            ]),
            &[2, 7],
        );
        let named: Vec<_> = out.created.iter().map(|p| (&*p.name, &*p.slug)).collect();
        assert_eq!(named, [("Sales_DB", "sales-db"), ("تحليل", "db-7")]);
    }

    #[test]
    fn a_repeated_slug_takes_a_number() {
        let out = resolved(
            json!([
                database(2, "Shop", "a", "one"),
                database(3, "shop", "b", "two"),
                database(4, "SHOP", "c", "three")
            ]),
            &[2, 3, 4],
        );
        let slugs: Vec<_> = out.created.iter().map(|p| p.slug.as_str()).collect();
        assert_eq!(slugs, ["shop", "shop-2", "shop-3"]);
        let ids: Vec<_> = out.created.iter().map(|p| p.project_id).collect();
        assert_eq!(ids, [-1, -2, -3]);
    }

    #[test]
    fn two_databases_with_one_connection_share_a_project() {
        let mut second = database(5, "Shop copy", "DB.example.com", "shop");
        second["tunnel"] = json!(true);
        let out = resolved(
            json!([database(2, "Shop", "db.example.com", "shop"), second]),
            &[2, 5],
        );
        assert_eq!(out.created.len(), 1);
        assert_eq!(out.created[0].databases, [2, 5]);
        assert!(out.created[0].tunnel);
        assert_eq!(out.targets()[&5].slug, "shop");
    }

    #[test]
    fn what_the_screen_cannot_connect_to_is_refused_with_the_reason() {
        let mut postgres = database(2, "Pg", "a", "pg");
        postgres["engine"] = json!("postgres");
        let mut h2 = database(3, "Sample", "a", "s");
        h2["engine"] = json!("h2");
        let mut none = database(4, "None", "a", "s");
        none["engine"] = Value::Null;
        let mut no_host = database(5, "NoHost", "a", "s");
        no_host["host"] = Value::Null;
        let mut no_user = database(6, "NoUser", "a", "s");
        no_user["user"] = json!(" ");
        let no_db = database(7, "NoDb", "a", "");
        let mut bad_port = database(8, "BadPort", "a", "s");
        bad_port["port"] = json!(70000);
        let mut spaced = database(9, "Spaced", "my host", "s");
        spaced["port"] = json!(3306);
        let databases = json!([
            postgres, h2, none, no_host, no_user, no_db, bad_port, spaced
        ]);
        let out = resolved(databases, &[2, 3, 4, 5, 6, 7, 8, 9]);
        assert!(out.created.is_empty());
        let reasons: Vec<_> = out.refused.iter().map(|r| r.reason.clone()).collect();
        let expected = [
            Refusal::Postgres,
            Refusal::Engine(Some("h2".to_owned())),
            Refusal::Engine(None),
            Refusal::Field("host"),
            Refusal::Field("user"),
            Refusal::Field("dbname"),
            Refusal::Field("port"),
            Refusal::Field("host"),
        ];
        assert_eq!(reasons, expected);
    }

    #[tokio::test]
    async fn a_project_with_the_same_connection_is_used_instead_of_a_new_one() {
        let (_dir, pool) = store().await;
        let fields = |host: &str, port| ConnectionInput::Fields {
            host: host.to_owned(),
            port,
            user: "someone-else".to_owned(),
            password: None,
        };
        let env = ConnectionInput::EnvUrl("SHOP_URL".to_owned());
        // Same host in another case matches; another port, database, kind
        // or a URL in the environment does not.
        let make = [
            input("other-port", fields("db.example.com", 3307), "shop"),
            input("other-db", fields("db.example.com", 3306), "crm"),
            input("by-url", env, "shop"),
            input("manual", fields("DB.Example.com", 3306), "shop"),
        ];
        for project in &make {
            projects::create(&pool, project).await.unwrap();
        }
        let existing = projects::list(&pool).await.unwrap();
        let databases = json!([database(2, "Shop", "db.example.com", "shop")]);
        let out = resolve(&export(Some(databases), &[2]), &Targets::new(), &existing);
        assert!(out.created.is_empty());
        assert_eq!(out.reused.len(), 1);
        assert_eq!(out.reused[0].target.slug, "manual");
        assert_eq!(out.targets()[&2].slug, "manual");
    }

    #[tokio::test]
    async fn a_new_slug_avoids_every_existing_one() {
        let (_dir, pool) = store().await;
        let env = ConnectionInput::EnvUrl("SHOP_URL".to_owned());
        projects::create(&pool, &input("shop", env, "other"))
            .await
            .unwrap();
        let existing = projects::list(&pool).await.unwrap();
        let databases = json!([database(2, "Shop", "db.example.com", "shop")]);
        let out = resolve(&export(Some(databases), &[2]), &Targets::new(), &existing);
        assert_eq!(out.created[0].slug, "shop-2");
    }

    #[tokio::test]
    async fn the_limits_are_the_column_defaults() {
        let (_dir, pool) = store().await;
        sqlx::query(
            "INSERT INTO projects (name, slug, db_name, env_url_key) VALUES ('a', 'a', 'a', 'A')",
        )
        .execute(&pool)
        .await
        .unwrap();
        let stored = &projects::list(&pool).await.unwrap()[0];
        let wanted = sample().input();
        let limits = |max_connections, max_rows, max_bytes, timeout, active| {
            (max_connections, max_rows, max_bytes, timeout, active)
        };
        assert_eq!(
            limits(
                stored.max_connections,
                stored.max_rows,
                stored.max_bytes,
                stored.query_timeout_ms,
                stored.is_active
            ),
            limits(
                wanted.max_connections,
                wanted.max_rows,
                wanted.max_bytes,
                wanted.query_timeout_ms,
                wanted.is_active
            )
        );
    }

    #[test]
    fn only_the_projects_a_dashboard_moves_into_count_as_used() {
        let databases = json!([
            database(2, "Shop", "a", "shop"),
            database(3, "Crm", "b", "crm")
        ]);
        let mut export = export(Some(databases), &[2, 3]);
        for card in &mut export.cards {
            card.dataset_query =
                serde_json::from_value(json!({"type": "native", "native": {"query": "SELECT 1"}}))
                    .unwrap();
        }
        export.dashboards = serde_json::from_value(
            json!([{"id": 1, "name": "D", "dashcards": [{"card_id": 103}]}]),
        )
        .unwrap();
        let mut out = resolve(&export, &Targets::new(), &[]);
        let plan = crate::plan::plan(&export, &out.targets(), &crate::plan::Existing::default());
        out.mark_used(&plan);
        let slugs: Vec<_> = out.new_projects().map(|p| p.slug.as_str()).collect();
        assert_eq!(slugs, ["crm"]);
    }
}
