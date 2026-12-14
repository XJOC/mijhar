use super::*;
use crate::test_support::{SECRET_KEY, state_with_key};

#[tokio::test]
async fn stored_client_is_encrypted_and_survives_a_restart() {
    let (_dir, state) = state_with_key(SECRET_KEY).await.unwrap();
    let saved = connect(
        &state.config,
        "example-client".into(),
        "example-secret".into(),
    )
    .unwrap();
    settings::set_google(&state.pool, Some(&saved))
        .await
        .unwrap();
    let raw: String =
        sqlx::query_scalar("SELECT value FROM app_settings WHERE key='signin_google'")
            .fetch_one(&state.pool)
            .await
            .unwrap();
    assert!(!raw.contains("example-client") && !raw.contains("example-secret"));
    let reopened = AppState::new(state.pool.clone(), (*state.config).clone());
    let active = Provider::load(&reopened).await.unwrap();
    let oidc = active.client(&reopened.config).unwrap().unwrap();
    assert_eq!(oidc.issuer.as_str(), DEFAULT_OIDC_ISSUER);
    assert_eq!(oidc.client_id.as_str(), "example-client");
    assert_eq!(oidc.client_secret.secret(), "example-secret");
    assert!(active.password_enabled());
    let mut config = (*state.config).clone();
    config.secret_key = crate::secret::SecretKey::from_hex(&"ab".repeat(32));
    assert!(matches!(
        active.client(&config),
        Err(AppError::SecretKeyMismatch)
    ));
}

#[tokio::test]
async fn no_plaintext_fallback_or_default_on_invalid_settings() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    assert!(matches!(
        connect(&state.config, "client".into(), "secret".into()),
        Err(AppError::SecretKeyMissing)
    ));
    sqlx::query("INSERT INTO app_settings VALUES ('signin_google', '{}')")
        .execute(&state.pool)
        .await
        .unwrap();
    assert!(Provider::load(&state).await.is_err());
}

#[test]
fn expired_confirmation_cannot_change_sign_in() {
    let cookie = axum_extra::extract::cookie::Cookie::new("mijhar_session", "example");
    let jar = CookieJar::new().add(cookie);
    let proof = Confirmation {
        session: stored_id("example"),
        email_domain: Some("mail.example".into()),
        hosted_domain: Some("work.example".into()),
        time: Instant::now(),
    };
    let mut confirmations = Confirmations(VecDeque::from([proof]));
    assert!(confirmations.verified(&jar, &[]));
    assert!(!confirmations.verified(&jar, &["mail.example".into()]));
    assert!(confirmations.verified(&jar, &["mail.example".into(), "work.example".into()]));
    confirmations.0[0].time -= CONFIRMATION_TTL;
    assert!(!confirmations.verified(&jar, &[]));
}
