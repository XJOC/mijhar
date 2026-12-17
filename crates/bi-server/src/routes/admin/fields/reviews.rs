use std::collections::HashMap;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::model::Assessment;
use crate::auth::{new_session_id, stored_id};
use crate::error::AppError;

const LIFETIME: Duration = Duration::from_secs(600);
const CAPACITY: usize = 1024;

#[derive(Default)]
pub(crate) struct Reviews {
    sessions: HashMap<String, Entry>,
    #[cfg(test)]
    now: Option<Instant>,
}

pub(super) struct Approval {
    pub(super) stamp: [u8; 32],
    deadline: Instant,
}

impl Approval {
    pub(super) fn check(&self, now: Instant) -> Result<(), AppError> {
        if now >= self.deadline {
            return Err(AppError::Conflict);
        }
        Ok(())
    }
}

struct Entry {
    project: i64,
    deadline: Instant,
    stamp: [u8; 32],
    total: usize,
    seen: usize,
    token_hash: String,
}

#[derive(Serialize)]
pub(super) struct Ticket {
    pub(super) next: Option<String>,
    pub(super) review: Option<String>,
}

impl Reviews {
    fn prune(&mut self) -> Instant {
        #[cfg(test)]
        let now = self.now.unwrap_or_else(Instant::now);
        #[cfg(not(test))]
        let now = Instant::now();
        self.sessions.retain(|_, entry| now < entry.deadline);
        now
    }

    fn matching(&self, owner: &str, project: i64, token: &str) -> Result<&Entry, AppError> {
        self.sessions
            .get(owner)
            .filter(|entry| entry.project == project && entry.token_hash == stored_id(token))
            .ok_or(AppError::Conflict)
    }

    pub(super) fn cursor(
        &mut self,
        owner: &str,
        project: i64,
        next: Option<&str>,
    ) -> Result<usize, AppError> {
        self.prune();
        let Some(token) = next else { return Ok(0) };
        let entry = self.matching(owner, project, token)?;
        if entry.seen == entry.total {
            return Err(AppError::Conflict);
        }
        Ok(entry.seen)
    }

    pub(super) fn issue(
        &mut self,
        owner: &str,
        project: i64,
        previous: Option<&str>,
        assessment: &Assessment,
    ) -> Result<Ticket, AppError> {
        let now = self.prune();
        let total = assessment.impact.total;
        let stamp = assessment.stamp;
        let (deadline, start) = if let Some(token) = previous {
            // Assessment runs outside the lock. Only the still-current cursor can advance.
            let entry = self.matching(owner, project, token)?;
            if entry.seen == entry.total {
                return Err(AppError::Conflict);
            }
            let entry = self.sessions.remove(owner).ok_or(AppError::Conflict)?;
            if entry.stamp != stamp || entry.total != total {
                return Err(AppError::Conflict);
            }
            (entry.deadline, entry.seen)
        } else {
            if self.sessions.len() >= CAPACITY && !self.sessions.contains_key(owner) {
                return Err(AppError::ServerBusy);
            }
            (now.checked_add(LIFETIME).ok_or(AppError::Conflict)?, 0)
        };

        let count = assessment.impact.items.len();
        let seen = start.checked_add(count).ok_or(AppError::Conflict)?;
        if count > 100 || seen > total || (count == 0 && total != 0) {
            return Err(AppError::Conflict);
        }
        let token = new_session_id()?;
        let token_hash = stored_id(&token);
        self.sessions.insert(
            owner.to_owned(),
            Entry {
                project,
                deadline,
                stamp,
                total,
                seen,
                token_hash,
            },
        );
        Ok(if seen == total {
            Ticket {
                next: None,
                review: Some(token),
            }
        } else {
            Ticket {
                next: Some(token),
                review: None,
            }
        })
    }

    pub(super) fn consume(
        &mut self,
        owner: &str,
        project: i64,
        review: &str,
    ) -> Result<Approval, AppError> {
        self.prune();
        let entry = self.matching(owner, project, review)?;
        if entry.seen != entry.total {
            return Err(AppError::Conflict);
        }
        let approval = Approval {
            stamp: entry.stamp,
            deadline: entry.deadline,
        };
        self.sessions.remove(owner);
        Ok(approval)
    }
}

#[cfg(test)]
mod tests;
