//! `GET /admin/mail`: whether this server can send mail, and from where.

use axum::Json;
use axum::extract::State;
use serde::Serialize;

use crate::auth::AdminUser;
use crate::state::AppState;

#[derive(Debug, Serialize)]
#[serde(untagged)]
pub enum MailStatus {
    On {
        configured: bool,
        from: String,
        utc_offset: String,
    },
    Off {
        configured: bool,
    },
}

pub async fn status(_admin: AdminUser, State(state): State<AppState>) -> Json<MailStatus> {
    Json(match &state.config.mail {
        Some(mail) => MailStatus::On {
            configured: true,
            from: mail.from.email.to_string(),
            utc_offset: state.config.utc_offset.label(),
        },
        None => MailStatus::Off { configured: false },
    })
}
