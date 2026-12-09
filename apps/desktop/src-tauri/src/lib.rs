//! Tidepool desktop core. Phase 0: boots the host window only.
//! Tray, popup, notifications, secure store and image cache arrive in phase 3+ (§6).

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Tidepool");
}
