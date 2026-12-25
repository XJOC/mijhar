mod alerts;
mod assets;
mod auth;
mod backup;
mod cleanup;
mod cli;
mod config;
mod dates;
mod error;
mod heap;
mod identity;
mod import_metabase;
mod key_file;
#[cfg(test)]
mod log_capture;
mod mail;
mod origin;
mod query;
mod rbac;
mod reports;
mod routes;
mod schedule;
mod secret;
mod state;
#[cfg(test)]
mod test_support;

use std::net::SocketAddr;
use std::process::ExitCode;
use std::time::Duration;

use axum::serve::ListenerExt;
use bi_store::StoreError;
use clap::Parser;
use tokio::net::TcpListener;

use crate::backup::BackupError;
use crate::cli::{Cli, Command, CreateAdminError, SetPasswordError};
use crate::config::{Config, ConfigError};
use crate::import_metabase::ImportCommandError;
use crate::key_file::KeyFileError;
use crate::state::AppState;

/// Two workers are enough because query load is capped separately. Every extra
/// thread also gets its own allocator arena on glibc, and arenas stay resident
/// after a burst, so the thread count is part of the memory budget.
const WORKER_THREADS: usize = 2;
/// Tokio allows 512 blocking threads by default; only DNS lookups and file
/// reads run there.
const MAX_BLOCKING_THREADS: usize = 4;
/// `close` waits for connections still checked out. A request that outlived
/// graceful shutdown must not hold the process; SQLite merges the WAL at the
/// next start anyway.
const CLOSE_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, thiserror::Error)]
enum StartupError {
    #[error(transparent)]
    Config(#[from] ConfigError),
    #[error("could not open the database")]
    Database(#[source] StoreError),
    #[error("could not verify project connections")]
    Origin,
    #[error("could not start the async runtime")]
    Runtime(#[source] std::io::Error),
    #[error("could not register shutdown signals")]
    Shutdown(#[source] std::io::Error),
    #[error("could not listen on {addr}")]
    Bind {
        addr: SocketAddr,
        #[source]
        source: std::io::Error,
    },
    #[error("server stopped unexpectedly")]
    Serve(#[source] std::io::Error),
    #[error(transparent)]
    CreateAdmin(#[from] CreateAdminError),
    #[error(transparent)]
    SetPassword(#[from] SetPasswordError),
    #[error(transparent)]
    Backup(#[from] BackupError),
    #[error(transparent)]
    KeyFile(#[from] KeyFileError),
    #[error(transparent)]
    ImportMetabase(#[from] ImportCommandError),
}

fn main() -> ExitCode {
    tracing_subscriber::fmt()
        .with_max_level(tracing::Level::INFO)
        .init();

    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            let source = std::error::Error::source(&err).map(ToString::to_string);
            tracing::error!(error = %err, source, "mijhar failed");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<(), StartupError> {
    let cli = Cli::parse();
    let config = Config::from_env()?;
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(WORKER_THREADS)
        .max_blocking_threads(MAX_BLOCKING_THREADS)
        .enable_io()
        .enable_time()
        .build()
        .map_err(StartupError::Runtime)?;
    match cli.command {
        None => runtime.block_on(serve(config)),
        Some(Command::CreateAdmin { email }) => runtime.block_on(async {
            let pool = open_database(&config).await?;
            Ok(cli::create_admin(&pool, &email).await?)
        }),
        Some(Command::SetPassword { email }) => {
            // Read before the runtime starts: a missing line must fail
            // without opening the database.
            let password = cli::read_password_line(&mut std::io::stdin().lock())?;
            runtime.block_on(async {
                let pool = open_database(&config).await?;
                Ok(cli::set_password(&pool, &email, password).await?)
            })
        }
        // Opens its own read-only connection: a backup must not create or
        // migrate the database.
        Some(Command::Backup { path }) => {
            runtime.block_on(async { Ok(cli::backup(&config.database_path, &path).await?) })
        }
        Some(Command::ImportMetabase(args)) => {
            // Before the runtime, as the password above.
            let secret = import_metabase::read_secret()?;
            let outcome =
                runtime.block_on(import_metabase::run(&config.database_path, args, secret));
            // After Ctrl-C a thread may still be reading an answer; it must
            // not hold the process.
            runtime.shutdown_background();
            Ok(outcome?)
        }
    }
}

async fn open_database(config: &Config) -> Result<sqlx::SqlitePool, StartupError> {
    bi_store::db::open(&config.database_path)
        .await
        .map_err(StartupError::Database)
}

async fn checked_pool(
    pool: sqlx::SqlitePool,
    key: &secret::SecretKey,
    resolve: impl Fn(&str) -> Option<String>,
) -> Result<sqlx::SqlitePool, StartupError> {
    origin::reconcile(&pool, key, resolve)
        .await
        .map_err(|_| StartupError::Origin)?;
    Ok(pool)
}

async fn serve(mut config: Config) -> Result<(), StartupError> {
    let shutdown = register_shutdown().map_err(StartupError::Shutdown)?;
    // Only the server seals and opens passwords, so the other commands never
    // make a key file. `SECRET_KEY` wins when both exist.
    if config.secret_key.is_none() {
        config.secret_key = Some(key_file::load_beside(&config.database_path)?);
    }
    let pool = open_database(&config).await?;
    let key = config.secret_key.as_ref().ok_or(StartupError::Origin)?;
    let pool = checked_pool(pool, key, bi_engine::source::resolve_env_url).await?;
    cleanup::spawn(pool.clone());
    let addr = config.bind_addr;
    tracing::info!(
        public_url = %config.public_url,
        oidc_from_environment = config.oidc.is_some(),
        allowed_email_domains = ?config.allowed_email_domains,
        "configured"
    );
    if !assets::is_embedded() {
        tracing::warn!("built without frontend/dist: only /api is served");
    }
    let state = AppState::new(pool.clone(), config);
    schedule::spawn(state.clone());
    let listener = TcpListener::bind(addr)
        .await
        .map_err(|source| StartupError::Bind { addr, source })?;
    let addr = listener
        .local_addr()
        .map_err(|source| StartupError::Bind { addr, source })?;
    // Access is checked again before each part of a reply, so its head and its
    // body are separate writes. Without this the kernel holds the second until
    // the client confirms the first, which it delays by about 40 ms.
    let listener = listener.tap_io(|connection| {
        if let Err(error) = connection.set_nodelay(true) {
            tracing::debug!(%error, "could not turn off delayed writes");
        }
    });
    // Given the router itself, axum copies all the routes for every connection:
    // 250 KiB each, for as long as it stays open.
    let routes = routes::router(state).into_make_service();
    let server = axum::serve(listener, routes).with_graceful_shutdown(shutdown);
    tracing::info!(%addr, "listening");

    let served = server.await;
    close_database(pool).await;
    served.map_err(StartupError::Serve)
}

/// Closing the last connection checkpoints the WAL into the main file and
/// deletes it, so a stopped server leaves one file to copy or restore.
async fn close_database(pool: sqlx::SqlitePool) {
    if tokio::time::timeout(CLOSE_TIMEOUT, pool.close())
        .await
        .is_err()
    {
        tracing::warn!("database still busy at shutdown; its WAL is merged at the next start");
    }
}

/// Axum first polls the shutdown future after we announce readiness. Subscribe
/// synchronously so a signal received in that gap is already queued.
fn register_shutdown() -> std::io::Result<impl Future<Output = ()>> {
    #[cfg(unix)]
    use tokio::signal::unix::{SignalKind, signal};

    #[cfg(unix)]
    let mut terminate = signal(SignalKind::terminate())?;
    #[cfg(unix)]
    let mut interrupt = signal(SignalKind::interrupt())?;
    #[cfg(windows)]
    let mut interrupt = tokio::signal::windows::ctrl_c()?;

    Ok(async move {
        #[cfg(unix)]
        tokio::select! {
            _ = terminate.recv() => {}
            _ = interrupt.recv() => {}
        }
        #[cfg(windows)]
        interrupt.recv().await;
        tracing::info!("shutting down");
    })
}

/// The importer also watches for a terminal hangup and can run without a console.
async fn shutdown_signal() {
    match register_shutdown() {
        Ok(shutdown) => shutdown.await,
        Err(err) => {
            tracing::warn!(error = %err, "shutdown signals unavailable");
            std::future::pending().await
        }
    }
}
