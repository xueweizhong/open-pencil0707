use crate::plugin_manifest::parse_plugin_manifest;
use percent_encoding::percent_decode_str;
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::http::{header, Request, Response, StatusCode};

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPluginSummary {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: Option<String>,
    pub entry_url_path: String,
    pub dev_url: Option<String>,
    pub icon: Option<String>,
    pub capabilities: Vec<String>,
    pub window: crate::plugin_manifest::PluginWindow,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PluginScanError {
    pub folder_name: String,
    pub message: String,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct PluginScanResult {
    pub plugins: Vec<InstalledPluginSummary>,
    pub errors: Vec<PluginScanError>,
}

pub fn scan_plugin_directory(root_directory: &Path) -> Result<PluginScanResult, String> {
    let mut plugins = Vec::new();
    let mut errors = Vec::new();
    let entries = match fs::read_dir(root_directory) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(PluginScanResult { plugins, errors });
        }
        Err(error) => return Err(format!("读取插件目录失败：{error}")),
    };

    for entry in entries {
        let entry = entry.map_err(|e| format!("读取插件目录项失败：{e}"))?;
        let file_type = entry
            .file_type()
            .map_err(|e| format!("读取插件目录项类型失败：{e}"))?;
        let folder_name = entry.file_name().to_string_lossy().into_owned();
        if !file_type.is_dir() || folder_name.starts_with('.') {
            continue;
        }

        match read_plugin_manifest(entry.path(), &folder_name) {
            Ok(plugin) => plugins.push(plugin),
            Err(message) => errors.push(PluginScanError {
                folder_name,
                message,
            }),
        }
    }

    plugins.sort_by(|left, right| left.name.cmp(&right.name));
    errors.sort_by(|left, right| left.folder_name.cmp(&right.folder_name));
    Ok(PluginScanResult { plugins, errors })
}

fn read_plugin_manifest(
    plugin_root: PathBuf,
    folder_name: &str,
) -> Result<InstalledPluginSummary, String> {
    let raw = fs::read_to_string(plugin_root.join("plugin.json")).map_err(|e| e.to_string())?;
    let value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let manifest = parse_plugin_manifest(folder_name, value)?;
    Ok(InstalledPluginSummary {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        entry_url_path: manifest.entry.main,
        dev_url: manifest.entry.dev_url,
        icon: manifest.icon,
        capabilities: manifest.capabilities,
        window: manifest.window,
    })
}

#[tauri::command]
pub fn list_plugins(app: tauri::AppHandle) -> Result<PluginScanResult, String> {
    let plugins_root = crate::desktop_runtime::configured_directory(
        &app,
        crate::desktop_runtime::DirectoryKey::Plugins,
    )?;
    scan_plugin_directory(&plugins_root)
}

#[tauri::command]
pub fn reveal_plugin_directory(app: tauri::AppHandle) -> Result<(), String> {
    let plugins_root = crate::desktop_runtime::configured_directory(
        &app,
        crate::desktop_runtime::DirectoryKey::Plugins,
    )?;
    crate::desktop_runtime::reveal_in_finder(&plugins_root)
}

pub fn plugin_asset_response(
    app: &tauri::AppHandle,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    match read_plugin_asset(app, request.uri().path()) {
        Ok((bytes, content_type)) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, content_type)
            .body(bytes)
            .unwrap_or_else(|_| {
                text_response(StatusCode::INTERNAL_SERVER_ERROR, "插件资源响应失败。")
            }),
        Err((status, message)) => text_response(status, &message),
    }
}

fn read_plugin_asset(
    app: &tauri::AppHandle,
    request_path: &str,
) -> Result<(Vec<u8>, &'static str), (StatusCode, String)> {
    let decoded = percent_decode_str(request_path.trim_start_matches('/'))
        .decode_utf8()
        .map_err(|_| (StatusCode::BAD_REQUEST, "插件资源路径非法。".to_string()))?;
    let mut segments = decoded.split('/');
    let plugin_id = segments
        .next()
        .filter(|value| is_safe_plugin_id(value))
        .ok_or_else(|| (StatusCode::BAD_REQUEST, "插件 id 非法。".to_string()))?;
    let relative_path = segments.collect::<Vec<_>>().join("/");
    if relative_path.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            "插件资源路径不能为空。".to_string(),
        ));
    }

    let plugins_root = crate::desktop_runtime::configured_directory(
        app,
        crate::desktop_runtime::DirectoryKey::Plugins,
    )
    .map_err(|message| (StatusCode::INTERNAL_SERVER_ERROR, message))?;
    let plugin_root = crate::desktop_runtime::resolve_inside_directory(&plugins_root, plugin_id)
        .map_err(|message| (StatusCode::BAD_REQUEST, message))?;
    let path = crate::desktop_runtime::resolve_inside_directory(&plugin_root, &relative_path)
        .map_err(|message| (StatusCode::BAD_REQUEST, message))?;
    let bytes = fs::read(path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            (StatusCode::NOT_FOUND, "插件资源不存在。".to_string())
        } else {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                format!("读取插件资源失败：{error}"),
            )
        }
    })?;
    Ok((bytes, content_type_for_path(&relative_path)))
}

fn is_safe_plugin_id(value: &str) -> bool {
    !value.is_empty()
        && value
            .chars()
            .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-')
        && !value.starts_with('-')
        && !value.ends_with('-')
        && !value.contains("--")
}

fn content_type_for_path(path: &str) -> &'static str {
    if path.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if path.ends_with(".js") || path.ends_with(".mjs") {
        "text/javascript; charset=utf-8"
    } else if path.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if path.ends_with(".json") {
        "application/json; charset=utf-8"
    } else if path.ends_with(".svg") {
        "image/svg+xml; charset=utf-8"
    } else if path.ends_with(".png") {
        "image/png"
    } else if path.ends_with(".jpg") || path.ends_with(".jpeg") {
        "image/jpeg"
    } else if path.ends_with(".webp") {
        "image/webp"
    } else {
        "application/octet-stream"
    }
}

fn text_response(status: StatusCode, message: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(message.as_bytes().to_vec())
        .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn scans_plugins_and_reports_manifest_errors() {
        let temp = tempfile::tempdir().unwrap();
        let good = temp.path().join("logo-helper");
        let bad = temp.path().join("bad-plugin");
        fs::create_dir_all(&good).unwrap();
        fs::create_dir_all(&bad).unwrap();
        fs::write(
            good.join("plugin.json"),
            r#"{
              "id": "logo-helper",
              "name": "Logo 助手",
              "version": "0.1.0",
              "entry": { "main": "dist/index.html" },
              "capabilities": ["assets.read"]
            }"#,
        )
        .unwrap();
        fs::write(
            bad.join("plugin.json"),
            r#"{
              "id": "other-id",
              "name": "坏插件",
              "version": "0.1.0",
              "entry": { "main": "index.html" },
              "capabilities": []
            }"#,
        )
        .unwrap();

        let result = scan_plugin_directory(temp.path()).unwrap();

        assert_eq!(result.plugins.len(), 1);
        assert_eq!(result.plugins[0].id, "logo-helper");
        assert_eq!(result.errors.len(), 1);
        assert_eq!(result.errors[0].folder_name, "bad-plugin");
    }
}
