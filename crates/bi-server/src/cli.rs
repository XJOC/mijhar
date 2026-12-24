use std::io::BufRead;
use std::path::{Path, PathBuf};

use bi_store::StoreError;
use bi_store::repos::users;
use clap::{Parser, Subcommand};
use sqlx::SqlitePool;

use crate::auth::password::{self, Hasher};
use crate::backup::{self, BackupError};
use crate::error::AppError;
use crate::import_metabase::ImportArgs;

/// Without a command, `mijhar` runs the server.
#[derive(Debug, Parser)]
#[command(name = "mijhar", version, about)]
pub struct Cli {
    #[command(subcommand)]
    pub command: Option<Command>,
}

#[derive(Debug, Subcommand)]
pub enum Command {
    /// Add an admin, who can then sign in with this email.
    CreateAdmin {
        #[arg(long)]
        email: String,
    },
    /// Set a user's password, read as one line from standard input, and end
    /// all of the user's sessions.
    SetPassword { email: String },
    /// Copy the whole database to a new file, while the server keeps running.
    Backup {
        /// The new file. Its folder must exist, and an existing file is
        /// never replaced.
        path: PathBuf,
    },
    /// Import questions, dashboards, alerts and databases from Metabase.
    /// Only --apply saves imported content. Even a preview applies pending migrations
    /// to the Mijhar database. Back it up before the first preview.
    ///
    /// A server running the same version can stay online. Set METABASE_API_KEY
    /// or enter the API key at the prompt.
    ImportMetabase(ImportArgs),
}

#[derive(Debug, thiserror::Error)]
pub enum CreateAdminError {
    #[error("not an email address")]
    InvalidEmail,
    #[error("a user with this email already exists")]
    Exists,
    #[error("could not create the admin")]
    Store(#[source] StoreError),
}

pub async fn create_admin(pool: &SqlitePool, email: &str) -> Result<(), CreateAdminError> {
    let email = email.trim();
    let valid = email
        .split_once('@')
        .is_some_and(|(local, domain)| !local.is_empty() && domain.contains('.'));
    if !valid {
        return Err(CreateAdminError::InvalidEmail);
    }
    let user = users::create_admin(pool, email, "")
        .await
        .map_err(|err| match err {
            StoreError::Conflict => CreateAdminError::Exists,
            other => CreateAdminError::Store(other),
        })?;
    // Command output the operator asked for, hence stdout rather than the log.
    println!("admin created: {}", user.email);
    Ok(())
}

#[derive(Debug, thiserror::Error)]
pub enum SetPasswordError {
    #[error("no password on standard input")]
    NoPassword,
    #[error("the password must be at least 10 characters")]
    TooShort,
    #[error("the password must be at most 128 characters")]
    TooLong,
    #[error("no user with this email")]
    NoUser,
    #[error("could not hash the password")]
    Hash,
    #[error("could not save the password")]
    Store(#[source] StoreError),
}

/// One line, without its line ending. Everything else in the line, spaces
/// included, is the password.
pub fn read_password_line(input: &mut impl BufRead) -> Result<String, SetPasswordError> {
    let mut line = String::new();
    let read = input
        .read_line(&mut line)
        .map_err(|_| SetPasswordError::NoPassword)?;
    if read == 0 {
        return Err(SetPasswordError::NoPassword);
    }
    Ok(line.trim_end_matches(['\n', '\r']).to_owned())
}

pub async fn set_password(
    pool: &SqlitePool,
    email: &str,
    new_password: String,
) -> Result<(), SetPasswordError> {
    password::validate(&new_password).map_err(|err| match err {
        AppError::PasswordTooShort => SetPasswordError::TooShort,
        _ => SetPasswordError::TooLong,
    })?;
    let user = users::find_by_email(pool, email.trim())
        .await
        .map_err(SetPasswordError::Store)?
        .ok_or(SetPasswordError::NoUser)?;
    let hash = Hasher::new()
        .hash(new_password)
        .await
        .map_err(|_| SetPasswordError::Hash)?;
    users::set_password_hash(pool, user.id, &hash, None)
        .await
        .map_err(SetPasswordError::Store)?;
    println!("password set: {}", user.email);
    Ok(())
}

pub async fn backup(database: &Path, dest: &Path) -> Result<(), BackupError> {
    let written = backup::write(database, dest).await?;
    println!("{}\t{} bytes", written.path.display(), written.bytes);
    Ok(())
}

#[cfg(test)]
mod tests {
    use bi_store::models::Role;

