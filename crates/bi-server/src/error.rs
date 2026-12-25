use axum::Json;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use bi_engine::EngineError;
use bi_store::StoreError;
use serde::Serialize;

/// The only type that turns a failure into an HTTP error response. The body
/// is always `{ "code": "..." }`; internal details go to the log, never to
/// the client.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("no valid session")]
    Unauthenticated,
    #[error("not allowed")]
    Forbidden,
    /// Someone who is not an admin sent SQL, or an expression the saved card
    /// does not have.
    #[error("only an admin writes SQL")]
    SqlNotAllowed,
    /// Something an admin set on the dashboard (a public link, an alert, a
    /// scheduled report) holds against this change by anyone else.
    #[error("locked by what an admin set on it")]
    EditLocked,
    /// A feature that needs a signed-in reader, on a dashboard with a public
    /// link, an alert or a scheduled report. An admin is refused too.
    #[error("the dashboard is shared outside a session")]
    BoardShared,
    /// A pivot of several levels under a scheduled report, or an alert on its
    /// own card. Mail cannot tell its totals from its rows.
    #[error("a pivot of several levels cannot be mailed")]
    PivotMailed,
    /// More members than a pivot of several levels shows. Narrower filters can
    /// bring it back.
    #[error("the pivot has too many members")]
    PivotTooLarge,
    /// A metric or a period card is bound to filters this change would break.
    #[error("a card depends on these filters")]
    FilterInUse,
    /// Dates a period card cannot compare, which its reader can change.
    #[error(transparent)]
    Period(#[from] crate::routes::periods::calendar::PeriodError),
    /// The body, query or path does not match what the route accepts.
    #[error("invalid input")]
    InvalidInput,
    /// A change the rules forbid even though every value is well formed.
    #[error("change conflicts with the current state")]
    Conflict,
    /// Account creation at the first sign-in is being turned on, or the last
    /// domain taken out, and no domain would be left to bound who may sign in.
    #[error("creating accounts at sign-in needs at least one allowed domain")]
    AutoCreateNeedsDomains,
    #[error("a recent Google sign-in is required")]
    GoogleSignInRequired,
    /// A query on a project whose `is_active` is off.
    #[error("project is inactive")]
    ProjectInactive,
    /// Wrong or unknown email or password; one error for every cause, so the
    /// answer does not say which emails exist.
    #[error("invalid credentials")]
    InvalidCredentials,
    /// Too many failed sign-ins for one email in the attempt window.
    #[error("too many sign-in attempts")]
    TooManyAttempts {
        /// Seconds until the window ends, sent as `Retry-After`.
        retry_after: u64,
    },
    #[error("password is too short")]
    PasswordTooShort,
    /// A board holds something the person copying it may not write. Not
    /// `forbidden`, which closes the page they are on.
    #[error("the board holds what the person may not write")]
    CopyNotAllowed,
    /// The current password someone typed to set a new one. Not `401`, which
    /// signs them out.
    #[error("current password is wrong")]
    WrongPassword,
    /// A project password is stored, or being saved, and the server has no
    /// `SECRET_KEY` to encrypt or decrypt it with.
    #[error("secret key is not set")]
    SecretKeyMissing,
    /// The stored password does not open with the current `SECRET_KEY`.
    #[error("stored password does not match the secret key")]
    SecretKeyMismatch,
    /// Password hashing is busy and did not free up in time.
    #[error("server is busy")]
    ServerBusy,
    /// A dashboard workbook is being prepared already; one at a time.
    #[error("another export is running")]
    ExportBusy,
    /// A dashboard workbook did not finish within its ceiling.
    #[error("the export took too long")]
    ExportTimeout,
    /// Every card of a dashboard workbook failed, so there is nothing to send.
    #[error("no card could be exported")]
    ExportAllFailed,
    /// A public link token that is malformed, unknown or revoked, or a card
    /// that is not on the link's dashboard. One error for every cause, so the
    /// answer does not say whether the link ever existed.
    #[error("public link not found")]
    PublicLinkNotFound,
    /// A dashboard has 20 public links, or the instance 200.
    #[error("too many public links")]
    PublicLinkLimit,
    /// A public link served 120 requests in the last minute.
    #[error("too many requests for this link")]
    RateLimited {
        /// Seconds until the window ends, sent as `Retry-After`.
        retry_after: u64,
    },
    /// The server has no `SMTP_URL`, so nothing can be sent.
    #[error("mail is not configured")]
    MailNotConfigured,
    /// The mail server cannot be reached, or took too long.
    #[error("the mail server is unavailable")]
    SmtpUnavailable,
    /// The mail server did not accept the login.
    #[error("the mail server refused the login")]
    SmtpAuthFailed,
    /// The mail server refused the address a message was for.
    #[error("the mail server refused the recipient")]
    SmtpRecipientRejected,
    /// A card's result has no usable number for an alert: no row, a `NULL`,
    /// or a column the result does not have.
    #[error(transparent)]
    AlertValue(#[from] crate::alerts::ValueError),
    /// A recipient who is inactive or may not run the card.
    #[error("recipient may not see the card")]
    RecipientForbidden,
    /// A report or an alert holds a value for a filter its dashboard no
    /// longer has.
    #[error("a saved filter is not on the dashboard")]
    SavedFilterMissing,
    /// A part of the organization's identity that cannot be saved.
    #[error(transparent)]
    Identity(#[from] crate::identity::IdentityError),
    #[error(transparent)]
    Store(#[from] StoreError),
    #[error(transparent)]
    Engine(#[from] EngineError),
    /// A failure that is ours, not the client's. The text goes to the log.
    #[error("{0}")]
    Internal(&'static str),
}

#[derive(Debug, Serialize)]
struct ErrorBody {
    code: &'static str,
}

impl AppError {
    /// The code the client translates, also the cause of a card an export
    /// left out.
    pub fn code(&self) -> &'static str {
        self.status_and_code().1
    }

    fn status_and_code(&self) -> (StatusCode, &'static str) {
        match self {
            Self::Unauthenticated => (StatusCode::UNAUTHORIZED, "unauthenticated"),
            Self::Forbidden => (StatusCode::FORBIDDEN, "forbidden"),
            Self::SqlNotAllowed => (StatusCode::FORBIDDEN, "sql_not_allowed"),
            Self::EditLocked => (StatusCode::FORBIDDEN, "edit_locked"),
            Self::BoardShared => (StatusCode::CONFLICT, "board_shared"),
            Self::PivotMailed => (StatusCode::CONFLICT, "pivot_mailed"),
            Self::PivotTooLarge => (StatusCode::UNPROCESSABLE_ENTITY, "pivot_too_large"),
            Self::FilterInUse => (StatusCode::CONFLICT, "filter_in_use"),
            Self::Period(err) => (StatusCode::UNPROCESSABLE_ENTITY, err.code()),
            Self::InvalidInput => (StatusCode::UNPROCESSABLE_ENTITY, "invalid_input"),
            Self::Conflict => (StatusCode::CONFLICT, "conflict"),
            Self::GoogleSignInRequired => (StatusCode::CONFLICT, "google_sign_in_required"),
            Self::AutoCreateNeedsDomains => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "auto_create_needs_domains",
            ),
            Self::InvalidCredentials => (StatusCode::UNAUTHORIZED, "invalid_credentials"),
            Self::TooManyAttempts { .. } => (StatusCode::TOO_MANY_REQUESTS, "too_many_attempts"),
            Self::PasswordTooShort => (StatusCode::UNPROCESSABLE_ENTITY, "password_too_short"),
            Self::CopyNotAllowed => (StatusCode::FORBIDDEN, "copy_not_allowed"),
            Self::WrongPassword => (StatusCode::UNPROCESSABLE_ENTITY, "wrong_password"),
            Self::ServerBusy => (StatusCode::SERVICE_UNAVAILABLE, "server_busy"),
            Self::SecretKeyMissing => (StatusCode::SERVICE_UNAVAILABLE, "secret_key_missing"),
            Self::SecretKeyMismatch => (StatusCode::SERVICE_UNAVAILABLE, "secret_key_mismatch"),
            Self::ProjectInactive => (StatusCode::CONFLICT, "project_inactive"),
            Self::ExportBusy => (StatusCode::TOO_MANY_REQUESTS, "export_busy"),
            Self::ExportTimeout => (StatusCode::GATEWAY_TIMEOUT, "export_timeout"),
            Self::ExportAllFailed => (StatusCode::UNPROCESSABLE_ENTITY, "export_all_failed"),
            Self::PublicLinkNotFound => (StatusCode::NOT_FOUND, "public_link_not_found"),
            Self::PublicLinkLimit => (StatusCode::CONFLICT, "public_link_limit"),
            Self::RateLimited { .. } => (StatusCode::TOO_MANY_REQUESTS, "rate_limited"),
            Self::MailNotConfigured => (StatusCode::CONFLICT, "mail_not_configured"),
            Self::SmtpUnavailable => (StatusCode::SERVICE_UNAVAILABLE, "smtp_unavailable"),
            Self::SmtpAuthFailed => (StatusCode::BAD_GATEWAY, "smtp_auth_failed"),
            Self::SmtpRecipientRejected => (StatusCode::BAD_GATEWAY, "smtp_recipient_rejected"),
            Self::AlertValue(err) => (StatusCode::UNPROCESSABLE_ENTITY, err.code()),
            Self::RecipientForbidden => (StatusCode::UNPROCESSABLE_ENTITY, "recipient_forbidden"),
            Self::SavedFilterMissing => (StatusCode::UNPROCESSABLE_ENTITY, "saved_filter_missing"),
            Self::Identity(err) => (StatusCode::UNPROCESSABLE_ENTITY, err.code()),
            Self::Engine(err) => (engine_status(err), err.code()),
            Self::Store(err) => {
                let status = match err {
                    StoreError::NotFound => StatusCode::NOT_FOUND,
                    StoreError::NotEmpty
                    | StoreError::Conflict
                    | StoreError::RoleInUse
                    | StoreError::QuestionInUse => StatusCode::CONFLICT,
                    StoreError::InvalidInput => StatusCode::UNPROCESSABLE_ENTITY,
                    StoreError::Database(_) | StoreError::Migrate(_) => {
                        StatusCode::INTERNAL_SERVER_ERROR
                    }
                };
                (status, err.code())
            }
            Self::Internal(_) => (StatusCode::INTERNAL_SERVER_ERROR, "internal"),
        }
    }
}

/// The query or its filters are the client's to fix (422); the project
/// database being out of reach is not (503).
fn engine_status(err: &EngineError) -> StatusCode {
    use EngineError::*;
    match err {
        SourceNotConfigured | SourceUnavailable | Unavailable => StatusCode::SERVICE_UNAVAILABLE,
        QueryTimeout => StatusCode::GATEWAY_TIMEOUT,
        ExportUnwritable => StatusCode::INTERNAL_SERVER_ERROR,
        // A table that is not in the catalog is a missing thing, like a
        // missing dashboard; a column is an input error within a table.
        ExplorerUnknownTable => StatusCode::NOT_FOUND,
        TemplateNestedBlock
        | TemplateUnclosedBlock
        | TemplateUnclosedVariable
        | TemplateUndefinedVariable
        | TemplateMissingValue
        | TemplateNotMultiple
        | TemplateTooManyValues
        | TemplateInvalidNumber
        | TemplateInvalidDate
        | TemplateVariableInString
        | OutputTooSmall
        | SqlEmpty
        | SqlUnsupported
        | SqlTooLong
        | SqlMultipleStatements
        | SqlNotSelect
        | SqlForeignDatabase
        | SqlForbiddenFunction
        | SqlInto
        | SqlLocking
        | SqlExecutableComment
        | SourceKindUnsupported
        | QueryFailed
        | ColumnUnreadable
        | CatalogTooLarge
        | ExplorerUnknownColumn
        | ExplorerInvalidPage => StatusCode::UNPROCESSABLE_ENTITY,
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code) = self.status_and_code();
        if status.is_server_error() {
            let source = std::error::Error::source(&self).map(ToString::to_string);
            tracing::error!(error = %self, source, "request failed");
        }
        let mut response = (status, Json(ErrorBody { code })).into_response();
        if let Self::TooManyAttempts { retry_after } | Self::RateLimited { retry_after } = self {
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, HeaderValue::from(retry_after));
        }
        response
    }
}

#[cfg(test)]
mod tests {
    use axum::body::to_bytes;

    use super::*;

    #[tokio::test]
    async fn too_many_attempts_says_how_long_to_wait() {
        let response = AppError::TooManyAttempts { retry_after: 42 }.into_response();
        assert_eq!(response.headers().get(header::RETRY_AFTER).unwrap(), "42");
    }

    #[tokio::test]
    async fn public_link_errors_use_the_contract_codes() {
        let limited = AppError::RateLimited { retry_after: 9 }.into_response();
        assert_eq!(limited.status(), StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(limited.headers().get(header::RETRY_AFTER).unwrap(), "9");
        assert_eq!(
            render(AppError::PublicLinkNotFound).await,
            (
                StatusCode::NOT_FOUND,
                serde_json::json!({ "code": "public_link_not_found" })
            )
        );
        assert_eq!(
            render(AppError::PublicLinkLimit).await,
            (
                StatusCode::CONFLICT,
                serde_json::json!({ "code": "public_link_limit" })
            )
        );
    }

    async fn render(err: AppError) -> (StatusCode, serde_json::Value) {
        let response = err.into_response();
        let status = response.status();
        let body = to_bytes(response.into_body(), 1024).await.unwrap();
        (status, serde_json::from_slice(&body).unwrap())
    }

    #[tokio::test]
    async fn auth_errors_use_the_contract_codes() {
        assert_eq!(
            render(AppError::Unauthenticated).await,
            (
                StatusCode::UNAUTHORIZED,
                serde_json::json!({ "code": "unauthenticated" })
            )
        );
        assert_eq!(
            render(AppError::Forbidden).await,
            (
                StatusCode::FORBIDDEN,
                serde_json::json!({ "code": "forbidden" })
            )
        );
    }

    #[tokio::test]
    async fn input_and_rule_errors_use_their_codes() {
        let cases = [
            (
                AppError::InvalidInput,
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_input",
            ),
            (
                EngineError::SourceKindUnsupported.into(),
                StatusCode::UNPROCESSABLE_ENTITY,
                "source_kind_unsupported",
            ),
            (AppError::Conflict, StatusCode::CONFLICT, "conflict"),
            (
                AppError::InvalidCredentials,
                StatusCode::UNAUTHORIZED,
                "invalid_credentials",
            ),
            (
                AppError::TooManyAttempts { retry_after: 7 },
                StatusCode::TOO_MANY_REQUESTS,
                "too_many_attempts",
            ),
            (
                AppError::PasswordTooShort,
                StatusCode::UNPROCESSABLE_ENTITY,
                "password_too_short",
            ),
            (
                AppError::WrongPassword,
                StatusCode::UNPROCESSABLE_ENTITY,
                "wrong_password",
            ),
            (
                AppError::ServerBusy,
                StatusCode::SERVICE_UNAVAILABLE,
                "server_busy",
            ),
            (
                AppError::SecretKeyMissing,
                StatusCode::SERVICE_UNAVAILABLE,
                "secret_key_missing",
            ),
            (
                AppError::SecretKeyMismatch,
                StatusCode::SERVICE_UNAVAILABLE,
                "secret_key_mismatch",
            ),
        ];
        for (err, status, code) in cases {
            assert_eq!(
                render(err).await,
                (status, serde_json::json!({ "code": code }))
            );
        }
    }

    /// 403 is left to a lost right, which closes the page the answer reaches.
    #[tokio::test]
    async fn a_refusal_an_admin_can_meet_names_its_reason_and_is_no_lost_right() {
        use crate::routes::periods::calendar::PeriodError;

        let invalid = StatusCode::UNPROCESSABLE_ENTITY;
        let cases = [
            (AppError::BoardShared, StatusCode::CONFLICT, "board_shared"),
            (
                AppError::CopyNotAllowed,
                StatusCode::FORBIDDEN,
                "copy_not_allowed",
            ),
            (AppError::PivotMailed, StatusCode::CONFLICT, "pivot_mailed"),
            (AppError::FilterInUse, StatusCode::CONFLICT, "filter_in_use"),
            (AppError::PivotTooLarge, invalid, "pivot_too_large"),
            (PeriodError::Dates.into(), invalid, "period_dates"),
            (PeriodError::Coverage.into(), invalid, "period_coverage"),
            (PeriodError::Overlap.into(), invalid, "period_overlap"),
        ];
        for (err, status, code) in cases {
            assert_eq!(
                render(err).await,
                (status, serde_json::json!({ "code": code }))
            );
        }
    }

    #[tokio::test]
    async fn mail_errors_use_their_codes() {
        let cases = [
            (
                AppError::MailNotConfigured,
                StatusCode::CONFLICT,
                "mail_not_configured",
            ),
            (
                AppError::SmtpUnavailable,
                StatusCode::SERVICE_UNAVAILABLE,
                "smtp_unavailable",
            ),
            (
                AppError::SmtpAuthFailed,
                StatusCode::BAD_GATEWAY,
                "smtp_auth_failed",
            ),
            (
                AppError::SmtpRecipientRejected,
                StatusCode::BAD_GATEWAY,
                "smtp_recipient_rejected",
            ),
            (
                AppError::RecipientForbidden,
                StatusCode::UNPROCESSABLE_ENTITY,
                "recipient_forbidden",
            ),
        ];
        for (err, status, code) in cases {
            assert_eq!(
                render(err).await,
                (status, serde_json::json!({ "code": code }))
            );
        }
    }

    #[tokio::test]
    async fn engine_errors_keep_their_code() {
        let cases = [
            (EngineError::SqlNotSelect, StatusCode::UNPROCESSABLE_ENTITY),
            (
                EngineError::TemplateMissingValue,
                StatusCode::UNPROCESSABLE_ENTITY,
            ),
            (EngineError::QueryFailed, StatusCode::UNPROCESSABLE_ENTITY),
            (
                EngineError::SourceNotConfigured,
                StatusCode::SERVICE_UNAVAILABLE,
            ),
            (
                EngineError::SourceUnavailable,
                StatusCode::SERVICE_UNAVAILABLE,
            ),
            (EngineError::QueryTimeout, StatusCode::GATEWAY_TIMEOUT),
            (EngineError::ExplorerUnknownTable, StatusCode::NOT_FOUND),
            (
                EngineError::ExplorerUnknownColumn,
                StatusCode::UNPROCESSABLE_ENTITY,
            ),
            (
                EngineError::ExplorerInvalidPage,
                StatusCode::UNPROCESSABLE_ENTITY,
            ),
            (
                EngineError::CatalogTooLarge,
                StatusCode::UNPROCESSABLE_ENTITY,
            ),
        ];
        for (err, status) in cases {
            let code = err.code();
            assert_eq!(
                render(err.into()).await,
                (status, serde_json::json!({ "code": code }))
            );
        }
        assert_eq!(
            render(AppError::ProjectInactive).await,
            (
                StatusCode::CONFLICT,
                serde_json::json!({ "code": "project_inactive" })
            )
        );
    }

    #[tokio::test]
    async fn store_errors_map_through_their_code() {
        assert_eq!(
            render(StoreError::NotEmpty.into()).await,
            (
                StatusCode::CONFLICT,
                serde_json::json!({ "code": "not_empty" })
            )
        );
        let internal = StoreError::Database(sqlx::Error::PoolClosed);
        assert_eq!(
            render(internal.into()).await,
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                serde_json::json!({ "code": "internal" })
            )
        );
    }
}
