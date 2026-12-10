//! Tidepool desktop core. Tray, popup, notifications and image cache arrive with the desktop
//! shell work.

mod commands;
mod error;
mod secure_store;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::secure_store_get,
            commands::secure_store_set,
            commands::secure_store_delete,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tidepool");
}
