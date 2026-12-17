use super::*;

#[tokio::test]
async fn logout_after_data_denies_the_draft_body() {
    use crate::auth::AdminAccess;
    use axum::extract::FromRequestParts;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.invalid", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let channel = load(pool, board, &[]).await.unwrap();
    let request = test_support::api_request(
        Method::POST,
        "/api/v1/admin/schedules/test",
        Some(&cookie),
        None,
    );
    let AdminAccess(access) = AdminAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let target = crate::mail::Target::for_admin(&access);
    let check = || channel.check_test_step(&state, &target, &access);
    check().await.unwrap();
    let logout = test_support::call(&state, Method::POST, "/api/v1/auth/logout", &cookie, None)
        .await
        .unwrap();
    assert_eq!(logout.status, StatusCode::NO_CONTENT);
    target.check_admin(pool).await.unwrap();
    assert!(matches!(check().await, Err(AppError::Unauthenticated)));
}
