//! The Google client is write-only. Changing the provider is independent of
//! saving a draft domain list or changing who can join.
use axum::Json;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use axum::http::StatusCode;
use axum_extra::extract::cookie::CookieJar;
use bi_store::repos::settings;
use serde::Deserialize;

use crate::auth::provider;
use crate::auth::{AdminUser, SignInRules};
use crate::error::AppError;
use crate::state::AppState;

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub(in crate::routes::admin) enum Change {
    Connect {
        client_id: String,
        client_secret: String,
    },
    Disconnect {},
    RequireGoogle {},
    AllowPassword {},
}

pub(in crate::routes::admin) async fn update(
    AdminUser(me): AdminUser,
    State(state): State<AppState>,
    jar: CookieJar,
    input: Result<Json<Change>, JsonRejection>,
) -> Result<StatusCode, AppError> {
    // Never include a JSON parser's diagnostic for this write-only form.
    let Json(change) = input.map_err(|_| AppError::InvalidInput)?;
    if state.config.oidc.is_some() {
        return Err(AppError::Conflict);
    }
    let mut confirmations = state.confirmations.lock().await;
    let mut current = settings::google(&state.pool).await?;
    let changing_client = matches!(&change, Change::Connect { .. } | Change::Disconnect {});
    if changing_client
        && current.is_some()
        && (me.password_hash.is_none() || current.as_ref().is_some_and(|google| google.only))
    {
        return Err(AppError::Conflict);
    }
    match change {
        Change::Connect {
            client_id,
            client_secret,
        } => {
            current = Some(provider::connect(&state.config, client_id, client_secret)?);
        }
        Change::Disconnect {} => current = None,
        Change::RequireGoogle {} => {
            let rules = SignInRules::load(&state.pool, &state.config.allowed_email_domains).await?;
            if cfg!(feature = "dev-login") || !confirmations.verified(&jar, &rules.domains) {
                return Err(AppError::GoogleSignInRequired);
            }
            current.as_mut().ok_or(AppError::Conflict)?.only = true;
        }
        Change::AllowPassword {} => {
            current.as_mut().ok_or(AppError::Conflict)?.only = false;
        }
    }
    settings::set_google(&state.pool, current.as_ref()).await?;
    if changing_client {
        confirmations.clear();
    }
    tracing::info!(
        user_id = me.id,
        google = current.is_some(),
        only = current.is_some_and(|c| c.only),
        "sign-in methods changed"
    );
    Ok(StatusCode::NO_CONTENT)
}
