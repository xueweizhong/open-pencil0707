use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    process::Command,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DirectoryKey {
    DesignFiles,
    Logos,
    AiStudio,
    Materials,
    Plugins,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum StorageDirectoryKey {
    WorkspaceRoot,
    DesignFiles,
    Logos,
    AiStudio,
    Materials,
    Plugins,
}

#[derive(Clone, Debug, Serialize)]
pub struct PickedDirectory {
    key: StorageDirectoryKey,
    display_path: String,
    provider: &'static str,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesignProjectSummary {
    folder_name: String,
    document_id: String,
    name: String,
    updated_at: String,
    board_count: usize,
    asset_count: usize,
    preview_relative_path: Option<String>,
    document_relative_path: String,
    absolute_path: String,
}

#[derive(Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct DirectoryMap {
    workspace_root: Option<String>,
    design_files: Option<String>,
    logos: Option<String>,
    ai_studio: Option<String>,
    materials: Option<String>,
    plugins: Option<String>,
}

const DIRECTORY_SUBFOLDERS: &[(DirectoryKey, &str)] = &[
    (DirectoryKey::DesignFiles, "设计模板"),
    (DirectoryKey::Logos, "Logo"),
    (DirectoryKey::AiStudio, "AI Studio 生图结果"),
    (DirectoryKey::Materials, "我的素材"),
    (DirectoryKey::Plugins, "插件"),
];

pub fn derive_directory_from_workspace(root: &Path, key: DirectoryKey) -> PathBuf {
    root.join(directory_subfolder(key))
}

pub fn resolve_inside_directory(root: &Path, relative_path: &str) -> Result<PathBuf, String> {
    assert_safe_relative_path(relative_path)?;
    Ok(root.join(relative_path))
}

pub fn resolve_directory_inside_directory(
    root: &Path,
    relative_path: &str,
) -> Result<PathBuf, String> {
    if relative_path.trim().is_empty() {
        return Ok(root.to_path_buf());
    }
    resolve_inside_directory(root, relative_path)
}

fn assert_safe_relative_path(relative_path: &str) -> Result<(), String> {
    let segments = relative_path.split('/').collect::<Vec<_>>();
    if segments.is_empty()
        || segments.iter().any(|segment| {
            segment.is_empty() || *segment == "." || *segment == ".." || segment.contains('\\')
        })
    {
        return Err(format!("非法路径：{relative_path}"));
    }
    Ok(())
}

fn directory_subfolder(key: DirectoryKey) -> &'static str {
    DIRECTORY_SUBFOLDERS
        .iter()
        .find_map(|(candidate, subfolder)| (*candidate == key).then_some(*subfolder))
        .expect("directory key has subfolder")
}

fn directory_store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法读取应用数据目录：{e}"))?;
    Ok(app_data.join("directories.json"))
}

fn read_directory_map(app: &AppHandle) -> Result<DirectoryMap, String> {
    let path = directory_store_path(app)?;
    match fs::read_to_string(&path) {
        Ok(raw) => serde_json::from_str(&raw).map_err(|e| format!("目录配置格式错误：{e}")),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(DirectoryMap::default()),
        Err(error) => Err(format!("读取目录配置失败：{error}")),
    }
}

fn write_directory_map(app: &AppHandle, map: &DirectoryMap) -> Result<(), String> {
    let path = directory_store_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录配置目录失败：{e}"))?;
    }
    fs::write(
        path,
        serde_json::to_string_pretty(map).map_err(|e| format!("序列化目录配置失败：{e}"))?,
    )
    .map_err(|e| format!("写入目录配置失败：{e}"))
}

fn map_get(map: &DirectoryMap, key: DirectoryKey) -> Option<&str> {
    match key {
        DirectoryKey::DesignFiles => map.design_files.as_deref(),
        DirectoryKey::Logos => map.logos.as_deref(),
        DirectoryKey::AiStudio => map.ai_studio.as_deref(),
        DirectoryKey::Materials => map.materials.as_deref(),
        DirectoryKey::Plugins => map.plugins.as_deref(),
    }
}

fn map_set(map: &mut DirectoryMap, key: DirectoryKey, value: String) {
    match key {
        DirectoryKey::DesignFiles => map.design_files = Some(value),
        DirectoryKey::Logos => map.logos = Some(value),
        DirectoryKey::AiStudio => map.ai_studio = Some(value),
        DirectoryKey::Materials => map.materials = Some(value),
        DirectoryKey::Plugins => map.plugins = Some(value),
    }
}

