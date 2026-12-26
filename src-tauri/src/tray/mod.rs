use crate::sidecar::db::Database;
use crate::sidecar::services::event_bus::{EventBus, Evt};
use crate::sidecar::services::server_manager::ServerManager;
use crate::tray::menu_state::{
    build_tray_menu_state, parse_action, TrayAction, TrayLabels, TrayLocale, TrayMenuState,
};
use crate::MoorState;
use std::sync::Arc;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tokio::sync::broadcast::error::RecvError;

pub mod menu_state;

const TRAY_ID: &str = "moor-tray";

/// What the menu is rendered with: the UI locale pushed through
/// `sync_runtime_settings`, and whether lightweight mode is on.
pub(crate) struct TrayContext {
    locale: TrayLocale,
    labels: TrayLabels,
    lightweight: bool,
}

fn tray_context(app: &AppHandle) -> TrayContext {
    let state = app.state::<MoorState>();
    let locale = TrayLocale::parse(&state.get_tray_locale());
    TrayContext {
        locale,
        labels: TrayLabels::for_locale(locale),
        lightweight: state.get_lightweight_mode(),
    }
}

fn app_title(locale: TrayLocale) -> &'static str {
    crate::localized_app_title(locale == TrayLocale::ZhCn)
}

pub fn setup(
    app: &AppHandle,
    db: Arc<Database>,
    event_bus: Arc<EventBus>,
    server_manager: Arc<ServerManager>,
) -> Result<(), String> {
    let builder = TrayIconBuilder::with_id(TRAY_ID)
        .show_menu_on_left_click(false)
        .tooltip(app_title(tray_context(app).locale))
        .on_menu_event({
            let server_manager = server_manager.clone();
            let db = db.clone();
            move |app, event| {
                // Snapshot the current enabled in-active-profile server ids from the
                // same DB the menu was built from. A small synchronous read per click
                // keeps parse_action scoped: stale/unknown ids resolve to None.
                let known_ids: Vec<String> = build_tray_menu_state(&db)
                    .map(|state| state.servers.into_iter().map(|s| s.id).collect())
                    .unwrap_or_default();
                match parse_action(event.id.as_ref(), &known_ids) {
                    Some(TrayAction::StartAll) => {
                        let sm = server_manager.clone();
                        tauri::async_runtime::spawn(async move {
                            sm.start_all_in_active_profile().await;
                        });
                    }
                    Some(TrayAction::StopAll) => {
                        let sm = server_manager.clone();
                        tauri::async_runtime::spawn(async move {
                            sm.stop_all_in_active_profile().await;
                        });
                    }
                    Some(TrayAction::ToggleServer(server_id)) => {
                        let sm = server_manager.clone();
                        tauri::async_runtime::spawn(async move {
                            let should_stop = matches!(
                                sm.get_server(&server_id).await.map(|s| s.status),
                                Some(status) if status == "running" || status == "starting"
                            );
                            // start/stop report different error types now; the
                            // log line only needs the message.
                            let result: Result<(), String> = if should_stop {
                                sm.stop_server(&server_id).await
                            } else {
                                sm.start_server(&server_id)
                                    .await
                                    .map_err(|error| error.to_string())
                            };
                            if let Err(e) = result {
                                eprintln!("tray server action failed: {e}");
                            }
                        });
                    }
                    Some(TrayAction::ToggleLightweight) => toggle_lightweight_mode(app),
                    None => match event.id.as_ref() {
                        "show" => crate::show_main_window(app),
                        "quit" => app.exit(0),
                        _ => {}
                    },
                }
            }
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                toggle_main_window(tray.app_handle());
            }
        });

    #[cfg(target_os = "macos")]
    let _tray = builder
        .icon(tauri::include_image!("./icons/tray-template.png"))
        .icon_as_template(true)
        .build(app)
        .map_err(|e| e.to_string())?;

    #[cfg(not(target_os = "macos"))]
    let _tray = builder
        .icon(tauri::include_image!("./icons/32x32.png"))
        .build(app)
        .map_err(|e| e.to_string())?;

    // Initial menu from persisted DB state. Built before the refresh loop so the
    // tray is populated at startup; subsequent domain events keep it live.
    rebuild_menu(app, &db)?;

    // Subscribe to domain events and rebuild the tray menu on the main thread
    // whenever a server/profile/settings event fires. Both `app` and `db` are
    // `'static` (AppHandle + Arc<Database>), so the spawned task never borrows
    // setup locals.
    let mut rx = event_bus.subscribe();
    let app_handle = app.clone();
    let db_handle = db.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            let should_refresh = match rx.recv().await {
                Ok(event) => should_refresh_for_event(&event),
                Err(RecvError::Lagged(_)) => true, // missed events → rebuild to converge
                Err(RecvError::Closed) => break,
            };
            if !should_refresh {
                continue;
            }
            let app = app_handle.clone();
            let db = db_handle.clone();
            let app_for_closure = app.clone();
            let _ = app.run_on_main_thread(move || {
                if let Err(err) = rebuild_menu(&app_for_closure, &db) {
                    eprintln!("Failed to rebuild tray menu: {err}");
                }
            });
        }
    });

    Ok(())
}

