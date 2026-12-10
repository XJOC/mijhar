//! The key for project database passwords when `SECRET_KEY` is not set: a
//! file next to the database, made on the first start, so an install needs no
//! settings file before a password can be saved from the admin screen.
//!
//! The key never reaches a log line or an error: both name the file only.

use std::fs::{self, OpenOptions};
use std::io::{self, Write as _};
use std::path::{Path, PathBuf};

use crate::auth::hex;
use crate::secret::SecretKey;

const FILE_NAME: &str = "secret.key";
const KEY_BYTES: usize = 32;

#[derive(Debug, thiserror::Error)]
pub(crate) enum KeyFileError {
    #[error(
        "{} is not a valid key: it must hold 64 hexadecimal characters. Restore the file from your backup, or set SECRET_KEY",
        .0.display()
    )]
    Malformed(PathBuf),
    #[error("could not read {}", .0.display())]
    Read(PathBuf, #[source] io::Error),
    #[error("could not create {}", .0.display())]
    Create(PathBuf, #[source] io::Error),
    #[error("could not generate a key: the system random source failed")]
    Random,
}

/// The key in the file beside `database`, made there if there is none yet.
pub(crate) fn load_beside(database: &Path) -> Result<SecretKey, KeyFileError> {
    let path = path_beside(database);
    let (key, created) = load_or_create(&path)?;
    // Absolute, so the operator knows which file to copy.
    let shown = fs::canonicalize(&path).unwrap_or(path);
    tracing::info!(
        path = %shown.display(),
        created,
        "SECRET_KEY is not set, so database passwords are encrypted with the key in this file. \
         Keep it with the data and back it up separately: mijhar backup leaves it out"
    );
    Ok(key)
}

fn path_beside(database: &Path) -> PathBuf {
    match database.parent() {
        Some(folder) if !folder.as_os_str().is_empty() => folder.join(FILE_NAME),
        _ => PathBuf::from(FILE_NAME),
    }
}

/// The key and whether this call made the file.
fn load_or_create(path: &Path) -> Result<(SecretKey, bool), KeyFileError> {
    match fs::read(path) {
        Ok(bytes) => parse(path, &bytes).map(|key| (key, false)),
        Err(err) if err.kind() == io::ErrorKind::NotFound => create(path),
        Err(err) => Err(KeyFileError::Read(path.to_owned(), err)),
    }
}

/// Surrounding whitespace is allowed, so a key written by hand with
/// `openssl rand -hex 32 > secret.key` reads too.
fn parse(path: &Path, bytes: &[u8]) -> Result<SecretKey, KeyFileError> {
    std::str::from_utf8(bytes)
        .ok()
        .and_then(|text| SecretKey::from_hex(text.trim()))
        .ok_or_else(|| KeyFileError::Malformed(path.to_owned()))
}

/// `create_new` lets only one of two starts racing on an empty folder write a
/// key; the other reads the winner's, so passwords are never sealed with two.
fn create(path: &Path) -> Result<(SecretKey, bool), KeyFileError> {
    let mut bytes = [0u8; KEY_BYTES];
    getrandom::fill(&mut bytes).map_err(|_| KeyFileError::Random)?;
    let text = format!("{}\n", hex::encode(&bytes));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    // Set at creation, so the key is never readable by others, even briefly.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut file = match options.open(path) {
        Ok(file) => file,
        Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
            return load_or_create(path).map(|(key, _)| (key, false));
        }
        Err(err) => return Err(KeyFileError::Create(path.to_owned(), err)),
    };
    if let Err(err) = file
        .write_all(text.as_bytes())
        .and_then(|()| file.sync_all())
    {
        // A half-written file would stop every later start; leave none.
        if let Err(cleanup) = fs::remove_file(path) {
            tracing::warn!(error = %cleanup, "could not remove the unfinished key file");
        }
        return Err(KeyFileError::Create(path.to_owned(), err));
    }
    // Read back from the text just written, so this start and the next one
    // use the same key by construction.
    parse(path, text.as_bytes()).map(|key| (key, true))
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

    #[test]
    fn the_file_sits_beside_the_database() {
        assert_eq!(
            path_beside(Path::new("/var/lib/mijhar/mijhar.db")),
            Path::new("/var/lib/mijhar/secret.key")
        );
        assert_eq!(path_beside(Path::new("mijhar.db")), Path::new("secret.key"));
        assert_eq!(
            path_beside(Path::new("data/app.db")),
            Path::new("data/secret.key")
        );
    }

    #[test]
    fn the_first_call_makes_a_key_the_next_reads_the_same_one() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);

        let (first, created) = load_or_create(&path).unwrap();
        assert!(created);
        let text = fs::read_to_string(&path).unwrap();
        assert_eq!(text.len(), 65, "{} characters", text.len());
        assert!(text.ends_with('\n'));
        assert!(text.trim_end().bytes().all(|c| c.is_ascii_hexdigit()));

        let (second, created) = load_or_create(&path).unwrap();
        assert!(!created);
        assert_eq!(fs::read_to_string(&path).unwrap(), text);
        let sealed = first.seal("pa55-word").unwrap();
        assert_eq!(second.open(&sealed).unwrap(), "pa55-word");
    }

    #[test]
    fn two_folders_get_two_different_keys() {
        let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        load_or_create(&a.path().join(FILE_NAME)).unwrap();
        load_or_create(&b.path().join(FILE_NAME)).unwrap();
        assert_ne!(
            fs::read(a.path().join(FILE_NAME)).unwrap(),
            fs::read(b.path().join(FILE_NAME)).unwrap()
        );
    }

    #[cfg(unix)]
    #[test]
    fn only_the_owner_can_read_the_file() {
        use std::os::unix::fs::PermissionsExt;

        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);
        load_or_create(&path).unwrap();
        let mode = fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }

    #[test]
    fn a_file_made_first_by_another_start_is_the_one_used() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);
        fs::write(&path, KEY).unwrap();

        // `create` directly: the file appeared after this start saw none.
        let (key, created) = create(&path).unwrap();

        assert!(!created);
        assert_eq!(fs::read_to_string(&path).unwrap(), KEY);
        let sealed = SecretKey::from_hex(KEY).unwrap().seal("x").unwrap();
        assert_eq!(key.open(&sealed).unwrap(), "x");
    }

    #[test]
    fn a_key_written_by_hand_reads_with_whitespace_and_capitals() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);
        fs::write(&path, format!("  {}\r\n\n", KEY.to_uppercase())).unwrap();

        let (key, created) = load_or_create(&path).unwrap();

        assert!(!created);
        let sealed = SecretKey::from_hex(KEY).unwrap().seal("x").unwrap();
        assert_eq!(key.open(&sealed).unwrap(), "x");
    }

    #[test]
    fn a_damaged_file_is_refused_by_name_and_left_as_it_is() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);
        let long = format!("{KEY}00");
        let spaced = format!("{} {}", &KEY[..32], &KEY[32..]);
        let cases: [&[u8]; 6] = [
            b"",
            b"short",
            &KEY.as_bytes()[1..],
            long.as_bytes(),
            spaced.as_bytes(),
            &[0xff; 64],
        ];
        for bytes in cases {
            fs::write(&path, bytes).unwrap();

            let err = load_or_create(&path).err().unwrap();

            assert!(matches!(&err, KeyFileError::Malformed(p) if *p == path));
            let message = err.to_string();
            assert!(message.contains(&path.display().to_string()), "{message}");
            assert!(!message.contains(&KEY[2..20]), "{message}");
            assert_eq!(fs::read(&path).unwrap(), bytes);
        }
    }

    #[test]
    fn a_missing_folder_fails_naming_the_file_and_creates_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("missing");
        let path = folder.join(FILE_NAME);

        let err = load_or_create(&path).err().unwrap();

        assert!(matches!(&err, KeyFileError::Create(p, _) if *p == path));
        assert!(err.to_string().contains(&path.display().to_string()));
        assert!(!folder.exists());
    }

    #[test]
    fn the_key_stays_out_of_the_log() {
        let dir = tempfile::tempdir().unwrap();
        let database = dir.path().join("app.db");

        let (capture, guard) = crate::log_capture::Capture::start();
        load_beside(&database).unwrap();
        drop(guard);

        let logged = capture.text();
        let text = fs::read_to_string(dir.path().join(FILE_NAME)).unwrap();
        assert!(!logged.contains(text.trim()), "{logged}");
        assert!(logged.contains(FILE_NAME), "{logged}");
        assert!(logged.contains("back it up separately"), "{logged}");
    }
}
