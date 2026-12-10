//! `mijhar backup <path>`: a full copy of the application database written
//! to a new file while the server keeps running.

use std::fs::{self, File, OpenOptions};
use std::io;
use std::path::{Path, PathBuf};

use bi_store::StoreError;

#[derive(Debug, thiserror::Error)]
pub(crate) enum BackupError {
    #[error("no database at {}; check DATABASE_PATH", .0.display())]
    NoDatabase(PathBuf),
    #[error("{} does not name a file", .0.display())]
    NotAFile(PathBuf),
    #[error("folder {} does not exist", .0.display())]
    NoFolder(PathBuf),
    #[error("{} already exists; a backup never replaces a file", .0.display())]
    Exists(PathBuf),
    #[error("{} is not valid UTF-8", .0.display())]
    NotUnicode(PathBuf),
    #[error("could not write {}", .0.display())]
    Io(PathBuf, #[source] io::Error),
    #[error("could not copy the database")]
    Copy(#[source] StoreError),
}

#[derive(Debug)]
pub(crate) struct Written {
    /// Absolute, so the operator sees where the file went.
    pub(crate) path: PathBuf,
    pub(crate) bytes: u64,
}

/// Copies the database at `database` into the new file `dest`.
pub(crate) async fn write(database: &Path, dest: &Path) -> Result<Written, BackupError> {
    if !database.is_file() {
        return Err(BackupError::NoDatabase(database.to_owned()));
    }
    let path = resolve(dest)?;
    let utf8 = path
        .to_str()
        .ok_or_else(|| BackupError::NotUnicode(path.clone()))?;
    let file = create(&path)?;
    if let Err(err) = bi_store::db::backup(database, utf8).await {
        // Leave nothing behind, so the same name works on the next attempt.
        if let Err(cleanup) = fs::remove_file(&path) {
            tracing::warn!(error = %cleanup, "could not remove the unfinished backup");
        }
        return Err(BackupError::Copy(err));
    }
    // SQLite wrote through its own handle; this one still names the same file.
    let bytes = file
        .metadata()
        .map_err(|err| BackupError::Io(path.clone(), err))?
        .len();
    Ok(Written { path, bytes })
}

/// The absolute form of `dest`, in a folder that must already exist. An
/// absolute path also keeps SQLite from reading a `file:` name as a URI.
fn resolve(dest: &Path) -> Result<PathBuf, BackupError> {
    let name = dest
        .file_name()
        .ok_or_else(|| BackupError::NotAFile(dest.to_owned()))?;
    let folder = match dest.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent,
        _ => Path::new("."),
    };
    let folder = fs::canonicalize(folder)
        .ok()
        .filter(|folder| folder.is_dir())
        .ok_or_else(|| BackupError::NoFolder(folder.to_owned()))?;
    Ok(folder.join(name))
}

/// Creates the empty file SQLite then fills. `create_new` fails if anything
/// already has this name, even a dangling symlink, and the mode is set before
/// any row is written: the copy holds user emails and session hashes.
fn create(path: &Path) -> Result<File, BackupError> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(path).map_err(|err| match err.kind() {
        io::ErrorKind::AlreadyExists => BackupError::Exists(path.to_owned()),
        _ => BackupError::Io(path.to_owned(), err),
    })
}

#[cfg(test)]
mod tests {
    use std::fs;

    use bi_store::models::Role;
    use bi_store::repos::users;

    use super::*;
    use crate::test_support;
    use crate::test_support::fixtures;

