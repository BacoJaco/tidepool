//! The main window and the tray popup: showing, hiding, and placing the popup beside the tray.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Rect, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};

use crate::error::AppError;

pub const HOST: &str = "host";
pub const POPUP: &str = "popup";
const POPUP_W: f64 = 380.0;
const POPUP_H: f64 = 560.0;
const GAP: i32 = 8;
/// A tray click this soon after the popup hid itself on blur is the same click that blurred it.
const REOPEN_GUARD: Duration = Duration::from_millis(300);

#[derive(Default)]
pub struct PopupState {
    hidden_on_blur: Mutex<Option<Instant>>,
}

/// A rectangle in physical pixels.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

/// Where the popup goes: centred on the tray icon, on the side of it that faces the screen
/// (above a bottom taskbar, below a top one), kept inside the work area. Without a tray
/// position it sits in the bottom-right corner of the work area.
pub fn popup_position(tray: Option<Area>, work: Area, w: i32, h: i32) -> (i32, i32) {
    let (x, y) = match tray {
        None => (work.x + work.w - w - GAP, work.y + work.h - h - GAP),
        Some(t) => {
            let x = t.x + t.w / 2 - w / 2;
            let above = t.y + t.h / 2 > work.y + work.h / 2;
            let y = if above {
                t.y.min(work.y + work.h) - h - GAP
            } else {
                (t.y + t.h).max(work.y) + GAP
            };
            (x, y)
        }
    };
    let clamp = |v: i32, lo: i32, len: i32, size: i32| v.min(lo + len - size).max(lo);
    (clamp(x, work.x, work.w, w), clamp(y, work.y, work.h, h))
}

fn physical(rect: &Rect, scale: f64) -> Area {
    let p = rect.position.to_physical::<i32>(scale);
    let s = rect.size.to_physical::<i32>(scale);
    Area {
        x: p.x,
        y: p.y,
        w: s.width,
        h: s.height,
    }
}

/// Show, unminimise and focus the main window, optionally opening a route in it.
pub fn show_main(app: &AppHandle, route: Option<&str>) -> Result<(), AppError> {
    let win = app.get_webview_window(HOST).ok_or(AppError::Window)?;
    win.show().map_err(|_| AppError::Window)?;
    win.unminimize().map_err(|_| AppError::Window)?;
    win.set_focus().map_err(|_| AppError::Window)?;
    if let Some(r) = route {
        app.emit_to(HOST, "nav", r).map_err(|_| AppError::Window)?;
    }
    Ok(())
}

fn popup_window(app: &AppHandle) -> Result<tauri::WebviewWindow, AppError> {
    if let Some(w) = app.get_webview_window(POPUP) {
        return Ok(w);
    }
    let win = WebviewWindowBuilder::new(app, POPUP, WebviewUrl::App("popup.html".into()))
        .title("Tidepool")
        .inner_size(POPUP_W, POPUP_H)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .visible(false)
        .build()
        .map_err(|e| {
            log::error!("popup window failed: {e}");
            AppError::Window
        })?;
    let handle = app.clone();
    win.on_window_event(move |e| {
        if let WindowEvent::Focused(false) = e {
            if let Some(w) = handle.get_webview_window(POPUP) {
                if w.is_visible().unwrap_or(false) {
                    let _ = w.hide();
                    *handle.state::<PopupState>().hidden_on_blur.lock().unwrap() =
                        Some(Instant::now());
                }
            }
        }
    });
    log::info!("popup window created");
    Ok(win)
}

/// Right-click on the tray: open the popup next to the icon, or close it if it is open.
pub fn toggle_popup(app: &AppHandle, tray_rect: Option<&Rect>) -> Result<(), AppError> {
    let win = popup_window(app)?;
    if win.is_visible().unwrap_or(false) {
        return win.hide().map_err(|_| AppError::Window);
    }
    let just_hid = app
        .state::<PopupState>()
        .hidden_on_blur
        .lock()
        .unwrap()
        .take()
        .is_some_and(|t| t.elapsed() < REOPEN_GUARD);
    if just_hid {
        return Ok(());
    }

    let tray = tray_rect.map(|r| physical(r, 1.0));
    let probe = tray.map(|t| (t.x as f64 + t.w as f64 / 2.0, t.y as f64 + t.h as f64 / 2.0));
    let monitor = match probe {
        Some((x, y)) => app.monitor_from_point(x, y).ok().flatten(),
        None => None,
    }
    .or_else(|| app.primary_monitor().ok().flatten());
    if let Some(m) = monitor {
        let scale = m.scale_factor();
        let wa = m.work_area();
        let work = Area {
            x: wa.position.x,
            y: wa.position.y,
            w: wa.size.width as i32,
            h: wa.size.height as i32,
        };
        let size = LogicalSize::new(POPUP_W, POPUP_H).to_physical::<i32>(scale);
        let (x, y) = popup_position(tray, work, size.width, size.height);
        let _ = win.set_size(size);
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
    win.show().map_err(|_| AppError::Window)?;
    win.set_focus().map_err(|_| AppError::Window)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Area = Area {
        x: 0,
        y: 0,
        w: 1920,
        h: 1040,
    };

    #[test]
    fn opens_above_a_bottom_taskbar_centred_on_the_icon() {
        let tray = Area {
            x: 1700,
            y: 1044,
            w: 32,
            h: 32,
        };
        assert_eq!(
            popup_position(Some(tray), SCREEN, 380, 560),
            (1526, 1040 - 560 - GAP)
        );
    }

    #[test]
    fn opens_below_a_top_taskbar() {
        let work = Area {
            x: 0,
            y: 40,
            w: 1920,
            h: 1040,
        };
        let tray = Area {
            x: 1700,
            y: 4,
            w: 32,
            h: 32,
        };
        assert_eq!(popup_position(Some(tray), work, 380, 560), (1526, 40 + GAP));
    }

    #[test]
    fn stays_on_screen_near_the_corner() {
        let tray = Area {
            x: 1900,
            y: 1044,
            w: 20,
            h: 32,
        };
        let (x, _) = popup_position(Some(tray), SCREEN, 380, 560);
        assert_eq!(x, 1920 - 380);
    }

    #[test]
    fn falls_back_to_the_bottom_right_corner() {
        assert_eq!(
            popup_position(None, SCREEN, 380, 560),
            (1920 - 380 - GAP, 1040 - 560 - GAP)
        );
    }

    #[test]
    fn handles_a_second_monitor_to_the_left() {
        let work = Area {
            x: -1280,
            y: 0,
            w: 1280,
            h: 984,
        };
        let tray = Area {
            x: -100,
            y: 990,
            w: 32,
            h: 32,
        };
        let (x, y) = popup_position(Some(tray), work, 380, 560);
        assert_eq!((x, y), (-380, 984 - 560 - GAP));
    }
}
