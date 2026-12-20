//! The whole IPC surface exposed to the webviews. Keep it small.

use crate::error::AppError;
use tauri::{AppHandle, Manager};

use crate::secure_store::{self, KeyringBackend};
use crate::tray::{self, TrayState};
use crate::windows;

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

// Tray and windows.

/// Routes the main window can be opened at: lowercase words separated by `/` or `-`.
pub fn route_ok(route: &str) -> bool {
    route.len() <= 40
        && route.split('/').all(|part| {
            !part.is_empty() && part.bytes().all(|b| b.is_ascii_lowercase() || b == b'-')
        })
}

#[tauri::command]
pub fn tray_set_state(app: AppHandle, state: TrayState) {
    tray::set_state(&app, state);
}

#[tauri::command]
pub fn tray_set_tooltip(app: AppHandle, text: String) -> Result<(), AppError> {
    tray::set_tooltip(&app, &text)
}

/// The interface zoom chosen in the main window; the popup opens at a matching size.
#[tauri::command]
pub fn popup_set_zoom(app: AppHandle, zoom: f64) {
    windows::set_popup_zoom(&app, zoom);
}

#[tauri::command]
pub fn open_main(app: AppHandle, route: Option<String>) -> Result<(), AppError> {
    if let Some(r) = &route {
        if !route_ok(r) {
            return Err(AppError::BadRoute);
        }
    }
    if let Some(p) = app.get_webview_window(windows::POPUP) {
        let _ = p.hide();
    }
    windows::show_main(&app, route.as_deref())
}

#[tauri::command]
pub fn app_quit(app: AppHandle) {
    log::info!("quit requested");
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::route_ok;

    #[test]
    fn only_plain_routes_are_allowed() {
        for ok in ["settings", "scrapbook/new", "bucket-list"] {
            assert!(route_ok(ok), "{ok}");
        }
        for bad in [
            "",
            "/settings",
            "settings/",
            "../x",
            "Settings",
            "a?b=1",
            "javascript:x",
            &"a".repeat(41),
        ] {
            assert!(!route_ok(bad), "{bad}");
        }
    }
}
