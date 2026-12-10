//! A temporary mijhar that `fixtures/questions` is imported into, and what
//! the question tests read from it. Each of them uses a part.

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use bi_store::models::{Question, Widget};
use bi_store::repos::{dashboards, folders, questions, users, widgets};
use sqlx::SqlitePool;
use tempfile::TempDir;

use super::{TestResult, create_project, roots, stdout};

pub fn run(db: &Path, extra: &[&str]) -> io::Result<Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/questions"))
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop"])
        .args(extra)
        .output()
}

pub struct Mijhar {
    _dir: TempDir,
    pub db: PathBuf,
    pub pool: SqlitePool,
}

impl Mijhar {
    /// With the project, an admin and the user the alerts go to.
    pub async fn new() -> TestResult<Self> {
        let dir = tempfile::tempdir()?;
        let db = dir.path().join("mijhar.db");
        let pool = bi_store::db::open(&db).await?;
        create_project(&pool, "shop").await?;
        users::create_admin(&pool, "admin@example.com", "Admin").await?;
        let role = sqlx::query_scalar("SELECT id FROM roles WHERE name = 'مشاهد'")
            .fetch_one(&pool)
            .await?;
        users::create(&pool, "viewer@example.com", "Viewer", role).await?;
        Ok(Self {
            _dir: dir,
            db,
            pool,
        })
    }

    pub fn import(&self, extra: &[&str]) -> TestResult<String> {
        stdout(run(&self.db, extra))
    }

    /// Every saved question as `folder / title`, with its id. Twins are
    /// told apart by their SQL.
    pub async fn saved(&self) -> TestResult<Vec<(String, Question)>> {
        let tree = folders::tree(&self.pool).await?;
        let mut out = Vec::new();
        for folder in roots(&self.pool).await? {
            for summary in questions::list(&self.pool, &[folder.id]).await? {
                let question = questions::get(&self.pool, summary.id).await?;
                out.push((format!("{} / {}", folder.name, question.title), question));
            }
        }
        assert_eq!(
            tree.len(),
            roots(&self.pool).await?.len(),
            "all are projects"
        );
        Ok(out)
    }

    /// The cards of a dashboard by title.
    pub async fn cards(&self, board: &str) -> TestResult<BTreeMap<String, Widget>> {
        for folder in roots(&self.pool).await? {
            let held = dashboards::list(&self.pool, folder.id).await?;
            if let Some(found) = held.iter().find(|d| d.title == board) {
                let cards = widgets::list(&self.pool, found.id).await?;
                return Ok(cards.into_iter().map(|w| (w.title.clone(), w)).collect());
            }
        }
        Err(format!("no dashboard {board}").into())
    }

    pub async fn filters(&self, board: &str) -> TestResult<Vec<String>> {
        let id: i64 = sqlx::query_scalar("SELECT id FROM dashboards WHERE title = ?")
            .bind(board)
            .fetch_one(&self.pool)
            .await?;
        let board = dashboards::get(&self.pool, id).await?;
        Ok(board.filters.into_iter().map(|f| f.name).collect())
    }

    pub async fn rename(&self, from: &str, to: &str) -> TestResult<()> {
        sqlx::query("UPDATE dashboards_all SET title = ? WHERE title = ?")
            .bind(to)
            .bind(from)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn set_sql(&self, title: &str, sql: &str) -> TestResult<()> {
        sqlx::query(
            "UPDATE questions_all SET sql_query = ? WHERE title = ? AND folder_id IS NOT NULL",
        )
        .bind(sql)
        .bind(title)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}

/// The saved question a card shows.
pub fn shows(card: &Widget) -> Option<i64> {
    card.question.map(|question| question.id)
}

pub fn has_lines(text: &str, lines: &[&str]) {
    for line in lines {
        assert!(text.contains(line), "missing {line:?} in:\n{text}");
    }
}