    use super::*;
    use crate::test_support;

    #[test]
    fn import_help_distinguishes_imported_content_from_migrations() {
        let help = Cli::try_parse_from(["mijhar", "import-metabase", "--help"]).unwrap_err();
        assert_eq!(help.kind(), clap::error::ErrorKind::DisplayHelp);
        let text = help.to_string();
        assert!(text.contains("Only --apply saves imported content"));
        assert!(text.contains("Even a preview applies pending migrations"));
    }

    #[test]
    fn parses_create_admin() {
        let cli = Cli::try_parse_from(["mijhar", "create-admin", "--email", "a@x.com"]).unwrap();
        assert!(matches!(
            cli.command,
            Some(Command::CreateAdmin { email }) if email == "a@x.com"
        ));
        assert!(Cli::try_parse_from(["mijhar"]).unwrap().command.is_none());
        assert!(Cli::try_parse_from(["mijhar", "create-admin"]).is_err());
    }

    #[test]
    fn parses_backup() {
        let cli = Cli::try_parse_from(["mijhar", "backup", "/backups/a.db"]).unwrap();
        assert!(matches!(
            cli.command,
            Some(Command::Backup { path }) if path == Path::new("/backups/a.db")
        ));
        assert!(Cli::try_parse_from(["mijhar", "backup"]).is_err());
    }

    #[test]
    fn parses_set_password() {
        let cli = Cli::try_parse_from(["mijhar", "set-password", "a@x.com"]).unwrap();
        assert!(matches!(
            cli.command,
            Some(Command::SetPassword { email }) if email == "a@x.com"
        ));
        assert!(Cli::try_parse_from(["mijhar", "set-password"]).is_err());
    }

    #[test]
    fn reads_one_line_and_drops_only_the_line_ending() {
        let mut input = &b" two words \r\nsecond line\n"[..];
        assert_eq!(read_password_line(&mut input).unwrap(), " two words ");
        let mut empty = &b""[..];
        assert!(matches!(
            read_password_line(&mut empty),
            Err(SetPasswordError::NoPassword)
        ));
    }

    #[tokio::test]
    async fn set_password_hashes_and_ends_all_sessions() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (user, cookie) = test_support::signed_in(&state.pool, "a@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        set_password(&state.pool, "A@x.com", "long enough password".to_owned())
            .await
            .unwrap();
        let stored = users::find_by_email(&state.pool, "a@x.com")
            .await
            .unwrap()
            .unwrap();
        assert!(
            stored
                .password_hash
                .is_some_and(|h| h.starts_with("$argon2id$"))
        );
        let id = cookie.trim_start_matches("mijhar_session=");
        let session =
            bi_store::repos::sessions::find_active(&state.pool, &crate::auth::stored_id(id))
                .await
                .unwrap();
        assert!(session.is_none(), "{}", user.id);
    }

    #[tokio::test]
    async fn set_password_refuses_unknown_users_and_bad_passwords() {
        let (_dir, state) = test_support::state().await.unwrap();
        create_admin(&state.pool, "a@x.com").await.unwrap();
        assert!(matches!(
            set_password(
                &state.pool,
                "ghost@x.com",
                "long enough password".to_owned()
            )
            .await,
            Err(SetPasswordError::NoUser)
        ));
        assert!(matches!(
            set_password(&state.pool, "a@x.com", "short".to_owned()).await,
            Err(SetPasswordError::TooShort)
        ));
        assert!(matches!(
            set_password(&state.pool, "a@x.com", "a".repeat(129)).await,
            Err(SetPasswordError::TooLong)
        ));
    }

    #[tokio::test]
    async fn creates_an_admin_once() {
        let (_dir, state) = test_support::state().await.unwrap();
        create_admin(&state.pool, " Boss@X.com ").await.unwrap();
        let user = users::find_by_email(&state.pool, "boss@x.com")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(user.role, Role::Admin);
        assert!(matches!(
            create_admin(&state.pool, "boss@x.com").await,
            Err(CreateAdminError::Exists)
        ));
    }

    #[tokio::test]
    async fn rejects_a_non_email() {
        let (_dir, state) = test_support::state().await.unwrap();
        for raw in ["", "boss", "@x.com", "boss@localhost"] {
            assert!(
                matches!(
                    create_admin(&state.pool, raw).await,
                    Err(CreateAdminError::InvalidEmail)
                ),
                "{raw}"
            );
        }
    }
}
