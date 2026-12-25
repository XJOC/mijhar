//! `/identity` and `/admin/identity`: anyone reads the organization's identity,
//! because the login page shows it before a session exists; the admin writes it.

pub mod logo;

use axum::Json;
use axum::extract::State;
use axum::http::header;
use axum::response::{IntoResponse, Response};
use bi_store::models::{ChartMode, LogoMeta, LogoSlot};
use bi_store::repos::settings::{self, IdentitySettings};
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::identity::color::Rgb;
use crate::identity::palette::{Themed, Tokens};
use crate::identity::{self, Brand, page};
use crate::routes::input::JsonBody;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct IdentityView {
    product_name: String,
    primary_color: Option<Rgb>,
    second_color: Option<Rgb>,
    chart_mode: ChartMode,
    currency: String,
    /// `null` for Mijhar's own colour.
    tokens: Option<Themed<Tokens>>,
    logos: Logos,
}

#[derive(Debug, Serialize)]
pub struct Logos {
    light: Option<LogoView>,
    dark: Option<LogoView>,
}

#[derive(Debug, Serialize)]
struct LogoView {
    url: String,
    width: i64,
    height: i64,
    /// Wider than 1.5 to 1: such a logo carries the name and stands alone.
    wide: bool,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct IdentityUpdate {
    product_name: String,
    primary_color: Option<String>,
    second_color: Option<String>,
    chart_mode: ChartMode,
    currency: String,
}

impl From<Brand> for IdentityView {
    fn from(brand: Brand) -> Self {
        Self {
            logos: Logos::from(brand.logos.as_slice()),
            product_name: brand.name,
            primary_color: brand.primary,
            second_color: brand.second,
            chart_mode: brand.chart_mode,
            currency: brand.currency,
            tokens: brand.tokens,
        }
    }
}

impl From<&[LogoMeta]> for Logos {
    fn from(stored: &[LogoMeta]) -> Self {
        let view = |slot| {
            stored
                .iter()
                .find(|logo| logo.slot == slot)
                .map(LogoView::from)
        };
        Self {
            light: view(LogoSlot::Light),
            dark: view(LogoSlot::Dark),
        }
    }
}

impl From<&LogoMeta> for LogoView {
    fn from(logo: &LogoMeta) -> Self {
        Self {
            url: identity::logo_url(logo),
            width: logo.width,
            height: logo.height,
            wide: logo.width.saturating_mul(2) > logo.height.saturating_mul(3),
        }
    }
}

pub async fn get(State(state): State<AppState>) -> Result<Json<IdentityView>, AppError> {
    view(&state).await
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<IdentityUpdate>,
) -> Result<Json<IdentityView>, AppError> {
    let name = identity::check_name(&body.product_name)?;
    let colors = identity::check_colors(
        body.primary_color.as_deref(),
        body.second_color.as_deref(),
        body.chart_mode,
    )?;
    if !identity::is_currency(&body.currency) {
        return Err(AppError::InvalidInput);
    }
    let stored = IdentitySettings {
        product_name: Some(name.to_owned()),
        primary_color: colors.primary.map(|color| color.to_string()),
        second_color: colors.second.map(|color| color.to_string()),
        chart_mode: body.chart_mode,
        currency: (body.currency != identity::RIYAL).then_some(body.currency),
    };
    settings::set_identity(&state.pool, &stored).await?;
    view(&state).await
}

/// The tab icon `index.html` links when there is no square logo to be it.
pub async fn icon(State(state): State<AppState>) -> Result<Response, AppError> {
    let brand = identity::load(&state.pool).await?;
    let headers = [
        (header::CONTENT_TYPE, "image/svg+xml"),
        (header::CACHE_CONTROL, "no-cache"),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
    ];
    Ok((headers, page::letter_icon(&brand)).into_response())
}

async fn view(state: &AppState) -> Result<Json<IdentityView>, AppError> {
    let brand = identity::load(&state.pool).await?;
    Ok(Json(brand.into()))
}

#[cfg(test)]
mod logo_tests;
#[cfg(test)]
mod tests;
