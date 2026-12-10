//! `/admin/users`. Users are deactivated, never deleted: `bi-store` has no
//! delete, and a deactivated user loses every session at once.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum_extra::extract::cookie::CookieJar;
use bi_store::models::User;
use bi_store::repos::users;
use serde::{Deserialize, Serialize};

use crate::auth::password::{self, is_email};
use crate::auth::{AdminUser, RoleName, current_stored_id};
use crate::error::AppError;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct UserBody {
    id: i64,
    email: String,
    name: String,
    /// Read from the role the user holds, never written.
    role: RoleName,
    role_id: i64,
    is_active: bool,
    /// Only whether an identity is bound; the `sub` and issuer stay server-side.
    is_linked: bool,
    has_password: bool,
    /// The account was made by the person's first sign-in, not by an admin.
    joined_by_sign_in: bool,
}

impl From<User> for UserBody {
    fn from(user: User) -> Self {
        Self {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role.into(),
            role_id: user.role_id,
            is_active: user.is_active,
            is_linked: user.oidc_sub.is_some(),
            has_password: user.password_hash.is_some(),
            joined_by_sign_in: user.joined_by_sign_in,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewUser {
    email: String,
    name: String,
    role_id: i64,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UserUpdate {
    role_id: i64,
    is_active: bool,
}

pub async fn list(
    _admin: AdminUser,
    State(state): State<AppState>,
) -> Result<Json<Vec<UserBody>>, AppError> {
    let users = users::list(&state.pool).await?;
    Ok(Json(users.into_iter().map(UserBody::from).collect()))
}

pub async fn create(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<NewUser>,
) -> Result<(StatusCode, Json<UserBody>), AppError> {
    require(is_email(&input.email))?;
    let user = users::create(&state.pool, &input.email, &input.name, input.role_id).await?;
    Ok((StatusCode::CREATED, Json(user.into())))
}

pub async fn update(
    AdminUser(me): AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(input): JsonBody<UserUpdate>,
) -> Result<Json<UserBody>, AppError> {
    // An admin who leaves the admin role or deactivates themself could leave
    // no admin at all.
    if id == me.id && (input.role_id != me.role_id || !input.is_active) {
        return Err(AppError::Conflict);
    }
    let user = users::update(&state.pool, id, input.role_id, input.is_active).await?;
    Ok(Json(user.into()))
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewPassword {
    password: String,
}

/// Sets a user's password and ends their other sessions; the asker's own
/// session survives, so an admin changing their own password stays signed in.
pub async fn set_password(
    _admin: AdminUser,
    State(state): State<AppState>,
    jar: CookieJar,
    PathParams(id): PathParams<i64>,
    JsonBody(input): JsonBody<NewPassword>,
) -> Result<StatusCode, AppError> {
    password::validate(&input.password)?;
    let hash = state.hasher.hash(input.password).await?;
    let keep = current_stored_id(&jar);
    users::set_password_hash(&state.pool, id, &hash, keep.as_deref()).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Frees the user's OIDC link so their next sign-in binds a new identity
/// (section 7, item 10). Their sessions end with it.
pub async fn unlink(
    AdminUser(me): AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<UserBody>, AppError> {
    // It would sign the admin out, and nothing guarantees the next sign-in
    // finds this account again.
    if id == me.id {
        return Err(AppError::Conflict);
    }
    let user = users::unlink_oidc(&state.pool, id).await?;
    Ok(Json(user.into()))
}

#[cfg(test)]
mod role_id_tests;

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::json;

    use crate::test_support::fixtures;
    use crate::test_support::{self, call, signed_in};

    #[tokio::test]
    async fn create_and_list_users() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let role = fixtures::role_id(&state.pool, "مشاهد").await;
        let body = json!({ "email": "New@X.com", "name": "", "role_id": role });
        let sent = call(
            &state,
            Method::POST,
            "/api/v1/admin/users",
            &cookie,
            Some(body),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let id = sent.body["id"].clone();
        assert_eq!(
            sent.body,
            json!({ "id": id, "email": "new@x.com", "name": "", "role": "viewer", "role_id": role, "is_active": true, "is_linked": false, "has_password": false, "joined_by_sign_in": false })
        );

        let list = call(&state, Method::GET, "/api/v1/admin/users", &cookie, None)
            .await
            .unwrap();
        assert_eq!(list.status, StatusCode::OK);
        let emails: Vec<_> = list
            .body
            .as_array()
            .unwrap()
            .iter()
            .map(|u| u["email"].clone())
            .collect();
        assert_eq!(emails, [json!("admin@x.com"), json!("new@x.com")]);
    }

    #[tokio::test]
    async fn same_email_in_another_case_is_a_conflict() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let role = fixtures::role_id(&state.pool, "مشاهد").await;
        let admin = fixtures::role_id(&state.pool, "مدير").await;
        let first = json!({ "email": "omar@x.com", "name": "", "role_id": role });
        let second = json!({ "email": "Omar@X.COM", "name": "", "role_id": admin });
        let uri = "/api/v1/admin/users";
        let sent = call(&state, Method::POST, uri, &cookie, Some(first))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let sent = call(&state, Method::POST, uri, &cookie, Some(second))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({ "code": "conflict" }));
    }

    #[tokio::test]
    async fn bad_user_input_is_invalid() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let role = fixtures::role_id(&state.pool, "مشاهد").await;
        let bodies = [
            json!({ "email": "no-at.com", "name": "", "role_id": role }),
            // `role` is read from the role held, and never written.
            json!({ "email": "a@x.com", "name": "", "role": "admin", "role_id": role }),
            json!({ "email": "a@x.com", "role_id": role }),
            json!({ "email": "a@x.com", "name": "" }),
            json!({ "email": "a@x.com", "name": "", "role_id": null }),
            json!({ "email": "a@x.com", "name": "", "role_id": role, "extra": 1 }),
        ];
        for body in bodies {
            let sent = call(
                &state,
                Method::POST,
                "/api/v1/admin/users",
                &cookie,
                Some(body.clone()),
            )
            .await
            .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }));
        }
    }

