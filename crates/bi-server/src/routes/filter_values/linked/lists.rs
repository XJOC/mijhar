use std::time::Instant;

use axum::body::Bytes;
use axum::http::HeaderValue;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_engine::explorer;
use bi_engine::limits::Output;
use bi_engine::template::{VarKind, Variable};
use bi_store::models::User;

use super::{Relation, Target, membership, pair, read_list};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::cache::{LinkedHit, LinkedValues};
use crate::query::slot::{Slot, hold};
use crate::query::{self, json_response};
use crate::routes::input::require;
use crate::state::AppState;

type Parent<'a> = Option<(&'a String, Instant)>;

#[derive(Clone, Copy)]
pub(super) enum Read<'a> {
    Cached,
    Destination,
    Options(&'a BrowserAccess),
}

impl Read<'_> {
    pub(super) fn for_link(requested: bool) -> Self {
        if requested {
            Self::Destination
        } else {
            Self::Cached
        }
    }
}

pub(super) struct Page {
    chunks: Vec<Bytes>,
    pub(super) expires_at: Option<Instant>,
    slot: Option<Slot>,
}

impl Page {
    fn from_hit(hit: LinkedHit, slot: Option<Slot>) -> Self {
        Self {
            chunks: hit.chunks,
            expires_at: Some(hit.expires_at),
            slot,
        }
    }

    pub(super) fn response(self) -> Result<Response, AppError> {
        let mut response = json_response(self.chunks);
        if let Some(expiry) = self.expires_at {
            let remaining = expiry.saturating_duration_since(Instant::now()).as_millis();
            if remaining == 0 {
                return Err(AppError::Conflict);
            }
            response
                .headers_mut()
                .insert("x-mijhar-ttl-ms", HeaderValue::from(remaining as u64));
        }
        Ok(match self.slot {
            Some(slot) => hold(response, slot),
            None => response,
        })
    }
}

pub(super) struct Lists<'a> {
    state: &'a AppState,
    target: &'a Target,
    pair: &'a Relation,
    user: &'a User,
}

impl<'a> Lists<'a> {
    pub(super) fn new(
        state: &'a AppState,
        target: &'a Target,
        pair: &'a Relation,
        user: &'a User,
    ) -> Self {
        Self {
            state,
            target,
            pair,
            user,
        }
    }

    fn key<'b>(&'b self, parent: Parent<'b>) -> LinkedValues<'b> {
        LinkedValues {
            owner: self.target.owner(),
            user_id: self.user.id,
            revision: self.target.revision,
            definition: self.target.definition,
            filter: if parent.is_some() {
                &self.pair.child
            } else {
                &self.pair.parent
            },
            parent: parent
                .map(|(value, expiry)| (self.pair.parent.as_str(), value.as_str(), expiry)),
        }
    }

    fn columns(&self, parent: Parent<'_>) -> membership::Columns<'_> {
        let fields = &self.pair.guarded;
        if parent.is_some() {
            (&fields.child_key, fields.child_label.as_deref())
        } else {
            (&fields.parent_key, fields.parent_label.as_deref())
        }
    }

    pub(super) fn ensure_current(
        &self,
        parent: Parent<'_>,
        expires_at: Option<Instant>,
    ) -> Result<(), AppError> {
        let (key, expected) = match (parent, expires_at) {
            (_, Some(expiry)) => (self.key(parent), expiry),
            (Some((_, expiry)), None) => (self.key(None), expiry),
            (None, None) => return Ok(()),
        };
        match self.state.cache.get_linked_at(key) {
            Some(hit) if hit.expires_at == expected => Ok(()),
            _ => Err(AppError::Conflict),
        }
    }

    pub(super) async fn prove(
        &self,
        parent: Parent<'_>,
        wanted: &[String],
        read: Read<'_>,
    ) -> Result<Instant, AppError> {
        let page = self.load(parent, wanted, read).await?;
        self.ensure_current(parent, page.expires_at)?;
        page.expires_at.ok_or(AppError::Conflict)
    }

    fn cached(&self, parent: Parent<'_>, wanted: &[String]) -> Result<Option<Page>, AppError> {
        let Some(hit) = self.state.cache.get_linked_at(self.key(parent)) else {
            return Ok(None);
        };
        membership::inspect(
            &hit.chunks,
            self.target.source.limits,
            Some(self.columns(parent)),
            wanted,
            false,
        )?;
        Ok(Some(Page::from_hit(hit, None)))
    }

    pub(super) async fn load(
        &self,
        parent: Parent<'_>,
        wanted: &[String],
        read: Read<'_>,
    ) -> Result<Page, AppError> {
        if let Some(page) = self.cached(parent, wanted)? {
            return Ok(page);
        }
        if matches!(read, Read::Cached) {
            return Err(AppError::Conflict);
        }

        let slot = self.state.slots.take().await?;
        self.recheck(parent, read).await?;
        if let Some(page) = self.cached(parent, wanted)? {
            return Ok(page);
        }
        let catalog = explorer::schema(
            &self.state.sources,
            &self.state.limiter,
            &self.target.source,
        )
        .await?;
        require(pair::matches_catalog(&self.pair.guarded, &catalog))?;
        self.recheck(parent, read).await?;
        let result = self.run(parent).await;
        self.recheck(parent, read).await?;
        let output = result?;
        membership::inspect(
            &output.chunks,
            self.target.source.limits,
            Some(self.columns(parent)),
            wanted,
            output.truncated,
        )?;
        if output.truncated {
            return Ok(Page {
                chunks: output.chunks.into_iter().map(Bytes::from).collect(),
                expires_at: None,
                slot: Some(slot),
            });
        }
        // Another request may have established newer evidence while this
        // query was running. Never overwrite its parent generation.
        if let Some(page) = self.cached(parent, wanted)? {
            return Ok(page);
        }
        let hit = self
            .state
            .cache
            .keep_linked_at(self.key(parent), output)
            .ok_or(AppError::Conflict)?;
        Ok(Page::from_hit(hit, Some(slot)))
    }

    async fn recheck(&self, parent: Parent<'_>, read: Read<'_>) -> Result<(), AppError> {
        let name = self.key(parent).filter;
        self.target.recheck(self.state, self.user, name).await?;
        if let Read::Options(access) = read {
            access.recheck(&self.state.pool).await?;
        }
        self.ensure_current(parent, None)
    }

    async fn run(&self, parent: Parent<'_>) -> Result<Output, AppError> {
        let run = self.target.context(self.user);
        let source = &self.target.source;
        let Some((value, _)) = parent else {
            return read_list(self.state, source, &self.target.sql, run).await;
        };
        let query = Query {
            sql: &self.pair.guarded.child_sql,
            vars: &[Variable {
                name: "parent",
                kind: VarKind::Text,
                multiple: false,
                values: std::slice::from_ref(value),
            }],
            format: Format::Json,
        };
        query::run_logged(self.state, source, &query, run).await
    }
}
