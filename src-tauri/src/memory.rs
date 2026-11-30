//! Use less memory while the window is out of sight.
//!
//! WebView2 can be told that its memory matters less right now
//! (`MemoryUsageTargetLevel`). Set low, it trims caches and pages out what it
//! can, and nothing is thrown away: the page, its state and the scroll stay
//! as they were. It goes back to normal the moment the window is shown,
//! restored or focused. Windows only; elsewhere this does nothing.
//!
//! Switched by "Use less memory while hidden" in Settings > Background, on by
//! default. See `background::Live::low_memory_hidden`.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager};

/// What WebView2 was last told, so a window being dragged around (hundreds of
/// resize events) costs one call at most, not one per event.
static LOW: AtomicBool = AtomicBool::new(false);

/// Follow a window event: low while minimised or hidden, normal otherwise.
pub fn follow(window: &tauri::Window) {
    let hidden = window.is_minimized().unwrap_or(false) || !window.is_visible().unwrap_or(true);
    set_low(window.app_handle(), hidden);
}

/// Ask for low memory use (if the setting allows) or for normal use again.
pub fn set_low(app: &AppHandle, low: bool) {
    let allowed = app
        .try_state::<crate::commands::AppState>()
        .map(|s| s.background.low_memory_hidden())
        .unwrap_or(false);
    let low = low && allowed;
    if LOW.swap(low, Ordering::SeqCst) == low {
        return;
    }
    apply(app, low);
}

#[cfg(windows)]
fn apply(app: &AppHandle, low: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;

    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.with_webview(move |webview| unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        // Runtimes older than the API (before 1.0.2210) just stay as they are.
        let Ok(core) = core.cast::<ICoreWebView2_19>() else {
            return;
        };
        let level = if low {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
        } else {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
        };
        let _ = core.SetMemoryUsageTargetLevel(level);
    });
}

#[cfg(not(windows))]
fn apply(_app: &AppHandle, _low: bool) {}

