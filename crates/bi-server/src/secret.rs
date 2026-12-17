//! The key that protects project passwords and Google credentials. Only this module
//! encrypts or decrypts them. A sealed password is the 12-byte nonce followed
//! by the ChaCha20-Poly1305 ciphertext and its tag.
//!
//! Nothing here carries a password, a key or a nonce into an error or a log
//! line: a failure says only that it failed.

use bi_store::models::SealedPassword;
use chacha20poly1305::aead::{Aead, Payload};
use chacha20poly1305::{ChaCha20Poly1305, Key, KeyInit, Nonce};

use crate::auth::hex;

mod origin;
#[cfg(test)]
mod origin_tests;

pub(crate) use origin::OriginInput;

const GOOGLE_CLIENT: &[u8] = b"mijhar/google-client/v1";
const KEY_LEN: usize = 32;
const NONCE_LEN: usize = 12;
/// The tag every sealed password ends with, so a shorter value is no password.
const TAG_LEN: usize = 16;

/// Sealing or opening failed. `Open` covers a wrong key and a damaged value
/// alike, since the cipher cannot tell them apart.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum SecretError {
    #[error("password could not be sealed")]
    Seal,
    #[error("password could not be opened")]
    Open,
}

/// The 32-byte `SECRET_KEY`. `Debug` prints no byte of it, so a `Config` can
/// be logged.
#[derive(Clone)]
pub struct SecretKey([u8; KEY_LEN]);

impl std::fmt::Debug for SecretKey {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("SecretKey(..)")
    }
}

impl SecretKey {
    /// `None` unless `text` is exactly 64 hex digits.
    pub fn from_hex(text: &str) -> Option<Self> {
        let bytes = hex::decode(text)?;
        <[u8; KEY_LEN]>::try_from(bytes).ok().map(Self)
    }

    /// A fresh nonce for every call, so one password sealed twice gives two
    /// different values.
    pub fn seal(&self, password: &str) -> Result<SealedPassword, SecretError> {
        self.seal_for(password, b"")
    }

    // Separate the two kinds of ciphertext even though the installation has one key.
    pub(crate) fn seal_google(&self, client: &str) -> Result<String, SecretError> {
        let sealed = self.seal_for(client, GOOGLE_CLIENT)?;
        Ok(hex::encode(sealed.as_bytes()))
    }

    pub(crate) fn open_google(&self, text: &str) -> Result<String, SecretError> {
        let bytes = hex::decode(text).ok_or(SecretError::Open)?;
        self.open_for(&bytes, GOOGLE_CLIENT)
    }

    fn seal_for(&self, text: &str, aad: &[u8]) -> Result<SealedPassword, SecretError> {
        let mut nonce = [0u8; NONCE_LEN];
        getrandom::fill(&mut nonce).map_err(|_| SecretError::Seal)?;
        let ciphertext = self
            .cipher()
            .encrypt(
                &Nonce::from(nonce),
                Payload {
                    msg: text.as_bytes(),
                    aad,
                },
            )
            .map_err(|_| SecretError::Seal)?;
        let mut sealed = Vec::with_capacity(NONCE_LEN + ciphertext.len());
        sealed.extend_from_slice(&nonce);
        sealed.extend_from_slice(&ciphertext);
        Ok(SealedPassword::new(sealed))
    }

    pub fn open(&self, sealed: &SealedPassword) -> Result<String, SecretError> {
        self.open_for(sealed.as_bytes(), b"")
    }

    fn open_for(&self, bytes: &[u8], aad: &[u8]) -> Result<String, SecretError> {
        if bytes.len() < NONCE_LEN + TAG_LEN {
            return Err(SecretError::Open);
        }
        let (nonce, ciphertext) = bytes.split_at(NONCE_LEN);
        let nonce = <[u8; NONCE_LEN]>::try_from(nonce).map_err(|_| SecretError::Open)?;
        let plain = self
            .cipher()
            .decrypt(
                &Nonce::from(nonce),
                Payload {
                    msg: ciphertext,
                    aad,
                },
            )
            .map_err(|_| SecretError::Open)?;
        String::from_utf8(plain).map_err(|_| SecretError::Open)
    }

    fn cipher(&self) -> ChaCha20Poly1305 {
        ChaCha20Poly1305::new(&Key::from(self.0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";

    fn key(text: &str) -> SecretKey {
        SecretKey::from_hex(text).unwrap()
    }

    #[test]
    fn only_sixty_four_hex_digits_make_a_key() {
        assert!(SecretKey::from_hex(KEY).is_some());
        assert!(SecretKey::from_hex(&KEY.to_uppercase()).is_some());
        for bad in [
            "",
            "00",
            &KEY[..62],
            &format!("{KEY}00"),
            &KEY.replace('0', "g"),
        ] {
            assert!(SecretKey::from_hex(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn debug_shows_no_key_bytes() {
        assert_eq!(format!("{:?}", key(KEY)), "SecretKey(..)");
    }

    #[test]
    fn a_password_round_trips_with_every_character() {
        let secret = key(KEY);
        for password in ["a", "p@ss/w:rd#?%", "كلمة سر", &"x".repeat(256)] {
            let sealed = secret.seal(password).unwrap();
            assert_eq!(secret.open(&sealed).unwrap(), password);
        }
    }

    #[test]
    fn the_same_password_seals_to_two_different_values() {
        let secret = key(KEY);
        let (a, b) = (secret.seal("same").unwrap(), secret.seal("same").unwrap());
        assert_ne!(a.as_bytes(), b.as_bytes());
        assert_ne!(a.as_bytes()[..NONCE_LEN], b.as_bytes()[..NONCE_LEN]);
        assert_eq!(a.as_bytes().len(), NONCE_LEN + "same".len() + TAG_LEN);
        assert!(!a.as_bytes().windows(4).any(|w| w == b"same"));
    }

    #[test]
    fn another_key_or_a_damaged_value_fails_without_detail() {
        let sealed = key(KEY).seal("secret").unwrap();
        let other = key(&KEY.replace("00", "ff"));
        assert_eq!(other.open(&sealed), Err(SecretError::Open));

        let mut flipped = sealed.as_bytes().to_vec();
        flipped[NONCE_LEN] ^= 1;
        assert_eq!(
            key(KEY).open(&SealedPassword::new(flipped)),
            Err(SecretError::Open)
        );
        for short in [0, 5, NONCE_LEN + TAG_LEN - 1] {
            let cut = SealedPassword::new(sealed.as_bytes()[..short].to_vec());
            assert_eq!(key(KEY).open(&cut), Err(SecretError::Open));
        }
        assert_eq!(
            SecretError::Open.to_string(),
            "password could not be opened"
        );
    }
}
