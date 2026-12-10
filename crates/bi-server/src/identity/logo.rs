//! What an uploaded logo is, from its first bytes and its header. The image is
//! never decoded.

use super::{IdentityError, svg};

pub const MAX_BYTES: usize = 512 * 1024;
/// Twice the largest height a logo is shown at.
const MIN_RASTER_HEIGHT: u32 = 112;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Inspected {
    pub mime: &'static str,
    pub width: u32,
    pub height: u32,
}

/// The type and size of a file the console can use as a logo. The type comes
/// from the bytes, never from a name or a `Content-Type`.
pub fn inspect(bytes: &[u8]) -> Result<Inspected, IdentityError> {
    if bytes.len() > MAX_BYTES {
        return Err(IdentityError::LogoTooLarge);
    }
    if bytes.starts_with(b"\x89PNG") {
        return raster("image/png", png_size(bytes));
    }
    if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        return raster("image/webp", webp_size(bytes));
    }
    svg::inspect(bytes)
}

fn raster(mime: &'static str, size: Option<(u32, u32)>) -> Result<Inspected, IdentityError> {
    match size {
        Some((width, height)) if width > 0 && height > 0 => {
            if height < MIN_RASTER_HEIGHT {
                return Err(IdentityError::LogoTooSmall);
            }
            Ok(Inspected {
                mime,
                width,
                height,
            })
        }
        _ => Err(IdentityError::LogoType),
    }
}

/// From `IHDR`, which every PNG starts with.
fn png_size(bytes: &[u8]) -> Option<(u32, u32)> {
    if bytes.get(12..16)? != b"IHDR" {
        return None;
    }
    let number = |at: usize| Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
    Some((number(16)?, number(20)?))
}

/// From the first chunk, in each of the three WebP shapes.
fn webp_size(bytes: &[u8]) -> Option<(u32, u32)> {
    let data = bytes.get(20..)?;
    // Little-endian, `len` bytes from `at`.
    let number = |at: usize, len: usize| {
        let field = data.get(at..at + len)?;
        Some(
            field
                .iter()
                .rev()
                .fold(0, |sum, &byte| sum << 8 | u32::from(byte)),
        )
    };
    match bytes.get(12..16)? {
        // Lossy: a frame tag, a start code, then two 14-bit sizes.
        b"VP8 " => {
            if data.get(3..6)? != [0x9d, 0x01, 0x2a] {
                return None;
            }
            Some((number(6, 2)? & 0x3FFF, number(8, 2)? & 0x3FFF))
        }
        // Lossless: a signature, then both sizes less one in 28 bits.
        b"VP8L" => {
            if data.first()? != &0x2f {
                return None;
            }
            let bits = number(1, 4)?;
            Some(((bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1))
        }
        // Extended: the canvas, each side less one in 24 bits.
        b"VP8X" => Some((number(4, 3)? + 1, number(7, 3)? + 1)),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn webp(chunk: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut bytes = b"RIFF\0\0\0\0WEBP".to_vec();
        bytes.extend_from_slice(chunk);
        bytes.extend_from_slice(&u32::try_from(data.len()).unwrap().to_le_bytes());
        bytes.extend_from_slice(data);
        bytes
    }

    fn sized(mime: &'static str, width: u32, height: u32) -> Inspected {
        Inspected {
            mime,
            width,
            height,
        }
    }

    #[test]
    fn a_png_gives_its_header_size() {
        let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        bytes.extend_from_slice(&300u32.to_be_bytes());
        bytes.extend_from_slice(&112u32.to_be_bytes());
        assert_eq!(inspect(&bytes), Ok(sized("image/png", 300, 112)));
        // Cut before the sizes end.
        assert_eq!(inspect(&bytes[..22]), Err(IdentityError::LogoType));
    }

    #[test]
    fn each_webp_shape_gives_its_size() {
        // 640 by 160, as each shape writes it.
        let lossy = [0, 0, 0, 0x9d, 0x01, 0x2a, 0x80, 0x02, 0xA0, 0x00];
        let bits: u32 = 639 | (159 << 14);
        let mut lossless = vec![0x2f];
        lossless.extend_from_slice(&bits.to_le_bytes());
        let extended = [0, 0, 0, 0, 0x7F, 0x02, 0x00, 0x9F, 0x00, 0x00];
        for (chunk, data) in [
            (b"VP8 ", lossy.as_slice()),
            (b"VP8L", lossless.as_slice()),
            (b"VP8X", extended.as_slice()),
        ] {
            let bytes = webp(chunk, data);
            let name = String::from_utf8_lossy(chunk);
            assert_eq!(inspect(&bytes), Ok(sized("image/webp", 640, 160)), "{name}");
            let cut = &bytes[..bytes.len() - 2];
            assert_eq!(inspect(cut), Err(IdentityError::LogoType), "{name}");
        }
    }

    #[test]
    fn a_short_raster_is_refused_and_a_short_svg_is_not() {
        let extended = [0, 0, 0, 0, 0x7F, 0x02, 0x00, 0x6E, 0x00, 0x00];
        let short = webp(b"VP8X", &extended);
        assert_eq!(inspect(&short), Err(IdentityError::LogoTooSmall));
        let svg = br#"<svg viewBox="0 0 24 24"/>"#;
        assert_eq!(inspect(svg), Ok(sized("image/svg+xml", 24, 24)));
    }
}
