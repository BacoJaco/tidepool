//! The whole IPC surface exposed to the webviews. Keep it small.

use crate::error::AppError;
use crate::secure_store::{self, KeyringBackend};

// Credential Manager calls block briefly; async commands keep them off the UI thread.

#[tauri::command]
pub async fn secure_store_get(key: String) -> Result<Option<String>, AppError> {
    secure_store::get(&KeyringBackend, &key)
}

#[tauri::command]
pub async fn secure_store_set(key: String, value: String) -> Result<(), AppError> {
    secure_store::set(&KeyringBackend, &key, &value)
}

#[tauri::command]
pub async fn secure_store_delete(key: String) -> Result<(), AppError> {
    secure_store::remove(&KeyringBackend, &key)
}
