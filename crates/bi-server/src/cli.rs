use bi_store::StoreError;
use bi_store::models::Role;
use bi_store::repos::users;
use clap::{Parser, Subcommand};
use sqlx::SqlitePool;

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
    let user = users::create(pool, email, "", Role::Admin)
        .await
        .map_err(|err| match err {
            StoreError::Conflict => CreateAdminError::Exists,
            other => CreateAdminError::Store(other),
        })?;
    // Command output the operator asked for, hence stdout rather than the log.
    println!("admin created: {}", user.email);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support;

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
