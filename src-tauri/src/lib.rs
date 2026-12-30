//! Turbo Reader, a fast and modern RSS reader.
//!
//! Feed fetching, parsing and HTML sanitising all happen here in Rust, off the
//! UI thread. The webview only ever receives content that has been through the
//! allowlist in `feed::sanitise`, which is what makes a malformed article
//! unable to take the window down with it.

mod agent;
mod background;
mod commands;
#[cfg(windows)]
mod ctxmenu;
mod db;
mod discover;
mod feed;
mod fonts;
mod home;
mod markdown;
mod memory;
mod notifications;
mod opml;
pub(crate) mod package;
mod rank;
mod readable;
mod skill;
mod storage;
mod strings;
mod translate;
mod winstate;

use commands::AppState;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Manager, WindowEvent};

/// How long to wait after the last move or resize before writing the state.
/// Long enough that dragging the window is one write, short enough that a
/// crash a second later still loses nothing.
const WINDOW_STATE_DEBOUNCE: Duration = Duration::from_millis(600);

/// Portable mode: a file named `portable` next to the executable keeps
/// everything (the database, quotes, window position and the webview's own
/// storage for theme and layout) in a `data` folder beside it instead of the
/// user profile, so the whole app can live on a USB stick.
pub fn portable_data_dir() -> Option<std::path::PathBuf> {
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    dir.join("portable").is_file().then(|| dir.join("data"))
}

/// A data folder of the app's own, used instead of the user profile: the
/// portable folder, or the Microsoft Store package's LocalState folder. The
/// webview keeps its storage in it too.
pub fn own_data_dir() -> Option<std::path::PathBuf> {
    portable_data_dir().or_else(package::data_dir)
}

/// The Flatpak app ID when running inside a Flatpak sandbox. Flatpak sets
/// FLATPAK_ID for every app it runs.
pub fn flatpak_id() -> Option<String> {
    std::env::var("FLATPAK_ID").ok().filter(|id| !id.is_empty())
}

/// Whether this copy runs as a Flatpak, for the UI to hide what the sandbox
/// cannot do (start at login writes outside it).
#[tauri::command]
fn in_flatpak() -> bool {
    flatpak_id().is_some()
}

/// Whether this copy is the Microsoft Store package. The Store updates it, so
/// it never looks for releases on GitHub or offers a download.
#[tauri::command]
fn in_store_package() -> bool {
    package::family_name().is_some()
}

/// Where the library and the user's files live: the app's own folder when there
/// is one, otherwise the usual per-user app data folder.
pub fn data_dir<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> tauri::Result<std::path::PathBuf> {
    match own_data_dir() {
        Some(dir) => Ok(dir),
        None => app.path().app_data_dir(),
    }
}

/// The app's own pages: the bundled frontend, or the dev server in development.
fn is_app_url(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "data" | "blob" => true,
        "http" | "https" => matches!(
            url.host_str(),
            Some("tauri.localhost") | Some("localhost") | Some("127.0.0.1")
        ),
        _ => false,
    }
}

/// The app's configuration and bundled pages. One expansion, used by both
/// entry points, so the assets are not embedded twice.
fn context() -> tauri::Context<tauri::Wry> {
    tauri::generate_context!()
}