pub fn configured_directory(app: &AppHandle, key: DirectoryKey) -> Result<PathBuf, String> {
    let map = read_directory_map(app)?;
    let directory = map_get(&map, key)
        .map(PathBuf::from)
        .or_else(|| {
            map.workspace_root
                .as_deref()
                .map(|root| derive_directory_from_workspace(Path::new(root), key))
        })
        .ok_or_else(|| "尚未选择搞图鸭工作目录，请先到工作台设置里绑定目录。".to_string())?;
    fs::create_dir_all(&directory).map_err(|e| format!("创建目录失败：{e}"))?;
    Ok(directory)
}

pub fn configured_storage_path(
    app: &AppHandle,
    key: StorageDirectoryKey,
) -> Result<PathBuf, String> {
    if key == StorageDirectoryKey::WorkspaceRoot {
        let map = read_directory_map(app)?;
        let root = map
            .workspace_root
            .map(PathBuf::from)
            .ok_or_else(|| "尚未选择搞图鸭工作目录，请先到工作台设置里绑定目录。".to_string())?;
        fs::create_dir_all(&root).map_err(|e| format!("创建工作目录失败：{e}"))?;
        return Ok(root);
    }
    configured_directory(
        app,
        storage_key_to_directory_key(key).expect("storage directory key"),
    )
}

fn storage_key_to_directory_key(key: StorageDirectoryKey) -> Option<DirectoryKey> {
    match key {
        StorageDirectoryKey::WorkspaceRoot => None,
        StorageDirectoryKey::DesignFiles => Some(DirectoryKey::DesignFiles),
        StorageDirectoryKey::Logos => Some(DirectoryKey::Logos),
        StorageDirectoryKey::AiStudio => Some(DirectoryKey::AiStudio),
        StorageDirectoryKey::Materials => Some(DirectoryKey::Materials),
        StorageDirectoryKey::Plugins => Some(DirectoryKey::Plugins),
    }
}

#[tauri::command]
pub async fn pick_directory(
    app: AppHandle,
    key: StorageDirectoryKey,
) -> Result<PickedDirectory, String> {
    let selected = app
        .dialog()
        .file()
        .blocking_pick_folder()
        .ok_or_else(|| "已取消目录选择。".to_string())?;
    let selected_path = selected
        .as_path()
        .ok_or_else(|| "目录选择结果不是本地路径。".to_string())?
        .to_path_buf();

    let mut map = read_directory_map(&app)?;
    if key == StorageDirectoryKey::WorkspaceRoot {
        map.workspace_root = Some(selected_path.to_string_lossy().into_owned());
        for (_, subfolder) in DIRECTORY_SUBFOLDERS {
            fs::create_dir_all(selected_path.join(subfolder))
                .map_err(|e| format!("创建子目录失败：{e}"))?;
        }
    } else {
        let directory_key = storage_key_to_directory_key(key).expect("directory key");
        map_set(
            &mut map,
            directory_key,
            selected_path.to_string_lossy().into_owned(),
        );
        fs::create_dir_all(&selected_path).map_err(|e| format!("创建目录失败：{e}"))?;
    }
    write_directory_map(&app, &map)?;
    Ok(PickedDirectory {
        key,
        display_path: selected_path.to_string_lossy().into_owned(),
        provider: "desktop-provider",
    })
}

#[tauri::command]
pub fn get_directory(app: AppHandle, key: StorageDirectoryKey) -> Result<String, String> {
    configured_storage_path(&app, key).map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn ensure_directory(
    app: AppHandle,
    key: DirectoryKey,
    relative_path: String,
) -> Result<(), String> {
    let root = configured_directory(&app, key)?;
    let path = resolve_directory_inside_directory(&root, &relative_path)?;
    fs::create_dir_all(path).map_err(|e| format!("创建目录失败：{e}"))
}

#[tauri::command]
pub fn rename_directory(
    app: AppHandle,
    key: DirectoryKey,
    from_relative_path: String,
    to_relative_path: String,
) -> Result<(), String> {
    let root = configured_directory(&app, key)?;
    let from = resolve_directory_inside_directory(&root, &from_relative_path)?;
    let to = resolve_directory_inside_directory(&root, &to_relative_path)?;
    if from == to {
        return Ok(());
    }
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目标父目录失败：{e}"))?;
    }
    fs::rename(from, to).map_err(|e| format!("重命名目录失败：{e}"))
}

