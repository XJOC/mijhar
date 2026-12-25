//! The organization's identity (plan 2.30): what the admin saves, the colour
//! rules a save follows, and how the first page shows it.

pub mod color;
pub mod logo;
pub mod page;
pub mod palette;
mod svg;
#[cfg(test)]
mod vector_tests;

use bi_store::StoreError;
use bi_store::models::{ChartMode, LogoMeta, LogoSlot};
use bi_store::repos::{logos, settings};
use sqlx::SqlitePool;

use self::color::Rgb;
use self::palette::{Themed, Tokens};

/// The product's name until the organization gives its own.
pub const DEFAULT_NAME: &str = "مِجهَر";
const MAX_NAME_CHARS: usize = 40;
/// What amounts are in until the organization chooses another currency.
pub const RIYAL: &str = "SAR";

/// Why a part of the identity cannot be saved. Each is a `422` with its code.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum IdentityError {
    #[error("the product name is empty")]
    NameEmpty,
    #[error("the product name is over 40 characters")]
    NameTooLong,
    #[error("the colour is not #RRGGBB")]
    ColorInvalid,
    #[error("the colour is too near grey")]
    ColorGrey,
    #[error("the second colour is too near grey")]
    SecondColorGrey,
    #[error("the second colour is too near the first")]
    SecondColorClose,
    #[error("the file is not an SVG, PNG or WebP image")]
    LogoType,
    #[error("the logo is over 512 KB")]
    LogoTooLarge,
    #[error("the image is under 112 pixels tall")]
    LogoTooSmall,
    #[error("the SVG holds something active")]
    LogoUnsafe,
    #[error("there is no main logo for a dark one to stand beside")]
    LogoDarkWithoutLight,
}

impl IdentityError {
    pub fn code(self) -> &'static str {
        match self {
            Self::NameEmpty => "identity_name_empty",
            Self::NameTooLong => "identity_name_too_long",
            Self::ColorInvalid => "identity_color_invalid",
            Self::ColorGrey => "identity_color_grey",
            Self::SecondColorGrey => "identity_second_color_grey",
            Self::SecondColorClose => "identity_second_color_close",
            Self::LogoType => "identity_logo_type",
            Self::LogoTooLarge => "identity_logo_too_large",
            Self::LogoTooSmall => "identity_logo_too_small",
            Self::LogoUnsafe => "identity_logo_unsafe",
            Self::LogoDarkWithoutLight => "identity_logo_dark_without_light",
        }
    }
}

/// The two colours of an identity, as typed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Colors {
    pub primary: Option<Rgb>,
    pub second: Option<Rgb>,
}

/// The colours a save holds, checked by its rules. A second colour is judged
/// only while charts follow the brand: with the fixed palette it is kept for
/// later and not used.
pub fn check_colors(
    primary: Option<&str>,
    second: Option<&str>,
    mode: ChartMode,
) -> Result<Colors, IdentityError> {
    let parse = |text: &str| Rgb::parse(text).ok_or(IdentityError::ColorInvalid);
    let primary = primary.map(parse).transpose()?;
    let brand = primary.map(palette::tokens).transpose()?;
    let second = second.map(parse).transpose()?;
    if let Some(second) = second
        && mode == ChartMode::Follow
    {
        palette::second_fills(second, brand.as_ref())?;
    }
    Ok(Colors { primary, second })
}

/// The name without its outer spaces, if it is 1 to 40 characters then.
pub fn check_name(name: &str) -> Result<&str, IdentityError> {
    let name = name.trim();
    match name.chars().count() {
        0 => Err(IdentityError::NameEmpty),
        1..=MAX_NAME_CHARS => Ok(name),
        _ => Err(IdentityError::NameTooLong),
    }
}

/// Whether `code` has the shape of an ISO 4217 code. The browser names the currencies, so no list of them is kept here.
pub fn is_currency(code: &str) -> bool {
    code.len() == 3 && code.bytes().all(|byte| byte.is_ascii_uppercase())
}

/// The identity in force: what is stored, and Mijhar's own where nothing is.
#[derive(Debug, Clone)]
pub struct Brand {
    pub name: String,
    /// `None` is Mijhar's accent, whose tokens are tuned by hand.
    pub primary: Option<Rgb>,
    pub second: Option<Rgb>,
    pub chart_mode: ChartMode,
    /// What every amount is in, as an ISO 4217 code.
    pub currency: String,
    /// Derived from `primary` on every read, so a change of the rule reaches
    /// saved identities.
    pub tokens: Option<Themed<Tokens>>,
    /// The logos without their bytes.
    pub logos: Vec<LogoMeta>,
}

/// Read from SQLite each time: no copy is kept in memory.
pub async fn load(pool: &SqlitePool) -> Result<Brand, StoreError> {
    let stored = settings::identity(pool).await?;
    let color = |text: Option<String>| text.as_deref().and_then(Rgb::parse);
    let primary = color(stored.primary_color);
    Ok(Brand {
        name: stored
            .product_name
            .unwrap_or_else(|| DEFAULT_NAME.to_owned()),
        primary,
        second: color(stored.second_color),
        chart_mode: stored.chart_mode,
        currency: stored.currency.unwrap_or_else(|| RIYAL.to_owned()),
        tokens: primary.and_then(|brand| palette::tokens(brand).ok()),
        logos: logos::list(pool).await?,
    })
}

/// Where the browser asks for a logo. The hash changes with the file, so the
/// old one can be cached for good.
pub fn logo_url(logo: &LogoMeta) -> String {
    let slot = match logo.slot {
        LogoSlot::Light => "light",
        LogoSlot::Dark => "dark",
    };
    format!("/api/v1/identity/logo/{slot}?v={}", logo.hash)
}
