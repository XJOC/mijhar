//! The connection fields a new project is made from, and its slug.

use std::collections::HashSet;

use bi_store::models::Project;

use super::{NewProject, Refusal};
use crate::export::Database;

/// The port MySQL listens on, which Metabase leaves out when it is the default.
const DEFAULT_PORT: i64 = 3306;

/// The connection fields a project is created from, checked against the
/// limits of the admin screen (plan section 8).
pub(super) struct Connection<'a> {
    host: &'a str,
    port: i64,
    user: &'a str,
    db_name: &'a str,
}

impl<'a> Connection<'a> {
    pub(super) fn of(database: &'a Database) -> Result<Self, Refusal> {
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
    pub(super) fn matches(&self, project: &Project) -> bool {
        project.kind == "mysql"
            && project
                .db_host
                .as_deref()
                .is_some_and(|host| host.eq_ignore_ascii_case(self.host))
            && project.db_port == Some(self.port)
            && project.db_name == self.db_name
    }

    pub(super) fn same_as(&self, project: &NewProject) -> bool {
        project.host.eq_ignore_ascii_case(self.host)
            && project.port == self.port
            && project.db_name == self.db_name
    }

    pub(super) fn new_project(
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
