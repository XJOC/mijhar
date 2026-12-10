//! The organization's identity (plan 2.30): what the admin saves, the colour
//! rules a save follows, and how the first page shows it.

pub mod color;
pub mod palette;
#[cfg(test)]
mod vector_tests;

use bi_store::models::ChartMode;

use self::color::Rgb;

/// Why a part of the identity cannot be saved. Each is a `422` with its code.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum IdentityError {
    #[error("the colour is not #RRGGBB")]
    ColorInvalid,
    #[error("the colour is too near grey")]
    ColorGrey,
    #[error("the second colour is too near grey")]
    SecondColorGrey,
    #[error("the second colour is too near the first")]
    SecondColorClose,
}

impl IdentityError {
    pub fn code(self) -> &'static str {
        match self {
            Self::ColorInvalid => "identity_color_invalid",
            Self::ColorGrey => "identity_color_grey",
            Self::SecondColorGrey => "identity_second_color_grey",
            Self::SecondColorClose => "identity_second_color_close",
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
