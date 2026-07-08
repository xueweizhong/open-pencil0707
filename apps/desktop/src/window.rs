use serde::Deserialize;
use std::sync::Mutex;
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Runtime, State, Window, WindowEvent,
};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum CloseWindowBehavior {
    HideToTray,
    QuitApp,
}

impl Default for CloseWindowBehavior {
    fn default() -> Self {
        Self::HideToTray
    }
}

#[derive(Default)]
pub struct WindowAppearanceState {
    close_behavior: Mutex<CloseWindowBehavior>,
}

#[tauri::command]
pub fn sync_window_appearance(
    app: AppHandle,
    state: State<WindowAppearanceState>,
    theme_mode: String,
    close_behavior: CloseWindowBehavior,
) -> Result<(), String> {
    if let Ok(mut current) = state.close_behavior.lock() {
        *current = close_behavior;
    }

    let theme = match theme_mode.as_str() {
        "light" => Some(tauri::Theme::Light),
        "dark" => Some(tauri::Theme::Dark),
        _ => None,
    };
    app.set_theme(theme);

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_theme(theme);
    }

    Ok(())
}

pub fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    activate_app(app);

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn activate_app<R: Runtime>(app: &AppHandle<R>) {
    #[cfg(target_os = "macos")]
    {
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    }
}

pub fn handle_window_event<R: Runtime>(
    window: &Window<R>,
    event: &WindowEvent,
    state: &WindowAppearanceState,
) {
    if window.label() != "main" {
        return;
    }

    let WindowEvent::CloseRequested { api, .. } = event else {
        return;
    };

    let close_behavior = state
        .close_behavior
        .lock()
        .map(|behavior| *behavior)
        .unwrap_or_default();

    if close_behavior == CloseWindowBehavior::QuitApp {
        return;
    }

    api.prevent_close();
    let _ = window.hide();
}

pub fn install_window_lifecycle(app: &mut tauri::App) -> tauri::Result<()> {
    #[cfg(target_os = "windows")]
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_decorations(false);
    }

    install_tray(app)?;
    show_main_window(app.handle());
    Ok(())
}

fn install_tray(app: &mut tauri::App) -> tauri::Result<()> {
    let show_item = MenuItemBuilder::new("显示搞图鸭")
        .id("tray.show-main-window")
        .build(app)?;
    let quit_item = PredefinedMenuItem::quit(app, Some("退出搞图鸭"))?;
    let tray_menu = MenuBuilder::new(app)
        .item(&show_item)
        .separator()
        .item(&quit_item)
        .build()?;
    let icon = app.default_window_icon().cloned();

    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("搞图鸭")
        .menu(&tray_menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::DoubleClick { button, .. }
            | TrayIconEvent::Click {
                button,
                button_state: MouseButtonState::Up,
                ..
            } if button == MouseButton::Left => {
                show_main_window(tray.app_handle());
            }
            _ => {}
        });

    if let Some(icon) = icon {
        tray = tray.icon(icon);
    }

    tray.build(app)?;
    Ok(())
}
