use serde::{Serialize, Serializer};

/// Errors returned to the webview. Serialized as a short code only: no paths, secrets or OS text.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("key not allowed")]
    KeyNotAllowed,
    #[error("value too large")]
    TooLarge,
    #[error("secure store unavailable: {0}")]
    Store(String),
}

impl AppError {
    pub fn code(&self) -> &'static str {
        match self {
            AppError::KeyNotAllowed => "key_not_allowed",
            AppError::TooLarge => "too_large",
            AppError::Store(_) => "store_unavailable",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.code())
    }
}
