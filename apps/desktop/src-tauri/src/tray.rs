//! The tray icon: right-click toggles the popup, left-click opens the main window. Its look shows
//! the app's state, and an incoming heart plays a short animation before returning to it.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::Deserialize;
use tauri::image::Image;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::error::AppError;
use crate::tray_icons::{self, Rgba, HEART_FRAMES};
use crate::windows;

const TRAY_ID: &str = "main";
const FRAME: Duration = Duration::from_millis(150);
const HEART_LOOPS: usize = 8;
/// Windows truncates tray tooltips at 127 characters.
const TOOLTIP_MAX: usize = 127;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum TrayState {
    Idle,
    Unread,
    HeartIncoming,
    Offline,
    PausedBackend,
}

pub struct TrayIcons {
    base: Rgba,
    /// The resting state to return to after a heart animation.
    resting: Mutex<TrayState>,
    /// Bumped on every change, so a running animation knows to stop.
    generation: AtomicU64,
}

impl TrayIcons {
    fn image(&self, state: TrayState, frame: usize) -> Rgba {
        match state {
            TrayState::Idle => self.base.clone(),
            TrayState::Unread => tray_icons::with_dot(&self.base),
            TrayState::Offline => tray_icons::dimmed(&self.base),
            TrayState::PausedBackend => tray_icons::with_bang(&self.base),
            TrayState::HeartIncoming => tray_icons::heart_frame(&self.base, frame),
        }
    }
}

fn apply(app: &AppHandle, img: Rgba) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_icon(Some(Image::new_owned(img.px, img.w, img.h)));
    }
}

/// Keep only printable text and cut it to what Windows shows.
pub fn clean_tooltip(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(TOOLTIP_MAX)
        .collect()
}

pub fn set_tooltip(app: &AppHandle, text: &str) -> Result<(), AppError> {
    let tray = app.tray_by_id(TRAY_ID).ok_or(AppError::Window)?;
    tray.set_tooltip(Some(clean_tooltip(text)))
        .map_err(|_| AppError::Window)
}

pub fn set_state(app: &AppHandle, state: TrayState) {
    let icons = app.state::<TrayIcons>();
    let gen = icons.generation.fetch_add(1, Ordering::SeqCst) + 1;
    if state != TrayState::HeartIncoming {
        *icons.resting.lock().unwrap() = state;
        apply(app, icons.image(state, 0));
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let icons = app.state::<TrayIcons>();
        for i in 0..HEART_FRAMES * HEART_LOOPS {
            if icons.generation.load(Ordering::SeqCst) != gen {
                return;
            }
            apply(&app, icons.image(TrayState::HeartIncoming, i));
            std::thread::sleep(FRAME);
        }
        if icons.generation.load(Ordering::SeqCst) == gen {
            let resting = *icons.resting.lock().unwrap();
            apply(&app, icons.image(resting, 0));
        }
    });
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let icon = Image::from_bytes(include_bytes!("../icons/32x32.png"))?.to_owned();
    let base = Rgba {
        w: icon.width(),
        h: icon.height(),
        px: icon.rgba().to_vec(),
    };
    app.manage(TrayIcons {
        base,
        resting: Mutex::new(TrayState::Idle),
        generation: AtomicU64::new(0),
    });
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Tidepool")
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            let app = tray.app_handle();
            if let TrayIconEvent::Click {
                button,
                button_state: MouseButtonState::Up,
                rect,
                ..
            } = event
            {
                let res = match button {
                    MouseButton::Right => windows::toggle_popup(app, Some(&rect)),
                    MouseButton::Left => windows::show_main(app, None),
                    _ => Ok(()),
                };
                if let Err(e) = res {
                    log::warn!("tray click failed: {}", e.code());
                }
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tooltip_drops_control_characters_and_is_capped() {
        assert_eq!(
            clean_tooltip("Tidepool\n· 3:42 PM\u{7}"),
            "Tidepool· 3:42 PM"
        );
        assert_eq!(clean_tooltip(&"a".repeat(300)).chars().count(), TOOLTIP_MAX);
    }

    #[test]
    fn states_parse_from_kebab_case_only() {
        let s: TrayState = serde_json::from_str("\"heart-incoming\"").unwrap();
        assert_eq!(s, TrayState::HeartIncoming);
        assert!(serde_json::from_str::<TrayState>("\"HeartIncoming\"").is_err());
        assert!(serde_json::from_str::<TrayState>("\"party\"").is_err());
    }
}
