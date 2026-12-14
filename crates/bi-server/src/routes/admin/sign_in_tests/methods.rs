//! The administrator sees the same sign-in policy the login page uses.

use super::*;

#[tokio::test]
async fn it_starts_closed_and_says_whether_the_provider_is_set_up() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, cookie) = admin(&state).await;
    let sent = get(&state, &cookie).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body, shape(false, &[], false, false));

    let (_dir, state) = test_support::state_with_sign_in(&[], true).await.unwrap();
    let (_id, cookie) = admin(&state).await;
    assert_eq!(
        get(&state, &cookie).await.body,
        shape(false, &[], false, true)
    );
}

#[tokio::test]
async fn only_the_admin_reads_or_changes_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let body = json!({ "auto_create": false, "domains": [] });
    assert_eq!(get(&state, &cookie).await.status, StatusCode::FORBIDDEN);
    assert_eq!(
        put(&state, &cookie, body).await.status,
        StatusCode::FORBIDDEN
    );
    let sent = test_support::send(
        &state,
        test_support::api_request(Method::GET, PATH, None, None),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn reading_and_saving_report_the_effective_methods_without_disclosing_provider_settings() {
    for google in [true, false] {
        for password in [true, false] {
            let (_dir, mut state) = test_support::state_with_sign_in(&[], true).await.unwrap();
            let oidc = std::sync::Arc::make_mut(&mut state.config)
                .oidc
                .as_mut()
                .unwrap();
            if !google {
                oidc.issuer =
                    openidconnect::IssuerUrl::new("https://id.example.org".to_owned()).unwrap();
            }
            oidc.only = !password;
            let (_id, cookie) = admin(&state).await;
            let methods = test_support::send(
                &state,
                test_support::api_request(Method::GET, "/api/v1/auth/methods", None, None),
            )
            .await
            .unwrap();
            assert_eq!(methods.body["password"], password);
            let mut expected = shape(false, &[], false, true);
            expected["oidc_google"] = json!(google);
            expected["password_enabled"] = methods.body["password"].clone();
            assert_eq!(get(&state, &cookie).await.body, expected);
            let update = json!({ "auto_create": false, "domains": ["work.org"] });
            expected["domains"] = json!(["work.org"]);
            assert_eq!(put(&state, &cookie, update).await.body, expected);
        }
    }
}

#[tokio::test]
async fn sign_in_policy_fields_are_read_only() {
    let (_dir, state) = test_support::state_with_sign_in(&[], true).await.unwrap();
    let (_id, cookie) = admin(&state).await;
    for field in ["password_enabled", "oidc_google", "oidc_configured"] {
        let mut body = json!({ "auto_create": true, "domains": ["work.org"] });
        body[field] = json!(false);
        assert_eq!(
            put(&state, &cookie, body).await.status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    assert_eq!(
        get(&state, &cookie).await.body,
        shape(false, &[], false, true)
    );
}