/// `turbo-reader --mcp [--allow-write]`: serve AI agents over stdio, no window.
pub fn run_mcp_stdio(allow_write: bool) -> i32 {
    let identifier = context().config().identifier.clone();
    agent::stdio::run(&identifier, allow_write)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        // A launch at login passes --hidden, so it can start in the tray.
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![background::HIDDEN_ARG]),
        ))
        .setup(|app| {
            let dir = data_dir(app.handle())?;
            std::fs::create_dir_all(&dir)?;
            let conn = db::open(&dir.join("turbo-reader.db"))?;
            storage::clear_webview_if_pending(app.handle(), &conn);

            // The window is built here rather than from the config file, so
            // portable mode and the Store package can keep the webview's
            // storage in their own data folder.
            // It is still created hidden, as configured.
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .cloned()
                .expect("main window in tauri.conf.json");
            let opener = app.handle().clone();
            let mut window = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
                // The window only ever shows the app. Anything that tries to
                // navigate it elsewhere (a link in an article, say) opens in
                // the browser instead, so the reader is never lost.
                .on_navigation(move |url| {
                    if is_app_url(url) {
                        return true;
                    }
                    if matches!(url.scheme(), "http" | "https" | "mailto") {
                        use tauri_plugin_opener::OpenerExt;
                        let _ = opener.opener().open_url(url.as_str(), None::<&str>);
                    }
                    false
                });
            if own_data_dir().is_some() {
                window = window.data_directory(dir.join("webview"));
            }
            let _window = window.build()?;
            #[cfg(windows)]
            ctxmenu::install(&_window);

            // Put the window back before it is shown. It is created hidden and
            // revealed from the frontend once React has painted, so none of
            // this is visible as a jump.
            winstate::restore(app.handle(), &conn);

            let http = feed::client()?;
            app.manage(AppState {
                db: Arc::new(Mutex::new(conn)),
                http,
                fetching: tokio::sync::Mutex::new(()),
                background: background::Live::default(),
                mcp: agent::http::McpControl::default(),
            });
            {
                let state = app.state::<AppState>();
                let conn = state.db.lock().map_err(|e| e.to_string())?;
                background::init(app.handle(), &conn);
                agent::http::init(app.handle(), &conn);
            }
            spawn_refresh_schedule(app.handle().clone());
            #[cfg(target_os = "linux")]
            spawn_reveal_fallback(app.handle().clone());
            Ok(())
        })
        // Saving only on a clean exit is not enough: a crash, a kill or a power
        // cut would all lose where the window was.
        .on_window_event({
            // When a save is due, and whether a thread is already waiting for
            // it. One thread services any number of events.
            let due: Arc<Mutex<Option<Instant>>> = Arc::new(Mutex::new(None));
            let waiting = Arc::new(AtomicBool::new(false));

            move |window, event| {
                match event {
                    WindowEvent::Resized(_) => memory::follow(window),
                    WindowEvent::Focused(true) => memory::set_low(window.app_handle(), false),
                    _ => {}
                }
                match event {
                    WindowEvent::Moved(_) | WindowEvent::Resized(_) => {}
                    // Closing saves at once, so a position held for less than
                    // the debounce still survives quitting.
                    WindowEvent::CloseRequested { api, .. } => {
                        save_now(window);
                        // Keep running in the tray: hide instead of quitting.
                        let tray = window
                            .app_handle()
                            .try_state::<AppState>()
                            .map(|s| s.background.close_to_tray())
                            .unwrap_or(false);
                        if tray {
                            api.prevent_close();
                            let _ = window.hide();
                            memory::set_low(window.app_handle(), true);
                        }
                        return;
                    }
                    _ => return,
                }

                {
                    let Ok(mut slot) = due.lock() else { return };
                    *slot = Some(Instant::now() + WINDOW_STATE_DEBOUNCE);
                }
                // A drag fires hundreds of these. Only the first starts a thread.
                if waiting.swap(true, Ordering::SeqCst) {
                    return;
                }

                let window = window.clone();
                let due = Arc::clone(&due);
                let waiting = Arc::clone(&waiting);
                std::thread::spawn(move || {
                    loop {
                        let remaining = {
                            let Ok(slot) = due.lock() else { break };
                            match *slot {
                                Some(at) => at.saturating_duration_since(Instant::now()),
                                None => break,
                            }
                        };
                        if !remaining.is_zero() {
                            std::thread::sleep(remaining);
                            continue;
                        }
                        if let Ok(mut slot) = due.lock() {
                            *slot = None;
                        }
                        save_now(&window);
                        break;
                    }
                    waiting.store(false, Ordering::SeqCst);
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            strings::set_ui_strings,
            commands::list_groups,
            notifications::notifications_summary,
            notifications::notifications_page,
            notifications::notifications_mark_seen,
            notifications::notifications_clear,
            notifications::notifications_remove,
            storage::storage_info,
            storage::storage_compact,
            storage::storage_clear_full,
            storage::storage_old_read,
            storage::storage_delete_old_read,
            storage::storage_clear_webview,
            storage::restart_app,
            commands::create_group,
            commands::rename_group,
            commands::delete_group,
            commands::set_group_expanded,
            commands::list_sources,
            commands::source_icons,
            commands::add_source,
            commands::delete_source,
            commands::update_source,
            commands::fetch_all,
            commands::fetch_source,
            commands::list_items,
            commands::get_item,
            commands::set_read,
            commands::set_starred,
            commands::mark_all_read,
            commands::mark_all_unread,
            commands::mark_all_unread_preview,
            commands::import_opml,
            commands::export_opml,
            commands::get_settings,
            commands::set_setting,
            commands::stats,
            commands::set_hidden,
            commands::load_full_content,
            commands::article_markdown,
            translate::translate_texts,
            translate::translation_service,
            translate::set_translation_key,
            translate::clear_translation_key,
            translate::article_language,
            commands::qr_svg,
            commands::check_for_updates,
            commands::home_summary,
            commands::set_pinned,
            commands::set_group_layout,
            commands::quotes_path,
            commands::preview_source,
            commands::move_source,
            commands::retention_preview,
            commands::mark_all_read_preview,
            commands::settle_window,
            commands::reveal_window,
            commands::read_text_file,
            commands::write_text_file,
            commands::download_image,
            commands::image_bytes,
            commands::skill_status,
            commands::skill_install,
            commands::skill_remove,
            commands::skill_content,
            fonts::system_fonts,
            in_flatpak,
            in_store_package,
            background::get_background,
            background::set_background,
            background::start_hidden,
            background::start_at_login,
            background::set_start_at_login,
            agent::http::mcp_status,
            agent::http::mcp_configure,
            agent::http::mcp_keys,
            agent::http::mcp_create_key,
            agent::http::mcp_revoke_key,
            agent::http::mcp_activity,
            agent::http::mcp_lan_addresses,
            agent::http::mcp_exe_path,
        ])
        .build(context())
        .expect("error while building Turbo Reader")
        .run(|app, event| {
            // macOS: clicking the Dock icon brings back a window hidden to the
            // tray. Windows and Linux use the tray icon for that.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                background::show_window(app);
            }
            let _ = (app, &event);
        });
}

/// How often the schedule looks at the clock. Cheap: one query, no network.
const SCHEDULE_TICK: Duration = Duration::from_secs(30);

/// Refresh on a schedule, from Rust rather than a timer in the page.
///
/// A webview timer is throttled when the window is minimised or covered, is
/// torn down and recreated whenever the page's state changes, and starts from
/// nothing on every launch. This keeps time against the database, so it
/// survives restarts, runs while the window is out of sight, and tells the
/// window when there is something new to show.
fn spawn_refresh_schedule(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(SCHEDULE_TICK).await;
            let state = app.state::<AppState>();
            let due = {
                let Ok(conn) = state.db.lock() else { continue };
                commands::refresh_due(&conn, chrono::Utc::now().timestamp())
            };
            if !due {
                continue;
            }
            // Skip this tick if a manual refresh is already running.
            let Ok(_guard) = state.fetching.try_lock() else {
                continue;
            };
            let _ = commands::run_refresh(&app, &state).await;
        }
    });
}

/// Write the window's geometry, if there is a sensible one to write and the
/// database is free. Never blocks the window event it was called from.
fn save_now<R: tauri::Runtime>(window: &tauri::Window<R>) {
    let Some(app_state) = window.app_handle().try_state::<AppState>() else {
        return;
    };
    let Ok(conn) = app_state.db.try_lock() else {
        return;
    };
    let Some(state) = winstate::capture(window, winstate::load(&conn)) else {
        return;
    };
    winstate::store(&conn, &state);
}

/// The window is created hidden and the page shows it once it has painted. If
/// WebKitGTK never paints (seen on KDE Plasma 6, issue #13), that never
/// happens and the app runs with no window at all. Show it anyway after a few
/// seconds: an unpainted window is better than none. A launch at login into
/// the tray is left hidden.
#[cfg(target_os = "linux")]
fn spawn_reveal_fallback(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(4));
        if commands::REVEALED.load(Ordering::Relaxed) {
            return;
        }
        if app
            .try_state::<AppState>()
            .is_some_and(|s| s.background.started_hidden())
        {
            return;
        }
        if let Some(window) = app.get_webview_window("main") {
            if !window.is_visible().unwrap_or(true) {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }
    });
}
