use sqlx::SqliteConnection;

use super::{SessionAccess, find_active_access_in};
use crate::StoreError;
use crate::models::Role;

/// Kept private to the request and its channel write, never serialized or logged.
#[derive(Clone)]
pub struct AdminStamp {
    session_id: String,
    user_id: i64,
    role_id: i64,
    revision: i64,
}

impl SessionAccess {
    pub fn admin_stamp(&self, stored_id: String) -> Option<AdminStamp> {
        let user = &self.session.user;
        (user.role == Role::Admin).then_some(AdminStamp {
            session_id: stored_id,
            user_id: user.id,
            role_id: user.role_id,
            revision: self.revision,
        })
    }
}

impl AdminStamp {
    /// Call after acquiring the SQLite writer, before changing the channel.
    pub async fn require(&self, conn: &mut SqliteConnection) -> Result<(), StoreError> {
        let current = find_active_access_in(conn, &self.session_id)
            .await?
            .ok_or(StoreError::Conflict)?;
        let user = current.session.user;
        if user.role != Role::Admin
            || user.id != self.user_id
            || user.role_id != self.role_id
            || current.revision != self.revision
        {
            return Err(StoreError::Conflict);
        }
        Ok(())
    }
}