    #[tokio::test]
    async fn writes_a_copy_with_the_same_rows() {
        let (dir, state) = test_support::state().await.unwrap();
        fixtures::user(&state.pool, "a@x.com", "", Role::Admin)
            .await
            .unwrap();
        let dest = dir.path().join("copy.db");

        let written = write(&state.config.database_path, &dest).await.unwrap();

        assert_eq!(written.path, fs::canonicalize(&dest).unwrap());
        assert_eq!(written.bytes, fs::metadata(&dest).unwrap().len());
        let copy = bi_store::db::open(&dest).await.unwrap();
        assert!(
            users::find_by_email(&copy, "a@x.com")
                .await
                .unwrap()
                .is_some()
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn only_the_owner_can_read_the_copy() {
        use std::os::unix::fs::PermissionsExt;

        let (dir, state) = test_support::state().await.unwrap();
        let dest = dir.path().join("copy.db");

        write(&state.config.database_path, &dest).await.unwrap();

        let mode = fs::metadata(&dest).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }

    #[tokio::test]
    async fn refuses_an_existing_file_and_leaves_it() {
        let (dir, state) = test_support::state().await.unwrap();
        let full = dir.path().join("full.db");
        fs::write(&full, "keep me").unwrap();
        // SQLite itself would write into an empty file.
        let empty = dir.path().join("empty.db");
        fs::write(&empty, "").unwrap();

        for dest in [&full, &empty] {
            let result = write(&state.config.database_path, dest).await;
            assert!(matches!(result, Err(BackupError::Exists(_))), "{dest:?}");
        }
        assert_eq!(fs::read_to_string(&full).unwrap(), "keep me");
        assert_eq!(fs::read_to_string(&empty).unwrap(), "");
    }

    #[tokio::test]
    async fn refuses_a_missing_folder_without_creating_it() {
        let (dir, state) = test_support::state().await.unwrap();
        let folder = dir.path().join("missing");

        let result = write(&state.config.database_path, &folder.join("copy.db")).await;

        assert!(matches!(result, Err(BackupError::NoFolder(_))));
        assert!(!folder.exists());
    }

    #[tokio::test]
    async fn refuses_a_file_as_the_folder() {
        let (dir, state) = test_support::state().await.unwrap();
        let file = dir.path().join("file");
        fs::write(&file, "").unwrap();

        let result = write(&state.config.database_path, &file.join("copy.db")).await;

        assert!(matches!(result, Err(BackupError::NoFolder(_))));
    }

    #[tokio::test]
    async fn refuses_a_path_without_a_file_name() {
        let (dir, state) = test_support::state().await.unwrap();
        for dest in [Path::new("/"), &dir.path().join("..")] {
            let result = write(&state.config.database_path, dest).await;
            assert!(matches!(result, Err(BackupError::NotAFile(_))), "{dest:?}");
        }
    }

    #[tokio::test]
    async fn accepts_quotes_in_the_path() {
        let (dir, state) = test_support::state().await.unwrap();
        fixtures::user(&state.pool, "a@x.com", "", Role::Admin)
            .await
            .unwrap();
        let dest = dir.path().join("it's \"a\" copy.db");

        write(&state.config.database_path, &dest).await.unwrap();

        let copy = bi_store::db::open(&dest).await.unwrap();
        assert!(
            users::find_by_email(&copy, "a@x.com")
                .await
                .unwrap()
                .is_some()
        );
    }

    #[tokio::test]
    async fn refuses_a_missing_database_without_creating_anything() {
        let dir = tempfile::tempdir().unwrap();
        let database = dir.path().join("missing.db");
        let dest = dir.path().join("copy.db");

        let result = write(&database, &dest).await;

        assert!(matches!(result, Err(BackupError::NoDatabase(_))));
        assert!(!database.exists());
        assert!(!dest.exists());
    }

    /// The key file sits in the same folder, and a copy of the data alone
    /// must open no project database.
    #[tokio::test]
    async fn the_key_file_stays_out_of_the_copy() {
        let (dir, state) = test_support::state().await.unwrap();
        crate::key_file::load_beside(&state.config.database_path).unwrap();
        let key = fs::read_to_string(dir.path().join("secret.key")).unwrap();
        let dest = dir.path().join("copy.db");

        write(&state.config.database_path, &dest).await.unwrap();

        let copy = fs::read(&dest).unwrap();
        let key = key.trim_end().as_bytes();
        assert!(!copy.windows(key.len()).any(|w| w.eq_ignore_ascii_case(key)));
        let raw = crate::auth::hex::decode(std::str::from_utf8(key).unwrap()).unwrap();
        assert!(!copy.windows(raw.len()).any(|w| w == raw));
    }

    #[tokio::test]
    async fn removes_its_file_when_the_copy_fails() {
        let dir = tempfile::tempdir().unwrap();
        let database = dir.path().join("not-sqlite.db");
        fs::write(&database, "this is not a database file").unwrap();
        let dest = dir.path().join("copy.db");

        let result = write(&database, &dest).await;

        assert!(matches!(result, Err(BackupError::Copy(_))));
        assert!(!dest.exists());
    }
}