    #[tokio::test]
    async fn admin_cannot_demote_or_deactivate_themself() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let uri = format!("/api/v1/admin/users/{}", me.id);
        let viewer = fixtures::role_id(&state.pool, "مشاهد").await;
        for body in [
            json!({ "role_id": me.role_id, "is_active": false }),
            json!({ "role_id": viewer, "is_active": true }),
        ] {
            let sent = call(&state, Method::PUT, &uri, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::CONFLICT);
            assert_eq!(sent.body, json!({ "code": "conflict" }));
        }
        let keep = json!({ "role_id": me.role_id, "is_active": true });
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(keep))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
    }

    #[tokio::test]
    async fn deactivating_a_user_ends_their_access() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let uri = format!("/api/v1/admin/users/{}", viewer.id);
        let body = json!({ "role_id": viewer.role_id, "is_active": false });
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["is_active"], json!(false));

        let me = call(&state, Method::GET, "/api/v1/auth/me", &viewer_cookie, None)
            .await
            .unwrap();
        assert_eq!(me.status, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn updating_a_missing_user_is_not_found() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let role = fixtures::role_id(&state.pool, "مشاهد").await;
        let body = json!({ "role_id": role, "is_active": true });
        let sent = call(
            &state,
            Method::PUT,
            "/api/v1/admin/users/999",
            &cookie,
            Some(body),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
        assert_eq!(sent.body, json!({ "code": "not_found" }));
    }

    fn unlink_uri(id: impl std::fmt::Display) -> String {
        format!("/api/v1/admin/users/{id}/unlink")
    }

    #[tokio::test]
    async fn unlink_ends_the_user_sessions() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        bi_store::repos::users::link_oidc(&state.pool, viewer.id, "https://idp", "sub-1")
            .await
            .unwrap();
        let sent = call(&state, Method::POST, &unlink_uri(viewer.id), &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(
            sent.body,
            json!({ "id": viewer.id, "email": "v@x.com", "name": "Test", "role": "viewer", "role_id": viewer.role_id, "is_active": true, "is_linked": false, "has_password": false, "joined_by_sign_in": false })
        );
        let me = call(&state, Method::GET, "/api/v1/auth/me", &viewer_cookie, None)
            .await
            .unwrap();
        assert_eq!(me.status, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn the_list_says_who_is_linked_without_the_identity() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        fixtures::user(&state.pool, "v@x.com", "", Role::Viewer)
            .await
            .unwrap();
        bi_store::repos::users::link_oidc(&state.pool, me.id, "https://idp", "sub-1")
            .await
            .unwrap();
        let sent = call(&state, Method::GET, "/api/v1/admin/users", &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        let users = sent.body.as_array().unwrap();
        assert_eq!(users[0]["email"], "admin@x.com");
        assert_eq!(users[0]["is_linked"], json!(true));
        assert_eq!(users[1]["email"], "v@x.com");
        assert_eq!(users[1]["is_linked"], json!(false));
        let text = sent.body.to_string();
        assert!(
            !text.contains("sub-1") && !text.contains("https://idp"),
            "{text}"
        );
    }

    #[tokio::test]
    async fn the_role_update_reply_carries_is_linked() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let viewer = fixtures::user(&state.pool, "v@x.com", "", Role::Viewer)
            .await
            .unwrap();
        bi_store::repos::users::link_oidc(&state.pool, viewer.id, "https://idp", "sub-1")
            .await
            .unwrap();
        let uri = format!("/api/v1/admin/users/{}", viewer.id);
        let admin = fixtures::role_id(&state.pool, "مدير").await;
        let body = json!({ "role_id": admin, "is_active": true });
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["is_linked"], json!(true));
    }

    #[tokio::test]
    async fn a_viewer_cannot_unlink() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (other, _) = signed_in(&state.pool, "o@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let sent = call(&state, Method::POST, &unlink_uri(other.id), &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({ "code": "forbidden" }));
    }

    #[tokio::test]
    async fn unlinking_themself_or_a_missing_user_is_refused() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let sent = call(&state, Method::POST, &unlink_uri(me.id), &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CONFLICT);
        let sent = call(&state, Method::POST, &unlink_uri(999), &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
        assert_eq!(sent.body, json!({ "code": "not_found" }));
    }
}