#[tauri::command]
pub fn delete_directory(
    app: AppHandle,
    key: DirectoryKey,
    relative_path: String,
) -> Result<(), String> {
    let root = configured_directory(&app, key)?;
    let path = resolve_directory_inside_directory(&root, &relative_path)?;
    if path == root {
        return Err("不能删除整个工作目录。".to_string());
    }
    fs::remove_dir_all(path).or_else(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            Ok(())
        } else {
            Err(format!("删除目录失败：{error}"))
        }
    })
}

#[tauri::command]
pub fn read_file(
    app: AppHandle,
    key: DirectoryKey,
    relative_path: String,
) -> Result<Option<Vec<u8>>, String> {
    let root = configured_directory(&app, key)?;
    let path = resolve_inside_directory(&root, &relative_path)?;
    match fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("读取文件失败：{error}")),
    }
}

#[tauri::command]
pub fn write_file(
    app: AppHandle,
    key: DirectoryKey,
    relative_path: String,
    bytes: Vec<u8>,
) -> Result<(), String> {
    let root = configured_directory(&app, key)?;
    let path = resolve_inside_directory(&root, &relative_path)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建文件目录失败：{e}"))?;
    }
    fs::write(path, bytes).map_err(|e| format!("写入文件失败：{e}"))
}

#[tauri::command]
pub fn remove_file(app: AppHandle, key: DirectoryKey, relative_path: String) -> Result<(), String> {
    let root = configured_directory(&app, key)?;
    let path = resolve_inside_directory(&root, &relative_path)?;
    fs::remove_file(path).or_else(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            Ok(())
        } else {
            Err(format!("删除文件失败：{error}"))
        }
    })
}

#[tauri::command]
pub fn list_design_projects(app: AppHandle) -> Result<Vec<DesignProjectSummary>, String> {
    let root = configured_directory(&app, DirectoryKey::DesignFiles)?;
    let mut projects = Vec::new();
    collect_design_projects(&root, "", 0, &mut projects)?;
    projects.sort_by(|left, right| right.updated_at.cmp(&left.updated_at));
    Ok(projects)
}

#[tauri::command]
pub fn reveal_path(
    app: AppHandle,
    key: StorageDirectoryKey,
    relative_path: Option<String>,
) -> Result<(), String> {
    let root = configured_storage_path(&app, key)?;
    let path = match relative_path.filter(|path| !path.trim().is_empty()) {
        Some(relative_path) => resolve_inside_directory(&root, &relative_path)?,
        None => root,
    };
    reveal_in_finder(&path)
}

fn collect_design_projects(
    root: &Path,
    relative_dir: &str,
    depth: usize,
    projects: &mut Vec<DesignProjectSummary>,
) -> Result<(), String> {
    if depth > 4 {
        return Ok(());
    }
    let absolute_dir = resolve_directory_inside_directory(root, relative_dir)?;
    let entries = match fs::read_dir(&absolute_dir) {
        Ok(entries) => entries
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("读取设计目录失败：{e}"))?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(format!("读取设计目录失败：{error}")),
    };

    for entry in entries {
        let file_name = entry.file_name().to_string_lossy().into_owned();
        if file_name.starts_with('.') || file_name == "__MACOSX" {
            continue;
        }
        let file_type = entry
            .file_type()
            .map_err(|e| format!("读取设计文件类型失败：{e}"))?;
        let child_relative_path = if relative_dir.is_empty() {
            file_name
        } else {
            format!("{relative_dir}/{file_name}")
        };
        if file_type.is_dir() {
            collect_design_projects(root, &child_relative_path, depth + 1, projects)?;
        } else if file_type.is_file() {
            if let Some(project) = read_open_pencil_design_file(root, &child_relative_path) {
                projects.push(project);
            }
        }
    }

    Ok(())
}

