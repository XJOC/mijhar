#[path = "audience.rs"]
mod audience;

use super::{Access, digest, grant, policy, proposal::Proposal};
use crate::auth::{CurrentUser, new_session_id};
use crate::error::AppError;
use crate::routes::admin::{dashboards, edit_reviews::revision};
use crate::routes::input::{JsonBody, require};
use crate::{rbac, state::AppState};
use axum::{Json, extract::State};
use axum_extra::extract::cookie::CookieJar;
use bi_store::models::ChartType;
use bi_store::repos::dashboards::DashboardInput;
use bi_store::repos::draft_import::{DraftCard, Imported};
use bi_store::repos::{assistant, draft_import, folders};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Request {
    title: String,
    draft: Proposal,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Approval {
    request: Request,
    review_id: String,
}
#[derive(Serialize)]
struct Card {
    title: String,
    sql: String,
    chart_type: ChartType,
}
#[derive(Serialize)]
pub(super) struct Preview {
    review_id: String,
    folder: Vec<String>,
    database: String,
    viewers: usize,
    cards: Vec<Card>,
}
struct Checked {
    folder: Vec<String>,
    database: String,
    viewers: usize,
    cards: Vec<DraftCard>,
    board: DashboardInput,
    context: String,
}

impl Checked {
    fn fingerprint(&self, revision: i64) -> Result<String, AppError> {
        digest(&(&self.context, revision))
    }
}

async fn check(auth: &mut Access, request: Request) -> Result<Checked, AppError> {
    let binding = grant::bound(auth).await?;
    require(policy::label(&request.title))?;
    let cards = binding.cards(&request.draft)?;
    let tree = folders::tree(&mut *auth.tx).await?;
    let id = binding.policy.folder_id;
    let showing = rbac::grants_that_show(&tree, id);
    let mut folder: Vec<_> = tree.path(id).map(|f| f.name.to_owned()).collect();
    folder.reverse();
    let viewers = audience::load(&mut auth.tx, &showing, binding.policy.project_id).await?;
    let context = digest(&(
        &auth.session,
        &binding.scope,
        &request,
        &showing,
        &folder,
        &binding.db.name,
        &viewers,
    ))?;
    let board = dashboards::validate(request.title, String::new(), vec![])?;
    Ok(Checked {
        folder,
        database: binding.db.name,
        viewers: viewers.count,
        cards,
        board,
        context,
    })
}

pub(super) async fn preview(
    _user: CurrentUser,
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(request): JsonBody<Request>,
) -> Result<Json<Preview>, AppError> {
    let mut auth = Access::browser(&state, &jar).await?;
    let checked = check(&mut auth, request).await?;
    let review_id = new_session_id()?;
    let key = checked.fingerprint(revision(&mut auth.tx).await?)?;
    let hash = digest(&(&review_id, key))?;
    assistant::review(&mut auth.tx, &auth.session, &hash).await?;
    auth.commit().await?;
    let cards = checked
        .cards
        .into_iter()
        .map(|c| Card {
            title: c.question.title,
            sql: c.question.sql_query,
            chart_type: c.question.chart_type,
        })
        .collect();
    Ok(Json(Preview {
        review_id,
        folder: checked.folder,
        database: checked.database,
        viewers: checked.viewers,
        cards,
    }))
}

pub(super) async fn publish(
    _user: CurrentUser,
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(input): JsonBody<Approval>,
) -> Result<Json<Imported>, AppError> {
    let mut auth = Access::browser(&state, &jar).await?;
    let checked = check(&mut auth, input.request).await?;
    let key = checked.fingerprint(revision(&mut auth.tx).await?)?;
    let hash = digest(&(&input.review_id, &key))?;
    if !assistant::approved(&mut auth.tx, &auth.session, &hash).await? {
        return Err(AppError::Conflict);
    }
    let saved = draft_import::save_in(
        &mut auth.tx,
        auth.user.user.id,
        &key,
        &checked.board,
        &checked.cards,
    )
    .await?;
    // Inserts can advance the revision even when a different source is protected.
    let post = checked.fingerprint(revision(&mut auth.tx).await?)?;
    if post != key {
        let retry = digest(&(&input.review_id, &post))?;
        assistant::bind_receipt(
            &mut auth.tx,
            &auth.session,
            &hash,
            &retry,
            saved.dashboard_id,
            &key,
            &post,
        )
        .await?;
    }
    auth.commit().await?;
    Ok(Json(saved))
}
