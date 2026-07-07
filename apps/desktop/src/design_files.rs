use std::{fs, path::PathBuf};

use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub fn choose_design_save_path(app: AppHandle) -> Result<Option<String>, String> {
    let path = app
        .dialog()
        .file()
        .set_file_name("Untitled.fig")
        .add_filter("Design file", &["fig"])
        .blocking_save_file();
    Ok(path
        .and_then(|file_path| file_path.as_path().map(PathBuf::from))
        .map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn choose_design_open_path(app: AppHandle) -> Result<Option<String>, String> {
    let path = app
        .dialog()
        .file()
        .add_filter("Design file", &["fig", "pen", "html", "htm", "xhtml"])
        .blocking_pick_file();
    Ok(path
        .and_then(|file_path| file_path.as_path().map(PathBuf::from))
        .map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn read_absolute_file(path: String) -> Result<Vec<u8>, String> {
    fs::read(path).map_err(|e| format!("读取设计文件失败：{e}"))
}

#[tauri::command]
pub fn write_absolute_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
    fs::write(path, bytes).map_err(|e| format!("写入设计文件失败：{e}"))
}
