//! Tidepool desktop core: the tray icon, the main window and the tray popup, plus the small set
//! of commands the webviews may call.

mod commands;
mod error;
mod secure_store;
mod tray;
mod tray_icons;
mod windows;

use tauri::{Manager, WindowEvent};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};
use tauri_plugin_window_state::StateFlags;

/// Passed by the autostart entry, so a login launch only shows the tray.
const HIDDEN_ARG: &str = "--hidden";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be first: a second launch focuses the running app and exits.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = windows::show_main(app, None);
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .targets([
                    Target::new(TargetKind::LogDir {
                        file_name: Some("tidepool".into()),
                    }),
                    Target::new(TargetKind::Stdout),
                ])
                .level(log::LevelFilter::Info)
                .max_file_size(1_000_000)
                .rotation_strategy(RotationStrategy::KeepSome(5))
                .build(),
        )
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .args([HIDDEN_ARG])
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        // Save dialog for "Download my data"; fs writes only where the user just chose.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // New versions from GitHub releases, signed with the owner's key.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_denylist(&[windows::POPUP])
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .manage(windows::PopupState::default())
        .setup(|app| {
            log::info!("Tidepool {} starting", app.package_info().version);
            tray::create(app.handle())?;
            let hidden = std::env::args().any(|a| a == HIDDEN_ARG);
            if !hidden {
                if let Some(w) = app.get_webview_window(windows::HOST) {
                    w.show()?;
                    w.set_focus()?;
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the main window hides it; the app keeps running in the tray.
            if window.label() == windows::HOST {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::secure_store_get,
            commands::secure_store_set,
            commands::secure_store_delete,
            commands::tray_set_state,
            commands::tray_set_tooltip,
            commands::popup_set_zoom,
            commands::open_main,
            commands::app_quit,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tidepool");
}
