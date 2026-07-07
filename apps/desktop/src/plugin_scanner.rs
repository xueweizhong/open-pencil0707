use crate::plugin_manifest::parse_plugin_manifest;
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
};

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
