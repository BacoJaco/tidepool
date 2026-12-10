//! Session persistence in Windows Credential Manager.
//!
//! Only allow-listed keys can be read or written. Credential Manager caps a credential at
//! 2560 bytes (about 1280 UTF-16 characters), and a Supabase session is larger, so values are
//! split into chunks: `<key>` holds a `chunks:N` header and `<key>#0..N` hold the pieces.

use crate::error::AppError;

pub const SERVICE: &str = "com.tidepool.app";

/// Keys the webview may use. Must match `AUTH_STORAGE_KEY` in packages/core.
pub const ALLOWED_KEYS: &[&str] = &["tidepool.auth", "tidepool.auth-code-verifier"];

const CHUNK_CHARS: usize = 1000;
const MAX_CHUNKS: usize = 32;

/// Raw credential storage, so the chunking logic can be tested without the OS store.
pub trait Backend {
    fn get(&self, account: &str) -> Result<Option<String>, AppError>;
    fn set(&self, account: &str, value: &str) -> Result<(), AppError>;
    /// Deleting a missing entry is not an error.
    fn delete(&self, account: &str) -> Result<(), AppError>;
}

pub struct KeyringBackend;

impl KeyringBackend {
    fn entry(account: &str) -> Result<keyring::Entry, AppError> {
        keyring::Entry::new(SERVICE, account).map_err(|e| AppError::Store(e.to_string()))
    }
}

impl Backend for KeyringBackend {
    fn get(&self, account: &str) -> Result<Option<String>, AppError> {
        match Self::entry(account)?.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(AppError::Store(e.to_string())),
        }
    }

    fn set(&self, account: &str, value: &str) -> Result<(), AppError> {
        Self::entry(account)?
            .set_password(value)
            .map_err(|e| AppError::Store(e.to_string()))
    }

    fn delete(&self, account: &str) -> Result<(), AppError> {
        match Self::entry(account)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(AppError::Store(e.to_string())),
        }
    }
}

fn check_key(key: &str) -> Result<(), AppError> {
    if ALLOWED_KEYS.contains(&key) {
        Ok(())
    } else {
        Err(AppError::KeyNotAllowed)
    }
}

fn chunk_account(key: &str, i: usize) -> String {
    format!("{key}#{i}")
}

fn chunk_count(header: &str) -> Option<usize> {
    header
        .strip_prefix("chunks:")?
        .parse()
        .ok()
        .filter(|n| *n <= MAX_CHUNKS)
}

pub fn get(b: &impl Backend, key: &str) -> Result<Option<String>, AppError> {
    check_key(key)?;
    let Some(header) = b.get(key)? else {
        return Ok(None);
    };
    let Some(n) = chunk_count(&header) else {
        remove(b, key)?;
        return Ok(None);
    };
    let mut value = String::new();
    for i in 0..n {
        match b.get(&chunk_account(key, i))? {
            Some(part) => value.push_str(&part),
            None => {
                // Partial write (e.g. crash mid-save): treat as signed out.
                remove(b, key)?;
                return Ok(None);
            }
        }
    }
    Ok(Some(value))
}

pub fn set(b: &impl Backend, key: &str, value: &str) -> Result<(), AppError> {
    check_key(key)?;
    let chars: Vec<char> = value.chars().collect();
    let parts: Vec<String> = chars
        .chunks(CHUNK_CHARS)
        .map(|c| c.iter().collect())
        .collect();
    if parts.len() > MAX_CHUNKS {
        return Err(AppError::TooLarge);
    }
    remove(b, key)?;
    for (i, part) in parts.iter().enumerate() {
        b.set(&chunk_account(key, i), part)?;
    }
    // Header last: a reader never sees a header pointing at missing chunks of a new write.
    b.set(key, &format!("chunks:{}", parts.len()))
}

pub fn remove(b: &impl Backend, key: &str) -> Result<(), AppError> {
    check_key(key)?;
    let n = b
        .get(key)?
        .and_then(|h| chunk_count(&h))
        .unwrap_or(MAX_CHUNKS);
    b.delete(key)?;
    for i in 0..n {
        b.delete(&chunk_account(key, i))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashMap;

    #[derive(Default)]
    struct Memory(RefCell<HashMap<String, String>>);

    impl Backend for Memory {
        fn get(&self, a: &str) -> Result<Option<String>, AppError> {
            Ok(self.0.borrow().get(a).cloned())
        }
        fn set(&self, a: &str, v: &str) -> Result<(), AppError> {
            assert!(v.chars().count() <= CHUNK_CHARS, "chunk too large");
            self.0.borrow_mut().insert(a.into(), v.into());
            Ok(())
        }
        fn delete(&self, a: &str) -> Result<(), AppError> {
            self.0.borrow_mut().remove(a);
            Ok(())
        }
    }

    #[test]
    fn rejects_keys_outside_the_allow_list() {
        let m = Memory::default();
        assert!(matches!(get(&m, "other"), Err(AppError::KeyNotAllowed)));
        assert!(matches!(
            set(&m, "other", "x"),
            Err(AppError::KeyNotAllowed)
        ));
        assert!(matches!(remove(&m, "other"), Err(AppError::KeyNotAllowed)));
    }

    #[test]
    fn round_trips_values_larger_than_one_credential() {
        let m = Memory::default();
        let value: String = "é".repeat(4321);
        set(&m, "tidepool.auth", &value).unwrap();
        assert_eq!(get(&m, "tidepool.auth").unwrap(), Some(value));
        assert_eq!(m.0.borrow().len(), 1 + 5);
    }

    #[test]
    fn overwriting_with_a_shorter_value_leaves_no_stale_chunks() {
        let m = Memory::default();
        set(&m, "tidepool.auth", &"a".repeat(3500)).unwrap();
        set(&m, "tidepool.auth", "short").unwrap();
        assert_eq!(get(&m, "tidepool.auth").unwrap().as_deref(), Some("short"));
        assert_eq!(m.0.borrow().len(), 2);
    }

    #[test]
    fn missing_chunk_reads_as_signed_out_and_cleans_up() {
        let m = Memory::default();
        set(&m, "tidepool.auth", &"a".repeat(2500)).unwrap();
        m.0.borrow_mut().remove("tidepool.auth#1");
        assert_eq!(get(&m, "tidepool.auth").unwrap(), None);
        assert!(m.0.borrow().is_empty());
    }

    #[test]
    fn remove_deletes_everything() {
        let m = Memory::default();
        set(&m, "tidepool.auth", &"a".repeat(2500)).unwrap();
        remove(&m, "tidepool.auth").unwrap();
        assert!(m.0.borrow().is_empty());
        assert_eq!(get(&m, "tidepool.auth").unwrap(), None);
    }

    #[test]
    fn refuses_absurdly_large_values() {
        let m = Memory::default();
        let huge = "a".repeat(CHUNK_CHARS * MAX_CHUNKS + 1);
        assert!(matches!(
            set(&m, "tidepool.auth", &huge),
            Err(AppError::TooLarge)
        ));
    }
}
