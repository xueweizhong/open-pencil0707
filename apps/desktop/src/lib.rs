pub mod ai_studio_server;
pub mod canvas_agent;
pub mod child_process_paths;
pub mod design_files;
pub mod desktop_assets;
pub mod desktop_runtime;
pub mod fig_container;
pub mod fonts;
pub mod http;
mod menu;
mod menu_events;
pub mod plugin_manifest;
pub mod plugin_scanner;
pub mod remote_resources;
pub mod remove_background;
pub mod window;

use ai_studio_server::{start_ai_studio_server, stop_ai_studio_server};
use canvas_agent::{read_canvas_agent_config, start_canvas_agent, stop_canvas_agent};
use design_files::{
    choose_design_open_path, choose_design_save_path, read_absolute_file, write_absolute_file,
};
use desktop_assets::editor_asset_response;
use desktop_runtime::{
    delete_directory, ensure_directory, get_directory, list_design_projects, pick_directory,
    read_file, remove_file, rename_directory, reveal_path, write_file,
};
use fig_container::build_fig_file;
use fonts::{list_system_fonts, load_system_font};
use http::proxy_http_request;
use menu::{install_app_menu, set_active_app_menu};
use menu_events::handle_menu_event;
use plugin_scanner::{list_plugins, plugin_asset_response, reveal_plugin_directory};
use remote_resources::{
    download_remote_library_file, download_remote_template_package,
    read_remote_library_download_statuses, read_remote_library_file, read_remote_resource_center,
    read_remote_template_file,
};
use remove_background::remove_image_background;
use tauri::Manager;
use window::{
    handle_window_event, install_window_lifecycle, show_main_window, sync_window_appearance,
    WindowAppearanceState,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .register_uri_scheme_protocol("gaotuya-plugin", |ctx, request| {
            plugin_asset_response(ctx.app_handle(), request)
        })
        .register_uri_scheme_protocol("gaotuya-editor", |ctx, request| {
            editor_asset_response(ctx.app_handle(), request)
        })
        .manage(WindowAppearanceState::default())
        .invoke_handler(tauri::generate_handler![
            pick_directory,
            choose_design_save_path,
            choose_design_open_path,
            read_absolute_file,
            write_absolute_file,
            build_fig_file,
            get_directory,
            ensure_directory,
            rename_directory,
            delete_directory,
            list_design_projects,
            read_file,
            write_file,
            remove_file,
            reveal_path,
            list_plugins,
            reveal_plugin_directory,
            read_remote_resource_center,
            read_remote_template_file,
            read_remote_library_file,
            read_remote_library_download_statuses,
            download_remote_library_file,
            download_remote_template_package,
            list_system_fonts,
            load_system_font,
            proxy_http_request,
            remove_image_background,
            read_canvas_agent_config,
            set_active_app_menu,
            sync_window_appearance
        ])
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .on_menu_event(|app, event| {
            handle_menu_event(app, event.id().0.as_str());
        })
        .setup(|app| {
            let ai_studio_process = start_ai_studio_server(&app.handle())?;
            app.manage(ai_studio_process);
            let agent_process = start_canvas_agent(&app.handle())?;
            app.manage(agent_process);
            install_window_lifecycle(app)?;
            Ok(install_app_menu(app)?)
        })
        .on_window_event(|window, event| {
            if let Some(state) = window.app_handle().try_state::<WindowAppearanceState>() {
                handle_window_event(window, event, &state);
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| match event {
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen {
                has_visible_windows,
                ..
            } => {
                if !has_visible_windows {
                    show_main_window(app);
                }
            }
            tauri::RunEvent::Exit => {
                if let Some(process) = app.try_state::<canvas_agent::CanvasAgentProcess>() {
                    stop_canvas_agent(&process);
                }
                if let Some(process) = app.try_state::<ai_studio_server::AiStudioServerProcess>() {
                    stop_ai_studio_server(&process);
                }
            }
            _ => {}
        });
}