fn read_open_pencil_design_file(root: &Path, relative_path: &str) -> Option<DesignProjectSummary> {
    if !is_supported_open_pencil_file(relative_path) {
        return None;
    }
    let path = resolve_inside_directory(root, relative_path).ok()?;
    let stat = fs::metadata(&path).ok()?;
    let name = path.file_stem()?.to_string_lossy().into_owned();
    Some(DesignProjectSummary {
        folder_name: relative_path.to_string(),
        document_id: format!("file:{relative_path}"),
        name,
        updated_at: metadata_modified_at(&stat),
        board_count: 0,
        asset_count: 0,
        preview_relative_path: None,
        document_relative_path: relative_path.to_string(),
        absolute_path: path.to_string_lossy().into_owned(),
    })
}

fn is_supported_open_pencil_file(relative_path: &str) -> bool {
    let extension = Path::new(relative_path)
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| extension.to_ascii_lowercase());
    matches!(
        extension.as_deref(),
        Some("fig") | Some("pen") | Some("html") | Some("htm") | Some("xhtml")
    )
}

fn metadata_modified_at(metadata: &fs::Metadata) -> String {
    metadata
        .modified()
        .ok()
        .map(chrono::DateTime::<chrono::Utc>::from)
        .map(|date| date.to_rfc3339())
        .unwrap_or_else(|| chrono::Utc::now().to_rfc3339())
}

pub fn reveal_in_finder(path: &Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let status = if path.is_dir() {
            Command::new("open").arg(path).status()
        } else {
            Command::new("open").arg("-R").arg(path).status()
        }
        .map_err(|e| format!("打开 Finder 失败：{e}"))?;
        if status.success() {
            return Ok(());
        }
        return Err("打开 Finder 失败。".to_string());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let status = Command::new("xdg-open")
            .arg(path)
            .status()
            .map_err(|e| format!("打开文件管理器失败：{e}"))?;
        if status.success() {
            Ok(())
        } else {
            Err("打开文件管理器失败。".to_string())
        }
    }
}

pub fn configured_directories_snapshot(
    app: &AppHandle,
) -> Result<HashMap<DirectoryKey, PathBuf>, String> {
    let mut snapshot = HashMap::new();
    for (key, _) in DIRECTORY_SUBFOLDERS {
        snapshot.insert(*key, configured_directory(app, *key)?);
    }
    Ok(snapshot)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn derives_legacy_subdirectories_from_workspace_root() {
        let root = Path::new("/tmp/搞图鸭");

        assert_eq!(
            derive_directory_from_workspace(root, DirectoryKey::DesignFiles),
            Path::new("/tmp/搞图鸭/设计模板")
        );
        assert_eq!(
            derive_directory_from_workspace(root, DirectoryKey::Logos),
            Path::new("/tmp/搞图鸭/Logo")
        );
        assert_eq!(
            derive_directory_from_workspace(root, DirectoryKey::AiStudio),
            Path::new("/tmp/搞图鸭/AI Studio 生图结果")
        );
        assert_eq!(
            derive_directory_from_workspace(root, DirectoryKey::Materials),
            Path::new("/tmp/搞图鸭/我的素材")
        );
        assert_eq!(
            derive_directory_from_workspace(root, DirectoryKey::Plugins),
            Path::new("/tmp/搞图鸭/插件")
        );
    }

    #[test]
    fn rejects_relative_paths_that_escape_the_directory() {
        let root = Path::new("/tmp/搞图鸭/设计模板");

        assert!(resolve_inside_directory(root, "../偷跑.png").is_err());
        assert!(resolve_inside_directory(root, "a/../../偷跑.png").is_err());
        assert!(resolve_inside_directory(root, "a\\b.png").is_err());
        assert!(resolve_inside_directory(root, "").is_err());
    }

    #[test]
    fn resolves_safe_relative_paths_inside_root() {
        let root = Path::new("/tmp/搞图鸭/设计模板");

        assert_eq!(
            resolve_inside_directory(root, "online/template/document.json").unwrap(),
            Path::new("/tmp/搞图鸭/设计模板/online/template/document.json")
        );
    }

    #[test]
    fn detects_open_pencil_design_files() {
        assert!(is_supported_open_pencil_file("demo.fig"));
        assert!(is_supported_open_pencil_file("nested/demo.pen"));
        assert!(!is_supported_open_pencil_file("nested/document.json"));
        assert!(!is_supported_open_pencil_file("nested/preview.png"));
    }
}