/// Build the full tray menu from a snapshot of the tray menu state.
pub(crate) fn build_menu(
    app: &AppHandle,
    state: &TrayMenuState,
    context: &TrayContext,
) -> tauri::Result<Menu<tauri::Wry>> {
    let labels = context.labels;
    let menu = Menu::new(app)?;
    for line in state.overview_lines(&labels) {
        let item = MenuItem::with_id(app, "overview", line, false, None::<&str>)?;
        menu.append(&item)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    for (label, id, enabled) in [
        (labels.start_all, "start-all", state.can_start_all),
        (labels.stop_all, "stop-all", state.can_stop_all),
    ] {
        let item = MenuItem::with_id(app, id, label, enabled, None::<&str>)?;
        menu.append(&item)?;
    }
    if !state.servers.is_empty() {
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    for server in &state.servers {
        // Use a native checkmark (✓) to mark up servers. The label is just the
        // server name — clicking toggles start/stop, same as before — so the
        // verb prefix is dropped and the running state is visible at a glance.
        let checked = server.status.is_active();
        let item = CheckMenuItem::with_id(
            app,
            format!("server:{}", server.id),
            &server.name,
            true,
            checked,
            None::<&str>,
        )?;
        menu.append(&item)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    // Same order as upstream's own tray: Show Window, Lightweight Mode, Quit.
    let show = MenuItem::with_id(app, "show", labels.show_window, true, None::<&str>)?;
    menu.append(&show)?;
    let lightweight = CheckMenuItem::with_id(
        app,
        "lightweight",
        labels.lightweight,
        true,
        context.lightweight,
        None::<&str>,
    )?;
    menu.append(&lightweight)?;
    let quit = MenuItem::with_id(app, "quit", labels.quit, true, None::<&str>)?;
    menu.append(&quit)?;
    Ok(menu)
}

/// Rebuild the tray menu and tooltip from live DB state and apply them to the
/// tray icon. Used both for the initial menu at setup and for every refresh.
pub(crate) fn rebuild_menu(app: &AppHandle, db: &Database) -> Result<(), String> {
    let context = tray_context(app);
    let state = build_tray_menu_state(db)?;
    let menu = build_menu(app, &state, &context).map_err(|e| e.to_string())?;
    let tray = app
        .tray_by_id(TRAY_ID)
        .ok_or_else(|| "tray icon not found".to_string())?;
    tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    tray.set_tooltip(Some(app_title(context.locale)))
        .map_err(|e| e.to_string())
}

/// Re-render the tray from live state. Called when the locale or lightweight mode
/// changes outside the domain event stream; a no-op until the tray icon exists.
pub(crate) fn refresh(app: &AppHandle) {
    if app.tray_by_id(TRAY_ID).is_none() {
        return;
    }
    let db = app.state::<MoorState>().inner.db.clone();
    if let Err(err) = rebuild_menu(app, &db) {
        eprintln!("Failed to refresh tray menu: {err}");
    }
}

/// Lightweight mode is entered from the tray; unchecking it — or "Show Window",
/// which goes through `show_main_window` — restores the window.
fn toggle_lightweight_mode(app: &AppHandle) {
    if app.state::<MoorState>().get_lightweight_mode() {
        crate::show_main_window(app);
    } else {
        crate::enter_lightweight_mode(app);
    }
}

/// Decide whether a domain event should trigger a tray menu rebuild. Only events
/// that change what the tray shows (server status, profile, settings) do. The
/// match is exhaustive so a future new `Evt` variant forces an explicit
/// decision here rather than silently skipping a refresh.
fn should_refresh_for_event(event: &Evt) -> bool {
    match event {
        Evt::ServerStatus { .. } => true,
        Evt::ServerTools { .. } => true,
        Evt::ProfileActivated { .. } => true,
        Evt::SettingsChanged { .. } => true,
        // Governance edits (pins, tool groups, per-profile server switches) emit
        // only `ToolsChanged`, and a composed profile lists exactly the servers
        // those edits touch — so the tray has to rebuild for them.
        Evt::ToolsChanged { .. } => true,
        // Health results and authorization state leave status, profile and
        // counts untouched, so they skip the rebuild.
        Evt::ServerHealth { .. } => false,
        Evt::ServerAuthorization { .. } => false,
    }
}

/// Show the main window when hidden, hide it when visible. With the window
/// destroyed by lightweight mode it is simply not visible, so this restores it.
pub(crate) fn toggle_main_window(app: &AppHandle) {
    let visible = app
        .get_webview_window("main")
        .map(|window| window.is_visible().unwrap_or(false))
        .unwrap_or(false);
    if visible {
        crate::hide_main_window(app);
    } else {
        crate::show_main_window(app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sidecar::services::event_bus::Evt;
    use crate::sidecar::services::server_authorization::AuthorizationSnapshot;
    use crate::sidecar::services::server_manager::ServerHealthSnapshot;

    #[test]
    fn tray_refreshes_for_events_that_change_what_it_shows() {
        assert!(should_refresh_for_event(&Evt::ServerStatus {
            server_id: "s".into(),
            status: "running".into(),
            error_message: None,
        }));
        assert!(should_refresh_for_event(&Evt::ServerTools {
            server_id: "s".into(),
        }));
        assert!(should_refresh_for_event(&Evt::ProfileActivated {
            profile_id: "p".into(),
        }));
        assert!(should_refresh_for_event(&Evt::SettingsChanged {
            settings: serde_json::json!({}),
        }));
        // Governance edits only emit `ToolsChanged`, yet they change which
        // servers a composed profile lists.
        assert!(should_refresh_for_event(&Evt::ToolsChanged {
            reason: "governance".into(),
        }));
    }

    #[test]
    fn tray_skips_events_that_do_not_touch_its_content() {
        assert!(!should_refresh_for_event(&Evt::ServerHealth {
            snapshot: ServerHealthSnapshot {
                server_id: "s".into(),
                health: Default::default(),
            },
        }));
        assert!(!should_refresh_for_event(&Evt::ServerAuthorization {
            snapshot: AuthorizationSnapshot {
                server_id: "s".into(),
                state: "authorized".into(),
                can_revoke: false,
                error_code: None,
                error_message: None,
                issuer: None,
                client_id: None,
                scopes: vec![],
                authorization_url: None,
            },
        }));
    }
}
