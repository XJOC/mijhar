//! The colour maths behind a client's identity: sRGB hex, OKLab and OKLCH,
//! WCAG contrast, and how two colours compare to someone who cannot tell red
//! from green. The browser runs the same arithmetic on the same numbers, and
//! `tests/fixtures/identity_vectors.json` holds the two to each other.

use std::fmt;

use serde::{Serialize, Serializer};

/// A colour in linear light; a point of it may lie outside sRGB.
type Linear = [f64; 3];
/// OKLab lightness and the two colour axes.
type Lab = [f64; 3];

/// Linear sRGB as each colour blindness shows it (Viénot 1999).
type Sight = [Linear; 3];

pub const PROTANOPIA: Sight = [
    [0.11238, 0.88762, 0.0],
    [0.11238, 0.88762, 0.0],
    [0.00401, -0.00401, 1.0],
];
pub const DEUTERANOPIA: Sight = [
    [0.29275, 0.70725, 0.0],
    [0.29275, 0.70725, 0.0],
    [-0.02234, 0.02234, 1.0],
];

/// An sRGB colour, eight bits a channel. Shown and sent as `#RRGGBB`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rgb([u8; 3]);

impl Rgb {
    pub const WHITE: Self = Self::new(0xFF_FF_FF);
    pub const BLACK: Self = Self::new(0);

    /// From `0xRRGGBB`.
    pub const fn new(value: u32) -> Self {
        let [_, red, green, blue] = value.to_be_bytes();
        Self([red, green, blue])
    }

    /// `#RRGGBB` in either case; anything else is `None`.
    pub fn parse(text: &str) -> Option<Self> {
        let digits = text.strip_prefix('#')?;
        if digits.len() != 6 || !digits.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return None;
        }
        u32::from_str_radix(digits, 16).ok().map(Self::new)
    }

    /// WCAG contrast ratio, from 1 to 21.
    pub fn contrast(self, other: Self) -> f64 {
        let (a, b) = (self.luminance(), other.luminance());
        (a.max(b) + 0.05) / (a.min(b) + 0.05)
    }

    /// Lightness, chroma and hue in OKLCH.
    pub fn lch(self) -> (f64, f64, f64) {
        let [lightness, a, b] = lab(self.linear());
        (lightness, a.hypot(b), b.atan2(a))
    }

    /// The colour at these OKLCH coordinates. One outside sRGB loses chroma
    /// until it fits, never lightness or hue.
    pub fn from_lch(lightness: f64, chroma: f64, hue: f64) -> Self {
        let at = |chroma: f64| linear([lightness, chroma * hue.cos(), chroma * hue.sin()]);
        let fits = |chroma: f64| {
            let inside = -1e-4..=1.0 + 1e-4;
            at(chroma).iter().all(|channel| inside.contains(channel))
        };
        let mut kept = chroma;
        if !fits(chroma) {
            let (mut low, mut high) = (0.0, chroma);
            for _ in 0..20 {
                let middle = (low + high) / 2.0;
                if fits(middle) {
                    low = middle;
                } else {
                    high = middle;
                }
            }
            kept = low;
        }
        Self::from_linear(at(kept))
    }

    /// Distance in OKLab.
    pub fn distance(self, other: Self) -> f64 {
        between(lab(self.linear()), lab(other.linear()))
    }

    /// Distance in OKLab as someone with that `sight` sees the two.
    pub fn distance_seen(self, other: Self, sight: &Sight) -> f64 {
        let seen = |color: Self| {
            let light = color.linear();
            lab(sight.map(|row| row[0] * light[0] + row[1] * light[1] + row[2] * light[2]))
        };
        between(seen(self), seen(other))
    }

    fn linear(self) -> Linear {
        self.0.map(|channel| {
            let value = f64::from(channel) / 255.0;
            if value <= 0.04045 {
                value / 12.92
            } else {
                ((value + 0.055) / 1.055).powf(2.4)
            }
        })
    }

    fn from_linear(light: Linear) -> Self {
        Self(light.map(|value| {
            let encoded = if value <= 0.003_130_8 {
                12.92 * value
            } else {
                1.055 * value.powf(1.0 / 2.4) - 0.055
            };
            // The cast is exact: the value is a whole number from 0 to 255.
            (encoded.clamp(0.0, 1.0) * 255.0).round() as u8
        }))
    }

    fn luminance(self) -> f64 {
        let [red, green, blue] = self.linear();
        0.2126 * red + 0.7152 * green + 0.0722 * blue
    }
}

impl fmt::Display for Rgb {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let [red, green, blue] = self.0;
        write!(f, "#{red:02X}{green:02X}{blue:02X}")
    }
}

impl Serialize for Rgb {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

fn lab([r, g, b]: Linear) -> Lab {
    let l = (0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b).cbrt();
    let m = (0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b).cbrt();
    let s = (0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b).cbrt();
    [
        0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s,
        1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s,
        0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s,
    ]
}

fn linear([lightness, a, b]: Lab) -> Linear {
    let l = (lightness + 0.396_337_777_4 * a + 0.215_803_757_3 * b).powf(3.0);
    let m = (lightness - 0.105_561_345_8 * a - 0.063_854_172_8 * b).powf(3.0);
    let s = (lightness - 0.089_484_177_5 * a - 1.291_485_548 * b).powf(3.0);
    [
        4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s,
        -1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s,
        -0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s,
    ]
}

fn between(a: Lab, b: Lab) -> f64 {
    ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_six_hex_digits_after_the_sign_are_a_colour() {
        assert_eq!(Rgb::parse("#2747a8"), Some(Rgb::new(0x27_47_A8)));
        assert_eq!(Rgb::parse("#2747A8").unwrap().to_string(), "#2747A8");
        for text in ["2747A8", "#ABC", "#2747A8FF", "#+747A8", "#GGGGGG", "", "#"] {
            assert_eq!(Rgb::parse(text), None, "{text}");
        }
    }

    #[test]
    fn black_on_white_is_the_widest_contrast() {
        let ratio = Rgb::BLACK.contrast(Rgb::WHITE);
        assert!((ratio - 21.0).abs() < 1e-9, "{ratio}");
        assert!((Rgb::WHITE.contrast(Rgb::WHITE) - 1.0).abs() < 1e-9);
    }

    #[test]
    fn a_colour_survives_the_way_to_oklch_and_back() {
        for value in [0x27_47_A8, 0x4C_B5_D5, 0xFF_E6_00, 0x00_00_80, 0x80_80_80] {
            let color = Rgb::new(value);
            let (lightness, chroma, hue) = color.lch();
            assert_eq!(Rgb::from_lch(lightness, chroma, hue), color);
        }
    }
}
