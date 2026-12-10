//! The Per-Theme Lightness Rule (`docs/design/identity.md`): a client types one
//! brand colour, and each theme keeps its OKLCH hue and chroma and moves only
//! its lightness, toward contrast, until it reads there.

use serde::Serialize;

use super::IdentityError;
use super::color::{DEUTERANOPIA, PROTANOPIA, Rgb};

/// A colour under this chroma is too near grey: selection and links would not
/// stand apart from text, and a series would merge with the comparison one.
const GREY_CHROMA: f64 = 0.04;
/// The least OKLab distance between the two brand series.
const SERIES_GAP: f64 = 0.10;
/// The same, as someone who cannot tell red from green sees them.
const CVD_GAP: f64 = 0.06;
const ON_DARK: Rgb = Rgb::new(0x0B_0D_10);

struct Theme {
    /// The ground of the theme a colour reads worst on.
    worst_ground: Rgb,
    /// How lightness moves toward contrast with it.
    step: f64,
    /// Mijhar's own accent, which stands in when the client names no colour.
    own_fill: Rgb,
}

const DARK: Theme = Theme {
    worst_ground: Rgb::new(0x1C_20_26),
    step: 0.004,
    own_fill: Rgb::new(0x4C_B5_D5),
};
const LIGHT: Theme = Theme {
    worst_ground: Rgb::new(0xF3_F4_F6),
    step: -0.004,
    own_fill: Rgb::new(0x0E_77_99),
};

/// One value for each theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Themed<T> {
    pub dark: T,
    pub light: T,
}

/// The colour tokens a theme takes from the brand colour.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Tokens {
    pub accent: Rgb,
    pub accent_text: Rgb,
    pub on_accent: Rgb,
}

/// Both themes' tokens for `brand`. Only a near grey is refused.
pub fn tokens(brand: Rgb) -> Result<Themed<Tokens>, IdentityError> {
    refuse_grey(brand, IdentityError::ColorGrey)?;
    Ok(Themed {
        dark: DARK.tokens(brand),
        light: LIGHT.tokens(brand),
    })
}

/// The fills the second series takes beside `brand`, or beside Mijhar's own
/// accent without one. Refused when it is near grey, or in either theme too
/// near the first series to tell apart.
pub fn second_fills(
    second: Rgb,
    brand: Option<&Themed<Tokens>>,
) -> Result<Themed<Rgb>, IdentityError> {
    refuse_grey(second, IdentityError::SecondColorGrey)?;
    let first_dark = brand.map_or(DARK.own_fill, |tokens| tokens.dark.accent);
    let first_light = brand.map_or(LIGHT.own_fill, |tokens| tokens.light.accent);
    Ok(Themed {
        dark: DARK.second_fill(second, first_dark)?,
        light: LIGHT.second_fill(second, first_light)?,
    })
}

/// The fill and ink of the tab icon's letter: the light theme's, which moves
/// a client colour less often, or Mijhar's own without one.
pub fn icon_colors(brand: Option<&Themed<Tokens>>) -> (Rgb, Rgb) {
    let fill = brand.map_or(LIGHT.own_fill, |tokens| tokens.light.accent);
    (fill, on(fill))
}

fn refuse_grey(color: Rgb, refusal: IdentityError) -> Result<(), IdentityError> {
    let (_, chroma, _) = color.lch();
    if chroma < GREY_CHROMA {
        Err(refusal)
    } else {
        Ok(())
    }
}

/// White or the dark ink, whichever contrasts the fill more.
fn on(fill: Rgb) -> Rgb {
    if fill.contrast(Rgb::WHITE) >= fill.contrast(ON_DARK) {
        Rgb::WHITE
    } else {
        ON_DARK
    }
}

impl Theme {
    fn tokens(&self, brand: Rgb) -> Tokens {
        let ground = self.worst_ground;
        let accent = self.moved(brand, |color| {
            color.contrast(ground) >= 3.0 && color.contrast(on(color)) >= 4.5
        });
        Tokens {
            accent,
            accent_text: self.moved(accent, |color| color.contrast(ground) >= 4.5),
            on_accent: on(accent),
        }
    }

    /// A series carries no text, so only the fill's contrast applies.
    fn second_fill(&self, second: Rgb, first: Rgb) -> Result<Rgb, IdentityError> {
        let fill = self.moved(second, |color| color.contrast(self.worst_ground) >= 3.0);
        let near = fill.distance(first) < SERIES_GAP
            || [PROTANOPIA, DEUTERANOPIA]
                .iter()
                .any(|sight| fill.distance_seen(first, sight) < CVD_GAP);
        if near {
            Err(IdentityError::SecondColorClose)
        } else {
            Ok(fill)
        }
    }

    /// `color` if it passes as typed, else the first lightness toward contrast
    /// that does.
    fn moved(&self, color: Rgb, passes: impl Fn(Rgb) -> bool) -> Rgb {
        if passes(color) {
            return color;
        }
        let (mut lightness, chroma, hue) = color.lch();
        while (0.0..=1.0).contains(&lightness) {
            let candidate = Rgb::from_lch(lightness, chroma, hue);
            if passes(candidate) {
                return candidate;
            }
            // Summed step by step, as the browser does it, so both stop on the
            // same lightness.
            lightness += self.step;
        }
        if self.step > 0.0 {
            Rgb::WHITE
        } else {
            Rgb::BLACK
        }
    }
}
